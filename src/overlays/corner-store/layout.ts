// What the three Corner Store layouts share: how far a piece is drawn past its box on each side, the
// refusals that follow from it, the smallest useful area and the speed of the line on the outline.
import type {z} from 'zod';
import type {Sides} from '../../stream-grid';
import {fitPeriod, lapsFor, minBleedFor, perimeterLength, reportSpeed, type AssetMotion, type Rect, type RoundRect} from '../shared';

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** An area in the box's own coordinates, moved to the file's. */
export const inFile = (area: Rect, bleed: number): Rect => ({...area, x: area.x + bleed, y: area.y + bleed});

/** Whole px, rounded out. The margin keeps 38.000000001, a sum that should be 38, from asking for 39. */
export const wholeSides = ({left, top, right, bottom}: Sides): Sides => {
  const out = (value: number) => Math.max(0, Math.ceil(value - 1e-6));
  return {left: out(left), top: out(top), right: out(right), bottom: out(bottom)};
};

export const maxSides = (...all: readonly Sides[]): Sides => ({
  left: Math.max(...all.map((one) => one.left)), top: Math.max(...all.map((one) => one.top)),
  right: Math.max(...all.map((one) => one.right)), bottom: Math.max(...all.map((one) => one.bottom)),
});

export const farthest = ({left, top, right, bottom}: Sides) => Math.max(left, top, right, bottom);

/** A version of the piece on the grid: a stream layout size, which says which of its sides face the scene's margin. */
export const isGrid = (props: {ornamentOpenSides: readonly string[]}) => props.ornamentOpenSides.length > 0;

/** Refuses a piece the file would cut, with the bleed that holds it and, when it is enough, the plain version. */
export const refineReach = (props: {bleed: number}, reach: Sides, plain: Sides, context: z.RefinementCtx) => {
  const need = farthest(reach);
  if (need <= props.bleed) return;
  context.addIssue({
    code: 'custom',
    path: ['bleed'],
    message: `The piece is drawn up to ${need} px past the box and the bleed is ${props.bleed} px: use bleed ${minBleedFor(need)} or more${farthest(plain) <= props.bleed ? ', or ornaments none' : ''}.`,
  });
};

/** Refuses a box whose text area or window is too small to use, naming the smallest size that is sold. */
export const refineArea = (
  area: Pick<Rect, 'width' | 'height'>, minimum: Pick<Rect, 'width' | 'height'>, what: string, example: string, context: z.RefinementCtx,
) => {
  if (area.width >= minimum.width && area.height >= minimum.height) return;
  const size = (value: number) => Math.max(0, Math.round(value));
  context.addIssue({
    code: 'custom',
    path: [area.width < minimum.width ? 'width' : 'height'],
    message: `This box leaves ${size(area.width)}×${size(area.height)} px for ${what}, below the ${minimum.width}×${minimum.height} px minimum: enlarge the box (${example}).`,
  });
};

/** The dashed line that runs along every outline: its period in px and its speed in px/s. */
export const LINE_PERIOD = 48;
export const LINE_SPEED = 48;

/** The speed the line really shows on this outline: whole periods round it and whole periods per loop. */
export const lineMotion = (outline: RoundRect, durationSeconds: number): AssetMotion => {
  const {period} = fitPeriod(perimeterLength(outline), LINE_PERIOD);
  return {strokeSpeed: reportSpeed((lapsFor(LINE_SPEED, durationSeconds, period) * period) / durationSeconds), fillSpeed: 0};
};
