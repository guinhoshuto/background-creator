// Pure half of `npm run stills`: the job format, the props each still renders with, the image
// operations (alpha stats, diffs, contact sheets, stream mockups) and the kit job that `npm run
// qa:kit` builds from a pack. No bundle, no browser, no disk writes: tests cover all of it.
import path from 'node:path';
import {PNG} from 'pngjs';
import {z} from 'zod';
import {outputFormatSchema, type OutputFormat} from '../src/settings';
import type {PlannedFile} from './pack-plan';
import {MAX_CROP, backdropColor, boxProblem, cropImage, regionStats, type RegionStats} from './pixel-stats';
import {GRID_SCENES, GRID_SCENES_16X9, GRID_SCENES_BAR_COLORS, ONE_LOOK_SCENES, PAPER_BAR_SCENES, SCHEME_SCENES, type StreamScene} from '../src/stream-grid';

/** Sheets and mockups are for people and for agents that read images: never wider than this. */
export const MAX_SHEET_WIDTH = 1600;

const name = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Use letters, digits, dot, hyphen and underscore (it becomes a file name).');
const outFile = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*\.png$/, 'Use a relative .png path inside outDir.')
  .refine((value) => !value.split('/').includes('..'), 'Stay inside outDir: no "..".');
const backdrop = z.union([z.enum(['checker', 'dark', 'light']), z.string().regex(/^#[0-9a-fA-F]{6}$/)]);

export const stillSchema = z.object({
  name,
  id: z.string().min(1).describe('Composition id, e.g. ChatLoop or WebGLLoop'),
  preset: z.string().regex(/^[a-z0-9-]+$/).optional().describe('File in presets/, without .json'),
  size: z.string().min(1).optional().describe('Named size (chat, block and border only)'),
  props: z.record(z.string(), z.unknown()).optional().describe('Props applied over the preset'),
  previewFormat: outputFormatSchema.optional().describe('Render a PNG using this format\'s alpha policy; default png. Use mp4 to inspect a green-screen composite.'),
  frame: z.number().int().default(0).describe('Frame; negative counts from the end (-1 is the last)'),
}).strict();

export const jobSchema = z.object({
  outDir: z.string().min(1).optional()
    .describe('Relative to the job file; default out/review/<date>-<job file name>/ in the project'),
  title: z.string().min(1).optional().describe('Title of the review page (index.html in outDir); default: the name of outDir'),
  stills: z.array(stillSchema).min(1),
  baseline: z.object({ref: z.string().min(1).default('HEAD')}).strict().optional()
    .describe('Also render every still at this git ref and diff it against the working tree'),
  seams: z.array(name).optional().describe('Stills whose loop seam (N−1 → 0) is compared with a normal step (0 → 1)'),
  sequences: z.array(z.object({
    name, still: name, from: z.number().int().min(0), to: z.number().int().min(0),
    heatmaps: z.boolean().default(false).describe('Write sequences/<name>-<frame>.png, |Δ|·16, for each frame that differs'),
    tolerance: z.number().int().min(0).max(255).default(0)
      .describe('Largest per-channel difference (0..255) still accepted; 0 demands byte for byte'),
  }).strict()).optional()
    .describe('renderFrames in one tab, compared byte for byte with fresh stills (determinism); a frame that differs reports its changedBox'),
  diffs: z.array(z.tuple([name, name])).optional(),
  sheets: z.array(z.object({
    out: outFile, names: z.array(name).min(1), cols: z.number().int().min(1).default(2),
    width: z.number().int().min(16).default(700).describe('Per cell; the sheet is capped at 1600 px'),
    bg: backdrop.default('checker'),
  }).strict()).optional(),
  mockups: z.array(z.object({
    out: outFile, base: z.union([name, z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
    width: z.number().int().min(16).default(1920), height: z.number().int().min(16).default(1080),
    maxWidth: z.number().int().min(16).max(MAX_SHEET_WIDTH).default(MAX_SHEET_WIDTH),
    layers: z.array(z.object({name, x: z.number(), y: z.number()}).strict()).min(1)
      .describe('x/y place the overlay BOX; its bleed is subtracted automatically'),
  }).strict()).optional(),
  bench: z.array(name).optional().describe('Re-render on the CPU (swangle), 3 times each; the median is a shader cost proxy'),
  regions: z.array(z.object({
    name,
    box: z.object({x: z.number().int().min(0), y: z.number().int().min(0), w: z.number().int().min(1), h: z.number().int().min(1)}).strict(),
    stills: z.array(name).optional().describe('Default: every still'),
    threshold: z.number().min(0).max(255).describe('aboveShare counts luma above this').default(128),
    lift: z.number().min(1).max(4).optional().describe('Also write a crop lifted by this gamma to regions/<still>-<region>.png'),
  }).strict()).optional()
    .describe('Box in the still\'s pixels, bleed included; stats per still go to report.json under stills.<name>.regions.<region>; with lift, a lifted crop (over checker, no zoom) is written to regions/<still>-<region>.png'),
}).strict();

export type StillsJob = z.infer<typeof jobSchema>;
export type StillSpec = z.infer<typeof stillSchema>;

type Region = NonNullable<StillsJob['regions']>[number];
const appliesTo = (region: Region, still: string) => region.stills === undefined || region.stills.includes(still);
const regionCropFile = (still: string, region: string) => `regions/${still}-${region}.png`;

const issuesText = (error: z.ZodError) =>
  error.issues.map((issue) => `${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`).join('; ');

/** Parses a job and checks every cross reference, so a typo fails before any bundle. */
export const parseJob = (raw: unknown): StillsJob => {
  const result = jobSchema.safeParse(raw);
  if (!result.success) throw new Error(`Invalid stills job: ${issuesText(result.error)}`);
  const job = result.data;
  const names = new Set<string>();
  for (const still of job.stills) {
    if (names.has(still.name)) throw new Error(`Invalid stills job: the still name "${still.name}" repeats.`);
    names.add(still.name);
  }
  const problems: string[] = [];
  const need = (where: string, ref: string) => { if (!names.has(ref)) problems.push(`${where} refers to "${ref}", which is not a still`); };
  job.seams?.forEach((ref, i) => need(`seams.${i}`, ref));
  job.sequences?.forEach((s, i) => {
    need(`sequences.${i}`, s.still);
    if (s.to < s.from) problems.push(`sequences.${i}: "to" comes before "from"`);
  });
  job.diffs?.forEach(([a, b], i) => { need(`diffs.${i}`, a); need(`diffs.${i}`, b); });
  job.sheets?.forEach((s, i) => s.names.forEach((ref) => need(`sheets.${i} (${s.out})`, ref)));
  job.mockups?.forEach((m, i) => {
    if (!m.base.startsWith('#')) need(`mockups.${i} (${m.out}) base`, m.base);
    m.layers.forEach((layer) => need(`mockups.${i} (${m.out})`, layer.name));
  });
  job.bench?.forEach((ref, i) => need(`bench.${i}`, ref));
  job.regions?.forEach((region, i) => {
    if (job.regions!.findIndex((other) => other.name === region.name) !== i) problems.push(`regions.${i}: the region name "${region.name}" repeats`);
    region.stills?.forEach((ref) => need(`regions.${i} (${region.name})`, ref));
    if (region.lift !== undefined && (region.box.w > MAX_CROP.width || region.box.h > MAX_CROP.height)) {
      problems.push(`regions.${i} (${region.name}): a lifted crop of ${region.box.w}×${region.box.h} is over ${MAX_CROP.width}×${MAX_CROP.height}; drop lift or shrink the box`);
    }
  });
  const outs = [...(job.sheets ?? []), ...(job.mockups ?? [])].map((entry) => entry.out);
  const repeated = outs.find((out, i) => outs.indexOf(out) !== i);
  if (repeated) problems.push(`two sheets or mockups write ${repeated}`);
  // Names may hold '-', so still a-b with region c and still a with region b-c name the same crop.
  const crops = (job.regions ?? []).filter((region) => region.lift !== undefined)
    .flatMap((region) => job.stills.filter((still) => appliesTo(region, still.name)).map((still) => regionCropFile(still.name, region.name)));
  const clash = crops.find((file, i) => crops.indexOf(file) !== i);
  if (clash) problems.push(`two lifted region crops write ${clash}; rename a still or a region`);
  if (problems.length > 0) throw new Error(`Invalid stills job: ${problems.join('; ')}.`);
  return job;
};

/** Every region box that leaves the canvas of a still it applies to (canvases by still name). */
export const regionProblems = (job: StillsJob, canvases: ReadonlyMap<string, {width: number; height: number}>) =>
  (job.regions ?? []).flatMap((region) => job.stills.flatMap((still) => {
    const canvas = canvases.get(still.name);
    const problem = canvas && appliesTo(region, still.name) ? boxProblem(region.box, canvas) : null;
    return problem ? [`${region.name}: ${problem} of ${still.name}`] : [];
  }));

/** One still's region stats for report.json, and the lifted crops to write (relative to outDir). */
export const regionReport = (png: Rgba, still: string, regions: readonly Region[]) => {
  const stats: Record<string, RegionStats> = {};
  const crops: {file: string; png: PNG}[] = [];
  for (const region of regions.filter((r) => appliesTo(r, still))) {
    stats[region.name] = regionStats(png, region.box, region.threshold);
    if (region.lift !== undefined) crops.push({file: regionCropFile(still, region.name), png: cropImage(png, region.box, {lift: region.lift})});
  }
  return {stats: Object.keys(stats).length > 0 ? stats : undefined, crops};
};

/** Today in local time, as the default review folder's name starts. */
export const localDate = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Where the PNGs land: the job's outDir (relative to the job file) or out/review/<date>-<job>/. render:proof's videos too. */
export const resolveOutDir = (job: Pick<StillsJob, 'outDir'>, jobFile: string, projectRoot: string, today: string) =>
  (job.outDir !== undefined
    ? path.resolve(path.dirname(jobFile), job.outDir)
    : path.join(projectRoot, 'out', 'review', `${today}-${path.basename(jobFile).replace(/\.json$/, '').replace(/^job$/, 'stills')}`));

/**
 * The props a still renders with, in the pack's order: preset < props < size < the props' own
 * bleed < PNG output (and transparency for overlays). Parsed by the catalog schema (strict) in
 * the runner, so a still renders exactly what a pack would.
 */
export const mergeStillProps = ({preset, props, sizeProps, overlay, previewFormat = 'png'}: {
  preset: Record<string, unknown>; props: Record<string, unknown> | undefined; sizeProps: Record<string, unknown>; overlay: boolean;
  previewFormat?: OutputFormat;
}) => {
  const bleed = props?.bleed === undefined ? {} : {bleed: props.bleed};
  return {...preset, ...(props ?? {}), ...sizeProps, ...bleed, outputFormat: previewFormat, ...(overlay ? {transparent: true} : {})};
};

/** A frame index inside the loop: negative frames count from the end. */
export const wrapFrame = (frame: number, durationInFrames: number) =>
  ((frame % durationInFrames) + durationInFrames) % durationInFrames;

// ---------------------------------------------------------------------------------------------
// Image operations (pngjs, RGBA)

export type Rgba = {width: number; height: number; data: Uint8Array};

export const alphaStats = (png: Rgba) => {
  let min = 255, max = 0, sum = 0, partial = 0, zero = 0;
  for (let i = 3; i < png.data.length; i += 4) {
    const a = png.data[i]!;
    min = Math.min(min, a); max = Math.max(max, a); sum += a;
    if (a > 0 && a < 255) partial++;
    if (a === 0) zero++;
  }
  const n = png.data.length / 4;
  return {minAlpha: min, maxAlpha: max, meanAlpha: +(sum / n).toFixed(2), partialShare: +(partial / n).toFixed(4), zeroShare: +(zero / n).toFixed(4)};
};

/** Mean luminance composed over black (0..255). */
export const meanLuma = (png: Rgba) => {
  let sum = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const a = png.data[i + 3]! / 255;
    sum += (0.2126 * png.data[i]! + 0.7152 * png.data[i + 1]! + 0.0722 * png.data[i + 2]!) * a;
  }
  return +(sum / (png.data.length / 4)).toFixed(2);
};

/** Mean and max absolute RGBA difference (0..255) and the share of channels that moved more than 2. */
export const diffImages = (a: Rgba, b: Rgba) => {
  if (a.width !== b.width || a.height !== b.height) {
    return {sameSize: false as const, a: `${a.width}×${a.height}`, b: `${b.width}×${b.height}`};
  }
  let total = 0, max = 0, changed = 0;
  for (let i = 0; i < a.data.length; i++) {
    const d = Math.abs(a.data[i]! - b.data[i]!);
    total += d; if (d > max) max = d; if (d > 2) changed++;
  }
  return {
    sameSize: true as const, identical: total === 0,
    mean: +(total / a.data.length).toFixed(4), max, changedShare: +(changed / a.data.length).toFixed(4),
  };
};

/**
 * A sequence passes when no frame from the tab differs from its fresh still by more than the
 * tolerance on any channel. Under `gl: 'angle'` a swaying shape drifts a little (BGC-24, README
 * Known pitfalls), so those sequences carry the measured maximum instead of 0.
 */
export const sequenceVerdict = (results: readonly {frame: number; max?: number; sameSize: boolean}[], tolerance: number) => {
  const sizeMismatch = results.filter((r) => !r.sameSize).map((r) => r.frame);
  const maxDelta = Math.max(0, ...results.map((r) => r.max ?? 0));
  const over = results.filter((r) => (r.max ?? 0) > tolerance).map((r) => r.frame);
  return {tolerance, maxDelta, over, ok: sizeMismatch.length === 0 && over.length === 0};
};

/**
 * The loop seam against a normal step: the jump N−1 → 0 should look like 0 → 1. A seam more than
 * three times the normal step (and visible, over 0.5 mean) is flagged.
 */
export const seamVerdict = (seamMean: number, stepMean: number) => {
  const ratio = stepMean === 0 ? (seamMean === 0 ? 1 : Infinity) : seamMean / stepMean;
  return {seamMean, stepMean, ratio: Number.isFinite(ratio) ? +ratio.toFixed(2) : null, ok: seamMean <= 0.5 || ratio <= 3};
};

const hex = (value: string) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];

/** Box-filter downscale of one image into a cell, composed over a backdrop so alpha stays visible. */
const drawCell = (target: PNG, img: Rgba, ox: number, oy: number, w: number, h: number, bg: string) => {
  const fx = img.width / w, fy = img.height / h;
  const solid = backdropColor(bg);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const acc = [0, 0, 0]; let count = 0;
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
    for (let sy = y0; sy < Math.min(img.height, y1); sy++) for (let sx = x0; sx < Math.min(img.width, x1); sx++) {
      const i = (sy * img.width + sx) * 4; const a = img.data[i + 3]! / 255;
      const checker = ((Math.floor(sx / 16) + Math.floor(sy / 16)) % 2) ? 205 : 150;
      for (let c = 0; c < 3; c++) acc[c]! += img.data[i + c]! * a + (solid ? solid[c]! : checker) * (1 - a);
      count++;
    }
    const o = ((oy + y) * target.width + ox + x) * 4;
    for (let c = 0; c < 3; c++) target.data[o + c] = Math.round(acc[c]! / Math.max(1, count));
    target.data[o + 3] = 255;
  }
};

const GAP = 6;

/** Cell width and each image's cell size: aspect kept, never upscaled, sheet capped at 1600 px. */
export const sheetGeometry = (sizes: readonly {width: number; height: number}[], cols: number, width: number) => {
  const widest = Math.max(...sizes.map((size) => size.width));
  const cellW = Math.max(1, Math.min(width, widest, Math.floor((MAX_SHEET_WIDTH - GAP * (cols - 1)) / cols)));
  const cells = sizes.map((size) => {
    const w = Math.min(cellW, size.width);
    return {w, h: Math.max(1, Math.round((w * size.height) / size.width))};
  });
  const rows = Math.ceil(sizes.length / cols);
  const rowH = Array.from({length: rows}, (_, r) => Math.max(...cells.slice(r * cols, r * cols + cols).map((cell) => cell.h)));
  return {cellW, cells, rowH, width: cellW * cols + GAP * (cols - 1), height: rowH.reduce((a, b) => a + b, 0) + GAP * (rows - 1)};
};

export const contactSheet = (images: readonly Rgba[], {cols, width, bg}: {cols: number; width: number; bg: string}) => {
  const geometry = sheetGeometry(images, cols, width);
  const target = new PNG({width: geometry.width, height: geometry.height});
  for (let i = 0; i < target.data.length; i += 4) { target.data[i] = 60; target.data[i + 1] = 60; target.data[i + 2] = 64; target.data[i + 3] = 255; }
  let oy = 0;
  geometry.rowH.forEach((rowHeight, r) => {
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c; if (k >= images.length) break;
      drawCell(target, images[k]!, c * (geometry.cellW + GAP), oy, geometry.cells[k]!.w, geometry.cells[k]!.h, bg);
    }
    oy += rowHeight + GAP;
  });
  return target;
};

/** Overlays placed by their box on a base still (or a solid color), then downscaled to maxWidth. */
export const streamMockup = (
  {base, width: W, height: H, maxWidth, layers}: {base: Rgba | string; width: number; height: number; maxWidth: number;
    layers: readonly {image: Rgba; x: number; y: number; bleed: number}[]},
) => {
  const canvas = new Float64Array(W * H * 3);
  if (typeof base === 'string') {
    const [r, g, b] = hex(base);
    for (let i = 0; i < W * H; i++) { canvas[i * 3] = r; canvas[i * 3 + 1] = g; canvas[i * 3 + 2] = b; }
  } else {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const s = (Math.min(base.height - 1, y) * base.width + Math.min(base.width - 1, x)) * 4, a = base.data[s + 3]! / 255;
      for (let c = 0; c < 3; c++) canvas[(y * W + x) * 3 + c] = base.data[s + c]! * a + 20 * (1 - a);
    }
  }
  for (const {image, x: lx, y: ly, bleed} of layers) {
    const ox = Math.round(lx - bleed), oy = Math.round(ly - bleed);
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const tx = ox + x, ty = oy + y; if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
      const s = (y * image.width + x) * 4, a = image.data[s + 3]! / 255; if (a === 0) continue;
      for (let c = 0; c < 3; c++) { const t = (ty * W + tx) * 3 + c; canvas[t] = image.data[s + c]! * a + canvas[t]! * (1 - a); }
    }
  }
  const scale = Math.min(1, maxWidth / W);
  const w = Math.round(W * scale), h = Math.round(H * scale);
  const target = new PNG({width: w, height: h});
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const acc = [0, 0, 0]; let n = 0;
    const y0 = Math.floor(y / scale), y1 = Math.max(y0 + 1, Math.floor((y + 1) / scale));
    const x0 = Math.floor(x / scale), x1 = Math.max(x0 + 1, Math.floor((x + 1) / scale));
    for (let sy = y0; sy < Math.min(H, y1); sy++) for (let sx = x0; sx < Math.min(W, x1); sx++) {
      for (let c = 0; c < 3; c++) acc[c]! += canvas[(sy * W + sx) * 3 + c]!; n++;
    }
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) target.data[o + c] = Math.round(acc[c]! / Math.max(1, n));
    target.data[o + 3] = 255;
  }
  return target;
};

// ---------------------------------------------------------------------------------------------
// The kit job (`npm run qa:kit`)

/**
 * The stream scenes before the layout grid, in 1920×1080 box coordinates, from the Halloween kits'
 * art direction: they stay for the packs that ship none of the grid's sizes (every pack sold before
 * 2026-11-25), so a qa:kit or a listing video of those packs comes out as it always did. One piece
 * per scene keeps its ornaments as the focus and the rest use the plain variant, so a scene never
 * stacks ornaments on every border. Every scene sits on the kit's own background, as the buyer
 * sees it behind the overlays.
 */
export const LEGACY_MOCK_LAYOUTS: StreamScene[] = [
  {out: 'mock-chatting', layers: [
    {size: 'webcam-16x9-lg', x: 80, y: 100}, {size: 'chat-standard', variant: 'plain', x: 1440, y: 100},
    {size: 'lower-third', variant: 'plain', x: 80, y: 820}]},
  {out: 'mock-gameplay', layers: [
    {size: 'gameplay', variant: 'plain', x: 48, y: 48}, {size: 'chat-standard', variant: 'plain', x: 1496, y: 32},
    {size: 'webcam-round-sm', x: 1556, y: 700}, {size: 'label', variant: 'plain', x: 40, y: 910}]},
  {out: 'mock-screen', layers: [{size: 'fullscreen', variant: 'plain', x: 0, y: 0}, {size: 'label-sm', x: 80, y: 960}]},
];

/**
 * The default stream scenes, a new kit's: chatting and gameplay on the layout grid with the 16:9
 * cam (src/stream-grid.ts, GRID_SCENES_16X9), the screen as before. Same names as the scenes with
 * the 4:3 cam (GRID_SCENES) and the legacy ones, which mockLayoutsFor falls back to.
 */
export const MOCK_LAYOUTS: StreamScene[] = [...GRID_SCENES_16X9, LEGACY_MOCK_LAYOUTS.find((layout) => layout.out === 'mock-screen')!];

/** The screen scene of a one-look kit (ONE_LOOK_SCENES has the other two), told from the older packs' by its gold bar. */
const ONE_LOOK_SCREEN: StreamScene = {out: 'mock-screen', layers: [{size: 'fullscreen', x: 0, y: 0}, {size: 'layout-bar', variant: 'gold', x: 80, y: 880}]};

/** The screen scene of Cut and Paste Zine (PAPER_BAR_SCENES has the other two): the bar clears the paper along the edges. */
const PAPER_BAR_SCREEN: StreamScene = {out: 'mock-screen', layers: [{size: 'fullscreen', x: 0, y: 0}, {size: 'layout-bar', variant: 'blue', x: 80, y: 880}]};

/** The screen scene of a kit whose files name their color scheme (SCHEME_SCENES has the other two), where the other kits' is. */
const SCHEME_SCREEN: StreamScene = {out: 'mock-screen', layers: [
  {size: 'fullscreen', variant: 'plain-orange-teal', x: 0, y: 0}, {size: 'label-sm', variant: 'orange-teal', x: 80, y: 960}]};

/** The scene of a kit without ornaments, whose pieces have no plain twin: the same pieces, by their one name. */
const bareScene = ({out, layers}: StreamScene): StreamScene => ({out, layers: layers.map(({size, x, y}) => ({size, x, y}))});

/**
 * The scenes for a pack: for each name, the first scene whose every piece the pack has (`has`: size
 * and variant), from the one with a bar of each color, which only a kit that sells them has, to the
 * 16:9 cam, the 4:3 one, the one-look kits', the color schemes' and the legacy scenes, so a new kit gets the 16:9 cam and
 * a pack sold with the 4:3 cam, or before the grid, keeps its scenes. With no scene whole, the legacy one.
 */
export const mockLayoutsFor = (has: (size: string, variant: string | undefined) => boolean): StreamScene[] => {
  // Tape Club has both plain and printed bars. Show its three printed recordings together.
  const tape = has('layout-bar', 'sky-plain') && !has('layout-bar', 'green-plain');
  return MOCK_LAYOUTS.map((layout) => [...GRID_SCENES_BAR_COLORS, ...(tape ? ONE_LOOK_SCENES : []), layout, ...GRID_SCENES, ...ONE_LOOK_SCENES, ONE_LOOK_SCREEN, ...PAPER_BAR_SCENES, PAPER_BAR_SCREEN,
    ...SCHEME_SCENES, SCHEME_SCREEN, ...(has('layout-cam-16x9', undefined) ? [bareScene(layout)] : [])]
    .filter((scene) => scene.out === layout.out)
    .find((scene) => scene.layers.every((layer) => has(layer.size, layer.variant)))
    ?? LEGACY_MOCK_LAYOUTS.find((legacy) => legacy.out === layout.out) ?? layout);
};

const SHEETS: {out: string; kind: string; cols: number; width: number; bg: string}[] = [
  {out: 'sheet-chat', kind: 'chat', cols: 5, width: 320, bg: 'dark'},
  {out: 'sheet-block', kind: 'block', cols: 3, width: 520, bg: 'dark'},
  {out: 'sheet-border', kind: 'border', cols: 4, width: 390, bg: 'checker'},
  {out: 'sheet-sticker', kind: 'sticker', cols: 6, width: 200, bg: 'checker'},
];

/**
 * The QA job for one pack: every file the pack plans (one still per composition, size and
 * variant; masks and repeated formats skipped) at each frame, a sheet per kind, a light sheet,
 * and the stream mockups whose sizes the pack has. Frames wrap per asset, like any still. Its review
 * page is titled with the pack.
 */
export const buildKitJob = (plan: readonly PlannedFile[], {frames}: {frames?: readonly number[]} = {}) => {
  const seen = new Set<string>();
  const files: {stem: string; file: PlannedFile}[] = [];
  for (const file of plan) {
    if (file.role === 'mask') continue;
    // Buyer names are out/packs/<pack>/<folder>/<pack>-<piece>[-<variant>].<ext>: the stem is what follows the pack.
    const pack = file.output.split('/')[2]!;
    const base = path.posix.basename(file.output).replace(/\.[a-z0-9]+$/, '');
    const stem = file.kind === 'background'
      ? `bg-${file.composition}${file.variant === undefined ? '' : `-${file.variant}`}`
      : base.slice(pack.length + 1);
    if (seen.has(stem)) continue;
    seen.add(stem);
    files.push({stem, file});
  }
  const background = files.find(({file}) => file.kind === 'background');
  // The kit's own look on the light sheet: the pieces without a variant or, where every file names its color (sunday-groove), the first color's.
  const look = files.find(({file}) => file.size !== undefined)?.file.variant;
  const loopFrames = background?.file.frames ?? files[0]?.file.frames ?? 1;
  const at = frames ?? [0, Math.round(loopFrames * 0.43)];
  const stills: StillSpec[] = [];
  const sheets: NonNullable<StillsJob['sheets']> = [];
  const mockups: NonNullable<StillsJob['mockups']> = [];
  for (const frame of at) {
    const bySize = new Map<string, string>();
    for (const {stem, file} of files) {
      const stillName = `${stem}-${frame}`;
      // The request as the pack makes it; the runner swaps the format for PNG.
      const {outputFormat: _format, ...props} = file.props;
      void _format;
      stills.push({name: stillName, id: file.composition, props, frame});
      // Mockups look pieces up by size and variant ("chat-standard", "chat-standard:plain").
      if (file.size !== undefined) bySize.set(file.variant === undefined ? file.size : `${file.size}:${file.variant}`, stillName);
    }
    for (const sheet of SHEETS) {
      const names = files.filter(({file}) => file.kind === sheet.kind).map(({stem}) => `${stem}-${frame}`);
      if (names.length > 0) sheets.push({out: `${sheet.out}-${frame}.png`, names, cols: Math.min(sheet.cols, names.length), width: sheet.width, bg: sheet.bg});
    }
    const verticals = files.filter(({file}) => file.kind === 'vertical' && file.composition !== 'SafeZoneGuide');
    if (verticals.length > 0) {
      const ui = `vertical-live-ui-${frame}`;
      stills.push({name: ui, id: 'LiveUiMock', props: {comments: 5}, frame});
      const groups = new Map<string, string[]>();
      for (const {stem, file} of verticals) {
        const name = `${stem}-${frame}`;
        const look = typeof file.props.look === 'string' ? file.props.look : file.composition;
        const group = `${look}${file.props.ornaments === false ? '-plain' : ''}`;
        groups.set(group, [...(groups.get(group) ?? []), name]);
        mockups.push({out: `mock-${name}.png`, base: '#373544', width: 1080, height: 1920, maxWidth: 1080,
          layers: [{name, x: 0, y: 0}, {name: ui, x: 0, y: 0}]});
        // A transparent still cannot prove an opaque export's alpha policy.
        if (plan.some((other) => other.composition === file.composition && other.variant === file.variant && other.format === 'mp4')) {
          stills.push({name: `${stem}-green-screen-${frame}`, id: file.composition, props: file.props, previewFormat: 'mp4', frame});
        }
      }
      for (const [group, names] of groups) sheets.push({out: `sheet-vertical-${group}-${frame}.png`, names, cols: Math.min(4, names.length), width: 360, bg: 'checker'});
    }
    const light = ['chat-standard', 'card', 'webcam-16x9', 'webcam-round-sm'].flatMap((size) => bySize.get(look === undefined ? size : `${size}:${look}`) ?? []);
    if (light.length > 0) sheets.push({out: `sheet-light-${frame}.png`, names: light, cols: light.length, width: 390, bg: 'light'});
    const backgroundStill = background ? `${background.stem}-${frame}` : null;
    for (const layout of mockLayoutsFor((size, variant) => bySize.has(variant === undefined ? size : `${size}:${variant}`))) {
      const layers = layout.layers.flatMap(({size, variant, x, y}) => {
        const name = bySize.get(variant === undefined ? size : `${size}:${variant}`);
        return name === undefined ? [] : [{name, x, y}];
      });
      if (layers.length === 0 || backgroundStill === null) continue;
      mockups.push({out: `${layout.out}-${frame}.png`, base: backgroundStill, width: 1920, height: 1080, maxWidth: MAX_SHEET_WIDTH, layers});
    }
  }
  // A pack plans at least one file, and every one sits in out/packs/<pack>/.
  const title = `${plan[0]!.output.split('/')[2]} · qa:kit`;
  return {outDir: '.', title, stills, sheets, mockups} satisfies Omit<StillsJob, 'stills'> & {stills: StillSpec[]};
};
