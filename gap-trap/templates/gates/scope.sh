#!/bin/sh
# Scope, reference from gap-trap. Reads a range base..head and prints which
# build steps run and which are skipped, with the reason for each skip, so a
# typo does not pay for a feature's ceremony and a reader can see what a run
# did (reference/build.md). It is a router, not a gate: it never fails a
# change. Three tiers:
#   docs   only documentation changed: no issue, no tests, no review.
#   small  code changed, inside the size limits and outside every high-risk
#          path: no issue, one task, its tests, one reviewer, and CI runs the
#          range gates.
#   full   anything else: an issue, a plan that splits it into tasks, the
#          range gates before the PR, and two reviewers.
# Risk is separate from size. It is high when the tamper gate has findings
# other than a weak assertion, a
# dependency manifest changed, or a human-only path changed; the agent loop's
# merge job auto-merges only at low risk. A large change is full and can
# still be low risk.
#
#   sh scope.sh <base> <head>     the route for a range
#   sh scope.sh --tier small      the route for a named tier, before a diff exists
#
# In CI it also writes `tier=` and `risk=` to GITHUB_OUTPUT and the route to
# GITHUB_STEP_SUMMARY. The tamper gate protects this file: a run that could
# edit it could route itself around every step.
#
# Exit codes: 0 a route was printed, 2 the range could not be scoped.
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
# ponytail: size is a naive stand-in for risk; tune the two limits per repo,
# and move to per-contract paths if small changes keep needing a full review.
SMALL_FILES=${GT_SMALL_FILES:-5}      # code files, tests and docs not counted
SMALL_LINES=${GT_SMALL_LINES:-150}    # added plus removed lines in those files
# ADAPT: paths that always need a person (auth, payments, migrations).
HUMAN_RE=${GT_HUMAN_PATHS:-'(^|/)(auth|migrations?|payments?)/'}
# Same list as the dependency gate's MANIFEST_RE.
MANIFEST_RE=${GT_MANIFEST_RE:-'(^|/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|go\.mod|Cargo\.toml|Gemfile|pom\.xml|build\.gradle(\.kts)?|[^/]+\.csproj|composer\.json|Package\.swift)$'}
# ADAPT: which paths are documentation. Playbooks are not: agents read them
# as instructions, so a change to one is reviewed like code.
DOC_RE=${GT_DOC_RE:-'(^|/)docs?/|\.(md|mdx|rst|adoc)$'}
RULES_RE=${GT_RULES_RE:-'^agents/'}
# Same pattern as the tamper gate's TEST_RE.
TEST_RE=${GT_TEST:-'(_test\.go|_test\.py|(^|/)test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?|_spec\.rb|_test\.rb|(^|/)test_[^/]+\.rb|Tests?\.(java|kt)|IT\.java|Tests?\.cs|_test\.rs|(^|/)tests/[^/]+\.rs)$'}
# step|docs|small|full|what the step is. A cell is `run` or the reason the
# tier skips the step. Step names match the headings in reference/build.md.
STEPS='acceptance|no behavior change (P1)|run|run|acceptance lines with an ID each, in the PR body; full also opens an issue (P1)
branch|run|run|run|a gt/ branch off a green default branch
plan|one edit, made inline|one task, made inline|run|tasks split by contract, one subagent each
tests-first|no code changed|run|run|a test per acceptance ID, seen failing before the code is written (P2)
implement|run|run|run|the change, through the contracts
docs|the change is the docs|run|run|docs move with the behavior, or a Docs: reason (P10)
gates|run|run|run|the stop gate per commit; the full gate command once before the PR (P3)
pr-gates|no code changed|left to CI when its checks are required, else run here|run|proven red, flake check, acceptance trace, dependency, tamper, and docs gates over the range
review|no code changed|run|run|a review the author did not brief: one reviewer for small, Standards and Spec apart for full; one fix wave
pr|run|run|run|a PR whose body carries this route under ## Route
merge|run|run|run|auto-merge queued at low risk, the needs-human label at high risk'
# ---- end config -----------------------------------------------------------

route() {
  case $1 in docs) col=2 ;; small) col=3 ;; *) col=4 ;; esac
  printf '%s\n' "$STEPS" | awk -F'|' -v col="$col" \
    '{ if ($col == "run") printf "  run   %-13s %s\n", $1, $5; else printf "  skip  %-13s %s\n", $1, $col }'
}

if [ "${1:-}" = --tier ]; then
  case ${2:-} in
    docs|small|full) echo "scope: tier $2: provisional, named by the caller"; route "$2"; exit 0 ;;
    *) echo "::error title=scope cannot run::unknown tier '${2:-}', use docs, small, or full"; exit 2 ;;
  esac
fi

base=${1:-}; head=${2:-}
git rev-parse -q --verify "$base^{commit}" >/dev/null && git rev-parse -q --verify "$head^{commit}" >/dev/null \
  || { echo "::error title=scope cannot run::cannot resolve '$base' or '$head'"; exit 2; }
fork=$(git merge-base "$base" "$head") || { echo "::error title=scope cannot run::no merge base for $base..$head"; exit 2; }

# added<TAB>removed<TAB>path; a binary file shows "-" and adds no lines.
stat=$(git -c core.quotePath=false diff --numstat --no-renames "$fork" "$head")
[ -n "$stat" ] || { echo "::error title=scope cannot run::0 changed files in $base..$head"; exit 2; }
paths=$(printf '%s\n' "$stat" | cut -f3)

# The patterns reach awk through the environment: `-v` would read `\.` as an
# escape and loosen every pattern.
counts=$(printf '%s\n' "$stat" | T="$TEST_RE" D="$DOC_RE" R="$RULES_RE" awk -F'\t' '
  $3 ~ ENVIRON["T"] { nt++; next }
  $3 !~ ENVIRON["R"] && $3 ~ ENVIRON["D"] { nd++; next }
  { nc++; if ($1 ~ /^[0-9]+$/) lines += $1 + $2 }
  END { printf "%d %d %d %d\n", nc, lines, nt, nd }')
set -- $counts
nc=$1; lines=$2; nt=$3; nd=$4
summary="$nc code files, $lines code lines, $nt test files, $nd doc files"

why=''; risk=low
add() { why="${why:+$why; }$1"; }
list() { printf '%s\n' "$paths" | grep -E -- "$1" | tr '\n' ' ' | sed 's/ $//'; }

note=''
tamper="$(dirname "$0")/tamper-gate.sh"
if [ -f "$tamper" ]; then
  # A weak assertion fails the tamper gate and the author rewrites it; it
  # needs no person, so it does not raise the tier or the risk.
  found=$(GT_GATE_CHANGE_APPROVED='' sh "$tamper" "$base" "$head" 2>&1)
  [ $? -eq 1 ] && printf '%s\n' "$found" | grep '^::error title=' | grep -qv '^::error title=Weak assertion::' \
    && { add "the tamper gate has findings"; risk=high; }
else
  note="scope: no tamper-gate.sh beside this script, so protected paths were not checked."
fi
manifests=$(list "$MANIFEST_RE")
[ -n "$manifests" ] && { add "dependency manifest changed ($manifests)"; risk=high; }
human=$(list "$HUMAN_RE")
[ -n "$human" ] && { add "human-only path changed ($human)"; risk=high; }
[ "$nc" -gt "$SMALL_FILES" ] && add "$nc code files is over the limit of $SMALL_FILES"
[ "$lines" -gt "$SMALL_LINES" ] && add "$lines code lines is over the limit of $SMALL_LINES"

if [ -n "$why" ]; then tier=full
elif [ "$nc" -eq 0 ] && [ "$nt" -eq 0 ]; then tier=docs
else tier=small
fi

out=$( {
  if [ "$tier" = full ]; then
    echo "scope: tier full: $why"
    echo "scope: $summary in $base..$head"
  else
    echo "scope: tier $tier: $summary in $base..$head"
  fi
  echo "scope: risk $risk"
  [ -n "$note" ] && echo "$note"
  route "$tier"
} )
printf '%s\n' "$out"
[ -n "${GITHUB_OUTPUT:-}" ] && printf 'tier=%s\nrisk=%s\n' "$tier" "$risk" >> "$GITHUB_OUTPUT"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '```\n%s\n```\n' "$out" >> "$GITHUB_STEP_SUMMARY"
exit 0
