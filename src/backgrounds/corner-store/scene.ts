// The Corner Store background's scene: what stands still but changes with the seed, and everything that
// moves, as pure functions of the frame. Frame N gives frame 0 again: every motion runs whole cycles.
import {TAU, createSeededRandom, loopPhase, randomBetween} from '../../loop';
import type {CornerStoreLoopProps} from '../CornerStoreLoop';

export type CornerStoreElement = Record<string, string | number> & {type: string; opacity: number};

/** The shelves' boards, in px from the top. */
export const STORE_SHELVES = [232, 452, 672, 892] as const;
export const WAITING_SHELVES = [366, 618, 870] as const;

/** The counter is a conveyor: its checkered band and the small products on it move together. */
export const BELT_SPEED = 44;
/** How far the belt goes before its products repeat, in px: one 12 s loop at BELT_SPEED. */
export const BELT_PERIOD = 528;

const smooth = (from: number, to: number, at: number) => {
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** Whole cycles of about `seconds` each in one loop, at least one. */
const cyclesOf = (loopSeconds: number, seconds: number) => Math.max(1, Math.round(loopSeconds / seconds));

/** Each shelf starts its row of products at its own place, by the seed. */
const shelvesAt = (rows: readonly number[], random: () => number): CornerStoreElement[] =>
  rows.map((y) => ({type: 'shelf', x: randomBetween(random, -60, 0), y, opacity: 1}));

const storeScene = (props: CornerStoreLoopProps, frame: number, durationInFrames: number): CornerStoreElement[] => {
  const random = createSeededRandom(props.seed);
  const shelves = shelvesAt(STORE_SHELVES, random);
  const phase = loopPhase(frame, durationInFrames);
  const sway = cyclesOf(props.durationSeconds, 4);
  const tags = STORE_SHELVES.map((y): CornerStoreElement => {
    const x = randomBetween(random, 60, 1800);
    const lag = randomBetween(random, 0, TAU);
    return {type: 'tag', x, y, angle: 4 * Math.sin(phase * sway + lag), opacity: 1};
  });
  const laps = cyclesOf(props.durationSeconds, BELT_PERIOD / BELT_SPEED);
  return [...shelves, ...tags, {type: 'belt', x: (((phase / TAU) * laps) % 1) * BELT_PERIOD, y: 1060, opacity: 1}];
};

const PAPER_FEEDS = [[0.06, 0.14], [0.19, 0.27], [0.32, 0.4]] as const;

const waitingScene = (props: CornerStoreLoopProps, frame: number, durationInFrames: number): CornerStoreElement[] => {
  const phase = loopPhase(frame, durationInFrames);
  const at = ((phase / TAU) * cyclesOf(props.durationSeconds, 4)) % 1;
  const fed = PAPER_FEEDS.reduce((sum, [from, to]) => sum + smooth(from, to, at), 0) / PAPER_FEEDS.length;
  const blink = phase * cyclesOf(props.durationSeconds, 1);
  return [
    ...shelvesAt(WAITING_SHELVES, createSeededRandom(props.seed)),
    {type: 'paper', y: 14 * (fed - smooth(0.55, 0.95, at)), opacity: 1},
    {type: 'seal', angle: (phase / TAU) * 360, opacity: 1},
    ...[0, 1, 2, 3].map((light): CornerStoreElement =>
      ({type: 'light', x: 760 + light * 40, opacity: smooth(-0.3, 0.3, Math.sin(blink - (light / 4) * TAU))})),
  ];
};

/** One frame of the scene, in drawing order. The belt's `x` and the seal's `angle` start over at the end of a lap. */
export const getCornerStoreScene = (props: CornerStoreLoopProps, frame: number, durationInFrames: number): CornerStoreElement[] =>
  (props.scene === 'waiting' ? waitingScene : storeScene)(props, frame, durationInFrames);
