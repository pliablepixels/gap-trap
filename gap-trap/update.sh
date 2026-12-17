#!/bin/sh
# Updates this installed copy of the gap-trap skill from GitHub. It clones the
# repo, compares its gap-trap/ folder with the directory this script sits in,
# and replaces that directory, so a file removed upstream does not linger.
#
#   sh update.sh            update
#   sh update.sh --check    say whether an update waits, change nothing
#
# The first line says which of these holds: the copy is current; GitHub has N
# newer commits; or the copy has changes that are not on GitHub. It finds the
# commit the copy came from by comparing the copy with each commit that
# touched gap-trap/; an edited copy counts as the commit it is closest to.
#
# It refuses to run inside a git checkout (use `git pull` there) and in a
# directory whose SKILL.md is not gap-trap's. When the installed copy has
# changes that are not on GitHub, the whole copy is saved under
# ~/.gap-trap-backup first. A copy the skills CLI installed is updated with
# `npx skills update`, which keeps that tool's own record of the version; if
# that does not bring it to the current version, this script replaces it.
#
# A harness loads its skills when a session starts, so the new version applies
# from the next session. A repository set up earlier keeps the files setup
# wrote there.
#
# Exit codes: 0 updated, already current, or --check; 2 the update could not
# run, and nothing was changed.
set -u

# The whole script is one function, called on the last line: sh reads a script
# as it runs, and this one replaces its own file.
main() {
  repo=${GT_UPDATE_REPO:-https://github.com/pliablepixels/gap-trap.git}
  ref=${GT_UPDATE_REF:-main}

  self=$(cd "$(dirname "$0")" && pwd -P) || { echo "update: cannot find the skill directory"; exit 2; }
  grep -q '^name: gap-trap$' "$self/SKILL.md" 2>/dev/null \
    || { echo "update: $self is not a gap-trap skill directory (no SKILL.md with 'name: gap-trap')"; exit 2; }
  if git -C "$self" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "update: $self is inside a git checkout; update it with git pull."
    exit 2
  fi

  work=$(mktemp -d "${TMPDIR:-/tmp}/gap-trap-update.XXXXXX") || exit 2
  trap 'rm -rf "$work"' EXIT
  git clone -q --filter=blob:none --single-branch --branch "$ref" "$repo" "$work/src" 2>"$work/err" \
    || { echo "update: cannot clone $repo at $ref: $(tail -n 1 "$work/err")"; exit 2; }
  new="$work/src/gap-trap"
  grep -q '^name: gap-trap$' "$new/SKILL.md" 2>/dev/null \
    || { echo "update: the clone of $repo has no gap-trap/SKILL.md"; exit 2; }
  at=$(git -C "$work/src" log -1 --format='%h %s (%cs)')

  differ=$(diff -rq "$self" "$new" | sed -e "s|$self|installed|g" -e "s|$new|new|g")
  if [ -z "$differ" ]; then
    echo "update: already at $at, nothing to do."
    exit 0
  fi

  # One "<blob hash> <path>" line per file, for the copy and for each commit.
  (cd "$self" && find . -type f | sed 's|^\./||' | while IFS= read -r f; do
    echo "$(git hash-object --no-filters "$f") $f"
  done) | LC_ALL=C sort >"$work/have"
  base= best=
  for c in $(git -C "$work/src" rev-list HEAD -- gap-trap); do
    git -C "$work/src" ls-tree -r "$c:gap-trap" 2>/dev/null | tr '\t' ' ' | cut -d' ' -f3- | LC_ALL=C sort >"$work/then"
    n=$(diff "$work/have" "$work/then" | grep -c '^[<>]')
    if [ -z "$best" ] || [ "$n" -lt "$best" ]; then
      base=$c best=$n
      cp "$work/then" "$work/base"
    fi
    [ "$n" -eq 0 ] && break
  done
  newer=$(git -C "$work/src" rev-list --count "$base..HEAD" -- gap-trap)
  from=$(git -C "$work/src" rev-parse --short "$base")
  edits=
  if [ "$best" -ne 0 ]; then
    edits="; the installed copy has changes that are not on GitHub: $(diff "$work/have" "$work/base" | sed -n 's/^[<>] [0-9a-f]* //p' | sort -u | tr '\n' ' ' | sed 's/ $//')"
  fi
  if [ "$newer" -gt 0 ]; then
    echo "update: update available: $newer newer commit(s) on GitHub (installed $from, latest $at)$edits"
    git -C "$work/src" log --format='  %h %s' "$base..HEAD" -- gap-trap
  else
    echo "update: no update: GitHub has nothing newer than $from$edits"
  fi
  echo "update: $(printf '%s\n' "$differ" | grep -c .) path(s) differ between the installed copy and $at:"
  printf '%s\n' "$differ" | sed 's/^/  /'
  if [ "${1:-}" = --check ]; then
    echo "update: --check: nothing changed."
    exit 0
  fi

  if [ -n "$edits" ]; then
    saved="${GT_BACKUP_DIR:-$HOME/.gap-trap-backup}/$(date +%Y%m%d-%H%M%S)-$$"
    mkdir -p "$saved" && cp -R "$self/." "$saved/" || { echo "update: cannot save the edited copy to $saved; nothing was changed."; exit 2; }
    echo "update: saved the copy with your changes to $saved"
  fi

  if [ "$self" = "$(cd "$HOME/.agents/skills/gap-trap" 2>/dev/null && pwd -P)" ] \
    && grep -q '"gap-trap"' "$HOME/.agents/.skill-lock.json" 2>/dev/null && command -v npx >/dev/null 2>&1; then
    npx -y skills update gap-trap -g -y >"$work/npx" 2>&1 </dev/null
    if diff -rq "$self" "$new" >/dev/null 2>&1; then
      echo "update: installed $at in $self with the skills CLI."
      echo "update: it applies from the next session; this one still runs the old copy."
      exit 0
    fi
    echo "update: the skills CLI did not install $at; replacing the copy directly."
  fi

  # Copy beside the target first, then swap, so a failed copy leaves the
  # installed skill as it was.
  rm -rf "$self.new" "$self.old"
  cp -R "$new" "$self.new" || { rm -rf "$self.new"; echo "update: cannot write beside $self"; exit 2; }
  mv "$self" "$self.old" && mv "$self.new" "$self" || { echo "update: the swap failed; the old copy is at $self.old"; exit 2; }
  rm -rf "$self.old"
  echo "update: installed $at in $self."
  echo "update: it applies from the next session; this one still runs the old copy."
  exit 0
}
main "$@"
