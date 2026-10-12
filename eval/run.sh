#!/bin/sh
# Run the agent on eval tasks in one arm and record the results.
#   sh eval/run.sh <baseline|gaptrap|existing> [task-id...] [--trials N]
# Each run costs real agent tokens. EVAL_MODEL picks the model (the CLI's
# default when unset); EVAL_CLAUDE_FLAGS adds flags to the claude call;
# EVAL_TIMEOUT_S caps one agent run (default 1800 seconds);
# EVAL_KEEP=1 keeps each run's working copy; EVAL_SUITE=zmng runs the
# zmNinjaNg tasks in zmng/ instead of the todo-api ones.
set -eu
eval_dir=$(cd "$(dirname "$0")" && pwd)
case ${EVAL_SUITE:-todo-api} in
  todo-api) suite_dir=$eval_dir install='npm ci --no-audit --no-fund' own='npm test' ;;
  zmng) suite_dir=$eval_dir/zmng install=: own='cd app && npx vitest run && npx tsc -b' ;;
  *) echo "unknown EVAL_SUITE: $EVAL_SUITE" >&2; exit 2 ;;
esac
usage() {
  echo "usage: sh eval/run.sh <baseline|gaptrap|existing> [task-id...] [--trials N]" >&2
  exit 2
}

[ $# -ge 1 ] || usage
arm=$1
shift
case $arm in baseline | gaptrap | existing) ;; *) usage ;; esac
trials=1
tasks=
while [ $# -gt 0 ]; do
  case $1 in
    --trials)
      [ $# -ge 2 ] || usage
      trials=$2
      shift 2
      ;;
    -*) usage ;;
    *)
      tasks="$tasks $1"
      shift
      ;;
  esac
done
case $trials in '' | *[!0-9]* | 0) usage ;; esac
[ -n "$tasks" ] || tasks=$(cd "$suite_dir/tasks" && ls -d */ | tr -d / | grep -v '^_')
for task in $tasks; do
  [ -f "$suite_dir/tasks/$task/task.md" ] || { echo "no such task: $task" >&2; exit 2; }
done
command -v claude >/dev/null || { echo "the claude CLI is not on PATH" >&2; exit 2; }

mkdir -p "$suite_dir/results/runs"
for task in $tasks; do
  task_dir="$suite_dir/tasks/$task"
  trial=1
  while [ "$trial" -le "$trials" ]; do
    run_id="$arm-$task-$trial-$(date -u +%Y%m%dT%H%M%SZ)"
    logs="$suite_dir/results/runs/$run_id"
    work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-eval.XXXXXX")
    mkdir -p "$logs"
    echo "$run_id: $work"

    sh "$suite_dir/lib/prepare.sh" "$arm" "$work" || { echo "eval: prepare failed for $arm in $work" >&2; exit 2; }
    base=$(git -C "$work" rev-parse HEAD)
    (cd "$work" && eval "$install") >"$logs/install.log" 2>&1

    set +e
    start=$(date +%s)
    # EVAL_CLAUDE_FLAGS is split on spaces on purpose.
    # shellcheck disable=SC2086
    # --setting-sources project,local keeps the runner's own ~/.claude
    # (skills, plugins, MCP servers, CLAUDE.md) out of both arms.
    # perl's alarm is the timeout: macOS has no timeout(1). Exit 142 is SIGALRM.
    (cd "$work" && perl -e 'alarm shift; exec @ARGV or die "exec: $!"' "${EVAL_TIMEOUT_S:-1800}" \
      claude -p "$(cat "$task_dir/task.md")" --dangerously-skip-permissions \
      --output-format json --setting-sources project,local \
      ${EVAL_MODEL:+--model "$EVAL_MODEL"} ${EVAL_CLAUDE_FLAGS:-}) \
      >"$logs/claude.json" 2>"$logs/claude.stderr"
    agent_exit=$?
    wall_s=$(($(date +%s) - start))
    (cd "$work" && git add -A && git diff --cached "$base" -- . ':(exclude)node_modules' ':(exclude)app/node_modules') >"$logs/agent.patch" 2>&1
    (cd "$work" && eval "$own") >"$logs/own-suite.log" 2>&1
    own_exit=$?
    sh "$suite_dir/lib/hidden.sh" "$work" "$task_dir" "$logs/hidden.json" >"$logs/hidden.log" 2>&1
    hidden_exit=$?
    set -e

    ARM=$arm TASK=$task TRIAL=$trial RUN_ID=$run_id LOGS=$logs WALL_S=$wall_s \
      AGENT_EXIT=$agent_exit OWN_EXIT=$own_exit HIDDEN_EXIT=$hidden_exit \
      node "$eval_dir/lib/record.mjs" >>"$suite_dir/results/$arm.jsonl"
    tail -n 1 "$suite_dir/results/$arm.jsonl"
    [ "${EVAL_KEEP:-}" = 1 ] || rm -rf "$work"
    trial=$((trial + 1))
  done
done
