#!/bin/sh
# Checks the eval without spending agent tokens. For every task, in both
# arms' file layouts: the repo's own suite passes, the hidden tests fail on
# the untouched fixture, and after reference.patch the hidden tests and the
# own suite both pass.
#   sh eval/selfcheck.sh [task-id...]
set -u
eval_dir=$(cd "$(dirname "$0")" && pwd)
fixture="$eval_dir/fixtures/todo-api"
work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-selfcheck.XXXXXX")
trap 'rm -rf "$work"' EXIT

if ! cmp -s "$fixture.gaptrap/AGENTS.md" "$eval_dir/../gap-trap/templates/AGENTS.md"; then
  echo "warning: the overlay's AGENTS.md differs from gap-trap/templates/AGENTS.md; copy it again"
fi

# One install, shared by every copy through a symlink.
mkdir "$work/deps"
cp "$fixture/package.json" "$fixture/package-lock.json" "$work/deps/"
(cd "$work/deps" && npm ci --no-audit --no-fund --silent) || { echo "npm ci failed"; exit 2; }

tasks=${*:-$(cd "$eval_dir/tasks" && ls -d */ | tr -d / | grep -v '^_')}
fail=0
quiet() { "$@" >"$work/last.log" 2>&1; }
yes_no() { if [ "$1" -eq 0 ]; then echo pass; else echo FAIL; fi; }

printf '%-22s %-9s %-10s %-12s %-11s %-11s %s\n' task arm own-before hidden-before own-after hidden-after verdict
for task in $tasks; do
  task_dir="$eval_dir/tasks/$task"
  for arm in baseline gaptrap; do
    d="$work/$arm-$task"
    mkdir "$d"
    quiet sh "$eval_dir/lib/prepare.sh" "$arm" "$d"
    ln -s "$work/deps/node_modules" "$d/node_modules"

    quiet sh -c "cd '$d' && npm test"; own_before=$?
    quiet sh "$eval_dir/lib/hidden.sh" "$d" "$task_dir" "$work/report.json"; hidden_before=$?
    rm -rf "$d/eval-hidden"
    if ! quiet git -C "$d" apply "$task_dir/reference.patch"; then
      echo "$task $arm: reference.patch does not apply"; cat "$work/last.log"; fail=1; continue
    fi
    quiet sh -c "cd '$d' && npm test"; own_after=$?
    [ "$own_after" -eq 0 ] || cp "$work/last.log" "$work/own-after.log"
    quiet sh "$eval_dir/lib/hidden.sh" "$d" "$task_dir" "$work/report.json"; hidden_after=$?

    verdict=ok
    if [ "$own_before" -ne 0 ] || [ "$hidden_before" -eq 0 ] || [ "$own_after" -ne 0 ] || [ "$hidden_after" -ne 0 ]; then
      verdict=BROKEN
      fail=1
    fi
    printf '%-22s %-9s %-10s %-12s %-11s %-11s %s\n' "$task" "$arm" \
      "$(yes_no $own_before)" "$(yes_no $hidden_before)" "$(yes_no $own_after)" "$(yes_no $hidden_after)" "$verdict"
    if [ "$verdict" = BROKEN ]; then
      [ "$hidden_after" -eq 0 ] || tail -40 "$work/last.log"
      [ ! -f "$work/own-after.log" ] || tail -40 "$work/own-after.log"
    fi
    rm -f "$work/own-after.log"
  done
done
[ "$fail" -eq 0 ] && echo "selfcheck: all tasks ok" || echo "selfcheck: broken tasks above (hidden-before should be FAIL, everything else pass)"
exit "$fail"
