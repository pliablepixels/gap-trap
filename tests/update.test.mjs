// update.sh replaces an installed copy of the skill with the one on GitHub.
// Here "GitHub" is a local repo reached through GT_UPDATE_REPO.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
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
const update = (installed, remote, args = []) =>
  sh(path.join(installed, 'update.sh'), args, { env: { ...process.env, GT_UPDATE_REPO: `file://${remote}`, GT_UPDATE_REF: 'main' } });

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
});
