// The chat's schema and layout: what is refused and what the file has to hold. The geometry is in geometry-chat.ts.
import {getBoxCanvas, refineCanvas, type AssetLayout, type AssetMotion} from '../shared';
import type {Sides} from './geometry';
import {chatOutline, chatReach, chatText, type ChatProps} from './geometry-chat';
import {farthest, inFile, lightMotion, refineArea, refineReach, wholeSides} from './layout';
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

/** The light runs on the cover's contour. */
export const getSundayGrooveChatMotion = (props: SundayGrooveChatProps): AssetMotion => lightMotion([chatOutline(props)], props.durationSeconds);

export const sundayGrooveChatSchema = sundayGrooveChatFields.superRefine((props, context) => {
  refineCanvas(props, context);
  refineArea(chatText(props), MIN_CHAT_TEXT, 'the messages', 'chat-compact is 360×480', context);
  refineReach(props, chatSides(props), chatSides({...props, ornaments: 'none'}), context);
});
