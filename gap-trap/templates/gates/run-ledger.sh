#!/bin/sh
# Run ledger, reference from gap-trap. Records one line per build or review
# run, and one (mode=stop) each time the stop gate blocks an agent: what tier it took, which gates went red, what the reviews found, and
# where it stopped. A finding that is fixed before merge leaves no commit, so
# without this refine cannot see what the gates and reviews catch, or which
# step keeps failing (reference/refine.md, the run ledger step).
#
#   sh run-ledger.sh add mode=build ref='#12' tier=small risk=low status=done \
#        red=docs-gate,proven-red standards=0 spec=2 finding='spec: ...'
#   sh run-ledger.sh summary [--since 2026-12-01]
#
# Fields for `add`: mode (build, review, stop) and status (done, stopped, pass,
# fail, red) are required. ref is the issue or PR. step is where a stopped run
# stopped. red is a comma list of the gates that went red at any point in the
# run, fixed later or not. standards and spec count the review findings.
# finding may repeat: one must-fix finding each, starting with its axis.
#
# The ledger is a tab-separated file in the git directory, shared by every
# worktree of the clone and never committed: no diff noise, no merge
# conflicts, and a stopped run is recorded too. Not a gate; it fails nothing.
# ponytail: the file is local to one clone. When several people or machines
# build in one repo, set GT_LEDGER to a shared path, or post the line as a PR
# comment and have refine read those.
#
# Exit codes: 0 recorded or summarized, 2 bad arguments or no place to write.
set -u

# This repo's settings. A value there wins over the defaults.
conf="$(dirname "$0")/gap-trap.conf"
[ -f "$conf" ] && . "$conf"
file=${GT_LEDGER:-}
if [ -z "$file" ]; then
  common=$(git rev-parse --git-common-dir 2>/dev/null) || { echo "run-ledger: not in a git repository, and GT_LEDGER is not set"; exit 2; }
  file="$common/gap-trap-runs.tsv"
fi

case ${1:-} in
add)
  shift
  at=''; mode=''; ref='-'; tier='-'; risk='-'; status=''; step='-'; red='-'; standards=0; spec=0; findings=''
  for arg in "$@"; do
    # One line per run: a tab or newline inside a value would break the row.
    value=$(printf '%s' "${arg#*=}" | tr '\t\n' '  ')
    case $arg in
      at=*) at=$value ;;
      mode=*) mode=$value ;;
      ref=*) ref=$value ;;
      tier=*) tier=$value ;;
      risk=*) risk=$value ;;
      status=*) status=$value ;;
      step=*) step=$value ;;
      red=*) red=$value ;;
      standards=*) standards=$value ;;
      spec=*) spec=$value ;;
      finding=*) findings="${findings:+$findings | }$value" ;;
      *) echo "run-ledger: unknown field '$arg'"; exit 2 ;;
    esac
  done
  [ -n "$mode" ] && [ -n "$status" ] || { echo "run-ledger: add needs mode= and status="; exit 2; }
  [ -n "$at" ] || at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  head=$(git rev-parse --short HEAD 2>/dev/null || echo -)
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$at" "$head" "$mode" "$ref" "$tier" "$risk" "$status" "${step:--}" "${red:--}" "$standards" "$spec" "${findings:--}" >> "$file" \
    || { echo "run-ledger: cannot write $file"; exit 2; }
  echo "run-ledger: recorded run $(grep -c . "$file") in $file"
  ;;
summary)
  since=''
  [ "${2:-}" = --since ] && since=${3:-}
  [ -f "$file" ] || { echo "run-ledger: 0 runs, no ledger at $file yet."; exit 0; }
  # ISO timestamps sort as text, so a plain string compare is a date compare.
  awk -F'\t' -v since="$since" '
    function tally(label, counts,    k, n, keys, line) {
      n = 0; for (k in counts) keys[++n] = k
      if (!n) return
      for (i = 1; i <= n; i++) for (j = i + 1; j <= n; j++) if (keys[j] < keys[i]) { k = keys[i]; keys[i] = keys[j]; keys[j] = k }
      line = ""; for (i = 1; i <= n; i++) line = line (i > 1 ? ", " : "") keys[i] " " counts[keys[i]]
      print label ": " line
    }
    since != "" && $1 < since { next }
    {
      runs++; mode[$3]++; status[$7]++
      if ($5 != "-") tier[$5]++
      if ($8 != "-") stop[$8]++
      if ($9 != "-") { n = split($9, g, ","); for (i = 1; i <= n; i++) red[g[i]]++ }
      standards += $10; spec += $11
      if ($12 != "-") { n = split($12, f, " [|] "); for (i = 1; i <= n; i++) found[++nf] = "  " substr($1, 1, 10) " " $4 " " f[i] }
    }
    END {
      print "run-ledger: " runs + 0 " runs since " (since == "" ? "the start" : since)
      tally("by mode", mode); tally("by status", status); tally("by tier", tier)
      tally("stopped at", stop); tally("red gates", red)
      if (standards + spec) print "review findings: standards " standards ", spec " spec
      if (nf) { print "findings:"; for (i = 1; i <= nf; i++) print found[i] }
    }' "$file"
  ;;
*)
  echo "run-ledger: use 'add field=value ...' or 'summary [--since <date>]'"
  exit 2
  ;;
esac
