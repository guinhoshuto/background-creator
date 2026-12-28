import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {
  FRAME_FITS, getBoxCanvas, guidesField, inscribedRect, overlayBoxFields, refineCanvas,
  refineShape, reportSpeed, roundRect, shapeField, type AssetLayout, type AssetMotion, type Rect,
} from '../shared';
import {inFile, refineArea, refineReach} from '../corner-store/layout';
import {transport} from './radio';
import {chatHeader, drop, head, rail, rim, ticketStub} from './tape';

const fields = (kind: 'chat' | 'block' | 'border') => {
  const {width, height, bleed} = getSize(kindPolicies[kind].defaultSizeId!);
  return {
    ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
    durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
    transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
    backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#171A15'),
    ...overlayBoxFields({width, height, bleed}),
    guides: guidesField(),
    ornaments: z.enum(['radio','none']).describe('Receiver dials and station stamp or a plain roll of tape').default('radio'),
    ornamentOpenSides: z.array(z.enum(['left','top','right','bottom'])).max(4)
      .describe('Sides on the outer grid margin. All versions keep the same narrow edge').default([]),
  };
};

const flat = z.literal(0).describe('Flat print. Leave this effect at zero').default(0);
const chatFields = z.object(fields('chat'));
const blockFields = z.object({
  ...fields('block'), shape: shapeField('A rectangular ticket or a round dial'), glow: flat, halo: flat, depth: flat,
});
const frameFields = z.object({
  ...fields('border'),
  fit: z.enum(FRAME_FITS).describe('Outside the window or inside a full screen').default('window'),
  shape: shapeField('Rectangle with square corners or a circle around a round camera'),
  radius: z.number().min(0).describe('Radius of the circular OBS mask. Zero on rectangular windows').default(0),
  mask: z.boolean().describe('Export the white camera disc on transparency as a PNG at bleed zero').default(false),
});

export type Chat = z.infer<typeof chatFields>;
export type Block = z.infer<typeof blockFields>;
export type Frame = z.infer<typeof frameFields>;
const checkBleed = (p: Chat, n: number, ctx: z.RefinementCtx) => {
  const extent = {top:n,left:n,bottom:n,right:n};
  refineReach(p, extent, extent, ctx);
};
const inset = (b: Rect,m: number): Rect => ({x:b.x+m,y:b.y+m,width:b.width-2*m,height:b.height-2*m});

export const chatLayout = (p: Chat): AssetLayout => ({
  ...getBoxCanvas(p), outset: drop,
  header: inFile(p.ornaments === 'radio'
    ? {x:48, y:4, width:p.width-176, height:chatHeader-8}
    : {x:12, y:4, width:p.width-24, height:chatHeader-8},p.bleed),
  content: inFile({x:10, y:chatHeader+6, width:p.width-20, height:p.height-chatHeader-24},p.bleed),
});
export const chatSchema = chatFields.superRefine((p,ctx) => {
  refineCanvas(p,ctx);
  refineArea(p,{width:280,height:220},'the tape','chat-compact is 360×480',ctx);
  checkBleed(p,drop,ctx);
});

export const blockLayout = (p: Block): AssetLayout => {
  const layout = getBoxCanvas(p);
  if (p.shape === 'circle') {
    const face = inset(layout.box,rim+3);
    return {...layout,content:inscribedRect(roundRect(face,face.width/2)),outset:0};
  }
  const stub = p.ornaments === 'radio';
  const large = p.height>=200;
  const meter = p.width>=600 || large;
  const x = stub ? ticketStub(p.height)+12 : 12;
  const top = stub && large ? 24 : 8;
  const bottom = stub ? (meter ? 38 : 8) : 15;
  return {...layout,outset:p.bleed ? drop : 0,content:inFile({
    x, y:top,width:p.width-x-(stub && !meter ? 48 : 12),height:p.height-top-bottom,
  },p.bleed)};
};
export const blockSchema = blockFields.superRefine((p,ctx) => {
  refineCanvas(p,ctx);
  if (!refineShape({...p,radius:0},'circle-sm, circle or circle-lg',ctx)) return;
  const layout = blockLayout(p);
  refineArea(layout.content,{width:64,height:40},'the label','label-sm is 320×64',ctx);
  checkBleed(p,layout.outset,ctx);
});

export const frameLayout = (p: Frame): AssetLayout => {
  const {box,canvas} = getBoxCanvas(p);
  if (p.mask) return {box,canvas,content:box,outset:0};
  const screen = p.fit === 'screen';
  const round = p.shape === 'circle';
  const content = screen ? inset(box,rail) : box;
  const hole = round ? inscribedRect(roundRect(box,p.width/2)) : content;
  return {box,canvas,content,hole,outset:screen ? 0 : round ? rim : head};
};
export const maskFor = (p: Frame): Record<string,unknown> | null => p.mask || p.shape !== 'circle' ? null : {
  width:p.width, height:p.height, shape:p.shape, radius:p.width/2, fit:'window', mask:true,
  bleed:0, outputFormat:'png', transparent:true,
};
export const frameSchema = frameFields.superRefine((p,ctx) => {
  refineCanvas(p,ctx);
  if (!refineShape(p,'webcam-round',ctx)) return;
  const error = (field:string,message:string) => ctx.addIssue({code:'custom',path:[field],message});
  if (p.mask && (p.shape!=='circle'||p.fit!=='window'||p.bleed||p.outputFormat!=='png'||!p.transparent))
    error('mask','Use a circle window, bleed 0, PNG and transparency for a round camera mask. Square corners need none.');
  if (p.radius!==0 && (!p.mask || p.radius!==p.width/2)) error('radius','Use radius 0 or half the width on a circular mask.');
  if (p.fit==='screen' && (p.bleed || p.shape!=='rectangle')) error('fit','Use bleed 0 and a rectangle for the full screen.');
  const layout = frameLayout(p);
  refineArea(layout.content,{width:224,height:108},'the window','webcam-4x3 is 480×360',ctx);
  checkBleed(p,layout.outset,ctx);
});

export const motion = (p: Chat | Block | Frame): AssetMotion => {
  if ('mask' in p && p.mask) return {strokeSpeed:0,fillSpeed:0};
  const {speed} = transport({frame:0,frames:1,seconds:p.durationSeconds});
  const round = 'shape' in p && p.shape === 'circle';
  const length = Math.PI * (p.width + ('fit' in p ? rim : -rim));
  const factor = round ? length / (72*Math.max(4,Math.round(length/72))) : 1;
  return {strokeSpeed:reportSpeed(speed*factor),fillSpeed:0};
};
