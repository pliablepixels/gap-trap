#!/bin/sh
# Status of gap-trap for the repository you run it in. It changes
# nothing and prints:
#
#   auto: on | off          whether plain requests run as build or review here
#   this repo: ...          gate scripts this repo lacks or has an old copy
#                           of; no line when there are none
#   refine: due ...         fixes piled up since the last refine; no line when
#                           they have not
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
gates=$(sh "$self/sync-gates.sh" --check 2>/dev/null | tr '\n' ';' | sed 's/;$//; s/;/; /g')
[ -z "$gates" ] || echo "this repo: gate scripts $gates; run /gap-trap update"

# ---- refine ----------------------------------------------------------------
# The last refine is the last commit whose message says history-mined; before
# the first one, the commit that added the framework. Due means GT_REFINE_FIXES
# (5) fixes in one scope since then, four times that in all, or that many
# ledger lines with a red gate.
if [ -n "${top:-}" ] && [ -f "$top/AGENTS.project.md" ]; then
  since=$(git log -1 --grep=history-mined --format=%H)
  [ -n "$since" ] || since=$(git log --diff-filter=A --format=%H -- "$top/AGENTS.project.md" | tail -n 1)
  if [ -n "$since" ]; then
    day=$(TZ=UTC0 git log -1 --date=format-local:%Y-%m-%dT%H:%M:%SZ --format=%cd "$since")
    ledger=${GT_LEDGER:-$dir/gap-trap-runs.tsv}
    reds=0
    [ ! -f "$ledger" ] || reds=$(awk -F'\t' -v s="$day" '$1 > s && $9 != "-"' "$ledger" | grep -c .)
    git log --no-merges --format=%s "$since..HEAD" | awk -v t="${GT_REFINE_FIXES:-5}" -v reds="$reds" -v day="${day%T*}" '
      /^fix(\([^)]*\))?!?:/ { all++; if (match($0, /\([^)]*\)/) && RSTART == 4) n[substr($0, 5, RLENGTH - 2)]++ }
      END {
        for (k in n) if (n[k] > n[top] + 0 || (n[k] == n[top] && k < top)) top = k
        why = ""
        if (n[top] + 0 >= t) why = n[top] " fixes in " top
        else if (all + 0 >= 4 * t) why = all " fixes"
        if (reds + 0 >= t) why = why (why ? ", " : "") reds " red gate runs in the ledger"
        if (why) print "refine: due: " why " since " day "; run /gap-trap refine"
      }'
  fi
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
