// The frames' schema and layout: the window, the OBS mask, what is refused and what the file has to hold. The geometry is in
// geometry-frame.ts.
import type {z} from 'zod';
import {
  getBoxCanvas, inscribedRect, refineCanvas, refineShape, roundRect, shapeRadius, type AssetLayout, type AssetMotion, type RoundRect,
} from '../shared';
import {onGrid, type Sides} from './geometry';
import {framePiece, frameReach, frameWindow, lightPaths, type FramePiece, type FrameProps} from './geometry-frame';
import {farthest, inFile, lightMotion, refineArea, refineReach, wholeSides} from './layout';
import {sundayGrooveFrameFields, type SundayGrooveFrameProps} from './schema';

/** How far the frame is drawn past its box, in whole px. */
export const frameSides = (props: FrameProps): Sides => wholeSides(frameReach(props));

export const getSundayGrooveFrameLayout = (props: SundayGrooveFrameProps): AssetLayout => {
  const {canvas, box} = getBoxCanvas(props);
  // The mask is the window itself: there is no hole to keep empty.
  if (props.mask) return {canvas, box, content: {...box}, outset: 0};
  const {radius, ...window} = frameWindow(props);
  return {
    canvas, box,
    content: inFile(window, props.bleed),
    hole: inFile(inscribedRect({...window, radius}), props.bleed),
    outset: farthest(frameSides(props)),
  };
};

/** The window drawn by the mask, in opaque white. */
export const getSundayGrooveMaskWindow = (props: SundayGrooveFrameProps): RoundRect =>
  roundRect({x: 0, y: 0, width: props.width, height: props.height}, shapeRadius(props));

/**
 * The props of the OBS mask that goes with a frame, or null: a full screen has no camera to cut. The radius is the window's
 * own, and what tells one mask of a pack from another (scripts/pack-plan.ts).
 */
export const getSundayGrooveMask = (props: SundayGrooveFrameProps): Record<string, unknown> | null => {
  if (props.mask || props.fit !== 'window') return null;
  return {
    width: props.width, height: props.height, shape: props.shape, radius: frameWindow(props).radius, fit: 'window',
    mask: true, bleed: 0, outputFormat: 'png', transparent: true,
  };
};

export const getSundayGrooveFrameMotion = (props: SundayGrooveFrameProps): AssetMotion => (props.mask
  ? {strokeSpeed: 0, fillSpeed: 0}
  : lightMotion(lightPaths(props, onGrid(props)), props.durationSeconds));

/** The smallest window each frame goes round, and the smallest size that is sold. */
export const MIN_WINDOW: Readonly<Record<FramePiece, {width: number; height: number}>> = {
  screen: {width: 480, height: 360}, tv: {width: 1200, height: 360}, plastic: {width: 160, height: 90}, record: {width: 160, height: 160},
};
const SMALLEST_SOLD: Readonly<Record<FramePiece, string>> = {
  screen: 'fullscreen is 1920×1080', tv: 'gameplay is 1440×810', plastic: 'webcam-4x3 is 480×360', record: 'webcam-round-sm is 280×280',
};

const refineMask = (props: SundayGrooveFrameProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.fit !== 'window') issue('fit', 'The mask only applies to fit window: a full screen has no camera to cut and needs no mask.');
  if (props.bleed !== 0) issue('bleed', 'In the mask the file is the window itself, the size of the camera: use bleed 0 (with --size, add --bleed 0).');
  if (props.outputFormat !== 'png') issue('outputFormat', 'The mask is a still image: export it as PNG (--format png).');
  if (!props.transparent) issue('transparent', 'The mask needs a transparent background: use transparent true.');
};

export const sundayGrooveFrameSchema = sundayGrooveFrameFields.superRefine((props, context) => {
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
  refineArea(frameWindow(props), MIN_WINDOW[piece], 'the window', SMALLEST_SOLD[piece], context);
  refineReach(props, frameSides(props), frameSides({...props, ornaments: 'none'}), context);
});
