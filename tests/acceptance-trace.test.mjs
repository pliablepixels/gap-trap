// Acceptance trace. A repo whose head commit adds one unit test and one e2e
// step file; each case is a PR body checked against that range.
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, run, tempDir } from './helpers.mjs';

const script = path.join(GATES, 'acceptance-trace.sh');

function setup() {
  const repo = makeRepo({ 'src/old.test.js': '// covers [A7]\n', 'src/thing.js': 'x\n' });
  const base = git(repo, 'rev-parse', 'HEAD');
  const head = commit(
    repo,
    {
      'src/thing.js': '// [A3] mentioned in source only\n',
      'src/thing.test.js': '// [A1] it works\n// [A40] the long one\n',
      'e2e/login.ts': '// [A2] the user logs in\n',
      'src/other.spec.mts': '// [A6] spec-named tests count too\n',
    },
    'feat: thing',
  );
  return (body, env = {}) =>
    run('sh', [script, base, head], { cwd: repo, env: { ...process.env, PR_BODY: body, ...env } });
}

describe('acceptance-trace.sh', () => {
  it('passes when every acceptance line has an ID found in a changed unit or e2e test', () => {
    const { status, out } = setup()('## Acceptance\n- [A1] it works\n* [A2] the user logs in\n');
    assert.equal(status, 0, out);
    assert.match(out, /2 acceptance line\(s\), 2 traced to 3 changed test file\(s\)/);
  });

  it('counts .spec and .mts test files, as the tamper gate does', () => {
    const { status, out } = setup()('## Acceptance\n- [A6] spec-named tests count too\n');
    assert.equal(status, 0, out);
  });

  it('fails a line with no ID', () => {
    const { status, out } = setup()('## Acceptance\n- [A1] it works\n- it is fast\n');
    assert.equal(status, 1, out);
    assert.match(out, /Acceptance line without an ID::.*it is fast/);
  });

  it('fails an ID no changed test mentions, naming the ID and its line', () => {
    const { status, out } = setup()('## Acceptance\n- [A4] it is fast\n');
    assert.equal(status, 1, out);
    assert.match(out, /Acceptance line not traced::.*\[A4\]: - \[A4\] it is fast/);
  });

  it('does not count an ID found only in a test the range did not touch', () => {
    assert.equal(setup()('## Acceptance\n- [A7] old behavior\n').status, 1);
  });

  it('does not count an ID found only in a changed source file', () => {
    assert.equal(setup()('## Acceptance\n- [A3] it is wired\n').status, 1);
  });

  it('matches IDs whole, so [A40] in a test does not trace [A4]', () => {
    const check = setup();
    assert.equal(check('## Acceptance\n- [A40] long\n').status, 0);
    assert.equal(check('## Acceptance\n- [A4] shorter\n').status, 1);
  });

  it('fails a duplicate ID', () => {
    const { status, out } = setup()('## Acceptance\n- [A1] it works\n- [A1] it still works\n');
    assert.equal(status, 1, out);
    assert.match(out, /Duplicate acceptance ID::\[A1\]/);
  });

  it('accepts a no-test line with a reason, as a warning', () => {
    const { status, out } = setup()('## Acceptance\n- [A1] it works\n- [A5] lint stays clean, no-test: the lint gate covers it\n');
    assert.equal(status, 0, out);
    assert.match(out, /::warning title=Acceptance line without a test::\[A5\]/);
    assert.match(out, /1 excused by no-test/);
  });

  it('does not excuse a no-test line that gives no reason', () => {
    assert.equal(setup()('## Acceptance\n- [A5] lint stays clean no-test:\n').status, 1);
  });

  it('ignores list lines inside HTML comments and other sections', () => {
    const body = '## Acceptance\n<!--\n- [A9] example line\n-->\n- [A1] it works\n\n## Notes\n- not an acceptance line\n';
    const { status, out } = setup()(body);
    assert.equal(status, 0, out);
    assert.match(out, /1 acceptance line\(s\)/);
  });

  it('fails when the acceptance section has no list lines to trace', () => {
    const { status, out } = setup()('## Acceptance\nit works\n');
    assert.equal(status, 1, out);
    assert.match(out, /traced 0 lines/);
  });

  it('says it cannot run when perl is missing, instead of failing the PR', () => {
    const bin = tempDir();
    symlinkSync('/bin/sh', path.join(bin, 'sh'));
    const { status, out } = setup()('## Acceptance\n- [A1] it works\n', { PATH: bin });
    assert.equal(status, 2, out);
    assert.match(out, /perl is not installed/);
  });

  it('says it cannot run without a merge base', () => {
    const check = (body) =>
      run('sh', [script, 'no-such-ref', 'HEAD'], { cwd: tempDir(), env: { ...process.env, PR_BODY: body } });
    assert.equal(check('## Acceptance\n- [A1] x\n').status, 2);
  });
});
