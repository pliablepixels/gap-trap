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
# A green run leaves a stamp: the commit the branch forked from, and the
# content of every file changed since. A later run on the same content passes
# without running the gates again, so an agent can verify by running this
# script itself, commit, and end its turn, and the gates run once.
#
# A change to documentation and instruction files alone runs
# GT_DOCS_GATES_CMD when the repo sets it.
#
# The first block of a red streak goes into the run ledger, so refine sees
# what ordinary sessions trip over and not only build runs.
#
# A gate that stays red would block forever, so after GT_STOP_MAX blocks in a
# row the hook lets the agent stop and prints that the gates are still red;
# a pass resets the count. The pre-commit hook and CI still refuse the change.
#
# Exit codes: 0 stop allowed, 2 stop blocked (gates red or could not run).
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
here=$(cd "$(dirname "$0")" && pwd)
conf="$here/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
STOP_MAX=${GT_STOP_MAX:-3}
# Same pattern as scope.sh.
DOC_RE=${GT_DOC_RE:-'(^|/)docs?/|\.(md|mdx|rst|adoc)$'}
# ADAPT: the gates covering a change: the tests related to the changed files,
# then gates:fast (the instruction gate, the ratchet, the type check). Changed
# paths arrive as arguments.
run_gates() {
  npx vitest related --run "$@" && npm run --silent gates:fast
  # python -m pytest --testmon && sh scripts/instruction-gate.sh && sh scripts/ratchet.sh
  # go test $(printf '%s\n' "$@" | grep '\.go$' | xargs -n1 dirname | sort -u | sed 's|^|./|') && make gates-fast
}
command -v stop_gate_run_gates >/dev/null && run_gates() { stop_gate_run_gates "$@"; }
# ---- end config -----------------------------------------------------------

top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$top" || exit 0
git_dir=$(git rev-parse --git-dir)
count_file="$git_dir/gap-trap-stop-blocks"
stamp_file="$git_dir/gap-trap-green"

base=$(git rev-parse --abbrev-ref '@{upstream}' 2>/dev/null \
  || git symbolic-ref -q --short refs/remotes/origin/HEAD \
  || { git rev-parse -q --verify main >/dev/null && echo main; } \
  || { git rev-parse -q --verify master >/dev/null && echo master; })
fork=$(git merge-base "${base:-HEAD}" HEAD 2>/dev/null || git rev-parse -q --verify HEAD)
# Every path that differs from the fork point, deleted ones included.
touched=$( {
  git -c core.quotePath=false diff --name-only --no-renames HEAD 2>/dev/null
  git -c core.quotePath=false ls-files --others --exclude-standard
  [ -n "$fork" ] && git -c core.quotePath=false diff --name-only --no-renames "$fork" HEAD 2>/dev/null
} | sort -u)
changed=$(printf '%s\n' "$touched" | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done)

if [ -z "$changed" ]; then
  rm -f "$count_file"
  echo "stop-gate: 0 changed files, no gates to run."
  exit 0
fi

n=$(printf '%s\n' "$changed" | wc -l | tr -d ' ')
state=$( {
  printf '%s\n' "${GT_GATES_CMD:-}" "${GT_DOCS_GATES_CMD:-}" "$fork" "$touched"
  printf '%s\n' "$touched" | while IFS= read -r f; do
    if [ -x "$f" ]; then echo x; else echo -; fi
    # A path that is no file is deleted, a link to a directory, or a submodule.
    [ -f "$f" ] || { readlink "$f" || { [ -d "$f" ] && git -C "$f" rev-parse HEAD; } || echo gone; }
  done
  printf '%s\n' "$changed" | git hash-object --stdin-paths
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
if [ -n "${GT_DOCS_GATES_CMD:-}" ] && ! printf '%s\n' "$touched" | grep -qvE -- "$DOC_RE"; then
  out=$(sh -c "$GT_DOCS_GATES_CMD" stop-gate "$@" 2>&1)
elif [ -n "${GT_GATES_CMD:-}" ]; then
  out=$(sh -c "$GT_GATES_CMD" stop-gate "$@" 2>&1)
else
  out=$(run_gates "$@" 2>&1)
fi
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
ledger="$here/run-ledger.sh"
if [ "$blocks" -eq 1 ] && [ -f "$ledger" ]; then
  esc=$(printf '\033')
  plain=$(printf '%s\n' "$out" | sed "s/$esc\[[0-9;]*m//g" | grep '[^[:space:]]')
  line=$(printf '%s\n' "$plain" | grep -m 1 -E 'FAIL|not ok|error TS|^E  |Error:' || printf '%s\n' "$plain" | tail -n 1)
  sh "$ledger" add mode=stop status=red red=stop-gate "finding=gate: $(printf '%.200s' "$line")" >/dev/null 2>&1
fi
case $status in
  126|127|1[2-9][0-9]) why="the gates could not run (exit $status)" ;;
  *) why="a gate is red (exit $status)" ;;
esac
{
  echo "stop-gate: $why over $n changed file(s); fix the cause before stopping (AGENTS.md P3, P4). Block $blocks of $STOP_MAX."
  printf '%s\n' "$out" | tail -n "${GT_STOP_TAIL:-60}"
} >&2
exit 2
