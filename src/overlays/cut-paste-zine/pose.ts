/**
 * A sheet of Cut and Paste Zine that moves over the table: drawn once round its own centre, without a
 * shadow, then put in each pose over the shadow its height gives.
 */
import {createSketch, SHADOW, SHADOW_BLUR, SHADOW_X, SHADOW_Y, shade, type Sketch} from './context';
import type {Pose} from './motion';
import type {SheetLook, Silhouette} from './paper';

export type Drawing = {defs: string; body: string};
/** A drawing ready to be posed. silhouette: its outline, for the shadow. */
export type LooseSheet = Drawing & {silhouette: string};
/** The sheet's size and the angle it rests at. */
export type Lying = {width: number; height: number; angle: number};

/** Draws a sheet that will move. draw: the sheet, which takes `look` so that it throws no shadow of its own. */
export const drawLoose = (
  prefix: string, {width, height, angle}: Lying, {seed, copy = 0}: {seed: number; copy?: number}, draw: (s: Sketch, w: number, h: number, look: SheetLook) => string,
): LooseSheet => {
  const s = createSketch(prefix, {seed, copy});
  let silhouette = '';
  // at() leaves the tilt in the drawing's own shadows (the folded corners, a slip); the sheet's shadow comes from its pose.
  const bare = (outline: Silhouette) => { silhouette = outline.d; };
  let drawn = '';
  s.at(0, 0, angle, () => (drawn = draw(s, width, height, {bare})));
  return {defs: s.defs(), body: `<g transform="rotate(${angle}) translate(${-width / 2} ${-height / 2})">${drawn}</g>`, silhouette};
};

const f2 = (value: number) => (Math.round(value * 100) / 100).toString();
const placed = ({x, y, turn, scale}: Pose) => `translate(${f2(x)} ${f2(y)}) rotate(${f2(turn)}) scale(${scale.toFixed(4)})`;
/** The shadow of a sheet in the air, by the one light: it slides, softens and fades with the height. ref: the id of its blur. */
const poseShadow = ({width, height, angle}: Lying, pose: Pose, silhouette: string, ref: string) => {
  const t = (-(pose.turn + angle) * Math.PI) / 180, x = (SHADOW_X * pose.height) / pose.scale, y = (SHADOW_Y * pose.height) / pose.scale;
  return `<filter id="${ref}" x="-.8" y="-.8" width="2.6" height="2.6" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f2((pose.height * SHADOW_BLUR) / pose.scale)}"/></filter>` +
    `<g transform="${placed(pose)} rotate(${angle}) translate(${f2(x * Math.cos(t) - y * Math.sin(t) - width / 2)} ${f2(x * Math.sin(t) + y * Math.cos(t) - height / 2)})">` +
    `<path d="${silhouette}" fill="${SHADOW}" opacity="${shade(pose.height).toFixed(3)}" filter="url(#${ref})"/></g>`;
};
/** A sheet in its pose, over its shadow. */
export const poseLoose = (lying: Lying, pose: Pose, {body, silhouette}: LooseSheet, ref: string) =>
  poseShadow(lying, pose, silhouette, ref) + `<g transform="${placed(pose)}">${body}</g>`;
