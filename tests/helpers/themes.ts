import type {AssetKind} from '../../src/kinds';
import type {OrnamentSetId} from '../../src/overlays/shared';
import {sizesForKind, type NamedSize} from '../../src/sizes';
import {LAYOUT_SIZES} from '../../src/stream-grid';
import type {PackNameException} from './pack-name';

/**
 * The overlay themes the tests loop over: each has presets/{chat,block,border}-<theme>.json and
 * packs/<theme>.json, all mandatory (a missing file fails the tests). The four original themes use
 * no ornaments nor lightning; each kit theme wears one ornament set (KIT_SETS), whatever its name.
 */

export const CLASSIC_THEMES = ['neon', 'pastel', 'glass', 'halloween'] as const;
export const KIT_THEMES = [
  'halloween-midnight', 'halloween-haunted-mansion', 'halloween-haunted-interior', 'halloween-cobweb', 'vaporwave-horizon',
  'sand-terminal', 'sticker-pop', 'back-page-doodles',
] as const;
/**
 * Kits whose boxes are the line alone: no ornament set and so no plain twin, one file per size and format, the
 * screens included (owner, 2026-12-21). A new line needs the owner's yes.
 */
export const BARE_KITS = ['back-page-doodles'] as const satisfies readonly (typeof KIT_THEMES)[number][];
export type ClassicTheme = (typeof CLASSIC_THEMES)[number];
export type KitTheme = (typeof KIT_THEMES)[number];
export type DressedKit = Exclude<KitTheme, (typeof BARE_KITS)[number]>;
export type OverlayTheme = ClassicTheme | KitTheme;

/** The ornament set each kit's presets wear (`ornaments`): one kit per set, one set per kit. */
export const KIT_SETS: Readonly<Record<DressedKit, OrnamentSetId>> = {
  'halloween-midnight': 'midnight',
  'halloween-haunted-mansion': 'haunted-mansion',
  'halloween-haunted-interior': 'haunted-interior',
  'halloween-cobweb': 'cobweb',
  'vaporwave-horizon': 'horizon',
  'sand-terminal': 'terminal',
  'sticker-pop': 'sticker',
};

/** Whether a pack is a kit without ornaments (BARE_KITS). */
export const isBareKit = (theme: string): boolean => (BARE_KITS as readonly string[]).includes(theme);

/** What a kit's presets hold in `ornaments`: its set, or 'none' in a kit without any. */
export const kitSetOf = (theme: KitTheme): OrnamentSetId | 'none' => (isBareKit(theme) ? 'none' : KIT_SETS[theme as DressedKit]);

/** The kit theme that wears `set`; a set without its kit fails here, before any harness runs. */
export const kitThemeOf = (set: OrnamentSetId): KitTheme => {
  const themes = KIT_THEMES.filter((theme) => kitSetOf(theme) === set);
  if (themes.length !== 1) throw new Error(`Ornament set "${set}" is worn by ${themes.length} kit themes (KIT_SETS), not 1.`);
  return themes[0]!;
};

export const PRESET_KINDS = ['chat', 'block', 'border'] as const;
export type PresetKind = (typeof PRESET_KINDS)[number];

/**
 * The overlay compositions one kit draws whole, with a schema of its own: the other themes' presets
 * do not apply to them (tests/overlay-registry.test.ts), and every other rule of their kind does.
 */
export const THEMED_COMPOSITIONS: readonly string[] = [
  'CornerStoreChat', 'CornerStoreBlock', 'CornerStoreFrame', 'CornerStoreSticker',
  'SundayGrooveChat', 'SundayGrooveBlock', 'SundayGrooveFrame', 'SundayGrooveSticker', 'AirmailLoop', 'ParcelTagLoop', 'StampFrameLoop', 'LooseStampLoop',
  'TapeClubChat', 'TapeClubBlock', 'TapeClubFrame', 'TapeClubSticker',
  'CutPasteZineChat', 'CutPasteZineBlock', 'CutPasteZineFrame',
  'SunSurveyChat', 'SunSurveyBlock', 'SunSurveyFrame',
  'LateSignalChat', 'LateSignalBlock', 'LateSignalFrame',
];

/** The themes every overlay, preset and pack test covers. */
export const OVERLAY_THEMES: readonly OverlayTheme[] = [...CLASSIC_THEMES, ...KIT_THEMES];

/**
 * Packs shipped before the stream layout grid (owner, 2026-11-25): they keep the sizes they were sold
 * with, without the grid's layout-* sizes (src/stream-grid.ts). Every other theme pack, and every new
 * kit, ships them.
 */
export const PRE_GRID_PACKS: readonly string[] = [
  'neon', 'pastel', 'glass', 'halloween', 'halloween-midnight', 'halloween-haunted-mansion', 'halloween-haunted-interior',
  'halloween-cobweb', 'vaporwave-horizon', 'sand-terminal',
];

/**
 * Packs sold with the grid's 4:3 cam (layout-cam and the chat under it, layout-chat): they keep those
 * two sizes. Every other pack on the grid ships the 16:9 cam's in their place (owner, 2026-11-26); a
 * new line needs the owner's yes.
 */
export const GRID_4X3_PACKS: readonly string[] = ['sticker-pop'];

/**
 * Overlay packs on sale before the rule that a pack's name never appears in the art that goes on air (owner,
 * 2026-12-29): they stay as they are, and the name check (tests/pack-name-kits.test.ts) leaves them out. The list is
 * closed: a new pack never joins it.
 */
export const PRE_NAME_RULE_PACKS: readonly string[] = [
  'back-page-doodles', 'corner-store', 'cut-paste-zine', 'halloween-cobweb', 'halloween-haunted-interior',
  'halloween-haunted-mansion', 'halloween-midnight', 'pen-pal-post', 'prismatic-pop-vertical', 'sticker-pop', 'sunday-groove',
];

/** Whether the name check covers a pack: every overlay pack but those; a pack of backgrounds only is no kit. */
export const isNameChecked = (pack: string): boolean =>
  !PRE_NAME_RULE_PACKS.includes(pack) && !BACKGROUND_PACK_FILE.test(`${pack}.json`);

/**
 * Texts a pack may draw although they hold its name, because the word means something else there: the text as the
 * piece draws it and the reason, per pack.
 */
export const PACK_NAME_EXCEPTIONS: Readonly<Record<string, readonly PackNameException[]>> = {};

/** The cam and the chat under it, by the cam's proportion: a pack on the grid ships one pair, never both. */
const GRID_4X3_SIZES: readonly string[] = ['layout-cam', 'layout-chat'];
const GRID_16X9_SIZES: readonly string[] = ['layout-cam-16x9', 'layout-chat-lg'];

/** A size the layout grid added (layout-*). */
export const isLayoutSize = (id: string) => Object.hasOwn(LAYOUT_SIZES, id);

/**
 * The named sizes of a kind that the theme's pack covers: all of them, less the layout sizes in a pack
 * sold before the grid and, in a pack on it, less the pair of the other cam (GRID_4X3_PACKS).
 */
export const packSizesForKind = (kind: AssetKind, pack: string): readonly NamedSize[] =>
  sizesForKind(kind).filter((size) => (PRE_GRID_PACKS.includes(pack)
    ? !isLayoutSize(size.id)
    : !(GRID_4X3_PACKS.includes(pack) ? GRID_16X9_SIZES : GRID_4X3_SIZES).includes(size.id)));

/** How many layout sizes of a kind the theme's pack carries (0 in a pack sold before the grid). */
export const layoutSizeCount = (kind: AssetKind, pack: string) => packSizesForKind(kind, pack).filter((size) => isLayoutSize(size.id)).length;

/**
 * Kits that ship more than their one box style: the extra styles, in pack order, each shipping the kit's
 * boxes again (chat, block and border, with and without ornaments) from presets/<kind>-<theme>-<style>.json
 * under the variants `<style>` and `<style>-plain`; the kit's own presets stay the main style, without a
 * suffix. Each list has its owner and date; a new line needs the owner's yes. A kit outside this list
 * ships one style.
 */
export const KIT_BOX_STYLES: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  // Sticker Pop's Cream Soda (D-04), Fine Line (D-01) and Indigo Pop (D-02), next to Paper Window (owner, 2026-11-22).
  'sticker-pop': ['cream-soda', 'fine-line', 'indigo-pop'],
};

/** The box styles a theme ships past its main one (KIT_BOX_STYLES), in pack order; none for the others. */
export const boxStylesOf = (theme: string): readonly string[] => KIT_BOX_STYLES[theme as KitTheme] ?? [];

/** Every preset name (without `.json`) of one kind and theme: the main `<kind>-<theme>`, then one per box style. */
export const themePresetNames = (kind: PresetKind, theme: string): string[] =>
  [`${kind}-${theme}`, ...boxStylesOf(theme).map((style) => `${kind}-${theme}-${style}`)];

/** presets/{chat,block,border}-*.json the file list must hold, sorted: every theme's three presets and its box styles', exactly. */
export const expectedPresetFiles = (): string[] =>
  PRESET_KINDS.flatMap((kind) => OVERLAY_THEMES.flatMap((theme) => themePresetNames(kind, theme).map((name) => `${name}.json`))).sort();

/**
 * Overlay compositions a kit ships as a still PNG only, with no WebM: in Haunted Interior the
 * animated chat and borders added little and aliased badly (owner, 2026-10-07).
 */
export const STATIC_ONLY: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  'halloween-haunted-interior': ['ChatLoop', 'BorderLoop'],
  // Back Page Doodles' sheet and its front towers stand still (owner, 2026-12-22).
  'back-page-doodles': ['DoodleMazeLoop'],
};

/** Whether a pack ships that composition as a still PNG only. */
export const isStaticOnly = (pack: string, composition: string): boolean =>
  (STATIC_ONLY[pack as KitTheme] ?? []).includes(composition);

/**
 * Chat presets whose outline is not the kind's 2–3 px: the exact weight, per theme, each with its
 * owner and date; a new line needs the owner's yes.
 */
export const CHAT_STROKE_WIDTHS: Readonly<Partial<Record<KitTheme, number>>> = {
  // Sticker Pop's 6 px ink line, the same as its block and frames (owner, 2026-11-21).
  'sticker-pop': 6,
  // Back Page Doodles' 5 px pen line, the same as its blocks and frames (owner, 2026-12-21).
  'back-page-doodles': 5,
};

/**
 * Kits that ship more than their one background: the exact variants, in pack order (the first is the
 * one `qa:kit` and the mockup video use), each list with its owner and date; a new line needs the
 * owner's yes. A kit outside this list ships exactly one background, without a variant.
 */
export const KIT_BACKGROUND_VARIANTS: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  // Back Page Doodles' sheet, and the three towers that go over the frames (owner, 2026-12-21).
  'back-page-doodles': ['maze', 'front-towers'],
  // Sticker Pop's paper sunburst, pink sunburst, pink sticker stage, paper with stickers and cream grid (owner, 2026-11-22).
  'sticker-pop': ['paper-burst', 'pink-burst', 'pink-stage', 'paper-stickers', 'cream-grid'],
};

/**
 * Kits that ship loose animated stickers (StickerLoop, the `sticker` kind): the exact variants, in pack
 * order (motif × colour), each list with its owner and date; a new line needs the owner's yes. A kit
 * outside this list ships no sticker.
 */
export const KIT_STICKERS: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  // Sticker Pop's star, sparkle and bolt in the stage's six colours, 256 px on a 304 px square (owner, 2026-11-22).
  'sticker-pop': ['star', 'sparkle', 'bolt'].flatMap((motif) => [
    ...['orange', 'cream', 'yellow', 'blue', 'lilac', 'pink'].map((colour) => `${motif}-${colour}`),
    // v2: the star with its tip peeled, in five colours (the cream one keeps no fold; owner, 2026-11-28, item 143).
    ...(motif === 'star' ? ['orange', 'yellow', 'blue', 'lilac', 'pink'].map((colour) => `star-${colour}-peel`) : []),
  ]),
};

/**
 * Kits that ship an alert play of a block (BlockLoop's alert, WebM only: its first frame is empty): the exact
 * variants, in pack order. Sticker Pop v2's AL-A, the layout bar with and without stickers (owner, 2026-11-28, item 143).
 */
export const KIT_ALERTS: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  'sticker-pop': ['alert', 'alert-plain'],
};

/**
 * Kits whose layout bar also ships in other colours: the exact variants, in pack order, each the kit's block preset
 * with its own fillColors and seed, and nothing else (owner, 2026-12-21). A new line needs the owner's yes.
 */
export const KIT_BAR_COLOURS: Readonly<Partial<Record<KitTheme, readonly string[]>>> = {
  'back-page-doodles': ['yellow', 'pink'],
};

/** The kind's stroke weight: 2–3 px, or exactly the weight the theme's exception names. */
export const chatStrokeWidthFits = (width: number, exact?: number): boolean =>
  (exact === undefined ? width >= 2 && width <= 3 : width === exact);

/** WebMs a kit drops for its static-only compositions: chat 5 + 5 sizes, borders 9 + 11 (with and without ornaments), the maze and its towers. */
export const droppedWebms = (pack: string): number =>
  (STATIC_ONLY[pack as KitTheme] ?? []).reduce((sum, composition) => sum + ({ChatLoop: 5 + 5, BorderLoop: 9 + 11, DoodleMazeLoop: 2}[composition] ?? 0), 0);

/**
 * Packs of backgrounds only, sold apart from the kits, found by file name, so a new one needs no list:
 * `<name>-backgrounds` (a kit series' backgrounds, like `halloween-backgrounds`, or one print in its palettes,
 * like `galaxy-backgrounds`), `background-<name>` (one standalone background) and `series-<name>` (a series of
 * backgrounds). Every one is 1920×1080, the catalog's size by decision (docs/packs.md).
 */
export const BACKGROUND_PACK_FILE = /^(?:(?:background|series)-[a-z0-9-]+|[a-z0-9-]+-backgrounds)\.json$/;

/** The background packs among `files` (the names in packs/), without `.json`. */
export const backgroundPacksIn = (files: readonly string[]): string[] =>
  files.filter((file) => BACKGROUND_PACK_FILE.test(file)).map((file) => file.slice(0, -'.json'.length));

/**
 * The kits whose backgrounds a background pack sells, in its order; each one's variant is the theme minus
 * `halloween-`. A pack of a background with no kit (galaxy-backgrounds) is absent.
 */
export const BACKGROUND_PACK_KITS: Readonly<Record<string, readonly KitTheme[]>> = {
  'halloween-backgrounds': ['halloween-midnight', 'halloween-haunted-mansion', 'halloween-haunted-interior', 'halloween-cobweb'],
};

/**
 * packs/*.json `files` (the names in packs/) must hold, sorted: every theme's pack, exactly, and the background
 * packs among them (BACKGROUND_PACK_FILE); any other file is unexpected.
 */
/** Portrait packs have their own layout matrix and never enter the landscape ornament harness. */
export const VERTICAL_PACKS = ['prismatic-pop-vertical'] as const;
/**
 * Kits whose overlays are compositions of their own (THEMED_COMPOSITIONS), not the generic ones in an
 * ornament set: they have no presets/{chat,block,border}-<theme>.json, so they stay out of KIT_THEMES and
 * KIT_SETS. The rules of every sold pack cover them (tests/pack.test.ts), and what each one ships is in
 * its own test (tests/<pack>-pack.test.ts).
 */
export const THEMED_PACKS = ['corner-store', 'pen-pal-post', 'sunday-groove', 'cut-paste-zine', 'paper-dunes', 'late-signal', 'tape-club'] as const;
export const expectedPackFiles = (files: readonly string[]): string[] =>
  [...new Set([...OVERLAY_THEMES.map((name) => `${name}.json`), ...VERTICAL_PACKS.map((name) => `${name}.json`), ...THEMED_PACKS.map((name) => `${name}.json`), ...files.filter((file) => BACKGROUND_PACK_FILE.test(file))])].sort();
