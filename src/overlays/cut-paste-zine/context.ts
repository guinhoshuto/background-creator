/**
 * Cut and Paste Zine: what one drawing carries while it is made. Everything random, every id and the
 * tilt of the sheet being drawn live in a Sketch that is created for the drawing and passed along, so
 * two drawings give the same strings in any order, even one in the middle of the other.
 *
 * The order of the draws, the rounding and the ids are part of the art: the approved drawings are
 * checked byte for byte (tests/cut-paste-zine-lib.test.ts), so a draw is never added, removed or moved.
 */

export type Point = readonly [number, number];
export type {Rect as Area} from '../shared';

/** One decimal, the precision of every coordinate in the kit. */
export const f1 = (value: number) => (Math.round(value * 10) / 10).toString();
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export const path = (d: string, fill = 'none', more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string, more = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
export const poly = (points: readonly Point[]) => 'M' + points.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L') + 'z';

export const SHADOW = '#0E0B0A';
/** The one light comes from the top left: a sheet at height h throws its shadow this many h right and down. */
export const SHADOW_X = 0.55;
export const SHADOW_Y = 0.85;
/** The shadow's blur, as a share of the height. */
export const SHADOW_BLUR = 0.5;
/** How dark a shadow is: fainter with the height, but never below 0.3, where only distance and blur go on telling it. */
export const shade = (height: number) => Math.max(0.3, 0.42 - 0.008 * height);

export type Sketch = {
  readonly copy: number;
  readonly prefix: string;
  /** The markup collected for <defs>. */
  readonly defs: () => string;
  readonly define: (markup: string) => void;
  /** A new id: the prefix, the kind and a number that runs through the drawing. */
  readonly id: (kind: string) => string;
  readonly random: () => number;
  readonly between: (min: number, max: number) => number;
  readonly pick: <T>(list: readonly T[]) => T;
  /** Where the stream stands: another sketch seeded with it draws what this one would draw next. */
  readonly state: () => number;
  /** Draws from a seed of its own and gives the main stream back where it was. */
  readonly fixed: <T>(seed: number, draw: () => T) => T;
  /** A second stream that starts from the main one's present state, which goes on untouched. */
  readonly aside: <T>(salt: number, draw: () => T) => T;
  /** Puts a path in <defs>; `use`, `line` and `clip` name it by the id this returns. */
  readonly def: (d: string) => string;
  readonly use: (id: string, fill: string, more?: string) => string;
  readonly clip: (id: string, body: string) => string;
  /** Moves and tilts what `draw` makes; its shadows still fall down and to the right of the table. */
  readonly at: (x: number, y: number, degrees: number, draw: () => string) => string;
  /** The shadow's shift for a height, in the coordinates of the tilted sheet. */
  readonly offset: (height: number) => [number, number];
  readonly blur: (height: number, big?: boolean) => string;
  /** The attributes of a shadow: its shift, its darkness and its blur. */
  readonly cast: (height: number, big?: boolean) => string;
  readonly shadow: (id: string, height: number, big?: boolean) => string;
};

export const createSketch = (prefix: string, {seed, copy = 0}: {seed: number; copy?: number}): Sketch => {
  // The generator of src/loop.ts, with its state in sight: `fixed` and `aside` need it.
  let state = seed, defs = '', ids = 0, angle = 0;
  const blurs = new Set<string>();
  const random = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const id = (kind: string) => `${prefix}${kind}${ids++}`;
  const define = (markup: string) => { defs += markup; };
  const fixed = <T>(start: number, draw: () => T) => {
    const was = state;
    state = start;
    const drawn = draw();
    state = was;
    return drawn;
  };
  const use = (ref: string, fill: string, more = '') => `<use href="#${ref}" fill="${fill}" ${more}/>`;
  const offset = (height: number): [number, number] => {
    const turn = (-angle * Math.PI) / 180, x = SHADOW_X * height, y = SHADOW_Y * height;
    return [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  };
  const blur = (height: number, big = false) => {
    const ref = prefix + (big ? 'B' : 'b') + Math.round(height * 10);
    if (!blurs.has(ref)) {
      blurs.add(ref);
      const margin = big ? '-.08' : '-.6', size = big ? '1.16' : '2.2';
      define(`<filter id="${ref}" x="${margin}" y="${margin}" width="${size}" height="${size}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f1(height * SHADOW_BLUR)}"/></filter>`);
    }
    return `filter="url(#${ref})"`;
  };
  const cast = (height: number, big = false) => {
    const [x, y] = offset(height);
    return `transform="translate(${f1(x)} ${f1(y)})" opacity="${shade(height).toFixed(3)}" ${blur(height, big)}`;
  };
  return {
    copy, prefix, define, id, random, fixed, use, offset, blur, cast,
    defs: () => defs,
    between: (min, max) => min + (max - min) * random(),
    pick: (list) => list[Math.floor(random() * list.length)],
    state: () => state,
    aside: (salt, draw) => fixed(state ^ salt, draw),
    def: (d) => {
      const ref = id('p');
      define(`<path id="${ref}" d="${d}"/>`);
      return ref;
    },
    clip: (ref, body) => {
      const window = id('c');
      define(`<clipPath id="${window}"><use href="#${ref}"/></clipPath>`);
      return `<g clip-path="url(#${window})">${body}</g>`;
    },
    at: (x, y, degrees, draw) => {
      const was = angle;
      angle += degrees;
      const drawn = draw();
      angle = was;
      return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${degrees})">${drawn}</g>`;
    },
    shadow: (ref, height, big) => use(ref, SHADOW, cast(height, big)),
  };
};

/** The box of a piece, and which of the four photocopies it is. Its seed belongs to the drawing. */
export type PieceBox = {w: number; h: number; copy?: number};
/** flat: a file without bleed, which has no room for the shadow of the sheets that lie on nothing. */
export type FlatBox = PieceBox & {flat?: boolean};
export type PieceOptions = PieceBox & {seed: number};
/** One whole piece of the kit with its box at 0,0: the group that carries its own <defs>. */
export const drawPiece = (name: string, {w, h, seed, copy = 0}: PieceOptions, draw: (sketch: Sketch) => string) => {
  const sketch = createSketch(`${[name, w, h, seed, copy].join('-')}---`, {seed: seed * 1009, copy});
  const body = draw(sketch);
  return `<g><defs>${sketch.defs()}</defs>${body}</g>`;
};

const KEPT = 8;
const drawings = new Map<string, unknown>();
/** Hands back a drawing made a moment ago: it shows for several frames, and takes far longer to make than to find. key: everything it depends on. */
export const kept = <T>(key: string, draw: () => T): T => {
  if (!drawings.has(key)) {
    if (drawings.size >= KEPT) drawings.delete(drawings.keys().next().value!);
    drawings.set(key, draw());
  }
  return drawings.get(key) as T;
};

// ---- noise: value noise from the sketch's own draws, smooth between the lattice points ----

/** Along a line, −1 to 1. */
export const noise1 = (sketch: Sketch, step: number) => {
  const n = 256, lattice = Array.from({length: n}, () => sketch.random() * 2 - 1);
  return (s: number) => {
    const t = s / step + 1000 * n, i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f);
    return lattice[i % n] * (1 - k) + lattice[(i + 1) % n] * k;
  };
};
/** Over an area, 0 to 1. */
export const noise2 = (sketch: Sketch, step: number) => {
  const n = 64, lattice = Array.from({length: n * n}, () => sketch.random());
  const value = (i: number, j: number) => lattice[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
  return (px: number, py: number) => {
    const x = px / step, y = py / step, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v);
    return (value(i, j) * (1 - p) + value(i + 1, j) * p) * (1 - q) + (value(i, j + 1) * (1 - p) + value(i + 1, j + 1) * p) * q;
  };
};
/** Three octaves over an area, 0 to 1. */
export const fbm2 = (sketch: Sketch, step: number) => {
  const a = noise2(sketch, step), b = noise2(sketch, step / 2.1), c = noise2(sketch, step / 4.3);
  return (x: number, y: number) => a(x, y) * 0.55 + b(x, y) * 0.3 + c(x, y) * 0.15;
};
