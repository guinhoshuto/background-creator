import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {
  FRAME_FITS, getBoxCanvas, guidesField, inscribedRect, overlayBoxFields, radiusField, refineCanvas, refineShape,
  reportSpeed, shapeField, type AssetLayout,
} from '../shared';
import {inFile, refineArea} from '../corner-store/layout';
import {blockText, chatText, frameTrackLength, frameWidth, windowOf} from './panels';

const timing = {
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#171421'),
};
const flat = (what: string) => z.literal(0).describe('Hard shell with zero ' + what).default(0);
const panel = (kind: 'chat' | 'block' | 'border') => {
  const {width, height, bleed} = getSize(kindPolicies[kind].defaultSizeId!);
  return {
    ...timing, ...overlayBoxFields({width, height, bleed}), guides: guidesField(),
    ornaments: z.enum(['tape', 'none']).describe('Printed splices and hardware details, or a clean label').default('tape'),
    ornamentOpenSides: z.array(z.enum(['left', 'top', 'right', 'bottom'])).max(4).describe('Sides facing the outside of the stream grid').default([]),
    glow: flat('glow'), halo: flat('halo'), depth: flat('extra depth'),
  };
};
const minBleed = (bleed: number, need: number, ctx: z.RefinementCtx) => {
  if (bleed < need) ctx.addIssue({code: 'custom', path: ['bleed'], message: `Use bleed ${need} or more to keep the entire case.`});
};
export const chatSchema = z.object(panel('chat')).superRefine((p, ctx) => {
  refineCanvas(p, ctx);
  minBleed(p.bleed, 10, ctx);
  refineArea(p, {width: 300, height: 296}, 'the index', 'chat-compact is 360×480', ctx);
});
export const blockSchema = z.object({
  ...panel('block'),
  shape: shapeField('Rectangle for a sleeve or a label, circle for a reel'),
  tone: z.enum(['pink', 'gold', 'sky']).describe('Label stock for follows, subscriptions or tips').default('pink'),
  alert: z.boolean().describe('One insert, hold and eject cycle on a wide label').default(false),
}).superRefine((p, ctx) => {
  refineCanvas(p, ctx);
  if (!refineShape({...p, radius: 0}, 'circle-sm, circle or circle-lg', ctx)) return;
  if (p.alert && (p.width < 2 * p.height || p.durationSeconds < 1.5)) {
    ctx.addIssue({code: 'custom', path: ['alert'], message: 'Use a wide alert label (layout-bar or lower-third) and at least 1.5 seconds.'});
  }
  const circle = p.shape === 'circle', wide = p.width >= p.height * 2;
  const minimum = p.alert ? [420, 112] : circle ? [160, 160] : wide ? [240, 64] : [240, 200];
  refineArea(p, {width: minimum[0], height: minimum[1]}, 'the box', 'choose a named block size', ctx);
});
export const frameSchema = z.object({
  ...panel('border'),
  fit: z.enum(FRAME_FITS).describe('Draw outside a window or inside a full screen').default('window'),
  shape: shapeField('A square-cornered window or a round lens'),
  mask: z.boolean().describe('Export the white disc for a round camera as a transparent PNG').default(false),
  radius: radiusField(0, 'Mask radius in pixels for the round camera'),
}).superRefine((p, ctx) => {
  refineCanvas(p, ctx);
  if (!refineShape(p, 'webcam-round-sm, webcam-round or webcam-round-lg', ctx)) return;
  const issue = (field: string, message: string) => ctx.addIssue({code: 'custom', path: [field], message});
  if (p.mask) {
    if (p.shape !== 'circle' || p.fit !== 'window') issue('shape', 'Only round cameras need a mask. Choose webcam-round and fit window.');
    if (p.outputFormat !== 'png' || !p.transparent || p.bleed !== 0) issue('mask', 'Export the mask as a transparent PNG with bleed 0.');
    return;
  }
  if (p.fit === 'screen') {
    if (p.shape === 'circle') issue('shape', 'Use rectangle on a full screen, or fit window for a round camera.');
    if (p.bleed !== 0) issue('bleed', 'Screen frames draw inwards. Use bleed 0.');
  } else minBleed(p.bleed, p.shape === 'circle' ? 28 : 42, ctx);
  refineArea(windowOf(p), {width: 244, height: 112}, 'the window', 'layout-cam-16x9 is 340×192', ctx);
});
export const stickerSchema = z.object({
  ...timing,
  item: z.enum(['cassette', 'mark', 'transport']).describe('A video cassette, a ruled label, or the transport keys').default('cassette'),
});

export type ChatProps = z.infer<typeof chatSchema>;
export type BlockProps = z.infer<typeof blockSchema>;
export type FrameProps = z.infer<typeof frameSchema>;
export type StickerProps = z.infer<typeof stickerSchema>;

export const chatLayout = (p: ChatProps): AssetLayout => ({
  ...getBoxCanvas(p), content: inFile(chatText(p), p.bleed), outset: 10,
  header: inFile({x: 21, y: 15, width: p.width - (p.ornaments === 'none' ? 42 : 181), height: 83}, p.bleed),
});
export const blockLayout = (p: BlockProps): AssetLayout => ({
  ...getBoxCanvas(p), content: inFile(blockText(p), p.bleed), outset: 0,
});
export const frameLayout = (p: FrameProps): AssetLayout => {
  const {box, canvas} = getBoxCanvas(p);
  if (p.mask) return {box, canvas, content: {...box}, outset: 0};
  const {radius, ...window} = windowOf(p);
  return {box, canvas, content: inFile(window, p.bleed), hole: inFile(inscribedRect({...window, radius}), p.bleed),
    outset: p.fit === 'screen' ? 0 : p.shape === 'circle' ? 28 : 42};
};
export const maskFor = (p: FrameProps) => p.shape !== 'circle' || p.fit !== 'window' || p.mask ? null : ({
  width: p.width, height: p.height, radius: p.width / 2, shape: 'circle', fit: 'window', mask: true, bleed: 0, outputFormat: 'png', transparent: true,
});

export const panelMotion = (p: FrameProps | ChatProps | BlockProps) => {
  const distance = 'mask' in p && p.mask ? 0 :
    'shape' in p && p.shape === 'circle' ? Math.PI * (p.width + ('fit' in p ? 28 : -28)) :
    'fit' in p ? 2 * frameTrackLength(frameWidth(p)) :
    'alert' in p ? 2 * (p.width - (p.alert ? 48 : 54)) : 2 * (p.width - 42);
  return {strokeSpeed: reportSpeed(distance / p.durationSeconds), fillSpeed: 0};
};
