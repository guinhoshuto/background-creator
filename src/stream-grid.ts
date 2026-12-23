/**
 * The stream layout grid of the 16:9 overlay kits (the owner's pick of 2026-11-25, TL-05 and TL-06
 * of the review board `out/review/2026-11-25-twitch-layout/`): on a 1920×1080 scene, a thin even
 * margin and gutter, the biggest 16:9 game window at the top left, a right column with the cam over
 * the chat (or a tall chat alone) and a row of three alert bars under the game, as wide as it.
 *
 * The cam's window is 16:9 in every new kit (owner, 2026-11-26): STREAM_LAYOUT_16X9, with the sizes
 * `layout-cam-16x9` and `layout-chat-lg`. The 4:3 cam the grid started with (STREAM_LAYOUT,
 * `layout-cam` and `layout-chat`) is only for the packs already sold with it (sticker-pop).
 *
 * Like the two reference layouts it was measured on, the grid spaces the drawn frames, not the
 * boxes: a piece's frame reaches past its box (a window border's band and title bar, the side
 * depth), and GRID_REACH holds how far, per side, in the kit the grid was set on (sticker-pop, a
 * window with a 24 px title bar). A kit with a thinner frame keeps the same boxes and shows a few
 * px more gutter.
 *
 * The layout sizes (`layout-*` in src/sizes.ts) and the qa:kit scenes (scripts/stills-job.ts) read
 * this module. A token change resizes files buyers already have, so tests/stream-grid.test.ts pins
 * the sizes: change them only in a planned round.
 */

/** The tokens, in px of the 1920×1080 scene. */
export const STREAM_GRID = {
  width: 1920,
  height: 1080,
  /** Between the scene's edge and every frame. */
  margin: 40,
  /** Between two frames side by side or one above the other. */
  gutter: 24,
  /** The drawn height of the alert bars under the game. */
  barHeight: 120,
  barCount: 3,
} as const;

export type GridTokens = {width: number; height: number; margin: number; gutter: number; barHeight: number; barCount: number};
export type Sides = {readonly left: number; readonly top: number; readonly right: number; readonly bottom: number};
export type GridRect = {x: number; y: number; width: number; height: number};
export type GridPieceKind = 'border' | 'chat' | 'block';

/** The proportion of the cam's window. */
export type CamAspect = {readonly width: number; readonly height: number};
/** The cam of the packs sold before 2026-11-26 (sticker-pop); never in a new kit. */
export const CAM_4X3: CamAspect = {width: 4, height: 3};
/** The cam of every new kit (owner, 2026-11-26). */
export const CAM_16X9: CamAspect = {width: 16, height: 9};

/**
 * How far each kind's drawn frame reaches past its box, per side (measured on the sticker-pop
 * stills of 2026-11-23): the window border's 12 px band, its title bar above (42 with the band)
 * and its side depth right and below (22); the chat's and the block's depth (10 and 8).
 */
export const GRID_REACH: Readonly<Record<GridPieceKind, Sides>> = {
  border: {left: 12, top: 42, right: 22, bottom: 22},
  chat: {left: 0, top: 0, right: 10, bottom: 10},
  block: {left: 0, top: 0, right: 8, bottom: 8},
};

/** A piece of the grid: its box (what OBS receives, the file minus its bleed) and its drawn frame. */
export type GridSlot = {kind: GridPieceKind; box: GridRect; frame: GridRect};

export type StreamGrid = {
  game: GridSlot;
  /** The right column, margin to margin. */
  column: GridRect;
  cam: GridSlot;
  /** The chat under the cam. */
  chat: GridSlot;
  /** The chat alone in the column. */
  chatTall: GridSlot;
  bars: GridSlot[];
};

const slotFromFrame = (kind: GridPieceKind, frame: GridRect, reach: Readonly<Record<GridPieceKind, Sides>>): GridSlot => {
  const r = reach[kind];
  return {
    kind, frame,
    box: {x: frame.x + r.left, y: frame.y + r.top, width: frame.width - r.left - r.right, height: frame.height - r.top - r.bottom},
  };
};

const slotFromBox = (kind: GridPieceKind, box: GridRect, reach: Readonly<Record<GridPieceKind, Sides>>): GridSlot => {
  const r = reach[kind];
  return {
    kind, box,
    frame: {x: box.x - r.left, y: box.y - r.top, width: box.width + r.left + r.right, height: box.height + r.top + r.bottom},
  };
};

/**
 * The grid's pieces. The game's frame takes the height the margins, the bar row and its gutter
 * leave, and its window is the biggest 16:9 with even sides inside it (a multiple of 32×18); the
 * column takes the width that is left. The cam fills the column's width at `camAspect`, its height
 * rounded up to even; the chat takes the rest of the column. The bars split the game's width with
 * the gutter between them, each an even width, and the gaps absorb the remainder so the row ends on
 * the game's frame.
 */
export const streamGrid = (
  camAspect: CamAspect, tokens: GridTokens = STREAM_GRID, reach: Readonly<Record<GridPieceKind, Sides>> = GRID_REACH,
): StreamGrid => {
  const {width, height, margin, gutter, barHeight, barCount} = tokens;
  const rb = reach.border;
  const right = width - margin;
  const bottom = height - margin;
  const barTop = bottom - barHeight;
  const gameFrameHeight = barTop - gutter - margin;
  const windowHeight = Math.floor((gameFrameHeight - rb.top - rb.bottom) / 18) * 18;
  const game = slotFromBox('border', {x: margin + rb.left, y: margin + rb.top, width: (windowHeight / 9) * 16, height: windowHeight}, reach);
  const gameRight = game.frame.x + game.frame.width;
  const column = {x: gameRight + gutter, y: margin, width: right - gameRight - gutter, height: bottom - margin};
  const camWidth = 2 * Math.floor((column.width - rb.left - rb.right) / 2);
  const camHeight = 2 * Math.ceil((camWidth * camAspect.height) / camAspect.width / 2);
  const cam = slotFromBox('border', {x: column.x + rb.left, y: margin + rb.top, width: camWidth, height: camHeight}, reach);
  const chatTop = cam.frame.y + cam.frame.height + gutter;
  const chat = slotFromFrame('chat', {x: column.x, y: chatTop, width: column.width, height: bottom - chatTop}, reach);
  const chatTall = slotFromFrame('chat', {...column}, reach);
  const rowWidth = game.frame.width;
  const barWidth = 2 * Math.floor((rowWidth - (barCount - 1) * gutter) / barCount / 2);
  const gap = barCount > 1 ? (rowWidth - barCount * barWidth) / (barCount - 1) : 0;
  const bars = Array.from({length: barCount}, (_, index) =>
    slotFromFrame('block', {x: Math.round(margin + index * (barWidth + gap)), y: barTop, width: barWidth, height: barHeight}, reach));
  return {game, column, cam, chat, chatTall, bars};
};

/** The grid with the 4:3 cam, as the owner approved it on 2026-11-25: only for the packs sold with it. */
export const STREAM_LAYOUT = streamGrid(CAM_4X3);

/** The grid of every new kit: the same game, bars and tall chat, a 16:9 cam and a taller chat under it. */
export const STREAM_LAYOUT_16X9 = streamGrid(CAM_16X9);

/**
 * The named sizes the grid asks for (src/sizes.ts), by id: the game window, the column's cam, the
 * chat under it, the tall chat and an alert bar, then the 16:9 cam and its chat, which a new kit ships
 * in place of `layout-cam` and `layout-chat`. Boxes, as every named size.
 */
export const LAYOUT_SIZES = {
  'layout-game': {kind: 'border', width: STREAM_LAYOUT.game.box.width, height: STREAM_LAYOUT.game.box.height},
  'layout-cam': {kind: 'border', width: STREAM_LAYOUT.cam.box.width, height: STREAM_LAYOUT.cam.box.height},
  'layout-chat': {kind: 'chat', width: STREAM_LAYOUT.chat.box.width, height: STREAM_LAYOUT.chat.box.height},
  'layout-chat-tall': {kind: 'chat', width: STREAM_LAYOUT.chatTall.box.width, height: STREAM_LAYOUT.chatTall.box.height},
  'layout-bar': {kind: 'block', width: STREAM_LAYOUT.bars[0]!.box.width, height: STREAM_LAYOUT.bars[0]!.box.height},
  'layout-cam-16x9': {kind: 'border', width: STREAM_LAYOUT_16X9.cam.box.width, height: STREAM_LAYOUT_16X9.cam.box.height},
  'layout-chat-lg': {kind: 'chat', width: STREAM_LAYOUT_16X9.chat.box.width, height: STREAM_LAYOUT_16X9.chat.box.height},
} as const;

/**
 * How far a layout piece's ornaments may reach past its outline (`ornamentReach`) on the sides that
 * face another piece across a gutter: half the gutter, so two pieces side by side never touch,
 * whichever of them carries ornaments.
 */
export const LAYOUT_ORNAMENT_REACH = STREAM_GRID.gutter / 2;

export type GridSide = 'left' | 'top' | 'right' | 'bottom';
const SIDES: readonly GridSide[] = ['left', 'top', 'right', 'bottom'];

/** Whether the slot's frame sits on the scene's margin on that side. */
const onMargin = (slot: GridSlot, side: GridSide, tokens: GridTokens = STREAM_GRID) => {
  const {frame} = slot;
  if (side === 'left') return frame.x === tokens.margin;
  if (side === 'top') return frame.y === tokens.margin;
  if (side === 'right') return frame.x + frame.width === tokens.width - tokens.margin;
  return frame.y + frame.height === tokens.height - tokens.margin;
};

const LAYOUT_SLOTS: Record<keyof typeof LAYOUT_SIZES, GridSlot[]> = {
  'layout-game': [STREAM_LAYOUT.game], 'layout-cam': [STREAM_LAYOUT.cam], 'layout-chat': [STREAM_LAYOUT.chat],
  'layout-chat-tall': [STREAM_LAYOUT.chatTall], 'layout-bar': STREAM_LAYOUT.bars,
  'layout-cam-16x9': [STREAM_LAYOUT_16X9.cam], 'layout-chat-lg': [STREAM_LAYOUT_16X9.chat],
};

/**
 * The sides of each layout size that face the scene's outer margin in every slot it takes
 * (`ornamentOpenSides`, set by the size itself): there its ornaments keep their full size, in the
 * bleed and the margin (owner, 2026-11-25); the other sides face a neighbour across a gutter and
 * take LAYOUT_ORNAMENT_REACH. The bar serves three slots, so only the bottom is open to all of them.
 */
export const LAYOUT_OPEN_SIDES = Object.fromEntries(Object.entries(LAYOUT_SLOTS).map(([id, slots]) =>
  [id, SIDES.filter((side) => slots.every((slot) => onMargin(slot, side)))])) as Record<keyof typeof LAYOUT_SIZES, GridSide[]>;

/** One overlay of a scene: a named size (and the pack variant, when not the ornamented piece) at its box's top-left corner. */
export type SceneLayer = {size: string; variant?: string; x: number; y: number};
export type StreamScene = {out: string; layers: SceneLayer[]};

/** The pack variant of a scene's game, its camera, its chat and each of its bars, left to right; undefined is the ornamented piece. */
type SceneVariants = {game?: string; cam: string | undefined; chat: string | undefined; bars: readonly (string | undefined)[]};
const PLAIN_VARIANTS: SceneVariants = {cam: 'plain', chat: 'plain', bars: ['plain', 'plain', 'plain']};

const at = (size: keyof typeof LAYOUT_SIZES, slot: GridSlot, variant?: string): SceneLayer =>
  ({size, ...(variant === undefined ? {} : {variant}), x: slot.box.x, y: slot.box.y});

/**
 * The qa:kit scenes on a grid, its cam and the chat under it by their sizes. One piece keeps its
 * ornaments, the big window (the game, or the camera of a Just Chatting stream), whose star faces
 * the margin at full size, and the others are plain, so a scene never stacks ornaments on every
 * frame. A kit whose approved scene differs says so in `variants`, never in a position.
 */
const gridScenes = (
  layout: StreamGrid, camSize: keyof typeof LAYOUT_SIZES, chatSize: keyof typeof LAYOUT_SIZES, variants: SceneVariants = PLAIN_VARIANTS,
): StreamScene[] => [
  {out: 'mock-chatting', layers: [
    at('layout-game', layout.game, variants.game), at('layout-chat-tall', layout.chatTall, variants.chat),
    ...layout.bars.map((bar, index) => at('layout-bar', bar, variants.bars[index])),
  ]},
  {out: 'mock-gameplay', layers: [
    at('layout-game', layout.game, variants.game), at(camSize, layout.cam, variants.cam), at(chatSize, layout.chat, variants.chat),
    ...layout.bars.map((bar, index) => at('layout-bar', bar, variants.bars[index])),
  ]},
];

/** The scenes with the 4:3 cam, for the packs sold with it. */
export const GRID_SCENES = gridScenes(STREAM_LAYOUT, 'layout-cam', 'layout-chat');

/** The scenes of every new kit, with the 16:9 cam. */
export const GRID_SCENES_16X9 = gridScenes(STREAM_LAYOUT_16X9, 'layout-cam-16x9', 'layout-chat-lg');

/**
 * The scenes of a kit that sells its bar in three colors (corner-store, owner, 2026-12-22): one bar of
 * each, and the camera ornamented too, since its arm and the game's awning both hang from the scene's
 * ceiling.
 */
export const GRID_SCENES_BAR_COLORS = gridScenes(STREAM_LAYOUT_16X9, 'layout-cam-16x9', 'layout-chat-lg',
  {cam: undefined, chat: 'plain', bars: ['plain', 'green-plain', 'cream-plain']});

/** The same scenes for a kit drawn in one look, without plain twins: its bars in the three papers of Pen Pal Post. */
export const ONE_LOOK_SCENES = gridScenes(STREAM_LAYOUT_16X9, 'layout-cam-16x9', 'layout-chat-lg',
  {cam: undefined, chat: undefined, bars: [undefined, 'gold', 'sky']});

/** The same scenes for Cut and Paste Zine, one look without plain twins too: its bars in newspaper, blue paper and photocopy. */
export const PAPER_BAR_SCENES = gridScenes(STREAM_LAYOUT_16X9, 'layout-cam-16x9', 'layout-chat-lg',
  {cam: undefined, chat: undefined, bars: [undefined, 'blue', 'xerox']});

/**
 * The scenes of a kit whose every file names its color scheme (sunday-groove, the owner's SG-01, 2026-12-22): the
 * first scheme whole, every piece with its ornaments, and a bar in each of its tones, cool, main and warm.
 */
export const SCHEME_SCENES = gridScenes(STREAM_LAYOUT_16X9, 'layout-cam-16x9', 'layout-chat-lg',
  {game: 'orange-teal', cam: 'orange-teal', chat: 'orange-teal', bars: ['cool-orange-teal', 'orange-teal', 'warm-orange-teal']});
