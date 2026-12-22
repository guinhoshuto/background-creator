// The chat's schema and layout: what is refused and what the file has to hold. The geometry is in geometry-chat.ts.
import {getBoxCanvas, refineCanvas, reportSpeed, type AssetLayout, type AssetMotion} from '../shared';
import type {Sides} from './geometry';
import {chatArcs, chatReach, chatText, type ChatProps} from './geometry-chat';
import {farthest, inFile, refineArea, refineReach, wholeSides} from './layout';
import {ARC_SETS, perLoop} from './motion';
import {sundayGrooveChatFields, type SundayGrooveChatProps} from './schema';

/** The smallest text area that still shows a few lines of chat. */
export const MIN_CHAT_TEXT = {width: 160, height: 120} as const;

/** How far the chat is drawn past its box, in whole px. */
export const chatSides = (props: ChatProps): Sides => wholeSides(chatReach(props));

export const getSundayGrooveChatLayout = (props: SundayGrooveChatProps): AssetLayout => ({
  ...getBoxCanvas(props),
  content: inFile(chatText(props), props.bleed),
  outset: farthest(chatSides(props)),
});

/** The speed of what goes `distance` px per cycle and runs `count` cycles in 12 s, in a loop this long. */
export const flowSpeed = (distance: number, count: number, seconds: number) =>
  reportSpeed((distance * perLoop({frame: 0, frames: 1, seconds}, count)) / seconds);
/** The bands of the top rainbow, where they are the fastest: along the cover's top edge. */
export const getSundayGrooveChatMotion = (props: SundayGrooveChatProps): AssetMotion => {
  const [{band, colors, sx}] = chatArcs(props);
  return {strokeSpeed: 0, fillSpeed: flowSpeed(colors.length * band * sx, ARC_SETS, props.durationSeconds)};
};

export const sundayGrooveChatSchema = sundayGrooveChatFields.superRefine((props, context) => {
  refineCanvas(props, context);
  refineArea(chatText(props), MIN_CHAT_TEXT, 'the messages', 'chat-compact is 360×480', context);
  refineReach(props, chatSides(props), chatSides({...props, ornaments: 'none'}), context);
});
