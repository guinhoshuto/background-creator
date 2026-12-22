/**
 * Cut and Paste Zine motion: the pack is animated on paper, twelve drawings a second, so everything
 * here is a pure function of a step, never of the frame inside it. Step `steps` is step 0 again.
 */
import {createSeededRandom} from '../../loop';

export const STEPS_PER_SECOND = 12;
/** The drawings of one loop: at least one, whatever the duration. */
export const stepsFor = (seconds: number) => Math.max(1, Math.round(seconds * STEPS_PER_SECOND));
const mod = (value: number, n: number) => ((value % n) + n) % n;
/** The step a frame shows, 0 to steps − 1. Any frame rate: a GIF at 50 fps holds some drawings one frame less. */
export const stepAt = (frame: number, durationInFrames: number, steps: number) =>
  mod(Math.floor((frame * steps) / durationInFrames), steps);

/** A copy of the copy: every photocopied piece has four prints, and only the toner differs between them. */
export const COPIES = 4;
/** How many times a second a box changes print. */
export const COPY_RATES = [0, 4, 6] as const;
export type CopyRate = (typeof COPY_RATES)[number];

/** The prints of one loop in order, drawn from the seed: never the same one twice running, across the seam too. */
export const copyOrder = (seed: number, rate: CopyRate, seconds: number): number[] => {
  const turns = Math.min(stepsFor(seconds), Math.max(1, Math.round(rate * seconds)));
  const random = createSeededRandom(seed), order = [0];
  while (order.length < turns) {
    const copy = Math.floor(random() * COPIES);
    const closes = order.length === turns - 1 && copy === order[0];
    if (copy !== order[order.length - 1] && !closes) order.push(copy);
  }
  return order;
};
/** Which print a box shows at a step. */
export const copyAt = (seed: number, step: number, rate: CopyRate, seconds: number) => {
  if (rate === 0) return 0;
  const order = copyOrder(seed, rate, seconds), steps = stepsFor(seconds);
  return order[Math.floor((mod(step, steps) * order.length) / steps)];
};

/**
 * A fall in seven drawings: 1 is let go, 0 is at rest. The height gains speed until the sheet hits the
 * table, so the shadow, far and wide at first, closes in the last drawings. The turn and the glide
 * cross the resting place by a hair on contact and come back.
 */
export const FALL = {
  height: [1, 0.94, 0.82, 0.62, 0.34, 0.05, 0],
  turn: [1, 0.9, 0.7, 0.42, 0.14, -0.06, 0],
  glide: [1, 0.68, 0.4, 0.18, 0.05, -0.012, 0],
} as const;
/** The drawing of a fall in which the sheet rests. */
export const LAND = FALL.height.length - 1;
/** Px above the table where the hand lets go. */
export const DROP_HEIGHT = 60;
/** A sheet that high is drawn this much larger, being nearer to the eye. */
export const DROP_SCALE = 0.15;

/** A sheet that falls. x, y: its centre at rest. rest: the height it settles at. turn and from: how crooked, and how far away, the hand lets go. */
export type FallingSheet = {x: number; y: number; rest: number; turn: number; from: readonly [number, number]};
/** Where a sheet is: its centre, the turn over its resting angle, its scale, and its height, which gives the shadow. */
export type Pose = {x: number; y: number; turn: number; scale: number; height: number};
/** A sheet in one drawing of its fall. */
export const fallPose = (sheet: FallingSheet, drawing: number): Pose => {
  const at = Math.min(LAND, Math.max(0, drawing)), lift = FALL.height[at];
  return {
    x: sheet.x + sheet.from[0] * FALL.glide[at],
    y: sheet.y + sheet.from[1] * FALL.glide[at],
    turn: sheet.turn * FALL.turn[at],
    scale: 1 + DROP_SCALE * lift,
    height: sheet.rest + (DROP_HEIGHT - sheet.rest) * lift,
  };
};
export const restPose = (sheet: FallingSheet): Pose => fallPose(sheet, LAND);
