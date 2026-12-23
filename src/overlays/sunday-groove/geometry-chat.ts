/** The chat's geometry: the back cover of a record, with the record behind it. In px from the box's corner. */
import {hasOrnaments, isFlat, roomOn, type FlowerSpot, type Room, type Sides} from './geometry';
import {flowerSticker} from './geometry-frame';
import {clamp} from './ink';
import {COOL, CREAM, MAIN, WARM, type Tint} from './palette';
import {boxOutline, flowerReach, recordReach} from './parts';

export type ChatProps = {width: number; height: number} & Room;

export const CHAT_LINE = 7;
export const CHAT_CORNER = 14;
export const CHAT_SHADOW = {x: 7, y: 10} as const;
/** The height from which the art of the corners has its full size, and how small it gets on a low chat. */
export const FULL_HEIGHT = 700;
export const MIN_ART = 0.62;
/** The margins of the text at full size; the top and the bottom ones shrink with the art, the side ones do not. */
export const CHAT_MARGIN = {side: 24, top: 156, bottom: 118} as const;

/** How big the corners' art is, 0.62 to 1: height / 700. A 480 px chat keeps 292 px for its text, not 206. */
export const chatArt = (height: number) => clamp(height / FULL_HEIGHT, MIN_ART, 1);
export const chatText = ({width, height}: {width: number; height: number}) => {
  const art = chatArt(height), top = Math.round(CHAT_MARGIN.top * art), bottom = Math.round(CHAT_MARGIN.bottom * art);
  return {x: CHAT_MARGIN.side, y: top, width: width - 2 * CHAT_MARGIN.side, height: height - top - bottom};
};

/** A rainbow stretched on each axis: place (x, y), scale (sx, sy), then draw `flowingArcs` at the origin. `line` is before the scale. */
export type CornerArcs = {x: number; y: number; sx: number; sy: number; radius: number; band: number; colors: readonly Tint[]; line: number};
/** The arcs of the top right corner and the low ones of the bottom left. */
export const chatArcs = ({width, height}: {width: number; height: number}): readonly [top: CornerArcs, low: CornerArcs] => {
  const art = chatArt(height), scaled = (value: number) => Number((value * art).toFixed(3));
  // The contour keeps its px on a low chat, whose art is smaller.
  const line = Number((4.6 / art).toFixed(2));
  return [
    {x: width - 34, y: -2, sx: scaled(1.5), sy: scaled(0.95), radius: 128, band: 24, colors: [MAIN, WARM, COOL, CREAM], line},
    {x: 40, y: height + 10, sx: scaled(1.9), sy: scaled(0.62), radius: 118, band: 28, colors: [COOL, WARM, MAIN], line},
  ];
};

/** The middle of the cover's contour. */
export const chatOutline = ({width, height}: {width: number; height: number}) => boxOutline({x: 0, y: 0, width, height}, CHAT_CORNER, CHAT_LINE);

/** How far a loose flower goes from its middle, with the cream edge that sets it off from a flowered wallpaper. */
export const bloomReach = (radius: number) => flowerReach(radius, flowerSticker(radius));
/** The biggest record behind a chat, and the biggest flower on it. */
const RECORD_MAX = 212, FLOWER_MAX = 56;
/** The record behind the cover: it comes out on the right as far as the file allows. */
export const chatRecord = (props: ChatProps): FlowerSpot | null => {
  if (!hasOrnaments(props)) return null;
  const radius = Math.round(Math.min(RECORD_MAX, props.height * 0.3, props.width * 0.45));
  const out = roomOn(props, 'right') - recordReach(radius);
  return {x: Math.floor(props.width + out), y: Math.round(props.height * 0.44), radius};
};
/** The flower on the bottom right corner, under the text. */
export const chatFlower = (props: ChatProps): FlowerSpot | null => {
  if (!hasOrnaments(props)) return null;
  const text = chatText(props), below = props.height - text.y - text.height, room = {right: roomOn(props, 'right'), bottom: roomOn(props, 'bottom')};
  for (let radius = FLOWER_MAX; radius > 0; radius--) {
    const reach = bloomReach(radius);
    const y = Math.floor(props.height + room.bottom - reach.bottom);
    if (y - reach.top >= props.height - below + 4) return {x: Math.floor(props.width + room.right - reach.right), y, radius};
  }
  return null;
};

/** How far the chat is drawn past its box, per side. */
export const chatReach = (props: ChatProps): Sides => {
  if (isFlat(props)) return {left: 0, top: 0, right: 0, bottom: 0};
  const record = chatRecord(props), flower = chatFlower(props);
  let right: number = CHAT_SHADOW.x, bottom: number = CHAT_SHADOW.y;
  if (record) right = Math.max(right, record.x + recordReach(record.radius) - props.width);
  if (flower) {
    const reach = bloomReach(flower.radius);
    right = Math.max(right, flower.x + reach.right - props.width);
    bottom = Math.max(bottom, flower.y + reach.bottom - props.height);
  }
  return {left: 0, top: 0, right, bottom};
};
