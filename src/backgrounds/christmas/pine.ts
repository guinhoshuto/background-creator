import {createSeededRandom} from '../../loop';

/**
 * The rounded pine boughs, built once at module load. Nothing here depends on the frame or on
 * the user's seed: a fixed PRNG lays the branchlets out, so every render draws the same
 * boughs and the scene only rotates them about their roots.
 */

export type Point = readonly [number, number];
type Cubic = readonly [Point, Point, Point, Point];

/** A bough's spine in art coordinates: a cubic, with the needle length at its base and at its tip. */
export type Spine = {readonly points: Cubic; readonly base: number; readonly tip: number};

export type PineCone = {x: number; y: number; rotation: number; length: number; width: number};
export type PineHolly = {x: number; y: number};

export type PineArt = {
  back: string;
  mid: string;
  front: string;
  /** Bézier control points bounding every filled path, in art coordinates. */
  tips: readonly Point[];
  cones: readonly PineCone[];
  holly: readonly PineHolly[];
  /** The outermost points of the drawing (foliage path controls, cone and holly boxes), for the edge-band test. */
  extent: readonly Point[];
};

const spine = (points: Cubic, base: number, tip: number): Spine => ({points, base, tip});

export const UPPER_SPINES: readonly Spine[] = [
  spine([[-30, 10], [120, 40], [280, 30], [440, 58]], 34, 20),
  spine([[-30, -10], [90, 80], [200, 140], [318, 196]], 36, 22),
  spine([[-20, 20], [40, 130], [100, 220], [150, 300]], 32, 20),
  spine([[-30, 40], [10, 160], [20, 260], [30, 340]], 30, 18),
  spine([[40, -20], [120, 20], [190, 60], [236, 110]], 26, 18),
];

export const LOWER_SPINES: readonly Spine[] = [
  spine([[-40, 1090], [120, 1060], [300, 1070], [470, 1030]], 34, 20),
  spine([[-40, 1110], [60, 1020], [180, 960], [300, 900]], 34, 20),
  spine([[-30, 1100], [0, 1000], [20, 900], [40, 800]], 30, 18),
  spine([[60, 1100], [140, 1030], [200, 1000], [250, 990]], 26, 18),
];

/**
 * Shorter secondary spines in the wedges between the lower spines (about −19° and −54°, where the
 * main ones run at −7°, −32° and −77°). They lay only back and mid needles, so the lower corners
 * gain mass without more bright needles or frost.
 */
export const LOWER_FILLERS: readonly Spine[] = [
  spine([[-30, 1100], [100, 1050], [240, 1010], [370, 975]], 30, 18),
  spine([[-34, 1104], [30, 1010], [100, 920], [160, 840]], 30, 18),
];

const cubicPoint = ([p0, p1, p2, p3]: Cubic, t: number): [number, number] => {
  const s = 1 - t;
  const a = s * s * s;
  const b = 3 * s * s * t;
  const c = 3 * s * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
};

/** The unit tangent of a cubic at t. */
const cubicTangent = ([p0, p1, p2, p3]: Cubic, t: number): [number, number] => {
  const s = 1 - t;
  const a = 3 * s * s;
  const b = 6 * s * t;
  const c = 3 * t * t;
  const x = a * (p1[0] - p0[0]) + b * (p2[0] - p1[0]) + c * (p3[0] - p2[0]);
  const y = a * (p1[1] - p0[1]) + b * (p2[1] - p1[1]) + c * (p3[1] - p2[1]);
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
};

/** The point of a spine at the curve parameter u (0 at the root, 1 at the tip), in art coordinates. */
export const spinePoint = (bough: Spine, u: number): [number, number] => cubicPoint(bough.points, u);

const ARC_STEPS = 64;

/** Walks a cubic by arc length: a 64-step table maps a distance along the curve to its parameter. */
const arcWalker = (curve: Cubic) => {
  const lengths = [0];
  let previous = cubicPoint(curve, 0);
  for (let i = 1; i <= ARC_STEPS; i++) {
    const point = cubicPoint(curve, i / ARC_STEPS);
    lengths.push(lengths[i - 1]! + Math.hypot(point[0] - previous[0], point[1] - previous[1]));
    previous = point;
  }
  const total = lengths[ARC_STEPS]!;
  const parameterAt = (distance: number) => {
    const s = Math.min(total, Math.max(0, distance));
    let i = 0;
    while (i < ARC_STEPS - 1 && lengths[i + 1]! < s) i++;
    const span = lengths[i + 1]! - lengths[i]!;
    return (i + (span > 0 ? (s - lengths[i]!) / span : 0)) / ARC_STEPS;
  };
  return {total, parameterAt};
};

/** Path coordinates keep one decimal: plenty for needles, and the static paths stay compact. */
export const fmt = (value: number) => (Math.round(value * 10) / 10).toString();

const formatPoint = ([x, y]: Point) => `${fmt(x)} ${fmt(y)}`;
const DEG = Math.PI / 180;

const rotate = ([x, y]: Point, degrees: number): [number, number] => {
  const a = degrees * DEG;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

const along = (curve: Cubic, u: number, offset: number): Point => {
  const [x, y] = cubicPoint(curve, u);
  const [tx, ty] = cubicTangent(curve, u);
  return [x - ty * offset, y + tx * offset];
};

type Frond = Spine & {understory?: true};

/** Curved, overlapping branchlets on staggered sides of the hidden corner branches. */
const cornerFronds = (guides: readonly Spine[], between: (a: number, b: number) => number): Frond[] =>
  guides.flatMap((guide) => {
    const walker = arcWalker(guide.points);
    const fronds: Frond[] = [];
    let side = between(0, 1) > 0.5 ? 1 : -1;
    for (let distance = between(1, 13); distance < walker.total; distance += between(9, 15)) {
      const u = distance / walker.total;
      const t = walker.parameterAt(distance);
      // Short, low branchlets overlap along the guide, joining the roots of the brighter ones.
      const corePoint = (offset: number) => spinePoint(guide, walker.parameterAt(distance + offset));
      const coreWidth = 15 - u * 5;
      fronds.push({points: [corePoint(-20), corePoint(-8), corePoint(7), corePoint(24)], base: coreWidth,
        tip: coreWidth * 0.7, understory: true});
      const [x, y] = along(guide.points, t, side * between(-6, 8));
      const [dx, dy] = rotate(cubicTangent(guide.points, t), side * between(16, 63));
      const length = (52 - 24 * u) * between(0.8, 1.15);
      const bend = side * between(3, 10);
      const end = (part: number): Point => [
        x + length * dx * part - dy * bend * part ** 2,
        y + length * dy * part + dx * bend * part ** 2,
      ];
      const halfWidth = between(9, 15) * (1 - 0.34 * u);
      fronds.push({points: [[x, y], end(1 / 3), end(2 / 3), end(1)], base: halfWidth, tip: halfWidth * 0.67});
      side *= -1;
    }
    return fronds;
  });

/**
 * A branchlet has a rounded core, with curved needle shapes across it and just beyond the edge.
 * A filled core joins adjacent branchlets at thumbnail size. Staggered lengths and centres break
 * up the parallel pairs, and different greens keep the canopy readable after downsampling.
 */
const drawFrond = (frond: Frond, between: (a: number, b: number) => number) => {
  const {points, base, tip} = frond;
  const controls: Point[] = [];
  const path = (start: Point, rest: Point[]) => {
    controls.push(start, ...rest);
    return `M${formatPoint(start)}C${rest.map(formatPoint).join(' ')}Z`;
  };
  const core = (width: number, offset: number) => {
    const p = (u: number, across: number) => along(points, u, (across * width + offset) * base);
    return path(p(0, 0), [
      p(0.12, -0.57), p(0.31, -0.93), p(0.57, -0.71),
      p(0.83, -0.54), p(1, -0.26), p(1, 0),
      p(1, 0.26), p(0.80, 0.58), p(0.55, 0.77),
      p(0.30, 0.94), p(0.11, 0.47), p(0, 0),
    ]);
  };
  const back = core(1.23, 0);
  if (frond.understory) return {back, mid: [], front: [], controls};
  const mid = [core(between(0.58, 0.86), between(-0.15, 0.18))];
  const front: string[] = [];
  for (const side of [-1, 1]) {
    for (let index = 0; index < 9; index++) {
      const u = 0.08 + 0.087 * index + between(-0.043, 0.053);
      const span = between(0.12, 0.24);
      const width = base + (tip - base) * u;
      const rim = side * width * between(0.52, 1.08);
      const startOffset = side * width * between(-0.19, 0.30);
      const plump = side * between(1.1, 2.7);
      const p = (t: number, offset: number) => along(points, Math.min(1, u + span * t), offset);
      const start = p(0, startOffset);
      const sweep: Point[] = [
        p(0.28, rim * 0.24 + plump), p(0.83, rim * 0.81 + plump), p(1, rim),
        p(1, rim - plump), p(0.43, rim * 0.39 - plump), start,
      ];
      // Match the core’s winding on both sides, so overlapping silhouettes add to each other.
      const needle = path(start, side < 0 ? sweep : [...sweep.slice(0, -1).reverse(), start]);
      (between(0, 1) > 0.59 ? front : mid).push(needle);
    }
  }
  return {back, mid, front, controls};
};

/** Corner guides retain all existing ornament anchors. Swag guides are already short fronds. */
export const buildPine = (guides: readonly Spine[], random: () => number, corner?: 'upper' | 'lower') => {
  const between = (a: number, b: number) => a + random() * (b - a);
  const fronds = corner ? cornerFronds(guides, between) : guides;
  const layers = {back: [] as string[], mid: [] as string[], front: [] as string[]};
  const tips: Point[] = [];
  for (const frond of fronds) {
    const art = drawFrond(frond, between);
    // Keep the whole convex hull of each path within the edge bands, leaving room for the corner
    // rotation and the displaced shadow. Skip whole fronds, so their ends stay rounded.
    const inTop = art.controls.every(([, y]) => y <= (corner ? 155 : 162));
    const inSide = corner && art.controls.every(([x]) => x <= 345);
    const inBottom = corner === 'lower' && art.controls.every(([, y]) => y >= 924);
    if (!inTop && !inSide && !inBottom) continue;
    layers.back.push(art.back, ...art.mid, ...art.front);
    layers.mid.push(...art.mid);
    layers.front.push(...art.front);
    tips.push(...art.controls);
  }
  return {
    back: layers.back.join(''),
    mid: layers.mid.join(''),
    front: layers.front.join(''),
    tips,
  };
};

/** The four corners of a box (±halfWidth, ±halfLength) turned by `rotation` about (x, y). */
const boxCorners = (x: number, y: number, halfWidth: number, halfLength: number, rotation: number): Point[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const [dx, dy] = rotate([sx! * halfWidth, sy! * halfLength], rotation);
    return [x + dx, y + dy];
  });

const withOrnaments = (
  pine: ReturnType<typeof buildPine>,
  cones: readonly PineCone[],
  holly: readonly PineHolly[],
): PineArt => ({
  ...pine,
  cones,
  holly,
  extent: [
    ...pine.tips,
    ...cones.flatMap((cone) => boxCorners(cone.x, cone.y, cone.width / 2, cone.length / 2, cone.rotation)),
    ...holly.flatMap((sprig) => boxCorners(sprig.x, sprig.y, 46, 46, 0)),
  ],
});

/** Filler guides sit between the main corner branches, clear of the attached ornaments. */
const UPPER_FILLERS: readonly Spine[] = [
  spine([[-28, -22], [92, 3], [238, 56], [371, 115]], 25, 16),
  spine([[-22, -10], [50, 46], [155, 162], [245, 231]], 25, 16),
  spine([[-30, 5], [22, 110], [49, 237], [90, 317]], 25, 16),
];

export const PINE_UPPER: PineArt = withOrnaments(
  buildPine([...UPPER_SPINES, ...UPPER_FILLERS], createSeededRandom(1712), 'upper'),
  [{x: 182, y: 42, rotation: 16, length: 64, width: 34}, {x: 42, y: 128, rotation: -8, length: 52, width: 28}],
  [{x: 338, y: 58}],
);

export const PINE_LOWER: PineArt = withOrnaments(
  buildPine([...LOWER_SPINES, ...LOWER_FILLERS], createSeededRandom(1812), 'lower'),
  [{x: 196, y: 1034, rotation: -25, length: 60, width: 32}],
  [{x: 400, y: 1040}],
);
