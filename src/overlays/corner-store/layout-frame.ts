// The frames: the fridge door round a game, the security monitor or the convex mirror round a camera,
// the checkered variation of both, and the full screen. Their geometry, in px from the window's corner,
// the OBS mask and what the file has to hold.
import type {z} from 'zod';
import type {Sides} from '../../stream-grid';
import {
  getBoxCanvas, inscribedRect, refineCanvas, refineShape, reportSpeed, roundRect, shapeRadius,
  type AssetLayout, type AssetMotion, type Rect, type RoundRect,
} from '../shared';
import {boxPath, circlePath, roundRectPath} from './ink';
import {farthest, inFile, isGrid, maxSides, refineArea, refineReach, wholeSides} from './layout';
import {LINE_PERIOD, LINE_SPEED, travel} from './motion';
import {SHADOW, pathLength, runningLine} from './parts';
import {cornerStoreFrameFields, type CornerStoreFrameProps} from './schema';

type PieceProps = Pick<CornerStoreFrameProps, 'width' | 'height' | 'fit' | 'shape' | 'look'>;
type ReachProps = PieceProps & Pick<CornerStoreFrameProps, 'bleed' | 'ornaments' | 'ornamentOpenSides'>;

export type FramePiece = 'screen' | 'door' | 'monitor' | 'mirror' | 'checker' | 'round-checker';
export const framePiece = ({width, fit, shape, look}: PieceProps): FramePiece => {
  if (fit === 'screen') return 'screen';
  if (shape === 'circle') return look === 'checker' ? 'round-checker' : 'mirror';
  if (width >= 1200) return 'door';
  return look === 'checker' ? 'checker' : 'monitor';
};

/** From this bleed up, a layout grid file reaches the top of the scene, 82 px above the window. */
export const CEILING_BLEED = 84;
/**
 * The version that hangs from the ceiling: the awning comes from the top of the scene into the
 * window and the camera's arm goes all the way up. Only here does the file cut the drawing, along
 * the scene's own top and left edges.
 */
export const isCeiling = (props: ReachProps) =>
  isGrid(props) && props.bleed >= CEILING_BLEED && props.ornaments === 'store' && ['door', 'monitor'].includes(framePiece(props));

/** How far the ceiling's awning may come into the window, outline and sway included. */
export const AWNING_LIMIT = 32;
/** How far the awning runs past the window on each side. Next to a camera on the grid, the short one stops earlier. */
export const awningSides = (props: ReachProps) => {
  if (isCeiling(props)) return {left: 50, right: 34};
  return isGrid(props) ? {left: 34, right: 34} : {left: 43, right: 43};
};
/** The top of the short awning, all of it above the window. */
export const SHORT_AWNING_TOP = -45;
/** Past its rest edge: half the outline plus the most a swaying scallop leans out (it swings 3 px about its top). */
const AWNING_EDGE = 4.1;

/** Where the camera's arm starts: a flange on the wall behind, or the scene's ceiling. */
export const ARM_FLANGE_TOP = -46;
export const ARM_CEILING_TOP = -82;
const ARM_LINE = {flange: 2, ceiling: 2.5};

/** The width of each frame's body per side, outline included, before its shadow and what is on it. */
export const bodySides = (piece: FramePiece, grid: boolean): Sides => {
  switch (piece) {
    case 'screen': return {left: 0, top: 0, right: 0, bottom: 0};
    case 'door': return {left: 12, top: 42, right: 22, bottom: 22};
    case 'monitor': return grid ? {left: 18, top: 31, right: 18, bottom: 16} : {left: 27, top: 28, right: 27, bottom: 32};
    case 'checker': return grid ? {left: 18, top: 20, right: 18, bottom: 16} : {left: 30, top: 30, right: 30, bottom: 30};
    case 'mirror': return {left: 30, top: 30, right: 30, bottom: 30};
    case 'round-checker': return {left: 32, top: 32, right: 32, bottom: 32};
  }
};

export const frameBody = (props: ReachProps) => bodySides(framePiece(props), isGrid(props));

/** The outline of a camera's frame, and how far its flat shadow falls: both thinner on the grid. */
export const cameraContour = (grid: boolean) => (grid ? 5 : 6);
export const cameraShadow = (grid: boolean) => (grid ? 6 : 9);
export const DOOR_SHADOW = 12;

/** The small seal on a camera's top right corner: its center from that corner of the window, its radius and its dot's. */
export const CORNER_SEAL = {x: 20, y: -19, radius: 22.5, dot: 6};
export const GRID_SEAL = {x: 13, y: -13, radius: 18, dot: 5};
/** On a round camera it sits on the upper right diagonal, its center `out` px out of the window. */
export const ROUND_SEAL = {out: 38, radius: 24, dot: 6.5};

/**
 * The closed outline the second blue runs along, to the middle of its stroke: a camera frame's own
 * outline, or the thin light line drawn inside the door and the full screen, which have none.
 */
export const linePath = (piece: FramePiece, grid: boolean, width: number, height: number): string => {
  const {left, top, right, bottom} = bodySides(piece, grid);
  const half = cameraContour(grid) / 2;
  const outer = [half - left, half - top, width + left + right - 2 * half, height + top + bottom - 2 * half] as const;
  switch (piece) {
    case 'screen': return roundRectPath(8, 8, width - 16, height - 16, 12);
    case 'door': return roundRectPath(-6, -22, width + 20, height + 36, 14);
    case 'monitor': return roundRectPath(...outer, grid ? 20 : 26);
    case 'checker': return boxPath(...outer);
    case 'mirror': case 'round-checker': return circlePath(width / 2, width / 2, width / 2 + left - 3);
  }
};

/** The body plus its flat shadow, which has no outline and falls right and down. */
const shadedBody = (props: ReachProps): Sides => {
  const body = frameBody(props);
  const piece = framePiece(props);
  if (piece === 'screen') return body;
  // The door's outline is its body, and its handle stands 40 px out with its own shadow.
  if (piece === 'door') return {...body, right: 40, bottom: body.bottom + DOOR_SHADOW};
  if (piece === 'mirror' || piece === 'round-checker') return {...body, right: body.right + SHADOW, bottom: body.bottom + SHADOW};
  const grid = isGrid(props);
  const shadow = cameraShadow(grid) - cameraContour(grid) / 2;
  return {...body, right: body.right + shadow, bottom: body.bottom + shadow};
};

/** How far the seal goes past the window, with the 4 px shadow it drops. */
const sealReach = (props: ReachProps): Sides => {
  const at = ({x, y, radius}: {x: number; y: number; radius: number}): Sides => ({left: 0, top: radius - y, right: x + radius + 4, bottom: 0});
  if (props.shape === 'circle') {
    const center = props.width / 2;
    const diagonal = (center + ROUND_SEAL.out) * Math.SQRT1_2 - center;
    return at({x: diagonal, y: -diagonal, radius: ROUND_SEAL.radius});
  }
  return at(isGrid(props) ? GRID_SEAL : CORNER_SEAL);
};

const ornamentReach = (props: ReachProps): Sides => {
  const none = {left: 0, top: 0, right: 0, bottom: 0};
  const armTop = isCeiling(props) ? ARM_LINE.ceiling - ARM_CEILING_TOP : ARM_LINE.flange - ARM_FLANGE_TOP;
  switch (framePiece(props)) {
    case 'screen': return none;
    case 'door': {
      const {left, right} = awningSides(props);
      // The ceiling's round sign goes further out than its awning.
      return isCeiling(props) ? {left: 99, top: 147, right: right + AWNING_EDGE, bottom: 0}
        : {left: left + AWNING_EDGE, top: 2.5 - SHORT_AWNING_TOP, right: right + AWNING_EDGE, bottom: 0};
    }
    // On the grid the monitor leaves the seal out: the corner faces the scene's edge.
    case 'monitor': return maxSides({...none, top: armTop}, isGrid(props) ? none : sealReach(props));
    case 'mirror': return maxSides({...none, top: ARM_LINE.flange - ARM_FLANGE_TOP}, sealReach(props));
    case 'checker': case 'round-checker': return sealReach(props);
  }
};

/** How far the frame is drawn past its window, per side, before the ceiling version is cut by the file. */
export const frameReach = (props: ReachProps): Sides =>
  wholeSides(props.ornaments === 'none' ? shadedBody(props) : maxSides(shadedBody(props), ornamentReach(props)));

/** What the file has to hold: the ceiling version may pass the scene's top and left edges, nothing else may pass any. */
const heldReach = (props: ReachProps): Sides => {
  const reach = frameReach(props);
  return isCeiling(props) ? {...reach, top: Math.min(reach.top, props.bleed), left: Math.min(reach.left, props.bleed)} : reach;
};

/** The full screen's frame, drawn inwards. */
export const SCREEN_BAND = 28;
export const WINDOW_CORNER = 8;

/** The window: the box, or on a full screen what its frame leaves. Only the door and the screen round its corners. */
export const frameWindow = (props: PieceProps): RoundRect => {
  const {width, height} = props;
  switch (framePiece(props)) {
    case 'screen':
      return roundRect({x: SCREEN_BAND, y: SCREEN_BAND, width: width - 2 * SCREEN_BAND, height: height - 2 * SCREEN_BAND}, WINDOW_CORNER);
    case 'door': return roundRect({x: 0, y: 0, width, height}, WINDOW_CORNER);
    case 'mirror': case 'round-checker': return roundRect({x: 0, y: 0, width, height}, width / 2);
    case 'monitor': case 'checker': return roundRect({x: 0, y: 0, width, height}, 0);
  }
};

/** The part of the window that stays empty in every frame: inside its corners and under the ceiling's awning. */
const frameHole = (props: ReachProps): Rect => {
  const hole = inscribedRect(frameWindow(props));
  if (!isCeiling(props) || framePiece(props) !== 'door') return hole;
  const top = Math.max(hole.y, AWNING_LIMIT);
  return {...hole, y: top, height: hole.height - (top - hole.y)};
};

export const getCornerStoreFrameLayout = (props: CornerStoreFrameProps): AssetLayout => {
  const {canvas, box} = getBoxCanvas(props);
  // The mask is the window itself: there is no hole to keep empty.
  if (props.mask) return {canvas, box, content: {...box}, outset: 0};
  const {x, y, width, height} = frameWindow(props);
  return {
    canvas, box,
    content: inFile({x, y, width, height}, props.bleed),
    hole: inFile(frameHole(props), props.bleed),
    outset: farthest(heldReach(props)),
  };
};

/** The window drawn by the mask, in opaque white. */
export const getCornerStoreMaskWindow = (props: CornerStoreFrameProps): RoundRect =>
  roundRect({x: 0, y: 0, width: props.width, height: props.height}, shapeRadius(props));

/**
 * The props of the OBS mask that goes with a frame, or null: a camera with square corners needs none
 * and a full screen has no camera to cut. The radius is what tells one mask of a pack from another
 * (scripts/pack-plan.ts), so it is always there.
 */
export const getCornerStoreMask = (props: CornerStoreFrameProps): Record<string, unknown> | null => {
  if (props.mask || props.fit !== 'window') return null;
  const {radius} = frameWindow(props);
  if (radius === 0) return null;
  return {
    width: props.width, height: props.height, shape: props.shape, radius, fit: 'window',
    mask: true, bleed: 0, outputFormat: 'png', transparent: true,
  };
};

export const getCornerStoreFrameMotion = (props: CornerStoreFrameProps): AssetMotion => {
  if (props.mask) return {strokeSpeed: 0, fillSpeed: 0};
  const outline = linePath(framePiece(props), isGrid(props), props.width, props.height);
  // The line counts whole dashes: its px are the outline's, stretched by the share the rounding took.
  const stretch = pathLength(outline) / runningLine(outline, 1).length;
  const {speed} = travel({frame: 0, frames: 1, seconds: props.durationSeconds}, LINE_SPEED, LINE_PERIOD);
  return {strokeSpeed: reportSpeed(speed * stretch), fillSpeed: 0};
};

/** The smallest window each frame can go round: below it, the handle, the vents or the arm's flange would not fit its side. */
export const MIN_WINDOW: Readonly<Record<FramePiece, {width: number; height: number}>> = {
  screen: {width: 480, height: 360}, door: {width: 1200, height: 360}, monitor: {width: 160, height: 90},
  checker: {width: 160, height: 90}, mirror: {width: 160, height: 160}, 'round-checker': {width: 160, height: 160},
};
const SMALLEST_SOLD: Readonly<Record<FramePiece, string>> = {
  screen: 'fullscreen is 1920×1080', door: 'gameplay is 1440×810', monitor: 'webcam-4x3 is 480×360',
  checker: 'webcam-4x3 is 480×360', mirror: 'webcam-round-sm is 280×280', 'round-checker': 'webcam-round-sm is 280×280',
};

const refineMask = (props: CornerStoreFrameProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.fit !== 'window') issue('fit', 'The mask only applies to fit window: a full screen has no camera to cut and needs no mask.');
  if (props.bleed !== 0) issue('bleed', 'In the mask the file is the window itself, the size of the camera: use bleed 0 (with --size, add --bleed 0).');
  if (props.outputFormat !== 'png') issue('outputFormat', 'The mask is a still image: export it as PNG (--format png).');
  if (!props.transparent) issue('transparent', 'The mask needs a transparent background: use transparent true.');
};

export const cornerStoreFrameSchema = cornerStoreFrameFields.superRefine((props, context) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  refineCanvas(props, context);
  if (props.shape === 'circle' && props.fit === 'screen') {
    issue('shape', 'A full screen is rectangular: use shape rectangle with fit screen, or fit window for a round camera (--size webcam-round).');
    return;
  }
  if (!refineShape(props, 'webcam-round-sm, webcam-round or webcam-round-lg', context)) return;
  if (props.mask) {
    refineMask(props, context);
    return;
  }
  const piece = framePiece(props);
  if (props.look === 'checker' && (piece === 'door' || piece === 'screen')) {
    issue('look', `The checkered frame is for cameras only: use look store on ${piece === 'door' ? 'a game window (1200 px wide or more)' : 'a full screen'}, or a camera size (--size webcam-16x9).`);
  }
  if (piece === 'screen' && props.bleed !== 0) {
    issue('bleed', 'On a full screen the box is the whole file: use bleed 0 (or --size fullscreen / fullscreen-vertical).');
  }
  refineArea(frameWindow(props), MIN_WINDOW[piece], 'the window', SMALLEST_SOLD[piece], context);
  refineReach(props, heldReach(props), heldReach({...props, ornaments: 'none'}), context);
});
