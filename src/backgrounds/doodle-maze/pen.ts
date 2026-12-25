// The pen of the Back Page Doodles drawing: its colours and the few SVG string helpers the maze and
// the towers are written with. Strings, not JSX: a plate is one image, built once.
import {turbulence} from '../../overlays/shared/tremble';

/** The colours of a sheet: the pen's ink, the marker on the walk, the pink of the ball and the flags, the paper. */
export type Palette = {ink: string; marker: string; accent: string; paper: string};
/** The approved sheet's (D-01). */
export const DOODLE_PALETTE: Palette = {ink: '#2234B4', marker: '#F7F01E', accent: '#F48BA9', paper: '#FFFFFF'};
const GRID_LINE = '#D3DDF6';

export type Pt = readonly [number, number];

const n1 = (value: number) => {
  const text = value.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
};

export const points = (list: readonly Pt[]) => list.map(([x, y], index) => `${index ? 'L' : 'M'}${n1(x)} ${n1(y)}`).join('');
export const segment = ([ax, ay]: Pt, [bx, by]: Pt) => `M${n1(ax)} ${n1(ay)}L${n1(bx)} ${n1(by)}`;
export const curve = ([cx, cy]: Pt, [x, y]: Pt) => `Q${n1(cx)} ${n1(cy)} ${n1(x)} ${n1(y)}`;
export const shape = (d: string, fill = 'none', stroke = 'none', width = 0) =>
  (d === '' ? '' : `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`);

const W = 1920;
const H = 1080;

/** The pen's own wobble over the whole sheet (D-01): a slow run and a fine shiver, both read from the noise's alpha. */
const PEN = [{seed: 9, frequency: 0.011, octaves: 2, scale: 11}, {seed: 3, frequency: 0.07, octaves: 1, scale: 2.6}] as const;

/**
 * Where the drawing at a pixel of the sheet comes from: at p shows what was drawn at p + d(p), as an
 * SVG displacement filter reads it. No `filter` draws it: Chrome's feDisplacementMap picks whole
 * pixels, and the approved smooth line came out toothed and broken; the points of the paths move
 * instead (`bend`).
 */
const penSource = (x: number, y: number): Pt => {
  const shift = (layer: (typeof PEN)[number], px: number, py: number) =>
    turbulence(layer.seed, 3, px, py, layer.frequency, layer.octaves) * layer.scale / 2;
  const fine = shift(PEN[1], x, y);
  const slow = shift(PEN[0], x + fine, y + fine);
  return [x + fine + slow, y + fine + slow];
};

/** The other way round: where a drawn point lands on the sheet (three rounds of the fixed point, already under 0.1 px off after two). */
const penPlace = (x: number, y: number): Pt => {
  let at: Pt = [x, y];
  for (let round = 0; round < 3; round++) {
    const [sx, sy] = penSource(at[0], at[1]);
    at = [at[0] + x - sx, at[1] + y - sy];
  }
  return at;
};

/** Longest straight piece left in a bent path, in px: a third of the fine shiver's wave. */
const BEND_STEP = 5;

/** A path of M, L, Q and z in absolute coordinates, redrawn through the pen's wobble in short pieces. */
export const bend = (d: string) => {
  let out = '';
  let at: Pt = [0, 0];
  let first: Pt = at;
  const put = (letter: string, x: number, y: number) => {
    const [px, py] = penPlace(x, y);
    out += `${letter}${px.toFixed(2)} ${py.toFixed(2)}`;
  };
  const run = ([x, y]: Pt, closes = false) => {
    const pieces = Math.max(1, Math.ceil(Math.hypot(x - at[0], y - at[1]) / BEND_STEP));
    for (let n = 1; n <= pieces - (closes ? 1 : 0); n++) put('L', at[0] + (x - at[0]) * n / pieces, at[1] + (y - at[1]) * n / pieces);
    at = [x, y];
  };
  for (const [, letter, rest] of d.matchAll(/([MLQz])([^MLQz]*)/g)) {
    const v = rest!.trim().split(/\s+/).map(Number);
    if (letter === 'M') {
      at = first = [v[0]!, v[1]!];
      put('M', ...at);
    } else if (letter === 'L') run([v[0]!, v[1]!]);
    else if (letter === 'z') {
      run(first, true);
      out += 'z';
    } else {
      const [cx, cy, x, y] = v as [number, number, number, number];
      const from = at;
      for (let n = 1; n <= 8; n++) {
        const t = n / 8;
        const mix = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
        put('L', mix(from[0], cx, x), mix(from[1], cy, y));
      }
      at = [x, y];
    }
  }
  return out;
};

/** A full sheet as one SVG file, every path of the drawing through the pen's wobble. */
export const sheet = (under: string, drawing: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${under}`
  + `<g stroke-linejoin="round" stroke-linecap="round">${drawing.replace(/ d="([^"]*)"/g, (_, d: string) => ` d="${bend(d)}"`)}</g></svg>`;

/** Squared paper: white with a 2 px rule every 32 px. */
export const squaredPaper = (paper: string) => {
  let d = '';
  for (let x = 0; x <= W; x += 32) d += `M${x} 0V${H}`;
  for (let y = 0; y <= H; y += 32) d += `M0 ${y}H${W}`;
  return `<rect width="${W}" height="${H}" fill="${paper}"/><path d="${d}" fill="none" stroke="${GRID_LINE}" stroke-width="2"/>`;
};
