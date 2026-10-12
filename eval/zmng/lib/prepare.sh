#!/bin/sh
# Build one arm's starting repo for the zmNinjaNg suite in an empty directory.
#   sh zmng/lib/prepare.sh <baseline|gaptrap> <dir>
# Clones ZMNG_REPO (default ~/fiddle/zmNinjaNg) at ZMNG_REF (default HEAD)
# with its history, which one of the repo's own tests reads, and links its
# app/node_modules, so the source repo needs one install.
# The baseline arm loses the gap-trap instructions and the instruction gate.
# The existing arm is the repo as it is, with the gap-trap it already has.
# The gaptrap arm adds this branch's changes: the stop gate and P3.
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
if [ "$arm" = existing ]; then
  :
elif [ "$arm" = baseline ]; then
  # The instruction gate and the quality ratchet (which reads the glossary)
  # go with the instructions.
  rm -rf AGENTS.md AGENTS.project.md CLAUDE.md agents .husky \
    app/src/tests/agents-contracts.test.ts app/src/tests/quality-ratchet.test.ts
else
  # The stop gate runs the covering gates: tests related to the changed app
  # files, the two gates that scan the whole tree (related tests never reach
  # them), and the type check. It is baked into the script rather than
  # passed in GT_GATES_CMD, so the agent's own run and the hook's match.
  node -e '
    const fs = require("fs");
    const [tpl, cover] = process.argv.slice(1);
    const def = "npx vitest related --run \"$@\" && npm run --silent gates:fast";
    const src = fs.readFileSync(tpl, "utf8");
    if (!src.includes(def)) throw new Error("stop-gate.sh default gates line moved");
    fs.writeFileSync("scripts/stop-gate.sh", src.replace(def, cover));
    const s = JSON.parse(fs.readFileSync(".claude/settings.json", "utf8"));
    const h = [{ hooks: [{ type: "command", command: "sh \"$CLAUDE_PROJECT_DIR\"/scripts/stop-gate.sh", timeout: 600 }] }];
    s.hooks = { Stop: h, SubagentStop: h };
    fs.writeFileSync(".claude/settings.json", JSON.stringify(s, null, 2) + "\n");
  ' "$eval_dir/../gap-trap/templates/gates/stop-gate.sh" \
    '(cd app && npx vitest related --run $(printf "%s\n" "$@" | sed -n "s|^app/||p") src/tests/agents-contracts.test.ts src/tests/quality-ratchet.test.ts && npx tsc -b)'
  # P3 and the verification line as gap-trap's templates now word them, the
  # change a `gap-trap refine` would bring to this repo.
  node -e '
    const fs = require("fs");
    const tpl = fs.readFileSync(process.argv[1], "utf8");
    const p3 = tpl.match(/^- P3\.[\s\S]*?(?=^- P4\.)/m)[0];
    const a = fs.readFileSync("AGENTS.md", "utf8");
    const old = a.match(/^- P3\.[\s\S]*?(?=^- P4\.)/m)[0];
    fs.writeFileSync("AGENTS.md", a.replace(old, p3));
    const v = "Per commit, run what the change touches; `npm run gates` before push or PR.";
    const pr = fs.readFileSync("AGENTS.project.md", "utf8");
    if (!pr.includes(v)) throw new Error("AGENTS.project.md verification line moved");
    fs.writeFileSync("AGENTS.project.md", pr.replace(v,
      "Per commit and before handing off, `sh scripts/stop-gate.sh` (the gates\ncovering the change); `npm run gates` once, before push or PR."));
  ' "$eval_dir/../gap-trap/templates/AGENTS.md"
fi
git config user.name eval
git config user.email eval@example.invalid
printf 'app/node_modules\n' >> .git/info/exclude
git add -A
git commit -q --allow-empty -m "chore: workspace setup"
# Branch off the arm's commit with main as its upstream, so the stop gate
# counts only the agent's work.
git checkout -qb gt/eval --track main
