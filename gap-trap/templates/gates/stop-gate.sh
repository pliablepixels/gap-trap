#!/bin/sh
# Stop gate (AGENTS.md P3), reference from gap-trap. A Claude Code `Stop` hook:
# when the agent tries to end its turn with uncommitted or unpushed changes,
# it runs the gates that cover them, and a red gate blocks the stop. Exit 2
# hands stderr back to the agent as the reason it cannot stop yet, so "done"
# can no longer be said over a failing test.
#
#   .claude/settings.json:
#   {"hooks": {"Stop": [{"hooks": [{"type": "command",
#     "command": "sh \"$CLAUDE_PROJECT_DIR\"/scripts/stop-gate.sh"}]}]}}
#
# Changed means: differs from HEAD (staged, unstaged, untracked) or sits in
# commits not on the upstream branch, or, on a branch with no upstream yet,
# not on the default branch. Nothing changed, nothing to run.
#
# Subagents end with SubagentStop, not Stop, so wire the same command under
# both or a subagent's "done" is ungated.
#
# A green run leaves a stamp of the working state (HEAD, the diff against it,
# every untracked file, and GT_GATES_CMD), and a later run on the same state passes without
# running the gates again. So an agent can verify by running this script
# itself, and the hook at the end of its turn costs nothing.
#
# A gate that stays red would block forever, so after GT_STOP_MAX blocks in a
# row the hook lets the agent stop and prints that the gates are still red;
# a pass resets the count. The pre-commit hook and CI still refuse the change.
#
# Exit codes: 0 stop allowed, 2 stop blocked (gates red or could not run).
set -u

# ---- config ---------------------------------------------------------------
STOP_MAX=${GT_STOP_MAX:-3}
# ADAPT: the gates covering a change: the tests related to the changed files,
# then gates:fast (the instruction gate, the ratchet, the type check). Changed
# paths arrive as arguments.
run_gates() {
  if [ -n "${GT_GATES_CMD:-}" ]; then sh -c "$GT_GATES_CMD" stop-gate "$@"; return; fi
  npx vitest related --run "$@" && npm run --silent gates:fast
  # python -m pytest --testmon && sh scripts/instruction-gate.sh && sh scripts/ratchet.sh
  # go test $(printf '%s\n' "$@" | grep '\.go$' | xargs -n1 dirname | sort -u | sed 's|^|./|') && make gates-fast
}
# ---- end config -----------------------------------------------------------

top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$top" || exit 0
git_dir=$(git rev-parse --git-dir)
count_file="$git_dir/gap-trap-stop-blocks"
stamp_file="$git_dir/gap-trap-green"

changed=$( {
  git diff --name-only HEAD 2>/dev/null
  git ls-files --others --exclude-standard
  base=$(git rev-parse --abbrev-ref '@{upstream}' 2>/dev/null \
    || git symbolic-ref -q --short refs/remotes/origin/HEAD \
    || { git rev-parse -q --verify main >/dev/null && echo main; } \
    || { git rev-parse -q --verify master >/dev/null && echo master; })
  [ -n "$base" ] && git diff --name-only "$base...HEAD" 2>/dev/null
} | sort -u | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done)

if [ -z "$changed" ]; then
  rm -f "$count_file"
  echo "stop-gate: 0 changed files, no gates to run."
  exit 0
fi

n=$(printf '%s\n' "$changed" | wc -l | tr -d ' ')
state=$( {
  printf '%s\n' "${GT_GATES_CMD:-}"
  git rev-parse HEAD
  git diff HEAD --binary
  git ls-files --others --exclude-standard | while IFS= read -r f; do
    printf '%s ' "$f"; git hash-object -- "$f"
  done
} 2>/dev/null | git hash-object --stdin)
if [ "$state" = "$(cat "$stamp_file" 2>/dev/null)" ]; then
  echo "stop-gate: $n changed file(s), unchanged since the last green run."
  exit 0
fi
# Split on newlines only, so a path with a space stays one argument.
set -f; IFS='
'
# shellcheck disable=SC2086
set -- $changed
set +f; unset IFS
out=$(run_gates "$@" 2>&1)
status=$?

if [ "$status" -eq 0 ]; then
  rm -f "$count_file"
  echo "$state" > "$stamp_file"
  echo "stop-gate: gates green over $n changed file(s)."
  exit 0
fi

blocks=$(( $(cat "$count_file" 2>/dev/null || echo 0) + 1 ))
if [ "$blocks" -gt "$STOP_MAX" ]; then
  rm -f "$count_file"
  echo "stop-gate: gates still red after $STOP_MAX blocked stops; letting the turn end. Report the red gate, do not claim the work is done." >&2
  exit 0
fi
echo "$blocks" > "$count_file"
case $status in
  126|127|1[2-9][0-9]) why="the gates could not run (exit $status)" ;;
  *) why="a gate is red (exit $status)" ;;
esac
{
  echo "stop-gate: $why over $n changed file(s); fix the cause before stopping (AGENTS.md P3, P4). Block $blocks of $STOP_MAX."
  printf '%s\n' "$out" | tail -n "${GT_STOP_TAIL:-60}"
} >&2
exit 2
