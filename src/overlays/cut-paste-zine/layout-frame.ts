// The frames: a single one round any camera or game, the two of the layout grid, the round one and the
// whole screen. Their geometry, in px from the window's corner, the OBS mask and what the file has to hold.
import type {z} from 'zod';
import type {Sides} from '../../stream-grid';
import {
  getBoxCanvas, inscribedRect, refineCanvas, refineShape, roundRect, shapeRadius,
  type AssetLayout, type AssetMotion, type Rect, type RoundRect,
} from '../shared';
import {STILL_MOTION, farthest, inFile, isGrid, leaning, refineArea, refineReach} from './layout';
import {cutPasteZineFrameFields, type CutPasteZineFrameProps} from './schema';

type PieceProps = Pick<CutPasteZineFrameProps, 'width' | 'height' | 'fit' | 'shape' | 'ornamentOpenSides'>;
type ReachProps = PieceProps & Pick<CutPasteZineFrameProps, 'bleed'>;

/** On the layout grid, a window this wide is the game's; a smaller one is the camera's. */
const GAME_WIDTH = 1200;

/** The single frame's paper is wider than the grid's gutter allows, so the grid has a game and a camera frame of its own. */
export type FramePiece = 'screen' | 'round' | 'game' | 'cam' | 'single';
export const framePiece = (props: PieceProps): FramePiece => {
  if (props.fit === 'screen') return 'screen';
  if (props.shape === 'circle') return 'round';
  if (!isGrid(props)) return 'single';
  return props.width >= GAME_WIDTH ? 'game' : 'cam';
};

/** From here inwards a whole screen is empty: the paper comes in 38 px, and its tears, tape and shadows stop before this. */
export const SCREEN_HOLE = 66;

/** How far the paper and its shadow go past the window when nothing is folded back. */
const openReach = (props: PieceProps): Sides => {
  const {width, height} = props;
  switch (framePiece(props)) {
    case 'screen': return {left: 0, top: 0, right: 0, bottom: 0};
    case 'round': return {left: 35, top: 35, right: 43, bottom: 44};
    case 'game': return leaning({left: 41, top: 62, right: 48, bottom: 48}, 0.28, height, 900);
    case 'cam': return leaning({left: 25, top: 59, right: 46, bottom: height <= 400 && width <= 400 ? 48 : 54}, 1.5, height, 240);
    // The blue slip in the bite of the top edge is 158 px long whatever the width, and leaves a narrow frame on the right.
    case 'single': return leaning({left: 44, top: 40, right: Math.max(48, Math.ceil(118 - 0.4 * width)), bottom: 48}, 0.5, height, 900);
  }
};

/** The clear px a folded tape keeps from the edge of the file, or its corner would graze it. */
const FOLD_CLEAR = 2;
/**
 * How many px the top sheets and the tape of a grid frame come down so the file holds them. They go
 * further up than the 48 px of bleed a layout size has by its id; from a bleed of 64, which a pack
 * gives them, nothing moves. The other sides never fold back.
 */
export const topFold = (props: ReachProps): number => {
  const piece = framePiece(props), over = openReach(props).top - props.bleed;
  return (piece === 'game' || piece === 'cam') && over > 0 ? over + FOLD_CLEAR : 0;
};

export const frameReach = (props: ReachProps): Sides => {
  const reach = openReach(props);
  return {...reach, top: reach.top - topFold(props)};
};

/** The window: the box, or on a whole screen what its paper leaves empty. Cut with a knife, so its corners are square. */
export const frameWindow = (props: PieceProps): RoundRect => {
  const {width, height} = props;
  switch (framePiece(props)) {
    case 'screen': return roundRect({x: SCREEN_HOLE, y: SCREEN_HOLE, width: width - 2 * SCREEN_HOLE, height: height - 2 * SCREEN_HOLE}, 0);
    case 'round': return roundRect({x: 0, y: 0, width, height}, width / 2);
    default: return roundRect({x: 0, y: 0, width, height}, 0);
  }
};

export const getCutPasteZineFrameLayout = (props: CutPasteZineFrameProps): AssetLayout => {
  const {canvas, box} = getBoxCanvas(props);
  // The mask is the window itself: there is no hole to keep empty.
  if (props.mask) return {canvas, box, content: {...box}, outset: 0};
  const window = frameWindow(props), {x, y, width, height}: Rect = window;
  return {
    canvas, box,
    content: inFile({x, y, width, height}, props.bleed),
    hole: inFile(inscribedRect(window), props.bleed),
    outset: farthest(frameReach(props)),
  };
};

/** The window drawn by the mask, in opaque white. */
export const getCutPasteZineMaskWindow = (props: CutPasteZineFrameProps): RoundRect =>
  roundRect({x: 0, y: 0, width: props.width, height: props.height}, shapeRadius(props));

/**
 * The props of the OBS mask that goes with a round camera; null for the others, whose windows have
 * square corners. The radius is what tells one mask of a pack from another (scripts/pack-plan.ts), so
 * it is always there.
 */
export const getCutPasteZineMask = (props: CutPasteZineFrameProps): Record<string, unknown> | null => {
  if (props.mask || framePiece(props) !== 'round') return null;
  return {
    width: props.width, height: props.height, shape: props.shape, radius: props.width / 2, fit: 'window',
    mask: true, bleed: 0, outputFormat: 'png', transparent: true,
  };
};

export const getCutPasteZineFrameMotion = (): AssetMotion => STILL_MOTION;

/** The smallest window worth a camera. */
const MIN_WINDOW = {width: 120, height: 68} as const;
const SMALLEST_SOLD: Readonly<Record<FramePiece, string>> = {
  screen: 'fullscreen is 1920×1080', round: 'webcam-round-sm is 280×280', game: 'layout-game is 1408×792',
  cam: 'layout-cam-16x9 is 340×192', single: 'webcam-4x3 is 480×360',
};

const refineMask = (props: CutPasteZineFrameProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.fit !== 'window') issue('fit', 'The mask only applies to fit window: a full screen has no camera to cut and needs no mask.');
  if (props.bleed !== 0) issue('bleed', 'In the mask the file is the window itself, the size of the camera: use bleed 0 (with --size, add --bleed 0).');
  if (props.outputFormat !== 'png') issue('outputFormat', 'The mask is a still image: export it as PNG (--format png).');
  if (!props.transparent) issue('transparent', 'The mask needs a transparent background: use transparent true.');
};

export const cutPasteZineFrameSchema = cutPasteZineFrameFields.superRefine((props, context) => {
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
  if (piece === 'screen' && props.bleed !== 0) {
    issue('bleed', 'On a full screen the box is the whole file: use bleed 0 (or --size fullscreen / fullscreen-vertical).');
  }
  refineArea(frameWindow(props), MIN_WINDOW, 'the window', SMALLEST_SOLD[piece], context);
  refineReach(props, frameReach(props), context);
});
