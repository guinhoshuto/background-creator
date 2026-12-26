import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PACK_CODE_FILES, blobHash, codeHashes, comparePackCode, mainCode, packCodeLine, readPackRecord, recordPack, watchPackCode, type CodeHashes, type MainCode} from '../scripts/pack-code';
import {gitIn, scratchFolder, type TestContext} from './helpers/scratch-repo';

// Issue #43: a pack says when the slot code it started with is not origin/main's. On throwaway repos that hold only the
// four scripts; the real render:pack is in tests/pack-status-run.test.ts.
const root = fileURLToPath(new URL('../', import.meta.url));
const [SLOT_FILE, RENDER_SLOT_FILE, PACK_FILE] = PACK_CODE_FILES;
// By name, not from the list: the test must fail, not skip it, when the list loses it (issue #44).
const TURN_FILE = 'scripts/render-turn.ts';

/** A throwaway repo with the four scripts committed and, unless told otherwise, origin/main on that commit. */
const codeRepo = (t: TestContext, {main = true} = {}) => {
  const repo = scratchFolder(t);
  mkdirSync(path.join(repo, 'scripts'));
  for (const file of PACK_CODE_FILES) writeFileSync(path.join(repo, file), `// ${file}\n`);
  const git = gitIn(repo);
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'base');
  if (main) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return {repo, git};
};

test('blobHash is git\'s own, and origin/main is read by content, not by ancestry', (t) => {
  const {repo, git} = codeRepo(t);
  assert.equal(blobHash(readFileSync(path.join(repo, SLOT_FILE))), git('hash-object', SLOT_FILE));
  assert.equal(blobHash(readFileSync(path.join(root, 'package.json'))), gitIn(root)('hash-object', 'package.json'));
  assert.deepEqual(mainCode(repo), {commit: git('rev-parse', 'HEAD'), files: codeHashes(repo)});
  // The fix lands on origin/main; this checkout, on another commit, copies only that file.
  const base = git('rev-parse', 'HEAD');
  writeFileSync(path.join(repo, SLOT_FILE), '// the fix\n');
  git('commit', '-qam', 'fix');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('reset', '-q', '--hard', base);
  assert.match(packCodeLine(repo, codeHashes(repo))!, /^pack code: scripts\/pack-slot\.ts differs from origin\/main /);
  writeFileSync(path.join(repo, SLOT_FILE), '// the fix\n');
  assert.equal(packCodeLine(repo, codeHashes(repo)), undefined);
});

test('the pack keeps the hashes it started with: a file that changes later, in the checkout or on origin/main', (t) => {
  const {repo, git} = codeRepo(t);
  const said: string[] = [];
  const code = watchPackCode(repo, (line) => said.push(line));
  code.compare();
  assert.deepEqual(said, [], 'equal files say nothing');
  // A new version in the checkout alone is not what this process runs.
  writeFileSync(path.join(repo, SLOT_FILE), '// new\n');
  writeFileSync(path.join(repo, PACK_FILE), '// new\n');
  code.compare();
  assert.deepEqual(said, []);
  git('commit', '-qam', 'new');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  code.compare();
  assert.deepEqual(said, [`pack code: scripts/pack-slot.ts, scripts/pack.ts differ from origin/main (${git('rev-parse', 'HEAD').slice(0, 7)}); this pack goes on with the code it started with. To change it, update the checkout and run the pack again.`]);
  // A file origin/main no longer has is not the same file.
  git('rm', '-q', RENDER_SLOT_FILE);
  git('commit', '-qm', 'gone');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  code.compare();
  assert.match(said[1]!, /^pack code: scripts\/pack-slot\.ts, scripts\/render-slot\.ts, scripts\/pack\.ts differ /);
});

test('a fix that touches only render-turn.ts, which decides how the pack gives the slot back, is a difference (issue #44)', (t) => {
  const {repo, git} = codeRepo(t);
  const said: string[] = [];
  const code = watchPackCode(repo, (line) => said.push(line));
  writeFileSync(path.join(repo, TURN_FILE), '// the fix\n');
  git('add', TURN_FILE);
  git('commit', '-qm', 'fix');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  code.compare();
  assert.equal(said.length, 1);
  assert.match(said[0]!, /^pack code: scripts\/render-turn\.ts differs from origin\/main /);
});

test('with nothing to compare with, the pack says why and goes on', (t) => {
  const {repo} = codeRepo(t, {main: false});
  const said: string[] = [];
  watchPackCode(repo, (line) => said.push(line)).compare();
  const bare = scratchFolder(t);
  watchPackCode(bare, (line) => said.push(line)).compare();
  mkdirSync(path.join(bare, 'scripts'));
  for (const file of PACK_CODE_FILES) writeFileSync(path.join(bare, file), '');
  watchPackCode(bare, (line) => said.push(line)).compare();
  assert.equal(said.length, 3, said.join('\n'));
  assert.equal(said[0], 'pack code: could not compare with origin/main: this checkout has no origin/main ref.');
  assert.match(said[1]!, /^pack code: could not compare with origin\/main: ENOENT/);
  assert.match(said[2]!, /^pack code: could not compare with origin\/main: fatal: not a git repository/);
});

test('the record of a run: read by its pid and start, removed at the end, and swept when its run died', (t) => {
  const {repo} = codeRepo(t);
  const folder = path.join(repo, '.cache', 'pack-status');
  mkdirSync(folder, {recursive: true});
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(path.join(folder, `${gone}.json`), '{}');
  const code = codeHashes(repo);
  const started = Date.now();
  const remove = recordPack(repo, 'a-pack', code, 12);
  assert.deepEqual(readdirSync(folder), [`${process.pid}.json`]);
  const {startedAt, ...record} = readPackRecord(repo, process.pid, started)!;
  assert.deepEqual(record, {pid: process.pid, pack: 'a-pack', code, logOffset: 12});
  assert.ok(Date.parse(startedAt) >= started);
  assert.equal(readPackRecord(repo, process.pid, Date.now() + 60_000), undefined, 'a record older than the process is another run\'s');
  remove();
  assert.deepEqual(readdirSync(folder), []);
  // A checkout that cannot keep a record does not stop the pack.
  writeFileSync(path.join(repo, 'file'), '');
  recordPack(path.join(repo, 'file'), 'a-pack', code)();
});

test('comparePackCode: the record first, and without one the checkout\'s files, unless they changed after the start', () => {
  const hashes = (slot: string): CodeHashes => ({[SLOT_FILE]: slot, [RENDER_SLOT_FILE]: 'r', [PACK_FILE]: 'p', [TURN_FILE]: 't'});
  const main: MainCode = {commit: 'c', files: hashes('new')};
  const never = () => { throw new Error('the checkout is not read'); };
  const record = {pid: 1, startedAt: '', pack: 'p', code: hashes('old')};
  assert.deepEqual(comparePackCode({main, record, checkout: never}), {differs: [SLOT_FILE], unknown: []});
  assert.deepEqual(comparePackCode({main, record: {...record, code: hashes('new')}, checkout: never}), {differs: [], unknown: []});
  assert.deepEqual(comparePackCode({main, checkout: () => ({code: hashes('old'), changedSince: []})}), {differs: [SLOT_FILE], unknown: []});
  // The record of a pack that started when the list had three files: the fourth cannot be compared, and does not differ.
  const three = (slot: string) => ({...record, code: Object.fromEntries(Object.entries(hashes(slot)).filter(([file]) => file !== TURN_FILE))});
  assert.deepEqual(comparePackCode({main, record: three('new'), checkout: never}), {differs: [], unknown: [], notRecorded: [TURN_FILE]});
  assert.deepEqual(comparePackCode({main, record: three('old'), checkout: never}), {differs: [SLOT_FILE], unknown: [], notRecorded: [TURN_FILE]});
  // Equal now says nothing of what the process loaded, and neither does different.
  assert.deepEqual(comparePackCode({main, checkout: () => ({code: hashes('new'), changedSince: [SLOT_FILE]})}), {differs: [], unknown: [SLOT_FILE]});
  assert.deepEqual(comparePackCode({main, checkout: () => ({code: hashes('old'), changedSince: [SLOT_FILE]})}), {differs: [], unknown: [SLOT_FILE]});
  assert.deepEqual(comparePackCode({main: new Error('no ref'), record, checkout: never}), {problem: 'no ref', differs: [], unknown: []});
  assert.deepEqual(comparePackCode({main, checkout: never}), {problem: 'the checkout is not read', differs: [], unknown: []});
});
