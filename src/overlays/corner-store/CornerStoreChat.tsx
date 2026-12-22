import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRect, roundRectPath} from '../shared';
import {cornerStoreChatSchema, getCornerStoreChatLayout, getCornerStoreChatMotion} from './layout-chat';
import type {CornerStoreChatProps} from './schema';

/** One frame of the chat; pure, so the tests can render it with renderToStaticMarkup. Placeholder drawing: the box's outline. */
export const CornerStoreChatFrame = ({props, frame}: {props: CornerStoreChatProps; frame: number; durationInFrames: number}) => {
  const layout = getCornerStoreChatLayout(props);
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-chat">
      <path d={roundRectPath(roundRect(layout.box, 12))} fill="#FFF4D9" stroke="#1D37A6" strokeWidth={6} />
    </OverlayCanvas>
  );
};

export const CornerStoreChat = (props: CornerStoreChatProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreChatFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cornerStoreChatCatalogEntry = {
  id: 'CornerStoreChat',
  kind: 'chat',
  component: CornerStoreChat,
  schema: cornerStoreChatSchema,
  defaultProps: cornerStoreChatSchema.parse({}),
  getLayout: getCornerStoreChatLayout,
  getMotion: getCornerStoreChatMotion,
} as const;
