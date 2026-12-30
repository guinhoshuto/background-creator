import {execFile, spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, closeSync, createReadStream, existsSync, openSync} from 'node:fs';
import {mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {freeBytes, gibibytes} from './disk';
import {projectRoot} from './export';
import {machineVerdict} from './machine-check';
import {deliveryVersion, existingManifestFile, parsePackManifest} from './pack-plan';
import {
  DEFAULT_ARCHIVE_ROOT, DEFAULT_REMOTE, archiveFreeBytesOn, archiveHasOn, archiveRefusal, archiveRootReadyOn, archiveTargetOf, archivedFileOn, copyToArchiveOn, decideShip, defaultShipStateFile, headLink, recordShipped, seedDryRunText, seedOf, parseLsjson, parseLsjsonTree, parsePs, shipPacks, signalReport, uploadArgs, watchEntryOf, zipPathOf, type ShipEffects, type ShipState,
} from './ship-plan';

const SHIP_HELP_TEXT = `usage: npm run ship:pack -- <name> [<name>...] [options]

Ships each pack in order: waits for the machine check, then render:pack --wait-disk (finished files are
skipped; below the disk floor it waits, up to 6 h per wait, and says so in its step log), validate:pack and zip:pack; uploads the zip to <remote>/packs/<name>/<sha8>/<name>-overlay-pack-v<N>.zip
with rclone, reads it back and compares name and size, then requests the public link (HEAD, following
redirects, 30 s for the whole chain) and records it only when the final answer is 200 with the zip's size.
The first failure, a failing link included, stops the chain and keeps every local file. Run it again to
resume: each step skips what is done, and a zip already on R2 with the same bytes is not uploaded twice.
When the version's zip is already on disk and zip:pack --check finds it up to date with the pack folder,
nothing is left to render: the machine wait, render:pack and zip:pack are skipped, and only validate:pack
runs before the upload, so a disk below the render's floor never holds it back. A finished file whose drawing
code changed after its render is never shipped: the check refuses it, zip or no zip, and render:pack stops
and names it (render it again, or keep it with render:pack --accept-stale, then run this again).

N is "version" in packs/<name>.json. A version already shipped, with nothing local left, is skipped; to
ship a changed pack, raise the version. The same version on R2 with other content is refused. A version
already on R2 with no record of it and nothing local is refused before any step, pointing at --record.
A raised version's render:pack is seeded (--seed) with the zip and .manifest.json that --delete-local
archived for the version shipped before, so only what changed renders; with the drive or a file missing it
renders everything, logging which seed it looked for and why it was not used. --dry-run names the seed and
render:pack's count of reused files.

Writes .cache/ship-pack/progress.log (one line per step and per wait) and one log per step in the checkout
it runs in, and the shipped links in the main checkout's .cache/ship-pack/state.json, from a worktree too,
so a record outlives the worktree that shipped; adds the run to ~/.claude/watch.json and, at the end,
calls the vault's fim_job.py when it is on this machine. A SIGTERM, SIGINT or SIGHUP from outside is
logged with the time, the parent and any kill, pkill or killall running then, with a ps snapshot beside
the log; the running step gets the same signal, and the run ends with 128 + the signal number.
Packs shipped before ship:pack existed are not in state.json.

Options:
  --delete-local     after a checked upload, archives the zip and out/packs/<name>/manifest.json (as
                     <name>-overlay-pack-v<N>.manifest.json) in <root>/<archiveFolder>/delivery/, checking
                     size and sha256, then deletes out/deliveries/<name>-overlay-pack-v<N>.zip and
                     out/packs/<name>/. "archiveFolder" in packs/<name>.json names the vault product note;
                     <root> is ${DEFAULT_ARCHIVE_ROOT}, or PACK_ARCHIVE_ROOT, and is never created.
                     Without either, the run is refused before any step; a failed archive keeps every
                     local file, and a re-run resumes.
  --record           records the version already on R2, with no render and no upload: for a record lost
                     with a removed worktree. Reads the R2 folder, streams the zip to hash it (its sha256
                     must start with its folder name) and checks the public link; writes only state.json.
  --remote <remote>  rclone remote and bucket (default ${DEFAULT_REMOTE})
  --dry-run          says which state.json it reads and what each pack would do, running nothing
  -h, --help         shows this help

Exit codes: 0 done, 1 a failure, 75 the render slot's queue gave up on render:pack after 4 h (nothing
failed: run it again to go on), 128 + the signal number after a signal.`;

// SHIP_PACK_LOG_DIR: the tests' own folder, so a test run never writes the real log and state.
const LOG_DIRECTORY = process.env.SHIP_PACK_LOG_DIR || path.join(projectRoot, '.cache', 'ship-pack');
const PROGRESS_LOG = path.join(LOG_DIRECTORY, 'progress.log');
const STATE_FILE = process.env.SHIP_PACK_LOG_DIR ? path.join(LOG_DIRECTORY, 'state.json') : defaultShipStateFile(projectRoot);
const rclone = () => process.env.RCLONE || 'rclone';
const fromRoot = (relative: string) => path.join(projectRoot, relative);

const stamp = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** The progress.log line format the vault's /gm reads: `=== <date> <message> free=<disk>`. */
const log = (message: string) => {
  console.log(message);
  const line = `=== ${stamp(new Date())} ${message} free=${gibibytes(freeBytes(projectRoot))}\n`;
  // Synchronous: lines stay in order, and a crash never loses the last one.
  appendFileSync(PROGRESS_LOG, line);
};

/** The step running now, which an outside signal reaches too: an orphaned render would keep the render slot. */
let running: ChildProcess | null = null;

const run = (command: string, args: string[], logFile: string) => new Promise<number>((resolve, reject) => {
  const fd = openSync(logFile, 'a');
  const child = spawn(command, args, {cwd: projectRoot, stdio: ['ignore', fd, fd]});
  running = child;
  child.on('error', (error) => {closeSync(fd); running = null; reject(error);});
  child.on('close', (code) => {closeSync(fd); running = null; resolve(code ?? 1);});
});

const capture = (command: string, args: string[]) => new Promise<{code: number; stdout: string; stderr: string}>((resolve) => {
  execFile(command, args, {cwd: projectRoot, maxBuffer: 16 * 1024 ** 2}, (error, stdout, stderr) => {
    const code = error ? Number((error as {code?: unknown}).code ?? 1) || 1 : 0;
    resolve({code, stdout, stderr});
  });
});

const sha256Of = (file: string) => new Promise<string>((resolve, reject) => {
  const hash = createHash('sha256');
  createReadStream(file).on('data', (chunk) => hash.update(chunk)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
});

/**
 * Puts this run in the watch band, its progress read from the render log of `pack`; called again before
 * each pack's render. The agent removes the entry once the result is checked.
 */
const watchRun = async (packs: string[], pack: string) => {
  const file = path.join(os.homedir(), '.claude', 'watch.json');
  if (!existsSync(file)) return;
  try {
    const data = JSON.parse(await readFile(file, 'utf8')) as {jobs?: {id: string}[]};
    const entry = watchEntryOf(packs, pack, {pid: process.pid, logDirectory: LOG_DIRECTORY, progressLog: PROGRESS_LOG});
    const jobs = [...(data.jobs ?? []).filter((job) => job.id !== entry.id), entry];
    // A temporary name of this process: other writers of watch.json (the vault's maquina_livre.py --esperar) use their own.
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify({...data, jobs}, null, 2)}\n`);
    await rename(temporary, file);
  } catch (error) {
    console.error(`watch.json not updated: ${error instanceof Error ? error.message : error}`);
  }
};

/** The vault's end of a detached job: the end line in progress.log, a line in today's note and a notification. */
const finish = async (code: number, reason?: string) => {
  const script = path.join(os.homedir(), 'obsidian', 'AI', 'scripts', 'fim_job.py');
  if (!existsSync(script)) return;
  await capture('python3', [script, '--tarefa', 'ship-pack', '--rc', String(code), '--log', PROGRESS_LOG, ...(reason ? ['--motivo', reason] : [])]);
};

const commandOf = (pid: number) => spawnSync('ps', ['-o', 'command=', '-p', String(pid)], {encoding: 'utf8'}).stdout?.trim() || '?';

/**
 * Logs an outside signal before the run ends (BGC-29). Synchronous ps first: the sender's shell may
 * end a moment later. The snapshot goes beside the log for a closer look.
 */
const watchSignals = (startParent: {pid: number; command: string}) => {
  const onSignal = async (signal: NodeJS.Signals) => {
    const ps = spawnSync('ps', ['-axo', 'pid=,ppid=,pgid=,command='], {encoding: 'utf8'}).stdout ?? '';
    const now = new Date();
    const report = signalReport({signal, pid: process.pid, ppid: process.ppid, startParent, rows: parsePs(ps), at: stamp(now)});
    const snapshot = path.join(LOG_DIRECTORY, `signal-${stamp(now).replace(/[ :]/g, '-')}.ps.txt`);
    try {
      appendFileSync(snapshot, ps);
    } catch {
      // The line in the log is what matters; a missing snapshot never hides it.
    }
    const shown = path.relative(projectRoot, snapshot);
    log(`${report}; ps snapshot ${shown.startsWith('..') ? snapshot : shown}`);
    running?.kill(signal);
    const code = 128 + os.constants.signals[signal];
    process.exitCode = code;
    await finish(code, report.replace(/^received /, ''));
    process.exit(code);
  };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.once(signal, (name) => void onSignal(name));
};

const effects: ShipEffects = {
  npm: (script, args, logName) => run('npm', ['run', '-s', script, '--', ...args], path.join(LOG_DIRECTORY, logName)),
  // Outside the slot only: the render waits for the slot in its queue; waiting for the whole machine here would
  // starve behind a holder that cedes its turn (a mutation chain) and never reach the queue.
  machine: () => machineVerdict(process.pid, undefined, {outsideSlot: true}),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  localSize: async (relative) => {
    try {
      return (await stat(fromRoot(relative))).size;
    } catch {
      return null;
    }
  },
  sha256: (relative) => sha256Of(fromRoot(relative)),
  remoteList: async (directory) => {
    const {code, stdout, stderr} = await capture(rclone(), ['lsjson', `${directory}/`]);
    // Exit 3 is rclone's "directory not found": an empty folder on R2.
    if (code === 3) return [];
    if (code !== 0) throw new Error(`rclone lsjson ${directory}/ failed (exit ${code}): ${stderr.trim()}`);
    return parseLsjson(stdout);
  },
  remoteTree: async (directory) => {
    const {code, stdout, stderr} = await capture(rclone(), ['lsjson', '-R', '--files-only', `${directory}/`]);
    if (code === 3) return [];
    if (code !== 0) throw new Error(`rclone lsjson -R ${directory}/ failed (exit ${code}): ${stderr.trim()}`);
    return parseLsjsonTree(stdout);
  },
  remoteSha256: async (key) => {
    // R2 keeps no sha256: --download streams the object through the hash, writing nothing to disk.
    const {code, stdout, stderr} = await capture(rclone(), ['hashsum', 'sha256', '--download', key]);
    const hash = /^([0-9a-f]{64})\s/.exec(stdout)?.[1];
    if (code !== 0 || hash === undefined) throw new Error(`rclone hashsum sha256 --download ${key} failed (exit ${code}): ${(stderr.trim() || stdout.trim()) || 'no hash in its answer'}`);
    return hash;
  },
  upload: async (relative, key) => {
    const code = await run(rclone(), uploadArgs(fromRoot(relative), key), path.join(LOG_DIRECTORY, 'rclone.log'));
    if (code !== 0) throw new Error(`rclone copyto failed (exit ${code}); see .cache/ship-pack/rclone.log.`);
  },
  publicHead: (url) => headLink(url),
  removeLocal: (relative) => rm(fromRoot(relative), {recursive: true, force: true}),
  archiveRootReady: archiveRootReadyOn,
  archivedFile: archivedFileOn,
  archiveHas: archiveHasOn,
  archiveFreeBytes: archiveFreeBytesOn,
  copyToArchive: (relative, absolute, expected, root) => copyToArchiveOn(fromRoot(relative), absolute, expected, root),
  readState: async () => (existsSync(STATE_FILE) ? JSON.parse(await readFile(STATE_FILE, 'utf8')) as ShipState : {}),
  writeState: async (state) => {
    // The main checkout's folder, which a run from a worktree may be the first to need; a temporary name of this
    // process, since runs from several checkouts share the file.
    await mkdir(path.dirname(STATE_FILE), {recursive: true});
    const temporary = `${STATE_FILE}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`);
    await rename(temporary, STATE_FILE);
  },
  now: () => new Date(),
  log,
  rendering: async () => {},
};

const main = async () => {
  const {values, positionals} = parseArgs({
    args: process.argv.slice(2), allowPositionals: true,
    options: {
      'delete-local': {type: 'boolean', default: false},
      remote: {type: 'string', default: DEFAULT_REMOTE},
      'dry-run': {type: 'boolean', default: false},
      record: {type: 'boolean', default: false},
      help: {type: 'boolean', short: 'h'},
    },
  });
  if (values.help) {console.log(SHIP_HELP_TEXT); return;}
  if (positionals.length === 0) throw new Error('Name at least one pack: npm run ship:pack -- <name> [<name>...]. Use --help.');
  if (new Set(positionals).size !== positionals.length) throw new Error('A pack is named twice.');
  if (positionals.some((name) => name.endsWith('.json'))) throw new Error('ship:pack takes pack names from packs/, not files: the name is part of the R2 key.');
  if (values.record && (values['dry-run'] || values['delete-local'])) {
    throw new Error('--record only reads R2 and writes the record of a version already there: run it without --dry-run and --delete-local.');
  }
  // Every name is checked before the first render: a typo in the third pack never waits for the first two.
  const toShip = await Promise.all(positionals.map(async (name) => {
    const manifest = parsePackManifest(JSON.parse(await readFile(existingManifestFile(name), 'utf8')));
    return {name: manifest.name, version: deliveryVersion(manifest), ...(manifest.archiveFolder === undefined ? {} : {archiveFolder: manifest.archiveFolder})};
  }));
  if (values.record) {
    await mkdir(LOG_DIRECTORY, {recursive: true});
    // In order, the first failure stopping the rest, like a ship; each line also lands in progress.log.
    for (const pack of toShip) await recordShipped(pack, values.remote, effects);
    console.log(`state: ${STATE_FILE}`);
    return;
  }
  const archiveRoot = process.env.PACK_ARCHIVE_ROOT || DEFAULT_ARCHIVE_ROOT;
  // Before any wait, render or upload, and in the dry run too.
  const refusal = values['delete-local'] ? await archiveRefusal(toShip, archiveRoot, effects) : null;
  if (refusal !== null) throw new Error(refusal);
  const packs = toShip.map((pack) => pack.name);
  await mkdir(LOG_DIRECTORY, {recursive: true});
  const state = await effects.readState();
  if (values['dry-run']) {
    // Which record it reads: from a worktree, the main checkout's.
    console.log(`state: ${STATE_FILE}`);
    // The run's own decision, so the dry run never promises a render the run would skip.
    for (const pack of toShip) {
      const {action, shipped} = await decideShip(pack, state, effects, values.remote);
      const before = shipped ? `v${shipped.version ?? '?'} shipped before (${shipped.url})` : 'not shipped yet';
      const target = archiveTargetOf(pack, archiveRoot);
      // The seed the run would pass, and render:pack's own count of what it reuses (its --dry-run takes no slot).
      const seed = action === 'build'
        ? `; ${await seedDryRunText(pack, await seedOf(pack, shipped, archiveRoot, effects), (args) => capture('npm', ['run', '-s', 'render:pack', '--', ...args]))}`
        : '';
      const then = values['delete-local'] ? `, archive the zip and its manifest as ${target.zip} and ${target.manifest}, and delete the local zip and pack folder` : '';
      console.log(`${pack.name} v${pack.version}: ${before}; ${{
        skip: 'would skip it: nothing local is left (raise "version" to ship a changed pack)',
        resume: `would check the local zip on R2 and its public link${then}`,
        zipped: `${zipPathOf(pack)} is up to date (zip:pack --check): would run validate:pack, then upload it to ${values.remote}/packs/${pack.name}/<sha8>/ and check its public link, with no render and no wait for the machine${then}`,
        build: `would run render:pack, validate:pack and zip:pack, then upload ${zipPathOf(pack)} to ${values.remote}/packs/${pack.name}/<sha8>/ and check its public link${then}${seed}`,
      }[action]}`);
    }
    return;
  }
  watchSignals({pid: process.ppid, command: commandOf(process.ppid)});
  effects.rendering = (pack) => watchRun(packs, pack);
  await watchRun(packs, packs[0]!);
  log(`start ship:pack ${packs.join(' ')}${values['delete-local'] ? ' --delete-local' : ''}`);
  const {code} = await shipPacks(toShip, {remote: values.remote, deleteLocal: values['delete-local'], archiveRoot}, effects);
  process.exitCode = code;
  await finish(code);
};

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
