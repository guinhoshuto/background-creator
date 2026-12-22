// The chat: a black photocopy with a corner torn off, over pink, blue and newspaper. Its geometry, in px
// from the box's corner, and what the file has to hold.
import type {Sides} from '../../stream-grid';
import {getBoxCanvas, refineCanvas, type AssetLayout, type AssetMotion} from '../shared';
import {clamp} from './context';
import {STILL_MOTION, farthest, inFile, leaning, refineArea, refineReach} from './layout';
import {cutPasteZineChatFields, type CutPasteZineChatProps} from './schema';

type BoxProps = Pick<CutPasteZineChatProps, 'width' | 'height'>;

/** The smallest text area that still shows a few lines of chat. */
export const MIN_CHAT_TEXT = {width: 160, height: 120} as const;

/** The height of the tear that takes the lower right corner. */
export const chatTear = (height: number) => Math.round(clamp(height * 0.215, 96, 168));

/** Where the chat program writes: flat toner, the same in every print. */
export const chatText = ({width, height}: BoxProps) => {
  const side = 28, top = Math.round(clamp(height * 0.082, 46, 60));
  return {x: side, y: top, width: width - 2 * side, height: Math.round(height - chatTear(height) * 0.8 - 22) - top};
};

/** The blue sheet is the one that turns the most, 0.6 degrees. */
export const chatReach = ({height}: BoxProps): Sides => leaning({left: 15, top: 0, right: 22, bottom: 30}, 0.6, height, 1080);

export const getCutPasteZineChatLayout = (props: CutPasteZineChatProps): AssetLayout => ({
  ...getBoxCanvas(props),
  content: inFile(chatText(props), props.bleed),
  outset: farthest(chatReach(props)),
});

export const getCutPasteZineChatMotion = (): AssetMotion => STILL_MOTION;

export const cutPasteZineChatSchema = cutPasteZineChatFields.superRefine((props, context) => {
  refineCanvas(props, context);
  refineArea(chatText(props), MIN_CHAT_TEXT, 'the messages', 'chat-compact is 360×480', context);
  refineReach(props, chatReach(props), context);
});
