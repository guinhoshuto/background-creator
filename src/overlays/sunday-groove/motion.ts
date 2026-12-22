/**
 * Sunday Groove motion: every movement of the kit as a pure function of the clock. Each one runs whole
 * cycles per loop, at least one, so frame N gives frame 0 again at the same speed, whatever the duration.
 */
import {TAU, createSeededRandom} from '../../loop';
import {turnOf, wholeCycles, type Clock} from '../corner-store/motion';
import {smooth} from '../corner-store/ink';
import type {Tint} from './palette';

export {turnOf, wholeCycles, type Clock} from '../corner-store/motion';

/** The loop every count below is written for. */
export const LOOP_SECONDS = 12;
/** How many whole cycles a motion that runs `count` times in 12 s makes in this loop. */
export const perLoop = (clock: Clock, count: number) => wholeCycles(clock, LOOP_SECONDS / count);

/** Turns of a record in 12 s; the light on it stands still. */
export const RECORD_TURNS = 6;
export const recordAngle = (clock: Clock) => 360 * turnOf(clock, perLoop(clock, RECORD_TURNS));

/** A flower turns by one petal in 12 s: 45 degrees with eight. `direction` alternates from one flower to the next. */
export const PETAL_STEPS = 1;
export const flowerAngle = (clock: Clock, direction: 1 | -1 = 1, petals = 8) =>
  (direction * 360 * turnOf(clock, perLoop(clock, PETAL_STEPS))) / petals;

/** Whole sets of colours that cross the arcs of a sleeve in 12 s. */
export const ARC_SETS = 1;
/** How many bands the arcs have moved out by, from 0 to `colors`. */
export const arcShift = (clock: Clock, colors: number, sets = ARC_SETS) => colors * turnOf(clock, perLoop(clock, sets));

/** Periods (one ray and its gap) the rays turn by in 12 s. */
export const RAY_PERIODS = 2;
export const rayAngle = (clock: Clock, rays: number) => (360 * turnOf(clock, perLoop(clock, RAY_PERIODS))) / rays;

/** Beats of the speaker's cones in 12 s. */
export const BEATS = 22;
/** Share of a beat the cone takes to come out; it goes back in the rest. */
const BEAT_RISE = 0.12;
/** How far a cone is out, 0 to 1: at rest where the beats meet, so the loop closes at rest. */
export const beatAt = (clock: Clock) => {
  const at = turnOf(clock, perLoop(clock, BEATS));
  return at < BEAT_RISE ? smooth(0, BEAT_RISE, at) : (1 - (at - BEAT_RISE) / (1 - BEAT_RISE)) ** 2;
};

/** Waves of steam that rise off the mug in 12 s. */
export const STEAM_WAVES = 3;
export const STEAM_SWAY = 9;
/** The steam's sideways shift in px at `height` (0 the foot, which stays still, to 1 the top). `phase` tells two threads apart. */
export const steamAt = (clock: Clock, height: number, phase = 0) =>
  STEAM_SWAY * Math.min(1, height * 3) * Math.sin(TAU * (height * 1.2 - turnOf(clock, perLoop(clock, STEAM_WAVES)) + phase));

// ---- the light that runs along a stroke

/** One light and its gap take about this many px of the stroke, fitted to whole turns of it. */
export const LIGHT_PERIOD = 240;
export const LIGHT_SPEED = 72;
/** The lit share of a period. */
export const LIGHT_SHARE = 0.26;
/** On a stroke `length` px long: how many lights it carries, how far each has gone (0 to 1 of a period), and its speed in px/s. */
export const lightOn = (clock: Clock, length: number) => {
  const lights = Math.max(1, Math.round(length / LIGHT_PERIOD)), period = length / lights;
  const cycles = wholeCycles(clock, period / LIGHT_SPEED);
  return {lights, at: turnOf(clock, cycles), speed: (cycles * period) / clock.seconds};
};

// ---- the petals that fall on the screens

export type FallingPetal = {
  x: number; start: number; falls: number; sway: number; phase: number; sways: number; scale: number; outer: Tint; inner: Tint; tilt: number; spin: 1 | -1;
};
/** The petals of a seed. Seed 11 with 22 of them from 0.5 to 0.74 is the approved waiting screen. */
export const fallingPetals = (seed: number, count: number, [small, big]: readonly [number, number] = [0.5, 0.74]): FallingPetal[] => {
  const random = createSeededRandom(seed);
  return Array.from({length: count}, () => {
    const x = random() * 1920, start = random(), falls = 1 + Math.floor(random() * 2), sway = 30 + random() * 50, phase = random();
    const sways = 2 + Math.floor(random() * 2), scale = small + random() * (big - small);
    const outer = Math.floor(random() * 5), inner = (outer + 1 + Math.floor(random() * 3)) % 5;
    return {
      x, start, falls, sway, phase, sways, scale, outer: outer as Tint, inner: inner as Tint, tilt: random() * 360, spin: random() > 0.5 ? 1 : -1,
    };
  });
};
/** The fall goes from `top` to `top + height`, both out of sight of a 1080 px screen. */
export const FALL = {top: -80, height: 1240} as const;
/** A petal's foot and its turn in degrees. The angle starts over once per loop, a whole turn later. */
export const petalPose = ({x, start, falls, sway, phase, sways, tilt, spin}: FallingPetal, clock: Clock) => {
  const swing = TAU * (turnOf(clock, perLoop(clock, sways)) + phase);
  return {
    x: x + sway * Math.sin(swing),
    y: ((start + turnOf(clock, perLoop(clock, falls))) % 1) * FALL.height + FALL.top,
    angle: tilt + 55 * Math.sin(swing + 0.2 * TAU) + 360 * spin * turnOf(clock),
  };
};

// ---- the alert

/** Seconds the file stays empty at each end. */
export const ALERT_REST = 0.125;
/** Seconds of the entrance, whose parts overlap, and of the exit. */
export const ALERT_IN = {sleeve: [0, 0.5], record: [0.35, 0.95], banner: [0.7, 1.25]} as const;
export const ALERT_OUT_SECONDS = 0.8;
/** The same parts on the way back, in shares of the exit. */
export const ALERT_OUT = {banner: [0, 0.45], record: [0.25, 0.7], sleeve: [0.5, 1]} as const;
/** The shortest alert: both rests, the entrance, the exit and a moment to read. */
export const ALERT_MIN_SECONDS = 3;
/** The sleeve's tilt at rest and how far it sways round it, in degrees. */
export const ALERT_TILT = -4;
export const ALERT_SWAY = 1.2;

/** An entrance that goes past 1 and comes back. */
const overshoot = (share: number) => {
  const back = Math.max(0, Math.min(1, share)) - 1;
  return 1 + 2.4 * back ** 3 + 1.4 * back ** 2;
};
/** The largest scale of the sleeve, where the overshoot turns back. */
export const ALERT_POP = overshoot(1 - 2.8 / 7.2);
const share = (value: number, [from, to]: readonly [number, number]) => Math.max(0, Math.min(1, (value - from) / (to - from)));
const easeOut = (value: number) => 1 - (1 - value) ** 3;

/** `sleeve` is a scale; `record` and `banner` go from 0, hidden, to 1, all the way out; the angles are in degrees. */
export type AlertPose = {sleeve: number; record: number; banner: number; tilt: number; recordAngle: number};
/** The alert plays once per file: null on its first and last eighth of a second, when nothing shows. */
export const alertAt = (clock: Clock): AlertPose | null => {
  const seconds = turnOf(clock) * clock.seconds, end = clock.seconds - ALERT_REST, leaving = end - ALERT_OUT_SECONDS;
  if (seconds < ALERT_REST || seconds >= end) return null;
  const at = seconds - ALERT_REST, out = share(seconds, [leaving, end]);
  const back = (part: keyof typeof ALERT_OUT) => 1 - smooth(ALERT_OUT[part][0], ALERT_OUT[part][1], out);
  const sleeve = out > 0 ? back('sleeve') : overshoot(share(at, ALERT_IN.sleeve));
  const record = out > 0 ? back('record') : easeOut(share(at, ALERT_IN.record));
  const banner = out > 0 ? back('banner') : easeOut(share(at, ALERT_IN.banner));
  return {
    sleeve, record, banner,
    tilt: ALERT_TILT - 20 * (1 - Math.min(1, Math.max(0, sleeve))) + ALERT_SWAY * Math.sin((TAU * at) / 2.5),
    recordAngle: 20 + 720 * record,
  };
};
