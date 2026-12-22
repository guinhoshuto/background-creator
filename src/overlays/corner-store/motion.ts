/**
 * Corner Store motion: every movement of the pack as a pure function of the frame, the loop and the
 * parameters. Each one runs whole cycles per loop, at least one, so frame N gives frame 0 again, at the
 * same speed, whatever the duration.
 */
import {TAU} from '../../loop';
import {smooth} from './ink';

/** The loop's clock: the frame, the loop's whole frames and its seconds. */
export type Clock = {frame: number; frames: number; seconds: number};

/** Position in [0, 1) of a motion that repeats `cycles` whole times per loop; exact at N. */
export const turnOf = ({frame, frames}: Clock, cycles = 1) => ((((frame * cycles) % frames) + frames) % frames) / frames;
/** How many whole cycles of about `cycleSeconds` fit the loop: at least one. */
export const wholeCycles = (clock: Clock, cycleSeconds: number) => Math.max(1, Math.round(clock.seconds / cycleSeconds));
/** A repeating layer asked for `speed` px/s travels whole periods: its offset in px (0..period) and its real speed. */
export const travel = (clock: Clock, speed: number, period: number) => {
  const periods = wholeCycles(clock, period / speed);
  return {offset: turnOf(clock, periods) * period, speed: (periods * period) / clock.seconds};
};

/** The line that runs along a contour: one dash of the second blue and one gap in this many px. */
export const LINE_PERIOD = 48;
export const LINE_SPEED = 48;
/** How far the running line is along its contour, in px (0..LINE_PERIOD). */
export const lineOffset = (clock: Clock) => travel(clock, LINE_SPEED, LINE_PERIOD).offset;

/** Seconds of one slow sway of the awning. */
export const SWAY_SECONDS = 4;
/** Each scallop follows the one on its left by this share of a sway. */
export const SWAY_LAG = 0.06;
/** Sideways travel of a scallop's hem, in px, to each side. */
export const SWAY_SHIFT = 3;
/** The hem lifts by up to this share of the valance's height; it never drops below its rest. */
export const SWAY_LIFT = 0.09;
/** One scallop at a frame: its hem's sideways shift in px, and its height as a share of the rest (never above 1). */
export const swayAt = (clock: Clock, scallop: number) => {
  const angle = TAU * (turnOf(clock, wholeCycles(clock, SWAY_SECONDS)) - scallop * SWAY_LAG);
  return {shift: SWAY_SHIFT * Math.sin(angle), height: 1 - (SWAY_LIFT * (1 - Math.cos(angle))) / 2};
};

/** Degrees a seal turns in one loop: one whole turn, clockwise. */
export const SEAL_TURN = 360;
export const sealAngle = (clock: Clock) => SEAL_TURN * turnOf(clock);

/** A light that blinks once a second, softly: 0 off, 1 on. `delay` is a share of one blink. */
export const blinkAt = (clock: Clock, delay = 0) =>
  smooth(-0.3, 0.3, Math.sin(TAU * (turnOf(clock, wholeCycles(clock, 1)) - delay)));

/** How far the paper comes out of its slot, in px. */
export const NUDGE_PX = 14;
export const NUDGE_SECONDS = 4;
/** The three line feeds of a nudge (start and end, in shares of a cycle), then the slow way back. */
export const NUDGE_FEEDS = [[0.06, 0.14], [0.19, 0.27], [0.32, 0.4]] as const;
export const NUDGE_BACK = [0.55, 0.95] as const;
/** The paper at a frame: px out of the slot beyond its rest (0..NUDGE_PX), whichever way the slot points. */
export const nudgeAt = (clock: Clock) => {
  const at = turnOf(clock, wholeCycles(clock, NUDGE_SECONDS));
  const fed = NUDGE_FEEDS.reduce((sum, [from, to]) => sum + smooth(from, to, at), 0) / NUDGE_FEEDS.length;
  return NUDGE_PX * (fed - smooth(NUDGE_BACK[0], NUDGE_BACK[1], at));
};
