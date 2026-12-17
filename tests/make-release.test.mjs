// make_release.sh against a local bare remote and a stub gh.
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, run, tempDir, writeFiles } from './helpers.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/make_release.sh');
const GH = `#!/bin/sh
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  "run list") echo 7 ;;
  "run view") echo "\${GH_CI:-success}" ;;
  "release view") [ -f "$GH_LOG.$3" ] ;;
  "release create") [ -z "\${GH_FAILS:-}" ] || exit 1; touch "$GH_LOG.$3" ;;
esac
`;

/** A pushed main with v0.1.0 tagged and one commit after it. */
function rig(subject = 'feat(gates): a new gate') {
  const dir = makeRepo({ 'a.txt': '1\n' }, 'feat: first');
  mkdirSync(path.join(dir, 'scripts'));
  cpSync(source, path.join(dir, 'scripts/make_release.sh'));
  commit(dir, {}, 'chore: release script');
  git(dir, 'tag', '-a', 'v0.1.0', '-m', 'v0.1.0');
  commit(dir, { 'a.txt': '2\n' }, subject);
  const remote = tempDir();
  git(remote, 'init', '-q', '--bare', '-b', 'main');
  git(dir, 'remote', 'add', 'origin', remote);
  git(dir, 'push', '-q', '--tags', '-u', 'origin', 'main');
  const bin = tempDir();
  writeFiles(bin, { gh: GH });
  chmodSync(path.join(bin, 'gh'), 0o755);
  const log = path.join(bin, 'log');
  const release = (args = [], { input = '', ...env } = {}) =>
    run('bash', [path.join(dir, 'scripts/make_release.sh'), ...args], { input, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GH_LOG: log, ...env } });
  return { dir, remote, log, release };
}
const at = (remote, ref) => git(remote, 'rev-parse', `${ref}^{commit}`);
const exists = (remote, ref) => run('git', ['rev-parse', '-q', '--verify', ref], { cwd: remote }).status === 0;

describe('make_release.sh', () => {
  it('the menu suggests minor for a feat; it writes the changelog, tags, releases, and moves stable', () => {
    const { dir, remote, log, release } = rig();
    const { status, out } = release([], { input: '1\ny\n' });
    assert.equal(status, 0, out);
    assert.match(out, /suggested: minor -> v0\.2\.0/);
    assert.equal(at(remote, 'stable'), at(remote, 'v0.2.0'));
    assert.equal(at(remote, 'main'), at(remote, 'v0.2.0'));
    const changelog = readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
    assert.match(changelog, /## \[v0\.2\.0\][\s\S]*### Added\n\n- a new gate\n[\s\S]*## \[v0\.1\.0\][\s\S]*- first\n/);
    assert.match(readFileSync(log, 'utf8'), /release create v0\.2\.0/);
  });

  it('suggests patch for fixes and major for a breaking change', () => {
    assert.match(rig('fix: x').release(['--dry-run']).out, /^v0\.1\.1 /m);
    assert.match(rig('feat(update)!: x').release(['--dry-run']).out, /^v1\.0\.0 /m);
  });

  it('--dry-run and a refused prompt change nothing', () => {
    const { dir, remote, release } = rig();
    assert.equal(release(['--dry-run']).status, 0);
    assert.match(release(['minor'], { input: 'n\n' }).out, /Aborted/);
    assert.ok(!exists(remote, 'v0.2.0') && !exists(remote, 'refs/heads/stable'));
    assert.ok(!existsSync(path.join(dir, 'CHANGELOG.md')));
  });

  it('refuses red CI, unpushed commits, and a version older than the last', () => {
    const { dir, remote, release } = rig();
    const red = release(['--yes'], { GH_CI: 'failure' });
    assert.equal(red.status, 1);
    assert.match(red.out, /CI on \w+ is 'failure'/);
    assert.match(release(['v0.0.9', '--yes']).out, /older than v0\.1\.0/);
    commit(dir, { 'a.txt': '3\n' }, 'fix: local only');
    assert.match(release(['--yes']).out, /main and origin\/main differ/);
    assert.ok(!exists(remote, 'refs/heads/stable'));
  });

  it('a second run finishes a release that stopped after the tag', () => {
    const { remote, release } = rig();
    assert.notEqual(release(['--yes'], { GH_FAILS: '1' }).status, 0);
    assert.ok(exists(remote, 'v0.2.0') && !exists(remote, 'refs/heads/stable'));
    const { status, out } = release(['--yes']);
    assert.equal(status, 0, out);
    assert.match(out, /already tagged v0\.2\.0/);
    assert.equal(at(remote, 'stable'), at(remote, 'v0.2.0'));
  });
});
