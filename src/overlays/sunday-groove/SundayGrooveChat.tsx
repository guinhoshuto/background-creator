import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {CHAT_CORNER, CHAT_LINE, CHAT_SHADOW, chatFlower, chatOutline, chatRecord} from './geometry-chat';
import {isFlat} from './geometry';
import {colorOf, inkLight, keepArt} from './ink';
import {getSundayGrooveChatLayout, getSundayGrooveChatMotion, sundayGrooveChatSchema} from './layout-chat';
import {flowerAngle, recordAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, WARM, type Scheme} from './palette';
import {box, flower, flowerAt, record, recordAt, runningLight, runningLightAt} from './parts';
import type {SundayGrooveChatProps} from './schema';

/** The silhouette only: the cover's art comes with back-cover.ts. */
const cover = keepArt('chat', (scheme: Scheme, width: number, height: number, flat: boolean) => ({
  cover: box({x: 0, y: 0, width, height}, colorOf(scheme, CREAM), scheme, {radius: CHAT_CORNER, line: CHAT_LINE, shadow: flat ? null : CHAT_SHADOW}),
  light: runningLight(chatOutline({width, height}), CHAT_LINE, inkLight(scheme)),
}));
const chatAt = (props: SundayGrooveChatProps, clock: Clock) => {
  const {scheme, width, height} = props, art = cover(scheme, width, height, isFlat(props)), disc = chatRecord(props), bloom = chatFlower(props);
  return (disc ? recordAt(record(scheme, disc.radius, MAIN, WARM), disc.x, disc.y, recordAngle(clock)) : '')
    + art.cover + runningLightAt(art.light, clock)
    + (bloom ? flowerAt(flower(scheme, {radius: bloom.radius, colors: [COOL, CREAM, WARM, MAIN]}), bloom.x, bloom.y, 12 + flowerAngle(clock)) : '');
};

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
