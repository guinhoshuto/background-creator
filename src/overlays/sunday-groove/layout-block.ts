// The text boxes' schema and layout: the tone of each size, what is refused and what the file has to hold. The geometry is in
// geometry-block.ts.
import type {z} from 'zod';
import {getSize} from '../../sizes';
import {getBoxCanvas, minBleedFor, refineCanvas, refineShape, type AssetLayout, type AssetMotion} from '../shared';
import type {Sides} from './geometry';
import {
  alertGeometry, alertReach, alertThread, blockPiece, blockReach, blockText, cardGeometry, labelFlower, ringPath, sleeveGeometry, type BlockBox, type BlockProps,
} from './geometry-block';
import {CARD_BANDS, CARD_COLORS} from './card';
import {farthest, inFile, lightMotion, refineArea, refineReach, wholeSides} from './layout';
import {flowSpeed} from './layout-chat';
import {ALERT_MIN_SECONDS, ARC_SETS, PETAL_STEPS, RAY_PERIODS, RECORD_TURNS} from './motion';
import type {Tone} from './palette';
import {FLOWER_PETALS, RECORD_LABEL} from './parts';
import {sundayGrooveBlockFields, type SundayGrooveBlockProps} from './schema';
import {COOL_BANDS, FOOT_MESH, FOOT_MESHES, MAIN_RAYS} from './sleeve';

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

/** What flows on a sleeve, in px/s: its art at its outer edge, or, on one too low for art, the label of its record or the dots. */
const sleeveFlow = (props: BlockProps, tone: Tone, seconds: number) => {
  const {art, record} = sleeveGeometry(props, tone);
  if (!art) return record ? flowSpeed(Math.PI * 2 * record.radius * RECORD_LABEL, RECORD_TURNS, seconds) : flowSpeed(FOOT_MESH, FOOT_MESHES, seconds);
  if (tone === 'cool') return flowSpeed(COOL_BANDS.colors.length * COOL_BANDS.band * art.radius, ARC_SETS, seconds);
  const rim = Math.PI * 2 * art.radius;
  return tone === 'main' ? flowSpeed(rim / MAIN_RAYS, RAY_PERIODS, seconds) : flowSpeed(rim / FLOWER_PETALS, PETAL_STEPS, seconds);
};
/** The speed of what moves: a light on a stroke, the alert's thread or a plain round box's ring; elsewhere, what flows in the fill. */
export const getSundayGrooveBlockMotion = (props: SundayGrooveBlockProps): AssetMotion => {
  const seconds = props.durationSeconds, flower = labelFlower(props);
  if (props.alert) return lightMotion([alertThread(props)], seconds);
  switch (blockPiece(props)) {
    case 'sleeve': return {strokeSpeed: 0, fillSpeed: sleeveFlow(props, blockTone(props), seconds)};
    case 'card': return {strokeSpeed: 0, fillSpeed: flowSpeed(CARD_COLORS * CARD_BANDS.big * cardGeometry(props).big.radius, ARC_SETS, seconds)};
    case 'label': return flower
      ? {strokeSpeed: 0, fillSpeed: flowSpeed((Math.PI * 2 * flower.radius) / FLOWER_PETALS, PETAL_STEPS, seconds)}
      : lightMotion([ringPath(props)], seconds);
  }
};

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
