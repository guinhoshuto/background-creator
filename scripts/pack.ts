import {access, mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {freeBytes as diskFreeBytes, existingAncestor, realWaitClock, type DiskWait} from './disk';
import {createBundle, exportAsset, findScratchDirectories, projectRoot, removeScratchDirectories} from './export';
import {watchPackCode} from './pack-code';
import {
  ACCEPT_WITH_OVERWRITE, dryRunReport, existingManifestFile, filterPlan, finishedFiles, parsePackManifest, planPack, realPackDeps, recordedFiles,
  runPack, scratchText, staleText,
} from './pack-plan';
import {transcodeFromMaster} from './pack-master';
import {checkSeedOptions, openSeed} from './pack-seed';
import {packExitCode, packResumeCommand, parseSince, takePackSlot} from './pack-slot';
import {openSources} from './pack-sources';
import {runToEnd} from './process';
import {watchSignalLine} from './signal-line';

const PACK_HELP_TEXT = `usage: npm run render:pack -- <name|file.json> [options]

Builds a pack in out/packs/<name>/ from packs/<name>.json (or the given file),
exporting one file at a time and writing out/packs/<name>/manifest.json.
The pack folder is a working folder; the buyer gets the zip: npm run zip:pack -- <name>.

Options:
  --dry-run        lists every planned file with its file dimensions, then the estimated size
                   and render time per variant and for the whole plan, without rendering
  --only <text>    exports only the files whose path contains the text
  --overwrite      replaces existing files (without it, finished files are skipped)
  --accept-stale   keeps the finished files drawn by other code than the checkout's, and copies the
                   seed's, recording them as current. Without it, a finished file whose drawing code
                   changed after its render stops the run, which names it, and a seed's is rendered.
                   Not with --overwrite
  --seed <path>    copies the missing files that an earlier build of the pack rendered from the same
                   props and drawing code instead of rendering them: its folder (out/packs/<name>/ with manifest.json)
                   or its delivery zip (with <zip name>.manifest.json beside it, or a manifest.json
                   inside); every copy is checked (size, CRC-32 from a zip), and a failed one renders.
                   --dry-run marks those files (from seed) and prints how many are reused and rendered.
                   Not with --overwrite
  --seed-name <old-name>
                   reuse a renamed pack from --seed. The seed manifest must name the old pack.
                   Example: npm run render:pack -- new-name --seed out/packs/old-name --seed-name old-name --dry-run
  --wait-disk      below the disk floor, gives the render slot back and waits for space (a check every
                   5 min, each wait up to 6 h) instead of exiting; one line in the log per wait
  --since <date>   when the first attempt of this pack started (ISO date and time, like
                   2026-12-23T16:03:00Z): a run that starts again keeps that place in the render
                   slot's queue, and its wait counts from then
  -h, --help       shows this help

Between two files, a product job waiting for the render slot goes first, and the pack takes the slot
again in its first place. After 30 min of waiting it stops giving way for one window: 5 min and at
least one file. Under render-slot run the slot stays the parent's.

The run keeps the scripts it started with. When scripts/pack-slot.ts, scripts/render-slot.ts,
scripts/pack.ts or scripts/render-turn.ts differs from the local origin/main, one line in the log says
so, at the start and each time the pack takes the slot again. npm run pack:status lists every running
pack.

Exit codes: 0 done, 1 an error, 75 the render slot's queue gave up after 4 h (nothing failed: run it
again, with --since to keep its place).`;

const fromRoot = (relative: string) => path.join(projectRoot, relative);

const exists = async (file: string) => {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
};

const readJson = async (relative: string) => {
  const target = fromRoot(relative);
  if (!await exists(target)) return null;
  return JSON.parse(await readFile(target, 'utf8')) as unknown;
};

const main = async () => {
  // The first signal listener, before the slot's and the queue's: an outside signal is logged, then they exit.
  let resumeCommand: string | undefined;
  watchSignalLine({resumeCommand: () => resumeCommand});
  // The scripts this process has loaded, hashed before anything can change them in the checkout.
  const packCode = watchPackCode(projectRoot, (message) => console.log(message));
  const args = process.argv.slice(2);
  const {values, positionals, tokens} = parseArgs({
    args, allowPositionals: true, tokens: true,
    options: {
      'dry-run': {type: 'boolean', default: false},
      only: {type: 'string'},
      overwrite: {type: 'boolean', default: false},
      'accept-stale': {type: 'boolean', default: false},
      'wait-disk': {type: 'boolean', default: false},
      seed: {type: 'string'},
      'seed-name': {type: 'string'},
      since: {type: 'string'},
      help: {type: 'boolean', short: 'h'},
    },
  });
  if (values.help) {console.log(PACK_HELP_TEXT); return;}
  if (positionals.length !== 1) throw new Error('Name one pack: npm run render:pack -- <name|file.json>. Use --help.');
  checkSeedOptions(values.seed, values.overwrite, values['seed-name']);
  if (values['accept-stale'] && values.overwrite) throw new Error(ACCEPT_WITH_OVERWRITE);
  const since = values.since === undefined ? undefined : parseSince(values.since);
  const file = existingManifestFile(positionals[0]!);
  const manifest = parsePackManifest(JSON.parse(await readFile(file, 'utf8')));
  // The whole plan, before --only: the manifest keeps only the entries it has.
  const fullPlan = planPack(manifest, realPackDeps);
  const plan = filterPlan(fullPlan, values.only);
  // Check the source name before taking the slot, even for an explicit rename.
  const seed = values.seed === undefined ? undefined : await openSeed(path.resolve(values.seed), manifest.name, values.seed, values['seed-name']);

  const packRoot = path.posix.join('out', 'packs', manifest.name);
  const packDirectory = fromRoot(packRoot);
  // Scratch directories live outside the pack folder, on the same disk (out/) so results link or rename.
  const scratchDirectory = fromRoot(path.posix.join('out', '.scratch', 'packs', manifest.name));
  // Older runs put them inside the pack itself: both places are swept.
  const scratchRoots = [packDirectory, scratchDirectory];

  // A master's files are not drawn by the repo's code, so they have no sources to read.
  const compositions = plan.filter((entry) => entry.master === undefined).map((entry) => entry.composition);
  let sourcesHash = openSources(projectRoot, compositions);
  const acceptStale = values['accept-stale'];
  const existing = new Set<string>();
  for (const entry of plan) if (await exists(fromRoot(entry.output))) existing.add(entry.output);
  const recorded = recordedFiles(await readJson(path.posix.join(packRoot, 'manifest.json')), packRoot);
  // Before the wait for the slot, which can last hours; runPack looks again when it starts.
  const refuseStale = () => {
    const {stale} = finishedFiles({plan, existing, recorded, sourcesHash});
    if (stale.length > 0 && !acceptStale && !values.overwrite) throw new Error(staleText(stale));
  };

  if (values['dry-run']) {
    console.log(`Pack: ${manifest.name} (profile ${manifest.profile ?? 'master'})`);
    console.log(dryRunReport({plan, existing, recorded, sourcesHash, acceptStale, ...(seed === undefined ? {} : {seed})}));
    // A dry run changes nothing: it only says what the real run will clean up.
    const leftovers = (await Promise.all(scratchRoots.map(findScratchDirectories))).flat();
    if (leftovers.length > 0) console.log(scratchText(leftovers.length, 'will-be-removed'));
    refuseStale();
    return;
  }
  refuseStale();

  const statTarget = () => existingAncestor(packDirectory);
  // One bundle for the whole pack; exportAsset reuses its serveUrl for every file.
  let serveUrl: string | undefined;
  // Before the first wait for the slot, which can last hours.
  packCode.record(manifest.name);
  packCode.compare();
  // Taken after --dry-run and --help have returned, as a waiter that cedes, up to a limit (scripts/pack-slot.ts):
  // between files it goes to a product job waiting for it, and --wait-disk lends it out while it waits. Each time it
  // comes back, the bundle is made again: meanwhile `npm run clean -- --apply` may have deleted .cache/bundle, or
  // another render rewritten it.
  const firstAttempt = since ?? Date.now();
  resumeCommand = packResumeCommand(args, tokens, firstAttempt);
  const slot = await takePackSlot({since: firstAttempt});
  const diskWait: DiskWait = {
    ...realWaitClock,
    withoutSlot: async (wait) => {
      await slot.withoutSlot(wait);
      serveUrl = undefined;
      packCode.compare();
    },
  };
  const bundleNow = () => {
    // Read before the bundle: an edit between the two leaves a hash that says stale, never one that hides it.
    sourcesHash = openSources(projectRoot, compositions);
    return createBundle();
  };
  try {
    // The wait for the slot may have been long: the code that counts is the one there is now.
    sourcesHash = openSources(projectRoot, compositions);
    await runPack({
      manifest, plan, fullPlan, overwrite: values.overwrite, acceptStale, deps: realPackDeps, target: positionals[0]!,
      ...(values['wait-disk'] ? {diskWait} : {}),
      ...(seed === undefined ? {} : {seed}),
      diskLabel: path.relative(process.cwd(), statTarget()) || '.',
      effects: {
        exists: (relative) => exists(fromRoot(relative)),
        freeBytes: async () => diskFreeBytes(statTarget()),
        exportFile: async (entry, overwrite) => {
          if (entry.master !== undefined) {
            // An approved master: FFmpeg with the profile's settings, no bundle and no browser.
            await transcodeFromMaster({
              file: entry, masterPath: path.resolve(projectRoot, entry.master.file), output: fromRoot(entry.output),
              overwrite, scratchDirectory, log: (message) => console.log(`  ${message}`),
            });
            return;
          }
          serveUrl ??= await bundleNow();
          // The parsed props, every key spelled out: the Studio's saved defaults never leak into a pack.
          await exportAsset({
            compositionId: entry.composition, format: entry.format, props: entry.exportProps,
            output: fromRoot(entry.output), overwrite, serveUrl, scratchDirectory,
            ...(entry.frame === undefined ? {} : {frame: entry.frame}),
            ...(entry.profile === undefined ? {} : {profile: entry.profile}),
            onProgress: (message) => console.log(`  ${message}`),
          });
        },
        readJson,
        sourcesHash: (composition) => sourcesHash(composition),
        fileBytes: async (relative) => (await stat(fromRoot(relative))).size,
        remove: (relative) => rm(fromRoot(relative), {force: true}),
        writeManifest: async (relative, data) => {
          const target = fromRoot(relative);
          await mkdir(path.dirname(target), {recursive: true});
          // Write-then-rename: an interrupted build never leaves a half-written manifest behind.
          const temporary = `${target}.tmp`;
          await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
          await rename(temporary, target);
        },
        sweepScratch: () => removeScratchDirectories(scratchRoots),
        ...(seed === undefined ? {} : {seedFile: (file, entry) => seed.copy(entry, fromRoot(file.output))}),
        betweenFiles: async (wrote) => {
          if (!await slot.giveWay(wrote)) return;
          serveUrl = undefined;
          packCode.compare();
        },
        log: (message) => console.log(message),
      },
    });
  } finally {
    resumeCommand = undefined;
    slot.release();
  }
};

runToEnd(main, {exitCodeOf: packExitCode});
