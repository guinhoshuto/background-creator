import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {FREE_SPACE_HINT, assertCanStart, freeBytes, realWaitClock, startWaitingLine, waitForFloor} from './disk';
import {projectRoot} from './export';
import {listingCutArgs, mockVideoArgs, parseMockNames, planMockVideos} from './mock-video';
import {parsePackManifest, planPack, realPackDeps, type PlannedFile} from './pack-plan';
import {ffmpegPath, runProcess} from './process';
import {acquireRenderSlot, currentCommand} from './render-slot';
import {buildKitJob} from './stills-job';
import {runStills} from './stills-run';

const HELP_TEXT = `npm run qa:kit -- <pack> [options]

Visual QA of a pack without rendering it: one still per file the pack plans, at each frame, a
contact sheet per kind, a light sheet and stream mockups, in out/review/<date>-qa-<pack>/, with
index.html, the review page titled with the pack that captions every image (QHM-03) to quote back.

Options:
  --frames <a,b>  frames to render (default: 0 and 43% of the background's loop)
  --video <mocks> instead of the stills, animated stream mockups (all, or names such as
                  mock-chatting) built from the pack's .webm files, one loop long (a piece the
                  pack ships only as .png stays still); a missing piece is rendered first with
                  render:pack. A loop over 14.5 s also gets a <mock>-listing.mp4 for the
                  listing video, its last second faded into frame 0
  --wait-disk     with --video, below the disk floor waits for space instead of exiting: each
                  render:pack it runs for a missing piece gets the flag, and the compositing gives
                  the render slot back while it waits (a check every 5 min, each wait up to 6 h);
                  one line in the log per wait
  --dry-run       write job.json and list the stills, render nothing
  --no-wait       fail instead of waiting when another render is running on this machine
  -h, --help      show this help`;

/** About 6 MB per second of 1920×1080 at CRF 14, with room to spare. */
const VIDEO_BYTES_PER_SECOND = 8 * 1024 ** 2;

const mockVideos = async ({target, plan, names, outDir, dryRun, waitDisk}: {
  /** The pack as the command line named it (a name or a .json path), passed on to render:pack. */
  target: string; plan: readonly PlannedFile[]; names: string[]; outDir: string; dryRun: boolean; waitDisk: boolean;
}) => {
  const videos = planMockVideos(plan, names);
  const fromRoot = (relative: string) => path.join(projectRoot, relative);
  const needed = [...new Set(videos.flatMap((video) => [video.base, ...video.layers.map((layer) => layer.file)]))];
  const missing = needed.filter((file) => !existsSync(fromRoot(file)));
  const seconds = videos.reduce((sum, video) => sum + video.frames / video.fps, 0);
  for (const video of videos) console.log(`${video.name}: ${video.frames} frames at ${video.fps} fps${listingCutArgs(video, '', '') ? ', plus a listing cut' : ''}`);
  for (const file of missing) console.log(`  to render first: ${file}`);
  if (dryRun) return;
  // Each piece through the official pack renderer, which takes the render slot itself; --wait-disk goes along, so a
  // piece below the floor waits there for space instead of stopping the mockups (BGC-41).
  for (const file of missing) {
    const packArgs = [path.join(projectRoot, 'scripts', 'pack.ts'), target, '--only', file, ...(waitDisk ? ['--wait-disk'] : [])];
    const run = spawnSync(process.execPath, [...process.execArgv, ...packArgs], {stdio: 'inherit'});
    if (run.status !== 0) throw new Error(`render:pack stopped on ${file}; nothing was composited.`);
  }
  mkdirSync(outDir, {recursive: true});
  const estimate = seconds * 2 * VIDEO_BYTES_PER_SECOND;
  const assertFloor = (free: number) => assertCanStart({free, estimate, where: path.relative(process.cwd(), outDir), then: FREE_SPACE_HINT});
  // Without --wait-disk the floor refuses before any wait for the slot, as it always has.
  if (!waitDisk) assertFloor(freeBytes(outDir));
  const takeSlot = () => acquireRenderSlot({command: currentCommand()});
  let slot = await takeSlot();
  try {
    // With it, the floor is read with the slot in hand, and the wait lends the slot out, as in validate:exports:
    // `npm run clean -- --apply`, the way out of a full disk, waits for the slot.
    if (waitDisk) {
      await waitForFloor({
        assertFloor, waitingLine: (free) => startWaitingLine(free, estimate), freeBytes: async () => freeBytes(outDir),
        log: (message) => console.log(message),
        diskWait: {
          ...realWaitClock,
          withoutSlot: async (wait) => {
            slot.release();
            await wait();
            slot = await takeSlot();
          },
        },
      });
    }
    for (const video of videos) {
      const output = path.join(outDir, `${video.name}.mp4`);
      await runProcess(ffmpegPath(), mockVideoArgs(video, fromRoot, output));
      console.log(`✓ ${path.relative(process.cwd(), output)}`);
      const cut = path.join(outDir, `${video.name}-listing.mp4`);
      const cutArgs = listingCutArgs(video, output, cut);
      if (!cutArgs) continue;
      await runProcess(ffmpegPath(), cutArgs);
      console.log(`✓ ${path.relative(process.cwd(), cut)}`);
    }
  } finally {
    // Also after a wait that gave up with the slot given back: a release only frees a slot this process holds.
    slot.release();
  }
};

const main = async () => {
  const {values, positionals} = parseArgs({
    args: process.argv.slice(2), allowPositionals: true,
    options: {
      frames: {type: 'string'}, video: {type: 'string'}, 'dry-run': {type: 'boolean', default: false},
      'no-wait': {type: 'boolean', default: false}, 'wait-disk': {type: 'boolean', default: false},
      help: {type: 'boolean', short: 'h'},
    },
  });
  if (values.help) {console.log(HELP_TEXT); return;}
  if (positionals.length !== 1) throw new Error('Pass one pack: npm run qa:kit -- <pack>. Use --help.');
  const target = positionals[0]!;
  const file = target.endsWith('.json') ? path.resolve(target) : path.join(projectRoot, 'packs', `${target}.json`);
  if (!existsSync(file)) throw new Error(`Pack not found: ${path.relative(process.cwd(), file) || file}.`);
  const manifest = parsePackManifest(JSON.parse(readFileSync(file, 'utf8')));
  const plan = planPack(manifest, realPackDeps);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const outDir = path.join(projectRoot, 'out', 'review', `${today}-qa-${manifest.name}`);
  if (values.video !== undefined) {
    if (values.frames !== undefined) throw new Error('--frames picks stills; --video renders whole loops. Pass one of them.');
    await mockVideos({target, plan, names: parseMockNames(values.video), outDir, dryRun: values['dry-run'], waitDisk: values['wait-disk']});
    return;
  }
  if (values['wait-disk']) throw new Error('--wait-disk waits for the disk floor before the --video mockups; the stills do not take it. Pass --video, or drop --wait-disk.');
  const frames = values.frames?.split(',').map((value) => {
    const frame = Number(value.trim());
    if (!Number.isInteger(frame)) throw new Error(`--frames takes whole numbers separated by commas, not "${value}".`);
    return frame;
  });
  const job = buildKitJob(plan, frames ? {frames} : {});
  mkdirSync(outDir, {recursive: true});
  const jobFile = path.join(outDir, 'job.json');
  writeFileSync(jobFile, `${JSON.stringify(job, null, 1)}\n`);
  await runStills({jobFile, dryRun: values['dry-run'], wait: !values['no-wait']});
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
