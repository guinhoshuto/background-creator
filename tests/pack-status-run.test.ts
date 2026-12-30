import assert from 'node:assert/strict';
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PACK_CODE_FILES} from '../scripts/pack-code';
import {CEDE_ENV, HELD_ENV, renderSlotHolder, renderSlotQueue} from '../scripts/render-slot';
import {gitIn, scratchFolder} from './helpers/scratch-repo';

// Issue #43: the real render:pack and pack:status in a throwaway copy of this repo, with the fake renderer and the fake
// disk of tests/pack-give-way.test.ts and a render slot of its own.
const root = fileURLToPath(new URL('../', import.meta.url));
const [SLOT_FILE] = PACK_CODE_FILES;
// By name, not from the list: the test must fail when the list loses it (issue #44).
const TURN_FILE = 'scripts/render-turn.ts';

const waitFor = async (condition: () => boolean, what: () => string) => {
  for (let i = 0; i < 1200; i += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`timed out waiting for ${what()}`);
};

/** SIGTERM, which `render-slot run` passes on to its command; SIGKILL, which leaves that command running, only after 10 s. */
const stop = async (child: ChildProcess) => {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => { child.once('exit', resolve); });
  child.kill('SIGTERM');
  const limit = setTimeout(() => { child.kill('SIGKILL'); }, 10_000);
  await exited;
  clearTimeout(limit);
};

/**
 * Runs under `render-slot run` until the file argv[1] exists. It also ends by itself, with status 1, when that file's
 * folder is gone or after 2 minutes: a test that stopped halfway left it waiting for good (issue #46).
 */
const WAIT_FOR_GATE = `const {existsSync} = require('node:fs');
const gate = process.argv[1];
const folder = require('node:path').dirname(gate);
setInterval(() => { if (existsSync(gate)) process.exit(0); if (!existsSync(folder)) process.exit(1); }, 20);
setTimeout(() => process.exit(1), 120_000);`;

test('render:pack logs the difference at the start and when it takes the slot again, and pack:status marks it', async (t) => {
  // Before the folders: the hooks run in this order, and what still runs must end before its folder goes.
  const children: ChildProcess[] = [];
  t.after(() => Promise.all(children.map(stop)));
  const repo = scratchFolder(t);
  const aside = scratchFolder(t);
  for (const folder of ['scripts', 'src', 'packs', 'presets', 'tests/helpers']) cpSync(path.join(root, folder), path.join(repo, folder), {recursive: true});
  for (const file of ['package.json', 'tsconfig.json']) copyFileSync(path.join(root, file), path.join(repo, file));
  symlinkSync(realpathSync(path.join(root, 'node_modules')), path.join(repo, 'node_modules'));
  const git = gitIn(repo);
  git('init', '-q');
  git('add', 'scripts');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const older = [SLOT_FILE, TURN_FILE].map((name) => {
    const file = path.join(repo, name);
    return {file, current: readFileSync(file)};
  });
  for (const {file} of older) appendFileSync(file, '// an older version\n');

  const at = (name: string) => path.join(aside, name);
  const [gate, exportLog, packLog, slotDir] = [at('gate'), at('export.log'), at('pack.log'), at('render-slot')];
  writeFileSync(at('free'), String(100 * 1024 ** 3));
  // The log of a run that was killed before this one, which goes on in the same file.
  writeFileSync(packLog, '[7/9] out/packs/bgc-pack-status/old.png\n');
  const env: NodeJS.ProcessEnv = {
    ...process.env, RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off', FAKE_FREE_FILE: at('free'), FAKE_EXPORT_LOG: exportLog, FAKE_EXPORT_GATE: gate,
    // tsx caches by path: each throwaway copy would leave hundreds of files in the cache that every tsx process lists as it starts.
    TSX_DISABLE_CACHE: '1',
  };
  delete env[HELD_ENV];
  delete env[CEDE_ENV];
  const start = (args: string[], stdout: number | 'ignore', more: NodeJS.ProcessEnv = {}) => {
    const child = spawn(process.execPath, args, {cwd: repo, env: {...env, ...more}, stdio: ['ignore', stdout, stdout]});
    children.push(child);
    return {pid: child.pid!, exited: new Promise<number | null>((resolve) => { child.on('exit', resolve); })};
  };
  const withGit = ['--import', 'tsx', '--import', path.join(repo, 'tests/helpers/pack-git-timeout.ts')];
  const startPack = (name: string, logFile: string, more?: NodeJS.ProcessEnv, args: string[] = []) => {
    writeFileSync(at(`${name}.json`), JSON.stringify({name, items: [{composition: 'ChatLoop', formats: ['png', 'webm']}]}));
    return start([
      ...withGit, '--import', path.join(repo, 'tests/helpers/fake-disk.ts'), '--import', path.join(repo, 'tests/helpers/fake-export.ts'),
      'scripts/pack.ts', at(`${name}.json`), ...args,
    ], openSync(logFile, 'a'), more);
  };
  const log = () => readFileSync(packLog, 'utf8');
  const elsewhere = scratchFolder(t);
  mkdirSync(path.join(elsewhere, 'scripts'));
  writeFileSync(path.join(elsewhere, 'package.json'), '{"name": "another-repo"}');
  // It ends with this test, even one killed by SIGKILL, which runs no hook.
  writeFileSync(path.join(elsewhere, 'scripts', 'pack.ts'), 'const parent = process.ppid;\nsetInterval(() => { if (process.ppid !== parent) process.exit(); }, 200);\n');
  const other = start([path.join(elsewhere, 'scripts', 'pack.ts'), 'a-pack'], 'ignore');
  /** The pack's lines in pack:status, by label; other packs may be running on this machine. */
  const status = (pid: number) => {
    const run = spawnSync(process.execPath, [...withGit, 'scripts/pack-status.ts'], {cwd: repo, env, encoding: 'utf8'});
    assert.equal(run.status, 0, run.stderr);
    const block = run.stdout.split('\n\n').find((part) => part.includes(`(pid ${pid},`));
    assert.ok(block, run.stdout);
    assert.ok(!run.stdout.includes(`(pid ${other.pid},`), 'another repo\'s scripts/pack.ts is not a pack of this one');
    return Object.fromEntries(block.split('\n').slice(1).map((line) => [line.slice(2, 9).trim(), line.slice(9).trim()]));
  };

  /** A product job that keeps the slot until its gate opens. */
  const productJob = (jobGate: string) => start(['scripts/render-slot.ts', 'run', '--', process.execPath, '-e', WAIT_FOR_GATE, jobGate], 'ignore');
  const queued = (pid: number) => waitFor(() => renderSlotQueue(slotDir).some((ticket) => ticket.pid === pid), () => `pid ${pid} in the queue; ${log()}`);
  const holds = (pid: number) => waitFor(() => renderSlotHolder(slotDir)?.owner?.pid === pid, () => `pid ${pid} with the slot; ${log()}`);

  const first = productJob(at('first-gate'));
  await holds(first.pid);
  const pack = startPack('bgc-pack-status', packLog);
  await queued(pack.pid);
  // The checkout takes origin/main's version now; the pack still runs the one it started with.
  for (const {file, current} of older) writeFileSync(file, current);
  const atStart = status(pack.pid);
  assert.equal(atStart.files, 'none started yet', 'the lines of the run before are not this one\'s');
  assert.match(atStart.slot!, /^waiting for \d+ min, 1 of 1 in the queue; .* taken 0 times$/);
  assert.deepEqual([atStart.code, atStart.in, atStart.log], [`DIFFERS from origin/main: ${SLOT_FILE}, ${TURN_FILE}`, repo, packLog]);
  // The record as a pack that started with three files in the list left it.
  const recordFile = path.join(repo, '.cache', 'pack-status', `${pack.pid}.json`);
  const record = JSON.parse(readFileSync(recordFile, 'utf8')) as {code: Record<string, string>};
  delete record.code[TURN_FILE];
  writeFileSync(recordFile, JSON.stringify(record));
  assert.equal(status(pack.pid).code, `DIFFERS from origin/main: ${SLOT_FILE}; cannot compare, not in the pack's record: ${TURN_FILE}`);
  writeFileSync(at('first-gate'), '');

  await waitFor(() => existsSync(exportLog) && readFileSync(exportLog, 'utf8').includes('export start'), log);
  // Without its record, as a pack that started before records existed: the file changed after the start says nothing.
  rmSync(recordFile);
  const inFile1 = status(pack.pid);
  assert.match(inFile1.files!, /^0 of 2 done, 0\.0 files\/h/);
  assert.match(inFile1.slot!, /^holds it; .* taken 1 time$/);
  assert.equal(inFile1.code, `not known, changed in the checkout after the pack started: ${SLOT_FILE}, ${TURN_FILE}`);

  const job = productJob(at('job-gate'));
  await queued(job.pid);
  writeFileSync(gate, '');
  await holds(job.pid);
  await queued(pack.pid);
  const waiting = status(pack.pid);
  assert.match(waiting.files!, /^1 of 2 done, [1-9][\d.]* files\/h over the last \d+ min$/);
  assert.match(waiting.slot!, /^waiting for \d+ min, 1 of 1 in the queue; without it /);
  writeFileSync(at('job-gate'), '');
  assert.equal(await job.exited, 0);
  assert.equal(await pack.exited, 0, log());

  const line = `pack code: ${SLOT_FILE}, ${TURN_FILE} differ from origin/main (${git('rev-parse', 'HEAD').slice(0, 7)});`;
  const steps = log().split('\n').flatMap((said) => (said.startsWith(line) ? ['code'] : /^\[\d\/2\]/.test(said) ? [said.slice(0, 5)] : said.startsWith('render slot: a product job waits') ? ['gives way'] : []));
  assert.deepEqual(steps, ['code', '[1/2]', 'gives way', 'code', '[2/2]'], log());

  // Equal files say nothing; without the ref, the pack says that it could not compare. Two packs, each with its own slot.
  // The second first waits for disk, without the slot, and compares again once it has it back.
  const said = async (name: string, more: NodeJS.ProcessEnv, freeFile = at('free')) => {
    const file = at(`${name}.log`);
    const {exited} = startPack(name, file, {...more, RENDER_SLOT_DIR: at(`${name}-slot`), FAKE_FREE_FILE: freeFile}, ['--wait-disk']);
    if (freeFile !== at('free')) {
      await waitFor(() => readFileSync(file, 'utf8').includes('waiting for disk'), () => readFileSync(file, 'utf8'));
      copyFileSync(at('free'), freeFile);
    }
    assert.equal(await exited, 0, readFileSync(file, 'utf8'));
    return readFileSync(file, 'utf8').split('\n').filter((text) => text.startsWith('pack code:'));
  };
  const noRef = at('no-ref.git');
  git('init', '-q', '--bare', noRef);
  writeFileSync(at('no-free'), '0');
  const noCompare = 'pack code: could not compare with origin/main: this checkout has no origin/main ref.';
  assert.deepEqual(await Promise.all([said('bgc-pack-equal', {}), said('bgc-pack-no-ref', {GIT_DIR: noRef}, at('no-free'))]), [[], [noCompare, noCompare]]);
  assert.deepEqual(readdirSync(path.join(repo, '.cache', 'pack-status')), [], 'a record goes with its run');
});
