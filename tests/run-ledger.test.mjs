// Run ledger. One line per build or review run, so refine can see what the
// gates and reviews caught before merge, which no commit records.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, git, makeRepo, sh, tempDir } from './helpers.mjs';

const script = path.join(GATES, 'run-ledger.sh');
const ledger = (dir, args, env = {}) => sh(script, args, { cwd: dir, env: { ...process.env, GT_LEDGER: '', ...env } });
const repo = () => makeRepo({ 'README.md': 'x\n' });
const rows = (file) => readFileSync(file, 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));

describe('run-ledger.sh', () => {
  it('appends one tab-separated line per run under the git directory, outside the tree', () => {
    const dir = repo();
    const { status, out } = ledger(dir, ['add', 'mode=build', 'ref=#12', 'tier=small', 'risk=low', 'status=done',
      'red=docs-gate,proven-red', 'standards=0', 'spec=2', 'finding=spec: cap not applied to offset', 'finding=spec: no test for an empty page']);
    assert.equal(status, 0, out);
    const file = path.join(dir, '.git', 'gap-trap-runs.tsv');
    assert.match(out, new RegExp(`run-ledger: recorded run 1 in .*gap-trap-runs\\.tsv`));
    const [row] = rows(file);
    assert.equal(row.length, 12);
    assert.match(row[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    assert.equal(row[1], git(dir, 'rev-parse', '--short', 'HEAD'));
    assert.deepEqual(row.slice(2), ['build', '#12', 'small', 'low', 'done', '-', 'docs-gate,proven-red', '0', '2',
      'spec: cap not applied to offset | spec: no test for an empty page']);
    assert.equal(git(dir, 'status', '--porcelain'), '');
  });

  it('keeps a finding on one line: tabs and newlines become spaces', () => {
    const dir = repo();
    ledger(dir, ['add', 'mode=review', 'status=fail', 'finding=standards: raw\tfetch\nin api.js']);
    const [row] = rows(path.join(dir, '.git', 'gap-trap-runs.tsv'));
    assert.equal(row.length, 12);
    assert.equal(row[11], 'standards: raw fetch in api.js');
  });

  it('refuses a run with no mode or status, and an unknown field, and writes nothing', () => {
    const dir = repo();
    for (const args of [['add', 'status=done'], ['add', 'mode=build'], ['add', 'mode=build', 'status=done', 'colour=red'], ['frobnicate']]) {
      const { status, out } = ledger(dir, args);
      assert.equal(status, 2, out);
    }
    assert.ok(!existsSync(path.join(dir, '.git', 'gap-trap-runs.tsv')));
  });

  it('summary counts runs, stops, red gates, and findings, and lists the findings', () => {
    const dir = repo();
    ledger(dir, ['add', 'at=2026-11-01T10:00:00Z', 'mode=build', 'ref=#1', 'tier=small', 'status=done', 'red=docs-gate', 'spec=1', 'finding=spec: old finding']);
    ledger(dir, ['add', 'at=2026-12-02T10:00:00Z', 'mode=build', 'ref=#2', 'tier=full', 'status=stopped', 'step=pr-gates', 'red=docs-gate,proven-red']);
    ledger(dir, ['add', 'at=2026-12-03T10:00:00Z', 'mode=review', 'ref=#3', 'tier=small', 'status=fail', 'standards=1', 'spec=2', 'finding=standards: raw fetch in api.js']);
    const { status, out } = ledger(dir, ['summary']);
    assert.equal(status, 0, out);
    assert.match(out, /^run-ledger: 3 runs since the start/m);
    assert.match(out, /^by mode: build 2, review 1$/m);
    assert.match(out, /^by status: done 1, fail 1, stopped 1$/m);
    assert.match(out, /^by tier: full 1, small 2$/m);
    assert.match(out, /^stopped at: pr-gates 1$/m);
    assert.match(out, /^red gates: docs-gate 2, proven-red 1$/m);
    assert.match(out, /^review findings: standards 1, spec 3$/m);
    assert.match(out, /^ {2}2026-12-03 #3 standards: raw fetch in api\.js$/m);
  });

  it('summary --since leaves out older runs', () => {
    const dir = repo();
    ledger(dir, ['add', 'at=2026-11-01T10:00:00Z', 'mode=build', 'status=done', 'red=docs-gate', 'finding=spec: old finding']);
    ledger(dir, ['add', 'at=2026-12-02T10:00:00Z', 'mode=build', 'status=done']);
    const { out } = ledger(dir, ['summary', '--since', '2026-12-01']);
    assert.match(out, /^run-ledger: 1 runs since 2026-12-01/m);
    assert.doesNotMatch(out, /old finding|docs-gate/);
  });

  it('summary says so when there is no ledger yet', () => {
    const { status, out } = ledger(repo(), ['summary']);
    assert.equal(status, 0, out);
    assert.match(out, /run-ledger: 0 runs/);
  });

  it('writes to GT_LEDGER when set, and exits 2 outside a git repo without it', () => {
    const file = path.join(tempDir(), 'runs.tsv');
    const outside = tempDir();
    assert.equal(ledger(outside, ['add', 'mode=build', 'status=done'], { GT_LEDGER: file }).status, 0);
    assert.equal(rows(file).length, 1);
    assert.equal(ledger(outside, ['add', 'mode=build', 'status=done']).status, 2);
  });
});
