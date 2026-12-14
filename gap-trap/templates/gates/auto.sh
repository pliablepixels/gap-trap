#!/bin/sh
# Auto mode, reference from gap-trap. Not a gate. With the flag set, a Claude
# Code `UserPromptSubmit` hook prints one instruction before each prompt of
# the user: run a change to the repository as `gap-trap build` and a look at a
# pull request as `gap-trap review`. The user then asks for work in plain
# words and the run still goes through the route, the reviews, and the PR.
#
#   sh scripts/auto.sh on | off | status | hook
#
#   .claude/settings.json:
#   {"hooks": {"UserPromptSubmit": [{"hooks": [{"type": "command",
#     "command": "sh \"$CLAUDE_PROJECT_DIR\"/scripts/auto.sh hook"}]}]}}
#
# The flag is the empty file gap-trap-auto in the git common directory: one
# per clone, shared by its worktrees, never committed, so one person turning
# it on changes nothing for anyone else.
#
# The hook runs for a prompt the user types, not for the task a build or
# review run hands to a subagent, so a run does not start a second run.
#
# Exit codes: 0 done (hook: always, it must never block a prompt),
# 2 usage or not a git repository.
set -u

cmd=${1:-status}
dir=$(git rev-parse --git-common-dir 2>/dev/null) || {
  [ "$cmd" = hook ] && exit 0
  echo "auto: not a git repository" >&2
  exit 2
}
flag="$dir/gap-trap-auto"

case $cmd in
  on)
    : > "$flag"
    echo "auto: on for this clone. Plain requests now run as gap-trap build or review; sh scripts/auto.sh off stops that."
    ;;
  off)
    rm -f "$flag"
    echo "auto: off."
    ;;
  status)
    if [ -f "$flag" ]; then echo on; else echo off; fi
    ;;
  hook)
    [ -f "$flag" ] || exit 0
    cat <<'TEXT'
gap-trap auto mode is on in this clone. Decide what the user's prompt asks for:
- A change to files in this repository (a feature, a fix, a refactor, a docs edit): invoke the gap-trap skill and run `gap-trap build` with the prompt as the intent.
- A look at a pull request someone wrote: invoke the gap-trap skill and run `gap-trap review` on it.
- A question, a read-only task, a git chore, or a prompt that names a gap-trap mode itself: do what it says; this note adds nothing.
If you cannot tell a change from a question, ask once. Say in one line which of the three you picked. `/gap-trap off` turns this off.
TEXT
    ;;
  *)
    echo "usage: auto.sh on | off | status | hook" >&2
    exit 2
    ;;
esac
