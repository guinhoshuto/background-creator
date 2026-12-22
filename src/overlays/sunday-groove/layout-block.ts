// The text boxes' schema and layout: the tone of each size, what is refused and what the file has to hold. The geometry is in
// geometry-block.ts.
import type {z} from 'zod';
import {getSize} from '../../sizes';
import {getBoxCanvas, minBleedFor, refineCanvas, refineShape, type AssetLayout, type AssetMotion} from '../shared';
import type {Sides} from './geometry';
import {alertGeometry, alertReach, blockOutline, blockPiece, blockReach, blockText, type BlockBox, type BlockProps} from './geometry-block';
import {farthest, inFile, lightMotion, refineArea, refineReach, wholeSides} from './layout';
import {ALERT_MIN_SECONDS} from './motion';
import type {Tone} from './palette';
import {boxOutline} from './parts';
import {sundayGrooveBlockFields, type SundayGrooveBlockProps} from './schema';

/** The smallest text area that still holds a word or an icon. */
export const MIN_BLOCK_TEXT = {width: 64, height: 40} as const;

/** The sizes whose own tone is not the main one. */
const SIZE_TONES = [['label', 'warm'], ['lower-third', 'cool']] as const satisfies readonly (readonly [string, Tone])[];
/** The sizes the alert is drawn for. */
export const ALERT_SIZES = ['lower-third', 'layout-bar'] as const;

/** Whether the box is a named size's, by its measure and shape, never its bleed, which a pack may change. */
const isSize = (id: string, {width, height, shape}: BlockBox) => {
  const size = getSize(id);
  return size.width === width && size.height === height && size.props?.shape === shape;
};

/** The approved alert has the main colour on both of its sizes. */
export const blockTone = (props: BlockBox & Pick<SundayGrooveBlockProps, 'tone'> & {alert?: boolean}): Tone =>
  (props.tone === 'auto' ? (!props.alert && SIZE_TONES.find(([id]) => isSize(id, props))?.[1]) || 'main' : props.tone);

/** How far the box is drawn past itself, in whole px. */
export const blockSides = (props: BlockProps): Sides => wholeSides(blockReach(props));
export const alertSides = (props: {width: number; height: number}): Sides => wholeSides(alertReach(props));

const refineAlert = (props: SundayGrooveBlockProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (!ALERT_SIZES.some((id) => isSize(id, props))) {
    issue('alert', `The alert is drawn for two sizes only: use --size ${ALERT_SIZES.join(' or ')}, or turn alert off.`);
    return;
  }
  if (props.durationSeconds < ALERT_MIN_SECONDS) {
    issue('durationSeconds', `The alert needs at least ${ALERT_MIN_SECONDS} s to come in, be read and leave: use durationSeconds ${ALERT_MIN_SECONDS} or more.`);
  }
  const need = farthest(alertSides(props));
  if (need > props.bleed) {
    issue('alert', `At the top of its pop the alert reaches ${need} px past the box and the bleed is ${props.bleed} px: use bleed ${minBleedFor(need)} or more, or turn alert off.`);
  }
};

export const getSundayGrooveBlockLayout = (props: SundayGrooveBlockProps): AssetLayout => ({
  ...getBoxCanvas(props),
  // The banner is the alert's text area.
  content: inFile(props.alert ? alertGeometry(props).text : blockText(props, blockTone(props)), props.bleed),
  outset: farthest(props.alert ? alertSides(props) : blockSides(props)),
});

const bannerOutline = (props: BlockBox) => {
  const {banner} = alertGeometry(props);
  return boxOutline(banner, banner.radius, banner.line);
};
/** The light runs on the contour of the sleeve, the card or the label; on the alert, on the banner's, at the same speed. */
export const getSundayGrooveBlockMotion = (props: SundayGrooveBlockProps): AssetMotion =>
  lightMotion([props.alert ? bannerOutline(props) : blockOutline(props, blockTone(props))], props.durationSeconds);

export const sundayGrooveBlockSchema = sundayGrooveBlockFields.superRefine((props, context) => {
  refineCanvas(props, context);
  if (!refineShape({...props, radius: 0}, 'circle-sm, circle or circle-lg', context)) return;
  if (props.alert) {
    refineAlert(props, context);
    return;
  }
  refineArea(blockText(props, blockTone(props)), MIN_BLOCK_TEXT, 'the text',
    {sleeve: 'label-sm is 320×64', card: 'card is 640×360', label: 'circle-sm is 160×160'}[blockPiece(props)], context);
  refineReach(props, blockSides(props), blockSides({...props, ornaments: 'none'}), context);
});
