#!/bin/sh
# Status of gap-trap for the repository you run it in. Three lines, and it
# changes nothing:
#
#   auto: on | off          whether plain requests run as build or review here
#   gap-trap: ...           whether this installed skill differs from GitHub
#   slop-mop: ...           whether the installed slop-mop differs from GitHub
#
#   sh <skill directory>/status.sh
#
# The two update lines read GitHub: update.sh --check clones gap-trap, and
# curl fetches the three files slop-mop's own update.sh would replace. With no
# network each of the two lines says it could not check.
#
# slop-mop belongs in ~/.agents/skills with a symlink from ~/.claude/skills,
# so both resolve to one copy and print one line; two lines mean two copies.
# GT_SLOP_DIRS lists where slop-mop may be installed; SLOP_MOP_URL is the same
# variable slop-mop's update.sh reads.
#
# Exit code: 0 always. It reports; it gates nothing.
set -u

self=$(cd "$(dirname "$0")" && pwd -P)

# ---- auto ------------------------------------------------------------------
if dir=$(git rev-parse --git-common-dir 2>/dev/null); then
  top=$(git rev-parse --show-toplevel)
  if [ -f "$dir/gap-trap-auto" ]; then state=on; else state=off; fi
  if [ ! -f "$top/AGENTS.project.md" ]; then
    echo "auto: $state (no AGENTS.project.md here: run gap-trap setup)"
  elif [ ! -f "$top/scripts/auto.sh" ]; then
    echo "auto: $state (no scripts/auto.sh here: gap-trap on offers to add it)"
  else
    echo "auto: $state"
  fi
else
  echo "auto: not a git repository"
fi

# ---- gap-trap --------------------------------------------------------------
line=$(sh "$self/update.sh" --check 2>&1 | head -n 1 | sed 's/^update: //')
case $line in
  *differ*) echo "gap-trap: ${line%:}; run /gap-trap update" ;;
  *) echo "gap-trap: ${line:-could not check}" ;;
esac

# ---- slop-mop --------------------------------------------------------------
base=${SLOP_MOP_URL:-https://raw.githubusercontent.com/pliablepixels/slop-mop/main/slop-mop}
found= seen=
for d in ${GT_SLOP_DIRS:-"$HOME/.claude/skills/slop-mop" "$HOME/.agents/skills/slop-mop"}; do
  [ -f "$d/SKILL.md" ] || continue
  # One line per real copy: a symlink to a copy already listed is not a second.
  d=$(cd "$d" && pwd -P)
  case $seen in *"|$d|"*) continue ;; esac
  seen="$seen|$d|"
  found=1
  differ= failed=
  for f in SKILL.md install-style.sh update.sh; do
    if new=$(curl -fsSL "$base/$f" 2>/dev/null); then
      [ "$new" = "$(cat "$d/$f" 2>/dev/null)" ] || differ="$differ $f"
    else
      failed=1
    fi
  done
  if [ -n "$failed" ]; then
    echo "slop-mop: could not check $base ($d)"
  elif [ -n "$differ" ]; then
    # shellcheck disable=SC2086
    set -- $differ
    echo "slop-mop: $# file(s) differ from GitHub: $* ($d); /gap-trap update replaces them"
  else
    echo "slop-mop: current ($d)"
  fi
done
[ -n "$found" ] || echo "slop-mop: not installed"
exit 0
