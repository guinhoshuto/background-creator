import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, cycleOf, type AssetLayout} from '../shared';
import {at, bezel, block, chat} from './art';
import {
  blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, getMask,
  type Block, type Chat, type Frame,
} from './layout';

const print = <T extends Chat,>(id: string, layoutOf: (props: T) => AssetLayout, draw: (p: T, phase: number) => string) =>
  function Print(props: T) {
    const frame = useCurrentFrame();
    const {durationInFrames} = useVideoConfig();
    const phase = cycleOf(frame, durationInFrames);
    const layout = layoutOf(props);
    const mask = 'mask' in props && props.mask === true;
    return <OverlayCanvas key={mask ? 'mask' : phase} props={props} width={layout.canvas.width} height={layout.canvas.height}
      layout={layout} guides={props.guides} idPrefix={id}>
      {mask ? <circle cx={props.width / 2} cy={props.height / 2} r={props.width / 2} fill="#FFFFFF" data-mask="true" />
        : <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: draw(props, phase)}} />}
    </OverlayCanvas>;
  };

export const chatArt = (p: Chat, phase: number) => chat(p.width, p.height, phase, p.ornaments);
export const blockArt = (p: Block, phase: number) => block(p.width, p.height, phase, p.ornaments, p.shape === 'circle', Math.min(4, p.bleed));
export const frameArt = (p: Frame, phase: number) => {
  const screen = p.fit === 'screen', inset = screen ? 12 : 0;
  return at(inset, inset, bezel(p.width - 2 * inset, p.height - 2 * inset, phase, p.ornaments, p.shape === 'circle', screen));
};

// The print never scrolls. Only the separate measuring index moves.
const getMotion = () => ({strokeSpeed: 0, fillSpeed: 0});
export const sunSurveyChat = {
  id: 'SunSurveyChat', kind: 'chat', schema: chatSchema, defaultProps: chatSchema.parse({}),
  component: print('sun-survey-chat', chatLayout, chatArt), getLayout: chatLayout, getMotion,
} as const;
export const sunSurveyBlock = {
  id: 'SunSurveyBlock', kind: 'block', schema: blockSchema, defaultProps: blockSchema.parse({}),
  component: print('sun-survey-block', blockLayout, blockArt), getLayout: blockLayout, getMotion,
} as const;
export const sunSurveyFrame = {
  id: 'SunSurveyFrame', kind: 'border', schema: frameSchema, defaultProps: frameSchema.parse({}),
  component: print('sun-survey-frame', frameLayout, frameArt), getLayout: frameLayout, getMotion, getMask,
} as const;
