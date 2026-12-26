// `npm run preview:motion -- <composition>`: a preview video without Chrome and outside the render slot (issue #36,
// BGC-53). On 2026-12-21 a kit's motion proof waited an hour and a half in the slot's queue; a preview drawn by Quick
// Look was ready in five minutes and was enough for the owner to decide. Each sampled frame becomes a static HTML page
// (scripts/static-markup.ts), Quick Look (WebKit) rasters it and ffmpeg joins them. Quick Look and the encoder are
// injected, so the tests of the plan start neither.
import {constants, existsSync} from 'node:fs';
import {copyFile, link, mkdir, rm, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parseArgs} from 'node:util';
import type {ComponentType} from 'react';
import {getAsset, getOpenGlRenderer} from '../src/catalog';
import {assetFileStem} from '../src/sizes';
import {getCompositionMetadata} from '../src/settings';
import {VIDEO_COLOR_SPACE} from './color-space';
import {FREE_SPACE_HINT, assertCanStart, frameScratchBytes} from './disk';
import {buildExportOptions, plannedRender, renderCliOptions} from './render-args';
import {frameMarkup} from './static-markup';

const LOOP_FPS = 60;
export const DEFAULT_PREVIEW_FPS = 15;
/** Divisors of the loop's 60 fps, so every sampled frame is a frame the render draws. */
export const PREVIEW_FPS = [10, 12, 15, 20, 30, 60] as const;

export const PREVIEW_HELP_TEXT = `usage: npm run preview:motion -- <composition> [options]

Writes an MP4 preview of a composition's motion without Chrome and without the render slot: Quick Look draws the
frames, ffmpeg joins them. macOS only. It is a look at the motion, not a proof: confirm the lines in Chrome
(npm run render:proof) before anything ships.

Options:
  --props file.json      saved parameters, as in render:*
  --size <id>            catalog size (also --width, --height, --bleed; npm run render:webm -- --list)
  --duration <seconds>   loop duration
  --seed <integer>       distribution seed
  --from <seconds>       where the preview starts in the loop (default 0)
  --seconds <seconds>    how long it lasts (default one whole loop); it wraps, so it can cross the loop's seam
  --fps <n>              frames drawn per second: ${PREVIEW_FPS.join(', ')} (default ${DEFAULT_PREVIEW_FPS}); equal frames are drawn once
  --out <path.mp4>       default out/review/<date>-motion-preview/<file>-preview.mp4
  --overwrite            replaces an existing file
  -h, --help             shows this help

What it cannot show:
  - Jagged thin lines under an SVG feDisplacementMap: Quick Look interpolates the displacement, Chrome moves whole pixels.
  - Canvas, WebGL, video and <Img>: they need a browser, and the composition is refused.
  - Alpha: as in every MP4, the composition sits on its backgroundColor.`;

/** Quick Look lays an HTML page out 1024 px wide and answers a square: at 1024/side, one canvas px is one image px. */
const PAGE_WIDTH = 1024;

export const pageOf = (markup: string, {width, height}: {width: number; height: number}) =>
  `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;overflow:hidden">`
  + `<div style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;transform-origin:0 0;`
  + `transform:scale(${PAGE_WIDTH / Math.max(width, height)})">${markup}</div></body></html>`;

/** What in the markup only a browser paints; Quick Look leaves it blank and reports no error. */
export const browserOnly = (markup: string): string | null => {
  const media = /<(canvas|video|audio|iframe)\b/.exec(markup);
  if (media) return `a <${media[1]}>`;
  if ((markup.match(/<img\b[^>]*>/g) ?? []).some((tag) => !/\ssrc="data:/.test(tag))) return 'an <Img>, whose picture loads in the browser';
  if ((markup.match(/<image\b[^>]*>/g) ?? []).some((tag) => !/\shref="data:/.test(tag))) return 'an SVG <image> loaded from a file';
  return null;
};

/** The loop's frames the preview shows, in order; past the last one it goes on from frame 0, as the loop does. */
export const sampleFrames = ({durationInFrames, fps, from, seconds}: {
  durationInFrames: number; fps: number; from: number; seconds: number | undefined;
}) => {
  const step = LOOP_FPS / fps;
  const start = Math.round(from * LOOP_FPS);
  const count = seconds === undefined ? Math.ceil(durationInFrames / step) : Math.max(1, Math.round(seconds * fps));
  return Array.from({length: count}, (_, i) => (start + i * step) % durationInFrames);
};

/** `pattern` holds the square rasters, numbered from 0: cropped to the canvas and written in the repo's BT.709. */
export const previewVideoArgs = ({pattern, fps, canvas, output}: {
  pattern: string; fps: number; canvas: {width: number; height: number}; output: string;
}) => {
  const space = VIDEO_COLOR_SPACE;
  return [
    '-v', 'error', '-y', '-framerate', String(fps), '-i', pattern,
    '-vf', [
      `crop=${canvas.width}:${canvas.height}:0:0`,
      `scale=out_color_matrix=${space}:out_range=tv:flags=accurate_rnd+full_chroma_int`, 'format=yuv420p',
      `setparams=range=tv:colorspace=${space}:color_primaries=${space}:color_trc=${space}`,
    ].join(','),
    '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-movflags', '+faststart', '-an', output,
  ];
};

/** Pages per Quick Look call: enough to report progress, and few on disk at once (a page may weigh 5 MB). */
const PAGES_PER_CALL = 8;
/** A page takes 1 to 2 s at a load of 100 on 8 cores; qlmanage hangs for good on a file it cannot open. */
const PAGE_TIMEOUT_MS = 30_000;

export type PreviewEffects = {
  readProps: (file: string) => Promise<unknown>;
  freeBytes: (directory: string) => number;
  /** Draws each `<name>.html` to `<name>.html.png` beside it, a square of `side` px; stops after `timeoutMs`. */
  rasterize: (pages: readonly string[], options: {side: number; timeoutMs: number}) => Promise<void>;
  encode: (args: string[]) => Promise<unknown>;
  /** Runs `task` in a new folder that is gone afterwards. */
  withScratch: (task: (directory: string) => Promise<void>) => Promise<void>;
  now: () => number;
  log: (message: string) => void;
};

const secondsFlag = (name: string, value: string | undefined, {zero}: {zero: boolean}) => {
  if (value === undefined) return undefined;
  const seconds = Number(value);
  if (value.trim() === '' || !Number.isFinite(seconds) || seconds < 0 || (!zero && seconds === 0)) {
    throw new Error(`--${name} takes ${zero ? 'zero or more' : 'a positive number of'} seconds, not "${value}".`);
  }
  return seconds;
};

const fpsFlag = (value: string | undefined) => {
  const fps = PREVIEW_FPS.find((option) => String(option) === (value ?? String(DEFAULT_PREVIEW_FPS)));
  if (fps === undefined) throw new Error(`--fps ${value} is not a divisor of the loop's ${LOOP_FPS} fps. Use ${PREVIEW_FPS.join(', ')}.`);
  return fps;
};

const {props, size, width, height, bleed, duration, seed, out, overwrite, help} = renderCliOptions;

/** The whole command. `today` names the default folder, out/review/<today>-motion-preview/. */
export const runMotionPreview = async (args: string[], {projectRoot, today, effects}: {
  projectRoot: string; today: string; effects: PreviewEffects;
}) => {
  const {values, positionals} = parseArgs({
    args, allowPositionals: true,
    options: {props, size, width, height, bleed, duration, seed, out, overwrite, help, from: {type: 'string'}, seconds: {type: 'string'}, fps: {type: 'string'}},
  });
  if (values.help) {effects.log(PREVIEW_HELP_TEXT); return;}
  const from = secondsFlag('from', values.from, {zero: true}) ?? 0;
  const seconds = secondsFlag('seconds', values.seconds, {zero: false});
  const fps = fpsFlag(values.fps);
  // The MP4 that render:mp4 would make from the same parameters: same schema, canvas and alpha rule.
  const options = buildExportOptions(
    {values: {...values, format: 'mp4', profile: 'master', 'dry-run': false}, positionals},
    values.props === undefined ? {} : await effects.readProps(values.props),
  );
  const asset = getAsset(options.compositionId);
  const {canvas} = plannedRender(options);
  const parsed = asset.schema.strict().parse({...options.props, outputFormat: 'mp4'}) as Record<string, unknown> & {durationSeconds: number};
  const {durationInFrames} = getCompositionMetadata({durationSeconds: parsed.durationSeconds, outputFormat: 'mp4'}, canvas);
  const refuse = (what: string) => new Error(`${asset.id} draws with ${what}, which Quick Look leaves blank. Use npm run render:proof (docs/export.md).`);
  if (getOpenGlRenderer(asset) !== null) throw refuse('WebGL');

  const output = path.resolve(values.out ?? path.join(projectRoot, 'out', 'review', `${today}-motion-preview`,
    `${assetFileStem({id: asset.id, kind: asset.kind, props: parsed, preset: options.propsName})}-preview.mp4`));
  if (!output.endsWith('.mp4')) throw new Error(`The preview is an MP4: ${path.basename(output)} must end in .mp4.`);
  if (!values.overwrite && existsSync(output)) throw new Error(`${output} already exists. Use --overwrite to replace it.`);

  const frames = sampleFrames({durationInFrames, fps, from, seconds});
  const side = Math.max(canvas.width, canvas.height);
  assertCanStart({
    free: effects.freeBytes(output), estimate: frameScratchBytes({format: 'mp4', canvas: {width: side, height: side}, frames: frames.length}),
    where: path.dirname(output), then: FREE_SPACE_HINT,
  });
  effects.log(`${asset.id}: ${canvas.width}×${canvas.height}, ${frames.length} frames at ${fps} fps (${(frames.length / fps).toFixed(1)} s of a ${durationInFrames / LOOP_FPS} s loop), Quick Look, no Chrome.`);

  await effects.withScratch(async (scratch) => {
    const started = effects.now();
    /** The page of each frame, in the video's order: a drawing that is held, or comes back, is one page. */
    const order: string[] = [];
    let batch: string[] = [];
    const draw = async () => {
      const missing = () => batch.filter((page) => !existsSync(`${page}.png`));
      // On a loaded machine Quick Look may miss its time once; a page it misses twice is a failure.
      for (let attempt = 0; attempt < 2 && missing().length > 0; attempt++) {
        await effects.rasterize(missing(), {side, timeoutMs: PAGE_TIMEOUT_MS * missing().length});
      }
      if (missing().length > 0) {
        throw new Error(`Quick Look did not draw ${missing().length} of ${batch.length} frames, in two tries. Run again, or use npm run render:proof.`);
      }
      for (const page of batch) await rm(page);
      batch = [];
      const spent = (effects.now() - started) / 1000;
      effects.log(`  ${order.length}/${frames.length} frames, ${Math.round(spent)} s, about ${Math.round(spent / order.length * (frames.length - order.length))} s left`);
    };
    for (const frame of frames) {
      const markup = frameMarkup({
        component: asset.component as unknown as ComponentType<Record<string, unknown>>, props: parsed, frame, ...canvas, fps: LOOP_FPS, durationInFrames,
      });
      const blank = browserOnly(markup);
      if (blank !== null) throw refuse(blank);
      const page = path.join(scratch, `${createHash('sha256').update(markup).digest('hex')}.html`);
      if (!order.includes(page)) {
        await writeFile(page, pageOf(markup, canvas));
        batch.push(page);
      }
      order.push(page);
      if (batch.length === PAGES_PER_CALL) await draw();
    }
    if (batch.length > 0) await draw();
    const drawings = new Set(order).size;
    if (drawings === 1 && order.length > 1) {
      throw new Error(`Every frame of ${asset.id} here is the same drawing: nothing moves in this stretch, or its picture loads in the browser, which Quick Look does not wait for. Use npm run render:proof (docs/export.md).`);
    }

    const numbered = path.join(scratch, 'frames');
    await mkdir(numbered);
    for (const [index, page] of order.entries()) await link(`${page}.png`, path.join(numbered, `${index}.png`));
    const video = path.join(scratch, 'preview.mp4');
    await effects.encode(previewVideoArgs({pattern: path.join(numbered, '%d.png'), fps, canvas, output: video}));
    await mkdir(path.dirname(output), {recursive: true});
    await copyFile(video, output, values.overwrite ? 0 : constants.COPYFILE_EXCL);
    effects.log(`Preview: ${path.relative(process.cwd(), output)} (${drawings} drawings, ${Math.round((effects.now() - started) / 1000)} s). A look at the motion: confirm the lines in Chrome with npm run render:proof.`);
  });
};
