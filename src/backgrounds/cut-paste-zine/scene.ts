// The two scenes of Cut and Paste Zine, the table and the waiting screen: the cutting mat, the sheets that
// lie on it, the three piles and, while waiting, an open zine. Pure functions of the frame, in twelve
// drawings a second.
import {createSeededRandom, randomBetween} from '../../loop';
import {copyAt, stepAt, stepsFor, type Pose} from '../../overlays/cut-paste-zine/motion';
import type {CutPasteZineLoopProps} from '../CutPasteZineLoop';
import {PILES, PILE_SHEETS, pileAt, type Pile} from './falls';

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

/** The loose sheets of the waiting screen, thrown round the zine. */
export const WAITING_SHEETS = [
  {id: 'waiting-news', x: -60, y: -70, width: 560, height: 420, turn: 8, lift: 5},
  {id: 'waiting-blue', x: 1430, y: -90, width: 620, height: 380, turn: -6, lift: 8},
  {id: 'waiting-pink', x: -90, y: 790, width: 640, height: 400, turn: -7, lift: 9},
  {id: 'waiting-photo', x: 1500, y: 800, width: 560, height: 400, turn: 6, lift: 6},
] as const;
/** The waiting screen's piles are the table's; the one at the foot lies lower, clear of the zine. */
const WAITING_SHIFT: Readonly<Record<Pile, number>> = {top: 0, bottom: 100, right: 0};
/** The zine is a photocopy: like the boxes, its two pages change print this many times a second. The order comes from this seed. */
export const ZINE_COPIES = {rate: 4, seed: 60} as const;

/** The seed of the approved table, where every loose sheet lies as it was drawn. */
const APPROVED_SEED = 1;
/** How far another seed pushes and turns each loose sheet, at most. */
export const DRIFT = {px: 8, degrees: 1.5} as const;

/**
 * One sheet of a scene. `turn` is its whole angle, in degrees; `height` is how high it lies over the
 * table, in px, which gives its shadow. x, y are the corner of a loose sheet and the middle of a pile's.
 */
export type CutPasteZineElement = {
  kind: 'mat' | 'loose' | 'zine' | 'pile'; id: string; x: number; y: number; turn: number; scale: number; height: number; opacity: number;
};

const looseSheets = (seed: number, sheets: typeof LOOSE_SHEETS | typeof WAITING_SHEETS): CutPasteZineElement[] => {
  const random = createSeededRandom(seed);
  const drift = (most: number) => (seed === APPROVED_SEED ? 0 : randomBetween(random, -most, most));
  return sheets.map(({id, x, y, turn, lift}) => ({
    kind: 'loose', id, x: x + drift(DRIFT.px), y: y + drift(DRIFT.px), turn: turn + drift(DRIFT.degrees), scale: 1, height: lift, opacity: 1,
  }));
};

/** One frame of a scene, in drawing order: the mat, the loose sheets, the zine while waiting, then each pile from its bottom sheet to the one in the air. */
export const getCutPasteZineScene = (props: CutPasteZineLoopProps, frame: number, durationInFrames: number): CutPasteZineElement[] => {
  const {seed, durationSeconds, scene} = props, step = stepAt(frame, durationInFrames, stepsFor(durationSeconds)), waiting = scene === 'waiting';
  const still = {x: 0, y: 0, turn: 0, scale: 1, height: 0, opacity: 1};
  const lower = (pile: Pile, pose: Pose) => (waiting ? {...pose, y: pose.y + WAITING_SHIFT[pile]} : pose);
  return [
    {kind: 'mat', id: 'mat', ...still},
    ...looseSheets(seed, waiting ? WAITING_SHEETS : LOOSE_SHEETS),
    ...(waiting ? [{kind: 'zine', id: `zine-${copyAt(ZINE_COPIES.seed, step, ZINE_COPIES.rate, durationSeconds)}`, ...still} as const] : []),
    ...PILES.flatMap((pile) => pileAt(pile, step, durationSeconds).map((posed) => ({...posed, ...lower(pile, posed)}))).map(({sheet, falling, x, y, turn, scale, height}): CutPasteZineElement => (
      {kind: 'pile', id: falling ? `${sheet}-falling` : sheet, x, y, turn: PILE_SHEETS[sheet].angle + turn, scale, height, opacity: 1})),
  ];
};

/** Names the drawing a scene shows: the zine by its print, and a sheet in the air by its height, another in each drawing of its fall. */
export const drawingOf = (scene: readonly CutPasteZineElement[]) =>
  scene.filter(({kind}) => kind === 'zine' || kind === 'pile').map(({id, height}) => `${id}:${height}`).join(' ');
