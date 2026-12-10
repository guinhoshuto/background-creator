import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {brokenLinksMessage, brokenRepoLinks} from '../scripts/repo-links';

// Issue #30: a `.cache` or `out` that links to an unmounted drive stops `npm test` before the tests, with the way out.
const root = fileURLToPath(new URL('../', import.meta.url));

type TestContext = {after: (fn: () => void) => void};

const scratch = (t: TestContext) => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'repo-links-')));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return dir;
};

const folder = (...parts: string[]) => {
  const dir = path.join(...parts);
  mkdirSync(dir, {recursive: true});
  return dir;
};

test('repo links: a missing folder, a real one and a link to a folder pass', (t) => {
  const dir = scratch(t);
  assert.deepEqual(brokenRepoLinks(folder(dir, 'empty')), []);
  const repo = folder(dir, 'repo');
  folder(repo, 'out');
  symlinkSync(folder(dir, 'drive', 'cache'), path.join(repo, '.cache'));
  assert.deepEqual(brokenRepoLinks(repo), []);
  const relative = folder(dir, 'relative');
  folder(dir, 'store', 'out');
  symlinkSync('../store/out', path.join(relative, 'out'));
  assert.deepEqual(brokenRepoLinks(relative), []);
});

test('repo links: a link that leads to no folder names its target and why', (t) => {
  const dir = scratch(t);
  const volumes = folder(dir, 'Volumes');
  folder(volumes, 'Mounted');
  const repo = folder(dir, 'repo');
  symlinkSync(path.join(volumes, 'Gone', 'repo-cache', 'out'), path.join(repo, 'out'));
  symlinkSync(path.join(volumes, 'Mounted', 'repo-cache', '.cache'), path.join(repo, '.cache'));
  // Only the folders the tests write to: another dangling link is not this check's business.
  symlinkSync(path.join(volumes, 'Gone', 'public'), path.join(repo, 'public'));
  assert.deepEqual(brokenRepoLinks(repo, {volumes}), [
    {folder: '.cache', target: path.join(volumes, 'Mounted', 'repo-cache', '.cache'), problem: 'it does not exist'},
    {folder: 'out', target: path.join(volumes, 'Gone', 'repo-cache', 'out'), problem: 'the drive Gone is not mounted'},
  ]);

  const odd = folder(dir, 'odd');
  writeFileSync(path.join(dir, 'file.txt'), '');
  symlinkSync('../file.txt', path.join(odd, '.cache'));
  symlinkSync('out', path.join(odd, 'out'));
  assert.deepEqual(brokenRepoLinks(odd, {volumes}), [
    {folder: '.cache', target: path.join(dir, 'file.txt'), problem: 'it is not a folder'},
    {folder: 'out', target: path.join(odd, 'out'), problem: 'it cannot be read (ELOOP)'},
  ]);

  const relative = folder(dir, 'relative');
  symlinkSync('../elsewhere/out', path.join(relative, 'out'));
  assert.deepEqual(brokenRepoLinks(relative, {volumes}), [{folder: 'out', target: path.join(dir, 'elsewhere', 'out'), problem: 'it does not exist'}]);
});

test('repo links: the message lists each link and how to run without the drive', () => {
  assert.equal(brokenLinksMessage([
    {folder: '.cache', target: '/Volumes/Sandisk/repo-cache/.cache', problem: 'the drive Sandisk is not mounted'},
    {folder: 'out', target: '/Volumes/Sandisk/repo-cache/out', problem: 'the drive Sandisk is not mounted'},
  ]), [
    'Links in the repo that lead to no folder, where the tests and the renders write:',
    '  .cache -> /Volumes/Sandisk/repo-cache/.cache: the drive Sandisk is not mounted',
    '  out -> /Volumes/Sandisk/repo-cache/out: the drive Sandisk is not mounted',
    'Mount the drive (or bring the target back) and run again. To run without it, park each link and put a real folder',
    'in its place, and bring the link back afterwards:',
    '  mv .cache .cache.parked && mkdir .cache',
    '  mv out out.parked && mkdir out',
  ].join('\n'));
});

test('repo links: npm test runs the check first, with plain node, and it stops on a broken link', (t) => {
  const scripts = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {scripts: Record<string, string>}).scripts;
  assert.equal(scripts.pretest, 'node scripts/repo-links.ts');
  const check = (repo: string) => spawnSync(process.execPath, [path.join(root, 'scripts/repo-links.ts'), repo], {cwd: root, encoding: 'utf8'});

  const dir = scratch(t);
  const fine = check(folder(dir, 'fine'));
  assert.deepEqual([fine.status, fine.stdout, fine.stderr], [0, '', '']);

  const repo = folder(dir, 'repo');
  const drive = `bgc-no-such-drive-${process.pid}`;
  symlinkSync(path.join('/Volumes', drive, 'out'), path.join(repo, 'out'));
  const broken = check(repo);
  assert.equal(broken.status, 1, broken.stderr);
  assert.equal(broken.stdout, '');
  assert.equal(broken.stderr, `${brokenLinksMessage([{folder: 'out', target: path.join('/Volumes', drive, 'out'), problem: `the drive ${drive} is not mounted`}])}\n`);
});
