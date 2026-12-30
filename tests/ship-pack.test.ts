import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {packCounter, parsePackManifest} from '../scripts/pack-plan';
import {
  ARCHIVE_MARGIN_BYTES, MACHINE_WAIT_MS, archiveHasOn, archiveRootReadyOn, copyToArchiveOn, decideShip, defaultShipStateFile, gitCommonDirOf, parseLsjson, parseLsjsonTree, parsePs, publicUrlOf, recordShipped, seedDryRunText, seedSummaryOf, shipPacks, shipStateFileOf, signalReport, signalSuspects, uploadArgs, watchEntryOf,
  type LinkAnswer, type RemoteFile, type ShipEffects, type ShippedPack, type ShipState,
} from '../scripts/ship-plan';

// The whole chain against a fake npm, a fake machine check and a fake R2 kept in memory; no render, no upload.

const root = fileURLToPath(new URL('../', import.meta.url));
const SHA = 'abcdef0123456789'.repeat(4);
const OTHER_SHA = '99999999'.repeat(8);
const MANIFEST_SHA = '12345678'.repeat(8);
/** The fake archive root, and where kit's version 1 is archived under it. */
const ARCHIVE_ROOT = '/archive';
const ARCHIVED_ZIP = '/archive/Kit/delivery/kit-overlay-pack-v1.zip';
const ARCHIVED_MANIFEST = '/archive/Kit/delivery/kit-overlay-pack-v1.manifest.json';

type World = {
  calls: string[];
  /** The public links requested, apart from `calls`, whose exact lists other tests compare. */
  heads: string[];
  /** Step logs and watch-band updates, in order: `log <name>` and `watch <pack>`. */
  trail: string[];
  logs: string[];
  local: Map<string, {bytes: number; sha256: string}>;
  remote: Map<string, RemoteFile[]>;
  state: ShipState;
  sleeps: number[];
  /** The archive drive's files by absolute path. */
  archive: Map<string, {bytes: number; sha256: string}>;
  effects: ShipEffects;
};

/**
 * A fake world. `npmCodes` fails a step by name, and `'zip:pack --check'` is the check's exit (2, "no zip or a
 * different one", unless a test says the zip is up to date); `uploadBytes` makes R2 keep another size; `busy` checks
 * say wait first; `linkAnswer` is what the public link answers.
 */
const world = ({npmCodes = {}, uploadBytes, busy = [], state = {}, version = 1, linkAnswer = {redirects: [], status: 200, length: '1000'}, rootReady = true, archiveFree = 10 * 1024 ** 3}: {
  npmCodes?: Record<string, number>; uploadBytes?: number; busy?: string[][]; state?: ShipState; version?: number; linkAnswer?: LinkAnswer;
  rootReady?: boolean; archiveFree?: number;
} = {}): World => {
  const w: World = {calls: [], heads: [], trail: [], logs: [], local: new Map(), remote: new Map(), state: {...state}, sleeps: [], archive: new Map(), effects: undefined as unknown as ShipEffects};
  const verdicts = [...busy];
  w.effects = {
    npm: async (script, args, logName) => {
      w.calls.push(`npm ${script} ${args.join(' ')}`);
      w.trail.push(`log ${logName}`);
      // The check writes nothing, like the real one.
      if (script === 'zip:pack' && args.includes('--check')) return npmCodes['zip:pack --check'] ?? 2;
      const code = npmCodes[script] ?? 0;
      // The real zip:pack writes the zip; the fake one only when it succeeds.
      if (script === 'zip:pack' && code === 0) w.local.set(`out/deliveries/${args[0]}-overlay-pack-v${version}.zip`, {bytes: 1000, sha256: SHA});
      if (script === 'render:pack' && code === 0) {
        w.local.set(`out/packs/${args[0]}`, {bytes: 0, sha256: ''});
        w.local.set(`out/packs/${args[0]}/manifest.json`, {bytes: 200, sha256: MANIFEST_SHA});
      }
      return code;
    },
    machine: () => {
      const reasons = verdicts.shift();
      return reasons ? {free: false, reasons} : {free: true, reasons: []};
    },
    sleep: async (ms) => {w.sleeps.push(ms);},
    localSize: async (relative) => w.local.get(relative)?.bytes ?? null,
    sha256: async (relative) => {
      const file = w.local.get(relative);
      assert(file, `sha256 of a missing file: ${relative}`);
      return file.sha256;
    },
    remoteList: async (directory) => [...(w.remote.get(directory) ?? [])],
    remoteTree: async (directory) => [...w.remote].filter(([folder]) => folder.startsWith(`${directory}/`))
      .flatMap(([folder, files]) => files.map((file) => ({...file, name: `${folder.slice(directory.length + 1)}/${file.name}`}))),
    // The fake R2 holds sizes only: every zip hashes to SHA unless a test says otherwise.
    remoteSha256: async (key) => {w.calls.push(`hash ${key}`); return SHA;},
    upload: async (relative, key) => {
      w.calls.push(`upload ${relative} ${key}`);
      const directory = key.slice(0, key.lastIndexOf('/'));
      const name = key.slice(key.lastIndexOf('/') + 1);
      w.remote.set(directory, [...(w.remote.get(directory) ?? []), {name, size: uploadBytes ?? w.local.get(relative)!.bytes}]);
    },
    publicHead: async (url) => {w.heads.push(url); return linkAnswer;},
    removeLocal: async (relative) => {
      w.calls.push(`rm ${relative}`);
      for (const key of [...w.local.keys()]) if (key === relative || key.startsWith(`${relative}/`)) w.local.delete(key);
    },
    archiveRootReady: async (root) => {w.calls.push(`root? ${root}`); return rootReady;},
    archivedFile: async (absolute) => w.archive.get(absolute) ?? null,
    archiveHas: async (absolute) => w.archive.has(absolute),
    archiveFreeBytes: async () => archiveFree,
    copyToArchive: async (relative, absolute, expected) => {
      w.calls.push(`archive ${relative} ${absolute}`);
      assert.deepEqual(w.local.get(relative), expected);
      w.archive.set(absolute, expected);
    },
    readState: async () => ({...w.state}),
    writeState: async (next) => {w.state = next;},
    now: () => new Date('2026-10-04T12:00:00Z'),
    log: (message) => {w.logs.push(message);},
    rendering: async (pack) => {w.trail.push(`watch ${pack}`);},
  };
  return w;
};

/**
 * A fake rclone in `dir`: `lsjson` answers `tree` (rclone's own entries) for any folder, and anything else fails with
 * exit 9, so a CLI test never reaches R2. Returns its path, for RCLONE.
 */
const fakeRclone = (dir: string, tree: object[] = []) => {
  const file = path.join(dir, 'fake-rclone');
  writeFileSync(file, `#!/bin/sh\nif [ "$1" = lsjson ]; then cat <<'EOF'\n${JSON.stringify(tree)}\nEOF\nexit 0; fi\necho "fake rclone refuses: $*" >&2\nexit 9\n`);
  chmodSync(file, 0o755);
  return file;
};

const options = {remote: 'cf-r2:etsy', deleteLocal: false, archiveRoot: ARCHIVE_ROOT};
const KIT = {name: 'kit', version: 1, archiveFolder: 'Kit'};
const NEXT = {name: 'next', version: 1, archiveFolder: 'Next'};
const ZIP = 'out/deliveries/kit-overlay-pack-v1.zip';
const KEY = 'cf-r2:etsy/packs/kit/abcdef01/kit-overlay-pack-v1.zip';
/** The state a v1 ship of `kit` leaves. */
const SHIPPED_V1 = {version: 1, sha256: SHA, key: KEY, url: 'https://cacare.co/packs/kit/abcdef01/kit-overlay-pack-v1.zip', bytes: 1000, shippedAt: 'x'};

test('a pack goes through render, validate, zip, upload under its sha8, and is recorded', async () => {
  const w = world();
  const {code, shipped} = await shipPacks([KIT], options, w.effects);
  assert.equal(code, 0);
  assert.deepEqual(w.calls, ['npm render:pack kit --wait-disk', 'npm validate:pack kit', 'npm zip:pack kit', `upload ${ZIP} ${KEY}`]);
  assert.equal(shipped[0]!.url, 'https://cacare.co/packs/kit/abcdef01/kit-overlay-pack-v1.zip');
  assert.deepEqual(w.state.kit, {version: 1, sha256: SHA, key: KEY, url: shipped[0]!.url, bytes: 1000, shippedAt: '2026-10-04T12:00:00.000Z'});
  // Without --delete-local nothing local goes.
  assert(w.local.has(ZIP) && w.local.has('out/packs/kit'));
  // Every line names the pack (a version object once printed as [object Object]).
  assert(w.logs.includes(`kit: uploading 1000 B to ${KEY}`) && w.logs.includes(`kit: uploaded and checked ${KEY} (1000 B)`), w.logs.join('\n'));
  assert(!w.logs.some((line) => line.includes('[object')));
});

test('--delete-local archives the zip and its manifest, then removes the zip and the pack folder, only after the upload is checked', async () => {
  const w = world();
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 0);
  assert.deepEqual(w.calls.slice(-4), [`archive ${ZIP} ${ARCHIVED_ZIP}`, `archive out/packs/kit/manifest.json ${ARCHIVED_MANIFEST}`, `rm ${ZIP}`, 'rm out/packs/kit']);
  assert(!w.local.has(ZIP) && !w.local.has('out/packs/kit'));
  assert.deepEqual(w.archive.get(ARCHIVED_ZIP), {bytes: 1000, sha256: SHA});
  assert.deepEqual(w.archive.get(ARCHIVED_MANIFEST), {bytes: 200, sha256: MANIFEST_SHA});
  assert(w.logs.includes(`kit: archived ${ARCHIVED_ZIP} and ${ARCHIVED_MANIFEST}`), w.logs.join('\n'));
  // The root is checked before the first step, and again before the copy.
  assert.equal(w.calls[0], `root? ${ARCHIVE_ROOT}`);
});

test('--delete-local without "archiveFolder" or with no archive root is refused before any step', async () => {
  for (const [packs, w, pattern] of [
    [[KIT, {name: 'next', version: 1}], world(), /FAILED before any step: --delete-local archives each zip and its manifest before deleting them, and packs\/next\.json has no "archiveFolder": add "archiveFolder": "<product>" naming the vault product note/],
    [[KIT], world({rootReady: false}), /FAILED before any step: --delete-local archives each zip and its manifest under \/archive, which is not there .*it is never created\. Mount the drive, set PACK_ARCHIVE_ROOT to an existing folder, or run without --delete-local\./],
  ] as const) {
    assert.equal((await shipPacks(packs, {...options, deleteLocal: true}, w.effects)).code, 1);
    assert(!w.calls.some((call) => call.startsWith('npm') || call.startsWith('upload') || call.startsWith('rm ') || call.startsWith('archive')), w.calls.join('\n'));
    assert(w.logs.some((line) => pattern.test(line)), w.logs.join('\n'));
  }
  // Without --delete-local neither is needed.
  const w = world({rootReady: false});
  assert.equal((await shipPacks([{name: 'kit', version: 1}], options, w.effects)).code, 0);
});

test('archive: other content at the destination is never overwritten and keeps every local file; the same bytes count as archived', async () => {
  const other = world();
  other.archive.set(ARCHIVED_MANIFEST, {bytes: 200, sha256: OTHER_SHA});
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, other.effects)).code, 1);
  assert(!other.calls.some((call) => call.startsWith('rm ')));
  assert(other.local.has(ZIP) && other.local.has('out/packs/kit'));
  assert.deepEqual(other.archive.get(ARCHIVED_MANIFEST), {bytes: 200, sha256: OTHER_SHA});
  assert(other.logs.some((line) => line.startsWith(`FAILED kit: archive failed: ${ARCHIVED_MANIFEST} already holds other content (200 B, sha256 99999999) than out/packs/kit/manifest.json (200 B, sha256 12345678); it is never overwritten.`)
    && line.endsWith('run ship:pack again with --delete-local to check R2, archive and delete.')), other.logs.join('\n'));
  // The state is written: the run resumes from the R2 check.
  assert.equal(other.state.kit?.sha256, SHA);

  const same = world();
  same.archive.set(ARCHIVED_ZIP, {bytes: 1000, sha256: SHA});
  same.archive.set(ARCHIVED_MANIFEST, {bytes: 200, sha256: MANIFEST_SHA});
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, same.effects)).code, 0);
  assert(!same.calls.some((call) => call.startsWith('archive ')));
  assert.deepEqual(same.calls.slice(-2), [`rm ${ZIP}`, 'rm out/packs/kit']);
});

test('archive: less free space than the file plus 1 GiB stops before the copy and keeps every local file', async () => {
  const low = world({archiveFree: 1000 + ARCHIVE_MARGIN_BYTES - 1});
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, low.effects)).code, 1);
  assert(!low.calls.some((call) => call.startsWith('rm ') || call.startsWith('archive ')));
  assert(low.logs.some((line) => line.includes('/archive has 1.0 GiB free, and archiving out/deliveries/kit-overlay-pack-v1.zip (0.0 GiB) needs 1.0 GiB (1 GiB to spare). Free space on the drive')), low.logs.join('\n'));
  const enough = world({archiveFree: 1000 + ARCHIVE_MARGIN_BYTES});
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, enough.effects)).code, 0);
});

test('archive on disk: copies through a temporary name and checks it; a wrong copy is removed; a missing root is never created', async () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-archive-'));
  try {
    const source = path.join(scratch, 'kit.zip');
    writeFileSync(source, 'zip bytes');
    const sha = (await import('node:crypto')).createHash('sha256').update('zip bytes').digest('hex');
    const root = path.join(scratch, 'root');
    mkdirSync(root);
    const destination = path.join(root, 'Kit', 'delivery', 'kit-overlay-pack-v1.zip');
    await copyToArchiveOn(source, destination, {bytes: 9, sha256: sha}, root);
    assert.equal(readFileSync(destination, 'utf8'), 'zip bytes');
    assert.deepEqual(readdirSync(path.dirname(destination)), ['kit-overlay-pack-v1.zip']);
    // A copy that does not match what was shipped is removed and never renamed into place.
    const wrong = path.join(root, 'Kit', 'delivery', 'wrong.zip');
    await assert.rejects(copyToArchiveOn(source, wrong, {bytes: 9, sha256: OTHER_SHA}, root), /does not match/);
    assert.deepEqual(readdirSync(path.dirname(destination)), ['kit-overlay-pack-v1.zip']);
    // An unmounted drive: the root and everything under it stay absent.
    const missing = path.join(scratch, 'Volumes', 'Drive');
    await assert.rejects(copyToArchiveOn(source, path.join(missing, 'Kit', 'delivery', 'x.zip'), {bytes: 9, sha256: sha}, missing), /never created/);
    assert(!existsSync(path.join(scratch, 'Volumes')));
    assert.equal(await archiveRootReadyOn(missing), false);
    assert.equal(await archiveRootReadyOn(source), false);
    assert.equal(await archiveRootReadyOn(root), true);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

test('a size on R2 that differs from the local zip stops the chain and keeps every local file', async () => {
  const w = world({uploadBytes: 999});
  const {code} = await shipPacks([KIT, NEXT], {...options, deleteLocal: true}, w.effects);
  assert.equal(code, 1);
  assert(!w.calls.some((call) => call.startsWith('rm ')));
  assert(w.local.has(ZIP));
  assert.equal(w.state.kit, undefined);
  assert(w.logs.some((line) => /FAILED kit: .*999 B on R2 and 1000 B here/.test(line)));
  assert(w.logs.includes('not started: next'));
  assert(!w.calls.some((call) => call.includes(' next')));
});

test('a failed step stops before the next one and before the next pack', async () => {
  const w = world({npmCodes: {'validate:pack': 1}});
  const {code} = await shipPacks([KIT, NEXT], options, w.effects);
  assert.equal(code, 1);
  assert.deepEqual(w.calls, ['npm render:pack kit --wait-disk', 'npm validate:pack kit']);
  assert(w.logs.some((line) => /FAILED kit: validate:pack kit failed \(exit 1\); see \.cache\/ship-pack\/kit-validate-pack\.log/.test(line)));
});

test('a render slot queue that gives up stops the chain with 75, not as a failure', async () => {
  const w = world({npmCodes: {'render:pack': 75}});
  const {code} = await shipPacks([KIT, NEXT], options, w.effects);
  assert.equal(code, 75);
  assert.deepEqual(w.calls, ['npm render:pack kit --wait-disk']);
  assert.deepEqual(w.logs.slice(-2), [
    "STOPPED kit: render:pack kit: the render slot's queue gave up (exit 75); nothing failed, run ship:pack again to go on. See .cache/ship-pack/kit-render-pack.log.",
    'not started: next',
  ]);
  // A render error is still a failure.
  const failed = world({npmCodes: {'render:pack': 1}});
  assert.equal((await shipPacks([KIT], options, failed.effects)).code, 1);
  assert(failed.logs.some((line) => line.startsWith('FAILED kit: render:pack kit failed (exit 1);')), failed.logs.join('\n'));
});

test('a remote folder that already holds something else is never written to', async () => {
  const w = world();
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'other.zip', size: 5}]);
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 1);
  assert(!w.calls.some((call) => call.startsWith('upload')));
  assert(w.logs.some((line) => /already holds other\.zip \(5 B\); nothing was uploaded/.test(line)));
});

test('resume: the same bytes already on R2 are not uploaded again', async () => {
  const w = world();
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v1.zip', size: 1000}]);
  // What a stopped run leaves; with nothing local, the version on R2 would be refused for want of its record.
  w.local.set('out/packs/kit', {bytes: 0, sha256: ''});
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert(!w.calls.some((call) => call.startsWith('upload')));
  assert.equal(w.state.kit?.key, KEY);
});

test('resume: the same name with another size on R2 is refused, not taken as shipped', async () => {
  const w = world();
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v1.zip', size: 400}]);
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 1);
  assert(!w.calls.some((call) => call.startsWith('upload') || call.startsWith('rm ')));
  assert.equal(w.state.kit, undefined);
});

test('resume: a local zip this run already shipped skips the build and only checks R2 and cleans up', async () => {
  const w = world({state: {kit: SHIPPED_V1}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  w.local.set('out/packs/kit/manifest.json', {bytes: 200, sha256: MANIFEST_SHA});
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v1.zip', size: 1000}]);
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 0);
  assert(!w.calls.some((call) => call.startsWith('npm') || call.startsWith('upload')));
  // A run stopped by a failed archive resumes here: R2 checked, then archived, then deleted.
  assert.deepEqual(w.calls.filter((call) => call.startsWith('archive ') || call.startsWith('rm ')),
    [`archive ${ZIP} ${ARCHIVED_ZIP}`, `archive out/packs/kit/manifest.json ${ARCHIVED_MANIFEST}`, `rm ${ZIP}`, 'rm out/packs/kit']);
});

test('archive: a missing manifest.json points to a run without --delete-local, never to the same run again', async () => {
  const w = world({state: {kit: SHIPPED_V1}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v1.zip', size: 1000}]);
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 1);
  assert(!w.calls.some((call) => call.startsWith('rm ') || call.startsWith('archive ')), w.calls.join('\n'));
  assert(w.local.has(ZIP));
  const failed = w.logs.filter((line) => line.startsWith('FAILED kit: '));
  assert.equal(failed.length, 1, w.logs.join('\n'));
  assert.equal(failed[0], 'FAILED kit: archive failed: out/packs/kit/manifest.json is missing, so the shipped version cannot be archived with its props hashes, and --delete-local stops here on every run. The upload is recorded and the local zip and pack folder were kept: run ship:pack without --delete-local, which keeps them.');
  // That way out works: the same world, without --delete-local, ends green and deletes nothing.
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert(w.local.has(ZIP) && !w.calls.some((call) => call.startsWith('rm ')));
});

test('a local zip other than the one shipped, and not up to date with its pack, is built again', async () => {
  const w = world({state: {kit: {...SHIPPED_V1, sha256: OTHER_SHA}}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert.deepEqual(w.calls.slice(0, 2), ['npm zip:pack kit --check', 'npm render:pack kit --wait-disk']);
  assert.equal(w.state.kit?.sha256, SHA);
});

/** The 2026-11-25 stop: the Prismatic Pop vertical v4 zip was ready, and the upload waited for the render's disk floor. */
const LOW_DISK = '2.7 GiB free on disk, below the floor of 3.0 GiB';

test('a zip on disk that zip:pack --check finds up to date is validated and uploaded with no machine wait and no render (BGC-46)', async () => {
  const w = world({busy: [[LOW_DISK], [LOW_DISK]], npmCodes: {'zip:pack --check': 0}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  w.local.set('out/packs/kit', {bytes: 0, sha256: ''});
  const {code, shipped} = await shipPacks([KIT], options, w.effects);
  assert.equal(code, 0, w.logs.join('\n'));
  assert.deepEqual(w.calls, ['npm zip:pack kit --check', 'npm validate:pack kit', `upload ${ZIP} ${KEY}`]);
  assert(!w.logs.some((line) => line.startsWith('waiting before')), w.logs.join('\n'));
  assert.deepEqual(w.sleeps, []);
  // The check has its own log: the zip step's log keeps only zip:pack runs.
  assert(w.trail.includes('log kit-zip-pack-check.log'), w.trail.join(', '));
  assert(w.logs.includes(`kit: ${ZIP} is up to date with out/packs/kit (zip:pack --check); nothing to render, no wait for the machine`), w.logs.join('\n'));
  assert.deepEqual(w.heads, [shipped[0]!.url]);
  assert.deepEqual(w.state.kit, {...SHIPPED_V1, shippedAt: '2026-10-04T12:00:00.000Z'});
});

test('an up-to-date zip whose pack fails validate:pack stops before the upload', async () => {
  const w = world({npmCodes: {'zip:pack --check': 0, 'validate:pack': 1}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  assert.equal((await shipPacks([KIT, NEXT], options, w.effects)).code, 1);
  assert.deepEqual(w.calls, ['npm zip:pack kit --check', 'npm validate:pack kit']);
  assert.equal(w.state.kit, undefined);
});

test('a zip on disk with files left to render, or a pack that fails the check, still waits for the machine and renders', async () => {
  // 2: the zip differs from what the pack makes now; 1: a check failed (a planned file missing, other props or other code).
  for (const check of [2, 1]) {
    const w = world({busy: [[LOW_DISK]], npmCodes: {'zip:pack --check': check}});
    w.local.set(ZIP, {bytes: 1000, sha256: SHA});
    assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
    assert.deepEqual(w.calls, ['npm zip:pack kit --check', 'npm render:pack kit --wait-disk', 'npm validate:pack kit', 'npm zip:pack kit', `upload ${ZIP} ${KEY}`], `check exit ${check}`);
    assert.deepEqual(w.logs.filter((line) => line.startsWith('waiting')), [`waiting before kit: ${LOW_DISK}`], `check exit ${check}`);
  }
});

test('a zip on disk whose artwork changed since is never uploaded: the check refuses it and render:pack stops the chain (BGC-69)', async () => {
  const w = world({npmCodes: {'zip:pack --check': 1, 'render:pack': 1}});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  assert.equal((await shipPacks([KIT, NEXT], options, w.effects)).code, 1);
  assert.deepEqual(w.calls, ['npm zip:pack kit --check', 'npm render:pack kit --wait-disk']);
  assert.equal(w.state.kit, undefined);
});

test('a version shipped before with nothing local left is skipped', async () => {
  const w = world({state: {kit: SHIPPED_V1}});
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert.deepEqual(w.calls, []);
  assert(w.logs.some((line) => /v1 already shipped .* skipped/.test(line)));
  assert.equal(publicUrlOf(KIT, SHA), SHIPPED_V1.url);
});

test('a raised version ships again, with nothing local left, under its own name', async () => {
  const w = world({state: {kit: SHIPPED_V1}, version: 2});
  w.effects.sha256 = async () => OTHER_SHA;
  assert.equal((await shipPacks([{name: 'kit', version: 2}], options, w.effects)).code, 0);
  assert.deepEqual(w.calls, ['npm render:pack kit --wait-disk', 'npm validate:pack kit', 'npm zip:pack kit',
    'upload out/deliveries/kit-overlay-pack-v2.zip cf-r2:etsy/packs/kit/99999999/kit-overlay-pack-v2.zip']);
  assert.equal(w.state.kit?.version, 2);
});

test('a raised version seeds render:pack with the zip and manifest archived for the version shipped before (#29)', async () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-seed-'));
  try {
    const archiveRoot = path.join(scratch, 'archive');
    const delivery = path.join(archiveRoot, 'Kit', 'delivery');
    mkdirSync(delivery, {recursive: true});
    const zip = path.join(delivery, 'kit-overlay-pack-v1.zip');
    const manifest = path.join(delivery, 'kit-overlay-pack-v1.manifest.json');
    writeFileSync(zip, 'zip');
    writeFileSync(manifest, '{}');
    // A v2 already archived (a re-run) must never be the seed of v2 itself.
    writeFileSync(path.join(delivery, 'kit-overlay-pack-v2.zip'), 'zip');
    writeFileSync(path.join(delivery, 'kit-overlay-pack-v2.manifest.json'), '{}');
    const ship = async (version: number, root = archiveRoot) => {
      const w = world({state: {kit: SHIPPED_V1}, version});
      w.effects.sha256 = async () => OTHER_SHA;
      w.effects.archiveRootReady = archiveRootReadyOn;
      w.effects.archiveHas = archiveHasOn;
      assert.equal((await shipPacks([{...KIT, version}], {...options, archiveRoot: root}, w.effects)).code, 0, w.logs.join('\n'));
      return w;
    };
    const seeded = await ship(2);
    assert.equal(seeded.calls[0], `npm render:pack kit --wait-disk --seed ${zip}`);
    assert(seeded.logs.includes(`kit: render:pack seeded from ${zip}`), seeded.logs.join('\n'));
    // The version recorded as shipped is the seed, even two versions below.
    assert.equal((await ship(3)).calls[0], `npm render:pack kit --wait-disk --seed ${zip}`);

    // Either file missing: a render as before, one line naming the seed looked for and why it was not used.
    rmSync(manifest);
    const noManifest = await ship(2);
    assert.equal(noManifest.calls[0], 'npm render:pack kit --wait-disk');
    assert(noManifest.logs.includes(`kit: render:pack without a seed: looked for ${zip}, but kit-overlay-pack-v1.manifest.json is not in ${delivery}`), noManifest.logs.join('\n'));
    writeFileSync(manifest, '{}');
    rmSync(zip);
    const noZip = await ship(2);
    assert.equal(noZip.calls[0], 'npm render:pack kit --wait-disk');
    assert(noZip.logs.includes(`kit: render:pack without a seed: looked for ${zip}, but kit-overlay-pack-v1.zip is not in ${delivery}`), noZip.logs.join('\n'));
    rmSync(manifest);
    assert(noZip.logs.length > 0);
    const neither = await ship(2);
    assert(neither.logs.includes(`kit: render:pack without a seed: looked for ${zip}, but kit-overlay-pack-v1.zip and kit-overlay-pack-v1.manifest.json are not in ${delivery}`), neither.logs.join('\n'));

    // The drive unmounted: no seed, the ship goes on, and the root is never created.
    const missing = path.join(scratch, 'Volumes', 'Drive');
    const unmounted = await ship(2, missing);
    assert.equal(unmounted.calls[0], 'npm render:pack kit --wait-disk');
    assert(unmounted.logs.includes(`kit: render:pack without a seed: looked for ${path.join(missing, 'Kit', 'delivery', 'kit-overlay-pack-v1.zip')}, but ${missing} is not there (the drive is not mounted?)`), unmounted.logs.join('\n'));
    assert(!existsSync(path.join(scratch, 'Volumes')));

    // The seed is looked up after the wait for the machine, which can last hours: a drive unmounted during the
    // wait means a render without a seed, never a render:pack handed a zip that is gone.
    writeFileSync(zip, 'zip');
    writeFileSync(manifest, '{}');
    const w = world({state: {kit: SHIPPED_V1}, version: 2, busy: [['another render']]});
    w.effects.sha256 = async () => OTHER_SHA;
    w.effects.archiveRootReady = archiveRootReadyOn;
    w.effects.archiveHas = archiveHasOn;
    const sleep = w.effects.sleep;
    w.effects.sleep = async (ms) => {rmSync(path.join(archiveRoot, 'Kit'), {recursive: true}); await sleep(ms);};
    assert.equal((await shipPacks([{...KIT, version: 2}], {...options, archiveRoot}, w.effects)).code, 0, w.logs.join('\n'));
    assert.equal(w.sleeps.length, 1);
    assert.equal(w.calls[0], 'npm render:pack kit --wait-disk');
    assert(w.logs.includes(`kit: render:pack without a seed: looked for ${zip}, but kit-overlay-pack-v1.zip and kit-overlay-pack-v1.manifest.json are not in ${delivery}`), w.logs.join('\n'));
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

test('no seed for a first ship, the version already shipped, a record from before versions or a pack without "archiveFolder"', async () => {
  const cases: [ShipState, {name: string; version: number; archiveFolder?: string}, string][] = [
    [{}, KIT, 'no version shipped before'],
    [{kit: SHIPPED_V1}, KIT, 'v1 is the version being shipped, not an earlier one'],
    [{kit: {...SHIPPED_V1, version: undefined}}, {...KIT, version: 2}, 'the shipped record predates versions, so no archived version is known'],
    [{kit: SHIPPED_V1}, {name: 'kit', version: 2}, 'looked for the archived v1, but packs/kit.json has no "archiveFolder"'],
  ];
  for (const [state, pack, reason] of cases) {
    const w = world({state, version: pack.version});
    // Every archived file is there: only the reason stops the seed.
    for (const file of [ARCHIVED_ZIP, ARCHIVED_MANIFEST]) w.archive.set(file, {bytes: 1, sha256: SHA});
    w.local.set(`out/deliveries/kit-overlay-pack-v${pack.version}.zip`, {bytes: 1000, sha256: OTHER_SHA});
    w.effects.sha256 = async () => OTHER_SHA;
    await shipPacks([pack], options, w.effects);
    assert.equal(w.calls.find((call) => call.startsWith('npm render:pack')), 'npm render:pack kit --wait-disk', reason);
    assert(w.logs.includes(`kit: render:pack without a seed: ${reason}`), `${reason}\n${w.logs.join('\n')}`);
  }
});

test('--dry-run seed text: the seed and render:pack\'s reuse count, or why there is no seed', async () => {
  const output = 'out/packs/kit/a.webm (from seed)\nseed /a/kit-overlay-pack-v1.zip: 540 files reused, 12 to render\nEstimate: 1 MiB';
  assert.equal(seedSummaryOf(output), '540 files reused, 12 to render');
  assert.equal(seedSummaryOf('seed /a.zip: 1 file reused, 0 to render, 3 already on disk'), '1 file reused, 0 to render, 3 already on disk');
  assert.equal(seedSummaryOf('no seed here'), null);
  const asked: string[][] = [];
  const pack = {...KIT, version: 2};
  const text = await seedDryRunText(pack, {zip: ARCHIVED_ZIP}, async (args) => {asked.push(args); return {code: 0, stdout: output, stderr: ''};});
  assert.deepEqual(asked, [['kit', '--dry-run', '--seed', ARCHIVED_ZIP]]);
  assert.equal(text, `would run render:pack seeded from ${ARCHIVED_ZIP}: 540 files reused, 12 to render`);
  assert.equal(await seedDryRunText(pack, {zip: null, reason: 'no version shipped before'}, async () => assert.fail('no dry run without a seed')),
    'would run render:pack without a seed: no version shipped before');
  assert.equal(await seedDryRunText(pack, {zip: ARCHIVED_ZIP}, async () => ({code: 1, stdout: '', stderr: 'Seed not found: x.\n'})),
    `would run render:pack seeded from ${ARCHIVED_ZIP}, but render:pack --dry-run --seed gave no reuse count (exit 1: Seed not found: x.)`);
  // A count printed by a run that then failed is not a count the run can rely on.
  assert.equal(await seedDryRunText(pack, {zip: ARCHIVED_ZIP}, async () => ({code: 1, stdout: output, stderr: 'Error: estimate failed'})),
    `would run render:pack seeded from ${ARCHIVED_ZIP}, but render:pack --dry-run --seed gave no reuse count (exit 1: Error: estimate failed)`);
});

test('a record from before versions ships again as the manifest version (2026-10-07: it used to be skipped)', async () => {
  const legacy: ShippedPack = {...SHIPPED_V1};
  delete legacy.version;
  const w = world({state: {kit: {...legacy, key: 'cf-r2:etsy/packs/kit/abcdef01/kit-overlay-pack.zip'}}});
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack.zip', size: 1000}]);
  w.effects.sha256 = async () => OTHER_SHA;
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert(w.calls.includes('npm render:pack kit --wait-disk'));
  assert.equal(w.state.kit?.version, 1);
});

test('a version below the one shipped is refused before any step', async () => {
  const w = world({state: {kit: {...SHIPPED_V1, version: 3}}});
  assert.equal((await shipPacks([{name: 'kit', version: 2}], options, w.effects)).code, 1);
  assert.deepEqual(w.calls, []);
  assert(w.logs.some((line) => /v3 was shipped .* says v2; set "version" to 4/.test(line)));
});

test('the same version already on R2 with other content is refused: the version was not raised', async () => {
  const w = world();
  w.remote.set('cf-r2:etsy/packs/kit/99999999', [{name: 'kit-overlay-pack-v1.zip', size: 800}]);
  // A changed pack folder, rendered again over the shipped version (with nothing local, the run stops before the render).
  w.local.set('out/packs/kit', {bytes: 0, sha256: ''});
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 1);
  assert(!w.calls.some((call) => call.startsWith('upload') || call.startsWith('rm ')));
  assert(w.logs.some((line) => /kit-overlay-pack-v1\.zip is already on R2 with other content \(cf-r2:etsy\/packs\/kit\/99999999\/kit-overlay-pack-v1\.zip\).*Raise "version"/.test(line)));
  assert.equal(w.state.kit, undefined);
});

test('decideShip: skip, resume, zipped and build, the answer the run and --dry-run share', async () => {
  const w = world();
  const decide = async (state: ShipState, version = 1) => (await decideShip({name: 'kit', version}, state, w.effects, options.remote)).action;
  assert.equal(await decide({}), 'build');
  assert.equal(await decide({kit: SHIPPED_V1}), 'skip');
  assert.equal(await decide({kit: SHIPPED_V1}, 2), 'build');
  // Without the version's zip on disk there is nothing to check: the pack builds.
  assert.deepEqual(w.calls, []);
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  assert.equal(await decide({kit: SHIPPED_V1}), 'resume');
  assert.deepEqual(w.calls, []);
  assert.equal(await decide({kit: {...SHIPPED_V1, sha256: OTHER_SHA}}), 'build');
  assert.equal(await decide({}), 'build');
  assert.deepEqual(w.calls, ['npm zip:pack kit --check', 'npm zip:pack kit --check']);
  const zipped = world({npmCodes: {'zip:pack --check': 0}});
  zipped.local.set(ZIP, {bytes: 1000, sha256: SHA});
  assert.deepEqual(await decideShip(KIT, {}, zipped.effects, options.remote), {action: 'zipped'});
  assert.deepEqual(await decideShip(KIT, {kit: {...SHIPPED_V1, sha256: OTHER_SHA}}, zipped.effects, options.remote), {action: 'zipped', shipped: {...SHIPPED_V1, sha256: OTHER_SHA}});
  // A raised version checks its own zip, never the one shipped before.
  assert.equal((await decideShip({name: 'kit', version: 2}, {kit: SHIPPED_V1}, zipped.effects, options.remote)).action, 'build');
  await assert.rejects(decide({kit: SHIPPED_V1}, 0), /set "version" to 2/);
});

// Checkered Backgrounds v2: on R2 since 2026-11-10, its record gone with the worktree that shipped it (2026-11-28).
const ON_R2_FOLDER = 'cf-r2:etsy/packs/kit/abcdef01';
const ON_R2 = {name: 'kit-overlay-pack-v1.zip', size: 1000, modTime: '2026-11-10T03:28:00.349324798-04:00'};

test('a version on R2 without its record, and nothing local, stops before any render and points at --record', async () => {
  // No record, or one from before versions, whose key names another zip.
  for (const state of [{}, {kit: {sha256: OTHER_SHA, key: 'cf-r2:etsy/packs/kit/99999999/kit-overlay-pack.zip', url: 'u', bytes: 5, shippedAt: 'x'}}] as ShipState[]) {
    const w = world({state});
    w.remote.set(ON_R2_FOLDER, [ON_R2]);
    assert.equal((await shipPacks([KIT, NEXT], options, w.effects)).code, 1);
    // No render, no upload, no record, and the next pack never starts.
    assert.deepEqual(w.calls, []);
    assert.deepEqual(w.state, state);
    const failed = w.logs.find((line) => line.startsWith('FAILED kit: ')) ?? '';
    assert(failed.includes(`kit: v1 is already on R2 (${KEY}), but state.json has no record of it`), w.logs.join('\n'));
    assert(failed.endsWith('npm run ship:pack -- kit --record; or raise "version" in packs/kit.json for a new delivery.'), failed);
    assert(w.logs.includes('not started: next'));
  }
  // The record of an earlier version does not stand for this one.
  const earlier = world({state: {kit: SHIPPED_V1}});
  earlier.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v2.zip', size: 1000}]);
  await assert.rejects(decideShip({name: 'kit', version: 2}, earlier.state, earlier.effects, options.remote), /v2 is already on R2 .* --record; or raise "version"/);
  // Another version on R2, or another pack's zip, is not this version: a first ship builds.
  const other = world();
  other.remote.set('cf-r2:etsy/packs/kit/99999999', [{name: 'kit-overlay-pack-v2.zip', size: 5}]);
  other.remote.set('cf-r2:etsy/packs/kits/abcdef01', [ON_R2]);
  assert.equal((await decideShip(KIT, {}, other.effects, options.remote)).action, 'build');
  // With the pack folder still here the build only fills it in, and the upload finds the same bytes: no refusal.
  const local = world();
  local.remote.set(ON_R2_FOLDER, [ON_R2]);
  local.local.set('out/packs/kit', {bytes: 0, sha256: ''});
  assert.equal((await shipPacks([KIT], options, local.effects)).code, 0);
  assert(local.logs.includes(`kit: ${KEY} already holds these 1000 B, no upload`), local.logs.join('\n'));
  assert.equal(local.state.kit?.key, KEY);
});

test('--record writes the record of a version already on R2: sha256 streamed from R2, link checked, no render and no upload', async () => {
  const w = world();
  w.remote.set(ON_R2_FOLDER, [ON_R2]);
  const record = await recordShipped(KIT, options.remote, w.effects);
  const expected: ShippedPack = {version: 1, sha256: SHA, key: KEY, url: SHIPPED_V1.url, bytes: 1000, shippedAt: '2026-11-10T07:28:00.349Z'};
  assert.deepEqual(record, expected);
  assert.deepEqual(w.state, {kit: expected});
  assert.deepEqual(w.calls, [`hash ${KEY}`]);
  assert.deepEqual(w.heads, [SHIPPED_V1.url]);
  assert(w.logs.some((line) => line.startsWith(`kit: recorded v1, already on R2, with no render and no upload: ${SHIPPED_V1.url} (1000 B, uploaded 2026-11-10T07:28:00.349Z)`)), w.logs.join('\n'));
  // After it, the run skips the version as shipped, with nothing local left.
  assert.equal((await decideShip(KIT, w.state, w.effects, options.remote)).action, 'skip');
  // Recorded already: nothing is read again.
  const again = world({state: {kit: SHIPPED_V1}});
  assert.deepEqual(await recordShipped(KIT, options.remote, again.effects), SHIPPED_V1);
  assert.deepEqual([again.calls, again.heads], [[], []]);
  // Without ModTime the record takes the time of the run.
  const untimed = world();
  untimed.remote.set(ON_R2_FOLDER, [{name: ON_R2.name, size: 1000}]);
  assert.equal((await recordShipped(KIT, options.remote, untimed.effects)).shippedAt, '2026-10-04T12:00:00.000Z');
});

test('--record refuses, recording nothing: not on R2, on R2 twice, a hash that is not its folder\'s, a failing link, a newer record', async () => {
  const refused = async (w: World, pattern: RegExp) => {
    const before = structuredClone(w.state);
    await assert.rejects(recordShipped(KIT, options.remote, w.effects), pattern);
    assert.deepEqual(w.state, before);
  };
  await refused(world(), /kit-overlay-pack-v1\.zip is not on R2 under cf-r2:etsy\/packs\/kit\/, so there is nothing to record; ship it/);
  const twice = world();
  twice.remote.set(ON_R2_FOLDER, [ON_R2]);
  twice.remote.set('cf-r2:etsy/packs/kit/99999999', [ON_R2]);
  await refused(twice, /is on R2 more than once/);
  const otherHash = world();
  otherHash.remote.set(ON_R2_FOLDER, [ON_R2]);
  otherHash.effects.remoteSha256 = async () => OTHER_SHA;
  await refused(otherHash, /does not start with its folder name abcdef01; nothing was recorded/);
  const badLink = world({linkAnswer: {redirects: [], status: 404, length: null}});
  badLink.remote.set(ON_R2_FOLDER, [ON_R2]);
  await refused(badLink, /does not serve the zip: 404; final status 404/);
  const shortLink = world({linkAnswer: {redirects: [], status: 200, length: '999'}});
  shortLink.remote.set(ON_R2_FOLDER, [ON_R2]);
  await refused(shortLink, /content-length 999, expected 200 with 1000 B/);
  const newer = world({state: {kit: {...SHIPPED_V1, version: 2}}});
  newer.remote.set(ON_R2_FOLDER, [ON_R2]);
  await refused(newer, /v2 is recorded .* a record never goes back/);
  assert.deepEqual(newer.calls, []);
});

test('the record lives in the main checkout\'s .cache/ship-pack/, from a worktree too', () => {
  assert.equal(shipStateFileOf('/w/item185', '/r/background-creator/.git'), '/r/background-creator/.cache/ship-pack/state.json');
  assert.equal(shipStateFileOf('/r/background-creator', '/r/background-creator/.git'), '/r/background-creator/.cache/ship-pack/state.json');
  // Outside git, or a layout without .git, the checkout keeps its own.
  assert.equal(shipStateFileOf('/x/export', null), '/x/export/.cache/ship-pack/state.json');
  assert.equal(shipStateFileOf('/x/export', '/x/repo.git'), '/x/export/.cache/ship-pack/state.json');
  // This checkout, worktree or not: the folder named is the one holding the .git folder.
  if (gitCommonDirOf(root) !== null) {
    const checkout = path.resolve(path.dirname(defaultShipStateFile(root)), '..', '..');
    assert(statSync(path.join(checkout, '.git')).isDirectory(), checkout);
    // ship:pack reads that one, and says so; the fake rclone's zip on R2 stops it before any render (it only reads).
    const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-state-'));
    try {
      const pack = 'halloween-cobweb';
      const {version} = JSON.parse(readFileSync(path.join(root, 'packs', `${pack}.json`), 'utf8')) as {version: number};
      const rclone = fakeRclone(scratch, [{Path: `29665b30/${pack}-overlay-pack-v${version}.zip`, Name: 'z', Size: 10, IsDir: false}]);
      const env: NodeJS.ProcessEnv = {...process.env, RCLONE: rclone};
      delete env.SHIP_PACK_LOG_DIR;
      const dry = spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', pack, '--dry-run'], {cwd: root, encoding: 'utf8', env});
      assert.equal(dry.stdout.split('\n')[0], `state: ${defaultShipStateFile(root)}`, dry.stdout + dry.stderr);
    } finally {
      rmSync(scratch, {recursive: true, force: true});
    }
  }
});

test('a busy machine waits, logging each new reason once', async () => {
  const w = world({busy: [['game open'], ['game open'], ['low disk']]});
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert.deepEqual(w.sleeps, [MACHINE_WAIT_MS, MACHINE_WAIT_MS, MACHINE_WAIT_MS]);
  assert.deepEqual(w.logs.filter((line) => line.startsWith('waiting')), ['waiting before kit: game open', 'waiting before kit: low disk']);
  assert.equal(w.calls[0], 'npm render:pack kit --wait-disk');
});

test('rclone: copyto with the bucket check off, and lsjson read without folders', () => {
  assert.deepEqual(uploadArgs('/a/kit.zip', 'cf-r2:etsy/packs/kit/abcdef01/kit.zip'), ['copyto', '--s3-no-check-bucket', '/a/kit.zip', 'cf-r2:etsy/packs/kit/abcdef01/kit.zip']);
  const answer = '[\n{"Path":"kit.zip","Name":"kit.zip","Size":1080722880,"MimeType":"application/zip","IsDir":false},\n{"Path":"5965039d","Name":"5965039d","Size":-1,"IsDir":true}\n]';
  assert.deepEqual(parseLsjson(answer), [{name: 'kit.zip', size: 1080722880}]);
  const tree = '[\n{"Path":"5965039d/kit-overlay-pack.zip","Name":"kit-overlay-pack.zip","Size":10,"IsDir":false}\n]';
  assert.deepEqual(parseLsjsonTree(tree), [{name: '5965039d/kit-overlay-pack.zip', size: 10}]);
  // ModTime, when rclone gives it, is the upload's time that --record keeps.
  const timed = '[{"Path":"a/k.zip","Name":"k.zip","Size":10,"ModTime":"2026-11-10T03:28:00.349324798-04:00","IsDir":false}]';
  assert.deepEqual(parseLsjsonTree(timed), [{name: 'a/k.zip', size: 10, modTime: '2026-11-10T03:28:00.349324798-04:00'}]);
});

test('the command refuses before any step: --help lists the options, files and unknown packs are refused', () => {
  const cli = (...args: string[]) => spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', ...args], {cwd: root, encoding: 'utf8'});
  const help = cli('--help');
  assert.equal(help.status, 0);
  for (const option of ['--delete-local', '--record', '--remote', '--dry-run']) assert.match(help.stdout, new RegExp(`^  ${option}\\b`, 'm'));
  assert.match(cli('packs/x.json').stderr, /not files/);
  assert.match(cli('no-such-pack').stderr, /Unknown pack: no-such-pack/);
  assert.match(cli().stderr, /Name at least one pack/);
  // A scratch state and a fake rclone: were the refusal gone, the run would reach neither R2 nor the real record.
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-record-flags-'));
  try {
    const env = {...process.env, SHIP_PACK_LOG_DIR: scratch, RCLONE: fakeRclone(scratch)};
    for (const flag of ['--dry-run', '--delete-local']) {
      const run = spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', 'halloween-cobweb', '--record', flag], {cwd: root, encoding: 'utf8', env});
      assert.equal(run.status, 1);
      assert.match(run.stderr, /--record only reads R2 .* without --dry-run and --delete-local/);
    }
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

test('ship:pack --dry-run and --record read R2 through rclone: a version there without its record is refused, one missing is not recorded', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-unrecorded-'));
  try {
    const pack = 'halloween-cobweb';
    const {version} = JSON.parse(readFileSync(path.join(root, 'packs', `${pack}.json`), 'utf8')) as {version: number};
    // A local zip or pack folder would change the answer; this test needs neither.
    if (existsSync(path.join(root, 'out', 'packs', pack)) || existsSync(path.join(root, 'out', 'deliveries', `${pack}-overlay-pack-v${version}.zip`))) return;
    writeFileSync(path.join(scratch, 'state.json'), '{}');
    const zip = `29665b30/${pack}-overlay-pack-v${version}.zip`;
    const cli = (tree: object[], ...args: string[]) => spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', pack, ...args],
      {cwd: root, encoding: 'utf8', env: {...process.env, SHIP_PACK_LOG_DIR: scratch, RCLONE: fakeRclone(scratch, tree)}});
    const dry = cli([{Path: zip, Name: path.basename(zip), Size: 10, IsDir: false}], '--dry-run');
    assert.equal(dry.status, 1, dry.stdout);
    assert(dry.stderr.includes(`${pack}: v${version} is already on R2 (cf-r2:etsy/packs/${pack}/${zip}), but state.json has no record of it`), dry.stderr);
    assert(dry.stderr.includes(`npm run ship:pack -- ${pack} --record;`), dry.stderr);
    const missing = cli([], '--record');
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /is not on R2 under cf-r2:etsy\/packs\/halloween-cobweb\/, so there is nothing to record/);
    assert.equal(readFileSync(path.join(scratch, 'state.json'), 'utf8'), '{}');
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

/** The 2026-11-01 outage: a redirect rule sent every link to a host that answered 404. */
const REDIRECT_TO_404: LinkAnswer = {redirects: [{status: 301, location: 'https://www.cacare.co/packs/kit/abcdef01/kit-overlay-pack-v1.zip'}], status: 404, length: null};

test('public link: a redirect to a 404 stops the chain, records nothing and keeps every local file', async () => {
  const w = world({linkAnswer: REDIRECT_TO_404});
  assert.equal((await shipPacks([KIT, NEXT], {...options, deleteLocal: true}, w.effects)).code, 1);
  assert.equal(w.state.kit, undefined);
  assert(!w.calls.some((call) => call.startsWith('rm ')));
  assert(w.local.has(ZIP) && w.local.has('out/packs/kit'));
  assert(w.logs.some((line) => line.startsWith(`FAILED kit: ${SHIPPED_V1.url} does not serve the zip: 301 -> ${REDIRECT_TO_404.redirects[0]!.location} -> 404; final status 404`)), w.logs.join('\n'));
  assert(w.logs.includes('not started: next'));
  assert(!w.calls.some((call) => call.includes(' next')));
});

test('public link: the success path requests the recorded url once and logs the answer', async () => {
  const w = world();
  const {code, shipped} = await shipPacks([KIT], options, w.effects);
  assert.equal(code, 0);
  assert.deepEqual(w.heads, [shipped[0]!.url]);
  assert(w.logs.includes('kit: public link answers 200 with 1000 B'), w.logs.join('\n'));
  // In order: the read-back, the link, and only then the record.
  const at = (line: string) => w.logs.findIndex((logged) => logged.startsWith(line));
  assert(at('kit: uploaded and checked') < at('kit: public link answers') && at('kit: public link answers') < at('kit: shipped'), w.logs.join('\n'));
});

test('public link: a resume with a failing link leaves the record as it was and keeps the local files', async () => {
  const w = world({state: {kit: SHIPPED_V1}, linkAnswer: REDIRECT_TO_404});
  w.local.set(ZIP, {bytes: 1000, sha256: SHA});
  w.remote.set('cf-r2:etsy/packs/kit/abcdef01', [{name: 'kit-overlay-pack-v1.zip', size: 1000}]);
  assert.equal((await shipPacks([KIT], {...options, deleteLocal: true}, w.effects)).code, 1);
  assert.deepEqual(w.heads, [SHIPPED_V1.url]);
  assert.deepEqual(w.state.kit, SHIPPED_V1);
  assert(!w.calls.some((call) => call.startsWith('rm ')));
  assert(w.local.has(ZIP));
});

test('public link: a version already shipped with nothing local left is not requested again', async () => {
  const w = world({state: {kit: SHIPPED_V1}, linkAnswer: REDIRECT_TO_404});
  assert.equal((await shipPacks([KIT], options, w.effects)).code, 0);
  assert.deepEqual(w.heads, []);
});

test('--dry-run says what the run would do: skip a version shipped with nothing local, build a record from before versions', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-dry-'));
  try {
    const pack = 'halloween-cobweb';
    const version = (JSON.parse(readFileSync(path.join(root, 'packs', `${pack}.json`), 'utf8')) as {version: number}).version;
    const dry = (record: Record<string, unknown>) => {
      writeFileSync(path.join(scratch, 'state.json'), JSON.stringify({[pack]: {sha256: SHA, key: 'k', url: 'u', bytes: 1, shippedAt: 'x', ...record}}));
      // A pack folder or zip in the checkout would change the answer; this test needs neither.
      return spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', pack, '--dry-run'], {cwd: root, encoding: 'utf8', env: {...process.env, SHIP_PACK_LOG_DIR: scratch, RCLONE: fakeRclone(scratch)}}).stdout;
    };
    if (!existsSync(path.join(root, 'out', 'packs', pack))) {
      assert.match(dry({version}), new RegExp(`^${pack} v${version}: v${version} shipped before \\(u\\); would skip it`, 'm'));
    }
    // With the version's zip on disk the answer is zip:pack --check's, which this test does not set up.
    if (!existsSync(path.join(root, 'out', 'deliveries', `${pack}-overlay-pack-v${version}.zip`))) {
      assert.match(dry({}), new RegExp(`^${pack} v${version}: v\\? shipped before \\(u\\); would run render:pack, validate:pack and zip:pack, then upload out/deliveries/${pack}-overlay-pack-v${version}\\.zip`, 'm'));
    }
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

test('--dry-run names the archived seed with render:pack\'s reuse count, or the seed it looked for and why not (#29)', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-dry-seed-'));
  try {
    const archive = path.join(scratch, 'archive');
    const read = (pack: string) => JSON.parse(readFileSync(path.join(root, 'packs', `${pack}.json`), 'utf8')) as {version: number; archiveFolder: string};
    const [seeded, unseeded] = ['checkered-backgrounds', 'galaxy-backgrounds'];
    const [a, b] = [read(seeded!), read(unseeded!)];
    assert(a.version > 1 && b.version > 1, 'both packs need a version above 1');
    const delivery = (pack: string, folder: string) => path.join(archive, folder, 'delivery', `${pack}-overlay-pack-v1`);
    mkdirSync(path.dirname(delivery(seeded!, a.archiveFolder)), {recursive: true});
    // An empty zip (its end record only) and a manifest with no files: nothing to reuse, everything to render.
    writeFileSync(`${delivery(seeded!, a.archiveFolder)}.zip`, Buffer.concat([Buffer.from('PK\x05\x06'), Buffer.alloc(18)]));
    writeFileSync(`${delivery(seeded!, a.archiveFolder)}.manifest.json`, JSON.stringify({name: seeded, files: []}));
    const record = {version: 1, sha256: SHA, key: 'k', url: 'u', bytes: 1, shippedAt: 'x'};
    writeFileSync(path.join(scratch, 'state.json'), JSON.stringify({[seeded!]: record, [unseeded!]: record}));
    // A zip of the new version in the checkout would change the answer to zip:pack --check's.
    if ([seeded, unseeded].some((pack) => existsSync(path.join(root, 'out', 'deliveries', `${pack}-overlay-pack-v${read(pack!).version}.zip`)))) return;
    const run = spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', seeded!, unseeded!, '--dry-run'],
      {cwd: root, encoding: 'utf8', env: {...process.env, SHIP_PACK_LOG_DIR: scratch, PACK_ARCHIVE_ROOT: archive, RCLONE: fakeRclone(scratch)}});
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, new RegExp(`^${seeded} v${a.version}: .*; would run render:pack seeded from ${delivery(seeded!, a.archiveFolder)}\\.zip: 0 files reused, [1-9]\\d* to render$`, 'm'));
    assert(run.stdout.includes(`; would run render:pack without a seed: looked for ${delivery(unseeded!, b.archiveFolder)}.zip, but ${unseeded}-overlay-pack-v1.zip and ${unseeded}-overlay-pack-v1.manifest.json are not in ${path.dirname(delivery(unseeded!, b.archiveFolder))}`), run.stdout);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

test('"archiveFolder" is one folder name: a path or a dot folder is refused', () => {
  const pack = (archiveFolder: string) => parsePackManifest({name: 'kit', version: 1, archiveFolder, items: [{composition: 'ChatLoop', formats: ['webm']}]});
  assert.equal(pack('Halloween Cobweb').archiveFolder, 'Halloween Cobweb');
  for (const bad of ['', 'a/b', '/abs', '..', '.']) assert.throws(() => pack(bad), /archiveFolder is one folder name/, bad);
});

test('--dry-run --delete-local names the archive folder, and refuses a pack without "archiveFolder" or a missing root', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-dry-archive-'));
  try {
    writeFileSync(path.join(scratch, 'state.json'), '{}');
    const archive = path.join(scratch, 'archive');
    mkdirSync(archive);
    const cli = (packs: string[], archiveRoot: string) => spawnSync('npx', ['tsx', 'scripts/ship-pack.ts', ...packs, '--dry-run', '--delete-local'],
      {cwd: root, encoding: 'utf8', env: {...process.env, SHIP_PACK_LOG_DIR: scratch, PACK_ARCHIVE_ROOT: archiveRoot, RCLONE: fakeRclone(scratch)}});
    const pack = 'halloween-cobweb';
    const manifest = JSON.parse(readFileSync(path.join(root, 'packs', `${pack}.json`), 'utf8')) as {version: number; archiveFolder: string};
    const zip = `${pack}-overlay-pack-v${manifest.version}`;
    const ok = cli([pack], archive);
    assert.equal(ok.status, 0, ok.stderr);
    assert(ok.stdout.includes(`archive the zip and its manifest as ${path.join(archive, manifest.archiveFolder, 'delivery', `${zip}.zip`)} and ${path.join(archive, manifest.archiveFolder, 'delivery', `${zip}.manifest.json`)}`), ok.stdout);
    // glass has no product note in the vault, so no "archiveFolder".
    const unnamed = cli([pack, 'glass'], archive);
    assert.equal(unnamed.status, 1);
    assert.match(unnamed.stderr, /packs\/glass\.json has no "archiveFolder"/);
    const missing = path.join(scratch, 'Volumes', 'Drive');
    const unmounted = cli([pack], missing);
    assert.equal(unmounted.status, 1);
    assert.match(unmounted.stderr, /which is not there .*Mount the drive, set PACK_ARCHIVE_ROOT/);
    assert(!existsSync(path.join(scratch, 'Volumes')));
    assert.deepEqual(readdirSync(archive), []);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});

/** The watch band's choice of file (hooks/rows.ts in ~/.claude/skills/watch-band): name and newest. */
const bandReads = (entry: ReturnType<typeof watchEntryOf>, names: string[]) =>
  names.filter((name) => name.startsWith(entry.progress.prefix) && name.endsWith(entry.progress.suffix));

test('the watch band follows the render log of the pack being rendered, and finds its [n/m]', async () => {
  const w = world();
  assert.equal((await shipPacks([KIT, NEXT], options, w.effects)).code, 0);
  const paths = {pid: 7, logDirectory: '/r/.cache/ship-pack', progressLog: '/r/.cache/ship-pack/progress.log'};
  // Each pack points the band at its own render log before render:pack writes to it.
  for (const pack of ['kit', 'next']) {
    const at = w.trail.indexOf(`watch ${pack}`);
    assert(at >= 0 && w.trail[at + 1] === `log ${pack}-render-pack.log`, `watch ${pack} right before its render: ${w.trail.join(', ')}`);
  }
  const logs = w.trail.filter((item) => item.startsWith('log ')).map((item) => item.slice(4));
  const entry = watchEntryOf(['kit', 'next'], 'next', paths);
  assert.deepEqual(bandReads(entry, [...logs, 'progress.log', 'rclone.log']), ['next-render-pack.log']);
  assert.equal(entry.progress.dir, paths.logDirectory);
  // The band strips prefix and suffix from the name: together they are the whole render log name.
  assert.equal(entry.progress.prefix + entry.progress.suffix, 'next-render-pack.log');
  assert.deepEqual({id: entry.id, label: entry.label, pid: entry.pid, cmd: entry.cmd, log: entry.log},
    {id: 'ship-pack-kit-next', label: 'ship:pack next (2/2 packs)', pid: 7, cmd: 'ship-pack.ts', log: paths.progressLog});
  assert.equal(watchEntryOf(['kit'], 'kit', paths).label, 'ship:pack kit');
  // The band keeps the last match of the pattern in the log render:pack writes.
  const renderLog = `${packCounter(5, 113)} out/packs/next/a.webm\n  Render: 90%\n${packCounter(6, 113)} out/packs/next/b.webm\n`;
  const found = [...renderLog.matchAll(new RegExp(entry.progress.pattern, 'g'))].map((match) => `${match[1]}/${match[2]}`);
  assert.deepEqual(found, ['6/113', '7/113']);
});

const PS = [
  '    1     0     1 /sbin/launchd',
  '  500   400   500 -zsh',
  '  610   500   610 node /x/node_modules/.bin/tsx scripts/ship-pack.ts kit',
  '  611   610   610 npm run -s render:pack -- kit',
  '  612   610   610 /bin/kill -0 611',
  `  720   700   720 /bin/zsh -c source /tmp/snap && setopt ${'X'.repeat(80)} && eval 'pkill -f tsx; sleep 1'`,
  '  721   700   721 /bin/zsh -c eval \'npm run killall-tests\'',
  '  730   700   730 /usr/bin/killall node',
  '',
].join('\n');

test('ps rows: the kill, pkill or killall running then are the suspects, never children of the run or a name that only contains kill', () => {
  const rows = parsePs(PS);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows[2], {pid: 610, ppid: 500, pgid: 610, command: 'node /x/node_modules/.bin/tsx scripts/ship-pack.ts kit'});
  assert.deepEqual(signalSuspects(rows, 610).map((row) => row.pid), [720, 730]);
});

test('a signal line names the signal, the time, the parent then and at the start, the group and the suspects', () => {
  const rows = parsePs(PS);
  const line = signalReport({signal: 'SIGTERM', pid: 610, ppid: 500, startParent: {pid: 500, command: '-zsh'}, rows, at: '2026-10-06 19:37:48'});
  assert.match(line, /^received SIGTERM at 2026-10-06 19:37:48: pid 610, ppid 500 \(`-zsh`\), pgid 610; possible senders: 720 `…X+ && eval 'pkill -f tsx; sleep 1'` \(ppid 700\); 730 `\/usr\/bin\/killall node` \(ppid 700\)$/);
  // The parent died first (the shell that started the run): ppid is launchd now, and the line says so.
  const orphan = signalReport({signal: 'SIGHUP', pid: 610, ppid: 1, startParent: {pid: 500, command: '-zsh'}, rows: rows.filter((row) => row.pid < 612), at: 't'});
  assert.match(orphan, /ppid 1, was 500 `-zsh` at the start \(that parent is gone\), pgid 610; no kill, pkill or killall was running/);
});

test('kill -TERM from outside: the run logs the signal with the sender and ends with 143', async () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ship-signal-'));
  try {
    // A fake npm that only waits: no step renders, whatever stage the signal finds the run in.
    const bin = path.join(scratch, 'bin');
    spawnSync('mkdir', [bin]);
    writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\nexec sleep 30\n');
    chmodSync(path.join(bin, 'npm'), 0o755);
    const logDir = path.join(scratch, 'logs');
    const pack = 'halloween-cobweb';
    // The run as `npm run ship:pack` starts it. Through the tsx CLI, a wrapper got the signal and SIGKILLed the
    // node child that had not answered within 30 ms: on a loaded machine, 143 with no line (BGC-37).
    const scripts = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {scripts: Record<string, string>}).scripts;
    const [program, ...script] = scripts['ship:pack']!.split(' ');
    const command = program === 'node' ? process.execPath : path.join(root, 'node_modules', '.bin', program!);
    const child = spawn(command, [...script, pack], {
      cwd: root, env: {...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: scratch, SHIP_PACK_LOG_DIR: logDir}, stdio: 'ignore',
    });
    const exited = new Promise<number | null>((resolve) => child.on('exit', (exit) => resolve(exit)));
    let sender: ReturnType<typeof spawn> | undefined;
    try {
      const progress = path.join(logDir, 'progress.log');
      for (let i = 0; i < 300 && !(existsSync(progress) && readFileSync(progress, 'utf8').includes('start ship:pack')); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      // The sender: a shell that stays on its line until the run has ended, like another session's Bash running
      // pkill then more; it waits on its stdin, not on a clock, so it is still there whenever the run reads ps.
      sender = spawn('/bin/sh', ['-c', `kill -TERM ${child.pid}; read line`]);
      const code = await exited;
      assert.equal(code, 143);
      // The step it was running got the signal too: no orphan keeps rendering (here, the fake npm's sleep).
      const orphans = spawnSync('pgrep', ['-f', `^sleep 30$`], {encoding: 'utf8'}).stdout.trim().split('\n').filter(Boolean)
        .filter((pid) => spawnSync('ps', ['-o', 'ppid=', '-p', pid], {encoding: 'utf8'}).stdout.trim() === '1');
      assert.deepEqual(orphans, []);
      const log = readFileSync(progress, 'utf8');
      // The process that got the signal logs it itself, the test as its parent: no wrapper in between.
      assert.match(log, new RegExp(`received SIGTERM at \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d: pid ${child.pid}, ppid ${process.pid} .*possible senders: .*\\b${sender.pid} \`/bin/sh -c kill -TERM ${child.pid}; read line\``));
      assert.match(log, /ps snapshot .*signal-.*\.ps\.txt/);
    } finally {
      sender?.kill('SIGKILL');
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited;
    }
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});
