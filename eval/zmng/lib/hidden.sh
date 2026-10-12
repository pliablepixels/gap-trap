#!/bin/sh
# Run one zmng task's hidden tests against a repo.
#   sh zmng/lib/hidden.sh <repo-dir> <task-dir> <json-report>
# Copies tasks/_shared and the task's hidden/ into app/src/eval-hidden/ and
# runs them with the app's own vitest config. Exit code is vitest's.
set -eu
eval_dir=$(cd "$(dirname "$0")/.." && pwd)
dir=$1
task_dir=$2
report=$3

rm -rf "$dir/app/src/eval-hidden"
mkdir "$dir/app/src/eval-hidden"
cp -R "$eval_dir/tasks/_shared/." "$task_dir/hidden/." "$dir/app/src/eval-hidden/"
cd "$dir/app"
exec npx vitest run src/eval-hidden --reporter=default --reporter=json --outputFile.json="$report"
