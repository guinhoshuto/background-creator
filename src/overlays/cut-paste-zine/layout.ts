// What the three Cut and Paste Zine layouts share: how much a sheet may turn, how far a piece is drawn
// past its box on each side, and the refusals that follow from it.
import type {z} from 'zod';
import type {Sides} from '../../stream-grid';
import {minBleedFor, type AssetMotion, type Rect} from '../shared';

/** The width each group of sheets was approved at. */
export const TURN_REF = {chat: 364, strip: 456, label: 480, frame: 640, game: 1408, cam: 340} as const;
/**
 * How far a sheet turns on a box of this width. On a wider box than the approved one the same angle
 * would drop the far end of the sheet out of the bleed, so the turn shrinks as the width grows and the
 * end stays where it was.
 */
export const turnFor = (degrees: number, width: number, ref: number) => degrees * Math.min(1, ref / width);

/** The seed each approved piece is drawn with; the order of its prints comes from it too (motion.ts, copyAt). */
export const PIECE_SEED = {chat: 1, frame: 2, strip: 3, disc: 4, screen: 5, game: 30, cam: 40} as const;

/** An area in the box's own coordinates, moved to the file's. */
export const inFile = (area: Rect, bleed: number): Rect => ({...area, x: area.x + bleed, y: area.y + bleed});

export const farthest = ({left, top, right, bottom}: Sides) => Math.max(left, top, right, bottom);

/** A version of the piece on the grid: a stream layout size, which says which of its sides face the scene's margin. */
export const isGrid = (props: {ornamentOpenSides: readonly string[]}) => props.ornamentOpenSides.length > 0;

/**
 * How far a piece goes past its box, per side: its paper, its tape and their shadows, each shadow out to
 * 1.7 blurs, where it is under 2% opaque. The numbers are the worst of each drawing over the sizes up to
 * `tall`, to the nearest px. A taller sheet turned by `degrees` leans further out at the sides.
 */
export const leaning = (sides: Sides, degrees: number, height: number, tall: number): Sides => {
  const lean = Math.ceil(Math.max(0, height - tall) * Math.sin((degrees * Math.PI) / 180));
  return {...sides, left: sides.left + lean, right: sides.right + lean};
};

/** Refuses a piece the file would cut, with the bleed that holds it. */
export const refineReach = (props: {bleed: number}, reach: Sides, context: z.RefinementCtx) => {
  const need = farthest(reach);
  if (need <= props.bleed) return;
  context.addIssue({
    code: 'custom',
    path: ['bleed'],
    message: `The paper and its shadow go up to ${need} px past the box and the bleed is ${props.bleed} px: use bleed ${minBleedFor(need)} or more.`,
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

/** Nothing runs along an outline and no pattern slides: the pieces only change prints. */
export const STILL_MOTION: AssetMotion = {strokeSpeed: 0, fillSpeed: 0};
