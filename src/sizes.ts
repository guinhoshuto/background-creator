import {kindPolicies, type AssetKind, type OverlayKind} from './kinds';
import {getBoxCanvas} from './overlays/shared/box';
import type {PanelShape} from './overlays/shared/shape';
import type {OutputFormat} from './settings';
import {LAYOUT_OPEN_SIDES, LAYOUT_SIZES, type GridSide} from './stream-grid';

/**
 * Extra props a named size sets besides width/height/bleed: what the product itself requires
 * (a border's fit, a block's or a border's shape; no glow, halo or side, the depth, on a panel
 * without bleed). They
 * win over a preset or a --props file, as the box does, so the size id alone yields a file that
 * fits: a round size draws a circle, and a rectangular one a rectangle even over a round preset.
 */
export type SizeProps = {
  readonly fit?: 'window' | 'screen'; readonly shape?: PanelShape; readonly glow?: number; readonly halo?: number;
  readonly depth?: number;
  /** A layout size's sides on the scene's outer margin, where its ornaments keep their full size (src/stream-grid.ts). */
  readonly ornamentOpenSides?: readonly GridSide[];
};

export type NamedSize = {
  readonly id: string;
  readonly kind: OverlayKind;
  readonly label: string;
  readonly use: string;
  /** The box: the visible panel (chat/block) or the transparent window (border). */
  readonly width: number;
  readonly height: number;
  /** Transparent margin around the box for glow and halo; the file is box + 2·bleed. */
  readonly bleed: number;
  readonly props?: SizeProps;
  /** The buyer's folder for this size when it is not the kind's (a pack only; the Studio keeps the kind's). */
  readonly folder?: string;
};

/** A layout size's box, as the grid computes it (src/stream-grid.ts). */
const pick = (id: keyof typeof LAYOUT_SIZES) => ({width: LAYOUT_SIZES[id].width, height: LAYOUT_SIZES[id].height});

/** The product line: every size is sold, so ids are stable file-name tags. */
const NAMED_SIZE_TABLE = [
  // chat: the box is the chat panel.
  {id: 'chat-compact', kind: 'chat', label: 'Compact chat', use: 'screen corner, layouts with a large camera', width: 360, height: 480, bleed: 32},
  {id: 'chat-standard', kind: 'chat', label: 'Standard chat', use: 'regular chat box (OBS, StreamElements, Streamlabs)', width: 400, height: 600, bleed: 32},
  {id: 'chat-tall', kind: 'chat', label: 'Tall chat', use: 'tall side panel next to the game', width: 400, height: 800, bleed: 32},
  {id: 'chat-column', kind: 'chat', label: 'Column chat', use: 'full-height column; the file is exactly as tall as the screen', width: 448, height: 1016, bleed: 32},
  {id: 'chat-vertical', kind: 'chat', label: 'Vertical chat', use: 'vertical streams (1080×1920 screen), bottom half', width: 960, height: 640, bleed: 32},
  // Layout grid (src/stream-grid.ts): the right column's chat, under the cam or alone. New kits ship the 16:9 cam
  // and its chat (layout-cam-16x9, layout-chat-lg); layout-cam and layout-chat stay for the packs sold with a 4:3 cam.
  {id: 'layout-chat', kind: 'chat', label: 'Layout chat', use: 'chat under the camera in the right column of the stream layout grid', ...pick('layout-chat'), bleed: 32, props: {ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-chat']}},
  {id: 'layout-chat-tall', kind: 'chat', label: 'Layout tall chat', use: 'chat alone in the right column of the stream layout grid, margin to margin', ...pick('layout-chat-tall'), bleed: 32, props: {ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-chat-tall']}},
  {id: 'layout-chat-lg', kind: 'chat', label: 'Layout large chat', use: 'chat under the 16:9 camera in the right column of the stream layout grid', ...pick('layout-chat-lg'), bleed: 32, props: {ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-chat-lg']}},
  // block: the box is the text panel. `shape` is spelled out so a size id alone fixes the product.
  {id: 'label-sm', kind: 'block', label: 'Small label', use: 'short badge: "LIVE", @user', width: 320, height: 64, bleed: 24, props: {shape: 'rectangle'}},
  {id: 'label', kind: 'block', label: 'Label', use: 'labels: latest follower, goal, socials', width: 480, height: 96, bleed: 24, props: {shape: 'rectangle'}},
  {id: 'lower-third', kind: 'block', label: 'Banner', use: 'lower third: name + title', width: 1200, height: 160, bleed: 32, props: {shape: 'rectangle'}},
  {id: 'title', kind: 'block', label: 'Title', use: 'screen titles (Starting, Be right back, Ending)', width: 1200, height: 240, bleed: 32, props: {shape: 'rectangle'}},
  {id: 'card', kind: 'block', label: 'Card', use: '16:9 card: schedule, rules, sponsor', width: 640, height: 360, bleed: 32, props: {shape: 'rectangle'}},
  {id: 'square', kind: 'block', label: 'Square', use: 'QR code, avatar, highlight', width: 480, height: 480, bleed: 32, props: {shape: 'rectangle'}},
  {id: 'list', kind: 'block', label: 'List', use: 'vertical list: weekly schedule, top supporters', width: 480, height: 720, bleed: 32, props: {shape: 'rectangle'}},
  {id: 'layout-bar', kind: 'block', label: 'Layout bar', use: 'alert or goal bar, three in a row under the game window of the stream layout grid', ...pick('layout-bar'), bleed: 32, props: {shape: 'rectangle', ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-bar']}},
  // Round blocks: the text goes in the square centred inside the circle.
  {id: 'circle-sm', kind: 'block', label: 'Small circle', use: 'small badge: icon, social network, "LIVE"', width: 160, height: 160, bleed: 24, props: {shape: 'circle'}},
  {id: 'circle', kind: 'block', label: 'Circle', use: 'avatar, logo, counter', width: 320, height: 320, bleed: 32, props: {shape: 'circle'}},
  {id: 'circle-lg', kind: 'block', label: 'Large circle', use: 'highlight, giveaway, goal', width: 480, height: 480, bleed: 32, props: {shape: 'circle'}},
  // No bleed: the panel is the whole file, so nothing may glow outside it, and it has no side.
  {id: 'twitch-panel', kind: 'block', label: 'Twitch panel', use: 'Twitch profile panels (PNG/GIF, no outer glow)', width: 320, height: 160, bleed: 0, props: {shape: 'rectangle', glow: 0, halo: 0, depth: 0}, folder: 'twitch-panels'},
  // border: the box is the transparent window; frame and glow go outward into the bleed.
  // `fit` and `shape` are spelled out so a size id alone fixes the product, whatever a preset says.
  {id: 'webcam-16x9', kind: 'border', label: 'Webcam 16:9', use: 'standard camera', width: 640, height: 360, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  {id: 'webcam-16x9-lg', kind: 'border', label: 'Large webcam 16:9', use: 'large camera (Just Chatting)', width: 960, height: 540, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  {id: 'webcam-4x3', kind: 'border', label: 'Webcam 4:3', use: '4:3 cameras', width: 480, height: 360, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  {id: 'webcam-square', kind: 'border', label: 'Square webcam', use: 'square camera (for a round camera, use webcam-round)', width: 400, height: 400, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  // Round windows: the camera goes through the window's OBS mask (the white disc) to turn round.
  {id: 'webcam-round-sm', kind: 'border', label: 'Small round webcam', use: 'small round camera in the corner', width: 280, height: 280, bleed: 48, props: {fit: 'window', shape: 'circle'}},
  {id: 'webcam-round', kind: 'border', label: 'Round webcam', use: 'standard round camera', width: 400, height: 400, bleed: 48, props: {fit: 'window', shape: 'circle'}},
  {id: 'webcam-round-lg', kind: 'border', label: 'Large round webcam', use: 'large round camera for Just Chatting', width: 560, height: 560, bleed: 48, props: {fit: 'window', shape: 'circle'}},
  {id: 'webcam-vertical', kind: 'border', label: 'Vertical webcam', use: '9:16 camera in vertical streams', width: 360, height: 640, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  {id: 'gameplay', kind: 'border', label: 'Game', use: 'game capture in layouts with a side column', width: 1440, height: 810, bleed: 48, props: {fit: 'window', shape: 'rectangle'}},
  {id: 'layout-game', kind: 'border', label: 'Layout game', use: 'game capture in the stream layout grid (camera and chat column on the right, alert bars below)', ...pick('layout-game'), bleed: 48, props: {fit: 'window', shape: 'rectangle', ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-game']}},
  {id: 'layout-cam', kind: 'border', label: 'Layout cam', use: '4:3 camera at the top of the right column of the stream layout grid', ...pick('layout-cam'), bleed: 48, props: {fit: 'window', shape: 'rectangle', ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-cam']}},
  {id: 'layout-cam-16x9', kind: 'border', label: 'Layout cam 16:9', use: '16:9 camera at the top of the right column of the stream layout grid', ...pick('layout-cam-16x9'), bleed: 48, props: {fit: 'window', shape: 'rectangle', ornamentOpenSides: LAYOUT_OPEN_SIDES['layout-cam-16x9']}},
  // Full-screen frames: the box is the whole file, so the frame is drawn inward.
  {id: 'fullscreen', kind: 'border', label: 'Full screen', use: 'border for the whole screen', width: 1920, height: 1080, bleed: 0, props: {fit: 'screen', shape: 'rectangle'}},
  {id: 'fullscreen-vertical', kind: 'border', label: 'Vertical screen', use: 'border for the whole vertical screen', width: 1080, height: 1920, bleed: 0, props: {fit: 'screen', shape: 'rectangle'}},
  // vertical: the kind's fixed canvas, so the size only tags the file. Provisional id: it reaches
  // buyers, so it goes on the direction sheet for the owner's yes before any pack ships it.
  {id: 'live-frame', kind: 'vertical', label: 'Live frame', use: 'full 1080×1920 frame for mobile live streams, with transparent windows', width: 1080, height: 1920, bleed: 0},
  // sticker: the kind's fixed canvas, so the size only tags the file, like live-frame.
  {id: 'sticker', kind: 'sticker', label: 'Sticker', use: 'loose animated sticker, 256 px tall at rest, centred on a transparent square', width: 304, height: 304, bleed: 0},
] as const satisfies readonly NamedSize[];

export const NAMED_SIZES: readonly NamedSize[] = NAMED_SIZE_TABLE;

export const getSize = (id: string): NamedSize => {
  const size = NAMED_SIZES.find((entry) => entry.id === id);
  if (!size) throw new Error(`Unknown size: ${id}. Options: ${NAMED_SIZES.map((entry) => entry.id).join(', ')}.`);
  return size;
};

export const sizesForKind = (kind: AssetKind): NamedSize[] => NAMED_SIZES.filter((size) => size.kind === kind);

/** The file size: the box centred inside a transparent bleed on every side. */
export const canvasOf = (size: Pick<NamedSize, 'width' | 'height' | 'bleed'>) => getBoxCanvas(size).canvas;

/**
 * Props a named size sets before the schema parses the rest. A kind of fixed size has no
 * width/height props at all: its size only names the file, so it sets nothing but its extras.
 */
export const sizeProps = (size: NamedSize): Record<string, unknown> => (kindPolicies[size.kind].fixedSize
  ? {...size.props}
  : {width: size.width, height: size.height, bleed: size.bleed, ...size.props});

type SizedProps = {width?: unknown; height?: unknown; bleed?: unknown} & Record<string, unknown>;

/**
 * The named size these props describe exactly (box, bleed, fit and shape), if any. A border's
 * window mask (`mask`) is the window alone, without the bleed, so it matches its size by the box.
 */
export const matchNamedSize = (kind: AssetKind, props: SizedProps): NamedSize | undefined => {
  // A kind of fixed size is named by the size whose file is its canvas, whatever the props.
  const fixed = kindPolicies[kind].fixedSize;
  if (fixed) {
    return sizesForKind(kind).find((size) => {
      const canvas = canvasOf(size);
      return canvas.width === fixed.width && canvas.height === fixed.height;
    });
  }
  return sizesForKind(kind).find((size) =>
    props.width === size.width && props.height === size.height && (props.bleed === size.bleed || props.mask === true)
    // A window-sized border drawn as a full-screen frame is a different product; fit defaults to the window.
    && (props.fit ?? 'window') === (size.props?.fit ?? 'window')
    // So is a round one in a square box: webcam-round is not webcam-square, though both are 400×400.
    && (props.shape ?? 'rectangle') === (size.props?.shape ?? 'rectangle'));
};

/**
 * File-name tag: the named size id, or the box as <W>x<H> for free sizes, followed by -circle for
 * a round one, so a free circle never takes the name of the square of the same box.
 */
export const sizeTag = (kind: AssetKind, props: SizedProps): string => {
  const named = matchNamedSize(kind, props);
  if (named) return named.id;
  if (typeof props.width !== 'number' || typeof props.height !== 'number') {
    throw new Error('This composition has no width/height: use the name without a size.');
  }
  return `${props.width}x${props.height}${props.shape === 'circle' ? '-circle' : ''}`;
};

/**
 * The file name without extension: Remotion's `defaultOutName` appends the extension itself. A
 * window mask is tagged after its size: `BorderLoop-webcam-16x9-mask`. A background rendered from a
 * preset file carries the preset's name, so two presets of one composition never share a file:
 * `WebGLLoop-webgl-aurora`.
 */
export const assetFileStem = ({id, kind, props, preset}: {id: string; kind: AssetKind; props: SizedProps; preset?: string}) =>
  (kind === 'background'
    ? (preset ? `${id}-${preset}` : id)
    : `${id}-${sizeTag(kind, props)}${props.mask === true ? '-mask' : ''}`);

/** Backgrounds keep <Id>[-<preset>].<ext>; sized kinds carry the size: <Id>-<sizeId|WxH>.<ext>. */
export const assetFileName = ({id, kind, props, format, preset}: {
  id: string; kind: AssetKind; props: SizedProps; format: OutputFormat; preset?: string;
}) => `${assetFileStem({id, kind, props, preset})}.${format}`;
