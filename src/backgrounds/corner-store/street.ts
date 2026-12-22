// The pieces of the shop's front seen from the street: the roller shutter with its notice and its pull ring,
// the rails, and what was put away on the pavement. A thing that stands is drawn from (0, 0), its bottom
// centre, like the products of the library. Drawn inside keepArt; nothing here draws random numbers.
import {
  BLUE, BLUE_DARK, CREAM, GREEN, ICE, ORANGE, RED, RED_LIGHT, WHITE, YELLOW, YELLOW_DARK,
  atScale, boxPath, circle, clip, cylinderTone, ellipse, group, halftone, linearTone, misprint, outline, path, rect, roundRectPath, silhouette, smooth,
} from '../../overlays/corner-store/ink';
import {cord} from './sign';

// ---- the shutter

/** Height of a slat, and of the bar the shutter ends in. */
const SLAT = 34, BAR = 46;
/** The slots of a slat, centred on the shutter. */
const SLOT = {width: 38, height: 14, step: 58, margin: 22} as const;

/** `x0`, `x1` are its sides, `top` its first px and `bottom` the foot of its bar. */
export type Shutter = {x0: number; x1: number; top: number; bottom: number};
/** Closed slats and the red bar, without the slots. */
export const shutter = ({x0, x1, top, bottom}: Shutter) => {
  const w = x1 - x0, bar = bottom - BAR, h = bar - top, rail = roundRectPath(x0 - 8, bar, w + 16, BAR, 8);
  const slat = (y: number) => ((((bar - y) % SLAT) + SLAT) % SLAT) / SLAT;
  let s = rect(x0, top, w, h, ICE)
    + halftone(ICE, (_, y) => 0.85 * (1 - smooth(0, 0.55, slat(y))), x0, top, w, h)
    + halftone(ICE, (_, y) => 1 - smooth(top, top + 70, y), x0, top, w, 90);
  for (let y = bar; y >= top; y -= SLAT) s += path(`M${x0} ${y}H${x1}`, 'none', BLUE, 4.5);
  return s + path(rail, RED, BLUE, 7)
    + clip(rail, halftone(RED, linearTone(x0 + w * 0.3, bar, x1, bar + 30), x0 - 8, bar, w + 16, BAR) + rect(x0 - 8, bar + 6, w + 16, 7, RED_LIGHT))
    + path(rail, 'none', BLUE, 7);
};

/** One slat's slots as one path: `y` is their top edge. */
export type SlotRow = {y: number; d: string};
/** The slots of the slat `slat` steps above the bar; one that is whole between `from` and `to` is left out. */
export const slotRow = ({x0, x1, bottom}: Shutter, slat: number, from: number, to: number): SlotRow => {
  const y = bottom - BAR - slat * SLAT - SLAT / 2 - SLOT.height / 2, count = Math.floor((x1 - x0 - 2 * SLOT.margin) / SLOT.step);
  const first = (x0 + x1) / 2 - (count * SLOT.step - (SLOT.step - SLOT.width)) / 2;
  return {
    y,
    d: Array.from({length: count}, (_, i) => first + i * SLOT.step).filter((x) => x < from || x + SLOT.width > to)
      .map((x) => roundRectPath(x, y, SLOT.width, SLOT.height, SLOT.height / 2)).join(''),
  };
};

/** The rail at one side, `x` its left edge; `groove` is where the shutter runs in it, from `x`. */
export const shutterRail = (x: number, top: number, bottom: number, groove: number) => {
  const width = 52, h = bottom - top, d = boxPath(x, top, width, h);
  return path(boxPath(x + 16, top + 10, width, h - 16), STREET_SHADE) + path(d, CREAM, BLUE, 7)
    + clip(d, halftone(CREAM, linearTone(x + 14, 0, x + width, 0), x, top, width, h)) + path(d, 'none', BLUE, 7)
    + path(`M${x + groove} ${top + 10}V${bottom + 4}`, 'none', BLUE_DARK, 9);
};

/** The shade of the shop's front over the street wall: darker than the kit's YELLOW_DARK, as that wall is. */
export const STREET_SHADE = '#C47C06';

/** A strip of tape about its middle, its two ends torn. */
export const tape = (x: number, y: number, angle: number, w: number) => {
  const h = 40, tear = 'l-7 8l7 8l-7 8l7 8l-7 8', d = `M${-w / 2} ${-h / 2}H${w / 2}${tear}H${-w / 2}l7 -8l-7 -8l7 -8l-7 -8z`;
  return group(x, y, angle, 1, path(d, YELLOW, BLUE, 5) + clip(d, halftone(YELLOW, linearTone(0, 0, w / 2, 0), -w / 2, -h / 2, w, h + 4)) + path(d, 'none', BLUE, 5));
};

/** The cord and its ring, hanging from (0, 0). */
export const pullRing = () => cord('M0 0v84')
  + circle(0, 108, 24, 'none', outline(BLUE, 18)) + circle(0, 108, 24, 'none', outline(RED, 7));

// ---- put away on the pavement: `w` is the contour in local units

type Draw = (w: number) => string;
/** Stands a drawing on (x, y), as `placeProduct` does a product. */
export const stand = (draw: Draw, x: number, y: number, scale: number, angle: number, contour: number) =>
  group(x, y, angle, scale, atScale(scale, () => draw(contour / scale)));
/** The flat shadow of the same drawing, `dx` to the right and `dy` down on screen. */
export const shadowOf = (draw: Draw, x: number, y: number, scale: number, angle: number, contour: number, [dx, dy]: readonly [number, number]) =>
  silhouette(BLUE, () => stand(draw, x + dx, y + dy, scale, angle, contour));

/** A bottle crate with open slots in front; `load` draws what stands inside, behind the front. */
export const crate = (fill: string, load: () => string = () => ''): Draw => (w) => {
  const box = 'M-160 -150h320v138q0 12 -12 12h-296q-12 0 -12 -12z';
  return path('M-150 -164h300v40h-300z', BLUE_DARK, BLUE, w) + load()
    + misprint(box, fill, w, halftone(fill, linearTone(-60, -150, 170, 0), -160, -150, 320, 152))
    + [-135, -37, 61].map((x) => path(roundRectPath(x, -72, 74, 42, 10), BLUE_DARK, BLUE, w * 0.8)).join('')
    + path(roundRectPath(-54, -122, 108, 28, 13), BLUE_DARK, BLUE, w * 0.8)
    + path('M-172 -164h344v26h-344z', fill, BLUE, w)
    + path('M-140 -118v24M140 -118v24', 'none', YELLOW, 9);
};

/** A steel bucket, a cloth over its rim. */
export const bucket: Draw = (w) => {
  const handle = 'M-88 -146q-6 -120 88 -120t88 120', body = 'M-90 -150a90 22 0 0 0 180 0L66 -8q-1 8 -10 8h-112q-9 0 -10 -8z';
  // Its fill sits exactly on its contour: over the dark street the off-register print would leave a pale line.
  return path(handle, 'none', BLUE, w * 2.4) + path(handle, 'none', CREAM, w * 0.7)
    + ellipse(0, -150, 90, 22, BLUE_DARK, outline(BLUE, w))
    + path(body, ICE) + clip(body, halftone(ICE, cylinderTone(0, 84), -92, -152, 184, 154)
      + path('M-100 -74q100 26 200 0v32q-100 26 -200 0z', RED, BLUE, w * 0.7) + path('M-68 -112l3 24', 'none', WHITE, 8))
    + path(body, 'none', BLUE, w)
    + path('M16 -164q44 -4 62 8l-4 84q-14 16 -26 2q-14 16 -28 0z', GREEN, BLUE, w) + path('M32 -140l2 50M54 -140v50', 'none', CREAM, 5);
};

export const broom: Draw = (w) => path(roundRectPath(-9, -560, 18, 440, 9), ORANGE, BLUE, w) + path('M-3 -540v30', 'none', CREAM, 5)
  + misprint('M-52 -112L-84 -4q42 12 84 2q42 10 84 -2L52 -112z', YELLOW, w,
    halftone(YELLOW, linearTone(-10, -100, 84, -10), -86, -114, 172, 120)
    + [-56, -28, 0, 28, 56].map((x) => path(`M${x * 0.62} -100L${x * 1.1} 4`, 'none', YELLOW_DARK, 6)).join(''))
  + path('M-56 -140h112v36h-112z', RED, BLUE, w) + path('M-44 -122h88', 'none', CREAM, 6);
