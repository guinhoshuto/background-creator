import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {CEDE_ENV, HELD_ENV} from '../scripts/render-slot';
import {parseProcessList} from '../scripts/render-turn';

// Issue #37 (BGC-54): on 2026-12-21 a render that had exported its file and given the slot back stayed alive with its
// Chrome for 14 minutes, and the machine check held every other render back for it.
const root = fileURLToPath(new URL('../', import.meta.url));
// Two clocks: a cold start of node and tsx took 18 s at a load of 150, and says nothing about the exit. The exit counts
// from the browser's launch, far below the 120 s the fake browser lives.
const START_LIMIT_MS = 90_000;
const EXIT_LIMIT_MS = 20_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Alive and not a zombie.
const alive = (pid: number) => parseProcessList(execFileSync('ps', ['-Aww', '-o', 'pid=,ppid=,command='], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}))
  .some((p) => p.pid === pid && !p.command.includes('<defunct>'));

/**
 * The real scripts/render.ts on a fake disk, a slot of its own and a fake export (tests/helpers/fake-export.ts) that
 * leaves its browser and a timer open. Resolves when the process ends, or EXIT_LIMIT_MS after the browser's launch with
 * `code` null.
 */
const render = async (t: {after: (fn: () => void) => void}, extra: NodeJS.ProcessEnv = {}) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'render-exit-'));
  const log = path.join(scratch, 'log');
  const slotDir = path.join(scratch, 'render-slot');
  const output = path.join(scratch, 'clip.webm');
  // Named like Remotion's Chrome, so the process list shows it as one.
  const browser = path.join(scratch, 'chrome-headless-shell');
  symlinkSync('/bin/sleep', browser);
  writeFileSync(log, '');
  writeFileSync(path.join(scratch, 'free'), String(100 * 1024 ** 3));
  const env: NodeJS.ProcessEnv = {
    ...process.env, RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off',
    FAKE_FREE_FILE: path.join(scratch, 'free'), FAKE_EXPORT_LOG: log, FAKE_EXPORT_BROWSER: browser, ...extra,
  };
  // A slot this process held would be inherited: the child would not take its own.
  delete env[HELD_ENV];
  delete env[CEDE_ENV];
  const child = spawn(process.execPath, [
    '--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'), '--import', path.join(root, 'tests/helpers/fake-export.ts'),
    'scripts/render.ts', 'ParticleLoop', '--out', output,
  ], {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe']});
  const browserPid = () => Number(/^browser (\d+)$/m.exec(readFileSync(log, 'utf8'))?.[1]);
  t.after(() => {
    child.kill('SIGKILL');
    const pid = browserPid();
    if (pid > 1) { try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } }
    rmSync(scratch, {recursive: true, force: true});
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  let ended = false;
  const closed = new Promise<number | null>((resolve) => { child.on('close', (status) => { ended = true; resolve(status); }); });
  for (const started = Date.now(); !ended && !(browserPid() > 1) && Date.now() - started < START_LIMIT_MS;) await pause(50);
  const pid = browserPid();
  assert.ok(pid > 1, `the fake browser never started:\n${stdout}${stderr}`);
  let limit: NodeJS.Timeout | undefined;
  const code = await Promise.race([closed, new Promise<null>((resolve) => { limit = setTimeout(() => resolve(null), EXIT_LIMIT_MS); })]);
  clearTimeout(limit);
  return {code, stdout, stderr, pid, browserAlive: alive(pid), exported: existsSync(output), slotHeld: existsSync(slotDir)};
};

// Each case is a process of its own, most of it start-up: side by side.
describe('render ends by itself', {concurrency: true}, () => {
  test('render exits 0 once the file is out, though its browser never closes, and leaves no browser and no slot behind', async (t) => {
    const run = await render(t);
    assert.equal(run.code, 0, `exit code (null: still alive after ${EXIT_LIMIT_MS / 1000} s):\n${run.stdout}${run.stderr}`);
    assert.equal(run.exported, true);
    assert.equal(run.browserAlive, false, 'its browser is still alive');
    assert.equal(run.slotHeld, false, 'the slot is still held');
    assert.equal(run.stderr, '');
    assert.match(run.stdout, new RegExp(`^Killed the browser this run left open, before releasing the render slot: PID ${run.pid}\\.$`, 'm'));
  });

  test('a render that fails exits 1 with its message, and leaves no browser and no slot behind either', async (t) => {
    const run = await render(t, {FAKE_EXPORT_FAIL: 'The export broke halfway.'});
    assert.equal(run.code, 1, `exit code (null: still alive after ${EXIT_LIMIT_MS / 1000} s):\n${run.stdout}${run.stderr}`);
    assert.equal(run.stderr, 'The export broke halfway.\n');
    assert.equal(run.exported, false);
    assert.equal(run.browserAlive, false, 'its browser is still alive');
    assert.equal(run.slotHeld, false, 'the slot is still held');
  });
});
