#!/bin/sh
# Re-run a finished run's hidden tests after a task's hidden tests change.
#   sh zmng/lib/regrade.sh <run-log-dir> <task-id> <baseline|gaptrap>
# Applies <run>/agent.patch to a fresh clone of that arm and rewrites
# <run>/hidden.json. Prints the hidden test counts.
set -eu
lib=$(cd "$(dirname "$0")" && pwd)
run=$(cd "$1" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-regrade.XXXXXX")
rmdir "$work"
trap 'rm -rf "$work"' EXIT
sh "$lib/prepare.sh" "$3" "$work" >/dev/null
git -C "$work" apply --exclude=app/src/eval-hidden/* "$run/agent.patch"
sh "$lib/hidden.sh" "$work" "$lib/../tasks/$2" "$run/hidden.json" >"$run/hidden.log" 2>&1 || true
node -e 'const r=require(process.argv[1]); console.log(`${r.numPassedTests}/${r.numTotalTests}`)' "$run/hidden.json"
