// The alert: a sheet that drops on a bar of the layout grid, rests there and is pulled off the edge it
// came from. Its geometry, in px from the bar's corner, its drawings in time and its refusals.
import type {z} from 'zod';
import {getSize} from '../../sizes';
import type {Sides} from '../../stream-grid';
import type {Rect} from '../shared';
import {fallPose, LAND, restPose, STEPS_PER_SECOND, stepsFor, type FallingSheet, type Pose} from './motion';
import type {Lying} from './pose';
import type {CUT_PASTE_ZINE_ALERTS, CutPasteZineBlockProps} from './schema';

export type AlertKind = (typeof CUT_PASTE_ZINE_ALERTS)[number];
/** An alert covers a bar, so it is drawn for that one box. */
const BAR = getSize('layout-bar');
/** With it the file of the grid's first bar ends at the foot of the screen, which is where the sheet comes in and goes out. */
export const ALERT_BLEED = 48;

type AlertSheet = FallingSheet & Lying;
/** One place and one way in for the three; each lies and is let go as crooked as its own hand left it. */
const lying = (angle: number, turn: number): AlertSheet => ({x: 232, y: 61, width: 446, height: 104, angle, rest: 6, turn, from: [-70, 196]});
export const ALERT_SHEETS: Readonly<Record<AlertKind, AlertSheet>> = {pink: lying(-1.2, 5.5), blue: lying(0.9, -5), black: lying(-0.7, 4.5)};

/** The way out: one end lifts, the sheet comes loose, rises and is pulled off the foot of the screen. */
const PEEL = {
  lift: [0.05, 0.14, 0.33, 0.62], turn: [-0.22, -0.42, -0.5, -0.8], glide: [[0, -2], [2, -7], [-4, 6], [-22, 74]],
} as const;
/** The empty drawings at the end: the first is the sheet already out of the picture. */
const EMPTY_TAIL = 3;
/** The shortest alert: an empty drawing, the fall, one more at rest, the way out and the empty tail. */
const MIN_STEPS = 1 + LAND + 2 + PEEL.lift.length + EMPTY_TAIL;

/** The sheet at a step, or null while the file is empty. moving: it is in the air, where its print does not change. */
export const alertAt = (kind: AlertKind, step: number, seconds: number): {pose: Pose; moving: boolean} | null => {
  const steps = stepsFor(seconds), sheet = ALERT_SHEETS[kind], out = step - (steps - EMPTY_TAIL - PEEL.lift.length);
  if (step === 0 || out >= PEEL.lift.length) return null;
  if (out < 0) return {pose: fallPose(sheet, step - 1), moving: step - 1 < LAND};
  const rest = restPose(sheet), high = fallPose({...sheet, from: [0, 0], turn: 0}, 0), lift = PEEL.lift[out], [x, y] = PEEL.glide[out];
  return {moving: true, pose: {
    x: rest.x + x, y: rest.y + y, turn: sheet.turn * PEEL.turn[out],
    scale: 1 + (high.scale - 1) * lift, height: rest.height + (high.height - rest.height) * lift,
  }};
};

/** Where text fits while the sheet rests: the slip for the name, which the file reports, and the small one for its label. */
export const ALERT_TEXTS: Readonly<Record<AlertKind, {label: Rect; name: Rect}>> = {
  pink: {label: {x: 36, y: 22, width: 126, height: 22}, name: {x: 37, y: 60, width: 282, height: 40}},
  blue: {label: {x: 44, y: 22, width: 140, height: 22}, name: {x: 35, y: 53, width: 282, height: 34}},
  black: {label: {x: 33, y: 21, width: 135, height: 24}, name: {x: 38, y: 55, width: 280, height: 42}},
};

/** How far the resting sheet and its shadow go past the bar. */
export const ALERT_REACH: Sides = {left: 0, top: 0, right: 14, bottom: 25};

export const refineAlert = (props: CutPasteZineBlockProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.shape === 'circle' || props.build !== 'auto') issue('alert', 'An alert is a sheet of its own: use shape rectangle and build auto, or alert none.');
  if (props.width !== BAR.width || props.height !== BAR.height) {
    issue('alert', `An alert drops on a bar of the layout grid, ${BAR.width}×${BAR.height} (the box is ${props.width}×${props.height}): use --size layout-bar, or alert none.`);
  }
  if (props.bleed < ALERT_BLEED) issue('bleed', `The sheet of an alert comes in from the foot of the screen, ${ALERT_BLEED} px below the bar (the bleed is ${props.bleed} px): use bleed ${ALERT_BLEED} or more.`);
  if (stepsFor(props.durationSeconds) < MIN_STEPS) {
    const least = Math.ceil((MIN_STEPS * 100) / STEPS_PER_SECOND) / 100;
    issue('durationSeconds', `An alert needs ${least} s or more to fall, rest and leave: use durationSeconds ${least}, or the 5 it is sold with.`);
  }
};
