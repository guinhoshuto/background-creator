// The Cut and Paste Zine table: the cutting mat, the sheets that lie on it and the three piles, as pure
// functions of the frame. It moves in twelve drawings a second and rests across the seam.
import {createSeededRandom, randomBetween} from '../../loop';
import {stepAt, stepsFor} from '../../overlays/cut-paste-zine/motion';
import type {CutPasteZineLoopProps} from '../CutPasteZineLoop';
import {PILES, PILE_SHEETS, pileAt} from './falls';

/** The loose sheets, bottom first: they never move. x, y: the corner each one turns about. */
export const LOOSE_SHEETS = [
  {id: 'blue-corner', x: 1352, y: -96, width: 660, height: 400, turn: 6, lift: 12},
  {id: 'crumpled-copy', x: 1604, y: -84, width: 470, height: 380, turn: -7, lift: 8},
  {id: 'newspaper', x: -74, y: 588, width: 400, height: 460, turn: 9, lift: 5},
  {id: 'pink-copy', x: -84, y: 802, width: 800, height: 420, turn: -5, lift: 15},
  {id: 'blue-foot', x: 1392, y: 1004, width: 610, height: 210, turn: -3, lift: 4},
  {id: 'typed-page', x: 1700, y: 742, width: 330, height: 420, turn: 8, lift: 11},
  {id: 'news-scrap', x: 640, y: -26, width: 150, height: 58, turn: 11, lift: 3},
  {id: 'white-scrap', x: -20, y: 236, width: 52, height: 96, turn: -13, lift: 3},
  {id: 'grey-scrap', x: 1886, y: 520, width: 84, height: 176, turn: 5, lift: 4},
] as const;

/** The seed of the approved table, where every loose sheet lies as it was drawn. */
export const APPROVED_SEED = 1;
/** How far another seed pushes and turns each loose sheet, at most. */
export const DRIFT = {px: 8, degrees: 1.5} as const;

/**
 * One sheet of the table. `turn` is its whole angle, in degrees; `height` is how high it lies over the
 * table, in px, which gives its shadow. x, y are the corner of a loose sheet and the middle of a pile's.
 */
export type CutPasteZineElement = {
  kind: 'mat' | 'loose' | 'pile'; id: string; x: number; y: number; turn: number; scale: number; height: number; opacity: number;
};

const looseSheets = (seed: number): CutPasteZineElement[] => {
  const random = createSeededRandom(seed);
  const drift = (most: number) => (seed === APPROVED_SEED ? 0 : randomBetween(random, -most, most));
  return LOOSE_SHEETS.map(({id, x, y, turn, lift}) => ({
    kind: 'loose', id, x: x + drift(DRIFT.px), y: y + drift(DRIFT.px), turn: turn + drift(DRIFT.degrees), scale: 1, height: lift, opacity: 1,
  }));
};

/** One frame of the table, in drawing order: the mat, the loose sheets, then each pile from its bottom sheet to the one in the air. */
export const getCutPasteZineScene = (props: CutPasteZineLoopProps, frame: number, durationInFrames: number): CutPasteZineElement[] => {
  const step = stepAt(frame, durationInFrames, stepsFor(props.durationSeconds));
  return [
    {kind: 'mat', id: 'mat', x: 0, y: 0, turn: 0, scale: 1, height: 0, opacity: 1},
    ...looseSheets(props.seed),
    ...PILES.flatMap((pile) => pileAt(pile, step, props.durationSeconds)).map(({sheet, falling, x, y, turn, scale, height}): CutPasteZineElement => (
      {kind: 'pile', id: falling ? `${sheet}-falling` : sheet, x, y, turn: PILE_SHEETS[sheet].angle + turn, scale, height, opacity: 1})),
  ];
};

/** Names the drawing a scene shows: a sheet in the air has another height in each drawing of its fall. */
export const drawingOf = (scene: readonly CutPasteZineElement[]) =>
  scene.filter(({kind}) => kind === 'pile').map(({id, height}) => `${id}:${height}`).join(' ');
