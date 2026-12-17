#!/bin/sh
# Flake check, reference from gap-trap. Needs git and the repo's test command.
# For a range base..head it takes the unit test files added or modified since
# the fork point and runs each one GT_FLAKE_RUNS times (default 5) in a
# worktree at head. A test that passes some runs and fails others guards
# nothing: its red is noise, and so is its green.
#
#   sh flake-check.sh <base> <head>
#
# Repeat runs in the same order hide order-dependent tests. Where the runner
# can shuffle, put it in run_tests:
#   vitest   npx vitest run --sequence.shuffle "$1"
#   pytest   python -m pytest -p randomly "$1"     (needs pytest-randomly)
#   go       go test -shuffle=on "$(dirname "./$1")"
#   cargo    no shuffle; repeat runs only catch timing flakes
#
# Exit codes: 0 every run passed or no test changed, 1 a test failed at least
# one run, 2 the gate could not run.
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
APP_DIR=${GT_APP_DIR:-.}                            # ADAPT: where the test command runs
# ADAPT: which changed paths are unit tests. Keep it the same as proven-red.sh.
UNIT_TEST_RE=${GT_UNIT_TEST_RE:-'(_test\.go|_test\.py|/test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?|_spec\.rb|Test\.java|Tests?\.cs|_test\.rs)$'}
RUNS=${GT_FLAKE_RUNS:-5}
# ADAPT: run one test file. Go tests run by package, so map the file to its dir.
run_tests() {   # $1 = one changed unit test path relative to APP_DIR
  npx vitest run --sequence.shuffle "$1"
  # go test -count=1 -shuffle=on "$(dirname "./$1")"   # -count=1: no cached result
  # python -m pytest "$1"
  # cargo test            # rust: cannot select by file; runs all
}
command -v flake_check_run_tests >/dev/null && run_tests() { flake_check_run_tests "$@"; }
# ---- end config -----------------------------------------------------------

[ "$#" -eq 2 ] || { echo "usage: sh flake-check.sh <base> <head>"; exit 2; }
base=$1; head=$2
case "$RUNS" in
  ''|*[!0-9]*|0) echo "flake-check: GT_FLAKE_RUNS must be a positive whole number, got \"$RUNS\"."; exit 2 ;;
esac

fork=$(git merge-base "$base" "$head") || { echo "flake-check: no merge base for $base..$head"; exit 2; }
# A test deleted at head has nothing to run.
unit=$(git diff --name-only --diff-filter=d "$fork..$head" | grep -E -- "$UNIT_TEST_RE" || true)
if [ -z "$unit" ]; then
  echo "flake-check: no unit test file added or modified in $base..$head; ran nothing."
  exit 0
fi

# Run at head, not at whatever the local checkout holds.
worktree=$(mktemp -d "${TMPDIR:-/tmp}/flake-check-XXXXXX") || { echo "flake-check: cannot make a worktree dir"; exit 2; }
trap 'git worktree remove --force "$worktree" 2>/dev/null || rm -rf "$worktree"' EXIT
git worktree add --detach -q "$worktree" "$head" || { echo "flake-check: git worktree add failed; the gate cannot run."; exit 2; }
# ADAPT: share installed dependencies with the worktree instead of reinstalling.
mkdir -p "$worktree/$APP_DIR"
for d in node_modules .venv vendor; do
  [ -e "$APP_DIR/$d" ] && ln -s "$(cd "$APP_DIR" && pwd)/$d" "$worktree/$APP_DIR/$d"
done

count=0
flaky=0
for f in $unit; do
  rel=${f#"$APP_DIR"/}
  count=$((count + 1))
  passes=0
  first_fail=''
  i=0
  while [ "$i" -lt "$RUNS" ]; do
    i=$((i + 1))
    out=$(cd "$worktree/$APP_DIR" && run_tests "$rel" 2>&1); code=$?
    case "$code" in
      0) passes=$((passes + 1)); continue ;;
      126|127) printf '%s\n' "$out"; echo "flake-check: the test command could not be run for $rel (exit $code)."; exit 2 ;;
    esac
    if [ "$code" -gt 128 ]; then printf '%s\n' "$out"; echo "flake-check: the test command was killed for $rel (exit $code)."; exit 2; fi
    [ -n "$first_fail" ] || first_fail="run $i exited $code:
$out"
  done
  if [ "$passes" -eq "$RUNS" ]; then
    echo "flake-check: $rel passed $passes/$RUNS runs."
  else
    flaky=$((flaky + 1))
    echo "--- $rel, $first_fail"
    echo "::error title=Flaky or failing test::flake-check: $rel passed $passes/$RUNS runs."
  fi
done

echo "flake-check: ran $count changed test file(s) $RUNS times each; $flaky did not pass every run."
[ "$flaky" -eq 0 ] || exit 1
exit 0
