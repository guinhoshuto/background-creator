import {useCurrentFrame, useVideoConfig} from 'remotion';
import {loopPhase, TAU} from '../../loop';
import {OverlayCanvas} from '../shared';
import {STICKER_CANVAS} from '../stickers/StickerLoop';
import {
  blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, maskFor, panelMotion,
  stickerSchema, type BlockProps, type ChatProps, type FrameProps, type StickerProps,
} from './layout';
import {blockArt, chatArt, frameArt, stickerArt} from './panels';
import {circle} from './print';

const useCycle = () => {
  const frame = useCurrentFrame();
  return {frame, t: loopPhase(frame, useVideoConfig().durationInFrames) / TAU};
};
type PanelProps = ChatProps | BlockProps | FrameProps;
const piece = <Props extends PanelProps>(id: string, layoutOf: (props: Props) => ReturnType<typeof chatLayout>,
  draw: (id: string, props: Props, phase: number) => string) =>
  function TapePanel(props: Props) {
    const {frame, t} = useCycle(), layout = layoutOf(props);
    return (
      <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height}
        layout={layout} guides={props.guides} idPrefix={id}>
        <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: draw(id, props, t)}} />
      </OverlayCanvas>
    );
  };

const TapeClubSticker = (props: StickerProps) => {
  const {frame, t} = useCycle();
  return (
    <OverlayCanvas key={frame} props={props} {...STICKER_CANVAS} idPrefix="tcSticker">
      <g dangerouslySetInnerHTML={{__html: stickerArt('tcSticker', props.item, t)}} />
    </OverlayCanvas>
  );
};

export const tapeClubChatCatalogEntry = {
  id: 'TapeClubChat', kind: 'chat', schema: chatSchema, defaultProps: chatSchema.parse({}),
  component: piece<ChatProps>('tcChat', chatLayout, chatArt), getLayout: chatLayout, getMotion: panelMotion,
} as const;
export const tapeClubBlockCatalogEntry = {
  id: 'TapeClubBlock', kind: 'block', schema: blockSchema, defaultProps: blockSchema.parse({}),
  component: piece<BlockProps>('tcBlock', blockLayout, (id, props, t) => blockArt(id, props, t, props.durationSeconds)),
  getLayout: blockLayout, getMotion: panelMotion,
} as const;
export const tapeClubFrameCatalogEntry = {
  id: 'TapeClubFrame', kind: 'border', schema: frameSchema, defaultProps: frameSchema.parse({}),
  component: piece<FrameProps>('tcFrame', frameLayout, (id, props, t) =>
    props.mask ? circle(props.width / 2, props.height / 2, props.width / 2, '#FFFFFF', ' data-mask="true"') : frameArt(id, props, t)),
  getLayout: frameLayout, getMotion: panelMotion, getMask: maskFor,
} as const;
export const tapeClubStickerCatalogEntry = {
  id: 'TapeClubSticker', kind: 'sticker', schema: stickerSchema, defaultProps: stickerSchema.parse({}), component: TapeClubSticker,
} as const;
