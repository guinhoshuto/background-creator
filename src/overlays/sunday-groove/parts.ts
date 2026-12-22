/**
 * Sunday Groove parts: every drawing that more than one piece of the kit uses. No React, zod or remotion.
 *
 * A part is built once (`flower`, `record`, `petal`, `rays`, `squareSleeve`) and placed at a frame (`flowerAt`...).
 * The builders keep their own art, so they may be called per frame. Angles are in degrees; (x, y) is the
 * middle of a round part and the top left corner of a box. A box is measured to the outside of its contour.
 *
 *   flower, flowerAt                  nested scallops, their dots set petal by petal; closes at one petal's turn
 *   petal, petalAt                    one loose petal, by its foot
 *   record, recordAt, recordBody      a record: the label turns, the disc and the light on it stand still
 *   arcsAt                            rainbow whose bands flow outwards while its edge stays
 *   rays, raysAt                      sun rays that turn
 *   squareSleeve, squareSleeveAt      the square record sleeve, one art per tone
 *   box, cloth, knobs                 a box with its flat shadow, the speaker's cloth, the TV's knobs
 *   aroundWindow, windowRing          a frame's drawing kept out of its window, and the line round it
 *   runningLight, runningLightAt      the light that runs along a stroke; lightSpeed measures it
 */
import {
  DOT_PITCH, EVEN_ODD, boxPath, circle, colorOf, dots, grooveColor, group, inkOf, keepArt, newId, outline, path, pathLength, recordBlack, roundRectPath,
  shadeOf, tidy, type Box,
} from './ink';
import {LIGHT_PERIOD, LIGHT_SHARE, arcShift, flowerAngle, lightOn, rayAngle, type Clock} from './motion';
import {COOL, CREAM, DEEP, MAIN, TONE_TINT, WARM, type Scheme, type Tint, type Tone} from './palette';

/** The contour of a piece: 7 px, or 5 on one under 100 px tall. */
export const lineFor = (height: number) => (height < 100 ? 5 : 7);
const px = (value: number) => Number(value.toFixed(2)) + 0;
const point = (radius: number, angle: number) => `${px(Math.cos(angle) * radius)} ${px(Math.sin(angle) * radius)}`;

// ---- the flower

/** The rings of a flower, as shares of its radius, from the outside in. */
export const FLOWER_RINGS = [1, 0.73, 0.48, 0.27] as const;
export const FLOWER_PETALS = 8;
/** The eye and its pupil, as shares of the radius. */
export const FLOWER_EYE = {eye: 0.17, pupil: 0.07} as const;
/** A ring gets its dots from this radius up. */
const DOTTED_FROM = 26;
/**
 * The shade of a ring, as in the background's own flowers: dots gather along the edge of the ring over it and
 * shrink outwards. `to` is a share of the ring's band; `size` is for the full pitch.
 */
export const FLOWER_PRINT = [{size: 4.8, to: 0.2}, {size: 3.6, to: 0.36}, {size: 2.4, to: 0.52}] as const;
/** The screen of a flower: finer on a small one, down to where 2 px dots still stand apart. */
export const flowerPitch = (radius: number) => px(Math.max(5.4, Math.min(DOT_PITCH, radius * 0.06)));
/** Between a dot and the edge of its petal: the ink line of the seam runs there. */
const SEAM = 2.8;
/** The flower's flat shadow: right and down, in shares of its radius. */
export const FLOWER_SHADOW = {x: 0.06, y: 0.1, opacity: 0.45} as const;
export const flowerLine = (radius: number) => Math.max(2.4, radius * 0.036);

/** Where the round lobes of a scalloped outline start and end: `radius` is to the tip of a lobe. */
const valley = (radius: number, petals: number) => radius / (Math.cos(Math.PI / petals) + Math.sin(Math.PI / petals));
/**
 * A closed outline of round lobes; the first valley is at angle 0. The lobe's radius is rounded down: a hair
 * over half the chord, the arc would be less than half a circle and flatten the tip.
 */
export const scallopPath = (radius: number, petals: number) => {
  const reach = valley(radius, petals), lobe = Math.floor(reach * Math.sin(Math.PI / petals) * 100) / 100;
  let d = `M${point(reach, 0)}`;
  for (let i = 1; i <= petals; i++) d += `A${lobe} ${lobe} 0 0 1 ${point(reach, (i * 2 * Math.PI) / petals)}`;
  return `${d}z`;
};
/** The outline's radius at `angle` radians from the middle of a lobe. */
const scallopAt = (radius: number, petals: number, angle: number) => {
  const reach = valley(radius, petals), middle = reach * Math.cos(Math.PI / petals), lobe = reach * Math.sin(Math.PI / petals);
  return middle * Math.cos(angle) + Math.sqrt(Math.max(0, lobe * lobe - (middle * Math.sin(angle)) ** 2));
};

export type FlowerSpec = {
  /** To the tip of the petals, before the contour and the sticker's edge. */
  radius: number;
  /** One tint per ring from the outside in, then the eye's and the pupil's (warm and deep when left out). */
  colors: readonly Tint[];
  /** A cream edge this wide, for a loose sticker. */
  sticker?: number;
  shadow?: boolean;
  petals?: number;
};
/** `shadow` and `body` are centred on the origin, at rest. */
export type Flower = {radius: number; petals: number; shadow: string; body: string};

const flowerArt = keepArt('flower', (scheme: Scheme, radius: number, colors: string, sticker: number, shaded: boolean, petals: number): Flower => {
  const ink = inkOf(scheme), line = px(flowerLine(radius)), half = Math.PI / petals;
  const tints = [...colors].map((digit) => Number(digit) as Tint);
  const edge = scallopPath(radius + sticker, petals);
  let body = sticker ? path(edge, colorOf(scheme, CREAM), ink, line) : '';
  FLOWER_RINGS.forEach((share, ring) => {
    const size = radius * share, tint = tints[ring % tints.length]!;
    body += path(scallopPath(size, petals), colorOf(scheme, tint), ink, line);
    if (size <= DOTTED_FROM) return;
    const inner = radius * (FLOWER_RINGS[ring + 1] ?? FLOWER_EYE.eye), band = size - inner, pitch = flowerPitch(radius);
    // One petal, along the x axis: the same dots on every petal, so a turn of one petal lands on itself.
    const onPetal = (from: number, to: number) => (x: number, y: number) => {
      const at = Math.hypot(x, y), angle = Math.abs(Math.atan2(y, x)), out = at - scallopAt(inner, petals, angle);
      return out >= from * band && out < to * band && angle < half && at * Math.sin(half - angle) >= SEAM && at < scallopAt(size, petals, angle) - SEAM;
    };
    const one = FLOWER_PRINT.map((print, i) => dots(shadeOf(scheme, tint), (print.size * pitch) / DOT_PITCH, 0, -size, size, 2 * size,
      onPetal(i ? FLOWER_PRINT[i - 1]!.to : 0, print.to), pitch)).join('');
    if (one) for (let i = 0; i < petals; i++) body += `<g transform="rotate(${px(((i + 0.5) * 360) / petals)})">${one}</g>`;
  });
  const tip = valley(radius, petals);
  for (let i = 0; i < petals; i++) {
    const angle = i * 2 * half;
    body += path(`M0 0Q${point(tip * 0.55, angle + 0.07)} ${point(tip, angle)}`, 'none', ink, px(line * 0.8));
  }
  body += circle(0, 0, px(radius * FLOWER_EYE.eye), colorOf(scheme, tints[4] ?? WARM), outline(ink, line))
    + circle(0, 0, px(radius * FLOWER_EYE.pupil), colorOf(scheme, tints[5] ?? DEEP));
  return {radius, petals, shadow: shaded ? path(edge, ink, ink, line) : '', body};
});
export const flower = (scheme: Scheme, {radius, colors, sticker = 0, shadow = true, petals = FLOWER_PETALS}: FlowerSpec): Flower =>
  flowerArt(scheme, radius, colors.join(''), sticker, shadow, petals);
/** The shadow falls the same way whatever the angle. */
export const flowerAt = ({radius, shadow, body}: Flower, x: number, y: number, angle = 0) =>
  (shadow ? `<g opacity="${FLOWER_SHADOW.opacity}">${group(px(x + radius * FLOWER_SHADOW.x), px(y + radius * FLOWER_SHADOW.y), tidy(angle), 1, shadow)}</g>` : '')
  + group(x, y, tidy(angle), 1, body);
/** How far a flower is drawn from its middle, per side, shadow and sticker edge included. */
export const flowerReach = (radius: number, sticker = 0) => {
  const edge = radius + sticker + flowerLine(radius) / 2;
  return {left: edge, top: edge, right: edge + radius * FLOWER_SHADOW.x, bottom: edge + radius * FLOWER_SHADOW.y};
};

// ---- a loose petal

const PETAL = 'M0 6C-12 -10 -46 -34 -38 -64C-30 -92 30 -92 38 -64C46 -34 12 -10 0 6z';
const PETAL_HEART = 'M0 -6C-8 -18 -26 -34 -21 -54C-16 -70 16 -70 21 -54C26 -34 8 -18 0 -6z';
/** How far a petal at scale 1 goes from its foot, contour included. */
export const PETAL_REACH = 90;
export type Petal = {shadow: string; body: string};
export const petal = keepArt('petal', (scheme: Scheme, outer: Tint, inner: Tint): Petal => ({
  shadow: path(PETAL, inkOf(scheme)),
  body: path(PETAL, colorOf(scheme, outer), inkOf(scheme), 7) + path(PETAL_HEART, colorOf(scheme, inner)) + path('M0 0Q4 -18 0 -34', 'none', inkOf(scheme), 4),
}));
/** By the petal's foot; its shadow falls 3 px right and 5 down. */
export const petalAt = ({shadow, body}: Petal, x: number, y: number, scale: number, angle: number) =>
  `<g opacity=".5">${group(px(x + 3), px(y + 5), tidy(angle), px(scale), shadow)}</g>` + group(px(x), px(y), tidy(angle), px(scale), body);

// ---- the record

/** The label and the hole's ring, as shares of the record's radius. */
export const RECORD_LABEL = 0.37;
export const recordLine = (radius: number) => px(Math.max(3, radius * 0.05));
/** How far a record is drawn from its middle. */
export const recordReach = (radius: number) => radius + recordLine(radius) / 2;
/** The black disc, its grooves down to `inner` px from the middle, and the two still wedges of light. */
export const recordBody = (scheme: Scheme, radius: number, inner = radius * 0.44, line = recordLine(radius)) => {
  const big = radius > 90, step = radius * (big ? 0.065 : 0.115);
  let s = circle(0, 0, radius, recordBlack(scheme), outline(inkOf(scheme), line));
  for (let at = radius * 0.9; at > inner; at -= step) s += circle(0, 0, px(at), 'none', `${outline(grooveColor(scheme), big ? 1.8 : 1.6)} opacity=".8"`);
  const reach = px(radius * 0.95);
  for (const middle of [-0.7, -0.7 + Math.PI]) {
    s += path(`M0 0L${point(reach, middle - 0.2)}A${reach} ${reach} 0 0 1 ${point(reach, middle + 0.2)}z`, '#FFFFFF', 'none', 0, 'opacity=".13"');
  }
  return s;
};
/** `body` stands still, its light included; `label` turns. */
export type RecordArt = {body: string; label: string};
/** `label` is the paper's colour and `accent` its upper half's, which shows the turn. */
export const record = keepArt('record', (scheme: Scheme, radius: number, label: Tint, accent: Tint): RecordArt => {
  const ink = inkOf(scheme), paper = px(radius * RECORD_LABEL);
  return {
    body: recordBody(scheme, radius),
    label: circle(0, 0, paper, colorOf(scheme, label)) + path(`M${-paper} 0A${paper} ${paper} 0 0 1 ${paper} 0z`, colorOf(scheme, accent))
      + circle(0, 0, paper, 'none', outline(ink, px(Math.max(2, radius * 0.03))))
      + circle(0, 0, px(radius * 0.17), colorOf(scheme, CREAM), outline(ink, px(Math.max(1.6, radius * 0.02)))) + circle(0, 0, px(radius * 0.055), ink),
  };
});
/** The record of each tone's sleeve: label and accent. */
export const TONE_RECORD: Readonly<Record<Tone, readonly [Tint, Tint]>> = {main: [CREAM, MAIN], cool: [WARM, MAIN], warm: [COOL, WARM]};
export const recordAt = ({body, label}: RecordArt, x: number, y: number, angle: number) =>
  group(px(x), px(y), 0, 1, body + `<g transform="rotate(${tidy(angle)})">${label}</g>`);

// ---- arcs and rays

export type ArcsSpec = {
  x: number; y: number;
  /** Of the outer edge, which never moves, and the width of a band. */
  radius: number; band: number;
  /** From the outer band in; one set of them is the period of the flow. */
  colors: readonly Tint[];
  line?: number;
};
/** The bands at a frame, `shift` of them out of the middle (arcShift): the outer edge stays and each band widens towards it. */
export const arcsAt = (scheme: Scheme, {x, y, radius, band, colors, line = 5}: ArcsSpec, shift: number) => {
  const first = Math.floor(shift), count = colors.length;
  let s = '';
  for (let i = first; ; i++) {
    const reach = radius - (i - shift) * band;
    if (reach <= 0) return s;
    // A band is born from a point: its contour grows with it.
    s += circle(x, y, px(Math.min(reach, radius)), colorOf(scheme, colors[((i % count) + count) % count]!), outline(inkOf(scheme), px(Math.min(line, 2 * reach))));
  }
};
export const flowingArcs = (scheme: Scheme, spec: ArcsSpec, clock: Clock) => arcsAt(scheme, spec, arcShift(clock, spec.colors.length));

/** `count` rays of the second tint on a disc of the first, centred on the origin. */
export const rays = keepArt('rays', (scheme: Scheme, radius: number, count: number, ground: Tint, ray: Tint, line: number) => {
  let s = circle(0, 0, radius, colorOf(scheme, ground));
  for (let i = 0; i < count; i++) {
    s += path(`M0 0L${point(radius, (i * 2 * Math.PI) / count)}L${point(radius, ((i + 0.5) * 2 * Math.PI) / count)}z`, colorOf(scheme, ray), inkOf(scheme), line);
  }
  return s;
});
export const raysAt = (art: string, x: number, y: number, angle: number) => group(px(x), px(y), tidy(angle), 1, art);

// ---- boxes

/** How far a box's flat shadow falls, right and down: less on a piece under 100 px tall. */
export const boxShadow = (height: number) => (height < 100 ? {x: 6, y: 7} : {x: 8, y: 10});
export type BoxLook = {radius: number; line?: number; shadow?: {readonly x: number; readonly y: number} | null};
/** The middle of a box's contour, as path data; the light runs on it. */
export const boxOutline = ({x, y, width, height}: Box, radius: number, line: number) =>
  roundRectPath(x + line / 2, y + line / 2, width - line, height - line, radius);
/** A filled box, measured to the outside of its contour, over its shadow. */
export const box = (area: Box, fill: string, scheme: Scheme, {radius, line = lineFor(area.height), shadow = boxShadow(area.height)}: BoxLook) => {
  const d = boxOutline(area, radius, line), ink = inkOf(scheme);
  return (shadow ? path(d, ink, ink, line, `transform="translate(${shadow.x} ${shadow.y})"`) : '') + path(d, fill, ink, line);
};
/** Inside the contour of that box: what the art on it is clipped to. The clip goes under the line by half of it. */
export const boxInside = (area: Box, radius: number, line = lineFor(area.height)) => boxOutline(area, radius, line);

/** The speaker's cloth: cream in a contour, with a square mesh of ink dots. */
export const cloth = ({x, y, width, height}: Box, radius: number, scheme: Scheme, line = 4) => {
  const mesh = 7, inset = 5, ink = inkOf(scheme);
  let d = '';
  // Whole columns and rows, centred, so no hole of the mesh is cut by the contour.
  const columns = Math.floor((width - 2 * inset) / mesh), rows = Math.floor((height - 2 * inset) / mesh);
  const left = x + (width - (columns - 1) * mesh) / 2, top = y + (height - (rows - 1) * mesh) / 2, corner = Math.max(0, radius - inset);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = left + i * mesh, b = top + j * mesh;
      const dx = Math.max(0, x + inset + corner - a, a - (x + width - inset - corner)), dy = Math.max(0, y + inset + corner - b, b - (y + height - inset - corner));
      if (Math.hypot(dx, dy) <= corner - 1 || dx === 0 || dy === 0) d += `M${px(a)} ${px(b)}h.01`;
    }
  }
  return path(roundRectPath(x, y, width, height, radius), colorOf(scheme, CREAM), ink, line)
    + `<path d="${d}" fill="none" stroke="${ink}" stroke-linecap="round" stroke-width="4"/>`;
};

/** The TV's three knobs, left to right: colour, and where the pointer ends in shares of the radius. */
export const KNOBS = [{tint: MAIN, to: [0.5, -0.6]}, {tint: WARM, to: [-0.55, -0.5]}, {tint: COOL, to: [0, -0.8]}] as const;
export const knobs = (x: number, y: number, radius: number, scheme: Scheme, gap = 54, line = 4) =>
  KNOBS.map(({tint, to: [dx, dy]}, i) => circle(x + i * gap, y, radius, colorOf(scheme, tint), outline(inkOf(scheme), line))
    + path(`M${x + i * gap} ${y}l${px(dx * radius)} ${px(dy * radius)}`, 'none', inkOf(scheme), line)).join('');

// ---- the square sleeve

type SleeveFlower = {art: Flower; x: number; y: number; angle: number; direction: 1 | -1};
/** `open` and `close` hold what moves inside the sleeve's contour; `moving` is drawn between them. */
export type SquareSleeve = {scheme: Scheme; tone: Tone; size: number; under: string; open: string; flowers: SleeveFlower[]; close: string};
/** Corner of a square sleeve, to the middle of its contour. */
export const SLEEVE_CORNER = 8;
const SQUARE_SHADOW = {x: 6, y: 7} as const;
/** Rays on the main colour's square sleeve. */
export const SQUARE_RAYS = 18;
/** The art of each tone: cool, a rainbow and a flower; main, rays round a cream disc and a flower; warm, two big flowers. */
export const squareSleeve = keepArt('square', (scheme: Scheme, tone: Tone, size: number, shaded: boolean): SquareSleeve => {
  const area = {x: 0, y: 0, width: size, height: size}, line = lineFor(size), id = newId(), edge = boxOutline(area, SLEEVE_CORNER, line);
  const one = (x: number, y: number, radius: number, colors: readonly Tint[], angle = 0, direction: 1 | -1 = 1): SleeveFlower =>
    ({art: flower(scheme, {radius: px(radius * size), colors, shadow: false}), x: px(x * size), y: px(y * size), angle, direction});
  const flowers = {
    cool: [one(0.5, 0.68, 0.3, [CREAM, WARM, MAIN, CREAM])],
    main: [one(0.5, 0.5, 0.28, [COOL, CREAM, WARM, MAIN])],
    warm: [one(0.3, 0.32, 0.42, [MAIN, CREAM, DEEP, WARM]), one(0.82, 0.8, 0.4, [COOL, CREAM, MAIN, WARM], 10, -1)],
  }[tone];
  return {
    scheme, tone, size, flowers,
    under: box(area, colorOf(scheme, TONE_TINT[tone]), scheme, {radius: SLEEVE_CORNER, line, shadow: shaded ? SQUARE_SHADOW : null}),
    open: `<clipPath id="${id}"><path d="${edge}"/></clipPath><g clip-path="url(#${id})">`,
    close: `</g>${path(edge, 'none', inkOf(scheme), line)}`,
  };
});
/** The sleeve from its top left corner; `group` it to tilt or scale it. */
export const squareSleeveAt = ({scheme, tone, size, under, open, flowers, close}: SquareSleeve, clock: Clock) => {
  const middle = size / 2;
  let ground = '';
  if (tone === 'cool') ground = flowingArcs(scheme, {x: middle, y: px(size * 1.05), radius: px(size * 0.9), band: px(size * 0.16), colors: [WARM, CREAM, MAIN, COOL]}, clock);
  if (tone === 'main') {
    ground = raysAt(rays(scheme, px(size * 0.8), SQUARE_RAYS, MAIN, WARM, 3), middle, middle, rayAngle(clock, SQUARE_RAYS))
      + circle(middle, middle, px(size * 0.34), colorOf(scheme, CREAM), outline(inkOf(scheme), 5));
  }
  return under + open + ground + flowers.map(({art, x, y, angle, direction}) => flowerAt(art, x, y, angle + flowerAngle(clock, direction))).join('') + close;
};

// ---- a frame and its window

/** The dark line round a window, in px: all of it outside, so the window stays empty. */
export const WINDOW_RING = 5;
export type Window = Box & {radius: number};
export const windowPath = ({x, y, width, height, radius}: Window, out = 0) =>
  roundRectPath(x - out, y - out, width + 2 * out, height + 2 * out, radius + out);
/**
 * `body` everywhere but in the window: a shadow, a wood or a flower never shows through it. Cut 2 px wider, under the
 * window's ring: on the ring's own edge a light thread shows through. Draw `windowRing` over it.
 */
export const aroundWindow = (window: Window, body: string) => {
  const id = newId(), far = 300;
  const outer = boxPath(window.x - far, window.y - far, window.width + 2 * far, window.height + 2 * far);
  return `<clipPath id="${id}"><path clip-rule="evenodd" d="${outer}${windowPath(window, 2)}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
};
/** Filled between two outlines, not stroked: its inner edge is the window's own. */
export const windowRing = (window: Window, scheme: Scheme, width = WINDOW_RING) =>
  path(windowPath(window, width) + windowPath(window), inkOf(scheme), 'none', 0, EVEN_ODD);

// ---- the light that runs along a stroke

/** `length` is the stroke's real one; the dashes are written in periods of LIGHT_PERIOD, which `pathLength` fits to it. */
export type RunningLight = {d: string; width: number; color: string; length: number; opacity: number; reverse: boolean};
/** For one stroke, closed or open: whole periods, so it shows no cut where a closed contour starts. */
export const runningLight = (d: string, width: number, color: string, {opacity = 1, reverse = false} = {}): RunningLight =>
  ({d, width, color, length: pathLength(d), opacity, reverse});
export const runningLightAt = ({d, width, color, length, opacity, reverse}: RunningLight, clock: Clock) => {
  const {lights, at} = lightOn(clock, length), lit = LIGHT_PERIOD * LIGHT_SHARE;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" pathLength="${lights * LIGHT_PERIOD}" `
    + `stroke-dasharray="${px(lit)} ${px(LIGHT_PERIOD - lit)}" stroke-dashoffset="${tidy((reverse ? 1 : -1) * at * LIGHT_PERIOD)}" opacity="${opacity}"/>`;
};
/** The speed the light shows on a stroke, in px/s. */
export const lightSpeed = (d: string, seconds: number) => lightOn({frame: 0, frames: 1, seconds}, pathLength(d)).speed;
