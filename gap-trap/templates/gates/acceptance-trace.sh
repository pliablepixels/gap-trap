#!/bin/sh
# Acceptance trace (AGENTS.md P1, P2), reference from gap-trap. Needs git and
# perl. Reads PR_BODY from the environment (CI passes it through `env:`, never
# by interpolating into the run script: a body is attacker-controlled text).
#
#   PR_BODY="$(cat body.md)" sh acceptance-trace.sh <base> <head>
#
# Every list line (`- ` or `* `) under `## Acceptance` carries an ID such as
# [A1], and each ID appears literally in a unit or end-to-end test file added
# or modified in base..head, so each promise in the PR body points at the test
# that checks it. A line whose behavior an existing gate already covers (P2)
# says so with `no-test: <reason>` instead; it still needs an ID and is
# reported as a warning, not traced.
#
# Exit codes: 0 every line traced or excused, 1 a line has no ID, a duplicate
# ID, or no test naming its ID, 2 the check could not run.
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
# ADAPT: keep these the same as proven-red.sh.
UNIT_TEST_RE=${GT_UNIT_TEST_RE:-'(_test\.go|_test\.py|/test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?|_spec\.rb|Test\.java|Tests?\.cs|_test\.rs)$'}
E2E_TEST_RE=${GT_E2E_TEST_RE:-'(^|/)(e2e|steps|features)/'}
# ---- end config -----------------------------------------------------------

# Without perl the section comes back empty and every PR reads as having no
# acceptance lines, so say what is wrong instead of guessing a verdict.
command -v perl >/dev/null 2>&1 || { echo "::error title=acceptance-trace cannot run::perl is not installed"; exit 2; }
: "${PR_BODY:?PR_BODY is required}"
[ "$#" -eq 2 ] || { echo "usage: PR_BODY=... sh acceptance-trace.sh <base> <head>"; exit 2; }
base=$1; head=$2

fork=$(git merge-base "$base" "$head") || { echo "acceptance-trace: no merge base for $base..$head"; exit 2; }
tests=$(git diff --name-only --diff-filter=d "$fork..$head" | grep -E -e "$UNIT_TEST_RE" -e "$E2E_TEST_RE" || true)

lines=$(printf '%s\n' "$PR_BODY" \
  | awk '$0 ~ "^##[[:space:]]*Acceptance" {f=1;next} /^##[[:space:]]/{f=0} f' \
  | perl -0pe 's/<!--.*?-->//gs' \
  | grep -E '^[[:space:]]*[-*][[:space:]]' || true)
if [ -z "$lines" ]; then
  echo "::error title=No acceptance lines to trace::'## Acceptance' has no list lines (- or *); traced 0 lines."
  exit 1
fi

total=0
traced=0
excused=0
bad=0
seen=' '
while IFS= read -r line; do
  total=$((total + 1))
  line=$(printf '%s' "$line" | sed 's/^[[:space:]]*//')
  id=$(printf '%s' "$line" | grep -oE '\[A[0-9]+\]' | head -1)
  if [ -z "$id" ]; then
    echo "::error title=Acceptance line without an ID::Give this line an ID such as [A1]: $line"
    bad=$((bad + 1)); continue
  fi
  case "$seen" in
    *" $id "*) echo "::error title=Duplicate acceptance ID::$id is used on more than one line: $line"; bad=$((bad + 1)); continue ;;
  esac
  seen="$seen$id "
  if printf '%s' "$line" | grep -qE 'no-test:[[:space:]]*[^[:space:]]'; then
    echo "::warning title=Acceptance line without a test::$id is excused from tracing: $line"
    excused=$((excused + 1)); continue
  fi
  # $tests splits on whitespace on purpose, as $unit does in proven-red.sh.
  if [ -n "$tests" ] && git grep -q -F -e "$id" "$head" -- $tests; then
    traced=$((traced + 1))
  else
    echo "::error title=Acceptance line not traced::No test file changed in $base..$head contains $id: $line"
    bad=$((bad + 1))
  fi
done <<EOF
$lines
EOF

echo "acceptance-trace: $total acceptance line(s), $traced traced to $(printf '%s\n' "$tests" | grep -c .) changed test file(s), $excused excused by no-test, $bad failed."
[ "$bad" -eq 0 ] || exit 1
exit 0
