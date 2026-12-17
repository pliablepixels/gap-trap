// Scope. Reads a range and prints which build steps run and which are
// skipped, so a typo does not pay for a feature's ceremony.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, sh, tempDir } from './helpers.mjs';

const script = path.join(GATES, 'scope.sh');
const scope = (dir, env = {}) => sh(script, ['main', 'HEAD'], { cwd: dir, env: { ...process.env, ...env } });

const lines = (n) => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};\n`).join('');

/** Main holds a small app; `files` lands on a feature branch. */
function branch(files, message = 'feat: thing') {
  const dir = makeRepo({
    'src/a.js': 'export const a = 1;\n',
    'src/a.test.js': "expect(a).toBe(1);\n",
    'docs/guide.md': 'Guide.\n',
    'agents/project/testing.md': 'Playbook.\n',
    'AGENTS.md': 'Rules.\n',
    'go.mod': 'module x\n',
  });
  git(dir, 'checkout', '-qb', 'feature');
  commit(dir, files, message);
  return dir;
}

describe('scope.sh', () => {
  it('calls a docs-only change the docs tier and skips the test and review steps', () => {
    const { status, out } = scope(branch({ 'docs/guide.md': 'Guide, clearer.\n', 'README.md': 'x\n' }, 'docs: guide'));
    assert.equal(status, 0, out);
    assert.match(out, /^scope: tier docs: 0 code files, 0 code lines, 0 test files, 2 doc files/m);
    assert.match(out, /^scope: risk low$/m);
    assert.match(out, /^ {2}skip {2}tests-first +no code changed/m);
    assert.match(out, /^ {2}skip {2}review +no code changed/m);
    assert.match(out, /^ {2}run {3}implement +/m);
  });

  it('calls a few code lines with a test the small tier: tests first, a review, no plan', () => {
    const { status, out } = scope(branch({ 'src/a.js': 'export const a = 2;\n', 'src/a.test.js': 'expect(a).toBe(2);\n' }));
    assert.equal(status, 0, out);
    assert.match(out, /^scope: tier small: 1 code files, 2 code lines, 1 test files, 0 doc files/m);
    assert.match(out, /^ {2}run {3}tests-first +/m);
    assert.match(out, /^ {2}skip {2}plan +/m);
    assert.match(out, /^ {2}skip {2}pr-gates +left to CI/m);
    assert.match(out, /^ {2}run {3}review +/m);
    assert.doesNotMatch(out, /ci-review|local-review/);
  });

  it('does not count test lines against the size limit', () => {
    const { out } = scope(branch({ 'src/a.js': 'export const a = 2;\n', 'src/a.test.js': `expect(a).toBe(2);\n${lines(400)}` }));
    assert.match(out, /^scope: tier small: 1 code files, 2 code lines/m);
  });

  it('calls a change over the line limit the full tier and says which limit', () => {
    const { status, out } = scope(branch({ 'src/b.js': lines(8) }), { GT_SMALL_LINES: '5' });
    assert.equal(status, 0, out);
    assert.match(out, /^scope: tier full: 8 code lines is over the limit of 5$/m);
    assert.match(out, /^scope: risk low$/m);
    assert.match(out, /^ {2}run {3}plan +/m);
    assert.match(out, /^ {2}run {3}review +/m);
  });

  it('calls a change over the file limit the full tier', () => {
    const { out } = scope(branch({ 'src/b.js': 'b\n', 'src/c.js': 'c\n', 'src/d.js': 'd\n' }), { GT_SMALL_FILES: '2' });
    assert.match(out, /^scope: tier full: 3 code files is over the limit of 2$/m);
  });

  it('marks a manifest change full and high risk, naming the manifest', () => {
    const { out } = scope(branch({ 'go.mod': 'module x\n\nrequire y v1\n' }));
    assert.match(out, /^scope: tier full: dependency manifest changed \(go\.mod\)$/m);
    assert.match(out, /^scope: risk high$/m);
  });

  it('marks a human-only path full and high risk', () => {
    const { out } = scope(branch({ 'src/auth/login.js': 'export const login = 1;\n' }));
    assert.match(out, /^scope: tier full: human-only path changed \(src\/auth\/login\.js\)$/m);
    assert.match(out, /^scope: risk high$/m);
  });

  it('marks a tamper gate finding full and high risk', () => {
    const { out } = scope(branch({ 'AGENTS.md': 'Rules, looser.\n' }, 'docs: rules'));
    assert.match(out, /^scope: tier full: the tamper gate has findings$/m);
    assert.match(out, /^scope: risk high$/m);
  });

  it('keeps a change small when its only tamper finding is a weak assertion', () => {
    const weak = { 'src/a.js': 'export const a = 2;\n', 'src/a.test.js': 'expect(a).toBe(2);\nexpect(a).toBeDefined();\n' };
    const { out } = scope(branch(weak));
    assert.match(out, /^scope: tier small: /m);
    assert.match(out, /^scope: risk low$/m);
    assert.match(scope(branch({ ...weak, 'src/a.test.js': null })).out, /^scope: risk high$/m);
  });

  it('never calls a playbook change docs: agents read it as instructions', () => {
    const { out } = scope(branch({ 'agents/project/testing.md': 'Playbook, changed.\n' }, 'docs: playbook'));
    assert.match(out, /^scope: tier small: /m);
    assert.match(out, /^ {2}run {3}review +/m);
  });

  it('prints the route for a named tier with no range, for the start of a run', () => {
    const { status, out } = sh(script, ['--tier', 'small'], { cwd: tempDir() });
    assert.equal(status, 0, out);
    assert.match(out, /^scope: tier small: provisional, named by the caller$/m);
    assert.match(out, /^ {2}skip {2}plan +/m);
  });

  it('writes tier and risk to GITHUB_OUTPUT and the route to GITHUB_STEP_SUMMARY', () => {
    const dir = branch({ 'go.mod': 'module x\n\nrequire y v1\n' });
    const output = path.join(tempDir(), 'out');
    const summary = path.join(tempDir(), 'summary');
    writeFileSync(output, '');
    writeFileSync(summary, '');
    scope(dir, { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary });
    assert.equal(readFileSync(output, 'utf8'), 'tier=full\nrisk=high\n');
    assert.match(readFileSync(summary, 'utf8'), /scope: tier full: dependency manifest changed/);
  });

  it('exits 2 on an unknown tier name, an unresolved ref, or an empty range', () => {
    const dir = branch({ 'README.md': 'x\n' });
    assert.equal(sh(script, ['--tier', 'huge'], { cwd: dir }).status, 2);
    const bad = sh(script, ['no-such-ref', 'HEAD'], { cwd: dir });
    assert.equal(bad.status, 2, bad.out);
    assert.match(bad.out, /cannot resolve/);
    const empty = sh(script, ['HEAD', 'HEAD'], { cwd: dir });
    assert.equal(empty.status, 2, empty.out);
    assert.match(empty.out, /0 changed files/);
  });
});
