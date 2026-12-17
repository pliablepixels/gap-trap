#!/bin/sh
# Dependency gate (AGENTS.md C1: a new dependency is a last resort), reference
# from gap-trap. For a range base..head it lists the dependency manifests, at
# any depth, that gained lines since the fork point. When there are any, the
# range needs a written reason: a `## Dependencies` section with content in
# PR_BODY (HTML comments removed), or a `Dependency:` line in any commit
# message in the range. Lockfiles are not manifests, so a lockfile-only change
# passes, and so does a manifest that only lost lines.
#
#   PR_BODY="$(cat body.md)" sh dependency-gate.sh <base> <head>
#
# PR_BODY is optional (a local run has none) and comes through `env:` in CI,
# never interpolated into the run script: a PR body is attacker-controlled.
#
# Exit codes: 0 no manifest grew or the growth is explained, 1 a manifest grew
# with no reason given, 2 the gate could not run.
set -u

# ---- config ---------------------------------------------------------------
# This repo's settings. A value there wins over the defaults below.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
# ADAPT: which files declare dependencies.
MANIFEST_RE=${GT_MANIFEST_RE:-'(^|/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|go\.mod|Cargo\.toml|Gemfile|pom\.xml|build\.gradle(\.kts)?|[^/]+\.csproj|composer\.json|Package\.swift)$'}
# ---- end config -----------------------------------------------------------

base=${1:-}; head=${2:-}
git rev-parse -q --verify "$base^{commit}" >/dev/null && git rev-parse -q --verify "$head^{commit}" >/dev/null \
  || { echo "::error title=dependency-gate cannot run::cannot resolve '$base' or '$head'"; exit 2; }
fork=$(git merge-base "$base" "$head") || { echo "::error title=dependency-gate cannot run::no merge base for $base..$head"; exit 2; }

# added<TAB>removed<TAB>path; binary files show "-" and never count as growth.
stat=$(git -c core.quotePath=false diff --numstat --no-renames "$fork" "$head")
grown=$(printf '%s\n' "$stat" | awk -F'\t' '$1 ~ /^[0-9]+$/ && $1 > 0 { print $3 }' | grep -E -- "$MANIFEST_RE" || true)

echo "dependency-gate: $(printf '%s\n' "$stat" | grep -c .) changed files in $fork..$head, $(printf '%s\n' "$grown" | grep -c .) manifests with added lines."
if [ -z "$grown" ]; then
  echo "dependency-gate: no manifest gained lines."
  exit 0
fi

if git log --format=%B "$fork..$head" | grep -qE '^Dependency:[[:space:]]*[^[:space:]]'; then
  echo "dependency-gate: a commit in the range gives a Dependency: reason."
  exit 0
fi

if [ -n "${PR_BODY:-}" ]; then
  # Same guard as pr-body-check.sh: without perl the section reads as empty and
  # the PR would fail for a reason it did not earn.
  command -v perl >/dev/null 2>&1 || { echo "::error title=dependency-gate cannot run::perl is not installed"; exit 2; }
  reason=$(printf '%s' "$PR_BODY" | awk '$0 ~ "^##[[:space:]]*Dependencies" {f=1;next} /^##[[:space:]]/{f=0} f' | perl -0pe 's/<!--.*?-->//gs' | tr -d '[:space:]')
  if [ -n "$reason" ]; then
    echo "dependency-gate: the PR body's ## Dependencies section gives the reason."
    exit 0
  fi
fi

manifests=$(printf '%s\n' "$grown" | tr '\n' ' ' | sed 's/ $//')
echo "::error title=Unexplained dependency change::These manifests gained lines: $manifests. A new dependency is a last resort (AGENTS.md C1): say why in a '## Dependencies' section of the PR body, or a 'Dependency: <why>' line in a commit message."
exit 1
