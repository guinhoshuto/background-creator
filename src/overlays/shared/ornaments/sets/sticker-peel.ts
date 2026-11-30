import {svgNumber} from '../../geometry';
import {motifPoints, MOTIF_TILT} from './sticker-motifs';

/**
 * The peeled star (Sticker Pop v2, approved by the owner on 2026-11-28, board item 143, FD-01 to
 * FD-03): the star's upper-right tip folds back over a line across its arm and shows the sticker's
 * cream back. Three things make it read as paper lifting off, not a triangle pasted on:
 *  - the fold edge bows towards the star's centre (a quadratic curve, PEEL_BEND of the fold's length
 *    for its control point, so the edge's middle sits half that inside the chord);
 *  - the flap's two outer edges curl the same way, the one away from the body out (PEEL_CURL) and the
 *    one over the face in (PEEL_CURL_IN of that);
 *  - the flap casts a short, hard shadow down and to the right on screen (PEEL_SHADOW of the sticker's
 *    size, the way the Paper Window frame casts its side depth), clipped to the face, in one flat
 *    tint of the ink towards the rim's cream PEEL_DROP points of CIE L* below the face, so it is
 *    never the brown a fill-and-ink mix gives on the warm fills.
 * The cream star keeps no fold (its back is its face: the flap would vanish). Everything is drawn
 * inside the star's outline, so the motif's reach and the sticker canvas do not change.
 */

/** The tip that peels: index 2 of the star's ten vertices, the upper-right one at the star's −14° tilt. */
export const PEEL_TIP = 2;
/** Where the fold crosses the arm, as a share of the outer radius from the centre (the arm's base is at 0.52). */
export const PEEL_FOLD = 0.44;
/** The flap's length against the cut tip's (below 1, the flap lifts off the face). */
export const PEEL_LIFT = 0.95;
/** How far the fold edge's control point sits towards the centre, as a share of the fold's length. */
export const PEEL_BEND = 0.12;
/** How far the outer edge's control point sits outwards, as a share of that edge's length. */
export const PEEL_CURL = 0.12;
/** The inner edge bows inwards by this share of PEEL_CURL, so both edges turn the same way. */
export const PEEL_CURL_IN = 0.6;
/** The shadow's offset down and to the right on screen, as a share of the sticker's whole size (10 px at 256). */
export const PEEL_SHADOW = 10 / 256;
/** How many points of CIE L* the shadow sits below the face. */
export const PEEL_DROP = 15;

type Point = [number, number];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
const length = (a: Point) => Math.hypot(a[0], a[1]);
const unit = (a: Point): Point => mul(a, 1 / length(a));
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];

/** A quadratic curve's control point: off the chord's middle by `bow` of the chord's length, along `normal`. */
const bowControl = (from: Point, to: Point, normal: Point, bow: number): Point =>
  add(mul(add(from, to), 0.5), mul(normal, bow * length(sub(to, from))));

/** The parts of the peeled star round (0, 0), before the tilt, for a shape of height `h` (the line's path). */
export type PeelGeometry = {
  /** The star with its tip cut along the fold: the vertices before the fold, the fold's ends, the vertices after. */
  face: {before: Point[]; foldStart: Point; foldControl: Point; foldEnd: Point; after: Point[]};
  /** The flap: the fold edge (shared with the face), then the outer edge to its tip, then the inner edge back. */
  flap: {tip: Point; outerControl: Point; innerControl: Point};
};

export const peelGeometry = (h: number): PeelGeometry => {
  const star = motifPoints('star', h);
  const tip = star[PEEL_TIP]!;
  const r = length(tip);
  const towardsTip = unit(tip);
  const along = PEEL_FOLD * r;
  // Where the fold (the points X with X·u = along) crosses the arm's two edges.
  const cross = (p: Point, q: Point): Point => {
    const dp = dot(p, towardsTip);
    const dq = dot(q, towardsTip);
    return add(p, mul(sub(q, p), (along - dp) / (dq - dp)));
  };
  const foldStart = cross(star[PEEL_TIP - 1]!, tip);
  const foldEnd = cross(tip, star[PEEL_TIP + 1]!);
  const middle = mul(add(foldStart, foldEnd), 0.5);
  const flapTip = add(middle, mul(towardsTip, -(r - along) * PEEL_LIFT));
  const foldControl = bowControl(foldStart, foldEnd, mul(towardsTip, -1), PEEL_BEND);
  const centroid = mul(add(add(foldStart, foldEnd), flapTip), 1 / 3);
  const outwards = (a: Point, b: Point) => unit(sub(mul(add(a, b), 0.5), centroid));
  return {
    face: {before: star.slice(0, PEEL_TIP), foldStart, foldControl, foldEnd, after: star.slice(PEEL_TIP + 1)},
    flap: {
      tip: flapTip,
      outerControl: bowControl(foldEnd, flapTip, outwards(foldEnd, flapTip), PEEL_CURL),
      innerControl: bowControl(flapTip, foldStart, outwards(flapTip, foldStart), -PEEL_CURL * PEEL_CURL_IN),
    },
  };
};

const point = ([x, y]: Point) => `${svgNumber(x)} ${svgNumber(y)}`;
const shifted = (p: Point, by: Point) => point(add(p, by));

/** The face's path: the star with the peeled tip cut along the curved fold. */
export const peelFacePath = (geometry: PeelGeometry) => {
  const {before, foldStart, foldControl, foldEnd, after} = geometry.face;
  return `M${before.map(point).join('L')}L${point(foldStart)}Q${point(foldControl)} ${point(foldEnd)}L${after.map(point).join('L')}Z`;
};

/** The flap's path, moved by `by` (the shadow is the flap moved down and to the right). */
export const peelFlapPath = (geometry: PeelGeometry, by: Point = [0, 0]) => {
  const {foldStart, foldControl, foldEnd} = geometry.face;
  const {tip, outerControl, innerControl} = geometry.flap;
  return `M${shifted(foldStart, by)}Q${shifted(foldControl, by)} ${shifted(foldEnd, by)}`
    + `Q${shifted(outerControl, by)} ${shifted(tip, by)}Q${shifted(innerControl, by)} ${shifted(foldStart, by)}Z`;
};

/**
 * The shadow's offset in the glyph's own frame: PEEL_SHADOW of the size down and to the right on
 * screen, turned back by the glyph's angle, so the shadow falls the same way at every pose.
 */
export const peelShadowOffset = (size: number, angle: number): Point => {
  const d = PEEL_SHADOW * size;
  const radians = (-angle * Math.PI) / 180;
  return [d * Math.cos(radians) - d * Math.sin(radians), d * Math.sin(radians) + d * Math.cos(radians)];
};

const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (rgb: readonly number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const linear = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

/** CIE L* of a #RRGGBB colour. */
export const lightnessOf = (colour: string) => {
  const [r, g, b] = channels(colour).map(linear) as [number, number, number];
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
};

/** `from` mixed towards `to` by `t` (0 is `from`), per sRGB channel. */
const mix = (from: string, to: string, t: number) => {
  const a = channels(from);
  const b = channels(to);
  return toHex(a.map((v, i) => v + (b[i]! - v) * t));
};

/** The shadow's tint: the ink mixed towards the cream until its L* is the face's less PEEL_DROP (the ink itself when the face is darker). */
export const peelShadowColour = (fill: string, ink: string, cream: string) => {
  const target = lightnessOf(fill) - PEEL_DROP;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 32; step += 1) {
    const t = (low + high) / 2;
    if (lightnessOf(mix(ink, cream, t)) < target) low = t; else high = t;
  }
  return mix(ink, cream, (low + high) / 2);
};

/** The tilt the peel was drawn for: the star's own (the pose turns the whole glyph, flap and all). */
export const PEEL_TILT = MOTIF_TILT.star;
