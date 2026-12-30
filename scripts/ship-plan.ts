// The delivery chain of `npm run ship:pack`, apart from the script so tests run it with a fake rclone:
// render:pack, validate:pack and zip:pack, the upload to R2 under the zip's sha8, the check of key and
// size, the request of the public link, and the local cleanup only when asked. Every step is idempotent,
// so a stopped run resumes.
// The manifest's version names the zip (<pack>-overlay-pack-v<N>.zip) and says when a pack ships again.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {copyFile, mkdir, rename, rm, stat, statfs} from 'node:fs/promises';
import path from 'node:path';
import {zipFileName} from './pack-contents';
import {PACK_COUNTER_PATTERN} from './pack-plan';
import {EXIT_QUEUE_GAVE_UP} from './pack-slot';
import type {MachineVerdict} from './machine-check';

export const DEFAULT_REMOTE = 'cf-r2:etsy';
/** The public origin that serves the bucket's packs/ folder. */
export const PUBLIC_ORIGIN = 'https://cacare.co';
/** How long a busy machine waits between checks. */
export const MACHINE_WAIT_MS = 60_000;

/** A file on R2; `modTime` is rclone's ModTime, when the listing gives one. */
export type RemoteFile = {name: string; size: number; modTime?: string};

/** What one pack left on R2, kept in the state file so a later run knows it was shipped. */
export type ShippedPack = {version?: number; sha256: string; key: string; url: string; bytes: number; shippedAt: string};
export type ShipState = Record<string, ShippedPack>;

/** `git rev-parse --git-common-dir` of a checkout, absolute, or null outside git. */
export const gitCommonDirOf = (checkout: string): string | null => {
  const answer = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {cwd: checkout, encoding: 'utf8'});
  return answer.status === 0 && answer.stdout.trim() !== '' ? answer.stdout.trim() : null;
};

/**
 * ship:pack's record of shipped packs: the main checkout's .cache/ship-pack/state.json, from a worktree too, since a
 * worktree's .cache goes away with it. Checkered Backgrounds v1 and v2 were shipped from worktrees on 2026-11-09 and
 * 2026-11-10, and on 2026-11-28 neither record was left, both zips on R2 and the v2 link in a sold guide.
 * `gitCommonDir` is the checkout's `git rev-parse --git-common-dir`: a main checkout's `.git` names its folder; anything
 * else (null outside git, a bare layout) keeps the checkout's own.
 */
export const shipStateFileOf = (checkout: string, gitCommonDir: string | null) =>
  path.join(gitCommonDir !== null && path.basename(gitCommonDir) === '.git' ? path.dirname(gitCommonDir) : checkout, '.cache', 'ship-pack', 'state.json');

/** The state file ship:pack and listing:page use by default from a checkout: its main checkout's. */
export const defaultShipStateFile = (checkout: string) => shipStateFileOf(checkout, gitCommonDirOf(checkout));

/** A pack to ship: its name, the version its manifest asks for and its product folder on the archive drive. */
export type PackToShip = {name: string; version: number; archiveFolder?: string};

/**
 * Where --delete-local keeps each shipped version before deleting it: the product folders the vault's arquivar.py
 * uses. PACK_ARCHIVE_ROOT overrides it (tests use a temporary folder).
 */
export const DEFAULT_ARCHIVE_ROOT = '/Volumes/Sandisk/Projects/Cacare.co';
/** Free space an archive copy leaves on the drive, above the file itself. */
export const ARCHIVE_MARGIN_BYTES = 1024 ** 3;

export type ShipEffects = {
  /** Runs `npm run -s <script> -- <args>`, its output in the named log; resolves with the exit code. */
  npm: (script: string, args: string[], logName: string) => Promise<number>;
  machine: () => MachineVerdict | null;
  sleep: (ms: number) => Promise<void>;
  /** Bytes of a local file or folder entry, null when it does not exist. */
  localSize: (relative: string) => Promise<number | null>;
  sha256: (relative: string) => Promise<string>;
  /** The files directly under a remote folder (none when it does not exist). */
  remoteList: (directory: string) => Promise<RemoteFile[]>;
  /** Every file under a remote folder, at any depth, `name` being its path inside it (none when it does not exist). */
  remoteTree: (directory: string) => Promise<RemoteFile[]>;
  /** The sha256 of a file on R2, read by streaming it (R2 keeps none); nothing is written. */
  remoteSha256: (key: string) => Promise<string>;
  upload: (relative: string, key: string) => Promise<void>;
  /** HEAD of the public link, following redirects: what a buyer reaches, which the R2 read-back cannot see. */
  publicHead: (url: string) => Promise<LinkAnswer>;
  removeLocal: (relative: string) => Promise<void>;
  /** Whether the archive root exists as a folder; it is never created (a missing drive would become a local folder). */
  archiveRootReady: (root: string) => Promise<boolean>;
  /** Size and sha256 of a file already in the archive, null when there is none. */
  archivedFile: (absolute: string) => Promise<{bytes: number; sha256: string} | null>;
  /** Whether a file is in the archive, without reading it (the seed lookup must not hash a zip on the drive). */
  archiveHas: (absolute: string) => Promise<boolean>;
  /** Free bytes on the archive root's volume. */
  archiveFreeBytes: (root: string) => Promise<number>;
  /** Copies a local file into the archive through a temporary name, checks size and sha256 of the copy, then renames it. */
  copyToArchive: (relative: string, absolute: string, expected: {bytes: number; sha256: string}, root: string) => Promise<void>;
  readState: () => Promise<ShipState>;
  writeState: (state: ShipState) => Promise<void>;
  now: () => Date;
  log: (message: string) => void;
  /** Called before a pack's render:pack, so the watch band reads that pack's render log. */
  rendering: (pack: string) => Promise<void>;
};

export type ShipOptions = {remote: string; deleteLocal: boolean; archiveRoot?: string};

export class ShipError extends Error {}

/** An archive failure that a re-run with --delete-local cannot get past: its message already names the way out. */
class ArchiveBlockedError extends ShipError {}

/** The render slot's queue gave up on render:pack: nothing failed, and the run exits with render:pack's own code. */
class QueueGaveUpError extends ShipError {}

export const zipPathOf = ({name, version}: PackToShip) => path.posix.join('out', 'deliveries', zipFileName(name, version));
export const packFolderOf = (pack: string) => path.posix.join('out', 'packs', pack);
export const remoteDirectoryOf = (remote: string, pack: string, sha256: string) => `${remote}/packs/${pack}/${sha256.slice(0, 8)}`;
export const publicUrlOf = ({name, version}: PackToShip, sha256: string) =>
  `${PUBLIC_ORIGIN}/packs/${name}/${sha256.slice(0, 8)}/${zipFileName(name, version)}`;

/**
 * What a run does with one pack, the same answer for the run and for --dry-run:
 * - skip: this version was shipped and nothing local is left;
 * - resume: the local zip is the one this version shipped, so only the R2 check and the cleanup are left;
 * - zipped: the version's zip is on disk and `zip:pack --check` finds it up to date with the pack folder and the
 *   plan, so render:pack and zip:pack would only skip: validate:pack, then the upload, with no wait for the machine;
 * - build: anything else, including a version above the one shipped (or a record from before versions).
 * A version below the one shipped is refused: the manifest went back, and its zip name would repeat an old one.
 * A version already on R2 with no record of it and nothing local is refused too, pointing at --record: building it
 * again would render the whole pack, for hours, only for the upload to find its zip there.
 */
export type ShipDecision = {action: 'skip' | 'resume' | 'zipped' | 'build'; shipped?: ShippedPack};

/** The log of the `zip:pack --check` that tells zipped from build, apart from the zip step's own log. */
export const zipCheckLogName = (pack: string) => `${pack}-zip-pack-check.log`;

/** This version's zip on R2: one `<sha8>/<pack>-overlay-pack-v<N>.zip` per upload under `<remote>/packs/<pack>/`. */
const versionOnR2 = async (pack: PackToShip, remote: string, effects: Pick<ShipEffects, 'remoteTree'>) => {
  const name = zipFileName(pack.name, pack.version);
  return (await effects.remoteTree(`${remote}/packs/${pack.name}`)).filter((file) => file.name.split('/').length === 2 && file.name.endsWith(`/${name}`));
};

export const decideShip = async (pack: PackToShip, state: ShipState, effects: Pick<ShipEffects, 'localSize' | 'sha256' | 'npm' | 'remoteTree'>, remote: string): Promise<ShipDecision> => {
  const shipped = state[pack.name];
  if (shipped?.version !== undefined && pack.version < shipped.version) {
    throw new ShipError(`${pack.name}: v${shipped.version} was shipped (${shipped.url}) and packs/${pack.name}.json says v${pack.version}; set "version" to ${shipped.version + 1} for a new delivery.`);
  }
  const zip = zipPathOf(pack);
  const zipBytes = await effects.localSize(zip);
  const nothingLocal = async () => zipBytes === null && await effects.localSize(packFolderOf(pack.name)) === null;
  if (shipped !== undefined && shipped.version === pack.version) {
    if (await nothingLocal()) return {action: 'skip', shipped};
    if (zipBytes !== null && await effects.sha256(zip) === shipped.sha256) return {action: 'resume', shipped};
  } else if (await nothingLocal()) {
    const onR2 = await versionOnR2(pack, remote, effects);
    if (onR2.length > 0) {
      throw new ShipError(`${pack.name}: v${pack.version} is already on R2 (${onR2.map((file) => `${remote}/packs/${pack.name}/${file.name}`).join(', ')}), but state.json has no record of it and nothing of it is left here (shipped from a worktree whose .cache went away?); building it again would render the whole pack only to find it there. Record it, with no render and no upload: npm run ship:pack -- ${pack.name} --record; or raise "version" in packs/${pack.name}.json for a new delivery.`);
    }
  }
  const record = shipped ? {shipped} : {};
  // Exit 0 only when every planned file is there with the plan's props hash, none drawn by other code than the
  // checkout's (BGC-69), and the zip holds exactly them. The check takes neither the render slot nor the disk floor:
  // on 2026-11-25 a zip ready at 22:04 still waited at 23:19 for the render's floor before an upload that only needs
  // the network (BGC-46).
  if (zipBytes !== null && await effects.npm('zip:pack', [pack.name, '--check'], zipCheckLogName(pack.name)) === 0) {
    return {action: 'zipped', ...record};
  }
  return {action: 'build', ...record};
};

/** The files of an `rclone lsjson` answer, folders left out. */
export const parseLsjson = (text: string): RemoteFile[] =>
  (JSON.parse(text) as {Name: string; Size: number; IsDir: boolean}[]).filter((entry) => !entry.IsDir).map((entry) => ({name: entry.Name, size: entry.Size}));

/** The files of an `rclone lsjson -R --files-only` answer, each named by its path inside the listed folder, with its ModTime. */
export const parseLsjsonTree = (text: string): RemoteFile[] =>
  (JSON.parse(text) as {Path: string; Size: number; ModTime?: string; IsDir: boolean}[]).filter((entry) => !entry.IsDir)
    .map((entry) => ({name: entry.Path, size: entry.Size, ...(typeof entry.ModTime === 'string' ? {modTime: entry.ModTime} : {})}));

/** The upload: copyto names the key exactly, and the bucket check needs a permission the token lacks. */
export const uploadArgs = (file: string, key: string) => ['copyto', '--s3-no-check-bucket', file, key];

/** Waits while the machine check says another render, the game, memory, swap or disk is in the way. */
export const waitForMachine = async (effects: ShipEffects, pack: string) => {
  let last = '';
  for (;;) {
    const verdict = effects.machine();
    if (verdict === null || verdict.free) return;
    const reasons = verdict.reasons.join('; ');
    // Each new reason goes to the log once; the same wait repeated every minute would bury the rest.
    if (reasons !== last) effects.log(`waiting before ${pack}: ${reasons}`);
    last = reasons;
    await effects.sleep(MACHINE_WAIT_MS);
  }
};

/** The log of one step, in .cache/ship-pack/: `<pack>-render-pack.log` holds the render's `[n/m]`. */
export const stepLogName = (pack: string, script: string) => `${pack}-${script.replace(':', '-')}.log`;

/** One job of ~/.claude/watch.json, in the shape the watch band reads. */
export type WatchEntry = {
  id: string; label: string; pid: number; cmd: string; log: string;
  progress: {dir: string; prefix: string; suffix: string; pattern: string};
};

/**
 * The run's entry in the watch band, its progress read from the render log of the pack being rendered:
 * the newest `<pack>…-render-pack.log` in the log folder, its last `[n/m]`.
 */
export const watchEntryOf = (packs: readonly string[], pack: string, {pid, logDirectory, progressLog}: {pid: number; logDirectory: string; progressLog: string}): WatchEntry => {
  const renderLog = stepLogName(pack, 'render:pack');
  return {
    id: `ship-pack-${packs.join('-')}`,
    // The pack being rendered: the band shows the render's [n/m] without a name (the prefix is all of it).
    label: `ship:pack ${pack}${packs.length > 1 ? ` (${packs.indexOf(pack) + 1}/${packs.length} packs)` : ''}`,
    pid,
    // The band checks that the pid still runs this script, so a reused pid never reads as running.
    cmd: 'ship-pack.ts',
    log: progressLog,
    progress: {dir: logDirectory, prefix: pack, suffix: renderLog.slice(pack.length), pattern: PACK_COUNTER_PATTERN},
  };
};

const step = async (effects: ShipEffects, pack: string, script: string, args: string[] = []) => {
  const logName = stepLogName(pack, script);
  const code = await effects.npm(script, [pack, ...args], logName);
  if (code === EXIT_QUEUE_GAVE_UP) {
    throw new QueueGaveUpError(`${script} ${pack}: the render slot's queue gave up (exit ${code}); nothing failed, run ship:pack again to go on. See .cache/ship-pack/${logName}.`);
  }
  if (code !== 0) throw new ShipError(`${script} ${pack} failed (exit ${code}); see .cache/ship-pack/${logName}.`);
};

/**
 * Uploads unless the key already holds these bytes; refuses a folder that holds anything else, and a
 * version already on R2 under another sha8: same version, other content means the version was not raised.
 */
const uploadChecked = async (effects: ShipEffects, {pack, zip, sha256, bytes, remote}: {pack: PackToShip; zip: string; sha256: string; bytes: number; remote: string}) => {
  const directory = remoteDirectoryOf(remote, pack.name, sha256);
  const name = zipFileName(pack.name, pack.version);
  const key = `${directory}/${name}`;
  const sha8 = sha256.slice(0, 8);
  const elsewhere = (await effects.remoteTree(`${remote}/packs/${pack.name}`))
    .filter((file) => file.name.endsWith(`/${name}`) && file.name !== `${sha8}/${name}`);
  if (elsewhere.length > 0) {
    throw new ShipError(`${name} is already on R2 with other content (${elsewhere.map((file) => `${remote}/packs/${pack.name}/${file.name}`).join(', ')}); nothing was uploaded. Raise "version" in packs/${pack.name}.json for a new delivery.`);
  }
  const before = await effects.remoteList(directory);
  if (before.some((file) => file.name === name && file.size === bytes) && before.length === 1) {
    effects.log(`${pack.name}: ${key} already holds these ${bytes} B, no upload`);
    return key;
  }
  if (before.length > 0) {
    throw new ShipError(`${directory}/ already holds ${before.map((file) => `${file.name} (${file.size} B)`).join(', ')}; nothing was uploaded. Look at it before shipping again.`);
  }
  effects.log(`${pack.name}: uploading ${bytes} B to ${key}`);
  await effects.upload(zip, key);
  const after = await effects.remoteList(directory);
  const uploaded = after.find((file) => file.name === name);
  if (!uploaded) throw new ShipError(`${key} is missing after the upload; the local files were kept.`);
  if (uploaded.size !== bytes) throw new ShipError(`${key} has ${uploaded.size} B on R2 and ${bytes} B here; the local files were kept.`);
  if (after.length !== 1) throw new ShipError(`${directory}/ holds more than the zip after the upload; the local files were kept.`);
  effects.log(`${pack.name}: uploaded and checked ${key} (${bytes} B)`);
  return key;
};

/** How long the whole chain of a link may take, every redirect included, not each hop. */
export const LINK_TIMEOUT_MS = 30_000;
export const MAX_LINK_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** The redirects followed, then the last status and raw content-length; `failure` says why there is no final answer. */
export type LinkAnswer = {redirects: {status: number; location: string}[]; status: number | null; length: string | null; failure?: string};

/** Requests a link as a buyer's browser reaches it, through the zone's rules, which the R2 API never crosses. Never throws. */
export const headLink = async (url: string, timeoutMs = LINK_TIMEOUT_MS): Promise<LinkAnswer> => {
  const signal = AbortSignal.timeout(timeoutMs);
  const redirects: LinkAnswer['redirects'] = [];
  let current = url;
  try {
    for (;;) {
      // Manual, to see each Location; identity, so the length is the file's, not a compressed copy's.
      const response = await fetch(current, {method: 'HEAD', redirect: 'manual', signal, headers: {'accept-encoding': 'identity'}});
      const {status} = response;
      const length = response.headers.get('content-length');
      const location = response.headers.get('location');
      if (!REDIRECT_STATUSES.has(status) || location === null) return {redirects, status, length};
      redirects.push({status, location});
      if (redirects.length > MAX_LINK_REDIRECTS) return {redirects, status, length, failure: `stopped after ${MAX_LINK_REDIRECTS} redirects`};
      current = new URL(location, current).href;
    }
  } catch (error) {
    if (signal.aborted) return {redirects, status: null, length: null, failure: `no answer within ${timeoutMs} ms`};
    const {message, cause} = error as Error & {cause?: {message?: string}};
    // fetch's own message is only "fetch failed"; the cause names the refusal. A host with several addresses leaves it empty.
    return {redirects, status: null, length: null, failure: (cause?.message || message).replace(/\s+/g, ' ').trim()};
  }
};

/** `301 -> https://www.x/y -> 404`: each redirect, then the failure or the final status. */
export const linkChain = ({redirects, status, failure}: LinkAnswer) =>
  [...redirects.map((hop) => `${hop.status} -> ${hop.location}`), String(failure ?? status)].join(' -> ');

/** The one line that says why a link does not serve the zip, or null when it does: 200 or 206 with its exact size. */
export const linkProblem = (url: string, answer: LinkAnswer, bytes: number): string | null => {
  const {status, length} = answer;
  if ((status === 200 || status === 206) && length === String(bytes)) return null;
  return `${url} does not serve the zip: ${linkChain(answer)}; final status ${status ?? 'none'}, content-length ${length ?? 'none'}, expected 200 with ${bytes} B; state.json was not updated and the local files were kept.`;
};

/** The archive folder of a pack and its two files: the delivery zip and the pack folder's manifest.json beside it. */
export const archiveTargetOf = (pack: PackToShip, root: string) => {
  const directory = path.join(root, pack.archiveFolder ?? '', 'delivery');
  const zip = zipFileName(pack.name, pack.version);
  return {directory, zip: path.join(directory, zip), manifest: path.join(directory, zip.replace(/\.zip$/, '.manifest.json'))};
};

export const ARCHIVE_WAY_OUT = 'or run without --delete-local';

/** The seed of a build: the archived zip of the version shipped before, or why there is none. */
export type SeedChoice = {zip: string} | {zip: null; reason: string};

/**
 * Where a new version's render:pack copies its unchanged files from: the zip (and the .manifest.json beside it)
 * that --delete-local archived for the version recorded as shipped, when that version is below the one being
 * shipped. Never fails: a missing drive or file only means a render without a seed, and the root is never created.
 */
export const seedOf = async (pack: PackToShip, shipped: ShippedPack | undefined, root: string, effects: Pick<ShipEffects, 'archiveRootReady' | 'archiveHas'>): Promise<SeedChoice> => {
  const before = shipped?.version;
  if (shipped === undefined) return {zip: null, reason: 'no version shipped before'};
  if (before === undefined) return {zip: null, reason: 'the shipped record predates versions, so no archived version is known'};
  if (before >= pack.version) return {zip: null, reason: `v${before} is the version being shipped, not an earlier one`};
  if (pack.archiveFolder === undefined) return {zip: null, reason: `looked for the archived v${before}, but packs/${pack.name}.json has no "archiveFolder"`};
  const target = archiveTargetOf({...pack, version: before}, root);
  if (!await effects.archiveRootReady(root)) return {zip: null, reason: `looked for ${target.zip}, but ${root} is not there (the drive is not mounted?)`};
  const missing: string[] = [];
  for (const file of [target.zip, target.manifest]) if (!await effects.archiveHas(file)) missing.push(path.basename(file));
  if (missing.length > 0) return {zip: null, reason: `looked for ${target.zip}, but ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not in ${target.directory}`};
  return {zip: target.zip};
};

/** The log line of a build's seed, which the run and --dry-run share. */
export const seedLogText = (seed: SeedChoice) => (seed.zip === null ? `render:pack without a seed: ${seed.reason}` : `render:pack seeded from ${seed.zip}`);

/** The reuse count that `render:pack --dry-run --seed` prints: `2 files reused, 1 to render`, or null. */
export const seedSummaryOf = (output: string) => /^seed .+: (\d+ files? reused, \d+ to render.*)$/m.exec(output)?.[1] ?? null;

/** What --dry-run says about a build's seed, with the reuse count from `render:pack --dry-run --seed <zip>`. */
export const seedDryRunText = async (pack: PackToShip, seed: SeedChoice, renderDryRun: (args: string[]) => Promise<{code: number; stdout: string; stderr: string}>) => {
  if (seed.zip === null) return `would run ${seedLogText(seed)}`;
  const {code, stdout, stderr} = await renderDryRun([pack.name, '--dry-run', '--seed', seed.zip]);
  const summary = code === 0 ? seedSummaryOf(stdout) : null;
  if (summary !== null) return `would run ${seedLogText(seed)}: ${summary}`;
  const why = (stderr.trim() || stdout.trim()).split('\n').at(-1) ?? '';
  return `would run ${seedLogText(seed)}, but render:pack --dry-run --seed gave no reuse count (exit ${code}${why === '' ? '' : `: ${why}`})`;
};

/**
 * Why --delete-local cannot archive these packs, or null. Checked for the whole run before any wait, render or
 * upload, and by --dry-run.
 */
export const archiveRefusal = async (packs: readonly PackToShip[], root: string, effects: Pick<ShipEffects, 'archiveRootReady'>): Promise<string | null> => {
  const missing = packs.filter((pack) => pack.archiveFolder === undefined).map((pack) => pack.name);
  if (missing.length > 0) {
    return `--delete-local archives each zip and its manifest before deleting them, and ${missing.map((name) => `packs/${name}.json`).join(', ')} ${missing.length > 1 ? 'have' : 'has'} no "archiveFolder": add "archiveFolder": "<product>" naming the vault product note (the folder under ${root}/), ${ARCHIVE_WAY_OUT}.`;
  }
  if (!await effects.archiveRootReady(root)) {
    return `--delete-local archives each zip and its manifest under ${root}, which is not there (the drive is not mounted?); it is never created. Mount the drive, set PACK_ARCHIVE_ROOT to an existing folder, ${ARCHIVE_WAY_OUT}.`;
  }
  return null;
};

/**
 * Copies the shipped zip and its manifest.json into the archive. A file already there with the same bytes counts as
 * archived; other content there is never overwritten. Throws ShipError, and the caller keeps every local file.
 */
const archivePack = async (pack: PackToShip, root: string, effects: ShipEffects, zip: {relative: string; bytes: number; sha256: string}) => {
  const refusal = await archiveRefusal([pack], root, effects);
  if (refusal !== null) throw new ShipError(refusal);
  const target = archiveTargetOf(pack, root);
  const manifest = path.posix.join(packFolderOf(pack.name), 'manifest.json');
  const manifestBytes = await effects.localSize(manifest);
  if (manifestBytes === null) throw new ArchiveBlockedError(`archive failed: ${manifest} is missing, so the shipped version cannot be archived with its props hashes, and --delete-local stops here on every run. The upload is recorded and the local zip and pack folder were kept: run ship:pack without --delete-local, which keeps them.`);
  const files = [
    {relative: zip.relative, absolute: target.zip, bytes: zip.bytes, sha256: zip.sha256},
    {relative: manifest, absolute: target.manifest, bytes: manifestBytes, sha256: await effects.sha256(manifest)},
  ];
  for (const file of files) {
    const there = await effects.archivedFile(file.absolute);
    if (there !== null && there.bytes === file.bytes && there.sha256 === file.sha256) continue;
    if (there !== null) {
      throw new ShipError(`${file.absolute} already holds other content (${there.bytes} B, sha256 ${there.sha256.slice(0, 8)}) than ${file.relative} (${file.bytes} B, sha256 ${file.sha256.slice(0, 8)}); it is never overwritten. Look at it, move it away, then run ship:pack again.`);
    }
    const free = await effects.archiveFreeBytes(root);
    if (free < file.bytes + ARCHIVE_MARGIN_BYTES) {
      throw new ShipError(`${root} has ${gibibytesOf(free)} free, and archiving ${file.relative} (${gibibytesOf(file.bytes)}) needs ${gibibytesOf(file.bytes + ARCHIVE_MARGIN_BYTES)} (1 GiB to spare). Free space on the drive, then run ship:pack again.`);
    }
    await effects.copyToArchive(file.relative, file.absolute, {bytes: file.bytes, sha256: file.sha256}, root);
  }
  effects.log(`${pack.name}: archived ${target.zip} and ${target.manifest}`);
};

const gibibytesOf = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;

/** What an archive failure adds: the upload is recorded, so a re-run resumes from the R2 check. */
const ARCHIVE_RESUME = 'the upload is recorded and the local zip and pack folder were kept: run ship:pack again with --delete-local to check R2, archive and delete.';

/** One pack, every step. Throws ShipError at the first failure, before any local file is removed. */
export const shipPack = async (pack: PackToShip, options: ShipOptions, effects: ShipEffects) => {
  const zip = zipPathOf(pack);
  const folder = packFolderOf(pack.name);
  const {action, shipped} = await decideShip(pack, await effects.readState(), effects, options.remote);
  if (action === 'skip') {
    effects.log(`${pack.name}: v${pack.version} already shipped (${shipped!.url}) and nothing local is left; skipped`);
    return shipped!;
  }
  if (action === 'resume') {
    effects.log(`${pack.name}: the local zip is the one shipped at ${shipped!.url}; checking R2`);
  } else if (action === 'zipped') {
    // The machine check guards the render; validate:pack takes no slot and no floor, and the upload needs only the network.
    effects.log(`${pack.name}: ${zip} is up to date with ${folder} (zip:pack --check); nothing to render, no wait for the machine`);
    effects.log(`${pack.name}: validate:pack`);
    await step(effects, pack.name, 'validate:pack');
  } else {
    await waitForMachine(effects, pack.name);
    // The version shipped before, archived by --delete-local, so only what changed renders (#29). Looked up after
    // the wait for the machine, which can last hours, so a drive unmounted meanwhile is seen here, not by render:pack.
    const seed = await seedOf(pack, shipped, options.archiveRoot ?? DEFAULT_ARCHIVE_ROOT, effects);
    effects.log(`${pack.name}: render:pack (v${pack.version})`);
    effects.log(`${pack.name}: ${seedLogText(seed)}`);
    await effects.rendering(pack.name);
    // A chain runs unattended: a dip in free space waits for the disk instead of stopping it (BGC-41).
    await step(effects, pack.name, 'render:pack', ['--wait-disk', ...(seed.zip === null ? [] : ['--seed', seed.zip])]);
    effects.log(`${pack.name}: validate:pack`);
    await step(effects, pack.name, 'validate:pack');
    effects.log(`${pack.name}: zip:pack`);
    await step(effects, pack.name, 'zip:pack');
  }
  const bytes = await effects.localSize(zip);
  if (bytes === null) throw new ShipError(`${zip} is missing after zip:pack.`);
  const sha256 = await effects.sha256(zip);
  const key = await uploadChecked(effects, {pack, zip, sha256, bytes, remote: options.remote});
  const url = publicUrlOf(pack, sha256);
  const answer = await effects.publicHead(url);
  // Before the record is written: a failure leaves state.json as it was, so a zone-wide outage never erases a sold link.
  const problem = linkProblem(url, answer, bytes);
  if (problem !== null) throw new ShipError(problem);
  effects.log(`${pack.name}: public link answers ${linkChain(answer)} with ${bytes} B`);
  const record: ShippedPack = {version: pack.version, sha256, key, url, bytes, shippedAt: effects.now().toISOString()};
  await effects.writeState({...await effects.readState(), [pack.name]: record});
  effects.log(`${pack.name}: shipped ${record.url}`);
  if (options.deleteLocal) {
    try {
      await archivePack(pack, options.archiveRoot ?? DEFAULT_ARCHIVE_ROOT, effects, {relative: zip, bytes, sha256});
    } catch (error) {
      if (error instanceof ArchiveBlockedError) throw error;
      throw new ShipError(`archive failed: ${error instanceof Error ? error.message : String(error)} ${ARCHIVE_RESUME}`);
    }
    await effects.removeLocal(zip);
    await effects.removeLocal(folder);
    effects.log(`${pack.name}: deleted ${zip} and ${folder}`);
  }
  return record;
};

/**
 * Every pack in order; the first failure stops the chain, and later packs are not started. Code 75 when it stopped
 * because the render slot's queue gave up, so a launcher can tell it from a failure.
 */
export const shipPacks = async (packs: readonly PackToShip[], options: ShipOptions, effects: ShipEffects): Promise<{code: 0 | 1 | typeof EXIT_QUEUE_GAVE_UP; shipped: ShippedPack[]}> => {
  const shipped: ShippedPack[] = [];
  // Up front: a pack that could not be archived would otherwise fail only after its render and upload.
  const refusal = options.deleteLocal ? await archiveRefusal(packs, options.archiveRoot ?? DEFAULT_ARCHIVE_ROOT, effects) : null;
  if (refusal !== null) {
    effects.log(`FAILED before any step: ${refusal}`);
    return {code: 1, shipped};
  }
  for (const [index, pack] of packs.entries()) {
    try {
      shipped.push(await shipPack(pack, options, effects));
    } catch (error) {
      // Any failure, ours or rclone's, ends in the log: a detached run has nobody watching its stderr.
      effects.log(`${error instanceof QueueGaveUpError ? 'STOPPED' : 'FAILED'} ${pack.name}: ${error instanceof Error ? error.message : String(error)}`);
      const left = packs.slice(index + 1).map((next) => next.name);
      if (left.length > 0) effects.log(`not started: ${left.join(', ')}`);
      return {code: error instanceof QueueGaveUpError ? EXIT_QUEUE_GAVE_UP : 1, shipped};
    }
  }
  effects.log(`done: ${shipped.map((record) => record.url).join(' ')}`);
  return {code: 0, shipped};
};

/** An R2 ModTime as the record's ISO time, or null when there is none or it does not parse. */
const uploadTimeOf = (file: RemoteFile) => (file.modTime !== undefined && !Number.isNaN(Date.parse(file.modTime)) ? new Date(file.modTime).toISOString() : null);

/**
 * `--record`: writes the record of a version already on R2, with no render and no upload, for a record that went
 * away with a removed worktree's .cache (Checkered Backgrounds v2, see shipStateFileOf). Reads only the R2 tree, the
 * zip's sha256 streamed from R2 and the public link; writes the record only when the sha256 starts with the zip's
 * folder name and the link serves its exact size. `shippedAt` is the upload's time on R2.
 */
export const recordShipped = async (pack: PackToShip, remote: string, effects: Pick<ShipEffects, 'readState' | 'writeState' | 'remoteTree' | 'remoteSha256' | 'publicHead' | 'now' | 'log'>): Promise<ShippedPack> => {
  const recorded = (await effects.readState())[pack.name];
  if (recorded?.version === pack.version) {
    effects.log(`${pack.name}: v${pack.version} is already recorded (${recorded.url}); nothing to do`);
    return recorded;
  }
  if (recorded?.version !== undefined && recorded.version > pack.version) {
    throw new ShipError(`${pack.name}: v${recorded.version} is recorded (${recorded.url}) and packs/${pack.name}.json says v${pack.version}; a record never goes back to an older version.`);
  }
  const name = zipFileName(pack.name, pack.version);
  const found = await versionOnR2(pack, remote, effects);
  const keyOf = (file: RemoteFile) => `${remote}/packs/${pack.name}/${file.name}`;
  if (found.length === 0) {
    throw new ShipError(`${pack.name}: ${name} is not on R2 under ${remote}/packs/${pack.name}/, so there is nothing to record; ship it: npm run ship:pack -- ${pack.name}.`);
  }
  if (found.length > 1) {
    throw new ShipError(`${pack.name}: ${name} is on R2 more than once (${found.map(keyOf).join(', ')}); nothing was recorded. Look at them before recording one.`);
  }
  const file = found[0]!;
  const key = keyOf(file);
  const folder = file.name.slice(0, file.name.indexOf('/'));
  const sha256 = await effects.remoteSha256(key);
  if (sha256.slice(0, 8) !== folder) {
    throw new ShipError(`${pack.name}: ${key} has sha256 ${sha256}, which does not start with its folder name ${folder}; nothing was recorded.`);
  }
  const url = publicUrlOf(pack, sha256);
  const answer = await effects.publicHead(url);
  const problem = linkProblem(url, answer, file.size);
  if (problem !== null) throw new ShipError(problem);
  const record: ShippedPack = {version: pack.version, sha256, key, url, bytes: file.size, shippedAt: uploadTimeOf(file) ?? effects.now().toISOString()};
  await effects.writeState({...await effects.readState(), [pack.name]: record});
  effects.log(`${pack.name}: recorded v${pack.version}, already on R2, with no render and no upload: ${url} (${file.size} B, uploaded ${record.shippedAt}); public link answers ${linkChain(answer)}`);
  return record;
};

// The real archive effects, apart from ship-pack.ts so a test runs them on a temporary folder.

const sha256OfFile = (file: string) => new Promise<string>((resolve, reject) => {
  const hash = createHash('sha256');
  createReadStream(file).on('data', (chunk) => hash.update(chunk)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
});

export const archiveRootReadyOn = async (root: string) => {
  try {
    return (await stat(root)).isDirectory();
  } catch {
    return false;
  }
};

export const archivedFileOn = async (absolute: string) => {
  try {
    const info = await stat(absolute);
    return {bytes: info.size, sha256: await sha256OfFile(absolute)};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

export const archiveHasOn = async (absolute: string) => {
  try {
    return (await stat(absolute)).isFile();
  } catch {
    return false;
  }
};

export const archiveFreeBytesOn = async (root: string) => {
  const info = await statfs(root);
  return Number(info.bavail) * Number(info.bsize);
};

/**
 * Copies `source` to `<destination>.archive-partial` beside its final name, checks the copy's size and sha256
 * against `expected`, then renames it into place; a failed check removes the copy. Only the folders under an
 * existing `root` are created, never the root: with the drive unmounted, /Volumes/<drive> would become a folder
 * on the internal disk.
 */
export const copyToArchiveOn = async (source: string, destination: string, expected: {bytes: number; sha256: string}, root: string) => {
  if (!await archiveRootReadyOn(root)) throw new Error(`${root} is not there; it is never created.`);
  await mkdir(path.dirname(destination), {recursive: true});
  const temporary = `${destination}.archive-partial`;
  try {
    await copyFile(source, temporary);
    const copied = await archivedFileOn(temporary);
    if (copied === null || copied.bytes !== expected.bytes || copied.sha256 !== expected.sha256) {
      throw new Error(`the copy at ${temporary} does not match ${source} (${copied?.bytes ?? 0} B, expected ${expected.bytes} B with sha256 ${expected.sha256.slice(0, 8)}); it was removed.`);
    }
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, {force: true});
    throw error;
  }
};

// An outside signal (BGC-29: a SIGTERM ended a run with exit 143 and left no trace of who sent it).
// Node never sees the sender's pid (no siginfo), so the run writes what points to it: its parent then
// and at the start, its process group, and every kill, pkill or killall running at that moment, e.g.
// the shell of another session still on the line that sent it.

export type ProcessRow = {pid: number; ppid: number; pgid: number; command: string};

/** The rows of `ps -axo pid=,ppid=,pgid=,command=`. */
export const parsePs = (text: string): ProcessRow[] => text.split('\n').flatMap((line) => {
  const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
  return match ? [{pid: Number(match[1]), ppid: Number(match[2]), pgid: Number(match[3]), command: match[4]!.trim()}] : [];
});

const KILLER = /(^|[\s;&|('"/])(kill|pkill|killall)(\s|$)/;

/** The processes that may have sent the signal: any running kill, pkill or killall but the run's own children. */
export const signalSuspects = (rows: readonly ProcessRow[], pid: number) =>
  rows.filter((row) => row.ppid !== pid && KILLER.test(row.command));

const cut = (text: string, max = 160) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A suspect's command around its kill: an agent's shell line starts with boilerplate that would hide it. */
const aroundKill = (command: string, max = 160) => {
  const at = command.search(KILLER);
  return at <= 40 ? cut(command, max) : `…${cut(command.slice(at - 40), max - 1)}`;
};

/** The progress.log line of a received signal: the signal, the time, the parent and the suspects. */
export const signalReport = ({signal, pid, ppid, startParent, rows, at}: {
  signal: string; pid: number; ppid: number; startParent: {pid: number; command: string}; rows: readonly ProcessRow[]; at: string;
}) => {
  const parent = rows.find((row) => row.pid === ppid);
  const self = rows.find((row) => row.pid === pid);
  const parentText = ppid === startParent.pid
    ? `ppid ${ppid} (${parent ? `\`${cut(parent.command, 80)}\`` : 'gone'})`
    : `ppid ${ppid}, was ${startParent.pid} \`${cut(startParent.command, 80)}\` at the start (that parent is gone)`;
  const suspects = signalSuspects(rows, pid);
  const senders = suspects.length > 0
    ? `possible senders: ${suspects.map((row) => `${row.pid} \`${aroundKill(row.command)}\` (ppid ${row.ppid})`).join('; ')}`
    : 'no kill, pkill or killall was running any more (the sender had ended; Node cannot read its pid)';
  return `received ${signal} at ${at}: pid ${pid}, ${parentText}, pgid ${self?.pgid ?? '?'}; ${senders}`;
};
