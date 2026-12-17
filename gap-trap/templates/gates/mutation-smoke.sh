#!/bin/sh
# Mutation smoke, reference from gap-trap. Breaks the code on purpose, one
# hand-picked spot at a time, and requires the tests to notice. A test suite
# that stays green while the code it guards is wrong cannot catch that bug.
#
#   sh mutation-smoke.sh [targets-file]       default .mutation-targets
#
# Each target is one line, file|from|to|test command, for example:
#   src/price.go|total > 0|total >= 0|go test ./src
#   app/auth.py|return True|return False|python -m pytest tests/test_auth.py
# Blank lines and lines starting with # are skipped. `from` and `to` are
# literal text, not patterns, and cannot hold a `|`; the command may. The
# first occurrence of `from` in the file is replaced by `to`, the command runs
# from the current directory, and a non-zero exit means the mutant was killed.
# The command first runs once on the unmutated file and must pass there
# (else "baseline red", exit 2): a broken command would read as a kill.
# The original file is always put back, also on Ctrl-C.
#
# A `from` no longer in the file is a stale target and stops the gate: the
# code moved and the target has to move with it.
#
# Exit codes: 0 every mutant killed, 1 a mutant survived, 2 the gate could not
# run (missing or empty targets file, malformed or stale target, a baseline
# red, a command that could not be run or was killed).
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
TARGETS=${1:-${GT_MUTATION_TARGETS:-.mutation-targets}}   # ADAPT: where the targets live
# ---- end config -----------------------------------------------------------

[ -f "$TARGETS" ] || { echo "::error title=mutation-smoke cannot run::no targets file $TARGETS"; exit 2; }

backup=''
active=''
restore() {
  if [ -n "$active" ]; then cp -p "$backup" "$active"; active=''; fi
  [ -z "$backup" ] || rm -f "$backup" "$backup.new"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
backup=$(mktemp "${TMPDIR:-/tmp}/mutation-smoke-XXXXXX") || { echo "mutation-smoke: cannot make a backup file"; exit 2; }

total=0
killed=0
survived=0
n=0
while IFS= read -r line || [ -n "$line" ]; do
  n=$((n + 1))
  case "$(printf '%s' "$line" | tr -d '[:space:]')" in ''|'#'*) continue ;; esac
  case "$line" in
    *'|'*'|'*'|'*) ;;
    *) echo "::error title=Malformed mutation target::$TARGETS:$n is not file|from|to|test command"; exit 2 ;;
  esac
  file=${line%%|*}; rest=${line#*|}
  from=${rest%%|*}; rest=${rest#*|}
  to=${rest%%|*};   cmd=${rest#*|}
  if [ -z "$file" ] || [ -z "$from" ] || [ -z "$cmd" ]; then
    echo "::error title=Malformed mutation target::$TARGETS:$n needs a file, a from and a test command"; exit 2
  fi
  [ -f "$file" ] || { echo "::error title=Stale mutation target::$TARGETS:$n names $file, which does not exist"; exit 2; }

  cp -p "$file" "$backup" || { echo "mutation-smoke: cannot back up $file"; exit 2; }
  # index() and substr() treat both strings as plain text; ENVIRON keeps awk
  # from reading backslash escapes the way -v would.
  if ! F=$from T=$to awk '!done && (i = index($0, ENVIRON["F"])) {
      $0 = substr($0, 1, i - 1) ENVIRON["T"] substr($0, i + length(ENVIRON["F"])); done = 1
    } { print } END { exit !done }' "$backup" > "$backup.new"; then
    echo "::error title=Stale mutation target::$TARGETS:$n: \"$from\" is not in $file; move the target with the code"
    exit 2
  fi
  # The command must pass on the unmutated code first, or a broken command
  # reads as a killed mutant.
  out=$(sh -c "$cmd" </dev/null 2>&1); code=$?
  if [ "$code" -ne 0 ]; then
    printf '%s\n' "$out"
    echo "::error title=mutation-smoke cannot run::baseline red: $file: the test command fails on the unmutated code (exit $code, $TARGETS:$n)"
    exit 2
  fi
  active=$file
  cat "$backup.new" > "$file" || { echo "mutation-smoke: cannot write the mutant into $file"; exit 2; }

  # stdin is the targets file; keep the command off it.
  out=$(sh -c "$cmd" </dev/null 2>&1); code=$?
  cp -p "$backup" "$file" || { echo "mutation-smoke: cannot restore $file"; exit 2; }
  active=''

  total=$((total + 1))
  label="$file: \"$from\" -> \"$to\""
  case "$code" in
    126|127) printf '%s\n' "$out"; echo "::error title=mutation-smoke cannot run::$TARGETS:$n: the test command could not be run (exit $code)"; exit 2 ;;
  esac
  if [ "$code" -gt 128 ]; then
    printf '%s\n' "$out"; echo "::error title=mutation-smoke cannot run::$TARGETS:$n: the test command was killed (exit $code)"; exit 2
  fi
  if [ "$code" -eq 0 ]; then
    survived=$((survived + 1))
    echo "::error title=Mutant survived::$label: the tests still pass with this change ($TARGETS:$n)"
  else
    killed=$((killed + 1))
    echo "mutation-smoke: killed  $label (exit $code)"
  fi
done < "$TARGETS"

if [ "$total" -eq 0 ]; then
  echo "::error title=mutation-smoke cannot run::$TARGETS holds no targets; a smoke that mutated nothing proves nothing"
  exit 2
fi
echo "mutation-smoke: $total target(s), $killed killed, $survived survived."
[ "$survived" -eq 0 ] || exit 1
exit 0
