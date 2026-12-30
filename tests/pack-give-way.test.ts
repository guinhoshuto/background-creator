import assert from 'node:assert/strict';
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {packPropsHash, parsePackManifest, planPack, realPackDeps, runPack, type PackRunEffects, type PackSeed} from '../scripts/pack-plan';
import {EXIT_QUEUE_GAVE_UP, PACK_CEDE_LIMIT_MS, PACK_WAIT_LIMIT_MS, PACK_WINDOW_MS, packExitCode, packResumeCommand, parseSince, productWaiting, takePackSlot, type PackSlotOptions} from '../scripts/pack-slot';
import {CEDE_ENV, HELD_ENV, RenderSlotError, queueDir, recordSlotEvent, renderSlotHolder, renderSlotQueue, slotHistory, type QueueTicket} from '../scripts/render-slot';
import './helpers/fake-boot';

// BGC-47: render:pack gives the render slot back between files when a product job waits for it, and takes it again
// in its first place. The real scripts/pack.ts on a fake disk (tests/helpers/fake-disk.ts) and a fake renderer
// (tests/helpers/fake-export.ts), with a slot of its own; the other jobs are real `render-slot run` processes.
const root = fileURLToPath(new URL('../', import.meta.url));
const GiB = 1024 ** 3;
const GIVE_WAY_LINE = /^render slot: a product job waits for it \(pid (\d+),/m;

type TestContext = {after: (fn: () => void) => void};

const twoFiles = (name: string) => {
  const manifest = {name, items: [{composition: 'ChatLoop', formats: ['png', 'webm']}]};
  const plan = planPack(parsePackManifest(manifest), realPackDeps);
  assert.equal(plan.length, 2, 'the pack plans two files');
  return {manifest, plan, outputs: plan.map((file) => path.join(root, file.output))};
};

const exitOf = (child: ChildProcess) => new Promise<number | null>((resolve) => {
  if (child.exitCode !== null) resolve(child.exitCode);
  else child.on('exit', (code) => resolve(code));
});

// Up to a minute per condition: before its first line the pack loads the catalog, slow under the full npm test.
const waitFor = async (condition: () => boolean, what: () => string) => {
  for (let i = 0; i < 1200; i += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`timed out waiting for ${what()}`);
};

const killQuietly = (pid: number | undefined, signal: NodeJS.Signals) => {
  if (pid === undefined || pid === process.pid) return;
  try { process.kill(pid, signal); } catch { /* already gone */ }
};

const packRun = (t: TestContext, name: string, {gateOpen = false, held, slot, args = []}: {gateOpen?: boolean; held?: number; slot?: string; args?: string[]} = {}) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'pack-give-way-'));
  const slotDir = slot ?? path.join(scratch, 'render-slot');
  const packFolder = path.join(root, 'out', 'packs', name);
  const {manifest, outputs} = twoFiles(name);
  const manifestFile = path.join(scratch, `${name}.json`);
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const freeFile = path.join(scratch, 'free');
  writeFileSync(freeFile, String(100 * GiB));
  const logFile = path.join(scratch, 'export.log');
  writeFileSync(logFile, '');
  const clockFile = path.join(scratch, 'clock');
  writeFileSync(clockFile, '0');
  const gate = path.join(scratch, 'gate');
  if (gateOpen) writeFileSync(gate, '');
  const env: NodeJS.ProcessEnv = {
    ...process.env, RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off',
    FAKE_FREE_FILE: freeFile, FAKE_EXPORT_LOG: logFile, FAKE_EXPORT_GATE: gate, FAKE_CLOCK_FILE: clockFile,
  };
  // A slot this process held would be inherited: the child could not give it back.
  delete env[HELD_ENV];
  delete env[CEDE_ENV];
  const children: ChildProcess[] = [];
  t.after(() => {
    for (const child of children) child.kill('SIGKILL');
    // What a mutation that never lets go leaves alive: the slot's owner and the queue's waiters.
    killQuietly(renderSlotHolder(slotDir)?.owner?.pid, 'SIGTERM');
    for (const ticket of renderSlotQueue(slotDir)) killQuietly(ticket.pid, 'SIGTERM');
    rmSync(scratch, {recursive: true, force: true});
    rmSync(packFolder, {recursive: true, force: true});
    rmSync(path.join(root, 'out', '.scratch', 'packs', name), {recursive: true, force: true});
  });
  const born = (child: ChildProcess) => { children.push(child); return child; };
  const packEnv = held === undefined ? env : {...env, [HELD_ENV]: String(held)};
  const pack = born(spawn(process.execPath, [
    '--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'), '--import', path.join(root, 'tests/helpers/fake-export.ts'),
    '--import', path.join(root, 'tests/helpers/fake-clock.ts'), 'scripts/pack.ts', manifestFile, ...args,
  ], {cwd: root, env: packEnv, stdio: ['ignore', 'pipe', 'pipe']}));
  let stdout = '';
  let stderr = '';
  pack.stdout!.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  pack.stderr!.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const packExit = exitOf(pack);
  const lines = () => readFileSync(logFile, 'utf8').split('\n').filter((line) => line !== '');
  const at = (prefix: string) => lines().findIndex((line) => line.startsWith(prefix));
  /** Another session's job under `render-slot run`: a product, or with `cede` a chain of the harness. Its line has the boot it saw. */
  const slotJob = (label: string, cede = false) => {
    const append = `require('node:fs').appendFileSync(process.env.FAKE_EXPORT_LOG, '${label} ' + Math.round(Date.now() - require('node:os').uptime() * 1000) + '\\n')`;
    const job = born(spawn(process.execPath, ['scripts/render-slot.ts', 'run', '--', process.execPath, '-e', append], {
      cwd: root, env: cede ? {...env, [CEDE_ENV]: '1'} : env, stdio: ['ignore', 'pipe', 'pipe'],
    }));
    return {job, exited: exitOf(job)};
  };
  const queued = (pid: number | undefined) => waitFor(
    () => renderSlotQueue(slotDir).some((ticket) => ticket.pid === pid),
    () => `the ticket of pid ${pid} in the queue`,
  );
  return {
    pack, packExit, slotDir, packFolder, manifestFile, outputs, env, lines, at, slotJob, queued, born,
    openGate: () => writeFileSync(gate, ''),
    /** Puts the pack's clock this many minutes ahead of the real one. */
    clockAt: (minutes: number) => writeFileSync(clockFile, String(minutes * 60_000)),
    inFile1: () => waitFor(() => at(`export start ${outputs[0]}`) >= 0, () => `file 1's export.\nstdout: ${stdout}\nstderr: ${stderr}\nlog: ${lines().join('\n')}`),
    output: () => ({stdout, stderr}),
  };
};

test('productWaiting: the first ticket that does not cede and carries this protocol\'s fila', () => {
  const ticket = (pid: number, cede: boolean, fila: number | null): QueueTicket => ({name: `t${pid}`, pid, enqueuedAt: pid, place: pid, repo: 'r', command: 'c', silentMs: 0, cede, fila});
  assert.equal(productWaiting([]), undefined);
  // A chain that cedes and an older copy's ticket (no fila) are not product jobs.
  assert.equal(productWaiting([ticket(1, true, 2), ticket(2, false, null)]), undefined);
  assert.equal(productWaiting([ticket(1, true, 2), ticket(2, false, null), ticket(3, false, 2), ticket(4, false, 2)])?.pid, 3);
});

test('runPack calls betweenFiles only between two files, before the next file\'s disk check', async () => {
  const {manifest, plan} = twoFiles('bgc-give-way-unit');
  const calls: string[] = [];
  const effects: PackRunEffects = {
    exists: async () => false,
    freeBytes: async () => { calls.push('disk'); return 100 * GiB; },
    exportFile: async (file) => { calls.push(`export ${file.output}`); },
    readJson: async () => null,
    fileBytes: async () => 1,
    remove: async () => {},
    writeManifest: async () => {},
    sweepScratch: async () => [],
    betweenFiles: async (wrote) => { calls.push(`between ${wrote}`); },
    sourcesHash: (composition) => composition,
    log: () => {},
  };
  const run = {manifest: parsePackManifest(manifest), plan, fullPlan: plan, overwrite: false, deps: realPackDeps, diskLabel: '.'};
  await runPack({...run, effects});
  assert.deepEqual(calls, ['disk', 'disk', `export ${plan[0]!.output}`, 'between true', 'disk', `export ${plan[1]!.output}`]);
  // A file already on disk is skipped: nothing was written. One copied from the seed was.
  calls.length = 0;
  await runPack({...run, effects: {...effects, exists: async (file) => file === plan[0]!.output}});
  assert.deepEqual(calls, ['disk', 'between false', 'disk', `export ${plan[1]!.output}`]);
  calls.length = 0;
  const entry = {file: 'seeded', propsHash: packPropsHash(plan[0]!), bytes: 1} as unknown as PackSeed['entries'] extends ReadonlyMap<string, infer E> ? E : never;
  const seed: PackSeed = {label: 'seed', entries: new Map([[plan[0]!.output, entry]])};
  await runPack({...run, seed, effects: {...effects, seedFile: async () => { calls.push('copy'); }}});
  assert.deepEqual(calls, ['disk', 'disk', 'copy', 'between true', 'disk', `export ${plan[1]!.output}`]);
});

test('render:pack gives the slot back between files to a product job, bundles again and ends with every file', async (t) => {
  const run = packRun(t, 'bgc-give-way-product');
  await run.inFile1();
  const product = run.slotJob('product');
  await run.queued(product.job.pid);
  run.openGate();
  assert.equal(await run.packExit, 0, run.output().stderr);
  assert.equal(await product.exited, 0);
  const [file1, file2] = run.outputs as [string, string];
  const end1 = run.at(`export end ${file1}`);
  const ran = run.at('product ');
  const start2 = run.at(`export start ${file2}`);
  assert.ok(end1 >= 0 && end1 < ran && ran < start2, `the product runs between the files:\n${run.lines().join('\n')}`);
  const bundles = run.lines().map((line, index) => (line.startsWith('bundle ') ? index : -1)).filter((index) => index >= 0);
  assert.equal(bundles.length, 2, 'bundled again after giving the slot back');
  assert.ok(bundles[1]! > ran, 'the second bundle comes after the product');
  const said = run.output().stdout.split('\n').filter((line) => GIVE_WAY_LINE.test(line));
  assert.equal(said.length, 1, run.output().stdout);
  assert.match(said[0]!, new RegExp(`\\(pid ${product.job.pid},.* This pack gave way to 1 product job\\.$`));
  for (const output of run.outputs) assert.ok(existsSync(output), output);
  assert.equal(JSON.parse(readFileSync(path.join(run.packFolder, 'manifest.json'), 'utf8')).files.length, 2);
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

test('render:pack with nobody waiting keeps the slot and the bundle for the whole pack', async (t) => {
  const run = packRun(t, 'bgc-give-way-alone', {gateOpen: true});
  assert.equal(await run.packExit, 0, run.output().stderr);
  assert.equal(run.lines().filter((line) => line.startsWith('bundle ')).length, 1);
  assert.doesNotMatch(run.output().stdout, GIVE_WAY_LINE);
  const takes = slotHistory(run.slotDir, 0).filter((event) => event.evento === 'toma' && event.pid === run.pack.pid);
  assert.equal(takes.length, 1, JSON.stringify(takes));
  for (const output of run.outputs) assert.ok(existsSync(output), output);
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

test('render:pack keeps its first place: a chain that cedes and queued during file 1 runs after the pack', async (t) => {
  const run = packRun(t, 'bgc-give-way-place');
  await run.inFile1();
  const chain = run.slotJob('chain', true);
  await run.queued(chain.job.pid);
  const product = run.slotJob('product');
  await run.queued(product.job.pid);
  run.openGate();
  assert.equal(await run.packExit, 0, run.output().stderr);
  assert.equal(await product.exited, 0);
  assert.equal(await chain.exited, 0);
  const [file1, file2] = run.outputs as [string, string];
  const order = [run.at(`export end ${file1}`), run.at('product '), run.at(`export start ${file2}`), run.at('chain ')];
  assert.ok(order[0]! >= 0 && order.every((index, i) => i === 0 || order[i - 1]! < index), `file 1, product, file 2, chain:\n${run.lines().join('\n')}`);
});

test('render:pack under a parent\'s slot cannot give it back: no line, one bundle, the product waits for the parent', async (t) => {
  const slotRoot = mkdtempSync(path.join(os.tmpdir(), 'pack-give-way-held-'));
  const slot = path.join(slotRoot, 'render-slot');
  const holderEnv: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: slot};
  delete holderEnv[HELD_ENV];
  const holder = spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/render-slot-holder.ts', 'forever'], {cwd: root, env: holderEnv, stdio: ['ignore', 'pipe', 'pipe']});
  t.after(() => {
    holder.kill('SIGKILL');
    rmSync(slotRoot, {recursive: true, force: true});
  });
  let said = '';
  holder.stdout.on('data', (chunk: Buffer) => { said += chunk.toString(); });
  await waitFor(() => said.includes('held'), () => `the holder's slot (${said})`);
  // The pack as the command of the holder's `render-slot run`: RENDER_SLOT_HELD names its parent.
  const run = packRun(t, 'bgc-give-way-held', {held: holder.pid!, slot});
  await run.inFile1();
  const product = run.slotJob('product');
  await run.queued(product.job.pid);
  run.openGate();
  assert.equal(await run.packExit, 0, run.output().stderr);
  assert.doesNotMatch(run.output().stdout, GIVE_WAY_LINE);
  assert.equal(run.lines().filter((line) => line.startsWith('bundle ')).length, 1);
  assert.equal(run.at('product '), -1, 'the product waits for the parent\'s slot');
  holder.kill('SIGTERM');
  assert.equal(await product.exited, 0);
  assert.ok(run.at('product ') > run.at(`export start ${run.outputs[1]}`));
});

// Issue #41: the limit on giving way. Between 2026-12-22 and 2026-12-23 six packs gave way 1,053 times and took the slot
// 28 times. Here takePackSlot runs in this process, with short limits, on the real slot and its real queue.
const slotRun = (t: TestContext) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'pack-window-'));
  const dir = path.join(scratch, 'render-slot');
  const log = path.join(scratch, 'order.log');
  writeFileSync(log, '');
  const heldBefore = process.env[HELD_ENV];
  delete process.env[HELD_ENV];
  const env: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: dir};
  delete env[CEDE_ENV];
  const children: ChildProcess[] = [];
  t.after(() => {
    for (const child of children) child.kill('SIGKILL');
    if (heldBefore === undefined) delete process.env[HELD_ENV];
    else process.env[HELD_ENV] = heldBefore;
    rmSync(scratch, {recursive: true, force: true});
  });
  const helper = (file: string, ...args: string[]) => {
    const child = spawn(process.execPath, ['--import', 'tsx', path.join('tests/helpers', file), ...args], {cwd: root, env, stdio: 'ignore'});
    children.push(child);
    return child;
  };
  const said: string[] = [];
  const order = () => readFileSync(log, 'utf8').split('\n').filter((line) => line !== '');
  return {
    dir, said, helper,
    /** Two product jobs that hand the slot to each other; resolves once both run: the second turn needs the second job. */
    productLoops: async () => {
      for (let job = 0; job < 2; job += 1) helper('product-loop.ts', log);
      await waitFor(() => order().length >= 2, () => 'both product loops');
    },
    order,
    wroteFile: () => writeFileSync(log, 'file\n', {flag: 'a'}),
    productQueued: () => waitFor(() => productWaiting(renderSlotQueue(dir)) !== undefined, () => 'a product job in the queue'),
    /** Whether the slot's owner, this process, took it as a waiter that cedes. */
    cedes: () => {
      const owner = renderSlotHolder(dir)?.owner;
      assert.equal(owner?.pid, process.pid, 'the pack holds the slot');
      return owner?.cede === true;
    },
    // A take that never comes is a failure of its own, not the file's timeout.
    take: async (options: PackSlotOptions) => {
      const slot = await within(takePackSlot({dir, pollMs: 20, command: 'pack', log: (line) => said.push(line), ...options}), 'the slot');
      t.after(() => { slot.release(); });
      return {...slot, giveWay: (wrote: boolean) => within(slot.giveWay(wrote), 'giveWay')};
    },
  };
};

const within = async <T>(promise: Promise<T>, what: string): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), 60_000); });
  const first = await Promise.race([promise, late]);
  clearTimeout(timer);
  assert.notEqual(first, 'late', `still waiting for ${what} after 60 s`);
  return first as T;
};

test('the limits of giving way: 30 minutes of waiting, a window of 5, 4 hours in all, exit 75', () => {
  assert.deepEqual([PACK_CEDE_LIMIT_MS, PACK_WINDOW_MS, PACK_WAIT_LIMIT_MS, EXIT_QUEUE_GAVE_UP], [1_800_000, 300_000, 14_400_000, 75]);
  assert.equal(packExitCode(new RenderSlotError('RENDER_SLOT_TIMEOUT', 'Gave up.', 'Run again.')), 75);
  assert.equal(packExitCode(new RenderSlotError('RENDER_SLOT_DISK_FULL', 'Full.', 'Free some.')), 1);
  assert.equal(packExitCode(new Error('a render error')), 1);
});

test('--since: an ISO date and time that is not in the future', () => {
  const now = Date.parse('2026-12-23T20:00:00Z');
  const outcome = (text: string) => { try { return parseSince(text, now); } catch (error) { return (error as Error).message; } };
  assert.equal(outcome('2026-12-23T16:03:00Z'), Date.parse('2026-12-23T16:03:00Z'));
  assert.equal(outcome('2026-12-23T16:03:00-04:00'), '--since 2026-12-23T16:03:00-04:00 is in the future; it takes when the first attempt started.');
  assert.equal(outcome('2026-12-23T20:00:00Z'), now);
  for (const text of ['1766505780000', '2026-12-23', 'yesterday', '2026-13-45T10:00:00Z']) {
    assert.equal(outcome(text), `--since takes the ISO date and time of the first attempt, like 2026-12-23T20:00:00.000Z, not "${text}".`);
  }
});

test('a product that comes back each time the slot is free: the pack writes a file per window, and the product runs between two windows', async (t) => {
  const run = slotRun(t);
  await run.productLoops();
  // A window of 0 ms still writes its one file.
  const slot = await run.take({cedeLimitMs: 300, windowMs: 0});
  for (let file = 0; file < 3; file += 1) {
    assert.equal(run.cedes(), false, 'taken by a ticket that stopped ceding');
    await run.productQueued();
    assert.equal(await slot.giveWay(false), false, 'no file written yet: the window goes on');
    run.wroteFile();
    if (file < 2) assert.equal(await slot.giveWay(true), true, 'the window is over');
  }
  slot.release();
  const order = run.order().join(' ').replace(/product( product)*/g, 'product');
  assert.ok(order.startsWith('product file product file product file'), order);
  assert.equal(run.said.filter((line) => line.includes('its ticket stops ceding for one window')).length, 3, run.said.join('\n'));
  assert.match(run.said.join('\n'), /^render slot: taken after \d+ min of waiting; this pack gave way to [12] product jobs?\.$/m);
});

test('the window keeps the slot from a waiting product until its end, and the next wait cedes again', async (t) => {
  const run = slotRun(t);
  const slot = await run.take({since: Date.now() - 61_000, cedeLimitMs: 60_000, windowMs: 20_000});
  // Stopped from here on, so a product slow to start does not use the window up.
  const now = Date.now;
  const taken = now();
  t.after(() => { Date.now = now; });
  Date.now = () => taken;
  assert.equal(run.cedes(), false, 'since counts: the wait was over the limit already');
  run.helper('render-slot-holder.ts', '200', '60000');
  await run.productQueued();
  Date.now = () => taken + 19_000;
  assert.equal(await slot.giveWay(true), false, 'inside the window');
  // Running again, for the wait that follows, and never turned back: that would stretch the slot's 5 s gap after a product.
  Date.now = () => now() + 21_000;
  assert.equal(await slot.giveWay(false), true, 'past the window, with a file written in it');
  assert.equal(run.cedes(), true, 'the wait after a written file counts from zero, and cedes');
});

test('the wait that cedes ends 30 minutes after the first attempt came, not after this one', async (t) => {
  const run = slotRun(t);
  await run.productLoops();
  await run.take({since: Date.now() - (PACK_CEDE_LIMIT_MS - 1_000)});
  assert.equal(run.cedes(), false);
  assert.match(run.said.at(-1)!, /^render slot: taken after 30 min of waiting;/);
});

test('a hold that wrote no file does not start the wait again: after a disk wait the pack still goes first', async (t) => {
  const run = slotRun(t);
  const slot = await run.take({since: Date.now() - 2_000, cedeLimitMs: 1_000});
  await slot.withoutSlot(async () => { assert.equal(renderSlotHolder(run.dir), undefined, 'given back for the wait'); });
  assert.equal(run.cedes(), false, 'nothing written: still owed its window');
  assert.equal(await slot.giveWay(true), false);
  await slot.withoutSlot(async () => {});
  assert.equal(run.cedes(), true, 'a file written: the wait counts from zero');
});

test('nobody waiting: the pack takes the slot as a waiter that cedes, and says nothing', async (t) => {
  const run = slotRun(t);
  const slot = await run.take({});
  assert.equal(run.cedes(), true);
  assert.equal(await slot.giveWay(true), false);
  assert.deepEqual(run.said, []);
  // A wait of a minute or more is said, whoever held the slot.
  slot.release();
  // Another waiter's cession in the history, dated inside this run, is not this pack's.
  recordSlotEvent(run.dir, {evento: 'cede', pid: process.pid + 1, rotulo: 'a chain', cede: true, a: {pid: 1, rotulo: 'a product'}}, Date.now() + 60_000);
  await run.take({since: Date.now() - 120_000});
  assert.deepEqual(run.said, ['render slot: taken after 2 min of waiting; this pack gave way to 0 product jobs.']);
});

// The slot reads the boot as Date.now() - os.uptime(): with the uptime left behind, the test below passed or failed by
// how long the Mac had been up (2026-12-28).
test('the fake clock takes the uptime along: 241 minutes ahead, the Mac booted when it had booted before', (t) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'fake-clock-'));
  t.after(() => rmSync(scratch, {recursive: true, force: true}));
  const clockFile = path.join(scratch, 'clock');
  const script = `const read = () => { const now = Date.now(); const up = require('node:os').uptime() * 1000; return {now, up, boot: now - up}; };
    const set = (text) => { require('node:fs').writeFileSync(process.env.FAKE_CLOCK_FILE, text); return read(); };
    console.log(JSON.stringify([read(), set(String(241 * 60_000)), set('')]));`;
  for (const minutes of [30, 600]) {
    writeFileSync(clockFile, '0');
    const child = spawnSync(process.execPath, ['--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-clock.ts'), '-e', script], {
      cwd: root, encoding: 'utf8', env: {...process.env, FAKE_CLOCK_FILE: clockFile, FAKE_BOOT_MS: String(Date.now() - minutes * 60_000)},
    });
    assert.equal(child.status, 0, child.stderr);
    const [before, after, cut] = JSON.parse(child.stdout) as {now: number; up: number; boot: number}[];
    const near = (value: number, wanted: number, what: string) => assert.ok(Math.abs(value - wanted) < 20_000, `${what}, up for ${minutes} min: ${value}, not ${wanted}`);
    near(before!.up, minutes * 60_000, 'the uptime at the start');
    near(after!.now - before!.now, 241 * 60_000, 'the jump of the clock');
    near(after!.boot, before!.boot, 'the boot after the jump');
    near(cut!.now, after!.now, 'the clock read while its file is being written');
  }
});

test('render:pack resume command quotes long paths and keeps the option terminator', () => {
  const seed = `a pack's $${'x'.repeat(200)}.zip`;
  const args = ['--seed', seed, '--since', 'old', '--since=older', '--', '-name.json'];
  const {tokens} = parseArgs({args, allowPositionals: true, tokens: true, options: {seed: {type: 'string'}, since: {type: 'string'}}});
  const command = packResumeCommand(args, tokens, 0);
  assert.equal(command, `npm run render:pack -- --seed 'a pack'\\''s $${'x'.repeat(200)}.zip' --since 1970-01-01T00:00:00.000Z -- -name.json`);
});

// BGC-65: inspect the ticket on disk before the signal. A dead ticket would disappear from renderSlotQueue
// even if its owner failed to remove it.
test('render:pack resume command on SIGTERM while queued uses the first ticket and all options', async (t) => {
  const holder = slotRun(t);
  await holder.take({});
  const run = packRun(t, 'bgc-resume-queued', {slot: holder.dir, args: ['--only', 'png', '--wait-disk', '--overwrite']});
  await run.queued(run.pack.pid);
  const ticket = renderSlotQueue(holder.dir).find((item) => item.pid === run.pack.pid)!;
  const since = new Date(ticket.enqueuedAt).toISOString();
  run.clockAt(5);
  run.pack.kill('SIGTERM');
  assert.equal(await within(run.packExit, 'SIGTERM in the queue'), 143);
  assert.equal(existsSync(path.join(queueDir(holder.dir), ticket.name)), false);
  assert.equal(renderSlotHolder(holder.dir)?.owner?.pid, process.pid);
  assert.deepEqual(run.output().stderr.split('\n').filter((line) => line.startsWith('npm run render:pack')), [
    `npm run render:pack -- ${run.manifestFile} --only png --wait-disk --overwrite --since ${since}`,
  ]);
});

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]] as const) {
  test(`render:pack resume command on ${signal} while holding the slot keeps the supplied --since once`, async (t) => {
    const since = new Date(Date.now() - 60_000).toISOString();
    const args = signal === 'SIGTERM' ? ['--since', since] : [`--since=${since}`];
    const run = packRun(t, `bgc-resume-${signal.toLowerCase()}`, {args});
    await run.inFile1();
    assert.equal(renderSlotHolder(run.slotDir)?.owner?.pid, run.pack.pid);
    run.pack.kill(signal);
    assert.equal(await within(run.packExit, signal), code);
    assert.equal(existsSync(run.slotDir), false);
    assert.match(run.output().stderr, new RegExp(`received ${signal} at`));
    assert.deepEqual(run.output().stderr.split('\n').filter((line) => line.startsWith('npm run render:pack')), [
      `npm run render:pack -- ${run.manifestFile} --since ${since}`,
    ]);
  });
}

test('render:pack cedes for 30 minutes of its wait, then goes ahead, and a queue that gives up at 4 hours exits 75', async (t) => {
  const slotRoot = mkdtempSync(path.join(os.tmpdir(), 'pack-gave-up-'));
  const slot = path.join(slotRoot, 'render-slot');
  const env: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: slot};
  delete env[HELD_ENV];
  const holder = spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/render-slot-holder.ts', 'forever'], {cwd: root, env, stdio: 'ignore'});
  t.after(() => {
    holder.kill('SIGKILL');
    rmSync(slotRoot, {recursive: true, force: true});
  });
  await waitFor(() => renderSlotHolder(slot)?.owner?.pid === holder.pid, () => 'the holder\'s slot');
  const run = packRun(t, 'bgc-give-way-limit', {slot, gateOpen: true});
  await run.queued(run.pack.pid);
  const product = run.slotJob('product');
  await run.queued(product.job.pid);
  const first = () => renderSlotQueue(slot)[0]?.pid;
  const packTicket = () => renderSlotQueue(slot).find((ticket) => ticket.pid === run.pack.pid)!;
  assert.equal(first(), product.job.pid, 'the pack cedes');
  await waitFor(() => slotHistory(slot, 0).some((event) => event.evento === 'cede' && event.pid === run.pack.pid), () => 'the cession in the history');
  // Two beats of its ticket after the clock moved: a whole round of the wait at 27 minutes, with room for a
  // slow machine before 30.
  run.clockAt(27);
  const {name} = packTicket();
  let beats = 0;
  let beat = statSync(path.join(queueDir(slot), name)).mtimeMs;
  await waitFor(() => {
    const now = statSync(path.join(queueDir(slot), name), {throwIfNoEntry: false})?.mtimeMs ?? beat;
    if (now !== beat) { beats += 1; beat = now; }
    return beats === 2;
  }, () => 'two rounds of the pack\'s wait');
  assert.equal(packTicket().cede, true, 'still ceding at 27 minutes');
  run.clockAt(31);
  await waitFor(() => first() === run.pack.pid, () => `the pack ahead of the product.\n${run.output().stdout}`);
  assert.equal(packTicket().name, name, 'in the same place');
  assert.match(run.output().stdout, /^render slot: this pack has waited 3[1-3] min for it and gave way to 1 product job; its ticket stops ceding for one window \(5 min, at least one file\)\.$/m);
  run.clockAt(241);
  assert.equal(await within(run.packExit, 'the pack to give up'), 75, run.output().stderr);
  const since = new Date(Number(name.split('-')[0])).toISOString();
  assert.match(run.output().stderr, /^Gave up after 240 minutes waiting for the render slot/m);
  assert.match(run.output().stderr, /This pack waited 24[1-3] min for the slot and gave way to 1 product job; run it again with --since /);
  assert.ok(run.output().stderr.includes(`--since ${since} to keep its place.`), run.output().stderr);
  assert.deepEqual(run.lines(), [], 'nothing rendered');
});

test('render:pack --since keeps the place of the first attempt, and its window covers the files a product waits through', async (t) => {
  const slotRoot = mkdtempSync(path.join(os.tmpdir(), 'pack-since-'));
  const slot = path.join(slotRoot, 'render-slot');
  const env: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: slot};
  delete env[HELD_ENV];
  const holder = spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/render-slot-holder.ts', 'forever'], {cwd: root, env, stdio: 'ignore'});
  t.after(() => {
    holder.kill('SIGKILL');
    rmSync(slotRoot, {recursive: true, force: true});
  });
  await waitFor(() => renderSlotHolder(slot)?.owner?.pid === holder.pid, () => 'the holder\'s slot');
  const since = Date.now() - 31 * 60_000;
  const run = packRun(t, 'bgc-give-way-since', {slot, gateOpen: true, args: ['--since', new Date(since).toISOString()]});
  // The product comes before this attempt of the pack, and after its first one.
  const product = run.slotJob('product');
  await run.queued(product.job.pid);
  await run.queued(run.pack.pid);
  assert.deepEqual(renderSlotQueue(slot).map((ticket) => [ticket.pid, ticket.cede]), [[run.pack.pid, false], [product.job.pid, false]]);
  assert.equal(renderSlotQueue(slot)[0]!.enqueuedAt, since);
  holder.kill('SIGTERM');
  assert.equal(await run.packExit, 0, run.output().stderr);
  assert.equal(await product.exited, 0);
  const order = [...run.outputs.map((output) => run.at(`export end ${output}`)), run.at('product ')];
  assert.ok(order[0]! >= 0 && order[0]! < order[1]! && order[1]! < order[2]!, `file 1, file 2, product:\n${run.lines().join('\n')}`);
  // The product judges the pack's ticket by its own boot: with the Mac's, up for less than 31 minutes, it dropped it.
  const productBoot = Number(run.lines()[order[2]!]!.split(' ')[1]);
  assert.ok(Math.abs(productBoot - Number(process.env.FAKE_BOOT_MS)) < 20_000, `the product booted at ${productBoot}, not at the test's ${process.env.FAKE_BOOT_MS}`);
  assert.equal(run.lines().filter((line) => line.startsWith('bundle ')).length, 1);
});

test('render:pack counts its wait from zero once it wrote a file', async (t) => {
  const run = packRun(t, 'bgc-give-way-count', {args: ['--since', new Date(Date.now() - 20 * 60_000).toISOString()]});
  await run.inFile1();
  const product = run.born(spawn(process.execPath, ['--import', 'tsx', 'tests/helpers/render-slot-holder.ts', 'forever', '60000'], {cwd: root, env: run.env, stdio: 'ignore'}));
  await run.queued(product.pid);
  run.openGate();
  await waitFor(() => renderSlotHolder(run.slotDir)?.owner?.pid === product.pid, () => 'the product\'s turn');
  await run.queued(run.pack.pid);
  run.clockAt(15);
  product.kill('SIGTERM');
  assert.equal(await run.packExit, 0, run.output().stderr);
  // 20 minutes before file 1, and 15 after it: with the count kept, it would have stopped ceding at 30.
  const {stdout} = run.output();
  assert.doesNotMatch(stdout, /stops ceding/);
  assert.match(stdout, /^render slot: taken after 2[0-3] min of waiting; this pack gave way to 0 product jobs\.$/m);
  assert.match(stdout, /^render slot: taken after 1[5-7] min of waiting; this pack gave way to 1 product job\.$/m);
});

test('render:pack refuses a --since that is no date before it takes the slot', async (t) => {
  const run = packRun(t, 'bgc-give-way-bad-since', {gateOpen: true, args: ['--since', 'yesterday']});
  assert.equal(await run.packExit, 1);
  assert.match(run.output().stderr, /^--since takes the ISO date and time of the first attempt/m);
  assert.deepEqual(slotHistory(run.slotDir, 0), []);
});
