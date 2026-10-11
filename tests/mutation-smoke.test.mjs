// Mutation smoke. The "code" is a text file and the "tests" are grep
// commands, which is all the gate needs to see: a literal edit, a command,
// its exit status, and the file put back afterwards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GATES, run, sh, tempDir, writeFiles } from './helpers.mjs';

const script = path.join(GATES, 'mutation-smoke.sh');
const ORIGINAL = 'answer=42\n';

function setup(targets, files = { 'lib.txt': ORIGINAL }) {
  const dir = tempDir();
  writeFiles(dir, { ...files, '.mutation-targets': targets });
  const smoke = (args = []) => sh(script, args, { cwd: dir });
  const lib = () => readFileSync(path.join(dir, 'lib.txt'), 'utf8');
  return { dir, smoke, lib };
}

describe('mutation-smoke.sh', () => {
  it('passes when the test command kills the mutant, and puts the file back', () => {
    const { smoke, lib } = setup('# comment\n\nlib.txt|42|41|cat lib.txt | grep -q answer=42\n');
    const { status, out } = smoke();
    assert.equal(status, 0, out);
    assert.match(out, /killed  lib\.txt: "42" -> "41"/);
    assert.match(out, /1 target\(s\), 1 killed, 0 survived/);
    assert.equal(lib(), ORIGINAL);
  });

  it('fails when a mutant survives, and still puts the file back', () => {
    const { smoke, lib } = setup('lib.txt|42|41|true\nlib.txt|answer|question|grep -q answer lib.txt\n');
    const { status, out } = smoke();
    assert.equal(status, 1, out);
    assert.match(out, /::error title=Mutant survived::lib\.txt: "42" -> "41"/);
    assert.match(out, /2 target\(s\), 1 killed, 1 survived/);
    assert.equal(lib(), ORIGINAL);
  });

  it('replaces only the first occurrence, as literal text', () => {
    const from = 'a.*[b]\\n&/';
    const body = `k=${from}\nk=${from}\n`;
    // Killed only if the file holds the literal `to` once and `from` once.
    const cmd = `[ "$(grep -cF 'a.*[b]\\n&/' lib.txt)" = 1 ] && grep -qF 'x\\1&$' lib.txt && exit 1; exit 0`;
    const { smoke, lib } = setup(`lib.txt|${from}|x\\1&$|${cmd}\n`, { 'lib.txt': body });
    const { status, out } = smoke();
    assert.equal(status, 0, out);
    assert.equal(lib(), body);
  });

  it('reads the targets file named on the command line', () => {
    const { dir, smoke } = setup('lib.txt|42|41|true\n');
    writeFiles(dir, { 'other.targets': 'lib.txt|42|41|! grep -q 41 lib.txt\n' });
    assert.equal(smoke(['other.targets']).status, 0);
  });

  it('says it cannot run on a stale target whose text left the file', () => {
    const { smoke, lib } = setup('lib.txt|43|41|false\n');
    const { status, out } = smoke();
    assert.equal(status, 2, out);
    assert.match(out, /Stale mutation target.*"43" is not in lib\.txt/);
    assert.equal(lib(), ORIGINAL);
  });

  it('says it cannot run on a target naming a missing file', () => {
    const { status, out } = setup('gone.txt|42|41|false\n').smoke();
    assert.equal(status, 2, out);
    assert.match(out, /Stale mutation target.*gone\.txt, which does not exist/);
  });

  it('says it cannot run on a malformed target line', () => {
    const { status, out } = setup('lib.txt|42|false\n').smoke();
    assert.equal(status, 2, out);
    assert.match(out, /Malformed mutation target/);
  });

  it('says it cannot run without a targets file', () => {
    const dir = tempDir();
    const { status, out } = sh(script, [], { cwd: dir });
    assert.equal(status, 2, out);
    assert.match(out, /no targets file/);
  });

  it('says it cannot run when the targets file holds no targets', () => {
    const { status, out } = setup('# nothing yet\n\n').smoke();
    assert.equal(status, 2, out);
    assert.match(out, /holds no targets/);
  });

  it('says it cannot run when the test command is missing (exit 127), and puts the file back', () => {
    const { smoke, lib } = setup('lib.txt|42|41|grep -q 41 lib.txt || exit 0; no-such-runner-xyz\n');
    const { status, out } = smoke();
    assert.equal(status, 2, out);
    assert.match(out, /could not be run \(exit 127\)/);
    assert.equal(lib(), ORIGINAL);
  });

  it('says it cannot run when the test command fails on the unmutated code, and never mutates', () => {
    const { smoke, lib } = setup('lib.txt|42|41|false\n');
    const { status, out } = smoke();
    assert.equal(status, 2, out);
    assert.match(out, /baseline red: lib\.txt/);
    assert.doesNotMatch(out, /killed  lib\.txt/);
    assert.equal(lib(), ORIGINAL);
  });

  it('says it cannot run when the test command is killed by a signal', () => {
    const { smoke, lib } = setup('lib.txt|42|41|grep -q 41 lib.txt || exit 0; kill -TERM $$\n');
    const { status, out } = smoke();
    assert.equal(status, 2, out);
    assert.match(out, /was killed \(exit 143\)/);
    assert.equal(lib(), ORIGINAL);
  });

  it('puts the file back when the gate itself is interrupted mid-run', () => {
    const { dir, lib } = setup('lib.txt|42|41|grep -q 41 lib.txt || exit 0; kill -TERM "$(cat gate.pid)"; sleep 1; exit 1\n');
    const { status, out } = run('sh', ['-c', `sh '${script}' & echo $! > gate.pid; wait $!`], { cwd: dir });
    assert.equal(status, 143, out);
    assert.equal(lib(), ORIGINAL);
  });
});
