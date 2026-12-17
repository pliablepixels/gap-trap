#!/bin/sh
# Status of gap-trap for the repository you run it in. It changes
# nothing and prints:
#
#   auto: on | off          whether plain requests run as build or review here
#   this repo: ...          gate scripts the skill has and this repo lacks;
#                           no line when there are none
#   gap-trap: ...           whether GitHub has a newer gap-trap
#   slop-mop: ...           whether GitHub has a newer slop-mop
#
#   sh <skill directory>/status.sh
#
# The two update lines read GitHub: update.sh --check clones gap-trap, and
# curl fetches the files slop-mop's own update.sh would replace. A slop-mop
# file that differs is an update when slop-mop's history has that version of
# it, and a local change when it does not; a clone of GT_SLOP_REPO answers
# that. With no network each of the two lines says it could not check.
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

# ---- this repo -------------------------------------------------------------
# Setup rewrites the three skipped gates under names and places the repo
# picks, so a missing file name says nothing about them. A tracked file
# in any scripts/ folder whose name ends in the gate's name counts as that
# gate: app/scripts/quality-ratchet.mjs is a ratchet.
if [ -n "${top:-}" ] && [ -f "$top/AGENTS.project.md" ]; then
  tracked=$(git -C "$top" ls-files)
  missing= count=0
  for t in "$self"/templates/gates/*.sh; do
    g=$(basename "$t" .sh)
    case $g in '*' | instruction-gate | pr-body-check | mutation-smoke) continue ;; esac
    [ -f "$top/scripts/$g.sh" ] && continue
    printf '%s\n' "$tracked" | grep -qE "(^|/)scripts/([^/]*-)?$g\.[^/]*$" && continue
    missing="$missing $g" count=$((count + 1))
  done
  [ "$count" -eq 0 ] || echo "this repo: $count gate script(s) not here:$missing; /gap-trap update offers to add them"
fi

# ---- gap-trap --------------------------------------------------------------
line=$(sh "$self/update.sh" --check 2>&1 | head -n 1 | sed 's/^update: //')
case $line in
  'update available'*) echo "gap-trap: $line; run /gap-trap update" ;;
  *) echo "gap-trap: ${line:-could not check}" ;;
esac

# ---- slop-mop --------------------------------------------------------------
base=${SLOP_MOP_URL:-https://raw.githubusercontent.com/pliablepixels/slop-mop/main/slop-mop}
slop_repo=${GT_SLOP_REPO:-https://github.com/pliablepixels/slop-mop.git}
work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-status.XXXXXX") || exit 0
trap 'rm -rf "$work"' EXIT
# slop-mop's update.sh names the files it installs; ask the one on GitHub.
files=$(curl -fsSL "$base/update.sh" 2>/dev/null | sed -n 's/^files="\([A-Za-z0-9._ -]*\)"$/\1/p' | head -n 1)
found= seen=
for d in ${GT_SLOP_DIRS:-"$HOME/.claude/skills/slop-mop" "$HOME/.agents/skills/slop-mop"}; do
  [ -f "$d/SKILL.md" ] || continue
  # One line per real copy: a symlink to a copy already listed is not a second.
  d=$(cd "$d" && pwd -P)
  case $seen in *"|$d|"*) continue ;; esac
  seen="$seen|$d|"
  found=1
  differ= failed=
  for f in ${files:-SKILL.md install-style.sh update.sh}; do
    if new=$(curl -fsSL "$base/$f" 2>/dev/null); then
      [ "$new" = "$(cat "$d/$f" 2>/dev/null)" ] || differ="$differ $f"
    else
      failed=1
    fi
  done
  if [ -n "$failed" ]; then
    echo "slop-mop: could not check $base ($d)"
  elif [ -n "$differ" ]; then
    if [ ! -d "$work/slop" ] && ! git clone -q "$slop_repo" "$work/slop" 2>/dev/null; then
      echo "slop-mop: differs from GitHub:$differ ($d); could not clone $slop_repo to tell an update from a local change"
      continue
    fi
    old= edited=
    for f in $differ; do
      if [ ! -f "$d/$f" ] || git -C "$work/slop" cat-file -e "$(git hash-object --no-filters "$d/$f")" 2>/dev/null; then
        old="$old $f"
      else
        edited="$edited $f"
      fi
    done
    [ -z "$edited" ] || echo "slop-mop: local changes that are not on GitHub:$edited ($d); /gap-trap update would replace them"
    [ -z "$old" ] || echo "slop-mop: update available:$old ($d); run /gap-trap update"
  else
    echo "slop-mop: current ($d)"
  fi
done
[ -n "$found" ] || echo "slop-mop: not installed"
exit 0
