import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {
  FRAME_FITS, getBoxCanvas, guidesField, inscribedRect, overlayBoxFields, radiusField,
  refineCanvas, refineShape, roundRect, shapeField, type AssetLayout, type Rect,
} from '../shared';
import {period, sand} from './art';

const fields = (kind: 'chat' | 'block' | 'border') => ({
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(period),
  transparent: z.boolean().describe('Leave the bleed and the window clear in PNG, MOV and WebM').default(true),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(sand),
  ...overlayBoxFields(getSize(kindPolicies[kind].defaultSizeId!)),
  guides: guidesField(),
  ornaments: z.boolean().describe('Printed index marks, nameplate and fixed captions').default(true),
  ornamentOpenSides: z.array(z.enum(['left', 'top', 'right', 'bottom'])).max(4)
    .describe('The layout grid records which sides face the screen margin').default([]),
});
const flat = z.literal(0).describe('No light or extrusion on a flat print').default(0);
const chatFields = z.object(fields('chat'));
const blockFields = z.object({...fields('block'), glow: flat, halo: flat, depth: flat, shape: shapeField('Rectangle or circular seal')});
const frameFields = z.object({
  ...fields('border'), shape: shapeField('Rectangle or circular camera'),
  fit: z.enum(FRAME_FITS).describe('Window outside the picture, or screen inside the canvas').default('window'),
  radius: radiusField(0, 'The disc radius in a round mask. Rectangular frames have square corners'),
  mask: z.boolean().describe('White disk for a round camera. Export PNG with no bleed').default(false),
});
export type Chat = z.infer<typeof chatFields>;
export type Block = z.infer<typeof blockFields>;
export type Frame = z.infer<typeof frameFields>;

export const chatLayout = (p: Chat): AssetLayout => {
  const {canvas, box} = getBoxCanvas(p), {x, y, width, height} = box;
  return {canvas, box, outset: 4, header: p.ornaments ? null : {x: x + 16, y: y + 8, width: width - 32, height: 62},
    content: {x: x + 18, y: y + 96, width: width - 36, height: height - 120}};
};
export const blockLayout = (p: Block): AssetLayout => {
  const {canvas, box} = getBoxCanvas(p), {x, y, width, height} = box, left = p.ornaments ? 88 : 16;
  if (p.shape === 'circle') return {canvas, box, outset: 0,
    content: inscribedRect(roundRect({x: x + 22, y: y + 22, width: width - 44, height: height - 44}, width / 2 - 22))};
  return {canvas, box, outset: Math.min(4, p.bleed), content: {x: x + left, y: y + 8, width: width - left - 16, height: height - 26}};
};
export const frameLayout = (p: Frame): AssetLayout => {
  const {canvas, box} = getBoxCanvas(p);
  if (p.mask) return {canvas, box, outset: 0, content: box};
  const screen = p.fit === 'screen', round = p.shape === 'circle';
  const content: Rect = screen ? {x: 12, y: 12, width: p.width - 24, height: p.height - 24} : box;
  return {canvas, box, content, hole: round ? inscribedRect(roundRect(box, p.width / 2)) : content, outset: screen ? 0 : round ? 22 : 42};
};

const check = (props: Chat, context: z.RefinementCtx, layout: AssetLayout, minWidth: number, minHeight: number) => {
  refineCanvas(props, context);
  const issue = (field: string, message: string) => context.addIssue({code: 'custom', path: [field], message});
  if (props.bleed < layout.outset) issue('bleed', `The print needs room. Increase bleed to ${layout.outset} px or more.`);
  if (props.width < minWidth) issue('width', `Increase width to at least ${minWidth} px for the index.`);
  if (props.height < minHeight) issue('height', `Increase height to at least ${minHeight} px for the text or window.`);
};
export const chatSchema = chatFields.superRefine((p, ctx) => check(p, ctx, chatLayout(p), 308, 200));
export const blockSchema = blockFields.superRefine((p, ctx) => {
  refineShape({...p, radius: 0}, 'circle', ctx);
  check(p, ctx, blockLayout(p), 144, 56);
});
export const frameSchema = frameFields.superRefine((p, ctx) => {
  const round = p.shape === 'circle';
  refineShape(p, 'webcam-round', ctx);
  check(p, ctx, frameLayout(p), round ? 144 : 320, 96);
  const issue = (message: string) => ctx.addIssue({code: 'custom', message});
  if (p.fit === 'screen' && (round || p.bleed)) issue('For a screen use shape rectangle and bleed 0.');
  if (p.mask && (!round || p.bleed || p.outputFormat !== 'png' || !p.transparent)) issue('Use a round window, bleed 0, PNG and transparent true for a mask.');
  if (p.radius && (!p.mask || p.radius !== p.width / 2)) issue('Use radius 0, or half the width for a round mask.');
});
export const getMask = (p: Frame) => p.mask || p.shape !== 'circle' ? null : {
  width: p.width, height: p.height, shape: p.shape, radius: p.width / 2, fit: 'window',
  mask: true, bleed: 0, outputFormat: 'png', transparent: true,
};
