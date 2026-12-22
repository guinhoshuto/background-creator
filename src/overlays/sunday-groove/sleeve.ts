/**
 * The long sleeve of a label, a lower third, a title or a bar, with its record coming out on the right, and the colour of the
 * text on each tone. SVG text in px from the box's corner; the text goes in `sleeveGeometry(...).text` (geometry-block.ts).
 */
import {isFlat} from './geometry';
import {ART_FROM, sleeveArt, sleeveGeometry, type BlockProps} from './geometry-block';
import {DOT, circle, colorOf, dots, inkLight, inkOf, keepArt, newId, outline, path, readable, shadeOf, tidy} from './ink';
import {flowerAngle, rayAngle, recordAngle, type Clock} from './motion';
import {COOL, CREAM, DEEP, MAIN, TONE_TINT, WARM, type Scheme, type Tint, type Tone} from './palette';
import {
  SLEEVE_CORNER, TONE_RECORD, box, boxInside, boxShadow, flower, flowerAt, flowingArcs, lineFor, rays, raysAt, record, recordAt, runningLight, runningLightAt, type RunningLight,
} from './parts';

/** WCAG contrast the text keeps at least: large text. */
export const TEXT_CONTRAST = 3;
/** Cream or ink, whichever reads on a sleeve of this tone and on the dots at its foot. */
export const toneTextColor = (scheme: Scheme, tone: Tone) =>
  readable(colorOf(scheme, TONE_TINT[tone]), [colorOf(scheme, CREAM), inkOf(scheme)], TEXT_CONTRAST);
/** On cream paper, which is every chat, card and round label, the text is the ink. */
export const paperTextColor = (scheme: Scheme) => inkOf(scheme);

/** The light on a contour: a thread in the middle of the line, so the ink still closes the shape on both sides of it. */
export const contourLight = (scheme: Scheme, edge: string, line: number) => runningLight(edge, line < 7 ? 2.2 : 3, inkLight(scheme));
export const contourLightAt = (light: RunningLight, clock: Clock) => `<g stroke-linecap="round">${runningLightAt(light, clock)}</g>`;

/** The dots cover this share of the height, from the foot up, and shrink on the way. */
export const FOOT = 0.22;
const FOOT_PRINT = [{size: DOT.full, from: 0.6}, {size: 3.3, from: 0.3}, {size: DOT.fine, from: 0}] as const;
/** The dots at the foot of a sleeve, in its colour's own shade. */
const foot = (scheme: Scheme, tint: Tint, width: number, height: number) => {
  const tall = height * FOOT, top = height - tall;
  return FOOT_PRINT.map(({size, from}, i) => dots(shadeOf(scheme, tint), size, 0, top, width, tall,
    (_, y) => y >= top + from * tall && y < top + (FOOT_PRINT[i - 1]?.from ?? 2) * tall)).join('');
};

/** The art of each tone, in shares of its unit or its radius. */
export const COOL_BANDS = {band: 0.2333, colors: [CREAM, MAIN, WARM]} as const;
export const MAIN_RAYS = 14;
export const MAIN_FLOWER = {inset: 0.29, radius: 0.4, colors: [COOL, CREAM, MAIN, WARM]} as const;
export const WARM_FLOWER = {tilt: 10, colors: [MAIN, CREAM, DEEP, CREAM]} as const;
const sleeveArtAt = (scheme: Scheme, tone: Tone, width: number, height: number, clock: Clock) => {
  const art = sleeveArt(tone, width, height);
  if (!art) return '';
  const {x, y, radius, unit} = art;
  if (tone === 'cool') return flowingArcs(scheme, {x, y, radius, band: radius * COOL_BANDS.band, colors: COOL_BANDS.colors}, clock);
  if (tone === 'main') {
    return raysAt(rays(scheme, radius, MAIN_RAYS, WARM, CREAM, 3), x, y, rayAngle(clock, MAIN_RAYS)) + circle(x, y, radius, 'none', outline(inkOf(scheme), 4))
      + flowerAt(flower(scheme, {radius: tidy(unit * MAIN_FLOWER.radius), colors: MAIN_FLOWER.colors, shadow: false}), tidy(width - unit * MAIN_FLOWER.inset), y, flowerAngle(clock, -1));
  }
  return flowerAt(flower(scheme, {radius, colors: WARM_FLOWER.colors, shadow: false}), x, y, WARM_FLOWER.tilt + flowerAngle(clock));
};

const body = keepArt('sleeve', (scheme: Scheme, tone: Tone, width: number, height: number, flat: boolean) => {
  const area = {x: 0, y: 0, width, height}, tint = TONE_TINT[tone], line = lineFor(height), id = newId(), edge = boxInside(area, SLEEVE_CORNER, line);
  return {
    open: `${box(area, colorOf(scheme, tint), scheme, {radius: SLEEVE_CORNER, line, shadow: flat ? null : boxShadow(height)})}`
      + `<clipPath id="${id}"><path d="${edge}"/></clipPath><g clip-path="url(#${id})">`,
    close: `${foot(scheme, tint, width, height)}</g>${path(edge, 'none', inkOf(scheme), line)}`,
    light: contourLight(scheme, edge, line),
  };
});
/** The sleeve alone, `width` to its own right end. Under 80 px tall it has no art. */
export const longSleeveAt = (
  {scheme, tone, width, height, flat = false}: {scheme: Scheme; tone: Tone; width: number; height: number; flat?: boolean}, clock: Clock,
) => {
  const {open, close, light} = body(scheme, tone, width, height, flat);
  return open + (height < ART_FROM ? '' : sleeveArtAt(scheme, tone, width, height, clock)) + close + contourLightAt(light, clock);
};

/** Where the label of each tone's record starts, in degrees: three bars in a row do not turn as one. */
export const RECORD_START: Readonly<Record<Tone, number>> = {cool: 0, main: 40, warm: 80};
/** The whole box at a frame: the record, then the sleeve and its shadow over it. */
export const sleeveAt = (props: BlockProps & {scheme: Scheme; tone: Tone}, clock: Clock) => {
  const {scheme, tone, height} = props, {sleeve, record: disc} = sleeveGeometry(props, tone);
  return (disc ? recordAt(record(scheme, disc.radius, ...TONE_RECORD[tone]), disc.x, disc.y, RECORD_START[tone] + recordAngle(clock)) : '')
    + longSleeveAt({scheme, tone, width: sleeve.width, height, flat: isFlat(props)}, clock);
};
