// The text boxes: a strip with two slips, a label with one, or a round cutout. Their geometry, in px from
// the box's corner, the papers each size takes and what the file has to hold.
import type {z} from 'zod';
import {getSize} from '../../sizes';
import type {Sides} from '../../stream-grid';
import {getBoxCanvas, refineCanvas, refineShape, type AssetLayout, type AssetMotion, type Rect} from '../shared';
import {ALERT_REACH, ALERT_TEXTS, refineAlert} from './layout-alert';
import {STILL_MOTION, farthest, inFile, leaning, refineArea, refineReach} from './layout';
import {cutPasteZineBlockFields, type CutPasteZineBlockProps} from './schema';

type BoxProps = Pick<CutPasteZineBlockProps, 'width' | 'height' | 'shape' | 'build' | 'bleed'>;

export type StripBuild = 'news' | 'blue' | 'xerox';
export type BlockPiece = StripBuild | 'label' | 'disc';

/** The sizes `auto` makes of newspaper. */
const NEWS_SIZES = ['layout-bar', 'lower-third'] as const;
/** What a box is made of. `auto` reads the size by its box, never its bleed, which a pack may change. */
export const blockPiece = ({width, height, shape, build}: Omit<BoxProps, 'bleed'>): BlockPiece => {
  if (shape === 'circle') return 'disc';
  if (build !== 'auto') return build;
  const news = NEWS_SIZES.map(getSize).some((size) => size.width === width && size.height === height);
  return news ? 'news' : 'label';
};

const isStrip = (piece: BlockPiece): piece is StripBuild => piece !== 'label' && piece !== 'disc';

/** The smallest text area that still holds a word or an icon. */
const MIN_BLOCK_TEXT = {width: 60, height: 24} as const;
/** The narrowest strip: below it the slip for the label, up to 211 px wide, would reach the far end. */
const MIN_STRIP_WIDTH = 240;

/** A lower label is drawn with less on each sheet: pink paper under it and no blue one. */
export const isSmallLabel = (height: number) => height < 80;

const LABEL_SLIP: Readonly<Record<StripBuild, number>> = {news: 178, blue: 160, xerox: 134};
const NAME_SLIP: Readonly<Record<StripBuild, number>> = {news: 0.68, blue: 0.565, xerox: 0.6};
/** The straight rectangles where text fits: the slip for the name, and on a strip the small one for its label. */
export const slipAreas = (piece: StripBuild | 'label', width: number, height: number): {label: Rect | null; name: Rect} => {
  if (piece === 'label') {
    return {label: null, name: isSmallLabel(height)
      ? {x: 34, y: 15, width: width - 84, height: height - 30}
      : {x: 50, y: 23, width: width - 128, height: height - 46}};
  }
  return {
    label: {x: 24, y: 15, width: LABEL_SLIP[piece], height: 21},
    name: {x: 30, y: 51, width: Math.round(width * NAME_SLIP[piece]), height: height - 68},
  };
};

/** The round cutout: a ring of photocopy round a white disc; the text goes in the square inside the disc. */
export const discGeometry = (width: number) => {
  const ring = width < 240 ? 13 : 16 + width * 0.022;
  const radius = width / 2 - ring - 3;
  const side = Math.floor((radius * Math.SQRT2) / 2) * 2;
  return {ring, radius, text: {x: (width - side) / 2, y: (width - side) / 2, width: side, height: side}};
};

/** How far in the paper is drawn, on every side, in a file without bleed: it holds the paper's torn edge, and there is no shadow. */
const FLAT_INSET = 12;
/** The labels whose paper goes no further than FLAT_INSET past their box, and whose shadow fits the bleed of 24 they are sold with. */
const isLowLabel = (width: number, height: number) => width <= 480 && height <= 160;
/** A label or a cutout without bleed. The other papers go further out than FLAT_INSET, so they need their bleed. */
export const isFlat = (props: BoxProps) => {
  if (props.bleed !== 0) return false;
  const piece = blockPiece(props);
  return piece === 'disc' || (piece === 'label' && isLowLabel(props.width - 2 * FLAT_INSET, props.height - 2 * FLAT_INSET));
};
/** The box the papers are drawn for: the whole one, or what the inset of a flat file leaves. */
export const blockDrawing = (props: BoxProps): Rect => {
  const inset = isFlat(props) ? FLAT_INSET : 0;
  return {x: inset, y: inset, width: props.width - 2 * inset, height: props.height - 2 * inset};
};

/** The text areas of a box: the name, which the file reports, and the label of a strip. */
export const blockTexts = (props: BoxProps): {label: Rect | null; name: Rect} => {
  const {x, y, width, height} = blockDrawing(props), piece = blockPiece(props);
  const {label, name} = piece === 'disc' ? {label: null, name: discGeometry(width).text} : slipAreas(piece, width, height);
  const moved = (area: Rect) => ({...area, x: area.x + x, y: area.y + y});
  return {label: label && moved(label), name: moved(name)};
};

export const blockReach = (props: BoxProps): Sides => {
  if (isFlat(props)) return {left: 0, top: 0, right: 0, bottom: 0};
  const {width, height} = props;
  switch (blockPiece(props)) {
    case 'news': return leaning({left: 7, top: 11, right: 21, bottom: 19}, 0.9, height, 300);
    case 'blue': return leaning({left: 11, top: 1, right: 14, bottom: 18}, 0.6, height, 300);
    case 'xerox': return leaning({left: 8, top: 8, right: 15, bottom: 26}, 1, height, 300);
    case 'disc': return width < 240 ? {left: 6, top: 3, right: 9, bottom: 12} : {left: 7, top: 12, right: 17, bottom: 19};
    case 'label':
      if (isSmallLabel(height)) return {left: 5, top: 7, right: 12, bottom: 19};
      if (isLowLabel(width, height)) return {left: 5, top: 10, right: 18, bottom: 24};
      return leaning({left: 10, top: 10, right: 21, bottom: 30}, 0.7, height, 720);
  }
};

export const getCutPasteZineBlockLayout = (props: CutPasteZineBlockProps): AssetLayout => ({
  ...getBoxCanvas(props),
  content: inFile(props.alert === 'none' ? blockTexts(props).name : ALERT_TEXTS[props.alert].name, props.bleed),
  outset: farthest(props.alert === 'none' ? blockReach(props) : ALERT_REACH),
});

export const getCutPasteZineBlockMotion = (): AssetMotion => STILL_MOTION;

/** The boxes each build cannot be pasted for, with the way out. */
const refineBuild = (props: CutPasteZineBlockProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.shape === 'circle' && props.build !== 'auto') {
    issue('build', `A circle is always the round cutout and has no ${props.build} build: use build auto, or shape rectangle.`);
    return;
  }
  if ((props.build === 'blue' || props.build === 'xerox') && props.width < 2 * props.height) {
    issue('build', `The ${props.build} build is a strip, at least twice as wide as it is tall (the box is ${props.width}×${props.height}): use build label or news, or a wider box (--size layout-bar).`);
  }
  if (isStrip(blockPiece(props)) && props.width < MIN_STRIP_WIDTH) {
    issue('width', `A strip needs ${MIN_STRIP_WIDTH} px or more for the slip of its label (the box is ${props.width} px wide): use build label or a wider box (--size layout-bar).`);
  }
};

export const cutPasteZineBlockSchema = cutPasteZineBlockFields.superRefine((props, context) => {
  refineCanvas(props, context);
  if (props.alert !== 'none') {
    refineAlert(props, context);
    return;
  }
  if (!refineShape({...props, radius: 0}, 'circle-sm, circle or circle-lg', context)) return;
  refineBuild(props, context);
  const piece = blockPiece(props);
  refineArea(blockTexts(props).name, MIN_BLOCK_TEXT, 'the text',
    piece === 'disc' ? 'circle-sm is 160×160' : piece === 'label' ? 'label-sm is 320×64' : 'layout-bar is 456×112', context);
  refineReach(props, blockReach(props), context);
});
