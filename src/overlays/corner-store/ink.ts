/**
 * Corner Store ink: the palette, the halftone and the SVG helpers every piece of the pack draws with.
 *
 * Art is SVG text. The still part of a piece is built once per measure and option, outside the frame,
 * inside `keepArt` (or `buildArt`), which restarts the clip ids and the random stream: a drawing never
 * depends on the ones built before it. `clip`, `clipEvenOdd`, `newId`, `rand` and `pick` throw outside
 * it, so a per-frame function cannot create an id by accident.
 *
 * A component mounts the text whole, on a new root each frame (README, Known pitfalls):
 *
 *   const artOf = keepArt('coupon', (width: number, height: number) => ({under: ..., over: ...}));
 *   const art = artOf(width, height);
 *   <svg key={frame} viewBox=... dangerouslySetInnerHTML={{__html: art.under + runningLineAt(art.line, clock) + art.over}} />
 *
 * Every measure is in px of the piece's own box; angles are in degrees unless the name says otherwise.
 */
import {createSeededRandom} from '../../loop';

export const YELLOW = '#FFC631', YELLOW_LIGHT = '#FFDC78', YELLOW_DARK = '#E09E12';
export const RED = '#E4391B', RED_DARK = '#B3250E', RED_LIGHT = '#F0634A';
export const BLUE = '#1D37A6', BLUE_DARK = '#122475', BLUE_LIGHT = '#4B66CF';
/** The second blue of the line that runs along a BLUE contour: close to it, but lighter, so 4:2:0 keeps it. */
export const BLUE_NEAR = '#3350C0';
/** The second blue of the line that runs along a BLUE_LIGHT contour. */
export const BLUE_LIGHT_NEAR = '#7C93E6';
export const CREAM = '#FFF4D9', CREAM_DARK = '#F1DDAE';
export const GREEN = '#3E9B4A', GREEN_DARK = '#2C7638';
export const ORANGE = '#FF8A1E', ORANGE_DARK = '#E36A0C';
export const ICE = '#CFE3F2';
export const WHITE = '#FFFFFF';

/** The second ink of the same colour that a screen of dots prints with: darker, or lighter on BLUE_DARK. */
export const DOT_INK: Readonly<Record<string, string>> = {
  [RED]: '#B5260D', [GREEN]: '#2A7639', [ORANGE]: '#DB5A06', [YELLOW]: '#EE9A0C', [CREAM]: '#F1CB88',
  [BLUE]: BLUE_DARK, [ICE]: '#8FB6D9', [CREAM_DARK]: '#DDB573', [RED_DARK]: '#861A07', [BLUE_DARK]: '#2338A0',
};

// ---- building a piece

type Bench = {prefix: string; ids: number; random: () => number};
let bench: Bench | null = null;
let productScale = 1;
let screensOn = true;

const openBench = (): Bench => {
  if (!bench) throw new Error('Corner Store art is drawn inside keepArt or buildArt: outside them its clip ids and random draws would depend on the order.');
  return bench;
};

/** Runs `draw` with fresh clip ids, prefixed by `name`, and the random stream at seed 1. `name` is unique per piece, measure and option. */
export const buildArt = <T>(name: string, draw: () => T): T => {
  const outer = {bench, productScale, screensOn};
  bench = {prefix: `cs-${name.replace(/[^\w-]+/g, '_')}`, ids: 0, random: createSeededRandom(1)};
  productScale = 1;
  screensOn = true;
  try {
    return draw();
  } finally {
    ({bench, productScale, screensOn} = outer);
  }
};

/** Drawings kept per piece: enough for a pack page, while the Studio's sliders do not pile them up. */
const KEPT = 24;
/** Wraps a drawing of plain arguments (measures and options) so that each set of them is drawn only once. */
export const keepArt = <Args extends readonly (string | number | boolean)[], T>(name: string, draw: (...args: Args) => T) => {
  const kept = new Map<string, T>();
  return (...args: Args): T => {
    const key = JSON.stringify(args);
    if (!kept.has(key)) {
      if (kept.size >= KEPT) kept.delete(kept.keys().next().value!);
      kept.set(key, buildArt([name, ...args].join('-'), () => draw(...args)));
    }
    return kept.get(key)!;
  };
};

/** Restarts the random stream of the piece being built. */
export const seed = (value: number) => { openBench().random = createSeededRandom(value); };
export const rand = (min: number, max: number) => min + (max - min) * openBench().random();
export const pick = <T>(list: readonly T[]): T => list[Math.floor(openBench().random() * list.length)]!;
/** A clip id, unique inside the piece being built. */
export const newId = () => { const open = openBench(); open.ids += 1; return `${open.prefix}-${open.ids}`; };

/** Runs `draw` with the contour and the screen's pitch kept in screen px at product scale `scale`. */
export const atScale = <T>(scale: number, draw: () => T): T => {
  const outer = productScale;
  productScale = scale;
  try {
    return draw();
  } finally {
    productScale = outer;
  }
};

/** The flat silhouette of a drawing: every paint in one colour, no dots, and the random stream left where it was. */
export const silhouette = (color: string, draw: () => string) => {
  const open = openBench(), random = open.random;
  open.random = createSeededRandom(1);
  screensOn = false;
  try {
    return draw().replace(/(fill|stroke)="#[0-9A-Fa-f]{6}"/g, `$1="${color}"`);
  } finally {
    screensOn = true;
    open.random = random;
  }
};

// ---- SVG text

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** Shortens a number that changes per frame; four digits keep a slow motion smooth. */
export const tidy = (value: number) => Number(value.toFixed(4)) + 0;

export const EVEN_ODD = 'fill-rule="evenodd"';
export const outline = (color: string, width: number) => `stroke="${color}" stroke-width="${width}"`;
export const group = (x: number, y: number, angle: number, scale: number, body: string) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`;
export const path = (d: string, fill = 'none', stroke = 'none', width = 0, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
export const circle = (x: number, y: number, r: number, fill: string, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, fill: string, extra = '') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;

/** Keeps `body` inside the outline `d`. */
export const clip = (d: string, body: string) => {
  const id = newId();
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
};
/** Keeps `body` inside `d` read even-odd: an outline with a hole keeps its hole. */
export const clipEvenOdd = (d: string, body: string) => {
  const id = newId();
  return `<clipPath id="${id}"><path clip-rule="evenodd" d="${d}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
};

// ---- outlines (path data)

export const boxPath = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
export const roundRectPath = (x: number, y: number, w: number, h: number, q: number) =>
  `M${x + q} ${y}h${w - 2 * q}a${q} ${q} 0 0 1 ${q} ${q}v${h - 2 * q}a${q} ${q} 0 0 1 ${-q} ${q}h${2 * q - w}a${q} ${q} 0 0 1 ${-q} ${-q}v${2 * q - h}a${q} ${q} 0 0 1 ${q} ${-q}z`;
export const circlePath = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
/** A slice of the ring between radii `r0` and `r1`, from angle `a` to `b` in radians, centred on (c, c). */
export const ringSlicePath = (c: number, r0: number, r1: number, a: number, b: number) => {
  const at = (r: number, angle: number) => `${(c + Math.cos(angle) * r).toFixed(2)} ${(c + Math.sin(angle) * r).toFixed(2)}`;
  const large = b - a > Math.PI ? 1 : 0;
  return `M${at(r1, a)}A${r1} ${r1} 0 ${large} 1 ${at(r1, b)}L${at(r0, b)}A${r0} ${r0} 0 ${large} 0 ${at(r0, a)}z`;
};
/** A star of `points` tips at radius `outer`, with its valleys at `inner`, centred on the origin; `turn` in radians. */
export const starPath = (points: number, outer: number, inner: number, turn = 0) => {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, angle = turn + (i * Math.PI) / points;
    d += `${i ? 'L' : 'M'}${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
  }
  return `${d}z`;
};
export const fiveStarPath = (r: number) => starPath(5, r, r * 0.48, -Math.PI / 2);
export const heartPath = (r: number) =>
  `M0 ${r * 0.8}C${-r * 1.5} ${-r * 0.2} ${-r * 0.7} ${-r * 1.1} 0 ${-r * 0.35}C${r * 0.7} ${-r * 1.1} ${r * 1.5} ${-r * 0.2} 0 ${r * 0.8}z`;

// ---- tones: 0 is paper, 1 is almost solid. The light comes from the upper left.

export type Tone = (x: number, y: number) => number;
export const smooth = (a: number, b: number, value: number) => {
  const v = clamp((value - a) / (b - a), 0, 1);
  return v * v * (3 - 2 * v);
};
export const cylinderTone = (center: number, half: number, amount = 1): Tone => (x) => {
  const u = (x - center) / half;
  return amount * (smooth(0.02, 0.92, u) - 0.28 * smooth(0.86, 1, u) + 0.3 * smooth(-0.78, -1, u));
};
export const ballTone = (cx: number, cy: number, r: number, amount = 1): Tone => (x, y) =>
  amount * smooth(0.62, 1.22, Math.hypot(x - cx + r * 0.36, y - cy + r * 0.4) / r);
/** From 0 at (x0, y0) to `amount` at (x1, y1). */
export const linearTone = (x0: number, y0: number, x1: number, y1: number, amount = 1): Tone => (x, y) => {
  const a = x1 - x0, b = y1 - y0;
  return amount * smooth(0, 1, ((x - x0) * a + (y - y0) * b) / (a * a + b * b));
};

// ---- the halftone

/** The smallest dot, in screen px: 4:2:0 video loses a smaller one. */
export const MIN_DOT = 2;
/** How many dot sizes a screen has: one path each. */
export const DOT_SIZES = 12;
/** The screen's pitch, in screen px: a bigger product takes a coarser one. */
export const pitchAt = (scale: number) => (scale < 1.25 ? 6.4 : scale < 2.2 ? 7.6 : 9);
/** Down a column, a 45-degree screen of this pitch repeats every pitch·√2 px. */
export const screenPeriod = (pitch: number) => pitch * Math.SQRT2;

/**
 * A 45-degree screen of round dots over the box (x, y, w, h), in the second ink of `ink`. `tone` picks
 * one of DOT_SIZES dots; `pitch`, in screen px, overrides the one of the product's scale. A dot is a
 * path of almost no length with a round cap, so a whole screen is at most 12 elements.
 */
export const halftone = (ink: string, tone: Tone, x: number, y: number, w: number, h: number, pitch = 0) => {
  if (!screensOn) return '';
  const q = (pitch || pitchAt(productScale)) / productScale;
  const period = screenPeriod(q), digits = productScale > 1.2 ? 2 : 1;
  const levels = Array<string>(DOT_SIZES + 1).fill('');
  for (let j = 0; (j * period) / 2 <= h + period; j++) {
    for (let i = 0; i * period <= w + period; i++) {
      const a = x + i * period + (j % 2 ? period / 2 : 0), b = y + (j * period) / 2, t = Math.min(1, tone(a, b));
      if (!(t > 0.04)) continue;
      levels[Math.max(1, Math.round(t * DOT_SIZES))] += `M${a.toFixed(digits)} ${b.toFixed(digits)}h.01`;
    }
  }
  return levels.map((d, level) => (d
    ? `<path d="${d}" fill="none" stroke="${DOT_INK[ink] ?? ink}" stroke-linecap="round" stroke-width="${Math.max(MIN_DOT / productScale, q * (0.2 + (1.14 * level) / DOT_SIZES)).toFixed(2)}"/>`
    : '')).join('');
};

/** Cheap print: cream paper under a fill that sits a little off its contour, which is `width` wide. */
export const misprint = (d: string, fill: string, width: number, inner = '') => {
  const off = width * 0.7;
  return path(d, CREAM) + group(off, off * 0.8, 0, 1, path(d, fill)) + (inner ? clip(d, inner) : '') + path(d, 'none', BLUE, width);
};

/** A checkerboard of `cell` px squares, `a` first; `tone` prints a screen on the `a` ones, under the others. */
export const checker = (x: number, y: number, w: number, h: number, cell: number, a: string, b: string, tone: Tone | null = null) => {
  let s = rect(x, y, w, h, a) + (tone ? halftone(a, tone, x, y, w, h) : '');
  // The 0.4 px over the cell closes the seam between neighbours.
  for (let j = 0; j * cell < h; j++) {
    for (let i = 0; i * cell < w; i++) if ((i + j) % 2) s += rect(x + i * cell, y + j * cell, cell + 0.4, cell + 0.4, b);
  }
  return s;
};
/** A checkerboard of whole cells, about `cell` px each, stretched to fill the box exactly; one path. */
export const wholeChecker = (x: number, y: number, w: number, h: number, cell: number, a: string, b: string) => {
  const columns = Math.round(w / cell), rows = Math.round(h / cell), cw = w / columns, ch = h / rows;
  let d = '';
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      if ((i + j) % 2) d += `M${(x + i * cw).toFixed(2)} ${(y + j * ch).toFixed(2)}h${cw.toFixed(2)}v${ch.toFixed(2)}h${(-cw).toFixed(2)}z`;
    }
  }
  return path(boxPath(x, y, w, h), a) + `<path d="${d}" fill="${b}"/>`;
};
