/**
 * The frames' geometry: the wooden TV round a game, the moulded plastic shell round a camera, the record round a round one,
 * and the wood of a whole screen. In px from the box's corner, which on fit `window` is the window's.
 */
import {MIN_FLOWER, flowerOnCorner, hasOrnaments, onGrid, roomOn, type Corner, type FlowerSpot, type Room, type Sides} from './geometry';
import {boxPath, circlePath, roundRectPath, type Box} from './ink';
import {COOL, CREAM, DEEP, MAIN, WARM, type Scheme, type Tint} from './palette';
import {flowerLine, flowerReach, type Window} from './parts';

export type FrameBox = {width: number; height: number; fit: 'window' | 'screen'; shape: 'rectangle' | 'circle'};
export type FrameProps = FrameBox & Room;

export type FramePiece = 'screen' | 'record' | 'tv' | 'plastic';
/** The width from which a window is a game's, not a camera's. */
export const TV_WIDTH = 1200;
export const framePiece = ({width, fit, shape}: FrameBox): FramePiece => {
  if (fit === 'screen') return 'screen';
  if (shape === 'circle') return 'record';
  return width >= TV_WIDTH ? 'tv' : 'plastic';
};

/** The contour of every frame. Its middle runs on the body's edge, so half of it is drawn past `bodySides`. */
export const FRAME_LINE = 7;
/** From the window to the middle of the frame's contour, per side; a whole screen's wood goes inwards. */
export const bodySides = (piece: FramePiece, grid: boolean): Sides => {
  switch (piece) {
    case 'screen': return {left: 0, top: 0, right: 0, bottom: 0};
    case 'tv': return {left: 12, top: 42, right: 22, bottom: 22};
    case 'plastic': return grid ? {left: 12, top: 42, right: 22, bottom: 22} : {left: 30, top: 30, right: 30, bottom: 30};
    case 'record': return {left: 40, top: 40, right: 40, bottom: 40};
  }
};
/** How far the flat shadow falls. The record is black as its shadow would be, so it has none. */
export const frameShadow = (piece: FramePiece, grid: boolean): {x: number; y: number} => {
  if (piece === 'tv' || (piece === 'plastic' && grid)) return {x: 10, y: 12};
  return piece === 'plastic' ? {x: 9, y: 11} : {x: 0, y: 0};
};

/** The band of wood round a whole screen. */
export const SCREEN_BAND = 28;
/** The corner of each window: `shape circle` rounds the record's whole. */
export const WINDOW_CORNER = {screen: 22, tv: 22, plastic: 30} as const;
export const frameWindow = (props: FrameBox): Window => {
  const {width, height} = props, piece = framePiece(props);
  if (piece === 'record') return {x: 0, y: 0, width, height, radius: width / 2};
  const inset = piece === 'screen' ? SCREEN_BAND : 0, across = width - 2 * inset, down = height - 2 * inset;
  return {x: inset, y: inset, width: across, height: down, radius: Math.max(0, Math.min(WINDOW_CORNER[piece], across / 2, down / 2))};
};

const grown = ({width, height}: FrameBox, {left, top, right, bottom}: Sides): Box => ({x: -left, y: -top, width: width + left + right, height: height + top + bottom});
/** An outline round the window: its box and its corner, to the middle of the contour. */
export type Shell = Box & {radius: number};
const shell = (props: FrameBox, sides: Sides, radius: number): Shell => {
  const area = grown(props, sides);
  return {...area, radius: Math.min(radius, area.width / 2, area.height / 2)};
};
export const shellPath = ({x, y, width, height, radius}: Shell) => roundRectPath(x, y, width, height, radius);

/**
 * The three stripes of the wood, top to bottom, and the TV's three knobs, left to right. Green-mustard's second green is as
 * dark as the wood and sinks into it: there the third one is cream.
 */
export const woodTints = (scheme: Scheme): readonly [Tint, Tint, Tint] => [MAIN, WARM, scheme === 'green-mustard' ? CREAM : COOL];

/** The wood of the TV. */
export const TV_CORNER = 34;
export const tvBody = (props: FrameBox): Shell => shell(props, bodySides('tv', false), TV_CORNER);
/**
 * What the TV wears on its top band, in the window's px: the cloth, three stripes, three knobs and a lamp, all centred on the
 * wood that shows between the contour and the window's ring (-38.5 to -5), with wood left above and below each.
 */
export const tvPanel = (width: number) => {
  const left = -12, middle = -22, right = width + 22;
  return {
    cloth: {x: left + 40, y: middle - 12, width: Math.min(330, (width + 34) * 0.3), height: 24},
    clothCorner: 12,
    stripes: {x0: left + 406, x1: right - 282, y: [middle - 9, middle, middle + 9], line: 6},
    knobs: {x: right - 230, y: middle, radius: 13, gap: 54},
    lamp: {x: right - 72, y: middle, radius: 6},
  };
};

/** A camera as tall as it is wide, or taller, comes in the other plastic: a cool shell with a cream lip. */
export const isCoolPlastic = ({width, height}: FrameBox) => height >= width;
/**
 * The three outlines of the plastic shell: its body, its lip and the light on the lip. The grid's keeps a thicker top, and
 * its lip shows above and below only: at the sides its line runs under the window's ring, where there is no room for both.
 */
export const plasticShell = (props: FrameBox, grid: boolean) => {
  const body = bodySides('plastic', grid), corner = frameWindow({...props, fit: 'window', shape: 'rectangle'}).radius;
  if (grid) {
    return {
      body: shell(props, body, corner + 24),
      lip: shell(props, {left: 2.5, top: 22, right: 2.5, bottom: 12}, corner + 16),
      light: shell(props, {left: 2.5, top: 12, right: 2.5, bottom: 7}, corner + 10),
    };
  }
  const even = (side: number) => shell(props, {left: side, top: side, right: side, bottom: side}, corner + side);
  return {body: even(30), lip: even(15.5), light: even(9)};
};

/** The warm ring round a round camera, on the record: how far out of the window its middle is, and its width. */
export const RECORD_RING = {out: 11, width: 8} as const;
/** The grooves that show between the ring and the record's rim, in px out of the window. */
export const RECORD_GROOVES = [20, 25, 30] as const;

/** The three stripes on the top band of a whole screen, on the 23 px of wood over the window's ring. */
export const screenStripes = (width: number) => ({x0: 64, x1: width - 64, y: [5, 12, 19], line: 4});

/** A painted stripe `line` px wide along y = `at`: filled, not stroked, so its ends are square, as the light's are. */
export const stripePath = ({x0, x1, line}: {x0: number; x1: number; line: number}, at: number) => boxPath(x0, at - line / 2, x1 - x0, line);

/** The strokes the light runs on. */
export const lightPaths = (props: FrameBox, grid: boolean): string[] => {
  const across = ({x0, x1, y}: {x0: number; x1: number; y: readonly number[]}) => y.map((at) => `M${x0} ${at}H${x1}`);
  switch (framePiece(props)) {
    case 'screen': return across(screenStripes(props.width));
    case 'tv': return across(tvPanel(props.width).stripes);
    case 'plastic': return [shellPath(plasticShell(props, grid).light)];
    case 'record': return [circlePath(props.width / 2, props.width / 2, props.width / 2 + RECORD_RING.out)];
  }
};

// ---- the flowers

export type FrameFlower = FlowerSpot & {sticker: number; colors: readonly Tint[]; angle: number; direction: 1 | -1};
/** The flower's cream edge, which tells it from a flowered wallpaper. */
export const flowerSticker = (radius: number) => (radius > 40 ? 5 : 4);
/** Between a flower and the window: most of the window's ring still shows. With bleed to spare it moves out, to `FLOWER_OUT` of its radius: further, a small one hangs off the frame. */
const FLOWER_GAP = 3, FLOWER_OUT = 0.2;
/** Each of the TV's flowers is smaller than the one before by this much or more, in px. */
const FLOWER_STEP = 3;
/** A round camera's flower sits on the rim, this many degrees below the horizontal, on the right. */
export const RECORD_FLOWER_ANGLE = 42.5;
const RECORD_FLOWER = 44;

type CornerFlower = {corner: Corner; max: number; colors: readonly Tint[]; angle: number; direction: 1 | -1};
const FLOWERS: Readonly<Record<'tv' | 'plastic' | 'cool', readonly CornerFlower[]>> = {
  tv: [
    {corner: 'top-left', max: 42, colors: [COOL, CREAM, MAIN, WARM], angle: 8, direction: 1},
    // Over the cabinet's corner, on the grid too, where the camera is its neighbour: it stops short of the lamp.
    {corner: 'top-right', max: 34, colors: [WARM, CREAM, MAIN, COOL], angle: 0, direction: -1},
    // On the grid its way down is short: a bigger one would slide up the cabinet's thin left side and hang off it.
    {corner: 'bottom-left', max: 26, colors: [CREAM, MAIN, WARM, COOL], angle: 12, direction: -1},
  ],
  plastic: [
    {corner: 'top-right', max: 44, colors: [WARM, CREAM, MAIN, COOL], angle: 0, direction: 1},
    {corner: 'bottom-left', max: 34, colors: [COOL, CREAM, WARM, MAIN], angle: 10, direction: -1},
  ],
  // On the cool shell a cool flower would sink into it.
  cool: [
    {corner: 'top-right', max: 44, colors: [MAIN, CREAM, WARM, DEEP], angle: 8, direction: 1},
    {corner: 'bottom-left', max: 34, colors: [WARM, CREAM, MAIN, COOL], angle: 10, direction: -1},
  ],
};

/** The biggest flower that sits on a corner, its cream edge counted in, and then as far out along the diagonal as it may go. */
const flowerOn = (window: Window, corner: Corner, room: (side: keyof Sides) => number, max: number): FlowerSpot | null => {
  const [vertical, horizontal] = corner.split('-');
  const at = (most: number, gap: number) => {
    const edge = flowerSticker(most), spot = flowerOnCorner(window, corner, (side) => room(side) - edge, most, gap + edge);
    return spot && flowerSticker(spot.radius) === edge ? spot : null;
  };
  const close = at(max, FLOWER_GAP) ?? at(Math.min(max, 40), FLOWER_GAP);
  if (!close) return null;
  for (let gap = Math.round(close.radius * FLOWER_OUT); gap > FLOWER_GAP; gap--) {
    const out = at(close.radius, gap);
    if (out?.radius !== close.radius) continue;
    const across = horizontal === 'left' ? window.x - out.x : out.x - window.x - window.width, down = vertical === 'top' ? window.y - out.y : out.y - window.y - window.height;
    // Off the diagonal a neighbour holds it: further out it would slide along the frame's side and hang off it.
    if (Math.abs(across - down) < 0.05) return out;
  }
  return close;
};

/** The flowers a frame wears, back to front: outside the window, inside the bleed, and at most 12 px towards a neighbour. */
export const frameFlowers = (props: FrameProps): FrameFlower[] => {
  const piece = framePiece(props), grid = onGrid(props), window = frameWindow(props);
  if (!hasOrnaments(props) || piece === 'screen') return [];
  if (piece === 'record') {
    const middle = props.width / 2, turn = (RECORD_FLOWER_ANGLE * Math.PI) / 180;
    // On a small camera the rim bends away under the flower, which then goes further out: it shrinks to stay in the file.
    for (let radius = RECORD_FLOWER; radius >= MIN_FLOWER; radius--) {
      const sticker = flowerSticker(radius), out = middle + radius + sticker + flowerLine(radius) / 2 + FLOWER_GAP;
      const x = Math.round(middle + out * Math.cos(turn)), y = Math.round(middle + out * Math.sin(turn)) + 1;
      if (x + flowerReach(radius, sticker).right - props.width <= props.bleed) return [{x, y, radius, sticker, colors: [MAIN, CREAM, WARM, COOL], angle: 0, direction: 1}];
    }
    return [];
  }
  const sides = bodySides(piece, grid), edge = FRAME_LINE / 2;
  let most = Infinity;
  return FLOWERS[piece === 'plastic' && isCoolPlastic(props) ? 'cool' : piece].flatMap(({corner, max, ...look}) => {
    // On the grid a camera keeps only the corner that faces the scene's margin on both sides.
    if (grid && piece === 'plastic' && !corner.split('-').every((side) => props.ornamentOpenSides.includes(side as keyof Sides))) return [];
    const spot = flowerOn(window, corner, (side) => roomOn(props, side, sides[side] + edge), Math.min(max, most));
    if (!spot) return [];
    if (piece === 'tv') most = spot.radius - FLOWER_STEP;
    return [{...spot, sticker: flowerSticker(spot.radius), ...look}];
  });
};

/** How far the frame is drawn past its box, per side: contour, shadow and flowers. */
export const frameReach = (props: FrameProps): Sides => {
  const piece = framePiece(props);
  if (piece === 'screen') return {left: 0, top: 0, right: 0, bottom: 0};
  const grid = onGrid(props), {left, top, right, bottom} = bodySides(piece, grid), shadow = frameShadow(piece, grid), edge = FRAME_LINE / 2;
  const reach = {left: left + edge, top: top + edge, right: right + edge + shadow.x, bottom: bottom + edge + shadow.y};
  for (const {x, y, radius, sticker} of frameFlowers(props)) {
    const flower = flowerReach(radius, sticker);
    reach.left = Math.max(reach.left, flower.left - x);
    reach.top = Math.max(reach.top, flower.top - y);
    reach.right = Math.max(reach.right, x + flower.right - props.width);
    reach.bottom = Math.max(reach.bottom, y + flower.bottom - props.height);
  }
  return reach;
};
