#!/bin/sh
# Brings the repository you run it in up to the skill's gate templates. It
# writes files and commits nothing.
#
#   sh sync-gates.sh            copy missing gates to scripts/, merge template
#                               changes into the copies already there, and add
#                               the hooks to .claude/settings.json
#   sh sync-gates.sh --check    print what is missing or not up to date; no
#                               output when nothing is. Reads no network.
#   sh sync-gates.sh --record   mark the copies in scripts/ as made from the
#                               installed templates (setup does this)
#
# scripts/.gap-trap-gates holds one "<template blob hash> <file>" line per
# gate: the template version the repo's copy was made from. A later sync does
# a three-way merge from that version, so the repo's own edits stay. A copy
# with no line is merged from the published version it is closest to.
#
# It does not write CI jobs or fill ADAPT lines; those depend on the repo.
#
# Exit codes: 0 done or nothing to do; 1 done, with conflict markers to
# resolve; 2 could not run, and nothing was changed.
set -u

self=$(cd "$(dirname "$0")" && pwd -P)
top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "sync-gates: not a git repository" >&2; exit 2; }
[ -f "$top/AGENTS.project.md" ] || exit 0
cd "$top" || exit 2
record=scripts/.gap-trap-gates
gates="$self/templates/gates"
tracked=$(git ls-files)

recorded() { sed -n "s/^\([0-9a-f]*\) $1\$/\1/p" "$record" 2>/dev/null; }
hash() { git hash-object --no-filters "$1"; }
remember() {   # $1 = file, $2 = template hash
  { grep -v " $1\$" "$record" 2>/dev/null; echo "$2 $1"; } | LC_ALL=C sort -k 2 >"$record.new"
  mv "$record.new" "$record"
}
# Setup rewrites three gates under names and places the repo picks, and picks
# one port of the two that also ship as .mjs, so their absence says nothing. A
# tracked file in any scripts/ folder whose name ends in the gate's name counts
# as that gate: app/scripts/quality-ratchet.mjs is a ratchet.
missing() {   # $1 = template file name
  case $1 in instruction-gate.* | pr-body-check.* | mutation-smoke.* | *.mjs) return 1 ;; esac
  ! printf '%s\n' "$tracked" | grep -E "(^|/)scripts/([^/]*-)?${1%.*}\.[^/]*$" >/dev/null
}
templates() { for t in "$gates"/*.sh "$gates"/*.mjs; do [ -f "$t" ] && basename "$t"; done; }

case ${1:-} in
  --check)
    absent= behind= a=0 b=0
    for f in $(templates); do
      if [ -f "scripts/$f" ]; then
        new=$(hash "$gates/$f")
        [ "$new" = "$(recorded "$f")" ] || [ "$new" = "$(hash "scripts/$f")" ] || { behind="$behind $f" b=$((b + 1)); }
      elif missing "$f"; then
        absent="$absent $f" a=$((a + 1))
      fi
    done
    [ "$a" -eq 0 ] || echo "$a missing:$absent"
    [ "$b" -eq 0 ] || echo "$b not up to date:$behind"
    exit 0 ;;
  --record)
    for f in $(templates); do [ -f "scripts/$f" ] && remember "$f" "$(hash "$gates/$f")"; done
    exit 0 ;;
  '') ;;
  *) echo "usage: sh sync-gates.sh [--check | --record]" >&2; exit 2 ;;
esac

if [ -n "$(git status --porcelain -- scripts .claude/settings.json)" ]; then
  echo "sync-gates: scripts/ or .claude/settings.json has uncommitted changes; commit them or run this in a new worktree."
  exit 2
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-sync.XXXXXX") || exit 2
trap 'rm -rf "$work"' EXIT
repo=${GT_UPDATE_REPO:-https://github.com/pliablepixels/gap-trap.git}
src="$work/src"
git clone -q --single-branch --branch "${GT_UPDATE_REF:-main}" "$repo" "$src" 2>"$work/err" \
  || { echo "sync-gates: cannot clone $repo: $(tail -n 1 "$work/err")"; exit 2; }
gates="$src/gap-trap/templates/gates"
[ -d "$gates" ] || { echo "sync-gates: the clone of $repo has no gate templates"; exit 2; }

conflicts=0
mkdir -p scripts
for f in $(templates); do
  new=$(hash "$gates/$f")
  if [ ! -f "scripts/$f" ]; then
    missing "$f" || continue
    cp "$gates/$f" "scripts/$f" || exit 2
    remember "$f" "$new"
    echo "sync-gates: added scripts/$f"
    continue
  fi
  base=$(recorded "$f")
  [ "$base" = "$new" ] && continue
  if [ "$(hash "scripts/$f")" != "$new" ]; then
    if [ -z "$base" ] || ! git -C "$src" cat-file blob "$base" >"$work/base" 2>/dev/null; then
      # On a tie take the older version: that shows a conflict, where the
      # newer one would hide a template change.
      best=
      for c in $(git -C "$src" rev-list HEAD -- "gap-trap/templates/gates/$f"); do
        git -C "$src" show "$c:gap-trap/templates/gates/$f" >"$work/then" 2>/dev/null || continue
        n=$(diff "scripts/$f" "$work/then" | grep -c '^[<>]')
        if [ -z "$best" ] || [ "$n" -le "$best" ]; then best=$n; cp "$work/then" "$work/base"; fi
      done
    fi
    git merge-file -p -L "this repo" -L "old template" -L "new template" "scripts/$f" "$work/base" "$gates/$f" >"$work/merged"
    n=$?
    # git caps the conflict count at 127; anything above is an error.
    [ "$n" -le 127 ] || { echo "sync-gates: cannot merge scripts/$f; left as it was"; conflicts=1; continue; }
    if ! cmp -s "$work/merged" "scripts/$f"; then
      cat "$work/merged" >"scripts/$f"
      if [ "$n" -eq 0 ]; then
        echo "sync-gates: merged scripts/$f"
      else
        conflicts=1
        echo "sync-gates: CONFLICT scripts/$f: $n place(s) to resolve by hand"
      fi
    fi
  fi
  remember "$f" "$new"
done

# Hooks: add each template entry whose command the file does not have yet.
settings=.claude/settings.json
if ! command -v jq >/dev/null 2>&1; then
  echo "sync-gates: jq is not installed, so the hooks were not added to $settings"
else
  mkdir -p .claude
  [ -f "$settings" ] || echo '{}' >"$settings"
  # shellcheck disable=SC2016
  if jq --slurpfile t "$src/gap-trap/templates/claude-settings.json" '
      reduce ($t[0].hooks | to_entries[]) as $e (.;
        ([.hooks[$e.key][]?.hooks[]?.command]) as $have
        | .hooks[$e.key] = ((.hooks[$e.key] // [])
            + [$e.value[] | select(all(.hooks[].command; . as $c | $have | index($c) | not))]))
    ' "$settings" >"$work/settings"; then
    if [ "$(jq -S . "$settings")" != "$(jq -S . "$work/settings")" ]; then
      cat "$work/settings" >"$settings"
      echo "sync-gates: added the hooks to $settings"
    fi
  else
    echo "sync-gates: $settings is not valid JSON; the hooks were not added"
    conflicts=1
  fi
fi
exit "$conflicts"
