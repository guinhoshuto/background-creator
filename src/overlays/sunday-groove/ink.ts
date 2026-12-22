/**
 * Sunday Groove ink: colour, the printed dots, the wood grain, and the generic SVG helpers of the
 * Corner Store kit (paths, clips, the bench that restarts the ids per piece), read from there.
 *
 * Art is SVG text. The still part of a piece is built once per measure, scheme and option, outside the
 * frame, inside `keepArt`; `clip` and `newId` throw outside it. A component mounts the text whole, on a
 * new root each frame (README, Known pitfalls).
 */
import {buildArt as build, clip, keepArt as keep, path, tidy} from '../corner-store/ink';
import {DEEP, PALETTES, type Scheme, type Tint} from './palette';

export {
  EVEN_ODD, boxPath, circle, circlePath, clamp, clip, clipEvenOdd, ellipse, group, newId, outline, path, rect, roundRectPath, smooth, tidy,
} from '../corner-store/ink';
export {pathLength, samplePath} from '../corner-store/parts';

/** The Corner Store's `keepArt`, under this kit's name: a page with both kits never repeats a clip id. */
export const keepArt = <Args extends readonly (string | number | boolean)[], T>(name: string, draw: (...args: Args) => T) =>
  keep(`sunday-${name}`, draw);
export const buildArt = <T>(name: string, draw: () => T): T => build(`sunday-${name}`, draw);

// ---- colour

export const inkOf = (scheme: Scheme) => PALETTES[scheme].ink;
export const colorOf = (scheme: Scheme, tint: Tint) => PALETTES[scheme].colors[tint];
/** The second ink of a colour, which prints its dots. */
export const shadeOf = (scheme: Scheme, tint: Tint) => PALETTES[scheme].shades[tint];

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
/** From `a` (0) to `b` (1), in sRGB, as `#RRGGBB`. */
export const mix = (a: string, b: string, share: number) => {
  const to = channels(b);
  return `#${channels(a).map((value, i) => Math.round(value + (to[i]! - value) * share).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
};
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** WCAG contrast between two colours, 1 to 21. */
export const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};
/** The first candidate that reads on `ground`; the last one when none does. */
export const readable = (ground: string, candidates: readonly string[], minimum = 4.5) =>
  candidates.find((color) => contrast(color, ground) >= minimum) ?? candidates.at(-1)!;

/** The light that runs on a contour: one step lighter than the ink. */
export const inkLight = (scheme: Scheme) => mix(inkOf(scheme), PALETTES[scheme].colors[1], 0.3);
/** The black of a record: the ink, darker. */
export const recordBlack = (scheme: Scheme) => mix(inkOf(scheme), '#000000', 0.35);
/** The grooves of a record. */
export const grooveColor = (scheme: Scheme) => mix(inkOf(scheme), colorOf(scheme, DEEP), 0.55);

// ---- the printed dots

/** The smallest dot, in px: 4:2:0 video loses a smaller one. */
export const MIN_DOT = 2;
/** Between two dots of the 45-degree screen, in px. */
export const DOT_PITCH = 8;
/** The two dots of the print: `fine` where a shade fades out, `full` in it. */
export const DOT = {fine: 2.4, full: 4.2} as const;

/**
 * A 45-degree screen of round dots over the box (x, y, w, h), one path. `keep` leaves dots out. The
 * screen is centred on y = 0, so a drawing symmetric about the x axis has a symmetric screen.
 */
export const dots = (
  color: string, size: number, x: number, y: number, w: number, h: number, keepDot: (x: number, y: number) => boolean = () => true, pitch = DOT_PITCH,
) => {
  const step = pitch * Math.SQRT2;
  let d = '';
  for (let row = Math.ceil((2 * y) / step); (row * step) / 2 <= y + h; row++) {
    const shift = row % 2 ? 0.5 : 0;
    for (let column = Math.ceil(x / step - shift); (column + shift) * step <= x + w; column++) {
      const a = (column + shift) * step, b = (row * step) / 2;
      if (keepDot(a, b)) d += `M${tidyDot(a)} ${tidyDot(b)}h.01`;
    }
  }
  return d ? `<path d="${d}" fill="none" stroke="${color}" stroke-linecap="round" stroke-width="${Math.max(MIN_DOT, size)}"/>` : '';
};
/** One decimal is under a twentieth of a pixel; `+ 0` drops the minus of a zero. */
const tidyDot = (value: number) => Number(value.toFixed(1)) + 0;

// ---- the wood

export const WOOD = '#8C4A22';
const WOOD_LIGHT = '#D98A4A';
/** One line of grain about every this many px. */
export const GRAIN_PITCH = 9;
/** How far a line of grain waves, in px: the middle and the swing over it from line to line. */
export const GRAIN_WAVE = {middle: 2, swing: 1.6} as const;
export type Box = {x: number; y: number; width: number; height: number};

/** Drawn grain inside the outline `d`, over the box it covers. `warmth` leans the wood to the deep colour; `line` 0 leaves the contour out. */
export const wood = (d: string, {x, y, width, height}: Box, scheme: Scheme, {warmth = 0.12, line = 7} = {}) => {
  const base = mix(WOOD, colorOf(scheme, DEEP), warmth), lines = Math.ceil(height / GRAIN_PITCH);
  let grain = '';
  for (let i = 0; i < lines; i++) {
    const top = y + ((i + 0.5) * height) / lines + 3 * Math.sin(i * 2.4);
    const wave = GRAIN_WAVE.middle + GRAIN_WAVE.swing * Math.sin(i * 1.7), length = 210 + 60 * Math.sin(i * 3.1);
    let stroke = `M${grainPx(x - 40 - 50 * Math.abs(Math.sin(i * 5.3)))} ${grainPx(top)}`;
    for (let at = x - 40; at < x + width + length; at += length) {
      // Two bends, up and down, written out: samplePath does not read the shorthand.
      const half = grainPx(length / 2), quarter = grainPx(length / 4);
      stroke += `q${quarter} ${grainPx(-wave)} ${half} 0q${quarter} ${grainPx(wave)} ${half} 0`;
    }
    const light = i % 3 === 0;
    grain += path(stroke, 'none', mix(base, light ? WOOD_LIGHT : inkOf(scheme), light ? 0.3 : 0.38), i % 4 === 1 ? 3 : 1.8);
  }
  return path(d, base) + clip(d, grain) + (line ? path(d, 'none', inkOf(scheme), line) : '');
};
const grainPx = (value: number) => tidy(Math.round(value * 10) / 10);
