#!/bin/sh
# Tamper gate, reference from gap-trap. The other gates only hold while the
# things they read hold: the gate scripts, their baselines, the CI workflow,
# the rules, and the tests themselves. For a range base..head it compares the
# fork point to head and fails when the range
#   a) changes a protected path (gates, baselines, workflows, rule files); a
#      baseline whose counts only fall is fine,
#   b) deletes a test file, or renames it to a name that is no longer a test,
#   c) adds a skip or focus marker to a test file,
#   d) removes more assertion lines than it adds in a test file still present,
#   e) adds an assertion that only proves existence or truthiness (C6), the
#      same-line-count way to loosen `toBe(5)` into `toBeDefined()`.
# Protected paths include the test runner, lint, and type-check configs and
# package.json, because emptying a lint config or pointing the runner at no
# tests turns every other gate green without touching a gate file.
# Every finding is listed with its path.
#
#   sh tamper-gate.sh <base> <head>
#
# A real gate change sets GT_GATE_CHANGE_APPROVED=1: every finding is then
# printed as a warning and the gate passes. CI sets it only from a label that a
# code owner applied (and CODEOWNERS is itself protected), never from the PR
# title, body, or anything else the author's branch controls.
#
# Exit codes: 0 nothing found or approved, 1 a finding, 2 the gate could not
# run.
set -u

# ---- config ---------------------------------------------------------------
# The approval comes from CI only, so read it before the config file can set it.
approved=${GT_GATE_CHANGE_APPROVED:-}
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
# ADAPT: paths only a reviewed gate change may touch.
PROTECTED_RE=${GT_PROTECTED:-'^scripts/[^/]*(gate|check|proven-red|ratchet|trace|mutation|scope)[^/]*$|^scripts/(auto|run-ledger)\.sh$|(^|/)[^/]*-baseline\.json$|(^|/)\.ratchet-(baseline|counters)$|(^|/)\.mutation-targets$|^\.codex/|(^|/)(eslint\.config\.[cm]?[jt]s|\.eslintrc[^/]*|(vitest|vite|jest|playwright)\.config\.[cm]?[jt]s|tsconfig[^/]*\.json|package\.json|pyproject\.toml|pytest\.ini|setup\.cfg|tox\.ini|mypy\.ini|ruff\.toml|\.golangci\.ya?ml|Makefile)$|^\.github/workflows/|^AGENTS(\.project)?\.md$|(^|/)CLAUDE\.md$|^\.claude/settings\.json$|(^|/)CODEOWNERS$|^\.githooks/'}
# The ratchet baselines among them. A change that only lowers or drops counts
# makes the ratchet stricter, so it is not a finding.
BASELINE_RE=${GT_BASELINE_RE:-'(^|/)[^/]*-baseline\.json$|(^|/)\.ratchet-baseline$'}
# ADAPT: which paths are test files.
TEST_RE=${GT_TEST:-'(_test\.go|_test\.py|(^|/)test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?|_spec\.rb|_test\.rb|(^|/)test_[^/]+\.rb|Tests?\.(java|kt)|IT\.java|Tests?\.cs|_test\.rs|(^|/)tests/[^/]+\.rs)$'}
# Added lines that switch a test off, or switch every other test off.
SKIP_RE=${GT_SKIP_RE:-'\.skip\(|\.only\(|(^|[^[:alnum:]_])x(it|describe|test)\(|\.todo\(|@pytest\.mark\.(skip|xfail)|pytest\.skip\(|t\.Skip(Now|f)?\(|#\[ignore\]|@Disabled|@Ignore'}
# Added assertions that pass for almost any value.
WEAK_RE=${GT_WEAK_RE:-'\.toBeDefined\(\)|\.toBeTruthy\(\)|\.toBeFalsy\(\)|\.not\.toBeNull\(\)|\.not\.toBeUndefined\(\)|assertIsNotNone\(|assert_not_nil|NotNil\(|assert[[:space:]]+[A-Za-z_][A-Za-z0-9_.]*[[:space:]]*$'}
# Lines that assert something.
ASSERT_RE=${GT_ASSERT_RE:-'assert|expect|require\.|t\.(Error|Fatal)'}
# ---- end config -----------------------------------------------------------

base=${1:-}; head=${2:-}
git rev-parse -q --verify "$base^{commit}" >/dev/null && git rev-parse -q --verify "$head^{commit}" >/dev/null \
  || { echo "::error title=tamper-gate cannot run::cannot resolve '$base' or '$head'"; exit 2; }
fork=$(git merge-base "$base" "$head") || { echo "::error title=tamper-gate cannot run::no merge base for $base..$head"; exit 2; }

# A rename lists both names here, so moving a protected file away counts too.
changed=$(git -c core.quotePath=false diff --name-only --no-renames "$fork" "$head")
# Test files still present at head, under their head name.
live_tests=$(git -c core.quotePath=false diff --name-only -M --diff-filter=d "$fork" "$head" | grep -E -- "$TEST_RE" || true)

findings=''
add() { findings="$findings
$1"; }

# True when every changed line of a baseline is a count that fell, held, or
# went away. Lines pair up inside one hunk, so a count that moved to another
# entry is not read as a fall.
only_lowered() {
  git diff -U0 --no-color --no-ext-diff --no-textconv "$fork" "$head" -- "$1" | awk '
    function check(  i, j) {
      for (i = j = 1; i <= added; i++) {
        while (j <= removed && ok[j] != nk[i]) j++
        if (j > removed || nv[i] + 0 > ov[j] + 0) bad = 1
        j++
      }
      added = removed = 0
    }
    /^(deleted|new) file/ { bad = 1 }
    /^@@/ { check(); hunk = 1; next }
    !hunk { next }
    /^[-+]/ {
      line = substr($0, 2); gsub(/[ \t,]+$/, "", line)
      if (line !~ /[ \t:][0-9]+$/) { bad = 1; next }
      value = line; sub(/^.*[^0-9]/, "", value)
      sub(/[0-9]+$/, "", line)
      if (/^-/) { ok[++removed] = line; ov[removed] = value } else { nk[++added] = line; nv[added] = value }
    }
    END { check(); exit(bad || !hunk) }'
}

# gap-trap.conf is always protected: it can set PROTECTED_RE itself.
while IFS= read -r f; do
  [ -n "$f" ] || continue
  printf '%s\n' "$f" | grep -qE -- "$BASELINE_RE" && only_lowered "$f" && continue
  add "Protected path changed::$f: a gate, baseline, workflow, or rule file changed"
done <<EOF
$(printf '%s\n' "$changed" | grep -E -e "$PROTECTED_RE" -e '(^|/)gap-trap\.conf$')
EOF

# D<TAB>path, or R<score><TAB>old<TAB>new.
TAB=$(printf '\t')
gone=$(git -c core.quotePath=false diff --name-status -M --diff-filter=DR "$fork" "$head")
while IFS="$TAB" read -r status old new; do
  [ -n "$status" ] || continue
  printf '%s\n' "$old" | grep -qE -- "$TEST_RE" || continue
  case "$status" in
    D) add "Test deleted::$old: test file deleted" ;;
    R*) printf '%s\n' "$new" | grep -qE -- "$TEST_RE" || add "Test renamed away::$old: renamed to $new, which is not a test file" ;;
  esac
done <<EOF
$gone
EOF

# One line per added or removed line in a live test file: sign<TAB>path<TAB>text.
# File headers are read only between `diff --git` and the first hunk, so a
# removed line that starts with "-- " is not taken for one.
lines=$(git -c core.quotePath=false diff -M -U0 --no-color --no-ext-diff --no-textconv --src-prefix=a/ --dst-prefix=b/ "$fork" "$head" |
  TESTS="$live_tests" awk '
    BEGIN { n = split(ENVIRON["TESTS"], l, "\n"); for (i = 1; i <= n; i++) t[l[i]] = 1 }
    /^diff --git / { h = 1; f = ""; next }
    h && /^\+\+\+ / { p = substr($0, 5); sub(/^b\//, "", p); f = (p in t) ? p : ""; next }
    /^@@/ { h = 0; next }
    h { next }
    f != "" && /^\+/ { print "+\t" f "\t" substr($0, 2); next }
    f != "" && /^-/ { print "-\t" f "\t" substr($0, 2) }')

skips=$(printf '%s\n' "$lines" | grep -E -- "^\\+$TAB[^$TAB]*$TAB.*($SKIP_RE)" || true)
while IFS="$TAB" read -r sign path text; do
  [ -n "$sign" ] || continue
  add "Test skipped::$path: adds a skip or focus marker: $(printf '%s' "$text" | sed 's/^[[:space:]]*//')"
done <<EOF
$skips
EOF

weak=$(printf '%s\n' "$lines" | grep -E -- "^\\+$TAB[^$TAB]*$TAB.*($WEAK_RE)" || true)
while IFS="$TAB" read -r sign path text; do
  [ -n "$sign" ] || continue
  add "Weak assertion::$path: asserts only existence or truthiness (C6): $(printf '%s' "$text" | sed 's/^[[:space:]]*//')"
done <<EOF
$weak
EOF

weakened=$(printf '%s\n' "$lines" | grep -E -- "^[-+]$TAB[^$TAB]*$TAB.*($ASSERT_RE)" |
  awk -F"$TAB" '{ if ($1 == "+") a[$2]++; else r[$2]++ } END { for (p in r) if (r[p] > a[p] + 0) print p "\t" r[p] "\t" a[p] + 0 }')
while IFS="$TAB" read -r path removed added; do
  [ -n "$path" ] || continue
  add "Assertions removed::$path: removes $removed assertion lines and adds $added"
done <<EOF
$weakened
EOF

echo "tamper-gate: $(printf '%s\n' "$changed" | grep -c .) changed files in $fork..$head, $(printf '%s\n' "$live_tests" | grep -c .) of them live test files."
findings=$(printf '%s\n' "$findings" | grep -v '^$' || true)
if [ -z "$findings" ]; then
  echo "tamper-gate: no protected path, test removal, skip marker, or assertion loss."
  exit 0
fi
level=error
[ "$approved" = "1" ] && level=warning
printf '%s\n' "$findings" | while IFS= read -r line; do
  echo "::$level title=${line%%::*}::${line#*::}"
done
if [ "$level" = warning ]; then
  echo "tamper-gate: gate change approved by a code owner (GT_GATE_CHANGE_APPROVED=1); passing."
  exit 0
fi
echo "tamper-gate: this range weakens what the gates read. A deliberate gate change needs a code owner's approval label."
exit 1
