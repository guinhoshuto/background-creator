/**
 * The three piles of the cutting mat and the sheets that fall on them. The loop closes through the
 * pile: it shows two sheets, b under a; a second b lands exactly on the first, which is then hidden
 * and goes, and later a second a does the same. Nothing ever leaves in sight.
 */
import {fallPose, LAND, restPose, stepsFor, type FallingSheet, type Pose} from '../../overlays/cut-paste-zine/motion';

export const PILES = ['top', 'bottom', 'right'] as const;
export type Pile = (typeof PILES)[number];
export type PileSheet = `${Pile}-${'a' | 'b'}`;

/** `angle` is how each sheet lies at rest; every `from` starts the fall outside the picture. */
export const PILE_SHEETS: Record<PileSheet, FallingSheet & {width: number; height: number; angle: number}> = {
  'top-a': {x: 1262, y: -12, width: 470, height: 150, angle: 2.5, rest: 3.4, turn: 4.5, from: [-46, -146]},
  'top-b': {x: 1330, y: -10, width: 440, height: 146, angle: -2, rest: 4.4, turn: -5, from: [52, -146]},
  'bottom-a': {x: 1262, y: 1010, width: 560, height: 196, angle: -2, rest: 3.4, turn: 5, from: [46, 208]},
  'bottom-b': {x: 1222, y: 1014, width: 580, height: 190, angle: 2, rest: 4.4, turn: -4.5, from: [-58, 202]},
  'right-a': {x: 1872, y: 508, width: 330, height: 380, angle: 3, rest: 3.4, turn: -5, from: [256, -12]},
  'right-b': {x: 1884, y: 560, width: 310, height: 440, angle: -3, rest: 4.4, turn: 5.5, from: [232, 20]},
};

/** The approved loop, 96 steps: when each sheet is let go. */
const TABLE_STEPS = 96;
const TABLE: readonly (readonly [PileSheet, number])[] = [['top-b', 4], ['bottom-b', 20], ['right-b', 37], ['top-a', 52], ['bottom-a', 66], ['right-a', 83]];
/** Below this many steps nothing falls: two falls would touch. */
export const STILL_BELOW = 24;
/** A pile joins in for every this many steps. */
export const STEPS_PER_PILE = 32;

export type Fall = {sheet: PileSheet; start: number};
/** The falls of a loop. A pile plays both of its sheets or none, or it would not close. */
export const fallsFor = (steps: number): Fall[] => {
  const piles = steps < STILL_BELOW ? 0 : Math.min(PILES.length, Math.max(1, Math.floor(steps / STEPS_PER_PILE)));
  const playing = PILES.slice(0, piles) as readonly string[];
  return TABLE.filter(([sheet]) => playing.includes(sheet.split('-')[0]))
    .map(([sheet, start]) => ({sheet, start: Math.round((start * steps) / TABLE_STEPS)}));
};

export type PosedSheet = Pose & {sheet: PileSheet; falling: boolean};
/** The sheets of a pile at a step, bottom first: two at rest, and the one in the air. */
export const pileAt = (pile: Pile, step: number, seconds: number): PosedSheet[] => {
  const steps = stepsFor(seconds), now = ((step % steps) + steps) % steps;
  let resting: PileSheet[] = [`${pile}-b`, `${pile}-a`], air: PosedSheet[] = [];
  for (const {sheet, start} of fallsFor(steps)) {
    if (!sheet.startsWith(`${pile}-`) || now < start) continue;
    if (now - start < LAND) air = [{sheet, falling: true, ...fallPose(PILE_SHEETS[sheet], now - start)}];
    else resting = [...resting.filter((other) => other !== sheet), sheet];
  }
  return [...resting.map((sheet) => ({sheet, falling: false, ...restPose(PILE_SHEETS[sheet])})), ...air];
};
