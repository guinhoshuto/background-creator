// `npm run render:proof -- <list.json>`: several short videos in one process and one render slot (BGC-56).
// Each render:* takes its own place in the slot's queue: on 2026-12-22 a proof of four short videos
// waited 24, 70, 50 and 26 minutes, one queue per video. The list is checked whole before it queues
// (props, names, existing files, estimated time), so a mistake never costs a turn. Every effect is
// injected, so the tests render nothing.
import path from 'node:path';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {exportProfileSchema, outputFormatSchema} from '../src/settings';
import {FREE_SPACE_HINT, assertCanGoOn, assertCanStart, gibibytes} from './disk';
import {resolveExport, type ExportOptions} from './export';
import {diskNeed, estimateSeconds, timeText} from './pack-estimate';
import {buildExportOptions, parseRenderArgs, plannedRender} from './render-args';
import {resolveOutDir, stillSchema} from './stills-job';

/**
 * The longest estimate one list may have. The slot is not given back between the videos, so this is
 * what a list may cost the other sessions. The two real proofs of four videos that preceded the command
 * fit: Corner Store (three WebM and an MP4 of 4 s) estimates at 10.3 min and Cut and Paste Zine (WebM
 * with alpha of 5, 8, 8 and 8 s), the one in the issue, at 14.6. It is a limit on the estimate, not on the
 * clock: the second one took 26 min of rendering, on a loaded machine.
 */
export const PROOF_LIMIT_SECONDS = 15 * 60;

export const PROOF_HELP_TEXT = `usage: npm run render:proof -- <list.json> [options]

Renders a list of short videos one after the other in a single render slot, with one bundle: the list
enters the slot's queue once. Refused before the queue when its estimated time passes ${PROOF_LIMIT_SECONDS / 60} min.

The list:
  {"videos": [
    {"name": "chat", "id": "ChatLoop", "format": "webm", "preset": "chat-neon", "size": "chat-standard"},
    {"name": "night", "id": "HalloweenLoop", "format": "mp4", "props": {"durationSeconds": 4}, "profile": "delivery"}
  ]}
  name      the file's name, without the extension
  id        the composition (npm run render:webm -- --list)
  format    webm (default), mp4 or gif; stills go in npm run stills, and MOV has no measured time
  preset    a file in presets/, without .json
  props     parameters over the preset (durationSeconds, seed, width…)
  size      catalog size, over the props' width and height; the props' own bleed stays
  profile   master (default) or delivery, as in render:*
  "outDir", beside "videos", is relative to the list; default out/review/<date>-<list>/

Options:
  --dry-run     prints each video with its estimated time, and says whether the time limit, an existing
                file or the disk floor would refuse the list; renders nothing and does not queue
  --overwrite   replaces existing files
  -h, --help    shows this help`;

export const proofVideoSchema = stillSchema.pick({name: true, id: true, preset: true, size: true, props: true}).extend({
  format: outputFormatSchema.default('webm'),
  profile: exportProfileSchema.default('master'),
}).strict();

export const proofListSchema = z.object({
  outDir: z.string().min(1).optional().describe('Relative to the list file; default out/review/<date>-<list file name>/ in the project'),
  videos: z.array(proofVideoSchema).min(1),
}).strict();

export type ProofList = z.infer<typeof proofListSchema>;
type ProofVideo = ProofList['videos'][number];

export type PlannedVideo = {
  name: string;
  /** What exportAsset gets: the options render:<format> would build from the same parameters. */
  options: ExportOptions & {output: string};
  sidecar: string | null;
  planned: ReturnType<typeof plannedRender>;
  seconds: number;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const parseProofList = (raw: unknown): ProofList => {
  const result = proofListSchema.safeParse(raw);
  if (!result.success) throw new Error(`Invalid list (see npm run render:proof -- --help):\n${z.prettifyError(result.error)}`);
  return result.data;
};

const planVideo = (video: ProofVideo, preset: Record<string, unknown>, {outDir, overwrite}: {outDir: string; overwrite: boolean}): PlannedVideo => {
  if (video.format === 'png') throw new Error('a still is not a video; npm run stills renders many in one slot.');
  const output = path.join(outDir, `${video.name}.${video.format}`);
  const bleed = video.size === undefined ? undefined : video.props?.bleed;
  // Through the command line of render:*, so a video of the list is the file that command makes.
  const options = buildExportOptions(parseRenderArgs([
    video.id, '--format', video.format, '--profile', video.profile, '--out', output,
    ...(video.size === undefined ? [] : ['--size', video.size]),
    ...(bleed === undefined ? [] : [`--bleed=${String(bleed)}`]),
    ...(overwrite ? ['--overwrite'] : []),
  ]), {...preset, ...video.props});
  const {sidecar} = resolveExport(options);
  const planned = plannedRender(options);
  const seconds = estimateSeconds(planned);
  if (seconds === null) throw new Error(`${video.format} has no measured render time, so the limit cannot be checked; use npm run render:${video.format}.`);
  return {name: video.name, options: {...options, output}, sidecar, planned, seconds};
};

/** Every video resolved, or one error naming all that is wrong: a list is fixed once, not once per run. */
export const planProof = async (list: ProofList, {outDir, overwrite, readPreset}: {
  outDir: string; overwrite: boolean; readPreset: (name: string) => Promise<Record<string, unknown>>;
}): Promise<PlannedVideo[]> => {
  const plan: PlannedVideo[] = [];
  const problems: string[] = [];
  const taken = new Set<string>();
  for (const video of list.videos) {
    try {
      const planned = await planVideo(video, video.preset === undefined ? {} : await readPreset(video.preset), {outDir, overwrite});
      // Lower case: the Mac's disk takes Chat.webm and chat.webm for one file.
      const key = planned.options.output.toLowerCase();
      if (taken.has(key)) throw new Error(`another video already writes ${path.basename(planned.options.output)}; give each one its name.`);
      taken.add(key);
      plan.push(planned);
    } catch (error) {
      problems.push(`${video.name} (${video.id}): ${messageOf(error)}`);
    }
  }
  if (problems.length > 0) throw new Error(`Nothing rendered; fix these videos first:\n- ${problems.join('\n- ')}`);
  return plan;
};

const totalSeconds = (plan: readonly PlannedVideo[]) => plan.reduce((sum, video) => sum + video.seconds, 0);
const count = (videos: number) => `${videos} ${videos === 1 ? 'video' : 'videos'}`;

/** One line per video, then the total. */
export const proofEstimateText = (plan: readonly PlannedVideo[]) => [
  ...plan.map(({name, options, planned, seconds}) =>
    `  ${name}: ${options.compositionId}, ${planned.format}, ${planned.canvas.width}×${planned.canvas.height}, ${planned.frames} frames, ${timeText(seconds)}`),
  `  total: ${count(plan.length)}, ${timeText(totalSeconds(plan))} (an estimate: a single video can be off by half or three times)`,
].join('\n');

/** Refuses a list estimated above PROOF_LIMIT_SECONDS, with the estimate and the ways out. */
export const assertWithinLimit = (plan: readonly PlannedVideo[]) => {
  const total = totalSeconds(plan);
  if (total <= PROOF_LIMIT_SECONDS) return;
  // One decimal: rounded to the minute, a list just over the limit would read "~15 min, above 15 min".
  throw new Error([
    `This list needs about ${(Math.ceil(total / 6) / 10).toFixed(1)} min of rendering, above the ${PROOF_LIMIT_SECONDS / 60} min one list may hold the render slot:`,
    proofEstimateText(plan),
    'Shorten the videos (props.durationSeconds), use a smaller size, or split the list: each part enters the queue once.',
  ].join('\n'));
};

/** Every side effect of `npm run render:proof`. */
export type ProofEffects = {
  readJson: (file: string) => Promise<unknown>;
  exists: (file: string) => Promise<boolean>;
  /** Free bytes on the disk that holds `directory`. */
  freeBytes: (directory: string) => number;
  /** Runs `task` holding the machine-wide render slot. */
  withRenderSlot: (task: () => Promise<void>) => Promise<void>;
  createBundle: () => Promise<string>;
  exportAsset: (options: ExportOptions) => Promise<unknown>;
  now: () => number;
  log: (message: string) => void;
};

/** The whole command. `today` names the default folder, out/review/<today>-<list>/. */
export const runProof = async (args: string[], {projectRoot, today, effects}: {projectRoot: string; today: string; effects: ProofEffects}) => {
  const {values, positionals} = parseArgs({
    args, allowPositionals: true,
    options: {'dry-run': {type: 'boolean', default: false}, overwrite: {type: 'boolean', default: false}, help: {type: 'boolean', short: 'h'}},
  });
  if (values.help) {effects.log(PROOF_HELP_TEXT); return;}
  if (positionals.length !== 1) throw new Error('Pass one list: npm run render:proof -- <list.json>. Use --help.');
  const listFile = path.resolve(positionals[0]!);
  const list = parseProofList(await effects.readJson(listFile));
  const outDir = resolveOutDir(list, listFile, projectRoot, today);
  const plan = await planProof(list, {
    outDir, overwrite: values.overwrite,
    readPreset: async (name) => {
      const file = path.join(projectRoot, 'presets', `${name}.json`);
      if (!await effects.exists(file)) throw new Error(`preset not found: presets/${name}.json`);
      return await effects.readJson(file) as Record<string, unknown>;
    },
  });
  assertWithinLimit(plan);
  if (!values.overwrite) {
    const existing: string[] = [];
    for (const {options, sidecar} of plan) {
      for (const file of [options.output, ...(sidecar === null ? [] : [sidecar])]) if (await effects.exists(file)) existing.push(file);
    }
    if (existing.length > 0) throw new Error(`These files already exist:\n- ${existing.join('\n- ')}\nUse --overwrite to replace them, or take their videos out of the list.`);
  }

  const where = path.relative(process.cwd(), outDir) || '.';
  // The frames of a video go once it is encoded, so the disk must hold the largest one, not their sum.
  const need = Math.max(...plan.map(({planned}) => diskNeed(planned)));
  effects.log(`${proofEstimateText(plan)}\n  folder: ${where}/`);
  if (values['dry-run']) {
    const free = effects.freeBytes(outDir);
    try {
      assertCanStart({free, estimate: need, where, then: FREE_SPACE_HINT});
    } catch (error) {
      throw new Error(`Dry run: this list would be refused. ${messageOf(error)}`);
    }
    effects.log(`  disk while rendering: up to ${gibibytes(need)}; ${gibibytes(free)} free, the disk floor lets it start.`);
    return;
  }

  await effects.withRenderSlot(async () => {
    const started = effects.now();
    // Measured inside the slot: a list that waited hours for another render sees the disk it left.
    assertCanStart({free: effects.freeBytes(outDir), estimate: need, where, then: FREE_SPACE_HINT});
    const serveUrl = await effects.createBundle();
    const failed: string[] = [];
    for (const [index, {name, options, planned}] of plan.entries()) {
      if (index > 0) {
        const left = plan.slice(index).map((video) => video.name).join(', ');
        assertCanGoOn({free: effects.freeBytes(outDir), estimate: diskNeed(planned), where, then: `Free space (npm run clean -- --apply) and run again with the videos left: ${left}.`});
      }
      effects.log(`[${index + 1}/${plan.length}] ${name}`);
      try {
        await effects.exportAsset({...options, serveUrl, onProgress: (message) => effects.log(`  ${message}`)});
      } catch (error) {
        // The others still render: the list may have waited an hour for this turn.
        failed.push(name);
        effects.log(`  ${name} failed: ${messageOf(error)}`);
      }
    }
    effects.log(`${plan.length - failed.length} of ${count(plan.length)} in ${timeText((effects.now() - started) / 1000)} (estimated ${timeText(totalSeconds(plan))}) → ${where}/`);
    if (failed.length > 0) throw new Error(`Failed: ${failed.join(', ')} (the errors are above). Run again with only ${failed.length === 1 ? 'that video' : 'those videos'} in the list.`);
  });
};
