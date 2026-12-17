// sync-gates.sh brings a repo's scripts/ up to the skill's gate templates:
// copies what is missing, three-way merges what changed, wires the hooks.
// Here "GitHub" is a local repo reached through GT_UPDATE_REPO.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, sh, tempDir, writeFiles } from './helpers.mjs';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap');
const gate = (config, body) => `#!/bin/sh\n# ---- config\nDIR=${config}\n# ---- end config\n\necho one\necho two\necho ${body}\n`;
const T = 'gap-trap/templates/gates';
const SETTINGS = readFileSync(path.join(skill, 'templates/claude-settings.json'), 'utf8');

const real = (f) => readFileSync(path.join(skill, 'templates/gates', f), 'utf8');

/** A remote with an old and a new scope.sh, the skill installed from it, and a repo. */
function rig(files = {}, templates = {}) {
  const remote = makeRepo({ [`${T}/scope.sh`]: gate('src', 'old'), 'gap-trap/templates/claude-settings.json': SETTINGS });
  commit(remote, { [`${T}/scope.sh`]: gate('src', 'new'), [`${T}/docs-gate.sh`]: 'echo docs\n', [`${T}/instruction-gate.sh`]: 'echo x\n' }, 'feat: new');
  if (Object.keys(templates).length) commit(remote, Object.fromEntries(Object.entries(templates).map(([f, c]) => [`${T}/${f}`, c])), 'feat: templates');
  const installed = path.join(tempDir(), 'gap-trap');
  mkdirSync(installed);
  cpSync(path.join(remote, 'gap-trap'), installed, { recursive: true });
  cpSync(path.join(skill, 'sync-gates.sh'), path.join(installed, 'sync-gates.sh'));
  const repo = makeRepo({ 'AGENTS.project.md': 'x\n', ...files });
  const env = { ...process.env, GT_UPDATE_REPO: `file://${remote}`, GT_UPDATE_REF: 'main' };
  return { remote, repo, sync: (...args) => sh(path.join(installed, 'sync-gates.sh'), args, { cwd: repo, env }),
    read: (f) => readFileSync(path.join(repo, f), 'utf8') };
}

describe('sync-gates.sh', () => {
  it('copies missing gates, skips the ones setup renames, and is then up to date', () => {
    const { repo, sync, read } = rig();
    assert.match(sync('--check').out, /^2 missing: docs-gate\.sh scope\.sh$/m);
    const { status, out } = sync();
    assert.equal(status, 0, out);
    assert.equal(read('scripts/docs-gate.sh'), 'echo docs\n');
    assert.ok(!existsSync(path.join(repo, 'scripts/instruction-gate.sh')));
    assert.equal(sync('--check').out, '');
    const before = git(repo, 'status', '--porcelain', '-uall');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'sync');
    assert.equal(sync().status, 0);
    assert.notEqual(before, '');
    assert.equal(git(repo, 'status', '--porcelain'), '');
  });

  it('merges a template change into an adapted copy and keeps the repo\'s config', () => {
    const { sync, read } = rig({ 'scripts/scope.sh': gate('app', 'old') });
    assert.match(sync('--check').out, /^1 not up to date: scope\.sh$/m);
    const { status, out } = sync();
    assert.equal(status, 0, out);
    assert.match(out, /merged scripts\/scope\.sh/);
    assert.equal(read('scripts/scope.sh'), gate('app', 'new'));
  });

  // The gates as published before they read gap-trap.conf.
  const before = (f) => real(f).replace(/# This repo's settings[^]*?\. "\$conf"\n/, '').replace(/^command -v .*\n/m, '');
  const adopt = (files) => {
    const names = ['scope.sh', 'flake-check.sh', 'acceptance-trace.sh'];
    const { remote, repo, sync, read } = rig(files, Object.fromEntries(names.map((f) => [f, before(f)])));
    commit(remote, { ...Object.fromEntries(names.map((f) => [`${T}/${f}`, real(f)])), [`${T}/gap-trap.conf`]: real('gap-trap.conf') }, 'feat: conf');
    return { repo, sync, read };
  };

  it('moves settings to gap-trap.conf, replaces the copies, and keeps every value', () => {
    const { repo, sync, read } = adopt({
      'scripts/scope.sh': before('scope.sh').replace(':-5}', ':-15}').replace(/^SMALL_FILES/m, '# 8 locale files per string\nSMALL_FILES'),
      'scripts/flake-check.sh': before('flake-check.sh').replace(/GT_UNIT_TEST_RE:-'[^']*'/, () => "GT_UNIT_TEST_RE:-'^app/.*[.]test[.]ts$'").replace(/^ {2}npx vitest run --sequence.shuffle "\$1"/m, () => '  cd app || return\n  npx jest "$1"'),
      'scripts/acceptance-trace.sh': before('acceptance-trace.sh').replace(/GT_UNIT_TEST_RE:-'[^']*'/, () => "GT_UNIT_TEST_RE:-'^all/.*$'"),
    });
    const { status, out } = sync();
    assert.equal(status, 0, out);
    for (const f of ['scope.sh', 'flake-check.sh', 'acceptance-trace.sh']) assert.equal(read(`scripts/${f}`), real(f), f);
    const conf = read('scripts/gap-trap.conf');
    assert.match(conf, /^# 8 locale files per string\nGT_SMALL_FILES=15$/m);
    assert.match(conf, /^flake_check_run_tests\(\) \{.*\n {2}cd app \|\| return\n {2}npx jest "\$1"\n[^]*?^\}$/m);
    // Two gates with different values for one setting keep their own.
    const asGate = (f) => { writeFiles(repo, { [`x/${f}`]: '. ./scripts/gap-trap.conf; echo "${GT_UNIT_TEST_RE:-default}"\n' }); return sh(`x/${f}`, [], { cwd: repo }).out.trim(); };
    assert.equal(asGate('flake-check.sh'), '^app/.*[.]test[.]ts$');
    assert.equal(asGate('acceptance-trace.sh'), '^all/.*$');
    assert.equal(asGate('scope.sh'), 'default');
  });

  it('merges a copy with an edit outside its settings, and moves nothing from it', () => {
    const { sync, read } = adopt({ 'scripts/scope.sh': `${before('scope.sh').replace(':-5}', ':-15}').replace(/\nexit 0\n$/, '\necho mine\nexit 0\n')}` });
    const { status, out } = sync();
    assert.equal(status, 0, out);
    assert.match(out, /merged scripts\/scope\.sh/);
    assert.match(read('scripts/scope.sh'), /GT_SMALL_FILES:-15\}[^]*echo mine/);
    assert.equal(read('scripts/gap-trap.conf'), real('gap-trap.conf'));
  });

  it('leaves conflict markers and exits 1 when both sides changed a line', () => {
    const { sync, read } = rig({ 'scripts/scope.sh': gate('app', 'mine') });
    const { status, out } = sync();
    assert.equal(status, 1, out);
    assert.match(out, /CONFLICT scripts\/scope\.sh/);
    assert.match(read('scripts/scope.sh'), /<<<<<<<[^]*echo mine[^]*echo new[^]*>>>>>>>/);
  });

  it('--record marks adapted copies as current without touching them', () => {
    const { sync, read } = rig({ 'scripts/scope.sh': gate('app', 'new'), 'scripts/docs-gate.sh': 'echo docs\n' });
    assert.equal(sync('--record').status, 0);
    assert.equal(sync('--check').out, '');
    assert.equal(read('scripts/scope.sh'), gate('app', 'new'));
  });

  it('adds the hooks to an existing settings file once and keeps what is there', () => {
    const { repo, sync, read } = rig({ '.claude/settings.json': '{"model":"sonnet","hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine"}]}]}}\n' });
    assert.equal(sync().status, 0);
    const first = read('.claude/settings.json');
    const s = JSON.parse(first);
    assert.equal(s.model, 'sonnet');
    assert.equal(s.hooks.Stop.length, 2);
    assert.equal(s.hooks.Stop[0].hooks[0].command, 'mine');
    assert.equal(s.hooks.UserPromptSubmit.length, 1);
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'sync');
    sync();
    assert.equal(read('.claude/settings.json'), first);
  });

  it('refuses uncommitted gate edits, and does nothing without the framework', () => {
    const { repo, sync } = rig({ 'scripts/scope.sh': gate('app', 'old') });
    writeFiles(repo, { 'scripts/scope.sh': gate('app', 'unsaved') });
    const dirty = sync();
    assert.equal(dirty.status, 2);
    assert.match(dirty.out, /uncommitted/);
    const bare = rig();
    commit(bare.repo, { 'AGENTS.project.md': null, 'README.md': 'x\n' }, 'no framework');
    assert.equal(bare.sync().status, 0);
    assert.ok(!existsSync(path.join(bare.repo, 'scripts')));
  });
});
