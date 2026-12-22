import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {chatAt} from './back-cover';
import {getSundayGrooveChatLayout, getSundayGrooveChatMotion, sundayGrooveChatSchema} from './layout-chat';
import type {SundayGrooveChatProps} from './schema';

/** One frame of the chat; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveChatFrame = ({props, frame, durationInFrames}: {props: SundayGrooveChatProps; frame: number; durationInFrames: number}) => {
  const layout = getSundayGrooveChatLayout(props);
  const drawing = chatAt(props, {frame, frames: durationInFrames, seconds: props.durationSeconds});
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="sunday-groove-chat">
      <g transform={`translate(${layout.box.x} ${layout.box.y})`} dangerouslySetInnerHTML={{__html: drawing}} />
    </OverlayCanvas>
  );
};

export const SundayGrooveChat = (props: SundayGrooveChatProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <SundayGrooveChatFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const sundayGrooveChatCatalogEntry = {
  id: 'SundayGrooveChat',
  kind: 'chat',
  component: SundayGrooveChat,
  schema: sundayGrooveChatSchema,
  defaultProps: sundayGrooveChatSchema.parse({}),
  getLayout: getSundayGrooveChatLayout,
  getMotion: getSundayGrooveChatMotion,
} as const;
