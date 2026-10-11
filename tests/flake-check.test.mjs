// Flake check. Each changed test file here is a shell script that the stubbed
// run_tests executes; a counter file outside the worktree lets one fail on a
// chosen run, so a flaky test is a deterministic one.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, sh, tempDir } from './helpers.mjs';

function install() {
  const src = readFileSync(path.join(GATES, 'flake-check.sh'), 'utf8').replace(
    /run_tests\(\) \{[\s\S]*?\n\}/,
    'run_tests() {\n  sh "$1"\n}',
  );
  const gate = path.join(tempDir(), 'flake-check.sh');
  writeFileSync(gate, src);
  return gate;
}

// Fails on run number $1 (counting from 1), passes every other run.
const failOnRun = (n) =>
  `c=$(cat "$COUNTER" 2>/dev/null || echo 0); c=$((c + 1)); echo "$c" > "$COUNTER"; [ "$c" -ne ${n} ]\n`;

function setup(testBody, file = 'src/thing.test.js') {
  const repo = makeRepo({ 'src/thing.js': 'x\n' });
  const base = git(repo, 'rev-parse', 'HEAD');
  const head = commit(repo, { [file]: testBody }, 'feat: thing');
  const counter = path.join(tempDir(), 'count');
  const check = (env = {}, args = [base, head]) =>
    sh(install(), args, { cwd: repo, env: { ...process.env, COUNTER: counter, ...env } });
  const runs = () => Number(readFileSync(counter, 'utf8'));
  return { repo, base, head, check, runs };
}

describe('flake-check.sh', () => {
  it('passes a changed test that passes every run, and says how many runs it made', () => {
    const { check, runs } = setup(failOnRun(0));
    const { status, out } = check();
    assert.equal(status, 0, out);
    assert.match(out, /src\/thing\.test\.js passed 5\/5 runs/);
    assert.match(out, /ran 1 changed test file\(s\) 5 times each/);
    assert.equal(runs(), 5);
  });

  it('fails a changed test that fails one run, naming the file and its pass count', () => {
    const { check } = setup(failOnRun(3));
    const { status, out } = check();
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Flaky or failing test::.*src\/thing\.test\.js passed 4\/5 runs/);
  });

  it('runs GT_FLAKE_RUNS times', () => {
    const { check, runs } = setup(failOnRun(0));
    assert.equal(check({ GT_FLAKE_RUNS: '3' }).status, 0);
    assert.equal(runs(), 3);
  });

  it('says it cannot run when GT_FLAKE_RUNS is not a positive number', () => {
    const { check } = setup(failOnRun(0));
    assert.equal(check({ GT_FLAKE_RUNS: '0' }).status, 2);
    assert.equal(check({ GT_FLAKE_RUNS: 'five' }).status, 2);
  });

  it('passes and says so when no test changed', () => {
    const repo = makeRepo({ 'src/thing.js': 'x\n' });
    const base = git(repo, 'rev-parse', 'HEAD');
    const head = commit(repo, { 'src/thing.js': 'y\n' }, 'fix: thing');
    const { status, out } = sh(install(), [base, head], { cwd: repo });
    assert.equal(status, 0, out);
    assert.match(out, /no unit test file added or modified.*ran nothing/);
  });

  it('runs the head version even when the checkout is on the base', () => {
    const { repo, base, check } = setup(failOnRun(0));
    git(repo, 'checkout', '-q', base);
    const { status, out } = check();
    assert.equal(status, 0, out);
    assert.match(out, /passed 5\/5 runs/);
  });

  it('says it cannot run when the test command is missing (exit 127)', () => {
    const { status, out } = setup('no-such-runner-xyz\n').check();
    assert.equal(status, 2, out);
    assert.match(out, /could not be run.*exit 127/);
  });

  it('says it cannot run when the test command is killed by a signal', () => {
    const { status, out } = setup('kill -TERM $$\n').check();
    assert.equal(status, 2, out);
    assert.match(out, /was killed/);
  });
});
