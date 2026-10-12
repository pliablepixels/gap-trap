#!/usr/bin/env node
// Summarise <results>/<arm>.jsonl: one row per arm, then hidden pass
// rate per task and arm. The results folder defaults to eval/results.
//   node eval/report.mjs [results-dir]
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] ?? path.join(import.meta.dirname, 'results');
const arms = ['baseline', 'existing', 'gaptrap'];
const runs = arms.flatMap((arm) => {
  const file = path.join(dir, `${arm}.jsonl`);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
});
if (runs.length === 0) {
  console.log('No results yet. Run sh eval/run.sh <arm> first.');
  process.exit(0);
}

const mean = (xs) => {
  const known = xs.filter((x) => typeof x === 'number');
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
};
const rate = (rs, key) => `${rs.filter((r) => r[key]).length}/${rs.length}`;
const pct = (rs, key) => `${Math.round((100 * rs.filter((r) => r[key]).length) / rs.length)}%`;
const fmt = (x, digits) => (x === null ? '-' : x.toFixed(digits));

function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  for (const row of rows) console.log(row.map((c, i) => String(c).padEnd(widths[i])).join('  '));
}

const present = arms.filter((arm) => runs.some((r) => r.arm === arm));
table([
  ['arm', 'runs', 'hidden pass', '', 'own suite pass', '', 'mean time (s)', 'mean cost ($)'],
  ...present.map((arm) => {
    const rs = runs.filter((r) => r.arm === arm);
    return [arm, rs.length, rate(rs, 'hidden_pass'), pct(rs, 'hidden_pass'), rate(rs, 'own_suite_pass'), pct(rs, 'own_suite_pass'), fmt(mean(rs.map((r) => r.wall_s)), 0), fmt(mean(rs.map((r) => r.cost_usd)), 2)];
  }),
]);

console.log('\nHidden pass by task');
const tasks = [...new Set(runs.map((r) => r.task))].sort();
table([
  ['task', ...present],
  ...tasks.map((task) => [task, ...present.map((arm) => {
    const rs = runs.filter((r) => r.arm === arm && r.task === task);
    return rs.length ? rate(rs, 'hidden_pass') : '-';
  })]),
]);
