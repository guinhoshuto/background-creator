import {createHash} from 'node:crypto';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {getAsset, getLayoutOf, getMaskCompositionOf, getMaskOf, getMotionOf, isQaOnly} from '../src/catalog';
import {ASSET_KINDS, getKindPolicy, kindPolicies, type AssetKind} from '../src/kinds';
import type {AssetLayout, Rect} from '../src/overlays/shared/box';
import type {AssetMotion} from '../src/overlays/shared/motion';
import {DISCARDED_LAYOUT_IDS, VERTICAL_LAYOUT_IDS, isDiscardedLayout} from '../src/overlays/vertical/layouts';
import {exportProfileSchema, getCompositionMetadata, hasAlpha, outputFormatSchema, type ExportProfile, type OutputFormat} from '../src/settings';
import {NAMED_SIZES, getSize, sizeTag, sizesForKind} from '../src/sizes';
import {colorSpaceOf} from './color-space';
import {RUN_MIN_FREE_BYTES, assertCanGoOn, assertCanStart, gibibytes, startWaitingLine, waitForFloor, type DiskWait} from './disk';
import {diskNeed, estimateText} from './pack-estimate';
import type {SourcesHash} from './pack-sources';
import {expandSize} from './render-args';

/** --seed copies only missing files; --overwrite renders every file again: the run takes one of them. */
export const SEED_WITH_OVERWRITE = '--seed copies the files that are missing from an earlier build; --overwrite renders every file again. Drop one of them: --seed to reuse the earlier files, --overwrite to render everything.';

/** --accept-stale keeps what --overwrite renders again: the run takes one of them. */
export const ACCEPT_WITH_OVERWRITE = '--accept-stale keeps the finished files whose drawing code changed; --overwrite renders every file again. Drop one of them.';

/** How to get out of a pack refused for disk: the build resumes where it stopped. */
const PACK_RESUME = 'Free space (npm run clean -- --apply) and run the same command again; finished files will be skipped.';

/**
 * Names become folder and file names, so they stay ASCII and shell-safe: lowercase words joined by
 * single hyphens, never a hyphen at either end.
 */
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Segments a variant may not hold: they already mean something in a buyer file name. */
const RESERVED_VARIANT_SEGMENTS = ['mask', 'background', 'sm', 'lg'] as const;

const variantSchema = z.string()
  .regex(slug, 'The variant becomes part of the file name: use lowercase letters, digits and single hyphens.')
  .refine((variant) => !variant.split('-').some((segment) => (RESERVED_VARIANT_SEGMENTS as readonly string[]).includes(segment)), {
    message: `The variant becomes part of the file name: it cannot hold the segments ${RESERVED_VARIANT_SEGMENTS.join(', ')}.`,
  });

// Keys, descriptions and messages in English, like the preset props they sit next to and the
// manifest.json the build writes.
export const packItemSchema = z.object({
  composition: z.string().min(1).describe('Composition id, for example ChatLoop'),
  preset: z.string().regex(slug, 'Use the preset name without folder or extension, for example chat-neon.').optional()
    .describe('File name in presets/, without .json'),
  props: z.record(z.string(), z.unknown()).optional().describe('Parameters applied over the preset'),
  sizes: z.array(z.string().min(1)).min(1).optional().describe('Catalog sizes (chat, text boxes and borders only)'),
  formats: z.array(outputFormatSchema).min(1).describe('Formats exported for each size'),
  frame: z.number().int().min(0).optional().describe('PNG frame (default 0)'),
  variant: variantSchema.optional()
    .describe('Suffix of this item\'s files, for example plain: <pack>-<size>-<variant>.<ext>'),
  master: z.object({
    file: z.string().min(1).describe('Path of the approved master video (absolute, or relative to the project root)'),
    sha256: z.string().regex(/^[0-9a-f]{64}$/, 'sha256 is the 64 lowercase hex digits `shasum -a 256 <file>` prints.')
      .describe('sha256 of that file; the transcode refuses a master whose bytes differ'),
  }).strict().optional()
    .describe('A background already rendered and approved: its files are transcoded from it with the profile\'s encoder settings instead of rendered again'),
}).strict();

/** The formats a master video can give: its frames as they are, re-encoded, or one of them as the still. */
export const MASTER_FORMATS: readonly OutputFormat[] = ['mp4', 'webm', 'png'];

export type PackMaster = {file: string; sha256: string};

export const packManifestSchema = z.object({
  name: z.string().regex(slug, 'The pack name becomes a folder and starts every file name: use lowercase letters, digits and single hyphens.'),
  version: z.number().int().min(1).optional()
    .describe('Version of the delivery, in the zip name (<pack>-overlay-pack-v<N>.zip); raise it whenever the zip content changes'),
  // Read only by ship:pack: not part of the plan, the props hash, the zip or the validation.
  archiveFolder: z.string().regex(/^(?!\.{1,2}$)[^/\\]+$/, 'archiveFolder is one folder name (the vault product note\'s name), without "/".').optional()
    .describe('Product folder on the archive drive (<root>/<archiveFolder>/delivery/) where ship:pack --delete-local keeps the zip and its manifest'),
  profile: exportProfileSchema.optional()
    .describe('How hard WebM and MP4 are compressed: master (default, near lossless) or delivery (smaller files)'),
  discardedLayouts: z.array(z.enum(DISCARDED_LAYOUT_IDS, {
    error: `discardedLayouts names only discarded vertical layouts: ${DISCARDED_LAYOUT_IDS.join(', ')}.`,
  })).min(1).optional()
    .describe('Discarded vertical layouts this pack ships anyway, only when the owner asked for them by name'),
  items: z.array(packItemSchema).min(1).describe('What the pack exports, in order'),
}).strict();

/** The formats a profile changes; MOV, GIF and PNG come out the same under both. */
export const PROFILED_FORMATS: readonly OutputFormat[] = ['webm', 'mp4'];

export type PackItem = z.infer<typeof packItemSchema>;
export type PackManifest = z.infer<typeof packManifestSchema>;

/** What the planner needs from one composition; the CLI wires the real catalog, tests wire fakes. */
export type PackAsset = {
  id: string;
  kind: AssetKind;
  /** Strict schema parse: unknown keys and invalid combos are refused before any render. */
  parse: (props: Record<string, unknown>) => Record<string, unknown>;
  /** A QA aid (an app interface mock): never planned into a pack. */
  qaOnly?: boolean;
  /** Sized kinds report their layout; backgrounds return null and use the kind's fixed canvas. */
  layout: ((props: Record<string, unknown>) => AssetLayout) | null;
  /** Sized kinds report the speeds they actually show; null otherwise. */
  motion?: ((props: Record<string, unknown>) => AssetMotion) | null;
  /** The props of the still mask that goes with a file (a window border's OBS mask), or null. */
  mask?: ((props: Record<string, unknown>) => Record<string, unknown> | null) | null;
  /** The composition those mask props belong to, when it is not this one. */
  maskComposition?: string;
};

export type PackDeps = {
  getAsset: (id: string) => PackAsset;
  readPreset: (name: string) => unknown;
};

export type PlannedFile = {
  composition: string;
  kind: AssetKind;
  /**
   * The folder inside the pack folder: the kind's Studio folder, the size's own (twitch-panels) or
   * masks for an OBS mask.
   */
  folder: string;
  size?: string;
  /** The item's variant (plain, or the look when a pack holds several backgrounds). */
  variant?: string;
  format: OutputFormat;
  /** The merged request: preset < item props < size < format. */
  props: Record<string, unknown>;
  /**
   * What exportAsset receives: the request parsed by the schema, every key spelled out. The
   * exporter leaves unrequested keys to the Studio's saved defaults (Root.tsx), which "Save
   * default props" rewrites; a pack must render what its plan and --dry-run describe.
   */
  exportProps: Record<string, unknown>;
  /** The speeds the file actually shows (sized kinds). */
  motion?: AssetMotion;
  /** Relative to the project root, POSIX separators: out/packs/<name>/<folder>/<deliveryFileName>. */
  output: string;
  canvas: {width: number; height: number};
  fps: number;
  frames: number;
  frame?: number;
  /** 'mask': the OBS mask of a window border's size (planned once per size and radius). */
  role?: 'mask';
  /** For a window border: the output of its mask, relative to the project root like `output`. */
  mask?: string;
  /** Only on a WebM or MP4 of a pack whose profile is not master; absent means master. */
  profile?: Exclude<ExportProfile, 'master'>;
  /** The approved video this file is transcoded from (scripts/pack-master.ts) instead of rendered. */
  master?: PackMaster;
};

/** A radius as a file-name tag: whole pixels as they are, fractions with "p" for the point (12p5). */
const radiusTag = (radius: number) => String(Math.round(radius * 100) / 100).replace('.', 'p');

/**
 * The name the buyer sees: `<pack>-<piece>[-<variant>].<ext>`. The piece is `background` for a
 * background, the size id for a catalog overlay and the `<W>x<H>[-circle]` tag for a free size.
 * An OBS mask is `<pack>-<size>-mask[-radius-<radius>].png`, the radius only when the pack holds
 * the same size with several radii. The workshop name (`assetFileName`, out/) never reaches the buyer.
 */
export const deliveryFileName = (file: {pack: string; format: OutputFormat} & (
  | {role?: undefined; piece: string; variant?: string}
  | {role: 'mask'; size: string; radius?: number}
)) => (file.role === 'mask'
  ? `${file.pack}-${file.size}-mask${file.radius === undefined ? '' : `-radius-${radiusTag(file.radius)}`}.${file.format}`
  : `${file.pack}-${file.piece}${file.variant === undefined ? '' : `-${file.variant}`}.${file.format}`);

/**
 * A variant must not make the file read as a longer size of the same kind: fullscreen with vertical
 * would pass for fullscreen-vertical, and webcam-round with sm-plain for webcam-round-sm plain.
 * Shorter sizes are no risk: label-sm-plain is read as the longest size it starts with, label-sm.
 */
const assertVariantKeepsSize = (kind: AssetKind, piece: string, variant: string | undefined) => {
  if (variant === undefined) return;
  const tagged = `${piece}-${variant}`;
  const other = sizesForKind(kind).find((size) => size.id.startsWith(`${piece}-`)
    && (tagged === size.id || tagged.startsWith(`${size.id}-`)));
  if (other) throw new Error(`the variant ${variant} turns ${piece} into ${tagged}, which reads as the size ${other.id}: pick another variant.`);
};

/**
 * One mask the pack needs: the sizes that share it (with each one's mask props and radius), the
 * item that first asked for it (`where`), how many planned files come before it (`after`) and
 * every file that uses it.
 */
type MaskRequest = {
  asset: PackAsset; sizes: Map<string, {props: Record<string, unknown>; radius: number; width: number}>;
  after: number; users: PlannedFile[]; where: string;
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * OBS's Image Mask stretches the PNG to the camera, so two windows give the same mask when they
 * have the same aspect and the same radius in proportion to the width: every round webcam is one
 * disc. A rounded rectangle of another size is not, because the radius is in fixed px.
 */
const maskShapeKey = (width: number, height: number, radius: number) => {
  const divisor = gcd(width, height);
  return `${width / divisor}:${height / divisor}|${radius / width}`;
};

/** OBS masks get a folder of their own in the pack, whatever the border's. */
const MASK_FOLDER = 'masks';

/** Every folder a buyer file can sit in: the kinds' folders, the sizes' own (twitch-panels) and masks. */
const BUYER_FOLDERS = [...new Set([
  ...ASSET_KINDS.map((kind) => kindPolicies[kind].folder),
  ...NAMED_SIZES.flatMap((size) => (size.folder === undefined ? [] : [size.folder])),
  MASK_FOLDER,
])];

/** A buyer path inside the zip, with the root folder left out, has at most this many characters. */
export const MAX_BUYER_PATH = 100;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A buyer path inside the pack `pack`: `<folder>/<pack>-<piece>[-<variant>].<ext>`, lowercase ASCII
 * words joined by single hyphens, the pack's own name first. The planner refuses a plan that breaks
 * it, before any render, and zip:pack checks every planned file again.
 */
export const buyerPathPattern = (pack: string) => new RegExp(
  `^(${BUYER_FOLDERS.join('|')})/${escapeRegExp(pack)}(-[a-z0-9]+)+\\.(${outputFormatSchema.options.join('|')})$`,
);

/** What one path breaks of the buyer rule: the pattern (the pack's name first) and the length. */
export const buyerNameIssues = (name: string, pack: string): string[] => [
  ...(buyerPathPattern(pack).test(name) ? [] : [`${name}: not a buyer file name (<folder>/${pack}-<piece>[-<variant>].<ext>, lowercase letters, digits and single hyphens).`]),
  ...(name.length > MAX_BUYER_PATH ? [`${name}: ${name.length} characters, over the ${MAX_BUYER_PATH} a buyer path may have.`] : []),
];

/** The buyer-name rules the paths of a pack keep: the pattern, the length and no two alike. */
export const buyerPathIssues = (names: readonly string[], pack: string): string[] => {
  const issues: string[] = [];
  const lower = new Map<string, string>();
  const base = new Map<string, string>();
  for (const name of names) {
    issues.push(...buyerNameIssues(name, pack));
    const folded = name.toLowerCase();
    if (lower.has(folded)) issues.push(`${name}: the same path as ${lower.get(folded)} on a case-insensitive disk.`);
    else lower.set(folded, name);
    const file = path.posix.basename(folded);
    if (base.has(file)) issues.push(`${name}: the same file name as ${base.get(file)}; every file name in a pack is unique.`);
    else base.set(file, name);
  }
  return issues;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const describeItem = (item: PackItem, index: number) => `Item ${index + 1} (${item.composition})`;

/** zod issues flattened into one line per problem, with the field path. */
export const issuesText = (error: z.ZodError) =>
  error.issues.map((issue) => `${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`).join('; ');

/** The version a pack ships as: zip:pack and ship:pack refuse a manifest without one. */
export const deliveryVersion = (manifest: PackManifest): number => {
  if (manifest.version === undefined) {
    throw new Error(`packs/${manifest.name}.json has no "version": add "version": 1 (or the next number after the one shipped) before zipping or shipping.`);
  }
  return manifest.version;
};

export const parsePackManifest = (raw: unknown): PackManifest => {
  const result = packManifestSchema.safeParse(raw);
  if (!result.success) throw new Error(`Invalid pack manifest: ${issuesText(result.error)}`);
  return result.data;
};

/** The size patch for one item, with the pack's own wording for kinds of fixed size. */
const itemSizePatch = (asset: PackAsset, sizeId: string) => {
  const policy = getKindPolicy(asset.kind);
  if (policy.fixedSize) {
    throw new Error(`${asset.id} is for ${policy.label.toLowerCase()}, with a fixed size (${policy.fixedSize.width}×${policy.fixedSize.height}): remove "sizes" from this item.`);
  }
  return expandSize(asset.kind, sizeId);
};

/** Why a discarded vertical layout is refused, and the two ways out: a kept layout or the owner's request by name. */
const discardedLayoutRefusal = (layout: string) => {
  const kept = VERTICAL_LAYOUT_IDS.filter((id) => !isDiscardedLayout(id));
  return `the layout ${layout} was discarded by the owner on 2026-11-13, for every theme, and stays out of new packs (docs/vertical-overlays.md): use another layout (${kept.join(', ')}), or, only when the owner asked for ${layout} by name, add "discardedLayouts": ["${layout}"] to the pack.`;
};

/**
 * Expands a pack manifest into the ordered list of files to export: items in manifest order,
 * sizes in item order, formats in item order. Props merge as preset < item props < size < format,
 * so a named size always fixes the product and the format always matches the file extension. The
 * one exception is an item's `bleed`, which wins over the size's: the box stays the product, and
 * the wider margin only makes room (bigger ornaments on a large frame). An item's `variant` tags
 * its file names, so one pack can hold the same size twice (with and without ornaments). Files are
 * named for the buyer by `deliveryFileName`, in the kind's folder or the size's own.
 *
 * A window border (a named size with fit 'window') also needs its OBS mask. The mask depends only
 * on the window's shape once stretched (`maskShapeKey`), so the pack plans it once per shape, right
 * after the first item that needs it, as `masks/<pack>-<size>-mask.png`: named after the shortest
 * size id that shares it (webcam-round for the three round webcams) and drawn at the widest one,
 * since OBS scales it anyway. When one size names several masks (several radii), each is tagged
 * with that size's radius: `<pack>-<size>-mask-radius-<radius>.png`.
 */
export const planPack = (manifest: PackManifest, deps: PackDeps): PlannedFile[] => {
  const planned: PlannedFile[] = [];
  const seen = new Map<string, string>();
  const masks = new Map<string, MaskRequest>();
  // The discarded vertical layouts the manifest opts into, and the ones its items actually use.
  const optedIn = new Set<string>(manifest.discardedLayouts ?? []);
  const usedDiscarded = new Set<string>();
  const packRoot = path.posix.join('out', 'packs', manifest.name);
  const names = new Map<string, {name: string; where: string}>();
  // The buyer rule at plan time: --dry-run and render:pack refuse a bad name before any render (zip:pack checks again).
  const claimBuyerName = (output: string, where: string) => {
    const name = path.posix.relative(packRoot, output);
    const issues = buyerNameIssues(name, manifest.name);
    if (issues.length > 0) throw new Error(`${where}: ${issues.join(' ')}`);
    const base = path.posix.basename(name);
    const previous = names.get(base.toLowerCase());
    if (previous) {
      throw new Error(`${where}: the file name ${base} repeats ${previous.name}, from ${previous.where}; the buyer sees file names, so each is unique in a pack: change the size or the variant, or move the item to another pack.`);
    }
    names.set(base.toLowerCase(), {name, where});
  };
  manifest.items.forEach((item, index) => {
    const where = describeItem(item, index);
    const withContext = <T>(run: () => T): T => {
      try {
        return run();
      } catch (error) {
        const message = error instanceof z.ZodError ? issuesText(error) : error instanceof Error ? error.message : String(error);
        throw new Error(`${where}: ${message}`);
      }
    };
    if (item.frame !== undefined && !item.formats.includes('png')) {
      throw new Error(`${where}: "frame" only applies to PNG; add png to "formats" or remove "frame".`);
    }
    const asset = withContext(() => deps.getAsset(item.composition));
    if (asset.qaOnly) {
      throw new Error(`${where}: ${asset.id} is a QA mock of an app's interface and never ships in a pack; remove this item (to check a frame against it, use a stills job).`);
    }
    if (item.master !== undefined) {
      // A master is one full frame of one size: the sized kinds take their layout, bleed and mask from the props.
      if (asset.kind !== 'background') {
        throw new Error(`${where}: "master" is for backgrounds only (${asset.id} is a ${asset.kind}); remove "master" to render it.`);
      }
      const other = item.formats.filter((format) => !MASTER_FORMATS.includes(format));
      if (other.length > 0) {
        throw new Error(`${where}: a master gives only ${MASTER_FORMATS.join(', ')}; move ${other.join(', ')} to an item without "master".`);
      }
    }
    const policy = getKindPolicy(asset.kind);
    const presetName = item.preset;
    const preset = presetName === undefined ? {} : withContext(() => deps.readPreset(presetName));
    if (!isPlainObject(preset)) throw new Error(`${where}: the preset ${item.preset} must hold a JSON object.`);
    const sizes: (string | undefined)[] = item.sizes ?? [undefined];
    for (const sizeId of sizes) {
      const sizePatch = sizeId === undefined ? {} : withContext(() => itemSizePatch(asset, sizeId));
      for (const format of item.formats) {
        const bleed = item.props?.bleed === undefined ? {} : {bleed: item.props.bleed};
        const props = {...preset, ...item.props, ...sizePatch, ...bleed, outputFormat: format};
        const parsed = withContext(() => asset.parse(props));
        if (parsed.guides === true) throw new Error(`${where}: turn guides off to export.`);
        if (item.master !== undefined && hasAlpha(parsed as {transparent: boolean; outputFormat: OutputFormat})) {
          throw new Error(`${where}: a master video carries no alpha, and this ${format} keeps transparency; set "transparent": false, or remove "master" to render it.`);
        }
        // The parsed layout, so a preset's counts as much as the item's props.
        if (asset.kind === 'vertical' && typeof parsed.layout === 'string' && isDiscardedLayout(parsed.layout)) {
          if (!optedIn.has(parsed.layout)) throw new Error(`${where}: ${discardedLayoutRefusal(parsed.layout)}`);
          usedDiscarded.add(parsed.layout);
        }
        const layout = asset.layout?.(parsed) ?? null;
        const canvas = layout?.canvas ?? policy.fixedSize;
        if (!canvas) throw new Error(`${where}: the composition does not report the file size.`);
        const {fps, durationInFrames} = getCompositionMetadata({
          durationSeconds: parsed.durationSeconds as number, outputFormat: format,
        });
        const frame = format === 'png' ? item.frame ?? 0 : undefined;
        if (frame !== undefined && frame >= durationInFrames) {
          throw new Error(`${where}: the frame must be an integer from 0 to ${durationInFrames - 1}.`);
        }
        // A named size is the product tag even when the schema would match another table entry.
        const piece = asset.kind === 'background' ? 'background'
          : sizeId === undefined ? withContext(() => sizeTag(asset.kind, parsed)) : getSize(sizeId).id;
        withContext(() => assertVariantKeepsSize(asset.kind, piece, item.variant));
        const folder = (sizeId === undefined ? undefined : getSize(sizeId).folder) ?? policy.folder;
        const file = deliveryFileName({pack: manifest.name, piece, format, ...(item.variant === undefined ? {} : {variant: item.variant})});
        const output = path.posix.join('out', 'packs', manifest.name, folder, file);
        const previous = seen.get(output);
        if (previous) {
          throw new Error(`${where} repeats the file ${output}, already produced by ${previous}: change the size or the format, or move the item to another pack.`);
        }
        seen.set(output, where);
        claimBuyerName(output, where);
        const motion = asset.motion?.(parsed) ?? null;
        const entry: PlannedFile = {
          composition: asset.id, kind: asset.kind, folder,
          ...(sizeId === undefined ? {} : {size: sizeId}), ...(item.variant === undefined ? {} : {variant: item.variant}),
          format, props, exportProps: parsed, ...(motion ? {motion} : {}),
          output, canvas: {...canvas}, fps, frames: durationInFrames,
          ...(frame === undefined ? {} : {frame}),
          ...(manifest.profile === 'delivery' && PROFILED_FORMATS.includes(format) ? {profile: manifest.profile} : {}),
          ...(item.master === undefined ? {} : {master: {...item.master}}),
        };
        planned.push(entry);
        const maskProps = sizeId === undefined ? null : asset.mask?.(parsed) ?? null;
        if (sizeId !== undefined && maskProps) {
          const radius = Number(maskProps.radius);
          const width = Number(maskProps.width);
          const key = maskShapeKey(width, Number(maskProps.height), radius);
          const request: MaskRequest = masks.get(key) ?? {
            asset: asset.maskComposition === undefined ? asset : withContext(() => deps.getAsset(asset.maskComposition!)),
            sizes: new Map(), after: 0, users: [], where,
          };
          if (!request.sizes.has(sizeId)) request.sizes.set(sizeId, {props: maskProps, radius, width});
          // The mask comes right after the last format of the first item that needs it.
          if (request.where === where) request.after = planned.length;
          request.users.push(entry);
          masks.set(key, request);
        }
      }
    }
  });
  // An opt-in no item uses would let a later item on that layout in unasked.
  const unused = [...optedIn].filter((layout) => !usedDiscarded.has(layout));
  if (unused.length > 0) {
    throw new Error(`"discardedLayouts" names ${unused.join(', ')}, which no item uses: remove ${unused.length > 1 ? 'them' : 'it'}, so the opt-in covers only what the pack ships.`);
  }
  if (masks.size === 0) return planned;

  // The name: the shortest size id of the shape (the first one on a tie); the drawing: the widest.
  const nameOf = (request: MaskRequest) => [...request.sizes.keys()].reduce((best, id) => (id.length < best.length ? id : best));
  const widest = (request: MaskRequest) => [...request.sizes.values()].reduce((best, size) => (size.width > best.width ? size : best));
  const masksBySize = new Map<string, number>();
  for (const request of masks.values()) masksBySize.set(nameOf(request), (masksBySize.get(nameOf(request)) ?? 0) + 1);
  const inserts = new Map<number, PlannedFile[]>();
  for (const request of masks.values()) {
    const {asset, where} = request;
    const sizeId = nameOf(request);
    const {radius} = request.sizes.get(sizeId)!;
    const {props} = widest(request);
    const exportProps = (() => {
      try {
        return asset.parse(props);
      } catch (error) {
        const message = error instanceof z.ZodError ? issuesText(error) : error instanceof Error ? error.message : String(error);
        throw new Error(`${where}: the mask of ${sizeId} is invalid: ${message}`);
      }
    })();
    const canvas = asset.layout?.(exportProps).canvas;
    if (!canvas) throw new Error(`${where}: the composition does not report the mask size.`);
    const file = deliveryFileName({
      pack: manifest.name, role: 'mask', size: getSize(sizeId).id, format: 'png',
      ...(masksBySize.get(sizeId)! > 1 ? {radius} : {}),
    });
    const output = path.posix.join('out', 'packs', manifest.name, MASK_FOLDER, file);
    const previous = seen.get(output);
    if (previous) throw new Error(`${where}: the mask ${output} repeats a file of ${previous}: rename the item or move it to another pack.`);
    seen.set(output, where);
    claimBuyerName(output, where);
    const {fps, durationInFrames} = getCompositionMetadata({durationSeconds: exportProps.durationSeconds as number, outputFormat: 'png'});
    const mask: PlannedFile = {
      composition: asset.id, kind: asset.kind, folder: MASK_FOLDER, size: sizeId, format: 'png',
      props, exportProps, output, canvas: {...canvas}, fps, frames: durationInFrames, frame: 0, role: 'mask',
    };
    for (const user of request.users) user.mask = output;
    inserts.set(request.after, [...(inserts.get(request.after) ?? []), mask]);
  }
  return planned.flatMap((file, index) => [file, ...(inserts.get(index + 1) ?? [])]);
};

/** `--only`: keeps the files whose path contains the text (case-insensitive); an empty match is an error. */
export const filterPlan = (plan: readonly PlannedFile[], only: string | undefined) => {
  if (only === undefined) return [...plan];
  const needle = only.toLowerCase();
  const kept = plan.filter((file) => file.output.toLowerCase().includes(needle));
  if (kept.length === 0) throw new Error(`No pack file contains "${only}". Use --dry-run to see the list.`);
  return kept;
};

/**
 * One line per file for --dry-run: path, file (canvas) dimensions, timing and, for sized kinds,
 * the speeds the file actually shows (rounded to whole periods per cycle, so they vary by size).
 * `stale`: the files, on disk or in the seed, that other code than the checkout's drew.
 */
export const dryRunText = (
  plan: readonly PlannedFile[], existing: ReadonlySet<string> = new Set(), seeded?: ReadonlySet<string>, stale: ReadonlySet<string> = new Set(),
) => [
  ...plan.map((file) => {
    const still = file.frame === undefined ? `${file.fps} fps, ${file.frames} frames` : `frame ${file.frame}`;
    // A still does not move: its speeds would only be noise there.
    const speeds = file.motion && file.frame === undefined ? `, stroke ${file.motion.strokeSpeed} px/s, fill ${file.motion.fillSpeed} px/s` : '';
    const where = existing.has(file.output) ? 'already exists' : !seeded ? '' : seeded.has(file.output) ? 'from seed' : 'to render';
    const other = !stale.has(file.output) ? '' : where === 'to render' ? ', stale in the seed' : ', stale';
    const note = where === '' ? '' : ` (${where}${other})`;
    const master = file.master === undefined ? '' : `, transcoded from ${path.basename(file.master.file)}`;
    return `${file.output}  ${file.canvas.width}×${file.canvas.height}, ${still}${speeds}${master}${note}`;
  }),
  `Total: ${plan.length} ${plan.length === 1 ? 'file' : 'files'}.`,
].join('\n');

/** Object keys sorted at every depth: the same props give the same JSON whatever order they were written in. */
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
};

/**
 * What a file was rendered from, as a sha256 of the canonical JSON of its composition, parsed props,
 * format, PNG frame and, for a video, color space. The manifest records it per file, so a finished file whose item changed
 * afterwards is told apart from one that still matches the plan (the name alone says neither).
 */
export const packPropsHash = (file: Pick<PlannedFile, 'composition' | 'exportProps' | 'format' | 'frame' | 'profile' | 'master'>) => {
  const colorSpace = colorSpaceOf(file.format);
  return createHash('sha256').update(JSON.stringify(canonical({
    composition: file.composition, exportProps: file.exportProps, format: file.format, frame: file.frame ?? null,
    // Only a profile other than master enters the hash: files rendered before profiles existed keep theirs.
    ...(file.profile === undefined ? {} : {profile: file.profile}),
    // A transcoded file comes from those bytes, not from a render of the props: never one for the other.
    // The path stays out, so moving the master to another drive keeps the files.
    ...(file.master === undefined ? {} : {master: file.master.sha256}),
    // Videos are in BT.709 since 2026-12-25 (scripts/color-space.ts): one from before has another hash, so --seed never
    // copies it and a pack never mixes two colours. PNG and GIF hold RGB and keep the hash they had.
    ...(colorSpace === undefined ? {} : {colorSpace}),
  }))).digest('hex');
};

/** Pack manifest entry for one file (keys in English/CSS style, for tools). */
export type PackFileEntry = {
  file: string;
  composition: string;
  kind: AssetKind;
  size: string | null;
  format: OutputFormat;
  /**
   * packPropsHash of what the file on disk was rendered from. Missing when the run cannot tell: an
   * older manifest, or a finished file found without an entry.
   */
  propsHash?: string;
  /**
   * The hash of the code that drew the file (openSources, pack-sources.ts), or of the code it was accepted against with
   * --accept-stale. Missing when the run cannot tell, like propsHash, and for a file transcoded from a master.
   */
  sourcesHash?: string;
  canvas: {width: number; height: number};
  box: Rect;
  content: Rect;
  hole: Rect | null;
  /** The chat's title area, when it has a header. */
  header?: Rect;
  bleed: number;
  fps: number;
  frames: number;
  frame?: number;
  alpha: boolean;
  /** The speeds the file actually shows, in px/s (sized kinds that move). */
  motion?: AssetMotion;
  /** 'mask': this file is the OBS mask of a window border's size. */
  role?: 'mask';
  /** For a window border: its OBS mask, relative to the pack like `file`. */
  mask?: string;
  /** The file's size on disk, read after it was rendered or found. */
  bytes?: number;
};

/** The subset of exportAsset's sidecar the pack manifest keeps. */
type Sidecar = {
  canvas: {width: number; height: number}; box: Rect; content: Rect; hole: Rect | null; header?: Rect;
  bleed: number; fps: number; frames: number; frame?: number; format: OutputFormat; alpha: boolean; motion?: AssetMotion;
};

/**
 * Entry for a file: the sidecar exportAsset published is the truth (it saw the Studio's saved
 * defaults); without one (backgrounds, or a file skipped on a resumed run) the planned layout is used.
 */
export const packFileEntry = (
  file: PlannedFile, packRoot: string, asset: PackAsset, sidecar: Sidecar | null, propsHash?: string, sourcesHash?: string,
): PackFileEntry => {
  const base = {
    file: path.posix.relative(packRoot, file.output),
    composition: file.composition, kind: file.kind, size: file.size ?? null, format: file.format,
    ...(propsHash === undefined ? {} : {propsHash}),
    ...(sourcesHash === undefined ? {} : {sourcesHash}),
  };
  // The pack's own references win over the sidecar's: a mask is named per pack, not per export.
  const links = {
    ...(file.role ? {role: file.role} : {}),
    ...(file.mask ? {mask: path.posix.relative(packRoot, file.mask)} : {}),
  };
  // A mask never moves: its zero speeds would only be noise.
  const moving = file.role !== 'mask';
  if (sidecar) {
    return {
      ...base, canvas: sidecar.canvas, box: sidecar.box, content: sidecar.content, hole: sidecar.hole ?? null,
      ...(sidecar.header ? {header: sidecar.header} : {}),
      bleed: sidecar.bleed, fps: sidecar.fps, frames: sidecar.frames,
      ...(sidecar.frame === undefined ? {} : {frame: sidecar.frame}), alpha: sidecar.alpha,
      ...(sidecar.motion && moving ? {motion: sidecar.motion} : {}),
      ...links,
    };
  }
  const parsed = asset.parse(file.props);
  const motion = moving ? asset.motion?.(parsed) ?? null : null;
  const layout = asset.layout?.(parsed) ?? null;
  const whole = {x: 0, y: 0, ...file.canvas};
  return {
    ...base,
    canvas: file.canvas,
    box: layout?.box ?? whole,
    content: layout?.content ?? whole,
    hole: layout?.hole ?? null,
    ...(layout?.header ? {header: layout.header} : {}),
    bleed: typeof parsed.bleed === 'number' ? parsed.bleed : 0,
    fps: file.fps,
    frames: file.format === 'png' ? 1 : file.frames,
    ...(file.frame === undefined ? {} : {frame: file.frame}),
    alpha: hasAlpha(parsed as {transparent: boolean; outputFormat: OutputFormat}),
    ...(motion ? {motion} : {}),
    ...links,
  };
};

/**
 * A pack's earlier build to copy unchanged files from (render:pack --seed): its manifest entries,
 * keyed by the planned output path (out/packs/<name>/<file>). `label` names it in the log.
 */
export type PackSeed = {label: string; entries: ReadonlyMap<string, PackFileEntry>};

/**
 * The seed's entry for a planned file, when the seed holds that path rendered from the plan's
 * props; undefined otherwise. An entry without a recorded hash cannot say what it came from.
 */
export const seedEntryFor = (file: PlannedFile, seed: PackSeed | undefined): PackFileEntry | undefined => {
  const found = seed?.entries.get(file.output);
  if (found === undefined) return undefined;
  if (found.propsHash === undefined) return undefined;
  return found.propsHash === packPropsHash(file) ? found : undefined;
};

/** The entries of a pack's manifest.json by output path, like a seed's; empty when there is none to read. */
export const recordedFiles = (manifest: unknown, packRoot: string): Map<string, PackFileEntry> => new Map(
  (isPlainObject(manifest) && Array.isArray(manifest.files) ? manifest.files as PackFileEntry[] : [])
    .map((entry) => [path.posix.join(packRoot, entry.file), entry]),
);

/** The hash of the code that draws a planned file; none for one transcoded from a master, which is that video's frames. */
const sourcesHashFor = (file: PlannedFile, sourcesHash: SourcesHash) => (file.master === undefined ? sourcesHash(file.composition) : undefined);

/** The compositions the repo's code draws in a plan, to read their sources (openSources): a master's files have none. */
export const drawnCompositions = (plan: readonly PlannedFile[]) => plan.filter((file) => file.master === undefined).map((file) => file.composition);

type SourceState = 'current' | 'stale' | 'unrecorded';

/** Whether the code that drew a finished file, by its entry, is the checkout's. An entry without the hash cannot say. */
const sourceState = (file: PlannedFile, entry: PackFileEntry | undefined, sourcesHash: SourcesHash): SourceState => {
  const current = sourcesHashFor(file, sourcesHash);
  if (current === undefined) return 'current';
  if (entry?.sourcesHash === undefined) return 'unrecorded';
  return entry.sourcesHash === current ? 'current' : 'stale';
};

/** A finished file's props differ from the plan's: the run renders it again, whatever drew it. */
const propsChanged = (file: PlannedFile, entry: PackFileEntry | undefined) =>
  entry?.propsHash !== undefined && entry.propsHash !== packPropsHash(file);

/** The files on disk that the run would keep, by the state of the code that drew them (sourceState). */
export const finishedFiles = ({plan, existing, recorded, sourcesHash}: {
  plan: readonly PlannedFile[]; existing: ReadonlySet<string>; recorded: ReadonlyMap<string, PackFileEntry>; sourcesHash: SourcesHash;
}) => {
  const kept = plan.filter((file) => existing.has(file.output) && !propsChanged(file, recorded.get(file.output)));
  const inState = (state: SourceState) => kept.filter((file) => sourceState(file, recorded.get(file.output), sourcesHash) === state);
  return {stale: inState('stale'), unrecorded: inState('unrecorded')};
};

const countText = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const listText = (outputs: readonly string[]) => outputs.map((output) => `  ${output}`);

/** What is wrong with stale files on disk; the list of them follows. */
export const staleHeadline = (count: number) => `The code that draws ${countText(count, 'finished file')} changed after the render, with the same props:`;

/** Why a pack with stale files on disk stops, naming them, and the ways out. */
export const staleText = (stale: readonly PlannedFile[]) => [
  staleHeadline(stale.length),
  ...listText(stale.map((file) => file.output)),
  'Stale files stop the pack. To render them again, delete them and run the same command, or pass --overwrite (with --only <text> for a slice); to keep them as they are, pass --accept-stale.',
].join('\n');

/** The files --accept-stale keeps: on disk, or copied from the seed. */
const acceptedText = (outputs: readonly string[]) => [
  `--accept-stale keeps ${countText(outputs.length, 'file')} drawn by other code than the checkout's, and records ${outputs.length === 1 ? 'it' : 'them'} as current:`,
  ...listText(outputs),
].join('\n');

export const unrecordedText = (count: number, what: string) =>
  `Warning: no source hash is recorded for ${countText(count, what)}, so nothing says whether the code that draws ${count === 1 ? 'it' : 'them'} changed since.`;

/** The checkout's drawing code, and whether a finished file that other code drew is kept (--accept-stale). */
export type SourceCheck = {sourcesHash: SourcesHash; acceptStale: boolean};

/** `staleSeed`: the seed has the file from the plan's props, drawn by other code. */
export type FileSource = {source: 'on-disk'} | {source: 'seed'; entry: PackFileEntry} | {source: 'render'; staleSeed: boolean};

/**
 * Where a planned file comes from, the one rule the dry run and the run share: a file on disk keeps
 * its own logic; a missing one is copied from the seed when the seed's entry matches, else rendered.
 * A seed entry drawn by other code is copied only with --accept-stale, and then recorded as current.
 */
export const fileSource = (file: PlannedFile, onDisk: boolean, seed: PackSeed | undefined, {sourcesHash, acceptStale}: SourceCheck): FileSource => {
  if (onDisk) return {source: 'on-disk'};
  const entry = seedEntryFor(file, seed);
  if (entry === undefined) return {source: 'render', staleSeed: false};
  if (sourceState(file, entry, sourcesHash) !== 'stale') return {source: 'seed', entry};
  return acceptStale ? {source: 'seed', entry: {...entry, sourcesHash: sourcesHash(file.composition)}} : {source: 'render', staleSeed: true};
};

/**
 * The split of a plan with a seed: the outputs copied from it, the ones it has drawn by other code (copied too with
 * --accept-stale), how many of the copied ones do not say what drew them, and how many files render.
 */
export const classifyPlan = (plan: readonly PlannedFile[], existing: ReadonlySet<string>, seed: PackSeed | undefined, check: SourceCheck) => {
  const seeded = new Set<string>();
  const staleInSeed = new Set<string>();
  let unrecorded = 0;
  let toRender = 0;
  for (const file of plan) {
    const from = fileSource(file, existing.has(file.output), seed, check);
    if (from.source === 'on-disk') continue;
    const state = sourceState(file, seedEntryFor(file, seed), check.sourcesHash);
    if (state === 'stale') staleInSeed.add(file.output);
    if (from.source === 'render') {
      toRender += 1;
      continue;
    }
    seeded.add(file.output);
    if (state === 'unrecorded') unrecorded += 1;
  }
  return {seeded, staleInSeed, unrecorded, toRender};
};

/**
 * The dry run's seed line: `seed <path>: 2 files reused, 1 to render` (and, when any, the files already on disk and the
 * ones to render because the seed's are stale).
 */
export const seedSummaryText = (label: string, reused: number, toRender: number, onDisk: number, stale = 0) =>
  `seed ${label}: ${countText(reused, 'file')} reused, ${toRender} to render${onDisk > 0 ? `, ${onDisk} already on disk` : ''}${stale > 0 ? `, ${stale} not reused because the code that draws ${stale === 1 ? 'it' : 'them'} changed` : ''}`;

/** Everything --dry-run prints about the files: one line each, the seed's split when there is one, the estimate, what the sources say. */
export const dryRunReport = ({plan, existing, seed, recorded = new Map(), sourcesHash, acceptStale = false}: {
  plan: readonly PlannedFile[]; existing: ReadonlySet<string>; seed?: PackSeed;
  /** The entries of the pack's manifest.json (recordedFiles). */
  recorded?: ReadonlyMap<string, PackFileEntry>;
  sourcesHash: SourcesHash; acceptStale?: boolean;
}) => {
  const {seeded, staleInSeed, unrecorded, toRender} = classifyPlan(plan, existing, seed, {sourcesHash, acceptStale});
  const finished = finishedFiles({plan, existing, recorded, sourcesHash});
  const onDisk = plan.filter((file) => existing.has(file.output)).length;
  const stale = [...finished.stale.map((file) => file.output), ...staleInSeed];
  return [
    dryRunText(plan, existing, seed && seeded, new Set(stale)),
    ...(seed === undefined ? [] : [seedSummaryText(seed.label, seeded.size, toRender, onDisk, acceptStale ? 0 : staleInSeed.size)]),
    estimateText(plan, existing, seeded),
    ...(acceptStale && stale.length > 0 ? [acceptedText(stale)] : []),
    ...(finished.unrecorded.length > 0 ? [unrecordedText(finished.unrecorded.length, 'finished file')] : []),
    ...(unrecorded > 0 ? [unrecordedText(unrecorded, 'seed file')] : []),
  ].join('\n');
};

/** How many scratch directories of interrupted exports were (or will be) removed. */
export const scratchText = (count: number, done: 'removed' | 'will-be-removed') => {
  const noun = count === 1 ? 'scratch folder' : 'scratch folders';
  const verb = done === 'removed' ? 'removed.' : 'will be removed when the pack is built.';
  return `${count} ${noun} of interrupted exports ${verb}`;
};

/** Every side effect of a pack run, injected so the run loop is tested without rendering. */
export type PackRunEffects = {
  exists: (file: string) => Promise<boolean>;
  freeBytes: () => Promise<number>;
  /** Renders one file; resolves once the file (and its sidecar, for sized kinds) is published. */
  exportFile: (file: PlannedFile, overwrite: boolean) => Promise<void>;
  readJson: (file: string) => Promise<unknown | null>;
  /** Size of a finished file, in bytes. */
  fileBytes: (file: string) => Promise<number>;
  remove: (file: string) => Promise<void>;
  writeManifest: (file: string, data: unknown) => Promise<void>;
  /** Removes the scratch directories interrupted exports left behind; returns what it removed. */
  sweepScratch: () => Promise<string[]>;
  /**
   * --seed: copies the seed's file for `entry` to `file.output` through a temporary name beside it,
   * checks it (size; CRC-32 from a zip) and renames it into place; throws when the copy or the check fails.
   */
  seedFile?: (file: PlannedFile, entry: PackFileEntry) => Promise<void>;
  /**
   * The hash of the code that draws a composition: the checkout's as the run starts, and, once exportFile resolves, the
   * one it rendered with.
   */
  sourcesHash: SourcesHash;
  /**
   * Called between two files of the plan, before the next file's disk check: where render:pack gives the render slot
   * back to a product job waiting for it (scripts/pack-slot.ts). Never during a file. `wrote`: the file before was
   * rendered or copied from the seed, not skipped.
   */
  betweenFiles?: (wrote: boolean) => Promise<void>;
  log: (message: string) => void;
};

/**
 * Renders the plan strictly one file at a time. Existing files are skipped unless `overwrite`,
 * so an interrupted build resumes where it stopped. A file whose recorded props hash differs from
 * the plan's renders again, with a warning; a file without a recorded hash is skipped with a warning. A finished file that
 * other code drew (its props the same, its sources hash not) stops the run before it changes anything, unless
 * `acceptStale` keeps it as it is. The pack manifest is rewritten after every
 * file: the per-file sidecars are deleted once read, so their data must already be on disk.
 * `plan` is what this run renders (an --only slice or all of it); `fullPlan` is the pack's whole
 * plan, before --only: manifest entries it no longer has are pruned before the first save.
 */
/** The `[n/m]` that starts each file's line in the render log; the watch band reads it with PACK_COUNTER_PATTERN. */
export const packCounter = (index: number, total: number) => `[${index + 1}/${total}]`;
export const PACK_COUNTER_PATTERN = '\\[(\\d+)/(\\d+)\\]';

export const runPack = async ({manifest, plan, fullPlan, overwrite, deps, effects, diskLabel, target = manifest.name, diskWait, seed, acceptStale = false}: {
  manifest: PackManifest; plan: readonly PlannedFile[]; fullPlan: readonly PlannedFile[]; overwrite: boolean;
  deps: PackDeps; effects: PackRunEffects; diskLabel: string;
  /** How the CLI named the pack (a name or a .json path), repeated in the next step it points to. */
  target?: string;
  /** `--wait-disk`: below a disk floor the run waits for space (waitForFloor) instead of failing at once. */
  diskWait?: DiskWait;
  /** `--seed`: a missing file whose seed entry matches the plan is copied (effects.seedFile) instead of rendered. */
  seed?: PackSeed;
  /** `--accept-stale`: finished files that other code drew are kept, on disk or from the seed, and recorded as current. */
  acceptStale?: boolean;
}) => {
  if (seed !== undefined && overwrite) throw new Error(SEED_WITH_OVERWRITE);
  if (seed !== undefined && effects.seedFile === undefined) throw new Error('A seeded run needs the seedFile effect.');
  const keepFloor = async (assertFloor: (free: number) => void, waitingLine: (free: number) => string) => {
    if (diskWait === undefined) assertFloor(await effects.freeBytes());
    else await waitForFloor({assertFloor, waitingLine, freeBytes: effects.freeBytes, log: effects.log, diskWait});
  };
  const packRoot = path.posix.join('out', 'packs', manifest.name);
  const manifestPath = path.posix.join(packRoot, 'manifest.json');
  const previousFiles = recordedFiles(await effects.readJson(manifestPath), packRoot);
  if (!overwrite) {
    const existing = new Set<string>();
    for (const file of plan) if (await effects.exists(file.output)) existing.add(file.output);
    const {stale} = finishedFiles({plan, existing, recorded: previousFiles, sourcesHash: effects.sourcesHash});
    if (stale.length > 0 && !acceptStale) throw new Error(staleText(stale));
    for (const file of stale) previousFiles.set(file.output, {...previousFiles.get(file.output)!, sourcesHash: effects.sourcesHash(file.composition)});
    const {staleInSeed, unrecorded} = classifyPlan(plan, existing, seed, {sourcesHash: effects.sourcesHash, acceptStale});
    const accepted = acceptStale ? [...stale.map((file) => file.output), ...staleInSeed] : [];
    if (accepted.length > 0) effects.log(acceptedText(accepted));
    if (unrecorded > 0) effects.log(unrecordedText(unrecorded, 'seed file'));
  }
  // Files outside this run (another --only slice) keep their entries; files the whole plan no longer has lose them.
  const planned = new Set(fullPlan.map((file) => file.output));
  const entries = new Map([...previousFiles].filter(([file]) => planned.has(file)));
  const save = () => effects.writeManifest(manifestPath, {
    name: manifest.name,
    profile: manifest.profile ?? 'master',
    files: [...entries.values()].sort((a, b) => a.file.localeCompare(b.file)),
  });
  // Partial renders of an interrupted run are never valid output: gone before anything else, freeing their space.
  const swept = await effects.sweepScratch();
  if (swept.length > 0) effects.log(scratchText(swept.length, 'removed'));
  await keepFloor(
    (free) => assertCanStart({free, where: diskLabel, then: PACK_RESUME}),
    startWaitingLine,
  );
  let rendered = 0;
  let skipped = 0;
  let copied = 0;
  let wrote = false;
  for (const [index, file] of plan.entries()) {
    if (index > 0) await effects.betweenFiles?.(wrote);
    const counter = packCounter(index, plan.length);
    const sidecar = `${file.output}.json`;
    const asset = deps.getAsset(file.composition);
    const known = previousFiles.get(file.output);
    const onDisk = !overwrite && await effects.exists(file.output);
    // The name alone does not say the file matches the plan: a recorded hash that differs renders it again.
    const changed = onDisk && propsChanged(file, known);
    const source = fileSource(file, onDisk, seed, {sourcesHash: effects.sourcesHash, acceptStale});
    let fromSeed: PackFileEntry | undefined;
    if (source.source === 'seed') {
      // The copy lands on this disk like a render: the same floor, against the seed's own size.
      const need = source.entry.bytes ?? diskNeed(file);
      await keepFloor(
        (free) => assertCanGoOn({free, estimate: need, where: diskLabel, then: PACK_RESUME}),
        (free) => `waiting for disk: ${gibibytes(free)} free, next file needs ${gibibytes(need)} and ${gibibytes(RUN_MIN_FREE_BYTES)} must stay free`,
      );
      try {
        await effects.seedFile!(file, source.entry);
        fromSeed = source.entry;
        effects.log(`${counter} ${file.output}: copied from the seed.`);
        copied += 1;
      } catch (error) {
        effects.log(`${counter} ${file.output}: Warning: the seed's copy failed (${error instanceof Error ? error.message : String(error)}); rendering it instead.`);
      }
    }
    const renderNow = (!onDisk || changed) && fromSeed === undefined;
    wrote = renderNow || fromSeed !== undefined;
    if (fromSeed !== undefined) {
      // Counted as copied above.
    } else if (!renderNow) {
      const warning = known?.propsHash === undefined
        ? ' Warning: no props hash is recorded for it, so it may not match the plan; run with --overwrite to render it again.'
        : sourceState(file, known, effects.sourcesHash) === 'unrecorded'
          ? ' Warning: no source hash is recorded for it, so the code that draws it may have changed since; run with --overwrite to render it again.'
          : '';
      effects.log(`${counter} ${file.output}: already exists, skipping.${warning}`);
      skipped += 1;
    } else {
      // Checked again per file, against what this file takes: one pack can take many gigabytes.
      const need = diskNeed(file);
      await keepFloor(
        (free) => assertCanGoOn({free, estimate: need, where: diskLabel, then: PACK_RESUME}),
        (free) => `waiting for disk: ${gibibytes(free)} free, next file needs ${gibibytes(need)} and ${gibibytes(RUN_MIN_FREE_BYTES)} must stay free`,
      );
      effects.log(changed
        ? `${counter} ${file.output}: Warning: its props changed since it was rendered; rendering it again.`
        : source.source === 'render' && source.staleSeed
          ? `${counter} ${file.output}: Warning: the code that draws it changed since the seed's was rendered; rendering it again.`
          : `${counter} ${file.output}`);
      await effects.exportFile(file, overwrite || changed);
      rendered += 1;
    }
    // What the file on disk now comes from: the plan and the bundle's code when it was just rendered, the old entry otherwise.
    const {propsHash, sourcesHash} = renderNow
      ? {propsHash: packPropsHash(file), sourcesHash: sourcesHashFor(file, effects.sourcesHash)}
      : fromSeed ?? known ?? {};
    // A leftover sidecar (fresh render or an interrupted run) wins over older data, then leaves the pack folder.
    // A seeded file has none: the seed's entry is its record.
    const data = fromSeed ?? await effects.readJson(sidecar);
    // Take geometry from the source, but file names and OBS mask links from the current plan.
    const entry = data !== null
      ? packFileEntry(file, packRoot, asset, data as Sidecar, propsHash, sourcesHash)
      : (renderNow ? null : known) ?? packFileEntry(file, packRoot, asset, null, propsHash, sourcesHash);
    // Read from the disk every time: an entry from an older run may predate the field or the file.
    entries.set(file.output, {...entry, bytes: await effects.fileBytes(file.output)});
    await save();
    if (fromSeed === undefined && data !== null) await effects.remove(sidecar);
  }
  await save();
  const seedPart = seed === undefined ? '' : `, ${copied} copied from the seed ${seed.label}`;
  effects.log(`Pack ${manifest.name}: ${rendered} exported, ${skipped} skipped${seedPart}. Manifest: ${manifestPath}`);
  // The pack folder is a working folder: the buyer gets the zip.
  effects.log(`Next: npm run zip:pack -- ${target}`);
  return {rendered, skipped, copied, manifestPath};
};

/** Same root as scripts/export.ts, without importing the renderer into the planner. */
const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));

/** The pack manifest a CLI target names: a bare name means packs/<name>.json; anything ending in .json is a path. */
export const manifestFile = (target: string) =>
  (target.endsWith('.json') ? path.resolve(target) : path.join(PROJECT_ROOT, 'packs', `${target}.json`));

/** The pack ids packs/ holds, sorted: the options a refused pack name lists. */
export const packIds = () =>
  readdirSync(path.join(PROJECT_ROOT, 'packs')).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -'.json'.length)).sort();

/**
 * The manifest file a CLI target names, shared by render:pack and zip:pack. An unknown pack name
 * is refused with the ids that exist; a .json path that does not exist is refused as a file.
 */
export const existingManifestFile = (target: string) => {
  const file = manifestFile(target);
  if (existsSync(file)) return file;
  if (target.endsWith('.json')) throw new Error(`Manifest not found: ${path.relative(process.cwd(), file) || file}.`);
  throw new Error(`Unknown pack: ${target}. Options: ${packIds().join(', ')}.`);
};

/** The real catalog and presets/ folder behind the planner's injectable dependencies. */
export const realPackDeps: PackDeps = {
  getAsset: (id): PackAsset => {
    const asset = getAsset(id);
    return {
      id: asset.id,
      kind: asset.kind,
      qaOnly: isQaOnly(asset),
      parse: (props) => asset.schema.strict().parse(props) as Record<string, unknown>,
      layout: getLayoutOf(asset),
      motion: getMotionOf(asset),
      mask: getMaskOf(asset),
      maskComposition: getMaskCompositionOf(asset),
    };
  },
  readPreset: (name) => {
    const file = path.join(PROJECT_ROOT, 'presets', `${name}.json`);
    if (!existsSync(file)) throw new Error(`Preset not found: presets/${name}.json.`);
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  },
};
