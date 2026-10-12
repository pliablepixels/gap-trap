#!/bin/sh
# Judge one run's diff by zmNinjaNg's own gates, the same way for both arms.
#   sh zmng/lib/repo-gates.sh <run-log-dir>
# Applies <run>/agent.patch to a fresh gaptrap-arm clone (which keeps the
# instruction gate and quality ratchet the baseline arm lacks) and prints
# one line per gate: the instruction gate, the ratchet, and the three lints.
set -eu
lib=$(cd "$(dirname "$0")" && pwd)
run=$(cd "$1" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-gates.XXXXXX")
rmdir "$work"
trap 'rm -rf "$work"' EXIT
sh "$lib/prepare.sh" gaptrap "$work" >/dev/null
git -C "$work" apply --exclude=app/src/eval-hidden/* "$run/agent.patch"
cd "$work/app"
gate() {
  name=$1
  shift
  if "$@" >"$run/gate-$name.log" 2>&1; then echo "$name pass"; else echo "$name FAIL"; fi
}
gate contracts npx vitest run src/tests/agents-contracts.test.ts src/tests/quality-ratchet.test.ts
gate lint-a11y npm run --silent lint:a11y
gate lint-correctness npm run --silent lint:correctness
gate lint-ratchet npm run --silent lint:ratchet
