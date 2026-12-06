import assert from 'node:assert/strict';
import {spawn, type ChildProcess} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {parsePackManifest, planPack, realPackDeps, runPack, type PackRunEffects} from '../scripts/pack-plan';
import {productWaiting} from '../scripts/pack-slot';
import {CEDE_ENV, HELD_ENV, renderSlotHolder, renderSlotQueue, slotHistory, type QueueTicket} from '../scripts/render-slot';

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

const packRun = (t: TestContext, name: string, {gateOpen = false, held, slot}: {gateOpen?: boolean; held?: number; slot?: string} = {}) => {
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
  const gate = path.join(scratch, 'gate');
  if (gateOpen) writeFileSync(gate, '');
  const env: NodeJS.ProcessEnv = {
    ...process.env, RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off',
    FAKE_FREE_FILE: freeFile, FAKE_EXPORT_LOG: logFile, FAKE_EXPORT_GATE: gate,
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
    'scripts/pack.ts', manifestFile,
  ], {cwd: root, env: packEnv, stdio: ['ignore', 'pipe', 'pipe']}));
  let stdout = '';
  let stderr = '';
  pack.stdout!.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  pack.stderr!.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const packExit = exitOf(pack);
  const lines = () => readFileSync(logFile, 'utf8').split('\n').filter((line) => line !== '');
  const at = (prefix: string) => lines().findIndex((line) => line.startsWith(prefix));
  /** Another session's job under `render-slot run`: a product, or with `cede` a chain of the harness. */
  const slotJob = (label: string, cede = false) => {
    const append = `require('node:fs').appendFileSync(process.env.FAKE_EXPORT_LOG, '${label} ' + Date.now() + '\\n')`;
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
    pack, packExit, slotDir, packFolder, outputs, env, lines, at, slotJob, queued, born,
    openGate: () => writeFileSync(gate, ''),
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
    betweenFiles: async () => { calls.push('between'); },
    log: () => {},
  };
  await runPack({manifest: parsePackManifest(manifest), plan, fullPlan: plan, overwrite: false, deps: realPackDeps, effects, diskLabel: '.'});
  assert.deepEqual(calls, ['disk', 'disk', `export ${plan[0]!.output}`, 'between', 'disk', `export ${plan[1]!.output}`]);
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
  assert.match(said[0]!, new RegExp(`\\(pid ${product.job.pid},`));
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
