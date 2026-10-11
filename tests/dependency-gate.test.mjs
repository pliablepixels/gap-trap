// Dependency gate (C1). A manifest that grows needs a written reason; a
// lockfile or a shrinking manifest does not.
import assert from 'node:assert/strict';
import { existsSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, commit, git, makeRepo, sh, tempDir } from './helpers.mjs';

const script = path.join(GATES, 'dependency-gate.sh');
const gate = (dir, env = {}) =>
  sh(script, ['main', 'HEAD'], { cwd: dir, env: { ...process.env, PR_BODY: '', ...env } });

const PKG = '{\n  "dependencies": {\n    "a": "1.0.0"\n  }\n}\n';
const PKG_MORE = '{\n  "dependencies": {\n    "a": "1.0.0",\n    "left-pad": "1.3.0"\n  }\n}\n';

/** Main holds a nested manifest and a lockfile; `files` lands on a feature branch. */
function branch(files, message = 'feat: thing') {
  const dir = makeRepo({ 'web/package.json': PKG, 'web/package-lock.json': '{}\n', 'go.mod': 'module x\n' });
  git(dir, 'checkout', '-qb', 'feature');
  commit(dir, files, message);
  return dir;
}

describe('dependency-gate.sh', () => {
  it('fails when a nested manifest gains lines with no reason, naming it', () => {
    const { status, out } = gate(branch({ 'web/package.json': PKG_MORE, 'go.mod': 'module x\n\nrequire y v1\n' }));
    assert.equal(status, 1, out);
    assert.match(out, /2 changed files .*, 2 manifests with added lines/);
    assert.match(out, /::error title=Unexplained dependency change::These manifests gained lines: go\.mod web\/package\.json\./);
  });

  it('passes a lockfile-only change', () => {
    const { status, out } = gate(branch({ 'web/package-lock.json': '{ "lockfileVersion": 3 }\n' }));
    assert.equal(status, 0, out);
    assert.match(out, /0 manifests with added lines/);
  });

  it('passes a manifest that only lost lines', () => {
    const { status, out } = gate(branch({ 'go.mod': '' }));
    assert.equal(status, 0, out);
    assert.match(out, /1 changed files .*, 0 manifests with added lines/);
  });

  it('passes with a ## Dependencies section in the PR body', () => {
    const dir = branch({ 'web/package.json': PKG_MORE });
    const { status, out } = gate(dir, { PR_BODY: '## Summary\nx\n\n## Dependencies\nleft-pad: no stdlib padStart on our target\n' });
    assert.equal(status, 0, out);
  });

  it('fails when the ## Dependencies section holds only an HTML comment', () => {
    const dir = branch({ 'web/package.json': PKG_MORE });
    const { status, out } = gate(dir, { PR_BODY: '## Dependencies\n<!-- why? -->\n## Acceptance\n- works\n' });
    assert.equal(status, 1, out);
  });

  it('passes with a Dependency: trailer in a commit in the range', () => {
    const dir = branch({ 'web/package.json': PKG_MORE }, 'feat: pad\n\nDependency: left-pad, no stdlib padStart on our target');
    commit(dir, { 'README.md': 'x\n' }, 'docs: readme');
    const { status, out } = gate(dir);
    assert.equal(status, 0, out);
    assert.match(out, /Dependency: reason/);
  });

  it('says it cannot run when perl is missing, instead of failing the PR', () => {
    const dir = branch({ 'web/package.json': PKG_MORE });
    const bin = tempDir();
    for (const tool of ['sh', 'git', 'awk', 'grep', 'tr', 'sed']) {
      const found = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
        .map((d) => path.join(d, tool))
        .find((p) => existsSync(p));
      symlinkSync(found, path.join(bin, tool));
    }
    const { status, out } = gate(dir, { PATH: bin, PR_BODY: '## Dependencies\nreason\n' });
    assert.equal(status, 2, out);
    assert.match(out, /perl is not installed/);
  });

  it('exits 2 when base or head does not resolve', () => {
    const dir = branch({ 'README.md': 'x\n' });
    const { status, out } = sh(script, ['no-such-ref', 'HEAD'], { cwd: dir });
    assert.equal(status, 2, out);
    assert.match(out, /cannot resolve/);
  });
});
