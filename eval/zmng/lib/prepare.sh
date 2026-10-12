#!/bin/sh
# Build one arm's starting repo for the zmNinjaNg suite in an empty directory.
#   sh zmng/lib/prepare.sh <baseline|gaptrap> <dir>
# Clones ZMNG_REPO (default ~/fiddle/zmNinjaNg) at ZMNG_REF (default HEAD)
# with its history, which one of the repo's own tests reads, and links its
# app/node_modules, so the source repo needs one install.
# The baseline arm loses the gap-trap instructions and the instruction gate.
# The gaptrap arm keeps them and gains the stop gate.
set -eu
eval_dir=$(cd "$(dirname "$0")/../.." && pwd)
arm=$1
dir=$2
repo=${ZMNG_REPO:-$HOME/fiddle/zmNinjaNg}

[ -d "$repo/app/node_modules" ] || { echo "prepare: run npm ci in $repo/app first" >&2; exit 2; }
git clone -q --local "$repo" "$dir"
git -C "$dir" checkout -q -B main "${ZMNG_REF:-HEAD}"
# The agent runs with permissions skipped; no remote means no push can reach
# the source repo.
git -C "$dir" remote remove origin
ln -s "$repo/app/node_modules" "$dir/app/node_modules"
cd "$dir"
if [ "$arm" = baseline ]; then
  # The instruction gate and the quality ratchet (which reads the glossary)
  # go with the instructions.
  rm -rf AGENTS.md AGENTS.project.md CLAUDE.md agents .husky \
    app/src/tests/agents-contracts.test.ts app/src/tests/quality-ratchet.test.ts
else
  cp "$eval_dir/../gap-trap/templates/gates/stop-gate.sh" scripts/stop-gate.sh
  node -e '
    const fs = require("fs");
    const s = JSON.parse(fs.readFileSync(".claude/settings.json", "utf8"));
    const h = [{ hooks: [{ type: "command", command: process.argv[1], timeout: 600 }] }];
    s.hooks = { Stop: h, SubagentStop: h };
    fs.writeFileSync(".claude/settings.json", JSON.stringify(s, null, 2) + "\n");
  ' "GT_GATES_CMD='cd app && npx vitest run && npx tsc -b' sh \"\$CLAUDE_PROJECT_DIR\"/scripts/stop-gate.sh"
fi
git config user.name eval
git config user.email eval@example.invalid
printf 'app/node_modules\n' >> .git/info/exclude
git add -A
git commit -qm "chore: workspace setup"
# Branch off the arm's commit with main as its upstream, so the stop gate
# counts only the agent's work.
git checkout -qb gt/eval --track main
