// status.sh prints, in one read-only pass: whether auto mode is on in this
// clone, and whether the installed gap-trap and slop-mop differ from GitHub.
// Here "GitHub" is a local repo and a local folder.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commit, GATES, makeRepo, sh, tempDir, writeFiles } from './helpers.mjs';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap');
const SKILL = '---\nname: gap-trap\n---\n';
const SLOP = { 'SKILL.md': 'slop\n', 'install-style.sh': 'echo style\n', 'update.sh': 'echo update\n' };

/** An installed gap-trap and slop-mop, their upstreams, and a repo to run in. */
function rig({ gapTrap = 'same', slop = SLOP, slopUpstream = SLOP, autoScript = true, templates = [] } = {}) {
  const scripts = {
    'gap-trap/status.sh': readFileSync(path.join(skill, 'status.sh'), 'utf8'),
    'gap-trap/update.sh': readFileSync(path.join(skill, 'update.sh'), 'utf8'),
    'gap-trap/sync-gates.sh': readFileSync(path.join(skill, 'sync-gates.sh'), 'utf8'),
  };
  for (const t of templates) scripts[`gap-trap/templates/gates/${t}`] = 'gate\n';
  const remote = makeRepo({ 'gap-trap/SKILL.md': `${SKILL}old\n`, ...scripts });
  commit(remote, { 'gap-trap/SKILL.md': `${SKILL}new\n` }, 'feat: new');
  const home = tempDir();
  const installed = path.join(home, 'skills', 'gap-trap');
  mkdirSync(installed, { recursive: true });
  writeFiles(installed, { 'SKILL.md': `${SKILL}${gapTrap === 'same' ? 'new' : gapTrap}\n` });
  for (const f of ['status.sh', 'update.sh', 'sync-gates.sh']) cpSync(path.join(skill, f), path.join(installed, f));
  for (const t of templates) writeFiles(installed, { [`templates/gates/${t}`]: 'gate\n' });
  const upstream = path.join(home, 'slop-upstream');
  writeFiles(upstream, slopUpstream);
  const slopRemote = makeRepo({ 'slop-mop/SKILL.md': 'older\n' });
  commit(slopRemote, Object.fromEntries(Object.entries(slopUpstream).map(([f, c]) => [`slop-mop/${f}`, c])), 'feat: slop');
  const slopDir = path.join(home, 'skills', 'slop-mop');
  if (slop) writeFiles(slopDir, { ...slop, 'personal.md': 'mine\n' });
  const repo = makeRepo({ 'README.md': 'x\n', ...(autoScript ? { 'AGENTS.project.md': 'x\n', 'src/settings-scope.ts': 'x\n', 'app/scripts/quality-ratchet.mjs': 'x\n', 'scripts/auto.sh': readFileSync(path.join(GATES, 'auto.sh'), 'utf8') } : {}) });
  const env = { ...process.env, GT_UPDATE_REPO: `file://${remote}`, GT_UPDATE_REF: 'main', SLOP_MOP_URL: `file://${upstream}`, GT_SLOP_REPO: `file://${slopRemote}`, GT_SLOP_DIRS: slopDir };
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
    assert.match(out, /^gap-trap: update available: 1 newer commit\(s\) .* run \/gap-trap update$/m);
    assert.match(out, /^slop-mop: update available: SKILL\.md \(.*run \/gap-trap update$/m);
  });

  it('does not call a local edit an update', () => {
    const { run } = rig({ gapTrap: 'mine', slop: { ...SLOP, 'SKILL.md': 'my edit\n' } });
    const { out } = run();
    assert.match(out, /^gap-trap: no update: .*not on GitHub: SKILL\.md$/m);
    assert.match(out, /^slop-mop: local changes that are not on GitHub: SKILL\.md \(/m);
    assert.doesNotMatch(out, /update available/);
  });

  it('checks every file the slop-mop updater installs', () => {
    const up = { ...SLOP, 'update.sh': 'files="SKILL.md install-style.sh update.sh check.mjs"\n', 'check.mjs': 'new\n' };
    const { 'check.mjs': _, ...without } = up;
    const { run } = rig({ slopUpstream: up, slop: without });
    assert.match(run().out, /^slop-mop: update available: check\.mjs \(/m);
  });

  it('lists the gate scripts this repo lacks, and not the ones it has', () => {
    const { run } = rig({ templates: ['auto.sh', 'scope.sh', 'docs-gate.sh', 'ratchet.sh', 'instruction-gate.sh'] });
    assert.match(run().out, /^this repo: gate scripts 2 missing: docs-gate\.sh scope\.sh; 1 not up to date: auto\.sh; run \/gap-trap update$/m);
    assert.doesNotMatch(rig().run().out, /^this repo:/m);
  });

  it('says refine is due once fixes pile up in one scope, and stops after a refine', () => {
    const { repo, run } = rig();
    const fix = (n, subject) => { for (let i = 0; i < n; i++) commit(repo, { 'a.txt': `${subject}${i}${Math.random()}` }, subject); };
    fix(4, 'fix(montage): x');
    fix(2, 'fix: y');
    assert.doesNotMatch(run().out, /^refine:/m);
    fix(1, 'fix(montage): x');
    assert.match(run().out, /^refine: due: 5 fixes in montage since \d{4}-\d\d-\d\d; run \/gap-trap refine$/m);
    commit(repo, { 'a.txt': 'mined' }, 'docs(agents): lessons, history-mined');
    assert.doesNotMatch(run().out, /^refine:/m);
    const row = (at) => `${at}\tabc\tstop\t-\t-\t-\tred\t-\tstop-gate\t0\t0\tgate: x\n`;
    writeFiles(repo, { '.git/gap-trap-runs.tsv': row('2001-01-01T00:00:00Z').repeat(5) });
    assert.doesNotMatch(run().out, /^refine:/m, 'older than the refine');
    writeFiles(repo, { '.git/gap-trap-runs.tsv': row('2999-01-01T00:00:00Z').repeat(5) });
    assert.match(run().out, /^refine: due: 5 red gate runs in the ledger since/m);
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
