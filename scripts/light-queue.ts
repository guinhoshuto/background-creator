// The turn of a light mutation (HAR-817, 2026-12-26): one whose tests open no Chrome, render nothing and call no ffmpeg.
// It waits only for the other light mutations of the machine, one run at a time, never for the render slot, and it is
// judged in a copy of the checkout, .cache/mutate/run-<pid>: whatever holds the render slot meanwhile bundles src/ and
// loads scripts/ from the checkout, so a mutant there would go into its files. The checkout is only read.
import {execFileSync} from 'node:child_process';
import {constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {machineVerdict} from './machine-check';
import {HELD_ENV, RenderSlotError, withRenderSlot} from './render-slot';

// What a test file says when it may render, open Chrome or call ffmpeg: the tool, or a script or a helper that starts one.
// Measured on 2026-12-26 with a spy in the place of ffmpeg: it catches the 6 files that call it and the 5 that start pack.ts,
// stills.ts or validate-exports.ts. 127 of the 147 files were light, and the ones that import scripts/export.ts use only
// resolveExport and buildSidecar, which start nothing. A doubt waits for the render slot.
const HEAVY = /\bff(?:mpeg|probe)|\/process'|(?:pack|stills|render|proof|exports|qa-kit)\.ts|render-chain|script-exit|product-loop|openBrowser|renderMedia|renderStill|selectComposition|exportAsset|createBundle|runStills/;
export const isLight = (tests: readonly string[], root: string) =>
  tests.length > 0 && tests.every((test) => !HEAVY.test(readFileSync(path.join(root, test), 'utf8')));

/** The light mutations of every repo share this one; a private render slot (the tests) has a private one beside it. */
export const lightSlotDir = () => (process.env.RENDER_SLOT_DIR ? `${process.env.RENDER_SLOT_DIR}-light` : path.join(os.homedir(), '.cache', 'light-mutations'));

/** A copy that cannot judge: the caller goes to the render slot's queue and judges in the checkout. */
export class CopyError extends Error {}

/** The render slot asks the machine check of whoever takes it; this turn takes none, so it asks for memory, disk and the game. */
export const waitOutsideSlot = async ({pollMs = 30_000, limitMs = 30 * 60_000, verdict = () => machineVerdict(process.pid, undefined, {outsideSlot: true})} = {}) => {
  for (const started = Date.now(); ; await sleep(pollMs)) {
    const answer = verdict();
    if (answer === null || answer.free) return;
    const reasons = answer.reasons.join('; ');
    if (Date.now() - started >= limitMs) {
      throw new RenderSlotError('RENDER_SLOT_TIMEOUT', `The machine stayed busy for ${Math.round(limitMs / 60_000)} minutes: ${reasons}.`, 'No file was touched: run it again later.');
    }
    console.log(`Waiting for the machine: ${reasons}`);
  }
};

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};
const remove = (folder: string) => rmSync(folder, {recursive: true, force: true, maxRetries: 5});

const git = (...args: string[]) => execFileSync('git', ['--no-optional-locks', '-C', ...args], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore']});

/** The files the copy takes, as they are on the disk now: what git lists, tracked or not. */
const copiedFiles = function* (root: string) {
  for (const file of new Set(git(root, 'ls-files', '-coz', '--exclude-standard').split('\0'))) {
    // Not on the disk: deleted and not committed. A folder: another checkout inside this one.
    // Dependencies and output are never copied, even as links that .gitignore, with its slash, does not cover.
    if (file === '' || /^(?:node_modules|\.cache|out)(?:\/|$)/.test(file) || lstatSync(path.join(root, file), {throwIfNoEntry: false})?.isDirectory() !== false) continue;
    yield file;
  }
};

/**
 * Runs `judge` in a copy of `root` as it is on the disk now, uncommitted work included, and removes the copy however the
 * run ends. node_modules is a link, and nothing here installs into it.
 */
export const inCopy = async <T>(root: string, judge: (copy: string) => Promise<T>): Promise<T> => {
  const shelf = path.join(root, '.cache', 'mutate');
  const copy = path.join(shelf, `run-${process.pid}`);
  mkdirSync(shelf, {recursive: true});
  // A run cut by a SIGKILL leaves its copy: gone once the pid in its name is dead, or is this one's.
  for (const name of readdirSync(shelf)) {
    const pid = Number(/^run-(\d+)$/.exec(name)?.[1]);
    if (pid > 0 && (pid === process.pid || !alive(pid))) remove(path.join(shelf, name));
  }
  const removeCopy = () => remove(copy);
  process.once('exit', removeCopy);
  try {
    mkdirSync(copy);
    // A heavy mutation of this checkout, with the render slot in hand, backs a file up in this folder before it changes it:
    // a backup there, or one that came and went (the folder's time), means the copy may hold its mutant.
    const touched = () => statSync(shelf, {bigint: true}).mtimeNs;
    const before = touched();
    let files = 0;
    for (const file of copiedFiles(root)) {
      cpSync(path.join(root, file), path.join(copy, file), {recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE});
      files += 1;
    }
    const backup = readdirSync(shelf).find((name) => name.endsWith('.orig'));
    if (backup !== undefined || touched() !== before) {
      throw new CopyError(`Another mutation is changing this checkout, or died doing it (${path.join('.cache', 'mutate', backup ?? '')}).`);
    }
    // Its own repository: git run in the copy never writes the index of the checkout.
    git(copy, 'init', '-q', '--template=');
    git(copy, 'add', '-A');
    if (statSync(path.join(root, 'node_modules'), {throwIfNoEntry: false})) symlinkSync(path.join(root, 'node_modules'), path.join(copy, 'node_modules'));
    const dirty = git(root, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean).length;
    console.log(`Judging in a copy of ${git(root, 'rev-parse', '--short', 'HEAD').trim()} with ${dirty} uncommitted file(s), ${files} in all: ${path.relative(root, copy)}. An edit made from now on is not in it.`);
    return await judge(copy);
  } finally {
    removeCopy();
    process.off('exit', removeCopy);
  }
};

type Planned = {file: string; test: string};
/** A test or a mutated file that git ignores is only in the checkout, as the plan tests/signal-line.test.ts keeps in out/.scratch. */
const requireInCopy = (plan: readonly Planned[], has: (file: string) => boolean) => {
  const missing = plan.flatMap(({file, test}) => [test, file]).find((name) => !has(name));
  if (missing !== undefined) throw new CopyError(`${missing} is not in the copy, which takes what git lists outside node_modules/, .cache/ and out/.`);
};

/** Runs `judge` in a copy of `root`, at its turn among the light mutations of every repo of this machine. */
export const inLightTurn = async <T>(root: string, plan: readonly Planned[], judge: (copy: string) => Promise<T>) => {
  // Set by a git hook, they would send the git of the copy to the index of the checkout.
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete process.env[name];
  // Before the wait: a plan that only the checkout can judge waits in one queue, not in two.
  const copied = new Set(copiedFiles(root));
  requireInCopy(plan, (file) => copied.has(file));
  return withRenderSlot(async () => {
    // What a test starts waits for the render slot: this turn is no slot to inherit.
    delete process.env[HELD_ENV];
    await waitOutsideSlot();
    return inCopy(root, async (copy) => {
      // The wait can last hours: the copy has what was written during it, and lacks what git ignores by now.
      requireInCopy(plan, (file) => existsSync(path.join(copy, file)));
      if (!isLight(plan.map(({test}) => test), copy)) throw new CopyError('A test of this plan stopped being light during the wait.');
      return judge(copy);
    });
  }, {dir: lightSlotDir(), log: (message) => console.log(message.replaceAll('render slot', 'light mutations\' turn'))});
};
