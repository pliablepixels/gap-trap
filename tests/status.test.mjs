// status.sh prints, in one read-only pass: whether auto mode is on in this
// clone, and whether the installed gap-trap and slop-mop differ from GitHub.
// Here "GitHub" is a local repo and a local folder.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GATES, makeRepo, sh, tempDir, writeFiles } from './helpers.mjs';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap');
const SKILL = '---\nname: gap-trap\n---\n';
const SLOP = { 'SKILL.md': 'slop\n', 'install-style.sh': 'echo style\n', 'update.sh': 'echo update\n' };

/** An installed gap-trap and slop-mop, their upstreams, and a repo to run in. */
function rig({ gapTrap = 'same', slop = SLOP, autoScript = true } = {}) {
  const remote = makeRepo({ 'gap-trap/SKILL.md': `${SKILL}new\n` });
  const home = tempDir();
  const installed = path.join(home, 'skills', 'gap-trap');
  mkdirSync(installed, { recursive: true });
  writeFiles(installed, { 'SKILL.md': gapTrap === 'same' ? `${SKILL}new\n` : `${SKILL}old\n` });
  for (const f of ['status.sh', 'update.sh']) cpSync(path.join(skill, f), path.join(installed, f));
  writeFiles(remote, {
    'gap-trap/status.sh': readFileSync(path.join(skill, 'status.sh'), 'utf8'),
    'gap-trap/update.sh': readFileSync(path.join(skill, 'update.sh'), 'utf8'),
  });
  sh('-c', ['git add -A && git commit -qm "chore: scripts"'], { cwd: remote });
  const upstream = path.join(home, 'slop-upstream');
  writeFiles(upstream, SLOP);
  const slopDir = path.join(home, 'skills', 'slop-mop');
  if (slop) writeFiles(slopDir, { ...slop, 'personal.md': 'mine\n' });
  const repo = makeRepo({ 'README.md': 'x\n', ...(autoScript ? { 'AGENTS.project.md': 'x\n', 'scripts/auto.sh': readFileSync(path.join(GATES, 'auto.sh'), 'utf8') } : {}) });
  const env = { ...process.env, GT_UPDATE_REPO: `file://${remote}`, GT_UPDATE_REF: 'main', SLOP_MOP_URL: `file://${upstream}`, GT_SLOP_DIRS: slopDir };
  return { repo, run: () => sh(path.join(installed, 'status.sh'), [], { cwd: repo, env }) };
}

describe('status.sh', () => {
  it('reports auto off and both skills current, and changes nothing', () => {
    const { repo, run } = rig();
    const { status, out } = run();
    assert.equal(status, 0, out);
    assert.match(out, /^auto: off$/m);
    assert.match(out, /^gap-trap: already at .*, nothing to do\.$/m);
    assert.match(out, /^slop-mop: current \(.*slop-mop\)$/m);
    assert.equal(sh('-c', ['git status --porcelain'], { cwd: repo }).out, '');
  });

  it('reports auto on after auto.sh on', () => {
    const { repo, run } = rig();
    sh('scripts/auto.sh', ['on'], { cwd: repo });
    assert.match(run().out, /^auto: on$/m);
  });

  it('says so when the repo has no framework or no auto script', () => {
    const { run } = rig({ autoScript: false });
    assert.match(run().out, /^auto: off \(no AGENTS\.project\.md here: run gap-trap setup\)$/m);
  });

  it('names an update for gap-trap and the files of slop-mop that differ', () => {
    const { run } = rig({ gapTrap: 'old', slop: { ...SLOP, 'SKILL.md': 'older\n' } });
    const { status, out } = run();
    assert.equal(status, 0, out);
    assert.match(out, /^gap-trap: 1 path\(s\) differ .* run \/gap-trap update$/m);
    assert.match(out, /^slop-mop: 1 file\(s\) differ from GitHub: SKILL\.md \(/m);
  });

  it('says slop-mop is not installed, and does not fail', () => {
    const { run } = rig({ slop: null });
    const { status, out } = run();
    assert.equal(status, 0, out);
    assert.match(out, /^slop-mop: not installed$/m);
  });
});

describe('status.sh, one copy', () => {
  it('prints one slop-mop line when a second path is a symlink to the same copy', () => {
    const home = tempDir();
    const real = path.join(home, 'agents', 'slop-mop');
    writeFiles(real, SLOP);
    mkdirSync(path.join(home, 'claude'));
    symlinkSync(real, path.join(home, 'claude', 'slop-mop'));
    const installed = path.join(home, 'gap-trap');
    mkdirSync(installed);
    cpSync(path.join(skill, 'status.sh'), path.join(installed, 'status.sh'));
    const { out } = sh(path.join(installed, 'status.sh'), [], { cwd: home,
      env: { ...process.env, SLOP_MOP_URL: `file://${real}`, GT_SLOP_DIRS: `${real} ${path.join(home, 'claude', 'slop-mop')}` } });
    assert.equal(out.match(/^slop-mop: current/gm)?.length, 1, out);
  });
});
