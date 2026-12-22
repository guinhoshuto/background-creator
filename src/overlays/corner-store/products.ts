/**
 * Corner Store products: every shape is code; no lettering, no real brand. A product stands on (0, 0),
 * its bottom centre, in local units, and is placed with `placeProduct` (by its base) or `placeCentred`
 * (by its middle). Also here: the emblems, and the shelves that repeat the products.
 *
 * Everything returns SVG text and is drawn inside `keepArt` (ink.ts). Only the bowl's noodles, `shelf`
 * and `shelfBoard` draw random numbers, from the stream the caller seeded.
 */
import {
  BLUE, BLUE_DARK, CREAM, CREAM_DARK, GREEN, ICE, ORANGE, ORANGE_DARK, RED, YELLOW, YELLOW_DARK, YELLOW_LIGHT,
  atScale, ballTone, checker, circle, circlePath, clip, cylinderTone, ellipse, group, halftone, linearTone, misprint, outline, path, pick,
  rand, rect, silhouette, smooth, starPath, type Tone,
} from './ink';

// ---- emblems: centred, `r` is the radius and `width` the contour

const TAU = Math.PI * 2;
/** Emblems drawn at radius 50, scaled to `r` with the contour kept at `width`. */
const emblem50 = (r: number, angle: number, body: string) => group(0, 0, angle, r / 50, body);

export const citrus = (r: number, width: number, color = ORANGE) => {
  let s = circle(0, 0, r, color, outline(BLUE, width)) + circle(0, 0, r * 0.84, CREAM);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.12, b = a + Math.PI / 4 - 0.24, middle = (a + b) / 2, rim = r * 0.76, core = r * 0.13;
    s += path(`M${Math.cos(middle) * core} ${Math.sin(middle) * core}L${Math.cos(a) * rim} ${Math.sin(a) * rim}`
      + `A${rim} ${rim} 0 0 1 ${Math.cos(b) * rim} ${Math.sin(b) * rim}z`, color, color, r * 0.05);
  }
  return s;
};
export const chili = (r: number, width: number) => {
  const contour = (width * 50) / r;
  return emblem50(r, -28,
    path('M-34 -16q8 -18 26 -12q10 32 52 34q-40 26 -66 6q-14 -12 -12 -28z', RED, BLUE, contour)
    + path('M-34 -16q-12 -4 -14 -20M-36 -14q12 10 28 -12q-10 -14 -28 12z', GREEN, BLUE, contour)
    + path('M-16 -2q8 14 26 16', 'none', CREAM, 6));
};
export const fish = (r: number, width: number, color = RED) => emblem50(r, 0,
  path('M-44 0q26 -34 62 -12l24 -18q-6 30 0 60l-24 -18q-36 22 -62 -12z', color, BLUE, (width * 50) / r)
  + circle(-22, -6, 5, BLUE_DARK)
  + path('M-6 -16q10 16 0 32M8 -14q8 14 0 28', 'none', CREAM, 4.5));
export const leaf = (r: number, width: number) => emblem50(r, 0,
  path('M0 46q-44 -30 -30 -72q34 2 32 46q8 -34 34 -34q6 40 -36 60z', GREEN, BLUE, (width * 50) / r)
  + path('M-14 -4L2 40L18 4', 'none', CREAM, 4.5));
export const bolt = (r: number, width: number, color = YELLOW) =>
  path('M10 -50L-30 8H-4L-14 50L32 -12H6L22 -50z', color, BLUE, (width * 50) / r, `transform="scale(${r / 50})"`);
export const burst = (r: number, width: number, color = YELLOW, points = 14) =>
  path(starPath(points, r * 0.76, r, 0.1), color, BLUE, width);
export const swirl = (r: number, width: number, fill = CREAM, line = RED) => {
  const join = (points: readonly (readonly [number, number])[]) =>
    points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const spiral = Array.from({length: 55}, (_, i) => {
    const angle = (i / 54) * Math.PI * 4.3, z = r * 0.08 + (r * 0.68 * i) / 54;
    return [Math.cos(angle) * z, Math.sin(angle) * z] as const;
  });
  const edge = Array.from({length: 73}, (_, i) => {
    const angle = (i / 72) * TAU, z = r * (1 + 0.07 * Math.cos(angle * 12));
    return [Math.cos(angle) * z, Math.sin(angle) * z] as const;
  });
  return path(`${join(edge)}z`, fill, BLUE, width) + path(join(spiral), 'none', line, r * 0.17);
};

export const EMBLEMS = {citrus, chili, fish, leaf, bolt, burst, swirl} as const;
export type EmblemName = keyof typeof EMBLEMS;
const emblem = (name: EmblemName, r: number, width: number) => EMBLEMS[name](r, width);

// ---- the products: `w` is the contour in local units

/** The board's option names in brackets. Each product reads only the ones it draws with. */
export type ProductOptions = {
  /** Body colour (a). */
  fill?: string;
  /** Second colour: checks, label, disc or burst (b). */
  accent?: string;
  /** Third colour: the bottle's cap, the ice pop's foot (c). */
  detail?: string;
  /** The can's label band (p). */
  band?: string;
  /** The drawing on the label (em). */
  emblem?: EmblemName;
  /** The bowl's lid, peeled back (lid). */
  lid?: boolean;
  /** The box's height (hh). */
  height?: number;
  /** The orange's and the chip's radius (q). */
  radius?: number;
};
type Draw = (w: number, options: ProductOptions) => string;

const can: Draw = (w, {fill = RED, accent = BLUE, band = CREAM, emblem: name = 'citrus'}) => {
  const body = 'M-62 -178q-2 -10 8 -16q54 -14 108 0q10 6 8 16v158q0 12 -10 18q-52 14 -104 0q-10 -6 -10 -18z';
  const label = 'M-70 -132q70 22 140 0v78q-70 22 -140 0z', round = cylinderTone(0, 62);
  return misprint(body, fill, w,
    halftone(fill, round, -64, -200, 128, 212)
    + checker(-66, -172, 132, 22, 11, band, accent, round)
    + checker(-66, -34, 132, 22, 11, band, accent, round)
    + path(label, band, BLUE, w * 0.8) + clip(label, halftone(band, round, -64, -134, 128, 104)) + path(label, 'none', BLUE, w * 0.8)
    + path('M-50 -146v12M-50 -46v8', 'none', CREAM, 7))
    + group(0, -84, 0, 1, burst(40, w * 0.7, YELLOW, 16) + emblem(name, 26, w * 0.6))
    + path('M-55 -192q55 16 110 0', 'none', BLUE, w * 0.8)
    + ellipse(0, -196, 53, 11, ICE, outline(BLUE, w))
    + ellipse(0, -197, 18, 4, 'none', outline(BLUE, w * 0.7));
};

const shortcan: Draw = (w, {fill = GREEN, accent = YELLOW, emblem: name = 'fish'}) =>
  misprint('M-74 -92q74 16 148 0v82q-74 18 -148 0z', fill, w,
    halftone(fill, cylinderTone(0, 74), -76, -94, 152, 108) + rect(-80, -66, 160, 8, CREAM) + rect(-80, -22, 160, 8, CREAM))
  + ellipse(0, -94, 74, 14, ICE, outline(BLUE, w))
  + ellipse(0, -95, 58, 9, 'none', outline(BLUE, w * 0.6))
  + ellipse(0, -42, 42, 25, accent, outline(BLUE, w * 0.8))
  + group(0, -42, 0, 1, emblem(name, 26, w * 0.6));

const bottle: Draw = (w, {fill = GREEN, accent = YELLOW, detail = RED, emblem: name = 'leaf'}) => {
  const body = 'M-18 -300h36v46q0 26 20 46q12 14 12 34v160q0 14 -14 14h-72q-14 0 -14 -14v-160q0 -20 12 -34q20 -20 20 -46z';
  const label = 'M-50 -150h100v104h-100z';
  return misprint(body, fill, w,
    halftone(fill, (x, y) => cylinderTone(0, y < -240 ? 20 : 50)(x, y), -52, -302, 104, 306) + path('M-36 -182v24M-36 -30v14', 'none', CREAM, 9))
    + path(label, accent, BLUE, w * 0.9) + clip(label, halftone(accent, cylinderTone(0, 50), -50, -150, 100, 106)) + path(label, 'none', BLUE, w * 0.9)
    + rect(-50, -150, 100, 12, CREAM) + rect(-50, -58, 100, 12, CREAM)
    + path('M-50 -138h100M-50 -58h100', 'none', BLUE, w * 0.6)
    + group(0, -98, 0, 1, emblem(name, 30, w * 0.6))
    + misprint('M-23 -326h46v32h-46z', detail, w)
    + path('M-10 -320v20M4 -320v20', 'none', BLUE, w * 0.55);
};

const carton: Draw = (w, {fill = GREEN, accent = RED, emblem: name = 'leaf'}) => {
  const side = 'M42 -168l30 -10l0 164l-30 14z', wave = 'M-70 -74q28 -26 56 0t60 0v90h-116z';
  return path(side, CREAM_DARK, BLUE, w) + clip(side, halftone(CREAM_DARK, () => 0.5, 40, -180, 34, 184))
    + path('M42 -168l-14 -50l22 -4l22 44z', fill, BLUE, w)
    + misprint('M-62 -168h104v168h-104z', CREAM, w,
      halftone(CREAM, linearTone(-10, -120, 42, -60, 0.8), -62, -168, 104, 120)
      + path(wave, fill, BLUE, w * 0.8) + clip(wave, halftone(fill, linearTone(-30, -70, 46, 0), -62, -90, 106, 92))
      + checker(-62, -12, 104, 14, 7, CREAM, accent))
    + misprint('M-62 -168l20 -50h70l14 50z', fill, w, halftone(fill, linearTone(-30, -200, 42, -168), -62, -218, 106, 52))
    + misprint('M-44 -242h74v26h-74z', fill, w)
    + group(-10, -118, 0, 1, emblem(name, 30, w * 0.6));
};

const juice: Draw = (w, {fill = ORANGE, accent = CREAM, emblem: name = 'citrus'}) => {
  const straw = 'M10 -150l18 -56l26 -6';
  return path(straw, 'none', BLUE, w * 2.6) + path(straw, 'none', CREAM, w * 1.1)
    + misprint('M-46 -152h92v152h-92z', fill, w,
      halftone(fill, linearTone(-20, -120, 50, -10), -46, -152, 94, 154) + checker(-46, -22, 92, 24, 12, accent, fill))
    + ellipse(0, -84, 34, 34, accent, outline(BLUE, w * 0.8))
    + group(0, -84, 0, 1, emblem(name, 24, w * 0.6));
};

const box: Draw = (w, {fill = BLUE, accent = YELLOW, emblem: name = 'burst', height: h = 196}) => {
  const flash = `M-70 -${h * 0.42}L70 -${h * 0.62}V20H-70z`;
  return path(`M56 -${h}l26 -14v${h - 6}l-26 20z`, BLUE_DARK, BLUE, w)
    + misprint(`M-64 -${h}h120v${h}h-120z`, fill, w,
      halftone(fill, linearTone(-30, -h * 0.9, 64, -h * 0.4, 0.9), -64, -h, 122, h)
      + path(flash, accent, BLUE, w * 0.8) + clip(flash, halftone(accent, linearTone(-30, -h * 0.4, 60, 0), -64, -h * 0.64, 122, h * 0.64))
      + checker(-64, -20, 120, 24, 10, CREAM, RED))
    + path(`M-64 -${h}l26 -14h120l-26 14z`, CREAM, BLUE, w)
    + group(-4, -h * 0.56, -6, 1, burst(40, w * 0.7, CREAM, 12) + emblem(name === 'burst' ? 'bolt' : name, 26, w * 0.6));
};

const jar: Draw = (w, {fill = ORANGE, accent = RED, emblem: name = 'citrus'}) => {
  const label = 'M-52 -78h104v52h-104z', round = cylinderTone(0, 52);
  return misprint('M-52 -112q0 -14 14 -14h76q14 0 14 14v98q0 14 -14 14h-76q-14 0 -14 -14z', fill, w,
    halftone(fill, round, -52, -126, 104, 128) + path('M-38 -112v18', 'none', CREAM, 8))
    + path(label, CREAM, BLUE, w * 0.8) + clip(label, halftone(CREAM, round, -52, -78, 104, 54)) + path(label, 'none', BLUE, w * 0.8)
    + group(0, -52, 0, 1, emblem(name, 21, w * 0.6))
    + misprint('M-50 -156h100v30h-100z', CREAM, w, checker(-50, -156, 100, 30, 10, CREAM, accent));
};

const onigiri: Draw = (w) =>
  misprint('M-16 -116q16 -18 32 0l48 86q10 26 -16 30h-96q-26 -4 -16 -30z', CREAM, w,
    halftone(CREAM, (x, y) => smooth(0.1, 1, (x * 0.9 + (y + 110) * 0.32) / 78), -66, -124, 132, 128))
  + path('M-27 -58h54v58h-54z', BLUE_DARK, BLUE, w)
  + path('M-18 -48v34M-6 -50v14', 'none', BLUE, 4)
  + circle(0, -84, 9, RED, outline(BLUE, w * 0.7));

const orange: Draw = (w, {radius: r = 56}) => group(0, -r, 0, 1,
  circle(w * 0.7, w * 0.6, r, ORANGE)
  + clip(circlePath(0, 0, r), circle(0, 0, r, ORANGE) + halftone(ORANGE, ballTone(0, 0, r), -r, -r, 2 * r, 2 * r))
  + circle(0, 0, r, 'none', outline(BLUE, w))
  + path(`M2 ${-r + 4}q0 -26 32 -30q0 30 -32 30`, GREEN, BLUE, w * 0.85)
  + path(`M${-r * 0.58} ${-r * 0.26}q10 -22 30 -28`, 'none', CREAM, r * 0.14));

const candy: Draw = (w, {fill = RED, accent = CREAM}) =>
  path('M-34 -22l-34 -18q10 18 0 36zM34 -22l34 -18q-10 18 0 36z', accent, BLUE, w)
  + misprint('M0 -44a34 22 0 1 0 .1 0z', fill, w,
    path('M-20 -46l16 48M2 -46l16 48', 'none', accent, 8) + halftone(fill, ballTone(0, -22, 34, 0.9), -34, -44, 70, 46));

const cake: Draw = (w, {fill = RED}) => {
  const slices = [-52, 0, 52].map((x) => group(x, -50, x * 3, 1,
    circle(0, 0, 29, ORANGE, outline(BLUE, w * 0.8)) + path('M0 0a5 5 0 0 1 8 6a13 13 0 0 1 -20 -4a19 19 0 0 1 28 -16', 'none', CREAM, 6)));
  return path('M-112 -108l-32 -8l6 14l-8 12l8 14l-8 14l8 14l-8 14l8 14l-6 14l32 -8zM112 -108l32 -8l-6 14l8 12l-8 14l8 14l-8 14l8 14l-8 14l6 14l-32 -8z', fill, BLUE, w)
    + misprint('M-112 -104h224v104h-224z', fill, w,
      halftone(fill, linearTone(0, -104, 112, 0), -112, -104, 224, 106) + rect(-120, -14, 240, 8, CREAM) + rect(-120, -100, 240, 8, CREAM))
    + path('M-84 -86h168q14 0 14 14v44q0 14 -14 14h-168q-14 0 -14 -14v-44q0 -14 14 -14z', ICE, BLUE, w * 0.8)
    + slices.join('')
    + path('M-90 -80l22 0', 'none', CREAM, 6);
};

const pop: Draw = (w, {fill = RED, accent = CREAM, detail = ORANGE}) => {
  const round = cylinderTone(0, 56);
  return misprint('M-13 -60h26v52q0 10 -13 10t-13 -10z', CREAM_DARK, w)
    + misprint('M-56 -240q0 -58 56 -58q14 0 24 4q-6 16 6 22q-4 18 14 22q0 14 12 18v174q0 12 -12 12h-88q-12 0 -12 -12z', fill, w,
      halftone(fill, round, -56, -300, 112, 126)
      + rect(-70, -176, 140, 60, accent) + halftone(accent, round, -56, -176, 112, 54)
      + rect(-70, -116, 140, 80, detail) + halftone(detail, round, -56, -116, 112, 72))
    + path('M-28 -236v138M4 -236v138', 'none', BLUE, w * 0.55)
    + path('M-42 -240q2 -26 22 -36', 'none', CREAM, 8);
};

const bag: Draw = (w, {fill = GREEN, accent = CREAM, emblem: name = 'chili'}) =>
  misprint('M-80 -214h160q-14 104 0 214h-160q14 -110 0 -214z', fill, w,
    halftone(fill, (x, y) => Math.max(cylinderTone(0, 82)(x, y), 0.7 * smooth(-60, -14, y)), -82, -216, 164, 218)
    + path('M-60 -168q-6 40 -4 80', 'none', CREAM, 7))
  + path('M-77 -190h154M-77 -24h154', 'none', BLUE, w * 0.8)
  + Array.from({length: 12}, (_, i) => path(`M${-66 + i * 12} -210v16M${-66 + i * 12} -19v15`, 'none', BLUE, w * 0.55)).join('')
  + group(0, -108, 0, 1, burst(56, w * 0.8, accent, 13) + emblem(name, 34, w * 0.7));

const chip: Draw = (w, {radius: r = 60}) => {
  const body = `M${-r} 6q4 ${-r * 0.8} ${r} ${-r * 0.74}q${r} 0 ${r * 1.02} ${r * 0.62}q-6 ${r * 0.72} ${-r * 0.96} ${r * 0.74}q${-r} 4 ${-r * 1.06} ${-r * 0.62}z`;
  const ridges = [-0.62, -0.3, 0.02, 0.34, 0.66].map((k) => path(`M${r * k} ${-r}q${r * 0.22} ${r} 0 ${r * 2}`, 'none', YELLOW_DARK, r * 0.1));
  return misprint(body, YELLOW, w, ridges.join('') + halftone(YELLOW, ballTone(0, 0, r * 0.98), -r, -r, 2 * r, 2 * r))
    + path(`M${-r * 0.7} ${-r * 0.1}q${r * 0.1} ${-r * 0.36} ${r * 0.4} ${-r * 0.42}`, 'none', CREAM, r * 0.1);
};

/** Half a boiled egg, for the bowl; centred. */
const egg = (w: number, r: number) => {
  const white = `M${-r} 0a${r} ${r * 0.72} 0 1 0 ${2 * r} 0a${r} ${r * 0.72} 0 1 0 ${-2 * r} 0z`;
  const yolk = `M${-r * 0.52} 0a${r * 0.56} ${r * 0.42} 0 1 0 ${r * 1.12} 0a${r * 0.56} ${r * 0.42} 0 1 0 ${-r * 1.12} 0z`;
  const whiteTone: Tone = (x, y) => ballTone(0, 0, r)(x, y / 0.72), yolkTone: Tone = (x, y) => ballTone(r * 0.04, 0, r * 0.56)(x, y / 0.75);
  return misprint(white, CREAM, w, halftone(CREAM, whiteTone, -r, -r * 0.72, 2 * r, r * 1.44))
    + ellipse(r * 0.04, 0, r * 0.56, r * 0.42, ORANGE)
    + clip(yolk, halftone(ORANGE, yolkTone, -r * 0.54, -r * 0.44, r * 1.16, r * 0.88))
    + ellipse(r * 0.04, 0, r * 0.56, r * 0.42, 'none', outline(BLUE, w * 0.8))
    + path(`M${-r * 0.3} ${-r * 0.1}q${r * 0.1} ${-r * 0.2} ${r * 0.34} ${-r * 0.2}`, 'none', CREAM, r * 0.1);
};

/** Eleven rows of noodles: a wavy blue shadow, drawn by hand (random), under a regular strand. */
const noodles = () => {
  let s = '';
  for (let i = 0; i < 11; i++) {
    const y = -252 + i * 10.5;
    // The draws come in this order on the approved board: the row's height, then the bends one by one.
    const height = y + rand(-4, 4);
    const bends = Array.from({length: 8}, (_, k) => `q24.5 ${(k % 2 ? 16 : -16) + rand(-3, 3)} 49 ${rand(-2, 2)}`).join('');
    s += path(`M-196 ${height}${bends}`, 'none', BLUE, 13);
    s += path(`M-196 ${y}${Array.from({length: 8}, (_, k) => `q24.5 ${k % 2 ? 16 : -16} 49 0`).join('')}`, 'none', i % 2 ? YELLOW : YELLOW_LIGHT, 8);
  }
  return s;
};

/** The giant: a noodle bowl seen a little from above, its lid peeled back. */
const bowl: Draw = (w, {fill = RED, accent = YELLOW, lid = true}) => {
  const broth = 'M-176 -200a176 52 0 1 0 352 0a176 52 0 1 0 -352 0z';
  const flap = 'M-176 -222q-84 -56 -36 -156q150 -76 322 -14q34 76 -6 118q-150 -44 -280 52z';
  const body = 'M-196 -196q0 64 196 64t196 -64l-34 150q-8 42 -58 46h-208q-50 -4 -58 -46z';
  const band = 'M-200 -128q200 68 400 0v64q-200 60 -400 0z';
  const rim = 'M-190 -200a190 62 0 0 0 380 0l8 6q-6 74 -198 74t-198 -74z';
  const pea = (x: number, y: number, r: number) => group(x, y, 0, 1, circle(0, 0, r, GREEN, outline(BLUE, w * 0.7)) + circle(0, 0, 4, CREAM));
  const teeth = Array.from({length: 15}, (_, i) => {
    const x = -196 + i * 28, y = -96 + 22 * (1 - (x / 200) ** 2);
    return path(`M${x} ${y + 30}l14 -44l14 44z`, RED);
  });
  return (lid
    ? path(flap, CREAM_DARK, BLUE, w)
      + clip(flap, rect(-260, -460, 440, 280, CREAM) + halftone(CREAM, (x, y) => smooth(-370, -215, y - 0.0011 * (x + 30) ** 2 + 18) * 0.95, -250, -450, 400, 260))
      + path(flap, 'none', BLUE, w)
    : '')
    + path('M-190 -200a190 62 0 1 0 380 0a190 62 0 1 0 -380 0z', CREAM, BLUE, w)
    + clip(broth, rect(-190, -262, 380, 130, ORANGE_DARK) + noodles()) + path(broth, 'none', BLUE, w * 0.8)
    + (lid ? path('M58 -318L132 -324L150 -196L76 -186z', BLUE_DARK, BLUE, w) + path('M76 -300l8 88', 'none', BLUE, 7) : '')
    + group(-84, -214, -10, 1, egg(w * 0.9, 62)) + group(20, -196, 8, 1, swirl(44, w * 0.9))
    + pea(-14, -240, 13) + pea(-150, -186, 11) + pea(82, -178, 12)
    + misprint(body, fill, w,
      halftone(fill, cylinderTone(0, 196), -196, -200, 392, 204)
      + path(band, accent, BLUE, w * 0.8) + clip(band, halftone(accent, cylinderTone(0, 190), -196, -130, 392, 104))
      + teeth.join('')
      + path('M-200 -128q200 68 400 0M-200 -64q200 60 400 0', 'none', BLUE, w * 0.8)
      + path('M-172 -140q2 26 6 44', 'none', CREAM, 12))
    + path(rim, CREAM, BLUE, w) + clip(rim, halftone(CREAM, cylinderTone(0, 198), -198, -202, 396, 84)) + path(rim, 'none', BLUE, w)
    + group(-20, -62, 0, 1, burst(56, w * 0.8, CREAM, 14) + chili(36, w * 0.8));
};

const PRODUCTS = {can, shortcan, bottle, carton, juice, box, jar, onigiri, orange, candy, cake, pop, bag, chip, bowl} as const;
export type ProductName = keyof typeof PRODUCTS;
export const PRODUCT_NAMES = Object.keys(PRODUCTS) as ProductName[];

/** A flat shadow under a product, in screen px, down and to the right; YELLOW_DARK without a colour. */
export type ProductShadow = readonly [dx: number, dy: number, color?: string];

/** Stands a product on (x, y). Its contour stays `contour` px wide on screen at any scale. */
export const placeProduct = (
  name: ProductName, x: number, y: number, scale: number, angle = 0, contour = 6, options: ProductOptions = {}, shadow: ProductShadow | null = null,
) => {
  const draw = () => atScale(scale, () => PRODUCTS[name](contour / scale, options));
  const under = shadow ? group(x + shadow[0], y + shadow[1], angle, scale, silhouette(shadow[2] ?? YELLOW_DARK, draw)) : '';
  return under + group(x, y, angle, scale, draw());
};

/** From the base of a product to its middle, in local units, for the ones a piece wears as an ornament. */
const MIDDLE = {candy: 22, orange: 56, can: 104, onigiri: 62, cake: 54} as const;
/** Puts a product's middle on (cx, cy), so `angle` turns it in place. */
export const placeCentred = (
  name: keyof typeof MIDDLE, cx: number, cy: number, scale: number, angle = 0, contour = 5, options: ProductOptions = {}, shadow: ProductShadow | null = [5, 5],
) => {
  const turn = (angle * Math.PI) / 180, middle = MIDDLE[name] * scale;
  return placeProduct(name, cx - Math.sin(turn) * middle, cy + Math.cos(turn) * middle, scale, angle, contour, options, shadow);
};

// ---- the shelves

/** One product a shelf can hold: its scale and the width of its place, at shelf scale 1. */
export type Stock = {name: ProductName; scale: number; width: number; options: ProductOptions};
const stock = (name: ProductName, scale: number, width: number, options: ProductOptions = {}): Stock => ({name, scale, width, options});
export const STOCK: readonly Stock[] = [
  stock('can', 0.74, 96, {fill: RED}),
  stock('can', 0.74, 96, {fill: GREEN, accent: RED, emblem: 'leaf'}),
  stock('can', 0.74, 96, {fill: ORANGE, accent: BLUE, emblem: 'bolt'}),
  stock('bottle', 0.58, 64),
  stock('bottle', 0.58, 64, {fill: ORANGE, accent: CREAM, detail: GREEN, emblem: 'citrus'}),
  stock('bottle', 0.58, 64, {fill: BLUE, accent: YELLOW, detail: CREAM, emblem: 'fish'}),
  stock('carton', 0.72, 104),
  stock('carton', 0.72, 104, {fill: BLUE, accent: GREEN, emblem: 'citrus'}),
  stock('box', 0.8, 122),
  stock('box', 0.76, 116, {fill: GREEN, accent: ORANGE, emblem: 'leaf'}),
  stock('box', 0.7, 108, {fill: RED, accent: CREAM, emblem: 'chili'}),
  stock('jar', 0.92, 102),
  stock('jar', 0.92, 102, {fill: RED, accent: BLUE, emblem: 'chili'}),
  stock('bag', 0.74, 122),
  stock('bag', 0.74, 122, {fill: RED, accent: YELLOW, emblem: 'fish'}),
  stock('bag', 0.74, 122, {fill: BLUE, accent: CREAM, emblem: 'citrus'}),
  stock('juice', 0.86, 86),
  stock('juice', 0.86, 86, {fill: GREEN, accent: YELLOW, emblem: 'leaf'}),
  stock('shortcan', 0.62, 98),
  stock('shortcan', 0.62, 98, {fill: RED, accent: CREAM, emblem: 'chili'}),
];
/** Heights of the shelf products at scale 1, straw and cap included; the short can counts its stack of two. */
const STOCK_HEIGHT: Partial<Record<ProductName, number>> = {can: 208, bottle: 328, carton: 244, box: 212, jar: 158, bag: 216, juice: 214, shortcan: 208};

export type ShelfOptions = {
  scale?: number;
  contour?: number;
  /** Never picks this stock; the picks after it change. Leaves at least two, since no product follows itself. */
  skip?: (stock: Stock) => boolean;
  /** Leaves a facing out of the drawing, but keeps its place and its random draws. Edges in px. */
  hidden?: (left: number, right: number, top: number) => boolean;
};
/** Products standing at `y` from x0 to past x1, one repeated 1 to 3 times as in a real store. Random. */
export const shelf = (x0: number, x1: number, y: number, {scale = 1, contour = 4, skip = () => false, hidden = () => false}: ShelfOptions = {}) => {
  let s = '', x = x0, last = -1;
  while (x < x1) {
    let next: number;
    do next = Math.floor(rand(0, 1) * STOCK.length); while (next === last || skip(STOCK[next]!));
    last = next;
    const {name, scale: size, width, options} = STOCK[next]!;
    const facings = 1 + Math.floor(rand(0, 1) * (name === 'box' ? 2 : 3)), half = (width * scale) / 2;
    for (let j = 0; j < facings && x < x1; j++) {
      x += half;
      const tilt = name === 'shortcan' ? 0 : rand(-1.5, 1.5), top = y - (STOCK_HEIGHT[name] ?? 0) * size * scale;
      if (!hidden(x - half, x + half, top)) {
        s += placeProduct(name, x, y, size * scale, tilt, contour, options);
        // Short cans come in stacks of two.
        if (name === 'shortcan') s += placeProduct(name, x, y - 62 * scale, size * scale, 0, contour, options);
      }
      x += half;
    }
    x += rand(2, 10) * scale;
  }
  return s;
};

/** A price tag hanging from the board: `x`, `y` is the middle of its top edge, the point it swings on. */
export type PriceTag = {x: number; y: number; svg: string};
/** The board under a shelf, from x0 to x1 with its top at `y`, and its price tags, apart so they can swing. Random. */
export const shelfBoard = (x0: number, x1: number, y: number, height = 22): {plank: string; tags: PriceTag[]} => {
  const plank = rect(x0, y + height, x1 - x0, 16, YELLOW_DARK) + path(`M${x0} ${y}h${x1 - x0}v${height}h${x0 - x1}z`, CREAM, BLUE, 5);
  const tags: PriceTag[] = [];
  for (let x = x0 + 40; x < x1 - 40; x += rand(120, 210)) {
    const fill = pick([YELLOW, RED, GREEN]);
    tags.push({x: x + 28, y: y + 3, svg: path(`M${x} ${y + 3}h56v${height + 6}h-56z`, fill, BLUE, 4)
      + path(`M${x + 10} ${y + 13}h24M${x + 10} ${y + 21}h36`, 'none', fill === YELLOW ? BLUE : CREAM, 4)});
  }
  return {plank, tags};
};
