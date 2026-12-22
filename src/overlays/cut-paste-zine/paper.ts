/**
 * Cut and Paste Zine materials: sheets cut with scissors or torn by hand, and what holds them
 * together. Each takes its height above the table, which alone gives the shadow.
 */
import {clamp, f1, noise1, path, poly, rect, SHADOW, type Area, type Point, type Sketch} from './context';

export const PAPER = {
  table: '#1F4F43', line: '#BFE3D1', white: '#F4F3EF', grey: '#C9C8C5', news: '#DAD8D2', pink: '#F3A6BC', blue: '#A8CFE7', lime: '#CBF03E',
} as const;
export const TONER = '#1B191A';
/** The white inside of the paper, which a tear shows. */
export const CORE = '#F8F7F3';

/** Top, right, bottom and left of a plain sheet, or one per side of its own polygon: 0 is cut, anything else is torn and is the px of white core it shows. */
export type Sides = readonly number[];
export type Silhouette = {d: string; points: readonly Point[]};

/**
 * The outline of a sheet with torn sides. The polygon goes clockwise. A tear has two scales, a slow
 * wander and the fray, and three edges: the printed ply (face), the thinned ply (half) and the outer
 * limit of the fibre (core).
 */
const outline = (sketch: Sketch, points: readonly Point[], sides: Sides, wild: number) => {
  const slow = noise1(sketch, 74), mid = noise1(sketch, 19), fray = noise1(sketch, 5), wide = noise1(sketch, 43), wide2 = noise1(sketch, 12);
  const face: Point[] = [], half: Point[] = [], core: Point[] = [], hairs: string[] = [];
  let run = sketch.between(0, 900);
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / length, uy = (q[1] - p[1]) / length, nx = uy, ny = -ux, width = sides[i];
    if (!width) {
      for (const list of [face, half, core]) list.push(p);
      run += length;
      return;
    }
    const before = !sides[(i + points.length - 1) % points.length], after = !sides[(i + 1) % points.length];
    for (let t = 0; t < length; t += sketch.between(1.8, 4.2)) {
      const ease = Math.min(before ? t / 9 : 1, after ? (length - t) / 9 : 1, 1), s = run + t;
      const wander = (slow(s) * 5.2 + mid(s) * 2.6 + fray(s) * 0.8) * wild * ease;
      const white = clamp(0.42 + wide(s) * 0.75 + wide2(s) * 0.28, 0, 1) * width;
      const put = (list: Point[], out: number) => { list.push([p[0] + ux * t + nx * out, p[1] + uy * t + ny * out]); };
      put(face, wander - width * 0.35);
      put(half, wander - width * 0.35 + white * sketch.between(0.25, 0.55));
      put(core, wander - width * 0.35 + white + sketch.between(-0.45, 0.6));
      if (white > 2 && sketch.random() < 0.16) {
        const end = core[core.length - 1], hair = sketch.between(1, 1 + 3.6 * sketch.random()), lean = sketch.between(-0.9, 0.9);
        hairs.push(`M${f1(end[0] - nx)} ${f1(end[1] - ny)}l${f1((nx + ux * lean) * hair)} ${f1((ny + uy * lean) * hair)}`);
      }
    }
    run += length;
  });
  return {face: poly(face), half: poly(half), core: poly(core), points: core, hairs: hairs.join('')};
};

/** A fold line: a worn white edge with its soft shade beside it. */
export const crease = (sketch: Sketch, x1: number, y1: number, x2: number, y2: number, k = 1) => {
  const line = (shift: number) => `M${f1(x1 + shift)} ${f1(y1 + shift)}L${f1(x2 + shift)} ${f1(y2 + shift)}`;
  const dashes = `${f1(sketch.between(20, 60))} 1.5 ${f1(sketch.between(6, 18))} 3 ${f1(sketch.between(50, 110))} 2`;
  return `<g fill="none"><path d="${line(0)}" stroke="#fff" stroke-width="1.1" stroke-dasharray="${dashes}" opacity="${0.42 * k}"/>` +
    `<path d="${line(4)}" stroke="${SHADOW}" stroke-width="8" opacity="${0.045 * k}"/>` +
    `<path d="${line(1.4)}" stroke="${SHADOW}" stroke-width="2.2" opacity="${0.13 * k}"/></g>`;
};

export type SheetLook = {
  /** Its own polygon, clockwise, instead of the w × h rectangle. */
  pts?: readonly Point[];
  sides?: Sides;
  /** What is printed on it, clipped to the printed ply. */
  inner?: string;
  /** Px of the top right corner folded over, and the colour of its back. */
  fold?: number;
  back?: string;
  /** Fold lines, over the print. */
  folds?: string;
  /** How far a tear wanders. */
  wild?: number;
  /** Px a hand misses each corner by. */
  err?: number;
  grain?: number;
  /** The calm grain, without flecks, for a sheet that carries text. */
  calm?: boolean;
  /** Strength of the light across the sheet, 1 by default. */
  light?: number;
  /** Draws no shadow and hands the outline over: a sheet that falls gets its shadow from its pose. */
  bare?: (silhouette: Silhouette) => void;
};
export type SheetOptions = SheetLook & {w: number; h: number; fill: string; height?: number};

/** What every material is made of: a sheet with its shadow, its torn edges, its print, the light across it and the grain. */
export const sheet = (sketch: Sketch, options: SheetOptions) => {
  const {w, h, fill, height = 6, inner = '', fold = 0, folds = '', wild = 1, err = 2.2, grain = 1, light = 1, bare} = options;
  const texture = options.calm ? 'url(#calm)' : 'url(#grain)', lit = light && light !== 1 ? `opacity="${light}"` : '', big = Math.min(w, h) > 150;
  const miss = () => sketch.between(-err, err);
  const points: readonly Point[] = options.pts ?? (fold
    ? [[miss(), miss()], [w - fold, 0], [w, fold * 0.86], [w + miss(), h + miss()], [miss(), h + miss()]]
    : [[miss(), miss()], [w + miss(), miss()], [w + miss(), h + miss()], [miss(), h + miss()]]);
  const sides = options.sides ?? points.map(() => 0);
  const finish = (id: string) => sketch.use(id, 'url(#light)', lit) + (grain ? sketch.use(id, texture, `opacity="${grain}"`) : '');
  let drawn = '';
  if (!sides.some((width) => width > 0)) {
    const id = sketch.def(poly(points));
    bare?.({d: poly(points), points});
    drawn += (bare ? '' : sketch.shadow(id, height, big)) + sketch.use(id, fill) + sketch.clip(id, inner + folds) + finish(id);
    drawn += `<use href="#${id}" fill="none" stroke="url(#edge)" stroke-width="1.1"/>`;
  } else {
    const edges = outline(sketch, points, sides, wild), face = sketch.def(edges.face), half = sketch.def(edges.half), core = sketch.def(edges.core);
    bare?.({d: edges.core, points: edges.points});
    drawn += (bare ? '' : sketch.shadow(core, height, big)) +
      path(edges.hairs, 'none', `stroke="${CORE}" stroke-width=".7" stroke-linecap="round" opacity=".9"`) + sketch.use(core, CORE) + sketch.use(core, 'url(#fibre)');
    drawn += sketch.use(half, fill, 'opacity=".34"') + `<use href="#${face}" fill="none" stroke="${SHADOW}" stroke-width="1.8" opacity=".2"/>` +
      sketch.use(face, fill) + sketch.clip(face, inner + folds) + finish(face);
  }
  if (fold) {
    const id = sketch.def(poly([[w - fold, 0], [w, fold * 0.86], [w - fold * 0.93, fold * 0.9]]));
    drawn += sketch.shadow(id, 4) + sketch.use(id, options.back || fill) + sketch.use(id, 'url(#flap)') + sketch.use(id, 'url(#grain)') +
      crease(sketch, w - fold, 0, w, fold * 0.86, 0.8);
  }
  return drawn;
};
/** The look of a sheet that lies on nothing, in a file with no room for its shadow. */
export const unshaded = (flat: boolean): SheetLook => (flat ? {bare: () => undefined} : {});
/** A sheet cut with scissors. */
export const paper = (sketch: Sketch, w: number, h: number, fill: string, height: number, look: SheetLook = {}) => sheet(sketch, {w, h, fill, height, ...look});
/** A sheet torn on every side. */
export const torn = (sketch: Sketch, w: number, h: number, fill: string, height: number, look: SheetLook = {}) =>
  sheet(sketch, {w, h, fill, height, sides: [5, 12, 9, 3], ...look});

/** The shadow an opening's edge throws on what lies below, clipped to the opening. */
const castInside = (sketch: Sketch, id: string, ring: string, height: number, under = '') =>
  sketch.clip(id, under + path(ring, SHADOW, `fill-rule="evenodd" ${sketch.cast(height, true)}`));

/**
 * A piece pulled off a sheet, down to the one below. guide: a loose closed polygon, clockwise. under:
 * the print of the lower sheet, in the same coordinates. dir: where the tear was pulled to, which
 * leaves the wider core there.
 */
export const rip = (
  sketch: Sketch, guide: readonly Point[], under: string, height: number,
  {width = 13, dir = [0.8, 0.6], wild = 1}: {width?: number; dir?: Point; wild?: number} = {},
) => {
  const slow = noise1(sketch, 38), fine = noise1(sketch, 9), fray = noise1(sketch, 3.4), wide = noise1(sketch, 26), n = guide.length;
  const outer: Point[] = [], half: Point[] = [], inner: Point[] = [];
  let run = sketch.between(0, 500), left = 1e9, top = 1e9, right = -1e9, bottom = -1e9;
  const sharp = (i: number) => {
    const p = guide[(i + n - 1) % n], c = guide[i], q = guide[(i + 1) % n], ax = p[0] - c[0], ay = p[1] - c[1], bx = q[0] - c[0], by = q[1] - c[1];
    return (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) > 0.2;
  };
  for (let i = 0; i < n; i++) {
    const a = guide[i], b = guide[(i + 1) % n], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length, nx = uy, ny = -ux;
    for (let t = 0; t < length; t += sketch.between(1.6, 3.8)) {
      const tip = Math.min(sharp(i) ? clamp(t / 34, 0.04) : 1, sharp((i + 1) % n) ? clamp((length - t) / 34, 0.04) : 1), s = run + t;
      const wander = (slow(s) * 6 + fine(s) * 2.4 + fray(s) * 1.1) * wild * tip, x = a[0] + ux * t + nx * wander, y = a[1] + uy * t + ny * wander;
      const pull = 0.16 + 0.84 * clamp(nx * dir[0] + ny * dir[1]);
      const white = Math.max(0.4, width * pull * clamp(0.75 + wide(s) * 0.7, 0.05, 1.2)) * tip;
      const thin = white * sketch.between(0.3, 0.6), end = white + sketch.between(-0.8, 0.8);
      outer.push([x, y]);
      half.push([x - nx * thin, y - ny * thin]);
      inner.push([x - nx * end, y - ny * end]);
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    run += length;
  }
  const edge = sketch.def(poly(outer)), ply = sketch.def(poly(half)), opening = sketch.def(poly(inner)), m = 60;
  const ring = `M${f1(left - m)} ${f1(top - m)}H${f1(right + m)}V${f1(bottom + m)}H${f1(left - m)}z` + poly(inner);
  return sketch.use(edge, CORE) + sketch.use(edge, 'url(#fibre)') + `<use href="#${edge}" fill="none" stroke="${SHADOW}" stroke-width="1" opacity=".22"/>` +
    sketch.use(ply, '#fff', 'opacity=".5"') + castInside(sketch, opening, ring, height, under);
};

/**
 * The knife cut round a window in a frame's sheet, a little larger than the window, so the card below
 * shows as a line between the print and the picture. What falls in the window itself is cut away later.
 */
export const knife = (sketch: Sketch, points: readonly Point[], card: string, height: number) => {
  const id = sketch.def(poly(points)), reach = Math.max(1500, ...points.map(([x, y]) => Math.ceil(Math.max(x, y)) + 60));
  return sketch.use(id, card) + sketch.use(id, 'url(#grain)') + castInside(sketch, id, `M-99 -99H${reach}V${reach}H-99z` + poly(points), height) +
    `<use href="#${id}" fill="none" stroke="${CORE}" stroke-width="1.2" opacity=".9"/>`;
};
/** The same cut for a straight window, by its gaps (top, right, bottom, left) in px: the grid's frames use it. */
export const opening = (sketch: Sketch, {x, y, width: w, height: h}: Area, gaps: readonly [number, number, number, number], card: string, height: number) => {
  const [top, right, bottom, left] = gaps, miss = () => sketch.between(-0.8, 0.8);
  const points: Point[] = [
    [x - left + miss(), y - top + miss()], [x + w + right + miss(), y - top + miss()],
    [x + w + right + miss(), y + h + bottom + miss()], [x - left + miss(), y + h + bottom + miss()],
  ];
  const id = sketch.def(poly(points)), ring = `M${x - 60} ${y - 60}H${x + w + 60}V${y + h + 60}H${x - 60}z` + poly(points);
  return sketch.use(id, card) + sketch.use(id, 'url(#grain)') + castInside(sketch, id, ring, height) +
    `<use href="#${id}" fill="none" stroke="${CORE}" stroke-width="1.3" opacity=".9"/>`;
};

/** A circle cut with scissors: n straight snips, clockwise from the top. squash leaves more paper on one side. */
export const around = (sketch: Sketch, cx: number, cy: number, radius: number, n: number, wobble = 0, squash = 0): Point[] =>
  Array.from({length: n}, (_, i) => {
    const t = (i / n) * 2 * Math.PI - Math.PI / 2, reach = radius + sketch.between(-wobble, wobble) + squash * Math.cos(t - 0.7);
    return [cx + reach * Math.cos(t), cy + reach * Math.sin(t)];
  });
/** The path of an area grown by a margin. */
export const areaPath = (area: Area, margin = 0) =>
  `M${area.x - margin} ${area.y - margin}h${area.width + 2 * margin}v${area.height + 2 * margin}h${-area.width - 2 * margin}z`;
/** Distance from a point to an area, 0 inside it. */
export const away = (area: Area, x: number, y: number) =>
  Math.hypot(Math.max(area.x - x, 0, x - area.x - area.width), Math.max(area.y - y, 0, y - area.y - area.height));
/** An area grown by 1 to 13 px, with a wandering edge: toner stops there without leaving a straight line. */
export const ragged = (sketch: Sketch, area: Area, seed: number) => sketch.fixed(seed, () => {
  const slow = noise1(sketch, 31), fray = noise1(sketch, 4), points: Point[] = [];
  const x = area.x, y = area.y, right = area.x + area.width, bottom = area.y + area.height;
  let run = 0;
  for (const [x0, y0, x1, y1] of [[x, y, right, y], [right, y, right, bottom], [right, bottom, x, bottom], [x, bottom, x, y]]) {
    const length = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / length, uy = (y1 - y0) / length;
    for (let d = 0; d < length; d += 2.3) {
      const out = 7 + slow(run + d) * 4.4 + fray(run + d) * 1.5;
      points.push([x0 + ux * d + uy * out, y0 + uy * d - ux * out]);
    }
    run += length;
  }
  return poly(points);
});

/** Clear tape: milky, with two shiny edges and the teeth of the dispenser. */
export const tape = (sketch: Sketch, w: number, h: number, height = 1.5) => {
  const teeth = (x: number, y0: number, y1: number) => {
    const n = 7, points: Point[] = [];
    for (let i = 0; i <= n; i++) points.push([x + (i % 2 ? 2.6 : 0) + sketch.between(-0.5, 0.5), y0 + ((y1 - y0) * i) / n]);
    return points;
  };
  const id = sketch.def(poly([...teeth(w, 0, h), ...teeth(0, h, 0)]));
  let wrinkles = '';
  for (let i = 0; i < w / 26; i++) {
    const x = sketch.between(6, w - 6);
    wrinkles += `M${f1(x)} ${f1(sketch.between(1, h * 0.3))}l${f1(sketch.between(-5, 5))} ${f1(sketch.between(h * 0.3, h * 0.65))}`;
  }
  return sketch.shadow(id, height) + sketch.use(id, '#EDEFEA', 'opacity=".5"') + sketch.clip(id,
    rect(0, 0, w, h * 0.16, '#fff', 'opacity=".42"') + rect(0, h * 0.86, w, h * 0.14, '#fff', 'opacity=".3"') + rect(0, h * 0.5, w, h * 0.22, '#fff', 'opacity=".13"') +
    path(wrinkles, 'none', 'stroke="#fff" stroke-width="1" opacity=".26"') +
    path(wrinkles, 'none', `stroke="${SHADOW}" stroke-width=".7" opacity=".16" transform="translate(1.2 .6)"`)) + sketch.use(id, 'url(#grain)', 'opacity=".5"');
};
/** A strip of tape by its middle and its angle. */
export const tapeAt = (sketch: Sketch, cx: number, cy: number, w: number, degrees: number, h = 28) => {
  const t = (degrees * Math.PI) / 180;
  return sketch.at(cx - (w / 2) * Math.cos(t) + (h / 2) * Math.sin(t), cy - (w / 2) * Math.sin(t) - (h / 2) * Math.cos(t), degrees, () => tape(sketch, w, h));
};
export const staple = (sketch: Sketch, w = 30) => {
  const id = sketch.def(`M0 0q0 -2.6 2.6 -2.6h${w - 5.2}q2.6 0 2.6 2.6q-1.4 1.4 -2.6 .2h${5.2 - w}q-1.4 1 -2.6 -.2z`);
  return `<g fill="${SHADOW}" opacity=".5"><ellipse cx="1" cy=".6" rx="2.6" ry="1.7"/><ellipse cx="${w - 1}" cy=".6" rx="2.6" ry="1.7"/></g>` +
    sketch.shadow(id, 2) + sketch.use(id, '#8F9396') + path(`M2.4 -1.9h${w - 4.8}`, 'none', 'stroke="#F2F5F6" stroke-width="1" stroke-linecap="round"');
};
