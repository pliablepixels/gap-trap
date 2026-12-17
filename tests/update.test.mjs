// update.sh replaces an installed copy of the skill with the one on GitHub.
// Here "GitHub" is a local repo reached through GT_UPDATE_REPO.
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, sh, tempDir, writeFiles } from './helpers.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../gap-trap/update.sh');
const SKILL = '---\nname: gap-trap\n---\n';

/** A remote whose gap-trap/ folder is the new version, and an older installed copy. */
function rig() {
  const remote = makeRepo({
    'gap-trap/SKILL.md': `${SKILL}new\n`,
    'gap-trap/reference/review.md': 'review\n',
    'README.md': 'not part of the skill\n',
  }, 'feat: review mode');
  const installed = path.join(tempDir(), 'skills', 'gap-trap');
  mkdirSync(installed, { recursive: true });
  writeFiles(installed, { 'SKILL.md': `${SKILL}old\n`, 'reference/gone.md': 'removed upstream\n' });
  cpSync(source, path.join(installed, 'update.sh'));
  return { remote, installed };
}
/** An installed copy that is exactly the newest commit of its remote. */
function published() {
  const { remote, installed } = rig();
  commit(remote, { 'gap-trap/update.sh': readFileSync(source, 'utf8') }, 'chore: ship the updater');
  update(installed, remote);
  return { remote, installed };
}
const update = (installed, remote, args = [], extra = {}) =>
  sh(path.join(installed, 'update.sh'), args, { env: { ...process.env, GT_UPDATE_REPO: `file://${remote}`, GT_UPDATE_REF: 'main', GT_BACKUP_DIR: path.join(path.dirname(installed), 'saved'), ...extra } });

describe('update.sh', () => {
  it('replaces the installed copy, drops files removed upstream, and names the commit', () => {
    const { remote, installed } = rig();
    const { status, out } = update(installed, remote);
    assert.equal(status, 0, out);
    assert.equal(readFileSync(path.join(installed, 'SKILL.md'), 'utf8'), `${SKILL}new\n`);
    assert.ok(existsSync(path.join(installed, 'reference/review.md')));
    assert.ok(!existsSync(path.join(installed, 'reference/gone.md')));
    assert.ok(!existsSync(path.join(installed, 'README.md')));
    assert.ok(!existsSync(`${installed}.old`) && !existsSync(`${installed}.new`));
    assert.match(out, /4 path\(s\) differ/);
    assert.match(out, /update: installed .* feat: review mode/);
    assert.match(out, /next session/);
  });

  it('says so and changes nothing when the copy is already current', () => {
    const { remote, installed } = rig();
    commit(remote, { 'gap-trap/update.sh': readFileSync(source, 'utf8') }, 'chore: ship the updater');
    update(installed, remote);
    const { status, out } = update(installed, remote);
    assert.equal(status, 0, out);
    assert.match(out, /update: already at .* chore: ship the updater.*nothing to do/);
  });

  it('--check lists what differs and changes nothing', () => {
    const { remote, installed } = rig();
    const { status, out } = update(installed, remote, ['--check']);
    assert.equal(status, 0, out);
    assert.match(out, /Only in installed\/reference: gone\.md/);
    assert.match(out, /--check: nothing changed/);
    assert.equal(readFileSync(path.join(installed, 'SKILL.md'), 'utf8'), `${SKILL}old\n`);
  });

  it('refuses to overwrite a git checkout of the skill', () => {
    const { remote } = rig();
    const dev = makeRepo({ 'gap-trap/SKILL.md': `${SKILL}my edits\n` });
    cpSync(source, path.join(dev, 'gap-trap/update.sh'));
    const { status, out } = update(path.join(dev, 'gap-trap'), remote);
    assert.equal(status, 2, out);
    assert.match(out, /git checkout.*git pull/);
    assert.equal(readFileSync(path.join(dev, 'gap-trap/SKILL.md'), 'utf8'), `${SKILL}my edits\n`);
  });

  it('refuses a directory that is not the gap-trap skill, and a remote it cannot clone', () => {
    const { remote, installed } = rig();
    const other = path.join(tempDir(), 'other');
    mkdirSync(other);
    writeFiles(other, { 'SKILL.md': '---\nname: something-else\n---\n' });
    cpSync(source, path.join(other, 'update.sh'));
    assert.equal(update(other, remote).status, 2);
    const gone = update(installed, path.join(tempDir(), 'no-such-repo'));
    assert.equal(gone.status, 2, gone.out);
    assert.match(gone.out, /cannot clone/);
    assert.equal(readFileSync(path.join(installed, 'SKILL.md'), 'utf8'), `${SKILL}old\n`);
  });

  it('--check counts and names the newer commits when the copy is an older version', () => {
    const { remote, installed } = published();
    commit(remote, { 'gap-trap/SKILL.md': `${SKILL}newer\n` }, 'fix: second version');
    commit(remote, { 'README.md': 'outside the skill\n' }, 'docs: not part of the skill');
    commit(remote, { 'gap-trap/new.md': 'x\n' }, 'feat: third version');
    const { status, out } = update(installed, remote, ['--check']);
    assert.equal(status, 0, out);
    assert.match(out, /^update: update available: 2 newer commit\(s\) on GitHub \(installed \w+, latest \w+ feat: third version .*\)$/m);
    assert.match(out, /^ {2}\w+ fix: second version$/m);
    assert.doesNotMatch(out, /not part of the skill|not on GitHub/);
  });

  it('--check says there is no update when the copy only has local edits', () => {
    const { remote, installed } = published();
    writeFiles(installed, { 'SKILL.md': `${SKILL}my edit\n` });
    const { out } = update(installed, remote, ['--check']);
    assert.match(out, /^update: no update: .*changes that are not on GitHub: SKILL\.md$/m);
    assert.doesNotMatch(out, /update available/);
  });

  it('--check names both the update and the local edits it would replace', () => {
    const { remote, installed } = published();
    commit(remote, { 'gap-trap/new.md': 'x\n' }, 'feat: next version');
    writeFiles(installed, { 'SKILL.md': `${SKILL}my edit\n` });
    const { out } = update(installed, remote, ['--check']);
    assert.match(out, /^update: update available: 1 newer commit\(s\).*changes that are not on GitHub: SKILL\.md$/m);
  });

  it('saves a copy with local changes before it replaces it, and only then', () => {
    const { remote, installed } = published();
    const saved = path.join(path.dirname(installed), 'saved');
    rmSync(saved, { recursive: true, force: true });
    commit(remote, { 'gap-trap/new.md': 'x\n' }, 'feat: next version');
    update(installed, remote);
    assert.ok(!existsSync(saved));
    writeFiles(installed, { 'SKILL.md': `${SKILL}my edit\n` });
    const { status, out } = update(installed, remote);
    assert.equal(status, 0, out);
    assert.equal(readFileSync(path.join(saved, readdirSync(saved)[0], 'SKILL.md'), 'utf8'), `${SKILL}my edit\n`);
    assert.doesNotMatch(readFileSync(path.join(installed, 'SKILL.md'), 'utf8'), /my edit/);
  });

  it('uses the skills CLI for a copy it installed, and replaces the copy itself when that fails', () => {
    const { remote, installed } = published();
    commit(remote, { 'gap-trap/new.md': 'x\n' }, 'feat: next version');
    const home = tempDir();
    const target = path.join(home, '.agents/skills/gap-trap');
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(installed, target, { recursive: true });
    writeFiles(home, { '.agents/.skill-lock.json': '{"skills":{"gap-trap":{"ref":"main"}}}', 'bin/npx': '#!/bin/sh\necho "$@" > "$HOME/npx-args"\n[ -n "$NPX_FAILS" ] || cp "$REMOTE/gap-trap/new.md" "$HOME/.agents/skills/gap-trap/new.md"\n' });
    chmodSync(path.join(home, 'bin/npx'), 0o755);
    const env = { HOME: home, REMOTE: remote, PATH: `${home}/bin:${process.env.PATH}` };
    const failed = update(target, remote, [], { ...env, NPX_FAILS: '1' });
    assert.match(failed.out, /replacing the copy directly/);
    assert.ok(existsSync(path.join(target, 'new.md')));
    rmSync(path.join(target, 'new.md'));
    const { out } = update(target, remote, [], env);
    assert.match(out, /with the skills CLI/);
    assert.match(readFileSync(path.join(home, 'npx-args'), 'utf8'), /skills update gap-trap -g/);
  });

  // Without GT_UPDATE_REF the updater reads `stable`, which a release moves.
  const released = (installed, remote, args = []) => update(installed, remote, args, { GT_UPDATE_REF: '' });
  const release = (remote, tag) => { git(remote, 'tag', '-a', tag, '-m', tag); git(remote, 'branch', '-f', 'stable', tag); };

  it('installs the latest release, names both versions, and leaves unreleased work on main alone', () => {
    const { remote, installed } = published();
    release(remote, 'v1.0.0');
    commit(remote, { 'gap-trap/new.md': 'released\n' }, 'feat: in the release');
    commit(remote, { 'CHANGELOG.md': 'x\n' }, 'chore: update CHANGELOG.md for v1.1.0');
    release(remote, 'v1.1.0');
    commit(remote, { 'gap-trap/new.md': 'unreleased\n' }, 'feat: not released');
    const { status, out } = released(installed, remote);
    assert.equal(status, 0, out);
    assert.match(out, /update available: 1 newer commit\(s\) on GitHub \(installed v1\.0\.0, latest v1\.1\.0, \w+ feat: in the release/);
    assert.equal(readFileSync(path.join(installed, 'new.md'), 'utf8'), 'released\n');
    assert.match(released(installed, remote).out, /already at v1\.1\.0/);
  });

  it('never goes back from a copy of main to an older release, unless a ref is named', () => {
    const { remote, installed } = published();
    release(remote, 'v1.0.0');
    commit(remote, { 'gap-trap/new.md': 'unreleased\n' }, 'feat: not released');
    update(installed, remote);
    const { status, out } = released(installed, remote);
    assert.equal(status, 0, out);
    assert.match(out, /^update: no update: .*from main\) is newer than the latest release \(v1\.0\.0/);
    assert.ok(existsSync(path.join(installed, 'new.md')));
    assert.equal(update(installed, remote, [], { GT_UPDATE_REF: 'v1.0.0' }).status, 0);
    assert.ok(!existsSync(path.join(installed, 'new.md')));
  });

  it('does not call the skills CLI for a copy it installed from another branch', () => {
    const { remote, installed } = published();
    commit(remote, { 'gap-trap/new.md': 'x\n' }, 'feat: next version');
    release(remote, 'v1.0.0');
    const home = tempDir();
    const target = path.join(home, '.agents/skills/gap-trap');
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(installed, target, { recursive: true });
    writeFiles(home, { '.agents/.skill-lock.json': '{"skills":{"gap-trap":{}}}', 'bin/npx': '#!/bin/sh\necho called > "$HOME/npx-args"\n' });
    chmodSync(path.join(home, 'bin/npx'), 0o755);
    update(target, remote, [], { GT_UPDATE_REF: '', HOME: home, PATH: `${home}/bin:${process.env.PATH}` });
    assert.ok(existsSync(path.join(target, 'new.md')));
    assert.ok(!existsSync(path.join(home, 'npx-args')));
  });
});
