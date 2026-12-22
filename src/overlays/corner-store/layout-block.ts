// The text boxes: a coupon, a sealed snack pack or a bottle cap, by the box's measure. Their geometry,
// in px from the box's corner, their color by size and what the file has to hold.
import type {z} from 'zod';
import {getSize} from '../../sizes';
import type {Sides} from '../../stream-grid';
import {
  getBoxCanvas, minBleedFor, refineCanvas, refineShape, reportSpeed,
  type AssetLayout, type AssetMotion, type Rect,
} from '../shared';
import {ALERT_MAX_SCALE, ALERT_MIN_SECONDS} from '../shared/alert-pop';
import {clamp, farthest, inFile, isGrid, maxSides, refineArea, refineReach, wholeSides} from './layout';
import {LINE_PERIOD, LINE_SPEED, travel} from './motion';
import {pathLength, runningLine, tornEdge, type RunningLine, type Seal} from './parts';
import {cornerStoreBlockFields, type CornerStoreBlockProps} from './schema';

type BoxProps = Pick<CornerStoreBlockProps, 'width' | 'height' | 'shape'>;
type ReachProps = Pick<CornerStoreBlockProps, 'width' | 'height' | 'shape' | 'bleed' | 'ornaments' | 'ornamentOpenSides'>;

export type BlockPiece = 'coupon' | 'pack' | 'cap';
export const blockPiece = ({width, height, shape}: BoxProps): BlockPiece => {
  if (shape === 'circle') return 'cap';
  return width >= 2 * height ? 'coupon' : 'pack';
};

/** A box's drawing, bottom to top: the still art, the line that runs on its outline, the seal that turns and what lies loose on it. */
export type BlockArt = {still: string; line: RunningLine; seal: Seal | null; loose: string};

/** The smallest text area that still holds a word or an icon. */
export const MIN_BLOCK_TEXT = {width: 64, height: 40} as const;

/** A file without bleed holds the flat version: no shadow and nothing loose on it. */
export const isFlat = (props: {bleed: number}) => props.bleed === 0;

export type BlockTone = Exclude<CornerStoreBlockProps['tone'], 'auto'>;
/** The sizes whose own color is not the red of every other box. */
const SIZE_TONES = [['label', 'green'], ['square', 'green'], ['title', 'cream'], ['list', 'orange']] as const satisfies readonly (readonly [string, BlockTone])[];

/** The color of the box. `auto` reads the size by its box and shape, never its bleed, which a pack may change. */
export const blockTone = (props: BoxProps & Pick<CornerStoreBlockProps, 'tone'>): BlockTone => {
  if (props.tone !== 'auto') return props.tone;
  const own = SIZE_TONES.find(([id]) => {
    const size = getSize(id);
    return size.width === props.width && size.height === props.height && size.props?.shape === props.shape;
  });
  return own?.[1] ?? 'red';
};

/** The coupon: notched ends, the seal on the left, the perforation, the text and, on a wide one, the bar code. */
export const couponGeometry = ({width, height, bleed}: {width: number; height: number; bleed: number}) => {
  const small = height < 80;
  const big = width >= 1000;
  const notch = Math.round(clamp(height * 0.18, 11, 34));
  const seal = clamp(height * 0.385, 21, 82);
  // Smaller on the flat coupon, but never taller than a low box: that file has no bleed to hold it.
  const sealRadius = isFlat({bleed}) ? Math.min(34, seal) : seal;
  const sealX = notch + (small ? 8 : 12) + sealRadius;
  const perforationX = Math.round(sealX + sealRadius + (small ? 9 : 12));
  const codeX = big ? width - notch - 18 - Math.round(height * 0.62) : null;
  const left = perforationX + (small ? 12 : 18);
  const right = codeX === null ? Math.round(width - Math.max(notch + 12, width * 0.15)) : codeX - 22;
  const margin = small ? 10 : 17;
  return {
    small, big, line: small ? 5 : 6, notch, sealRadius, sealX, perforationX, codeX,
    text: {x: left, y: margin, width: right - left, height: height - 2 * margin},
  };
};

/** The coupon's outline, `inset` px inside the box, with a notch of this radius bitten into the middle of each end. */
export const couponOutline = ({width, height}: {width: number; height: number}, inset: number, notch: number) => {
  const side = (height - 2 * inset) / 2 - notch;
  return `M${inset} ${inset}H${width - inset}v${side}a${notch} ${notch} 0 0 0 0 ${2 * notch}v${side}H${inset}v${-side}a${notch} ${notch} 0 0 0 0 ${-2 * notch}z`;
};

/** Where the coupon's candy lies: its middle, scale and tilt. On the grid it hangs from the bottom edge, which faces the scene's margin. */
export const couponCandy = (props: {width: number; height: number}, big: boolean, grid: boolean) => ({
  x: props.width - (big ? 62 : grid ? 34 : 31), y: grid ? props.height + 1 : 0,
  scale: grid ? 0.52 : big ? (props.height > 200 ? 1 : 0.88) : 0.56, angle: grid ? 6 : -10,
});

/** The snack pack: crimped ends and a cream label panel, which holds the text. */
export const packGeometry = ({width, height}: {width: number; height: number}) => {
  const panel = {x: 30, y: 72, width: width - 60, height: height - 126};
  return {panel, text: {x: panel.x + 18, y: panel.y + 16, width: panel.width - 42, height: panel.height - 32}};
};

/** The pack's seal, on its top right corner. */
export const packSeal = ({width}: {width: number}) => ({x: width - 28, y: 32, radius: 38});
/** How many teeth each crimped end has: about 15 px each. */
export const packTeeth = (width: number) => Math.round((width - 6) / 15);
/** The pack's outline: teeth that point out at both ends, and sides that bend in, as an air-filled bag's do. */
export const packOutline = ({width, height}: {width: number; height: number}) => {
  const end = width - 6, side = height - 24, bend = 13;
  return `M3 12${tornEdge(packTeeth(width), end, -8)}q${-bend} ${side / 2} 0 ${side}${tornEdge(packTeeth(width), -end, 8)}q${bend} ${-side / 2} 0 ${-side}z`;
};

export const CAP_TEETH = 21;
/** The bottle cap: 21 teeth round a cream disc; the text goes in the square inside the disc. */
export const capGeometry = ({width}: {width: number}) => {
  const small = width < 200;
  const line = small ? 5 : 6;
  const center = width / 2;
  const toothHeight = clamp(width * 0.02, 3.2, 7);
  const rim = center - line / 2 - toothHeight;
  const disc = rim * (small ? 0.8 : 0.79);
  const half = Math.floor((small ? disc - 4 : disc * 0.86) * Math.SQRT1_2) - 2;
  return {small, line, center, toothHeight, rim, disc, text: {x: center - half, y: center - half, width: 2 * half, height: 2 * half}};
};

/** The cap's outline: a circle whose radius waves once per tooth, in 252 straight steps. */
export const capOutline = ({width}: {width: number}) => {
  const {center, rim, toothHeight} = capGeometry({width});
  const points = Array.from({length: 252}, (_, i) => {
    const angle = (i / 252) * 2 * Math.PI, radius = rim + toothHeight * Math.cos(CAP_TEETH * angle);
    return `${(center + Math.cos(angle) * radius).toFixed(1)} ${(center + Math.sin(angle) * radius).toFixed(1)}`;
  });
  return `M${points.join('L')}z`;
};

/** Where the cap's candy lies, on its lower right rim. */
export const capCandy = ({width}: {width: number}) => {
  const {center, rim} = capGeometry({width});
  return {x: center + rim * 0.74, y: center + rim * 0.76, scale: width > 400 ? 1.05 : 0.8, angle: -28};
};

/** The outline each piece is drawn with. */
export const blockOutline = (props: BoxProps & {bleed: number}): string => {
  const piece = blockPiece(props);
  if (piece === 'pack') return packOutline(props);
  if (piece === 'cap') return capOutline(props);
  const {line, notch} = couponGeometry(props);
  return couponOutline(props, line / 2, notch);
};

export const blockText = (props: BoxProps & {bleed: number}): Rect =>
  ({coupon: couponGeometry, pack: packGeometry, cap: capGeometry})[blockPiece(props)](props).text;

/** How far a wrapped candy goes from its center, line and shadow aside, at scale 1: tilted on a top edge and hanging from a bottom one. */
const CANDY_ON_TOP = {along: 71, across: 29.4};
const CANDY_BELOW = {along: 70, across: 25.9};
/** Half the candy's outline, and the flat shadow it drops right and down. */
const CANDY_LINE = 2.5;
const CANDY_SHADOW = 5;
/** How far left of its center the candy on a top edge still covers the paper at the height of the text, line aside, at scale 1. */
const CANDY_OVER_TEXT = 64;

/** Whether the coupon's candy lies on its text: in a narrow or a wide and low coupon, the corner it sits on is not clear of the area. */
const candyOnText = (props: ReachProps): boolean => {
  const {small, big, text} = couponGeometry(props);
  // A candy on the grid hangs below the text.
  if (small || isFlat(props) || props.ornaments === 'none' || isGrid(props)) return false;
  const {x, scale} = couponCandy(props, big, false);
  return x - CANDY_OVER_TEXT * scale - CANDY_LINE < text.x + text.width;
};

const couponReach = (props: ReachProps): Sides => {
  const {small, big} = couponGeometry(props);
  const shadow = small ? 3.5 : 5;
  const paper = {left: 0, top: 0, right: shadow, bottom: shadow};
  if (small || props.ornaments === 'none') return paper;
  const grid = isGrid(props);
  const {x, scale} = couponCandy(props, big, grid);
  const candy = grid ? CANDY_BELOW : CANDY_ON_TOP;
  const across = candy.across * scale + CANDY_LINE;
  return maxSides(paper, {
    left: 0, right: candy.along * scale + CANDY_LINE + CANDY_SHADOW + x - props.width,
    top: grid ? 0 : across, bottom: grid ? across + CANDY_SHADOW + 1 : 0,
  });
};

const capReach = (props: ReachProps): Sides => {
  const {small} = capGeometry(props);
  const shadow = small ? 3.5 : 6;
  const cap = {left: 0, top: 0, right: shadow, bottom: shadow};
  if (small || props.ornaments === 'none') return cap;
  const {x, y, scale} = capCandy(props);
  const loose = CANDY_LINE + CANDY_SHADOW - props.width;
  return maxSides(cap, {left: 0, top: 0, right: x + 69 * scale + loose, bottom: y + 52 * scale + loose});
};

/** How far the box is drawn past itself, per side, at rest. */
export const blockReach = (props: ReachProps): Sides => {
  if (isFlat(props)) return {left: 0, top: 0, right: 0, bottom: 0};
  const piece = blockPiece(props);
  if (piece === 'coupon') return wholeSides(couponReach(props));
  if (piece === 'cap') return wholeSides(capReach(props));
  // The seal sits on the pack's top right corner.
  return props.ornaments === 'none' ? {left: 0, top: 0, right: 6, bottom: 5} : {left: 0, top: 6, right: 15, bottom: 5};
};

/**
 * How far the alert goes past the box at its largest pose, which scales the whole coupon round its
 * center. Per axis, unlike the shared refineAlert: the layout bar's candy hangs 22 px below a 112 px
 * box, and counting those 22 px on its 456 px width would refuse a bar that fits.
 */
export const alertReach = (props: ReachProps): number => {
  const {left, top, right, bottom} = blockReach(props);
  const past = (side: number, outset: number) => (side / 2 + outset) * ALERT_MAX_SCALE - side / 2;
  return Math.max(past(props.width, Math.max(left, right)), past(props.height, Math.max(top, bottom)));
};

const refineCouponAlert = (props: CornerStoreBlockProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (blockPiece(props) !== 'coupon') {
    issue('alert', 'Only a coupon plays the alert: use shape rectangle in a box at least twice as wide as it is tall (--size layout-bar), or turn alert off.');
    return;
  }
  if (props.durationSeconds < ALERT_MIN_SECONDS) {
    issue('durationSeconds', `An alert needs at least ${ALERT_MIN_SECONDS} s for its entrance and exit: use durationSeconds ${ALERT_MIN_SECONDS} or more.`);
  }
  const need = alertReach(props);
  if (need <= props.bleed) return;
  // A file without bleed holds the flat coupon; with one, it gains its shadow and its candy, so the way out counts them.
  const raised = {...props, bleed: Math.max(props.bleed, 2)};
  // With a bleed the candy would come back onto the text of this box, which is refused too.
  const plain = candyOnText(raised);
  const bleed = minBleedFor(alertReach(plain ? {...raised, ornaments: 'none'} : raised));
  issue('alert', `At its ${ALERT_MAX_SCALE}× pop the alert reaches ${Math.ceil(need)} px past the box and the bleed is ${props.bleed} px: raise bleed to ${bleed}${plain ? ' with ornaments none' : ''}, or turn alert off.`);
};

const refineCandy = (props: CornerStoreBlockProps, context: z.RefinementCtx) => {
  if (blockPiece(props) !== 'coupon' || !candyOnText(props)) return;
  context.addIssue({
    code: 'custom', path: ['ornaments'],
    message: `The candy covers the text of a ${props.width}×${props.height} coupon: use ornaments none, or a size that keeps them apart (${couponGeometry(props).big ? 'lower-third is 1200×160' : 'label is 480×96'}).`,
  });
};

/** The colors each piece does not come in, with the way out. */
const refineTone = (props: CornerStoreBlockProps, context: z.RefinementCtx) => {
  const issue = (message: string) => context.addIssue({code: 'custom', path: ['tone'], message});
  const piece = blockPiece(props);
  if (props.tone === 'orange' && piece === 'coupon') issue('A coupon has no orange tone: use red, green, cream or auto.');
  if (props.tone === 'cream' && piece !== 'coupon') {
    issue(`The ${piece === 'pack' ? 'snack pack' : 'bottle cap'} has no cream tone, its label is cream already: use red, green, orange or auto.`);
  }
};

export const getCornerStoreBlockLayout = (props: CornerStoreBlockProps): AssetLayout => ({
  ...getBoxCanvas(props),
  content: inFile(blockText(props), props.bleed),
  // The largest pose of an alert is part of what the file draws.
  outset: props.alert ? Math.ceil(alertReach(props)) : farthest(blockReach(props)),
});

/** The speed the line shows on the piece's real outline, notches and teeth included. */
export const getCornerStoreBlockMotion = (props: CornerStoreBlockProps): AssetMotion => {
  const outline = blockOutline(props);
  const {speed} = travel({frame: 0, frames: 1, seconds: props.durationSeconds}, LINE_SPEED, LINE_PERIOD);
  return {strokeSpeed: reportSpeed((speed * pathLength(outline)) / runningLine(outline, 0).length), fillSpeed: 0};
};

export const cornerStoreBlockSchema = cornerStoreBlockFields.superRefine((props, context) => {
  refineCanvas(props, context);
  if (!refineShape({...props, radius: 0}, 'circle-sm, circle or circle-lg', context)) return;
  refineTone(props, context);
  refineArea(blockText(props), MIN_BLOCK_TEXT, 'the text',
    {coupon: 'label-sm is 320×64', pack: 'card is 640×360', cap: 'circle-sm is 160×160'}[blockPiece(props)], context);
  refineReach(props, blockReach(props), blockReach({...props, ornaments: 'none'}), context);
  refineCandy(props, context);
  if (props.alert) refineCouponAlert(props, context);
});
