#!/bin/sh
# Build one arm's starting repo in an empty directory.
#   sh lib/prepare.sh <baseline|gaptrap> <dir>
# Copies the fixture (plus the gap-trap overlay for that arm), then makes
# one commit so the agent's changes show up as a diff. Installs nothing.
set -eu
eval_dir=$(cd "$(dirname "$0")/.." && pwd)
arm=$1
dir=$2

fixture="$eval_dir/fixtures/todo-api"
# The fixture's own node_modules (if someone ran npm install there) stays out.
(cd "$fixture" && tar cf - --exclude node_modules .) | (cd "$dir" && tar xf -)
if [ "$arm" = gaptrap ]; then
  cp -R "$fixture.gaptrap/." "$dir/"
fi

cd "$dir"
git init -q
git config user.name eval
git config user.email eval@example.invalid
git add -A
git commit -qm "initial import"
# Work happens on a branch, as build mode does, so the stop gate can count
# the agent's commits against main.
git checkout -qb gt/eval
# The gaptrap arm's pre-commit hook, enabled the way setup tells a clone to.
if [ -d .githooks ]; then git config core.hooksPath .githooks; fi
