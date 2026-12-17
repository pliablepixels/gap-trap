#!/usr/bin/env bash
# Publish a release of gap-trap. Run it from main and answer the prompts:
#
#   scripts/make_release.sh
#
# Or name the version and skip the prompts:
#
#   scripts/make_release.sh minor --yes     major, minor, patch, or vX.Y.Z
#   scripts/make_release.sh --dry-run       print the version and notes, change nothing
#
# Steps: check that main is clean and pushed, pick the version (the commits
# since the last tag suggest one), wait for green CI on this commit,
# regenerate CHANGELOG.md, tag, publish the GitHub release, and move the
# `stable` branch to the tag. `stable` is what users install and what
# /gap-trap update reads, so it moves last. The tag is the only version number.
#
# If a run stops after the tag was made, run it again: it finishes that release.
set -euo pipefail

cd "$(dirname "$0")/.."
url=https://github.com/pliablepixels/gap-trap

bump=""
explicit=""
dry=false
yes=false
for arg in "$@"; do
  case "$arg" in
    major | minor | patch) bump=$arg ;;
    v[0-9]*) explicit=$arg ;;
    --dry-run) dry=true ;;
    --yes) yes=true ;;
    *)
      echo "usage: $0 [major|minor|patch|vX.Y.Z] [--yes] [--dry-run]" >&2
      exit 2
      ;;
  esac
done
die() { echo "release: $*" >&2; exit 1; }
confirm() {   # $1 = question
  [ "$yes" = true ] && return 0
  read -r -p "$1 [y/N] " reply || reply=""
  case $reply in [Yy]) ;; *) echo "Aborted."; exit 0 ;; esac
}

# --- The tree ---
branch=$(git branch --show-current)
[ "$branch" = main ] || die "on $branch, not main"
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "uncommitted changes"
git fetch -q --tags origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "main and origin/main differ; push or pull first"
if [ "$dry" = false ]; then
  command -v gh >/dev/null || die "gh is not installed"
  gh auth status >/dev/null 2>&1 || die "gh is not logged in"
fi

# --- Notes: one section per conventional-commit type ---
# A subject with any other prefix, or none, lands in Other so nothing is dropped.
known='^(feat|fix|docs|style|chore|ci|build|refactor|test|perf)(\([^)]+\))?!?:'
subjects() { git log --no-merges --format=%s "$1" | grep -v '^chore: update CHANGELOG.md for ' || true; }
section() {
  local label=$1 lines=$2
  [ -n "$lines" ] || return 0
  printf '### %s\n\n' "$label"
  while IFS= read -r line; do
    printf -- '- %s\n' "${line#*: }"
  done <<<"$lines"
  printf '\n'
}
notes() {   # $1 = range
  local all
  all=$(subjects "$1")
  section 'Added' "$(grep -E '^feat(\(|!?:)' <<<"$all" || true)"
  section 'Fixed' "$(grep -E '^fix(\(|!?:)' <<<"$all" || true)"
  section 'Documentation' "$(grep -E '^(docs|style)(\(|!?:)' <<<"$all" || true)"
  section 'Internal' "$(grep -E '^(chore|ci|build|refactor|test|perf)(\(|!?:)' <<<"$all" || true)"
  section 'Other' "$(grep -vE "$known" <<<"$all" || true)"
}
tags() { git tag -l 'v[0-9]*' --merged HEAD --sort=-v:refname; }
before() { tags | awk -v t="$1" 'found { print; exit } $0 == t { found = 1 }'; }

# --- Publish a tag that exists locally. Every step can be repeated. ---
publish() {   # $1 = tag
  local prev
  prev=$(before "$1")
  git push -q origin "refs/tags/$1"
  gh release view "$1" >/dev/null 2>&1 \
    || gh release create "$1" --verify-tag --title "$1" --notes "$(notes "${prev:+$prev..}$1")"
  git push -q origin "$1^{commit}:refs/heads/stable"
  echo "Released $1: $url/releases/tag/$1"
  echo "stable is at $1, so /gap-trap update installs it."
}

last=$(tags | head -n 1)
echo "gap-trap release"
echo "  last release: ${last:-none}"
if [ -n "$last" ] && [ "$(git rev-parse "$last^{commit}")" = "$(git rev-parse HEAD)" ]; then
  echo "  this commit is already tagged $last"
  [ "$dry" = false ] || exit 0
  confirm "Finish publishing $last?"
  publish "$last"
  exit 0
fi

range=${last:+$last..}HEAD
changes=$(subjects "$range")
[ -n "$changes" ] || die "nothing to release since $last"
echo "  commits since: $(grep -c . <<<"$changes")"

# --- The version ---
IFS=. read -r major minor patch <<<"${last#v}"
major=${major:-0} minor=${minor:-0} patch=${patch:-0}
target() {
  case $1 in
    major) echo "v$((major + 1)).0.0" ;;
    minor) echo "v$major.$((minor + 1)).0" ;;
    patch) echo "v$major.$minor.$((patch + 1))" ;;
  esac
}
if grep -qE '^[a-z]+(\([^)]+\))?!:' <<<"$changes" || git log --no-merges --format=%b "$range" | grep -q '^BREAKING CHANGE: '; then
  suggested=major
elif grep -qE '^feat(\(|:)' <<<"$changes"; then
  suggested=minor
else
  suggested=patch
fi
if [ -n "$explicit" ]; then
  next=$explicit
elif [ -n "$bump" ] || [ "$yes" = true ] || [ "$dry" = true ]; then
  next=$(target "${bump:-$suggested}")
else
  echo
  echo "Which version?"
  echo "  1) suggested: $suggested -> $(target $suggested)"
  echo "  2) patch -> $(target patch)   fixes only"
  echo "  3) minor -> $(target minor)   new or changed gates or modes"
  echo "  4) major -> $(target major)   a repo needs manual work after the update"
  echo "  5) type a version"
  read -r -p "Choose 1-5, anything else aborts: " choice || choice=""
  case $choice in
    1) next=$(target $suggested) ;;
    2) next=$(target patch) ;;
    3) next=$(target minor) ;;
    4) next=$(target major) ;;
    5) read -r -p "Version (vX.Y.Z): " next; next=v${next#v} ;;
    *) echo "Aborted."; exit 0 ;;
  esac
fi
[[ $next =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "'$next' is not vX.Y.Z"
git rev-parse -q --verify "refs/tags/$next" >/dev/null && die "$next exists"
[ "$(printf '%s\n' "$last" "$next" | sort -t. -k1.2,1n -k2,2n -k3,3n | tail -n 1)" = "$next" ] || die "$next is older than $last"

echo
echo "$next (from ${last:-the first commit})"
echo
notes "$range"
[ "$dry" = false ] || exit 0

# --- CI ---
sha=$(git rev-parse HEAD)
run=$(gh run list --workflow test.yml --commit "$sha" --limit 1 --json databaseId --jq '.[0].databaseId // empty')
[ -n "$run" ] || die "no CI run for ${sha:0:7} yet; try again in a minute"
echo "Waiting for CI on ${sha:0:7}..."
gh run watch "$run" >/dev/null 2>&1 || true
state=$(gh run view "$run" --json conclusion --jq .conclusion)
[ "$state" = success ] || die "CI on ${sha:0:7} is '${state:-not finished}', not success: $url/actions/runs/$run"
echo "CI is green on ${sha:0:7}."

echo
echo "This commits CHANGELOG.md to main, pushes tag $next, publishes the GitHub"
echo "release, and moves stable to it. Users get it on their next update."
confirm "Publish $next?"

# --- Changelog, regenerated from the tags ---
{
  printf '# Changelog\n\nWritten by `scripts/make_release.sh` from the commit subjects.\n\n'
  printf '## [%s](%s/releases/tag/%s) (%s)\n\n' "$next" "$url" "$next" "$(date +%Y-%m-%d)"
  notes "$range"
  for t in $(tags); do
    prev=$(before "$t")
    printf '## [%s](%s/releases/tag/%s) (%s)\n\n' "$t" "$url" "$t" "$(git log -1 --format=%cs "$t")"
    notes "${prev:+$prev..}$t"
  done
} | sed -e '$d' >CHANGELOG.md
git add CHANGELOG.md
if ! git diff --cached --quiet; then
  git commit -qm "chore: update CHANGELOG.md for $next"
  git push -q origin main
fi

git tag -a "$next" -m "$next"
publish "$next"
