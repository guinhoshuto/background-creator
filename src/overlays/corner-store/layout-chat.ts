// The chat: a receipt that comes out of the cash register. Its geometry, in px from the box's corner,
// and what the file has to hold.
import type {Sides} from '../../stream-grid';
import {getBoxCanvas, refineCanvas, reportSpeed, type AssetLayout, type AssetMotion} from '../shared';
import {roundRectPath} from './ink';
import {LINE_PERIOD, LINE_SPEED, clamp, farthest, inFile, isGrid, maxSides, refineArea, refineReach, wholeSides} from './layout';
import {travel} from './motion';
import {pathLength, runningLine} from './parts';
import {cornerStoreChatFields, type CornerStoreChatProps} from './schema';

/** How far the paper comes out of the slot in a line feed; the file has to hold the paper there too. */
export const PAPER_FEED = 14;
/** The smallest text area that still shows a few lines of chat. */
export const MIN_CHAT_TEXT = {width: 160, height: 120} as const;

/**
 * The receipt's parts for a box: the register, the paper from its slot down to the torn edge, the
 * bar code and the dashed rule over it, and the text area between the slot's shadow and that rule.
 * The text area holds at rest and with the paper fed: the slot's shadow stays where it is, and
 * everything else on the paper only moves down, away from the text.
 */
export const receiptGeometry = ({width, height}: {width: number; height: number}) => {
  const registerHeight = Math.round(clamp(height * 0.085, 52, 64));
  const side = 14;
  const tearTop = height - 18;
  const codeHeight = Math.round(clamp(height * 0.07, 34, 54));
  const codeTop = tearTop - 22 - codeHeight;
  const ruleTop = codeTop - 18;
  const textTop = registerHeight + 18;
  return {
    registerHeight,
    paper: {x: side, top: 31, width: width - 2 * side, tearTop, tearDepth: 14},
    code: {top: codeTop, height: codeHeight, width: Math.min(width - 2 * side - 96, 420)},
    ruleTop,
    text: {x: side + 14, y: textTop, width: width - 2 * side - 36, height: ruleTop - 12 - textTop},
  };
};

/** The register's outline, the one closed contour of the piece: the line runs along it. */
export const registerOutline = (box: {width: number; height: number}) =>
  roundRectPath(-3, 3, box.width + 6, receiptGeometry(box).registerHeight - 6, 12);

/** The middles and scales of the loose pieces: an orange at the foot of the paper and a candy on the register. They stay while the paper feeds. */
export const chatOrnaments = (props: Pick<CornerStoreChatProps, 'width' | 'height'>) => ({
  orange: {x: props.width - 22, y: props.height - 20, scale: props.width > 700 ? 0.62 : 0.46},
  candy: {x: props.width > 700 ? 90 : 58, y: -12, scale: 0.6},
});

/** How far the receipt is drawn past its box: the register's edge and shadow, the fed paper, the orange and the candy. */
export const chatReach = (props: Pick<CornerStoreChatProps, 'width' | 'height' | 'ornaments' | 'ornamentOpenSides'>): Sides => {
  const receipt = {left: 6, top: 0, right: 12, bottom: PAPER_FEED - 4 + 7};
  if (props.ornaments === 'none') return receipt;
  const orange = chatOrnaments(props).orange.scale;
  return wholeSides(maxSides(receipt, {
    left: 0, top: isGrid(props) ? 0 : 30, right: 57 * orange + 9 - 22, bottom: 57 * orange + 9 - 20,
  }));
};

export const getCornerStoreChatLayout = (props: CornerStoreChatProps): AssetLayout => ({
  ...getBoxCanvas(props),
  content: inFile(receiptGeometry(props).text, props.bleed),
  outset: farthest(chatReach(props)),
});

/** The line is drawn in whole dashes on the register's outline, so its real speed is the asked one stretched to the outline's length. */
export const getCornerStoreChatMotion = (props: CornerStoreChatProps): AssetMotion => {
  const outline = registerOutline(props), {speed} = travel({frame: 0, frames: 1, seconds: props.durationSeconds}, LINE_SPEED, LINE_PERIOD);
  return {strokeSpeed: reportSpeed((speed * pathLength(outline)) / runningLine(outline, 6).length), fillSpeed: 0};
};

export const cornerStoreChatSchema = cornerStoreChatFields.superRefine((props, context) => {
  refineCanvas(props, context);
  refineArea(receiptGeometry(props).text, MIN_CHAT_TEXT, 'the messages', 'chat-compact is 360×480', context);
  refineReach(props, chatReach(props), chatReach({...props, ornaments: 'none'}), context);
});
