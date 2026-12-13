#!/bin/sh
# Updates this installed copy of the gap-trap skill from GitHub. It clones the
# repo, compares its gap-trap/ folder with the directory this script sits in,
# and replaces that directory, so a file removed upstream does not linger.
#
#   sh update.sh            update
#   sh update.sh --check    list what differs and change nothing
#
# It refuses to run inside a git checkout (use `git pull` there) and in a
# directory whose SKILL.md is not gap-trap's. Edits made to the installed copy
# are lost; --check shows them first. A copy installed with the skills CLI is
# better updated with `npx skills update gap-trap`, which keeps that tool's
# own record of the version.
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
  git clone -q --depth 1 --branch "$ref" "$repo" "$work/src" 2>"$work/err" \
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
  echo "update: $(printf '%s\n' "$differ" | grep -c .) path(s) differ between the installed copy and $at:"
  printf '%s\n' "$differ" | sed 's/^/  /'
  if [ "${1:-}" = --check ]; then
    echo "update: --check: nothing changed."
    exit 0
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
