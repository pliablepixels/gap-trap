// Auto mode. A flag in the git directory makes a prompt hook tell the agent
// to run code changes as `build` and PR reviews as `review`, so the user does
// not name the mode on each prompt.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, git, makeRepo, sh, tempDir } from './helpers.mjs';

const script = path.join(GATES, 'auto.sh');
const auto = (dir, ...args) => sh(script, args, { cwd: dir });
const repo = () => makeRepo({ 'README.md': 'x\n' });

describe('auto.sh', () => {
  it('is off in a fresh clone, and the hook prints nothing', () => {
    const dir = repo();
    assert.deepEqual(auto(dir, 'status'), { status: 0, out: 'off\n' });
    assert.deepEqual(auto(dir, 'hook'), { status: 0, out: '' });
  });

  it('on writes a flag under the git directory, outside the tree, and the hook names both modes', () => {
    const dir = repo();
    assert.equal(auto(dir, 'on').status, 0);
    assert.ok(existsSync(path.join(dir, '.git', 'gap-trap-auto')));
    assert.equal(git(dir, 'status', '--porcelain'), '');
    assert.equal(auto(dir, 'status').out, 'on\n');
    const { status, out } = auto(dir, 'hook');
    assert.equal(status, 0);
    assert.match(out, /gap-trap build/);
    assert.match(out, /gap-trap review/);
    assert.match(out, /question/);
  });

  it('a worktree of the clone shares the flag', () => {
    const dir = repo();
    const tree = path.join(tempDir(), 'wt');
    git(dir, 'worktree', 'add', '-q', tree, '-b', 'side');
    auto(dir, 'on');
    assert.equal(auto(tree, 'status').out, 'on\n');
  });

  it('off removes the flag and silences the hook', () => {
    const dir = repo();
    auto(dir, 'on');
    assert.equal(auto(dir, 'off').status, 0);
    assert.equal(auto(dir, 'status').out, 'off\n');
    assert.equal(auto(dir, 'hook').out, '');
  });

  it('the hook stays silent outside a git repository; the other commands refuse', () => {
    const dir = tempDir();
    assert.deepEqual(auto(dir, 'hook'), { status: 0, out: '' });
    assert.equal(auto(dir, 'on').status, 2);
  });

  it('refuses an unknown command', () => {
    assert.equal(auto(repo(), 'maybe').status, 2);
  });

  it('the settings template runs the hook on each user prompt', () => {
    const settings = JSON.parse(readFileSync(path.join(GATES, '..', 'claude-settings.json'), 'utf8'));
    assert.match(settings.hooks.UserPromptSubmit[0].hooks[0].command, /scripts\/auto\.sh hook$/);
  });
});
