import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {drawChatSheet} from './chat-sheet';
import {kept} from './context';
import {PIECE_SEED} from './layout';
import {chatTear, chatText, cutPasteZineChatSchema, getCutPasteZineChatLayout, getCutPasteZineChatMotion} from './layout-chat';
import {copyAt, stepAt, stepsFor} from './motion';
import {SHARED_DEFS} from './print';
import type {CutPasteZineChatProps} from './schema';

/** One frame of the chat; pure, so the tests can render it with renderToStaticMarkup. */
export const CutPasteZineChatFrame = ({props, frame, durationInFrames}: {props: CutPasteZineChatProps; frame: number; durationInFrames: number}) => {
  const layout = getCutPasteZineChatLayout(props);
  const copy = copyAt(PIECE_SEED.chat, stepAt(frame, durationInFrames, stepsFor(props.durationSeconds)), props.copies, props.durationSeconds);
  const {width: w, height: h} = props;
  const drawing = kept(['chat', w, h, copy].join(' '), () => drawChatSheet({w, h, copy}, {area: chatText(props), tear: chatTear(h)}));
  // The key is the print, not the frame: a frame that repeats a drawing keeps it, and a new print starts from a new root.
  return (
    <OverlayCanvas key={copy} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="cut-paste-zine-chat">
      <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: SHARED_DEFS + drawing}} />
    </OverlayCanvas>
  );
};

export const CutPasteZineChat = (props: CutPasteZineChatProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CutPasteZineChatFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cutPasteZineChatCatalogEntry = {
  id: 'CutPasteZineChat',
  kind: 'chat',
  component: CutPasteZineChat,
  schema: cutPasteZineChatSchema,
  defaultProps: cutPasteZineChatSchema.parse({}),
  getLayout: getCutPasteZineChatLayout,
  getMotion: getCutPasteZineChatMotion,
} as const;
