// Docs gate (P10). A feat or fix that changes code moves a doc with it, or
// says in writing why no doc changes.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, sh } from './helpers.mjs';

const script = path.join(GATES, 'docs-gate.sh');
const gate = (dir, env = {}) =>
  sh(script, ['main', 'HEAD'], { cwd: dir, env: { ...process.env, PR_BODY: '', PR_TITLE: '', ...env } });

function branch(files, message = 'feat: thing') {
  const dir = makeRepo({ 'src/a.js': 'export const a = 1;\n', 'src/a.test.js': 'expect(a).toBe(1);\n', 'docs/guide.md': 'Guide.\n' });
  git(dir, 'checkout', '-qb', 'feature');
  commit(dir, files, message);
  return dir;
}

const CODE = { 'src/a.js': 'export const a = 2;\n' };

describe('docs-gate.sh', () => {
  it('fails a feat that changes code and no doc, with no reason given', () => {
    const { status, out } = gate(branch(CODE));
    assert.equal(status, 1, out);
    assert.match(out, /docs-gate: 1 code files and 0 doc files changed/);
    assert.match(out, /::error title=Docs did not move::/);
  });

  it('fails a fix the same way', () => {
    assert.equal(gate(branch(CODE, 'fix(api): off by one')).status, 1);
  });

  it('passes when a doc file changed in the range', () => {
    const { status, out } = gate(branch({ ...CODE, 'docs/guide.md': 'Guide, with a.\n' }));
    assert.equal(status, 0, out);
    assert.match(out, /1 code files and 1 doc files changed/);
  });

  it('passes with a Docs: trailer in a commit in the range', () => {
    const { status, out } = gate(branch(CODE, 'fix: off by one\n\nDocs: none, the guide already describes this behavior'));
    assert.equal(status, 0, out);
    assert.match(out, /Docs: reason/);
  });

  it('passes with a ## Docs section in the PR body', () => {
    const { status, out } = gate(branch(CODE), { PR_BODY: '## Acceptance\n- [A1] x\n\n## Docs\nnone: internal rename of a default\n' });
    assert.equal(status, 0, out);
  });

  it('fails when the ## Docs section holds only an HTML comment', () => {
    assert.equal(gate(branch(CODE), { PR_BODY: '## Docs\n<!-- which docs? -->\n## Checks run\nx\n' }).status, 1);
  });

  it('passes a range with no feat or fix commit', () => {
    const { status, out } = gate(branch(CODE, 'refactor: rename a'));
    assert.equal(status, 0, out);
    assert.match(out, /no feat or fix/);
  });

  it('reads the type from PR_TITLE when the commits do not carry it', () => {
    assert.equal(gate(branch(CODE, 'wip'), { PR_TITLE: 'feat: thing' }).status, 1);
  });

  it('passes a feat that changes only tests', () => {
    const { status, out } = gate(branch({ 'src/a.test.js': 'expect(a).toBe(1);\nexpect(a).not.toBe(2);\n' }));
    assert.equal(status, 0, out);
    assert.match(out, /0 code files/);
  });

  it('exits 2 when base or head does not resolve', () => {
    const { status, out } = sh(script, ['no-such-ref', 'HEAD'], { cwd: branch(CODE) });
    assert.equal(status, 2, out);
    assert.match(out, /cannot resolve/);
  });
});
