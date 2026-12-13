// Review workflow (gap-trap/workflows/review.js): the gates and the two
// reviews over someone else's PR. It reports; it never fixes, pushes, or
// merges. Agents are stubs here (see runWorkflow in helpers.mjs).
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runWorkflow } from './helpers.mjs';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap/workflows/review.js');

const ARGS = {
  pr: 41,
  dir: '/tmp/pr-41',
  base: 'origin/main',
  gates: '/tmp/base-41/scripts',
  title: 'feat: cap the page size',
  description: 'Caps the page size at 100.',
  acceptance: ['[A1] a page over 100 returns 100 items'],
};
const PASSED = { gate: 'tamper-gate', exit: 0, line: 'nothing found' };
const CHECK = { tier: 'small', risk: 'low', route: 'scope: tier small', gates: [PASSED] };
const CLEAN = { findings: [] };
const FINDING = { findings: [{ where: 'src/a.js', problem: 'cap not applied to offset', must_fix: true }] };
const DEFAULTS = { check: CHECK, 'review:standards': CLEAN, 'review:spec': CLEAN };
const run = (args, replies) => runWorkflow(file, args, replies, DEFAULTS);

describe('review workflow', () => {
  it('runs the check and two reviewers, and nothing that writes', async () => {
    const { result, labels, calls } = await run(ARGS);
    assert.deepEqual(labels, ['check', 'review:standards', 'review:spec']);
    assert.equal(result.status, 'done');
    assert.equal(result.verdict, 'pass');
    for (const c of calls) assert.match(c.prompt, /\/tmp\/pr-41/);
    assert.match(calls[2].prompt, /\[A1\] a page over 100 returns 100 items/);
  });

  it('runs the gate scripts from the base, never the copies the PR could have edited', async () => {
    const { calls } = await run(ARGS);
    assert.match(calls[0].prompt, /sh \/tmp\/base-41\/scripts\/scope\.sh origin\/main HEAD/);
    assert.match(calls[0].prompt, /\/tmp\/base-41\/scripts\/tamper-gate\.sh/);
    assert.doesNotMatch(calls[0].prompt, /sh scripts\//);
  });

  it('does not run the PR code unless told the PR is trusted, and says what it skipped', async () => {
    const { result, calls } = await run(ARGS);
    assert.doesNotMatch(calls[0].prompt, /proven.red|flake-check|combined gate command/);
    assert.deepEqual(result.skipped, ['the combined gate command', 'proven red', 'flake-check', 'mutation smoke']);
  });

  it('runs every gate on a trusted PR', async () => {
    const { result, calls } = await run({ ...ARGS, trusted: true });
    assert.match(calls[0].prompt, /proven red/);
    assert.match(calls[0].prompt, /flake-check/);
    assert.deepEqual(result.skipped, []);
  });

  it('fails the verdict on a red gate, and still runs the reviews', async () => {
    const red = { gate: 'docs-gate', exit: 1, line: 'Docs did not move' };
    const { result, labels } = await run(ARGS, { check: { ...CHECK, gates: [PASSED, red] } });
    assert.equal(labels.length, 3);
    assert.equal(result.verdict, 'fail');
    assert.deepEqual(result.red, ['docs-gate: exit 1: Docs did not move']);
  });

  it('lists a gate the base does not have as not run, without failing the PR for it', async () => {
    const missing = { gate: 'docs-gate', exit: 127, line: 'not installed' };
    const { result } = await run({ ...ARGS, trusted: true }, { check: { ...CHECK, gates: [PASSED, missing] } });
    assert.equal(result.verdict, 'pass');
    assert.deepEqual(result.skipped, ['docs-gate (not installed)']);
  });

  it('fails the verdict on a finding that must be fixed, kept under its own axis', async () => {
    const { result } = await run(ARGS, { 'review:spec': FINDING });
    assert.equal(result.verdict, 'fail');
    assert.equal(result.spec.length, 1);
    assert.equal(result.standards.length, 0);
  });

  it('judges against the title and description when the PR has no acceptance lines, and says so', async () => {
    const { result, calls } = await run({ ...ARGS, acceptance: [] });
    assert.match(calls[2].prompt, /Caps the page size at 100\./);
    assert.match(calls[2].prompt, /feat: cap the page size/);
    assert.equal(result.judged_against, 'the PR title and description: it has no acceptance lines');
  });

  it('skips the reviewers on a docs-only PR', async () => {
    const { result, labels } = await run(ARGS, { check: { ...CHECK, tier: 'docs' } });
    assert.deepEqual(labels, ['check']);
    assert.equal(result.verdict, 'pass');
    assert.match(result.note, /docs-only/);
  });

  it('reports the change as unreviewed when a reviewer returns nothing', async () => {
    const { result } = await run(ARGS, { 'review:standards': null });
    assert.equal(result.status, 'stopped');
    assert.match(result.why, /unreviewed/);
  });

  it('stops before any agent without a PR, a checkout directory, a base, or a gates directory', async () => {
    for (const bad of [{ ...ARGS, pr: undefined }, { ...ARGS, dir: '' }, { ...ARGS, base: '' }, { ...ARGS, gates: '' }, undefined]) {
      const { result, labels } = await run(bad);
      assert.equal(result.status, 'stopped');
      assert.deepEqual(labels, []);
    }
  });
});
