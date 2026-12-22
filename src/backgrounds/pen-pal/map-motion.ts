// What moves on the Pen Pal Post waiting screens, and how much: light on purpose, since a title is read over
// it (owner, 2026-12-21). Pure numbers, on whole turns of the loop only, so frame N is frame 0 and the speed
// holds across the seam. The islands, the route, the envelope and the letter stand still.
import {TAU} from '../../loop';
import {REST, poseAt, type Pose} from './pose';
import type {StampName} from './stamps';

export type MapMotion = {
  /** Each stamp's gesture. */
  poses: Record<StampName, Pose>;
  /** The paper plane: px along the route from its place, and degrees off the route's own direction. */
  plane: {along: number; turn: number};
  /** Degrees the compass points turn together. */
  needle: number;
  /** Px each group of sea marks is shifted. */
  sea: readonly number[];
};

/** Where in the loop each stamp starts, in turns: no two alike, and neighbours on the map far apart. */
export const STAMP_PHASES: Record<StampName, number> = {
  yarn: 0.06, fruit: 0.44, cactus: 0.81, radio: 0.31, bloom: 0.69, comet: 0.19, peak: 0.56, light: 0.94,
};
export const PLANE_SWAY = {along: 26, turn: 3} as const;
/** Two swings that never line up, so the needle hesitates like a real one; together they stay under 4°. */
export const NEEDLE_SWAY = [2.8, 1.2] as const;
export const SEA_SWAY = 8;
/** The sea marks go in this many groups, evenly spread over the swell. */
export const SEA_GROUPS = 5;

const everyStamp = (pose: (name: StampName) => Pose) =>
  Object.fromEntries((Object.keys(STAMP_PHASES) as StampName[]).map((name) => [name, pose(name)])) as Record<StampName, Pose>;

/** The approved picture. */
export const STILL: MapMotion = {
  poses: everyStamp(() => REST), plane: {along: 0, turn: 0}, needle: 0, sea: Array.from({length: SEA_GROUPS}, () => 0),
};

/** Everything that moves at phase t, in radians. */
export const mapMotionAt = (t: number): MapMotion => ({
  poses: everyStamp((name) => poseAt(name, t + STAMP_PHASES[name] * TAU)),
  plane: {along: PLANE_SWAY.along * Math.sin(t), turn: PLANE_SWAY.turn * Math.sin(2 * t - 1)},
  needle: NEEDLE_SWAY[0] * Math.sin(2 * t) + NEEDLE_SWAY[1] * Math.sin(3 * t - 1),
  sea: Array.from({length: SEA_GROUPS}, (_, group) => SEA_SWAY * Math.sin(2 * t - group / SEA_GROUPS * TAU)),
});
