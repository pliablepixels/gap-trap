#!/bin/sh
# Run one task's hidden tests against a repo.
#   sh lib/hidden.sh <repo-dir> <task-dir> <json-report>
# Copies the shared helpers and the task's hidden/ into <repo>/eval-hidden/
# and runs only those, through their own vitest config. Exit code is vitest's.
set -eu
eval_dir=$(cd "$(dirname "$0")/.." && pwd)
dir=$1
task_dir=$2
report=$3

rm -rf "$dir/eval-hidden"
mkdir "$dir/eval-hidden"
cp -R "$eval_dir/tasks/_shared/." "$task_dir/hidden/." "$dir/eval-hidden/"
cd "$dir"
exec npx vitest run --root "$dir" --config eval-hidden/vitest.config.mjs --reporter=default --reporter=json --outputFile.json="$report"
