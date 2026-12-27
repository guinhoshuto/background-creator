// scripts/light-queue.ts: which test files are light, the wait for the machine and the copy a light mutation is judged in.
// The CLI around it is in tests/mutate.test.ts.
import assert from 'node:assert/strict';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test, type TestContext} from 'node:test';
import {fileURLToPath} from 'node:url';
import {CopyError, inCopy, isLight, waitOutsideSlot} from '../scripts/light-queue';

const REPO = fileURLToPath(new URL('../', import.meta.url));

test('light queue: the test files measured with a call to the video tools or a render script wait for the render slot', () => {
  const heavy = ['color-space', 'pack-master', 'render-exit', 'signal-line', 'validate-pack', 'validate-wait-disk', 'pack-give-way', 'pack-seed', 'pack-wait-disk', 'stills-inspect', 'qa-kit-wait-disk'];
  for (const name of heavy) assert.equal(isLight([`tests/${name}.test.ts`], REPO), false, name);
  assert.equal(isLight(['tests/block.test.ts'], REPO), true);
  assert.equal(isLight(['tests/block.test.ts', 'tests/kinds.test.ts'], REPO), true);
  assert.equal(isLight(['tests/block.test.ts', 'tests/validate-pack.test.ts'], REPO), false, 'one heavy test takes its plan along');
  assert.equal(isLight([], REPO), false);
});

test('light queue: each word that starts a video tool, Chrome or a render is enough', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'bgc-light-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const says = (text: string) => {
    writeFileSync(path.join(root, 'x.test.ts'), text);
    return isLight(['x.test.ts'], root);
  };
  // In halves, so that this file is a light one itself.
  const words = [['ff', 'mpeg'], ['ff', 'probe'], ["'../scripts/", "process'"], ['open', 'Browser('], ['render', 'Media('], ['render', 'Still('], ['select', 'Composition('],
    ['export', 'Asset('], ['create', 'Bundle('], ['run', 'Stills('], ...['pack', 'stills', 'render', 'proof', 'validate-exports', 'qa-kit'].map((name) => [`scripts/${name}`, '.ts'])];
  for (const halves of words) assert.equal(says(`${halves.join('')}\n`), false, halves.join(''));
  assert.equal(says("import {resolveExport} from '../scripts/export';\n"), true);
});

test('light queue: the machine is asked again until it is free, up to a limit that ends with exit 75', async () => {
  let asked = 0;
  await waitOutsideSlot({pollMs: 1, verdict: () => (++asked < 3 ? {free: false, reasons: ['disk']} : {free: true, reasons: []})});
  assert.equal(asked, 3);
  await waitOutsideSlot({verdict: () => null});
  await assert.rejects(waitOutsideSlot({pollMs: 1, limitMs: 5, verdict: () => ({free: false, reasons: ['disk', 'game']})}),
    (error: Error & {code?: string}) => error.code === 'RENDER_SLOT_TIMEOUT' && /disk; game/.test(error.message));
});

const checkout = (t: TestContext) => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'bgc-copy-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {cwd: root, stdio: 'ignore'});
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
    writeFileSync(path.join(root, file), text);
  };
  write('.gitignore', '.cache/\nnode_modules/\nout/\n');
  write('src/a.ts', 'committed\n');
  write('src/gone.ts', 'deleted, not committed\n');
  symlinkSync('src', path.join(root, 'link'));
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  write('src/a.ts', 'uncommitted\n');
  write('src/new.ts', 'untracked\n');
  write('out/video.mp4', 'ignored\n');
  write('node_modules/dep/index.js', 'dependency\n');
  rmSync(path.join(root, 'src/gone.ts'));
  return {root, shelf: path.join(root, '.cache/mutate')};
};

test('light queue: the copy is the checkout as it is on the disk, with node_modules linked, and goes away however its run ends', async (t) => {
  const {root, shelf} = checkout(t);
  // Tracked, unchanged and with another date: the one case where a git status that may take the lock rewrites the index.
  utimesSync(path.join(root, '.gitignore'), 1, 1);
  const index = readFileSync(path.join(root, '.git/index'));
  const copy = await inCopy(root, async (folder) => {
    assert.equal(folder, path.join(shelf, `run-${process.pid}`));
    assert.deepEqual(readdirSync(folder).sort(), ['.git', '.gitignore', 'link', 'node_modules', 'src']);
    assert.equal(readlinkSync(path.join(folder, 'link')), 'src', 'a link in the copy stays inside it');
    assert.deepEqual(readdirSync(path.join(folder, 'src')).sort(), ['a.ts', 'new.ts']);
    assert.equal(readFileSync(path.join(folder, 'src/a.ts'), 'utf8'), 'uncommitted\n');
    assert.ok(lstatSync(path.join(folder, 'node_modules')).isSymbolicLink());
    // Git in the copy answers for the copy, and writes to no index but its own.
    writeFileSync(path.join(folder, 'src/a.ts'), 'mutant\n');
    assert.match(execFileSync('git', ['diff'], {cwd: folder, encoding: 'utf8'}), /\+mutant/);
    execFileSync('git', ['add', '-A'], {cwd: folder});
    return folder;
  });
  assert.equal(existsSync(copy), false);
  assert.deepEqual(readFileSync(path.join(root, '.git/index')), index);
  assert.equal(readFileSync(path.join(root, 'src/a.ts'), 'utf8'), 'uncommitted\n');
  assert.equal(readFileSync(path.join(root, 'node_modules/dep/index.js'), 'utf8'), 'dependency\n', 'the link went, not what it points to');
  await assert.rejects(inCopy(root, async () => { throw new Error('judge failed'); }), /judge failed/);
  assert.deepEqual(readdirSync(shelf), []);
});

test('light queue: dependencies kept as a link that git does not ignore are linked, not copied', async (t) => {
  const {root} = checkout(t);
  rmSync(path.join(root, 'node_modules'), {recursive: true});
  symlinkSync(tmpdir(), path.join(root, 'node_modules'));
  await inCopy(root, async (copy) => assert.equal(readlinkSync(path.join(copy, 'node_modules')), path.join(root, 'node_modules')));
});

test('light queue: a copy left by a dead run goes, and nothing else in its folder does', async (t) => {
  const {root, shelf} = checkout(t);
  const dead = spawnSync('true').pid;
  const kept = [`run-${process.ppid}`, `run-${dead}-notes`, `old-run-${dead}`, 'run-'];
  for (const name of [`run-${dead}`, ...kept]) mkdirSync(path.join(shelf, name), {recursive: true});
  await inCopy(root, async () => {});
  assert.deepEqual(readdirSync(shelf).sort(), kept.sort());
});

test('light queue: with another mutation at work in the checkout there is no copy', async (t) => {
  const {root, shelf} = checkout(t);
  let judged = 0;
  const judge = async () => { judged += 1; };
  mkdirSync(shelf, {recursive: true});
  writeFileSync(path.join(shelf, 'src__a.ts.orig'), 'original\n');
  await assert.rejects(inCopy(root, judge), (error: Error) => error instanceof CopyError && /src__a\.ts\.orig/.test(error.message));
  rmSync(path.join(shelf, 'src__a.ts.orig'));
  // One whose backup comes and goes while the files are copied: seen in half the looks, so a look alone would miss some.
  const other = spawn(process.execPath, ['-e', "const fs = require('fs'); const file = process.argv[1]; process.stdout.write('on'); for (;;) { fs.writeFileSync(file, ''); fs.rmSync(file); }", path.join(shelf, 'src__b.ts.orig')], {stdio: ['ignore', 'pipe', 'ignore']});
  // Gone before the folder is: a writer still at work would make its removal fail, and outlive this test.
  const gone = new Promise((resolve) => other.once('exit', resolve));
  try {
    await new Promise((resolve) => other.stdout.once('data', resolve));
    for (let time = 0; time < 12; time++) await assert.rejects(inCopy(root, judge), CopyError);
  } finally {
    other.kill('SIGKILL');
    await gone;
  }
  assert.equal(judged, 0);
});
