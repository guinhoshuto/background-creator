// The letter of the Pen Pal Post kit, as SVG markup: a port of the approved scene (review PP-01,
// 2026-12-21). An airmail sheet with its striped band, its folds and, as extras, a stamp in the corner and
// a wax seal. Every measure is in px and none scales with the sheet; only the folds follow its size.
// Nothing written is drawn: the greeting and the messages of the scene were a demonstration.
import {STAMPS, defs, shadow, stamp} from '../../backgrounds/pen-pal/stamps';
import {getBoxCanvas, type AssetLayout, type Rect} from '../shared/box';
import {C, at, boxPath, ell, line, liveGrain, path, type Box} from './art';

export type AirmailInput = {width: number; height: number; bleed: number; extras: boolean};

/** How far the sheet passes its box: the depth the layout grid keeps for a chat (GRID_REACH), so it ends flush with the camera's paper. */
export const SHEET_REACH = {right: 10, bottom: 10} as const;
const SHADOW = {x: 9, y: 11, stroke: 5} as const;
/** The striped band and its two ink lines: around the sheet and around the writing side. */
const BAND = 18, OUTER_INK = 6, INNER_INK = 4;
/** The slanted stripes: `lead` puts the first one left of the corner, so the slant covers it. */
const STRIPE = {pitch: 22, width: 12, lead: 20} as const;
/**
 * The folds: one down the middle and two across, a sheet folded in three, at the heights the scene has them
 * (268 and 494 px of 720). With the extras the upright one starts under the greeting's line, as in the scene.
 */
const FOLD = {colour: '#EFE6D3', stroke: 3, inset: 22, underStamp: 110, across: [268 / 720, 494 / 720]} as const;

/** The yarn stamp, by its centre: from the sheet's right side and from its top. The scene had it 18 px higher, in the camera's shadow. */
const STAMP = {width: 122, tilt: 6, right: 72, top: 50} as const;
/** The wax seal, by its centre, from the sheet's bottom right corner, and how far its shadow reaches from there. */
const SEAL = {inset: 18, tilt: -10, reach: {top: 46, right: 51, bottom: 49}} as const;

/** The writing keeps this from the sheet's sides (the scene's margin) and this from the stamp and the seal. */
const TEXT = {margin: 38, gap: 12} as const;

/** Half the height and half the width of the tilted stamp, and how far its shadow drops. */
const stampReach = () => {
  const {w, h} = STAMPS.yarn, scale = STAMP.width / w, angle = STAMP.tilt * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return {scale, up: scale * (h * cos + w * sin) / 2, side: scale * (w * cos + h * sin) / 2, drop: scale * (12 * sin + 16 * cos)};
};

/** The canvas, the box, the sheet and where the two extras sit, in canvas px. */
export const getAirmail = ({width, height, bleed}: Omit<AirmailInput, 'extras'>) => {
  const {canvas, box} = getBoxCanvas({width, height, bleed});
  const sheet: Box = {...box, width: width + SHEET_REACH.right, height: height + SHEET_REACH.bottom};
  const right = sheet.x + sheet.width, bottom = sheet.y + sheet.height;
  return {
    canvas, box, sheet,
    stamp: {x: right - STAMP.right, y: sheet.y + STAMP.top},
    // Where the bleed has no room for the whole seal, it moves into the sheet by what is missing.
    seal: {x: Math.min(right - SEAL.inset, canvas.width - SEAL.reach.right), y: Math.min(bottom - SEAL.inset, canvas.height - SEAL.reach.bottom)},
  };
};

/** The writing area: under the stamp and above the seal when they are there; the room beside the stamp is the title's. */
export const getAirmailLayout = (props: AirmailInput): AssetLayout => {
  const {canvas, box, sheet, stamp: corner, seal} = getAirmail(props), {up, side, drop} = stampReach();
  const x = sheet.x + TEXT.margin, first = sheet.y + TEXT.margin, width = sheet.width - 2 * TEXT.margin;
  // The sheet's shadow reaches further below than to the right; the seal's, further to the right than below.
  const shade = SHEET_REACH.bottom + SHADOW.y + SHADOW.stroke / 2;
  if (!props.extras) {
    return {canvas, box, content: {x, y: first, width, height: sheet.height - 2 * TEXT.margin}, outset: shade};
  }
  const under = Math.ceil(corner.y + up + drop), y = under + TEXT.gap, last = Math.floor(seal.y - SEAL.reach.top) - TEXT.gap;
  const header: Rect = {x, y: first, width: Math.floor(corner.x - side) - TEXT.gap - x, height: under - first};
  return {canvas, box, header, content: {x, y, width, height: last - y}, outset: Math.max(shade, seal.x + SEAL.reach.right - box.x - box.width)};
};

/** Every other stripe of one colour, over the whole sheet: the band's clip and the writing side leave the edge. */
const stripes = ({x, y, width, height}: Box, first: 0 | 1) => {
  const run = height + STRIPE.lead;
  let d = '';
  for (let left = x - STRIPE.lead + first * STRIPE.pitch; left - run < x + width; left += 2 * STRIPE.pitch) d += `M${left} ${y}h${STRIPE.width}l${-run} ${run}h${-STRIPE.width}z`;
  return d;
};

const folds = ({x, y, width, height}: Box, extras: boolean) => {
  const down = `M${x + width / 2} ${y + (extras ? FOLD.underStamp : FOLD.inset)}V${y + height - FOLD.inset}`;
  const across = FOLD.across.map((share) => `M${x + FOLD.inset} ${y + Math.round(height * share)}H${x + width - FOLD.inset}`);
  return line(down + across.join(''), FOLD.stroke, FOLD.colour);
};

const cornerStamp = ({x, y}: {x: number; y: number}, id: string) => {
  const {w, h} = STAMPS.yarn;
  return `<defs>${defs}</defs>` + at(x, y, STAMP.tilt, stampReach().scale, at(-w / 2, -h / 2, 0, 1, shadow('yarn') + stamp('yarn', {grain: liveGrain, id})));
};

const WAX = 'M0 -40C16 -46 24 -34 34 -26C48 -16 38 0 42 12C44 30 24 32 14 40C0 48 -14 40 -26 34C-42 30 -38 12 -42 0C-46 -16 -30 -22 -22 -32C-16 -42 -8 -38 0 -40z';
const STAR = 'M0 -24L7 -8L24 -6L11 6L15 23L0 14L-15 23L-11 6L-24 -6L-7 -8z';
export const waxSeal = ({x, y}: {x: number; y: number}) => at(x, y, SEAL.tilt, 1,
  at(5, 7, 0, 1, path(WAX, C.bgDark)) + path(WAX, C.coral, C.ink, 5)
  + path(ell(0, 0, 25), C.brick, C.ink, 4) + at(0, 1, 0, 0.72, path(STAR, C.blush, C.ink, 5)));

/** The whole letter, in canvas px. `id` names its clip paths: two letters in one document need their own. */
export const airmailMarkup = (props: AirmailInput, id = 'airmail') => {
  const {sheet, stamp: corner, seal} = getAirmail(props), edge = boxPath(sheet);
  const writing = boxPath({x: sheet.x + BAND, y: sheet.y + BAND, width: sheet.width - 2 * BAND, height: sheet.height - 2 * BAND});
  return at(SHADOW.x, SHADOW.y, 0, 1, path(edge, C.bgDark, C.bgDark, SHADOW.stroke)) + path(edge, C.paper)
    + `<clipPath id="${id}-sheet"><path d="${edge}"/></clipPath><g clip-path="url(#${id}-sheet)">${path(stripes(sheet, 0), C.sea)}${path(stripes(sheet, 1), C.coral)}</g>`
    + path(edge, 'none', C.ink, OUTER_INK) + path(writing, C.paper, C.ink, INNER_INK) + folds(sheet, props.extras)
    + (props.extras ? waxSeal(seal) + cornerStamp(corner, `${id}-stamp`) : '');
};
