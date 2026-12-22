import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {isGrid} from './layout';
import {cornerStoreChatSchema, getCornerStoreChatLayout, getCornerStoreChatMotion} from './layout-chat';
import {receiptAt} from './receipt';
import type {CornerStoreChatProps} from './schema';

/** One frame of the chat; pure, so the tests can render it with renderToStaticMarkup. */
export const CornerStoreChatFrame = ({props, frame, durationInFrames}: {props: CornerStoreChatProps; frame: number; durationInFrames: number}) => {
  const layout = getCornerStoreChatLayout(props);
  const drawing = receiptAt(
    {width: props.width, height: props.height, ornaments: props.ornaments === 'store', grid: isGrid(props)},
    {frame, frames: durationInFrames, seconds: props.durationSeconds},
  );
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-chat">
      <g transform={`translate(${layout.box.x} ${layout.box.y})`} dangerouslySetInnerHTML={{__html: drawing}} />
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
