// Build workflow (gap-trap/workflows/build.js). The script runs inside Claude
// Code's Workflow tool, which supplies agent(), parallel(), phase(), and log().
// Here those are stubs, so the test checks the script's own decisions: which
// agents it starts for each tier, and where it stops.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runWorkflow } from './helpers.mjs';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap/workflows/build.js');
const source = readFileSync(file, 'utf8');
const ARGS = { intent: 'cap the page size', tier: 'small', issue: 12, base: 'main', ci: true, acceptance: ['[A1] a page over 100 returns 100 items'] };
const FULL = { ...ARGS, tier: 'full' };
const SMALL_OK = { findings: [], tier: 'small', risk: 'low', route: 'scope: tier small' };
const GREEN = { green: true, tier: 'small', risk: 'low', route: 'scope: tier small', body: '/tmp/pr.md', failures: [] };
const FULL_GREEN = { ...GREEN, tier: 'full' };
const CLEAN = { findings: [] };
const FINDING = { findings: [{ where: 'src/a.js', problem: 'cap not applied to offset', must_fix: true }] };

const DEFAULTS = {
  plan: { tasks: [{ title: 'cap', brief: 'cap it', acceptance: ['A1'] }, { title: 'docs', brief: 'say so', acceptance: [] }] },
  work: { ok: true, summary: 'done', steps: [{ step: 'tests-first', note: '1 test, red on an assertion' }, { step: 'implement', note: 'cap in query.js' }] },
  check: GREEN,
  review: { ...CLEAN, tier: 'small', risk: 'low', route: 'scope: tier small' },
  'review:standards': CLEAN,
  'review:spec': CLEAN,
  fix: { ok: true, summary: 'fixed' },
  're-review': CLEAN,
  land: { ok: true, summary: 'PR #13, auto-merge queued', pr: '#13' },
};

const run = (args, replies) => runWorkflow(file, args, replies, DEFAULTS);

describe('build workflow', () => {
  it('has a literal meta block whose phases the script uses', () => {
    assert.match(source, /^export const meta = \{/);
    for (const title of ['plan', 'work', 'check', 'review', 'land']) assert.match(source, new RegExp(`title: '${title}'`));
  });

  it('small tier with required CI checks: work, one reviewer the script briefs, land', async () => {
    const { result, labels, calls } = await run({ ...ARGS, issue: null });
    assert.deepEqual(labels, ['work:1', 'review', 'land']);
    assert.equal(result.status, 'done');
    assert.equal(result.tier, 'small');
    assert.equal(result.risk, 'low');
    assert.deepEqual(result.review, { standards: 0, spec: 0, must: [] });
    for (const step of ['plan', 'pr-gates']) assert.equal(result.steps.find((s) => s.step === step).state, 'skip');
    const review = calls.find((c) => c.label === 'review').prompt;
    assert.match(review, /scripts\/scope\.sh main HEAD/);
    assert.match(review, /\[A1\] a page over 100 returns 100 items/);
    const land = calls.find((c) => c.label === 'land').prompt;
    assert.match(land, /queue auto-merge/);
    assert.match(land, /## Route[^]*scope: tier small/);
  });

  it('small tier without required CI checks runs the gates here first', async () => {
    const { result, labels } = await run({ ...ARGS, ci: false });
    assert.deepEqual(labels, ['work:1', 'check', 'review', 'land']);
    assert.equal(result.steps.find((s) => s.step === 'pr-gates').state, 'run');
    const fixed = await run({ ...ARGS, ci: false }, { review: { ...SMALL_OK, findings: FINDING.findings }, 're-review': SMALL_OK });
    assert.deepEqual(fixed.labels, ['work:1', 'check', 'review', 'fix', 'check', 're-review', 'land']);
  });

  it('commits a test with its code, never a red test alone', async () => {
    const { calls } = await run(ARGS);
    assert.match(calls[0].prompt, /go in one commit/);
    assert.doesNotMatch(calls[0].prompt, /before any implementation/);
  });

  it('small tier: a finding gets one fix and a scoped re-review, which reads the risk again', async () => {
    const { result, labels } = await run(ARGS, {
      review: { ...SMALL_OK, findings: [{ where: 'src/a.js', problem: 'spec: cap not applied', must_fix: true }] },
      're-review': { ...SMALL_OK, risk: 'high' },
    });
    assert.deepEqual(labels, ['work:1', 'review', 'fix', 're-review', 'land']);
    assert.equal(result.risk, 'high');
    assert.deepEqual(result.review, { standards: 0, spec: 1, must: ['src/a.js: spec: cap not applied'] });
  });

  it('small tier: stops when the reviewer returns nothing or the finding stays', async () => {
    const finding = { ...SMALL_OK, findings: FINDING.findings };
    for (const replies of [{ review: null }, { review: finding, 're-review': finding }]) {
      const { result, labels } = await run(ARGS, replies);
      assert.equal(result.status, 'stopped');
      assert.equal(result.step, 'review');
      assert.ok(!labels.includes('land'));
    }
  });

  it('docs tier: no tests, no review', async () => {
    const { result, labels, calls } = await run({ ...ARGS, tier: 'docs', acceptance: [] }, { check: { ...GREEN, tier: 'docs' } });
    assert.deepEqual(labels, ['work:1', 'check', 'land']);
    assert.equal(result.status, 'done');
    assert.doesNotMatch(calls[0].prompt, /tests-first/);
    assert.equal(result.steps.find((s) => s.step === 'review').state, 'skip');
  });

  it('full tier: a plan, then one work agent per task in order', async () => {
    const { result, labels } = await run({ ...ARGS, tier: 'full' }, { check: { ...GREEN, tier: 'full' } });
    assert.deepEqual(labels, ['plan', 'work:1', 'work:2', 'check', 'review:standards', 'review:spec', 'land']);
    assert.equal(result.status, 'done');
  });

  it('a failed review gets one fix wave, a recheck, and a scoped re-review', async () => {
    const { result, labels, calls } = await run(FULL, { 'review:spec': FINDING, check: FULL_GREEN });
    assert.deepEqual(labels, ['plan', 'work:1', 'work:2', 'check', 'review:standards', 'review:spec', 'fix', 'check', 're-review', 'land']);
    assert.equal(result.status, 'done');
    assert.match(calls.find((c) => c.label === 'fix').prompt, /cap not applied to offset/);
    assert.deepEqual(result.review, { standards: 0, spec: 1, must: ['spec: src/a.js: cap not applied to offset'] });
  });

  it('stops when the re-review still has a finding, and never lands', async () => {
    const { result, labels } = await run(FULL, { 'review:spec': FINDING, 're-review': FINDING, check: FULL_GREEN });
    assert.equal(result.status, 'stopped');
    assert.equal(result.step, 'review');
    assert.ok(!labels.includes('land'));
  });

  it('red gates get one fix, then stop the run when still red', async () => {
    const red = { ...GREEN, green: false, failures: ['proven-red: exit 1'] };
    const { result, labels } = await run({ ...ARGS, ci: false }, { check: red });
    assert.deepEqual(labels, ['work:1', 'check', 'fix', 'check']);
    assert.equal(result.status, 'stopped');
    assert.equal(result.step, 'pr-gates');
    assert.match(result.why, /proven-red: exit 1/);
    assert.deepEqual(result.red, ['proven-red: exit 1']);
  });

  it('stops when the work agent reports it could not finish', async () => {
    const { result, labels } = await run(ARGS, { 'work:1': { ok: false, summary: 'the fix needs a contract bypass', steps: [] } });
    assert.deepEqual(labels, ['work:1']);
    assert.equal(result.status, 'stopped');
    assert.match(result.why, /contract bypass/);
  });

  it('stops a docs run that turns out to change code: it has no acceptance lines', async () => {
    const { result, labels } = await run({ ...ARGS, tier: 'docs', acceptance: [] }, { check: GREEN });
    assert.equal(result.status, 'stopped');
    assert.equal(result.step, 'scope');
    assert.ok(!labels.includes('land'));
  });

  it('a small run that scope calls full goes on, under the full tier', async () => {
    const full = { ...SMALL_OK, tier: 'full' };
    const { result, labels } = await run(ARGS, { review: full, check: FULL_GREEN });
    assert.deepEqual(labels, ['work:1', 'review', 'check', 'review:standards', 'review:spec', 'land']);
    assert.equal(result.status, 'done');
    assert.equal(result.tier, 'full');
    const local = await run({ ...ARGS, ci: false }, { check: FULL_GREEN });
    assert.deepEqual(local.labels, ['work:1', 'check', 'review:standards', 'review:spec', 'land']);
  });

  it('high risk lands as a PR for a person, with no auto-merge', async () => {
    const { calls } = await run(ARGS, { review: { ...SMALL_OK, risk: 'high' } });
    const land = calls.find((c) => c.label === 'land').prompt;
    assert.match(land, /needs-human/);
    assert.doesNotMatch(land, /queue auto-merge/);
  });

  it('stops before any agent on a missing intent, an unknown tier, or a code tier with no acceptance lines', async () => {
    for (const bad of [{ ...ARGS, intent: '' }, { ...ARGS, tier: 'huge' }, { ...ARGS, acceptance: [] }, undefined]) {
      const { result, labels } = await run(bad);
      assert.equal(result.status, 'stopped');
      assert.equal(result.step, 'args');
      assert.deepEqual(labels, []);
    }
  });
});
