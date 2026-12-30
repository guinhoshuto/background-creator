import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {
  blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, maskFor,
  motion, type Block, type Chat, type Frame,
} from './layout';
import {at, disc, ink, type Clock} from './radio';
import {chatArt, rim, screenArt, ticketArt, wheel, windowArt} from './tape';

export const receiverAt = (p: Chat | Block | Frame, clock: Clock) => {
  const {width:w,height:h} = p;
  const extras = p.ornaments === 'radio';
  if (!('shape' in p)) return chatArt(w,h,extras,clock);
  if (p.shape === 'circle') {
    const r = w/2;
    if ('fit' in p) return at(r,r,wheel(r+rim,extras,clock));
    return at(r,r,disc(0,0,r,ink)+wheel(r,extras,clock));
  }
  if (!('fit' in p)) return ticketArt(w,h,extras,clock,undefined,p.bleed === 0);
  return p.fit === 'screen' ? screenArt(w,h,clock) : windowArt(w,h,extras,clock);
};

export const ReceiverFrame = ({p,clock}: {p: Chat | Block | Frame; clock: Clock}) => {
  const layout = 'fit' in p ? frameLayout(p) : 'shape' in p ? blockLayout(p) : chatLayout(p);
  return (
    <OverlayCanvas key={clock.frame} props={p} width={layout.canvas.width} height={layout.canvas.height}
      layout={layout} guides={p.guides} idPrefix="late-signal">
      {'mask' in p && p.mask
        ? <circle cx={p.width/2} cy={p.height/2} r={p.width/2} fill="#FFFFFF" data-mask="true" />
        : <g transform={`translate(${p.bleed} ${p.bleed})`} dangerouslySetInnerHTML={{__html:receiverAt(p,clock)}} />}
    </OverlayCanvas>
  );
};

const Receiver = (p: Chat | Block | Frame) => {
  const clock = {frame:useCurrentFrame(),frames:useVideoConfig().durationInFrames,seconds:p.durationSeconds};
  return <ReceiverFrame p={p} clock={clock}/>;
};
export const lateSignalChatCatalogEntry = {
  id:'LateSignalChat',kind:'chat',schema:chatSchema,component:(props:Chat) => <Receiver {...props}/>,
  defaultProps:chatSchema.parse({}),getLayout:chatLayout,getMotion:motion,
} as const;
export const lateSignalBlockCatalogEntry = {
  id:'LateSignalBlock',kind:'block',schema:blockSchema,component:(props:Block) => <Receiver {...props}/>,
  defaultProps:blockSchema.parse({}),getLayout:blockLayout,getMotion:motion,
} as const;
export const lateSignalFrameCatalogEntry = {
  id:'LateSignalFrame',kind:'border',schema:frameSchema,component:(props:Frame) => <Receiver {...props}/>,
  defaultProps:frameSchema.parse({}),getLayout:frameLayout,getMotion:motion,getMask:maskFor,
} as const;
