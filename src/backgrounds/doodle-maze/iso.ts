// Isometric blocks drawn back to front with a pen: white tops, hatched left faces, flights of steps.
// Ported from the approved direction sheet (D-01). Cells sit on a grid (i, j) with a height.
import {curve, points, segment, shape, type Palette, type Pt} from './pen';

export type StairAxis = 'x' | 'y';
export type Cell = {
  i: number; j: number;
  /** Height of the top (of the foot of the flight, on a stair). */
  h: number;
  /** Height the walls go down to where there is no neighbour. */
  base: number;
  stair?: StairAxis;
  /** Hatching: 2 is the dark left face and a hatched right one. */
  tone?: number;
  gap?: number;
  door?: 'door' | 'win';
  /** A flag on the top, in the marker's colour or the accent. */
  flag?: 'marker' | 'accent';
  /** Under the marker, as the walk is. */
  marked?: boolean;
  ball?: boolean;
};
export type Cells = Map<string, Cell>;
export type View = {x0: number; y0: number; a: number; u: number; line?: number};
type P3 = readonly [number, number, number];

export const cellKey = (i: number, j: number) => `${i},${j}`;
/** Steps in one stair cell, and the height one cell of stair climbs. */
export const STEPS = 4;
export const RISE = 2;

export const project = ({x0, y0, a, u}: View, x: number, y: number, z: number): Pt =>
  [x0 + (x - y) * a, y0 + (x + y) * a / 2 - z * u];

/** Diagonal hatch on a vertical face: s runs along the face, z up; `gap` in cells, continuous between cells. */
const hatch = (view: View, at: (s: number, z: number) => P3, s0: number, s1: number, z0: number, z1: number, gap: number, dir = 1) => {
  const k = view.u / view.a;
  if (z1 <= z0) return '';
  let d = '';
  const from = dir > 0 ? s0 - z1 * k : s0 + z0 * k;
  const to = dir > 0 ? s1 - z0 * k : s1 + z1 * k;
  for (let c = Math.ceil(from / gap) * gap; c < to; c += gap) {
    let zA = z0;
    let zB = z1;
    let sA = c + dir * zA * k;
    let sB = c + dir * zB * k;
    const heightAt = (s: number) => (s - c) / (dir * k);
    if (dir > 0) {
      if (sA < s0) { zA = heightAt(s0); sA = s0; }
      if (sB > s1) { zB = heightAt(s1); sB = s1; }
    } else {
      if (sA > s1) { zA = heightAt(s1); sA = s1; }
      if (sB < s0) { zB = heightAt(s0); sB = s0; }
    }
    if (zB - zA > 0.02) d += segment(project(view, ...at(sA, zA)), project(view, ...at(sB, zB)));
  }
  return d;
};

/** Pole and cloth of a flag, drawn for a cell of `cell` px. */
const FLAG = {pole: 58, reach: 34, drop: 10, hem: 22, cell: 40} as const;
/** The ball's radius in cells, and how far above its foot the centre sits, in radii. */
const BALL = {radius: 0.3, lift: 0.8, sides: 32} as const;

/** Every block of the map as SVG paths, back to front, with the flags and the ball in their places. */
export const drawCells = (cells: Cells, view: View, {ink, marker, accent, paper}: Palette) => {
  const {u, line = 2.6} = view;
  const poly = (list: readonly P3[]) => `${points(list.map((p) => project(view, ...p)))}z`;
  const seg = (p: P3, q: P3) => segment(project(view, ...p), project(view, ...q));
  const at = (i: number, j: number) => cells.get(cellKey(i, j));
  const height = (i: number, j: number) => at(i, j)?.h;
  const list = [...cells.values()].sort((p, q) => p.i + p.j - q.i - q.j || p.i - q.i);
  let out = '';
  for (const c of list) {
    const {i, j, h} = c;
    const top = c.marked ? marker : paper;
    const gap = c.gap ?? 0.17;
    const tone = c.tone ?? 0;
    // The same level next door: no line between the two tops.
    const flush = (p: number, q: number) => {
      const other = at(p, q);
      return other !== undefined && !other.stair && !c.stair && other.h === h;
    };
    const hx = height(i + 1, j) ?? c.base;
    const hy = height(i, j + 1) ?? c.base;
    const walls = () => {
      let l = '';
      if (hx < h) {
        out += shape(poly([[i + 1, j, h], [i + 1, j + 1, h], [i + 1, j + 1, hx], [i + 1, j, hx]]), paper, paper, 1);
        if (tone > 1) out += shape(hatch(view, (t, z) => [i + 1, t, z], j, j + 1, hx, h, gap * 1.7, -1), 'none', ink, line * 0.5);
        if (!(flush(i, j - 1) && (height(i + 1, j - 1) ?? 0) === hx)) l += seg([i + 1, j, h], [i + 1, j, hx]);
        if (!(flush(i, j + 1) && (height(i + 1, j + 1) ?? 0) === hx)) l += seg([i + 1, j + 1, h], [i + 1, j + 1, hx]);
        l += seg([i + 1, j, hx], [i + 1, j + 1, hx]);
      }
      if (hy < h) {
        out += shape(poly([[i, j + 1, h], [i + 1, j + 1, h], [i + 1, j + 1, hy], [i, j + 1, hy]]), paper, paper, 1);
        out += shape(hatch(view, (t, z) => [t, j + 1, z], i, i + 1, hy, h, tone === 2 ? gap * 0.6 : gap), 'none', ink, line * (tone === 2 ? 0.8 : 0.62));
        if (!(flush(i - 1, j) && (height(i - 1, j + 1) ?? 0) === hy)) l += seg([i, j + 1, h], [i, j + 1, hy]);
        if (!(flush(i + 1, j) && (height(i + 1, j + 1) ?? 0) === hy)) l += seg([i + 1, j + 1, h], [i + 1, j + 1, hy]);
        l += seg([i, j + 1, hy], [i + 1, j + 1, hy]);
      }
      return l;
    };
    if (c.stair) {
      const alongX = c.stair === 'x';
      const low = walls(); // draws the faces first: never inline in the += below
      out += shape(low, 'none', ink, line);
      let edges = '';
      for (let k = 0; k < STEPS; k++) { // k = 0 is the back, highest step
        const near = k / STEPS;
        const far = (k + 1) / STEPS;
        const z = h + RISE * (STEPS - k) / STEPS;
        const below = z - RISE / STEPS;
        const q = (s: number, t: number, zz: number): P3 => (alongX ? [i + s, j + t, zz] : [i + t, j + s, zz]);
        out += shape(poly([q(near, 0, z), q(far, 0, z), q(far, 1, z), q(near, 1, z)]), top, ink, line * 0.8);
        out += shape(poly([q(far, 0, z), q(far, 1, z), q(far, 1, below), q(far, 0, below)]), paper, ink, line * 0.8);
        if (!alongX) out += shape(hatch(view, (t, zz) => q(far, t, zz), 0, 1, below, z, gap * 0.8), 'none', ink, line * 0.5);
        const foot = (alongX ? height(i, j + 1) : height(i + 1, j)) ?? c.base;
        if (foot < z) {
          out += shape(poly([q(near, 1, z), q(far, 1, z), q(far, 1, foot), q(near, 1, foot)]), paper, paper, 1);
          if (alongX) out += shape(hatch(view, (t, zz) => q(t, 1, zz), near, far, foot, z, gap), 'none', ink, line * 0.55);
          edges += seg(q(near, 1, z), q(far, 1, z)) + seg(q(far, 1, z), q(far, 1, Math.max(below, foot)));
        }
      }
      out += shape(edges, 'none', ink, line);
      continue;
    }
    let l = '';
    out += shape(poly([[i, j, h], [i + 1, j, h], [i + 1, j + 1, h], [i, j + 1, h]]), top, top, 1);
    if (!flush(i, j - 1)) l += seg([i, j, h], [i + 1, j, h]);
    if (!flush(i - 1, j)) l += seg([i, j, h], [i, j + 1, h]);
    if (!flush(i + 1, j)) l += seg([i + 1, j, h], [i + 1, j + 1, h]);
    if (!flush(i, j + 1)) l += seg([i, j + 1, h], [i + 1, j + 1, h]);
    l += walls();
    out += shape(l, 'none', ink, line);
    if (c.door && h - hx >= 2) {
      const foot = c.door === 'win' ? 0.9 : 0;
      const q = (t: number, zz: number) => project(view, i + 1, j + t, hx + zz);
      const [a, b, d, e] = [q(0.28, foot), q(0.28, foot + 1.1), q(0.72, foot + 1.1), q(0.72, foot)];
      out += shape(`${points([a, b])}${curve([(b[0] + d[0]) / 2, (b[1] + d[1]) / 2 - u * 0.7], d)}L${points([e]).slice(1)}z`, ink, ink, line * 0.7);
    }
    if (c.flag) {
      const [x, y] = project(view, i + 0.5, j + 0.5, h);
      const k = view.a / FLAG.cell;
      out += shape(segment([x, y], [x, y - FLAG.pole * k]), 'none', ink, line);
      out += shape(`${points([[x, y - FLAG.pole * k], [x + FLAG.reach * k, y - (FLAG.pole - FLAG.drop) * k], [x, y - (FLAG.pole - FLAG.hem) * k]])}z`,
        c.flag === 'marker' ? marker : accent, ink, line);
    }
    if (c.ball) {
      const [x, y] = project(view, i + 0.5, j + 0.5, h);
      const r = view.a * BALL.radius;
      const rim = Array.from({length: BALL.sides}, (_, n): Pt => {
        const angle = 2 * Math.PI * n / BALL.sides;
        return [x + r * Math.cos(angle), y - r * BALL.lift + r * Math.sin(angle)];
      });
      out += shape(`${points(rim)}z`, accent, ink, line);
    }
  }
  return out;
};
