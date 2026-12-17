#!/bin/sh
# Docs gate (AGENTS.md P10: docs move with behavior), reference from gap-trap.
# For a range base..head that holds a `feat` or `fix` (a commit subject in the
# range, or PR_TITLE) and changes code, the range must also change a
# documentation file or give a written reason for changing none: a `## Docs`
# section with content in PR_BODY (HTML comments removed), or a `Docs:` line
# in any commit message in the range. Test files and docs are not code here,
# so a test-only or docs-only range passes.
#
#   PR_TITLE='feat: x' PR_BODY="$(cat body.md)" sh docs-gate.sh <base> <head>
#
# PR_TITLE and PR_BODY are optional (a local run has none) and come through
# `env:` in CI, never interpolated into the run script: both are
# attacker-controlled.
#
# The gate cannot tell whether the doc that changed is the right one. It makes
# the range answer the question; the Standards review judges the answer.
#
# Exit codes: 0 docs moved, a reason is given, or the range needs none, 1 code
# changed with neither, 2 the gate could not run.
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
# ADAPT: which paths are documentation. Same pattern as scope.sh.
DOC_RE=${GT_DOC_RE:-'(^|/)docs?/|\.(md|mdx|rst|adoc)$'}
# Same pattern as the tamper gate's TEST_RE.
TEST_RE=${GT_TEST:-'(_test\.go|_test\.py|(^|/)test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?|_spec\.rb|_test\.rb|(^|/)test_[^/]+\.rb|Tests?\.(java|kt)|IT\.java|Tests?\.cs|_test\.rs|(^|/)tests/[^/]+\.rs)$'}
# Conventional-commit types whose behavior a reader may need explained.
TYPE_RE='^(feat|fix)(\([^)]*\))?!?:'
# ---- end config -----------------------------------------------------------

base=${1:-}; head=${2:-}
git rev-parse -q --verify "$base^{commit}" >/dev/null && git rev-parse -q --verify "$head^{commit}" >/dev/null \
  || { echo "::error title=docs-gate cannot run::cannot resolve '$base' or '$head'"; exit 2; }
fork=$(git merge-base "$base" "$head") || { echo "::error title=docs-gate cannot run::no merge base for $base..$head"; exit 2; }

if ! { git log --format=%s "$fork..$head"; printf '%s\n' "${PR_TITLE:-}"; } | grep -qE -- "$TYPE_RE"; then
  echo "docs-gate: no feat or fix in $fork..$head, no docs needed."
  exit 0
fi

paths=$(git -c core.quotePath=false diff --name-only --no-renames "$fork" "$head")
docs=$(printf '%s\n' "$paths" | grep -Ev -- "$TEST_RE" | grep -Ec -- "$DOC_RE")
code=$(printf '%s\n' "$paths" | grep -Ev -- "$TEST_RE" | grep -Ev -- "$DOC_RE" | grep -c .)
echo "docs-gate: $code code files and $docs doc files changed in $fork..$head."
[ "$code" -eq 0 ] && exit 0
[ "$docs" -gt 0 ] && exit 0

if git log --format=%B "$fork..$head" | grep -qE '^Docs:[[:space:]]*[^[:space:]]'; then
  echo "docs-gate: a commit in the range gives a Docs: reason."
  exit 0
fi

if [ -n "${PR_BODY:-}" ]; then
  # Same guard as pr-body-check.sh: without perl the section reads as empty and
  # the PR would fail for a reason it did not earn.
  command -v perl >/dev/null 2>&1 || { echo "::error title=docs-gate cannot run::perl is not installed"; exit 2; }
  reason=$(printf '%s' "$PR_BODY" | awk '$0 ~ "^##[[:space:]]*Docs" {f=1;next} /^##[[:space:]]/{f=0} f' | perl -0pe 's/<!--.*?-->//gs' | tr -d '[:space:]')
  if [ -n "$reason" ]; then
    echo "docs-gate: the PR body's ## Docs section gives the reason."
    exit 0
  fi
fi

echo "::error title=Docs did not move::This feat or fix changes $code code files and no documentation (AGENTS.md P10). Update the user or developer docs in the same PR, or say why none change in a '## Docs' section of the PR body or a 'Docs: <why>' line in a commit message."
exit 1
