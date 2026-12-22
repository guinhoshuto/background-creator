import type {Rect} from './box';
import {clampRadius, offsetRoundRect, svgNumber, type RoundRect} from './geometry';
import {pointAt} from './perimeter';

/**
 * The trembling pen line: a frame's outline drawn by hand six times over, eight drawings a second
 * (the clock is `stepAt` of ornaments/sets/sticker-steps.ts). Everything here is a pure function of
 * the outline, the seed and the drawing: points moved by seeded noise, no SVG filter.
 *
 * Two amplitudes, as in the approved line (T-01). The large one gives the line its hand-drawn run
 * and is the same in every drawing; the small one changes with the drawing and is the tremble. Both
 * read a noise field at the point's own place, so a closed outline closes by itself and a corner
 * moves as one point.
 */

/** Drawings in the cycle. */
export const TREMBLE_DRAWINGS = 6;

/** The pen: the firm stroke and the thinner second pass beside it, in px. */
export const TREMBLE_WIDTH = 5;
export const TREMBLE_SECOND_WIDTH = 2;

/** Px between two points of the line: well under the shortest wave (25 px). */
const STEP = 4;

/** Paper kept clear between the window's edge and the line's closest approach, against antialiasing. */
const EDGE = 0.25;

/**
 * The farthest a point may move from the outline, in px, both amplitudes together. The sum is bent
 * softly towards this limit (tanh), so the line's clearance is a guarantee, not a measurement.
 */
export const TREMBLE_LIMIT = 3.5;

/** One noise layer: lattice cells per px, octaves, and the px a full unit of noise moves a point. */
type Wobble = {frequency: number; octaves: number; reach: number};

/** T-01's own fields: scale 7 and 9 of a displacement map, which moves by scale · (noise / 2). */
export const TREMBLE_RUN: Wobble = {frequency: 0.02, octaves: 2, reach: 3.5};
export const TREMBLE_SHAKE: Wobble = {frequency: 0.035, octaves: 1, reach: 4.5};

/* ------------------------------------------------------------------ noise */

const LATTICE = 256;

type Field = {order: Uint8Array; gradients: Float64Array[]};

/** The generator the SVG specification gives feTurbulence (Park and Miller, by Schrage's method). */
const parkMiller = (seed: number) => {
  let value = seed <= 0 ? -(seed % 2147483646) + 1 : Math.min(seed, 2147483646);
  return () => {
    value = 16807 * (value % 127773) - 2836 * Math.floor(value / 127773);
    if (value <= 0) value += 2147483647;
    return value;
  };
};

const buildField = (seed: number): Field => {
  const next = parkMiller(Math.trunc(seed));
  const gradients = Array.from({length: 4}, () => {
    const channel = new Float64Array(LATTICE * 2);
    for (let i = 0; i < LATTICE; i++) {
      const x = (next() % (2 * LATTICE) - LATTICE) / LATTICE;
      const y = (next() % (2 * LATTICE) - LATTICE) / LATTICE;
      const length = Math.hypot(x, y) || 1;
      channel[2 * i] = x / length;
      channel[2 * i + 1] = y / length;
    }
    return channel;
  });
  const order = new Uint8Array(LATTICE);
  for (let i = 0; i < LATTICE; i++) order[i] = i;
  for (let i = LATTICE - 1; i > 0; i--) {
    const j = next() % LATTICE;
    const kept = order[i]!;
    order[i] = order[j]!;
    order[j] = kept;
  }
  return {order, gradients};
};

const fields = new Map<number, Field>();
const fieldOf = (seed: number) => {
  const known = fields.get(seed);
  if (known) return known;
  const built = buildField(seed);
  fields.set(seed, built);
  return built;
};

/**
 * Gradient noise at a point, about −1 to 1: the field an SVG `feTurbulence` of type `fractalNoise`
 * draws for the same seed, frequency and octaves, before it becomes a colour (noise 0 is mid grey).
 * Channels 0 to 3 are its R, G, B and A. Having the filter's own numbers is what lets code follow
 * a drawing that a filter displaced.
 */
export const turbulence = (seed: number, channel: 0 | 1 | 2 | 3, x: number, y: number, frequency: number, octaves: number) => {
  const {order, gradients} = fieldOf(seed);
  const gradient = gradients[channel]!;
  let sum = 0;
  let px = x * frequency;
  let py = y * frequency;
  let ratio = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const fx = Math.floor(px);
    const fy = Math.floor(py);
    const rx = px - fx;
    const ry = py - fy;
    const left = order[fx & 255]!;
    const right = order[(fx + 1) & 255]!;
    const at = (column: number, row: number, dx: number, dy: number) => {
      const index = order[(column + (row & 255)) & 255]!;
      return dx * gradient[2 * index]! + dy * gradient[2 * index + 1]!;
    };
    const sx = rx * rx * (3 - 2 * rx);
    const sy = ry * ry * (3 - 2 * ry);
    const top = at(left, fy, rx, ry) * (1 - sx) + at(right, fy, rx - 1, ry) * sx;
    const bottom = at(left, fy + 1, rx, ry - 1) * (1 - sx) + at(right, fy + 1, rx - 1, ry - 1) * sx;
    sum += (top * (1 - sy) + bottom * sy) / ratio;
    px *= 2;
    py *= 2;
    ratio *= 2;
  }
  return sum;
};

/* ------------------------------------------------------------------- line */

type Point = {x: number; y: number};

/** Seeds of the approved line: 4 for the run, 20, 27, 34… for the six shakes; `seed` shifts both. */
const runSeed = (seed: number) => 4 + seed * 101;
const shakeSeed = (seed: number, drawing: number) => 20 + drawing * 7 + seed * 101;

/** How far a point of the outline moves in a drawing, at most TREMBLE_LIMIT px in any direction. */
export const trembleOffset = ({x, y}: Point, seed: number, drawing: number): Point => {
  const run = turbulence(runSeed(seed), 3, x, y, TREMBLE_RUN.frequency, TREMBLE_RUN.octaves) * TREMBLE_RUN.reach;
  const shake = (channel: 0 | 1) =>
    turbulence(shakeSeed(seed, drawing), channel, x, y, TREMBLE_SHAKE.frequency, TREMBLE_SHAKE.octaves) * TREMBLE_SHAKE.reach;
  // A displacement map pulls the picture from p + d to p, so the line moves by −d.
  const dx = -run - shake(0);
  const dy = -run - shake(1);
  const length = Math.hypot(dx, dy);
  if (length === 0) return {x: 0, y: 0};
  const kept = TREMBLE_LIMIT * Math.tanh(length / TREMBLE_LIMIT) / length;
  return {x: dx * kept, y: dy * kept};
};

/** Arc lengths of a track's points: every STEP px or closer, with the four corners always among them. */
const stops = (track: RoundRect) => {
  const r = clampRadius(track.radius, track.width, track.height);
  const across = track.width - 2 * r;
  const down = track.height - 2 * r;
  const arc = (Math.PI / 2) * r;
  const lengths = [across / 2, arc, down, arc, across, arc, down, arc, across / 2];
  const out: number[] = [];
  let start = 0;
  for (const length of lengths) {
    const count = Math.ceil(length / STEP);
    for (let index = 0; index < count; index++) out.push(start + (length * index) / count);
    start += length;
  }
  return out;
};

const closedPath = (points: readonly Point[]) =>
  `${points.map(({x, y}, index) => `${index === 0 ? 'M' : 'L'}${svgNumber(x)} ${svgNumber(y)}`).join('')}Z`;

export type TrembleLine = {
  /** The firm stroke's path, closed. */
  line: string;
  /** The second pass's path, closed: a separate hand, never closer to the window than the firm stroke may come. */
  second: string;
  /** The outline the firm stroke wanders about: fill between it and the window with paper. */
  track: RoundRect;
};

/** The distance from the window's edge to the line's centre at rest: nothing of the line crosses the edge. */
export const trembleClearance = (width = TREMBLE_WIDTH) => width / 2 + TREMBLE_LIMIT + EDGE;

/** How far the drawn line reaches beyond the window at most: what a bleed has to hold. */
export const trembleReach = (width = TREMBLE_WIDTH) => trembleClearance(width) + TREMBLE_LIMIT + width / 2;

/**
 * One drawing of the line round a window (or a filled box): `window` is the edge that stays clean,
 * `drawing` any whole number (it turns through the six). A circle is a square with a full radius.
 */
export const trembleLine = (
  window: Rect & {radius?: number}, {seed = 0, drawing = 0, width = TREMBLE_WIDTH}: {seed?: number; drawing?: number; width?: number} = {},
): TrembleLine => {
  const pose = ((drawing % TREMBLE_DRAWINGS) + TREMBLE_DRAWINGS) % TREMBLE_DRAWINGS;
  const shape: RoundRect = {...window, radius: clampRadius(window.radius ?? 0, window.width, window.height)};
  const track = offsetRoundRect(shape, trembleClearance(width));
  const pass = (outline: RoundRect, hand: number) => closedPath(stops(outline).map((s) => {
    const point = pointAt(outline, s);
    const offset = trembleOffset(point, seed + hand, pose);
    return {x: point.x + offset.x, y: point.y + offset.y};
  }));
  return {line: pass(track, 0), second: pass(offsetRoundRect(track, 0.8), 1), track};
};
