// Stop gate. The Claude Code Stop hook that refuses to let the agent end its
// turn over a red gate, and lets go after GT_STOP_MAX tries so it cannot loop.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, run, tempDir, writeFiles } from './helpers.mjs';

const script = path.join(GATES, 'stop-gate.sh');
const stop = (dir, cmd, env = {}) =>
  run('sh', [script], { cwd: dir, env: { ...process.env, GT_GATES_CMD: cmd, ...env } });

describe('stop-gate.sh', () => {
  it('allows the stop when nothing changed, without running the gates', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    const { status, out } = stop(dir, 'echo RAN; exit 1');
    assert.equal(status, 0, out);
    assert.doesNotMatch(out, /RAN/);
  });

  it('passes the changed paths to the gates and allows a green stop', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n', 'new file.txt': 'n\n' });
    const seen = path.join(tempDir(), 'args');
    const { status, out } = stop(dir, `for f in "$@"; do echo "got:$f"; done > '${seen}'`);
    assert.equal(status, 0, out);
    assert.equal(readFileSync(seen, 'utf8'), 'got:a.txt\ngot:new file.txt\n');
    assert.match(out, /2 changed file/);
  });

  it('blocks the stop with exit 2 and the gate output when a gate is red', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n' });
    const { status, out } = stop(dir, 'echo "expected 1 to be 2"; exit 1');
    assert.equal(status, 2, out);
    assert.match(out, /a gate is red/);
    assert.match(out, /expected 1 to be 2/);
  });

  it('counts commits on a new branch with no upstream against the default branch', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    git(dir, 'checkout', '-qb', 'gt/1-thing');
    commit(dir, { 'b.txt': 'b\n' }, 'feat: thing');
    const { status, out } = stop(dir, 'echo "red"; exit 1');
    assert.equal(status, 2, out);
    assert.match(out, /1 changed file/);
  });

  it('blocks when the gates could not run', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n' });
    const { status, out } = stop(dir, 'exit 127');
    assert.equal(status, 2, out);
    assert.match(out, /could not run/);
  });

  it('lets the turn end after GT_STOP_MAX blocks in a row, then counts again', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n' });
    const env = { GT_STOP_MAX: '2' };
    assert.equal(stop(dir, 'exit 1', env).status, 2);
    assert.equal(stop(dir, 'exit 1', env).status, 2);
    const third = stop(dir, 'exit 1', env);
    assert.equal(third.status, 0, third.out);
    assert.match(third.out, /still red/);
    assert.equal(stop(dir, 'exit 1', env).status, 2);
  });

  it('a green run resets the block count', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n' });
    const env = { GT_STOP_MAX: '1' };
    assert.equal(stop(dir, 'exit 1', env).status, 2);
    assert.equal(stop(dir, 'exit 0', env).status, 0);
    writeFiles(dir, { 'a.txt': 'c\n' });
    assert.equal(stop(dir, 'exit 1', env).status, 2);
  });

  // One gate command throughout, so only the working state moves the stamp;
  // `rc` sets what the next run of it returns.
  const gateWithRc = () => {
    const rc = path.join(tempDir(), 'rc');
    return { cmd: `echo RAN; exit $(cat '${rc}')`, set: (code) => writeFileSync(rc, `${code}\n`) };
  };

  it('skips the gates when nothing changed since a green run', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    writeFiles(dir, { 'a.txt': 'b\n', 'new.txt': 'n\n' });
    const gate = gateWithRc();
    gate.set(0);
    assert.equal(stop(dir, gate.cmd).status, 0);
    gate.set(1);
    const { status, out } = stop(dir, gate.cmd);
    assert.equal(status, 0, out);
    assert.doesNotMatch(out, /RAN/);
    assert.match(out, /unchanged since the last green run/);
    assert.equal(stop(dir, 'exit 1').status, 2, 'another gate command runs');
  });

  it('runs again after an edit, a new file, or a commit since the green run', () => {
    const dir = makeRepo({ 'a.txt': 'a\n' });
    git(dir, 'checkout', '-qb', 'gt/1-thing');
    const gate = gateWithRc();
    const greenThenChange = (change) => {
      gate.set(0);
      assert.equal(stop(dir, gate.cmd).status, 0);
      change();
      gate.set(1);
      assert.equal(stop(dir, gate.cmd).status, 2);
    };
    writeFiles(dir, { 'a.txt': 'b\n' });
    greenThenChange(() => writeFiles(dir, { 'a.txt': 'c\n' }));
    greenThenChange(() => writeFiles(dir, { 'new.txt': 'n\n' }));
    greenThenChange(() => writeFiles(dir, { 'new.txt': 'm\n' }));
    greenThenChange(() => {
      git(dir, 'add', '-A');
      git(dir, 'commit', '-qm', 'wip');
    });
  });
});
