// Runs a real script of scripts/ to its end for tests/render-exit.test.ts and tests/validate-alpha.test.ts: on a fake
// disk, a render slot of its own, a machine check that answers "free" and fakes that leave their browser and a timer
// open (tests/helpers/fake-browser.ts).
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MACHINE_CHECK_ENV} from '../../scripts/machine-check';
import {CEDE_ENV, HELD_ENV} from '../../scripts/render-slot';
import {parseProcessList} from '../../scripts/render-turn';

export const root = fileURLToPath(new URL('../../', import.meta.url));
// Two clocks: a cold start of node and tsx took 18 s at a load of 150, and says nothing about the exit. The exit counts
// from the last step the fakes noted, the browser's launch at the earliest, far below the 120 s the fake browser lives.
const START_LIMIT_MS = 90_000;
export const EXIT_LIMIT_MS = 20_000;
// tsx loads itself with module.register(), which Node 26 warns about on stderr at the first tick: not the script's output.
const NODE_ARGS = ['--disable-warning=DEP0205', '--import', 'tsx'];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type TestContext = {after: (fn: () => void) => void};

// Alive and not a zombie.
export const aliveAmong = (pids: readonly number[]) => parseProcessList(execFileSync('ps', ['-Aww', '-o', 'pid=,ppid=,command='], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}))
  .filter((p) => pids.includes(p.pid) && !p.command.includes('<defunct>')).map((p) => p.pid);

/** This process's environment for a child of the tests, plus `extra`. */
export const childEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  const env = {...process.env, ...extra};
  // A slot this process held would be inherited: the child would not take its own. With both colour variables set, node
  // warns about them on stderr, which the tests compare whole.
  for (const name of [HELD_ENV, CEDE_ENV, 'NO_COLOR', 'FORCE_COLOR']) delete env[name];
  return env;
};

export type ScriptCase = {
  /** Under scripts/, e.g. render.ts. */
  script: string;
  /** Under tests/helpers/, loaded before the script, after fake-disk.ts. */
  fakes: string[];
  /** The script's arguments; `scratch` is the run's own folder, removed at the end. */
  args: (scratch: string) => string[];
  env?: (scratch: string) => NodeJS.ProcessEnv;
  /** Free disk the run starts on (default 100 GiB). */
  freeBytes?: number;
  /** Removes what the run writes outside `scratch`, once the script is dead: before that, it could write it again. */
  clean?: () => void;
};

/** Starts the script, and returns once its first fake browser is up. */
export const startScript = async (t: TestContext, {script, fakes, args, env: extra, freeBytes = 100 * 1024 ** 3, clean}: ScriptCase) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'render-exit-'));
  const log = path.join(scratch, 'log');
  const slotDir = path.join(scratch, 'render-slot');
  // Named like Remotion's Chrome, so the process list shows it as one.
  const browser = path.join(scratch, 'chrome-headless-shell');
  symlinkSync('/bin/sleep', browser);
  writeFileSync(log, '');
  const setFree = (bytes: number) => writeFileSync(path.join(scratch, 'free'), String(bytes));
  setFree(freeBytes);
  const machineCheck = path.join(scratch, 'machine-check.py');
  writeFileSync(machineCheck, 'print(\'{"livre": true, "reasons": []}\')\n');
  const env = childEnv({
    RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off', [MACHINE_CHECK_ENV]: machineCheck,
    FAKE_FREE_FILE: path.join(scratch, 'free'), FAKE_EXPORT_LOG: log, FAKE_EXPORT_BROWSER: browser, ...extra?.(scratch),
  });
  const child = spawn(process.execPath, [
    ...NODE_ARGS, ...['fake-disk.ts', ...fakes].flatMap((file) => ['--import', path.join(root, 'tests/helpers', file)]),
    path.join('scripts', script), ...args(scratch),
  ], {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe']});
  const logged = () => readFileSync(log, 'utf8');
  const browsers = () => [...logged().matchAll(/^browser (\d+)$/gm)].map((match) => Number(match[1])).filter((pid) => pid > 1);
  t.after(() => {
    child.kill('SIGKILL');
    for (const pid of browsers()) { try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } }
    rmSync(scratch, {recursive: true, force: true});
    clean?.();
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  let code: number | null | undefined;
  // 'close', not 'exit': the output is all in by then.
  child.on('close', (status) => { code = status; });
  const output = () => `${stdout}${stderr}`;
  const until = async (what: string, holds: () => boolean, limitMs = START_LIMIT_MS) => {
    for (const started = Date.now(); !holds();) {
      assert.ok(code === undefined && Date.now() - started < limitMs, `${what}: not seen (exit ${code}).\n${output()}`);
      await pause(50);
    }
  };
  await until('the fake browser', () => browsers().length > 0 || code !== undefined);
  assert.ok(browsers().length > 0, `the fake browser never started:\n${output()}`);
  /** Waits for the end, or for EXIT_LIMIT_MS with nothing new in the log: `code` is then null. */
  const ended = async (limitMs = EXIT_LIMIT_MS) => {
    let seen = logged();
    for (let since = Date.now(); code === undefined && Date.now() - since < limitMs;) {
      await pause(50);
      const now = logged();
      if (now !== seen) { seen = now; since = Date.now(); }
    }
    return {
      code: code === undefined ? null : code, stdout, stderr, browsers: browsers(), browsersAlive: aliveAmong(browsers()),
      slotHeld: existsSync(slotDir), said: `exit code (null: still alive ${limitMs / 1000} s after its last step):\n${output()}`,
    };
  };
  return {scratch, slotDir, env, setFree, logged, browsers, until, ended, stdout: () => stdout, running: () => code === undefined};
};
