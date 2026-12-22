// Corner Store draft: every movement, as pure functions of the frame, the loop and the parameters. No
// clock and no state. Frame N gives frame 0 again because each function runs whole cycles per loop.
import {TAU} from '../../loop';
import {smooth} from './ink';

export const PAPER_MODES = ['nudge', 'scroll', 'single'] as const;
export type PaperMode = (typeof PAPER_MODES)[number];
export const SEAL_MODES = ['turn', 'teeth'] as const;
export type SealMode = (typeof SEAL_MODES)[number];

/** The loop's clock: whole frames and seconds. */
export type Clock = {frame: number; frames: number; seconds: number};

/** Position in [0, 1) of a motion that repeats `cycles` whole times per loop; exact at N. */
export const turnOf = ({frame, frames}: Clock, cycles = 1) => ((((frame * cycles) % frames) + frames) % frames) / frames;
/** How many whole periods of `period` a layer asked for `speed` runs in one loop: at least one. */
export const wholePeriods = (speed: number, period: number, seconds: number) => Math.max(1, Math.round((speed * seconds) / period));
/** A repeating layer that travels whole periods: its offset in px (0..period) and the speed it really has. */
export const travel = (clock: Clock, speed: number, period: number) => {
  const periods = wholePeriods(speed, period, clock.seconds);
  return {offset: turnOf(clock, periods) * period, speed: (periods * period) / clock.seconds};
};

/** One slow sway about every this many seconds. */
export const SWAY_SECONDS = 4;
/** Each scallop follows the one on its left by this share of a sway. */
export const SWAY_LAG = 0.06;
/** Sideways travel of a scallop's hem, in px, to each side. */
export const SWAY_SHIFT = 3;
/** The hem lifts by up to this share of the valance's height; it never drops below its rest. */
export const SWAY_LIFT = 0.09;
/** One scallop at a frame: the hem's sideways shift (px) and its height scale (1 at its lowest, never more). */
export const swayAt = (clock: Clock, scallop: number) => {
  const angle = TAU * (turnOf(clock, Math.max(1, Math.round(clock.seconds / SWAY_SECONDS))) - scallop * SWAY_LAG);
  return {shift: SWAY_SHIFT * Math.sin(angle), height: 1 - (SWAY_LIFT * (1 - Math.cos(angle))) / 2};
};

/** The slow turn asked of the seal, in degrees a second, when it moves by whole teeth. */
export const SEAL_SPEED = 30;
/** Degrees the seal turns in one loop: a whole turn, or the whole number of teeth nearest SEAL_SPEED. */
export const sealTravel = (mode: SealMode, teeth: number, seconds: number) =>
  (mode === 'turn' ? 360 : (360 / teeth) * wholePeriods(SEAL_SPEED, 360 / teeth, seconds));
export const sealAngle = (clock: Clock, mode: SealMode, teeth: number) => sealTravel(mode, teeth, clock.seconds) * turnOf(clock);

/** A light that blinks once a second, softly: 0 off, 1 on. `delay` is a share of one blink. */
export const blinkAt = (clock: Clock, delay = 0) =>
  smooth(-0.3, 0.3, Math.sin(TAU * (turnOf(clock, Math.max(1, Math.round(clock.seconds))) - delay)));

/** How far the paper comes out in `nudge`, in px. */
export const NUDGE_PX = 14;
/** The three line feeds of a nudge (start and end, in shares of a cycle), then the slow way back. */
export const NUDGE_FEEDS = [[0.06, 0.14], [0.19, 0.27], [0.32, 0.4]] as const;
export const NUDGE_BACK = [0.55, 0.95] as const;
export const NUDGE_SECONDS = 4;
/** `single`: five feeds from 0.15 s, then the paper goes back in before the end; both ends are empty. */
export const SINGLE_FEEDS = [[0.15, 0.4], [0.5, 0.75], [0.85, 1.1], [1.2, 1.45], [1.55, 1.8]] as const;
export const SINGLE_BACK_BEFORE_END = [0.6, 0.15] as const;

const feeds = (at: number, steps: readonly (readonly [number, number])[]) =>
  steps.reduce((sum, [from, to]) => sum + smooth(from, to, at), 0) / steps.length;

/** The paper at a frame: px beyond its rest (`nudge`), and the share of it that is out of the slot (`single`). */
export const paperAt = (clock: Clock, mode: PaperMode): {nudge: number; out: number} => {
  if (mode === 'nudge') {
    const at = turnOf(clock, Math.max(1, Math.round(clock.seconds / NUDGE_SECONDS)));
    return {nudge: NUDGE_PX * (feeds(at, NUDGE_FEEDS) - smooth(NUDGE_BACK[0], NUDGE_BACK[1], at)), out: 1};
  }
  if (mode === 'single') {
    const at = turnOf(clock) * clock.seconds;
    const back = smooth(clock.seconds - SINGLE_BACK_BEFORE_END[0], clock.seconds - SINGLE_BACK_BEFORE_END[1], at);
    return {nudge: 0, out: feeds(at, SINGLE_FEEDS) * (1 - back)};
  }
  return {nudge: 0, out: 1};
};
