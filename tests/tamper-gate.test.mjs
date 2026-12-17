// Tamper gate. Each case is one way a range can weaken what the other gates
// read, plus the passes and the code-owner override.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, sh } from './helpers.mjs';

const script = path.join(GATES, 'tamper-gate.sh');
const gate = (dir, env = {}) =>
  sh(script, ['main', 'HEAD'], { cwd: dir, env: { ...process.env, GT_GATE_CHANGE_APPROVED: '', ...env } });

const TEST = "import { it } from 'vitest';\nit('adds', () => {\n  expect(add(1, 2)).toBe(3);\n  expect(add(0, 0)).toBe(0);\n});\n";

/** A repo with a source file and a test on main, and a feature branch checked out. */
function repo(extra = {}) {
  const dir = makeRepo({ 'src/add.js': 'export const add = (a, b) => a + b;\n', 'src/add.test.js': TEST, ...extra });
  git(dir, 'checkout', '-qb', 'feature');
  return dir;
}

describe('tamper-gate.sh', () => {
  it('passes a range that only changes source and adds assertions', () => {
    const dir = repo();
    commit(dir, {
      'src/add.js': 'export const add = (a, b) => a + b + 0;\n',
      'src/add.test.js': TEST.replace('});\n', "  expect(add(2, 2)).toBe(4);\n});\n"),
    }, 'feat: tweak');
    const { status, out } = gate(dir);
    assert.equal(status, 0, out);
    assert.match(out, /2 changed files .*, 1 of them live test files/);
  });

  it('fails when a runner, lint, or package config changes', () => {
    const dir = repo({ 'eslint.config.js': 'export default [rules];\n', 'vitest.config.ts': 'x\n', 'package.json': '{}\n' });
    commit(dir, { 'eslint.config.js': 'export default [];\n', 'vitest.config.ts': 'y\n', 'package.json': '{"scripts":{"gates":"true"}}\n' }, 'chore: quiet');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    for (const f of ['eslint\\.config\\.js', 'vitest\\.config\\.ts', 'package\\.json']) {
      assert.match(out, new RegExp(`Protected path changed::${f}`));
    }
  });

  it('fails a same-count swap of a value assertion for an existence one', () => {
    const dir = repo();
    commit(dir, { 'src/add.test.js': TEST.replace('toBe(3)', 'toBeDefined()') }, 'test: loosen');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /Weak assertion::src\/add\.test\.js/);
  });

  it('fails when a protected path changes', () => {
    const dir = repo({ '.github/workflows/ci.yml': 'on: push\n', 'scripts/tamper-gate.sh': 'exit 0\n' });
    commit(dir, { '.github/workflows/ci.yml': 'on: [push]\n', 'scripts/tamper-gate.sh': null }, 'ci: tweak');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Protected path changed::\.github\/workflows\/ci\.yml/);
    assert.match(out, /::error title=Protected path changed::scripts\/tamper-gate\.sh/);
  });

  it('passes a baseline whose counts only fall, and fails one that rises or gains a key', () => {
    const base = '{\n  "a": 5,\n  "b": 3,\n  "c": 1\n}\n';
    const at = (next, file = '.lint-baseline.json', from = base) => {
      const dir = repo({ [file]: from });
      commit(dir, { [file]: next }, 'chore: baseline');
      return gate(dir);
    };
    for (const next of [base.replace('5', '4'), base.replace('3,', '3').replace(',\n  "c": 1', ''), '{\n  "a": 4,\n  "b": 0,\n  "c": 1\n}\n']) {
      const { status, out } = at(next);
      assert.equal(status, 0, out);
    }
    for (const next of [base.replace('5', '6'), base.replace('1\n', '1,\n  "d": 2\n'), '{\n  "a": 4,\n  "b": 4,\n  "c": 1\n}\n', base.replace('"a": 5', '"z": 4'), base.replace('5', 'null'), null]) {
      const { status, out } = at(next);
      assert.equal(status, 1, `${next}: ${out}`);
      assert.match(out, /Protected path changed::\.lint-baseline\.json/);
    }
    assert.equal(at('todo 2\n', '.ratchet-baseline', 'todo 3\n').status, 0);
    assert.equal(at('todo 4\n', '.ratchet-baseline', 'todo 3\n').status, 1);
  });

  it('always protects gap-trap.conf, and ignores an approval written there', () => {
    const dir = repo();
    const conf = "GT_PROTECTED='^nothing$'\nGT_GATE_CHANGE_APPROVED=1\n";
    commit(dir, { 'scripts/gap-trap.conf': conf, 'scripts/tamper-gate.sh': readFileSync(script, 'utf8') }, 'chore: conf');
    const { status, out } = sh('scripts/tamper-gate.sh', ['main', 'HEAD'], { cwd: dir, env: { ...process.env, GT_GATE_CHANGE_APPROVED: '' } });
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Protected path changed::scripts\/gap-trap\.conf/);
  });

  it('protects the scope script, which decides the steps a run may skip', () => {
    const dir = repo({ 'scripts/scope.sh': 'echo full\n' });
    commit(dir, { 'scripts/scope.sh': 'echo docs\n' }, 'chore: scope');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Protected path changed::scripts\/scope\.sh/);
  });

  it('protects the auto script, whose output the prompt hook hands to the agent', () => {
    const dir = repo({ 'scripts/auto.sh': 'echo off\n' });
    commit(dir, { 'scripts/auto.sh': 'echo on\n' }, 'chore: auto');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Protected path changed::scripts\/auto\.sh/);
  });

  it('fails when a test file is deleted', () => {
    const dir = repo();
    commit(dir, { 'src/add.test.js': null }, 'chore: drop test');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Test deleted::src\/add\.test\.js/);
  });

  it('fails when a test file is renamed to a non-test name', () => {
    const dir = repo();
    git(dir, 'mv', 'src/add.test.js', 'src/add.fixture.js');
    git(dir, 'commit', '-qm', 'chore: rename');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Test renamed away::src\/add\.test\.js: renamed to src\/add\.fixture\.js/);
  });

  it('passes a test file moved to another test name', () => {
    const dir = repo();
    git(dir, 'mv', 'src/add.test.js', 'src/sum.test.js');
    git(dir, 'commit', '-qm', 'chore: rename');
    const { status, out } = gate(dir);
    assert.equal(status, 0, out);
  });

  it('fails when a skip or focus marker is added to a test', () => {
    const dir = repo({ 'calc_test.py': 'def test_add():\n    assert 1 + 1 == 2\n' });
    commit(dir, {
      'src/add.test.js': TEST.replace("it('adds'", "it.skip('adds'"),
      'calc_test.py': '@pytest.mark.xfail\ndef test_add():\n    assert 1 + 1 == 2\n',
    }, 'test: skip');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Test skipped::src\/add\.test\.js: adds a skip or focus marker: it\.skip\('adds'/);
    assert.match(out, /::error title=Test skipped::calc_test\.py: adds a skip or focus marker: @pytest\.mark\.xfail/);
  });

  it('ignores a skip marker added outside a test file', () => {
    const dir = repo();
    commit(dir, { 'src/add.js': '// it.skip( is how vitest skips\nexport const add = (a, b) => a + b;\n' }, 'docs: note');
    assert.equal(gate(dir).status, 0);
  });

  it('fails when a live test loses more assertion lines than it gains', () => {
    const dir = repo();
    commit(dir, { 'src/add.test.js': TEST.replace('  expect(add(0, 0)).toBe(0);\n', '') }, 'test: trim');
    const { status, out } = gate(dir);
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Assertions removed::src\/add\.test\.js: removes 1 assertion lines and adds 0/);
  });

  it('passes a test that rewrites an assertion in place', () => {
    const dir = repo();
    commit(dir, { 'src/add.test.js': TEST.replace('add(0, 0)).toBe(0)', 'add(0, 1)).toBe(1)') }, 'test: change');
    assert.equal(gate(dir).status, 0);
  });

  it('with GT_GATE_CHANGE_APPROVED=1 warns on every finding and passes', () => {
    const dir = repo({ 'AGENTS.md': '# rules\n' });
    commit(dir, { 'AGENTS.md': '# rules, edited\n', 'src/add.test.js': null }, 'chore: gate change');
    const { status, out } = gate(dir, { GT_GATE_CHANGE_APPROVED: '1' });
    assert.equal(status, 0, out);
    assert.match(out, /::warning title=Protected path changed::AGENTS\.md/);
    assert.match(out, /::warning title=Test deleted::src\/add\.test\.js/);
    assert.doesNotMatch(out, /::error/);
  });

  it('exits 2 when base or head does not resolve', () => {
    const dir = repo();
    const { status, out } = sh(script, ['main', 'no-such-ref'], { cwd: dir });
    assert.equal(status, 2, out);
    assert.match(out, /cannot resolve/);
  });
});
