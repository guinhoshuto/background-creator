// Corner Store draft (phase 1 proof, never for main): the SVG string helpers and the halftone of the
// approved board, ported as they are so the drawing matches it. Art is built once per piece, outside
// the frame (scenes.ts), and `beginArt` resets every counter first, so a build never depends on the
// builds before it.
import {createSeededRandom} from '../../loop';

export const YELLOW = '#FFC631', YELLOW_LIGHT = '#FFDC78', YELLOW_DARK = '#E09E12';
export const RED = '#E4391B', RED_DARK = '#B3250E', RED_LIGHT = '#F0634A';
export const BLUE = '#1D37A6', BLUE_DARK = '#122475', BLUE_LIGHT = '#4B66CF';
/** The second blue of the line that runs along a contour: close to BLUE, but lighter, so 4:2:0 keeps it. */
export const BLUE_NEAR = '#3350C0';
export const CREAM = '#FFF4D9', CREAM_DARK = '#F1DDAE';
export const GREEN = '#3E9B4A', GREEN_DARK = '#2C7638';
export const ORANGE = '#FF8A1E', ORANGE_DARK = '#E36A0C';
export const ICE = '#CFE3F2';

/** The darker ink of the same colour that a screen of dots prints with. */
const DOT_INK: Record<string, string> = {
  [RED]: '#B5260D', [GREEN]: '#2A7639', [ORANGE]: '#DB5A06', [YELLOW]: '#EE9A0C', [CREAM]: '#F1CB88',
  [BLUE]: BLUE_DARK, [ICE]: '#8FB6D9', [CREAM_DARK]: '#DDB573', [RED_DARK]: '#861A07', [BLUE_DARK]: '#2338A0',
};

let random = createSeededRandom(1);
let idPrefix = 'cs';
let nextId = 0;
let dots = 0;
let productScale = 1;
let screensOn = true;

export const seed = (value: number) => { random = createSeededRandom(value); };
export const rand = (min: number, max: number) => min + (max - min) * random();
export const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
export const beginArt = (prefix: string, seedValue: number) => { idPrefix = `cs-${prefix}`; nextId = 0; dots = 0; seed(seedValue); };
/** Dots drawn since the last call (or since beginArt). */
export const takeDots = () => { const count = dots; dots = 0; return count; };

/** Runs `draw` with the contour and the screen pitch kept in screen px at product scale `scale`. */
export const atScale = (scale: number, draw: () => string) => {
  productScale = scale;
  const markup = draw();
  productScale = 1;
  return markup;
};

/** The flat silhouette of a drawing: every paint in one colour, no dots and no extra random draws. */
export const silhouette = (color: string, draw: () => string) => {
  const kept = random;
  random = createSeededRandom(1);
  screensOn = false;
  const markup = draw().replace(/(fill|stroke)="#[0-9A-Fa-f]{6}"/g, `$1="${color}"`);
  screensOn = true;
  random = kept;
  return markup;
};

export const group = (x: number, y: number, angle: number, scale: number, body: string) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`;
export const path = (d: string, fill = 'none', stroke = 'none', width = 0, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
export const outline = (color: string, width: number) => `stroke="${color}" stroke-width="${width}"`;
export const circle = (x: number, y: number, r: number, fill: string, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, fill: string, extra = '') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
export const roundRect = (x: number, y: number, w: number, h: number, q: number) =>
  `M${x + q} ${y}h${w - 2 * q}a${q} ${q} 0 0 1 ${q} ${q}v${h - 2 * q}a${q} ${q} 0 0 1 ${-q} ${q}h${2 * q - w}a${q} ${q} 0 0 1 ${-q} ${-q}v${2 * q - h}a${q} ${q} 0 0 1 ${q} ${-q}z`;
export const roundRectLength = (w: number, h: number, q: number) => 2 * (w + h) - 8 * q + 2 * Math.PI * q;
export const star = (points: number, a: number, b: number, turn = 0) => {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const q = i % 2 ? b : a, t = turn + (i * Math.PI) / points;
    d += `${i ? 'L' : 'M'}${(Math.cos(t) * q).toFixed(1)} ${(Math.sin(t) * q).toFixed(1)}`;
  }
  return `${d}z`;
};
export const barcode = (x: number, y: number, w: number, h: number, color: string) => {
  let d = '', p = 0;
  while (p < w - 6) {
    const k = rand(1.5, 6);
    d += `M${(x + p).toFixed(1)} ${y}h${k.toFixed(1)}v${h}h${(-k).toFixed(1)}z`;
    p += k + rand(2, 5);
  }
  return path(d, color);
};
export const clip = (d: string, body: string) => {
  const id = `${idPrefix}-${++nextId}`;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
};

export type Tone = (x: number, y: number) => number;
export const smooth = (a: number, b: number, value: number) => {
  const v = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return v * v * (3 - 2 * v);
};
export const cylinder = (center: number, half: number, amount = 1) => (x: number) => {
  const u = (x - center) / half;
  return amount * (smooth(0.02, 0.92, u) - 0.28 * smooth(0.86, 1, u) + 0.3 * smooth(-0.78, -1, u));
};
export const ball = (cx: number, cy: number, q: number, amount = 1): Tone => (x, y) =>
  amount * smooth(0.62, 1.22, Math.hypot(x - cx + q * 0.36, y - cy + q * 0.4) / q);
export const linear = (x0: number, y0: number, x1: number, y1: number, amount = 1): Tone => (x, y) => {
  const a = x1 - x0, b = y1 - y0;
  return amount * smooth(0, 1, ((x - x0) * a + (y - y0) * b) / (a * a + b * b));
};

/** The smallest dot, in screen px: 4:2:0 video loses a smaller one. */
export const MIN_DOT = 2;
/** Down a column a 45-degree screen of this pitch repeats every pitch·√2 px. */
export const screenPeriod = (pitch: number) => pitch * Math.SQRT2;

/**
 * A 45-degree screen of round dots in the darker ink of `ink`: `tone` runs from 0 (paper) to 1
 * (almost solid) and picks one of 12 dot sizes, one path per size. The pitch is in screen px.
 */
export const halftone = (ink: string, tone: Tone, x: number, y: number, w: number, h: number, pitch = 0) => {
  if (!screensOn) return '';
  const q = (pitch || (productScale < 1.25 ? 6.4 : productScale < 2.2 ? 7.6 : 9)) / productScale;
  const period = screenPeriod(q), sizes = 12, digits = productScale > 1.2 ? 2 : 1;
  const levels = Array<string>(sizes + 1).fill('');
  for (let j = 0; (j * period) / 2 <= h + period; j++) {
    for (let i = 0; i * period <= w + period; i++) {
      const a = x + i * period + (j % 2 ? period / 2 : 0), b = y + (j * period) / 2, t = Math.min(1, tone(a, b));
      if (!(t > 0.04)) continue;
      levels[Math.max(1, Math.round(t * sizes))] += `M${a.toFixed(digits)} ${b.toFixed(digits)}h.01`;
      dots++;
    }
  }
  return levels.map((d, level) => (d
    ? `<path d="${d}" fill="none" stroke="${DOT_INK[ink] ?? ink}" stroke-linecap="round" stroke-width="${Math.max(MIN_DOT / productScale, q * (0.2 + (1.14 * level) / sizes)).toFixed(2)}"/>`
    : '')).join('');
};

/** Cheap print: cream paper under a fill that sits a little off its contour. */
export const misprint = (d: string, fill: string, w: number, inner = '') => {
  const m = w * 0.7;
  return path(d, CREAM) + group(m, m * 0.8, 0, 1, path(d, fill)) + (inner ? clip(d, inner) : '') + path(d, 'none', BLUE, w);
};
export const checker = (x: number, y: number, w: number, h: number, q: number, a: string, b: string, tone: Tone | null = null) => {
  let s = rect(x, y, w, h, a) + (tone ? halftone(a, tone, x, y, w, h) : '');
  for (let j = 0; j * q < h; j++) for (let i = 0; i * q < w; i++) if ((i + j) % 2) s += rect(x + i * q, y + j * q, q + 0.4, q + 0.4, b);
  return s;
};
