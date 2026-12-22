/** The loose stickers, on the kind's 304×304 canvas: two flowers, a record, and a sleeve its record slides out of. SVG text. */
import {group, smooth, tidy} from './ink';
import {TAU} from '../../loop';
import {flowerAngle, perLoop, recordAngle, turnOf, type Clock} from './motion';
import {COOL, CREAM, DEEP, MAIN, WARM, type Scheme} from './palette';
import {flower, flowerAt, record, recordAt, squareSleeve, squareSleeveAt} from './parts';

export type StickerItem = 'flower' | 'flower-cool' | 'record' | 'sleeve';
/** Half the canvas. */
export const CENTER = 152;
/** To the tip of the petals and to the disc's edge: 256 px across with the contour, and the flowers' cream edge. */
export const STICKER_FLOWER = {radius: 115.95, edge: 10, coolTilt: 10} as const;
export const STICKER_RECORD = 124.8;
/** The sleeve's side and middle, and its record's radius and middle, all the way out and behind the sleeve. */
export const STICKER_SLEEVE = {side: 204, x: 112, y: 149, radius: 88, out: 211, in: 116} as const;
/** The sleeve's tilt at rest, how far it sways round it, in degrees, and its sways in 12 s. */
export const STICKER_TILT = -3;
export const STICKER_SWAY = {angle: 1.5, count: 2} as const;

/** How far the record is out, 1 to 0 and back once in 12 s; it starts out, and slows down at both ends. */
export const slideAt = (clock: Clock) => smooth(0, 1, 0.5 + 0.5 * Math.cos(TAU * turnOf(clock, perLoop(clock, 1))));
const sleeveSticker = (scheme: Scheme, clock: Clock) => {
  const {side, x, y, radius, out, in: rest} = STICKER_SLEEVE;
  const angle = STICKER_TILT + STICKER_SWAY.angle * Math.sin(TAU * turnOf(clock, perLoop(clock, STICKER_SWAY.count)));
  return recordAt(record(scheme, radius, WARM, MAIN), rest + (out - rest) * slideAt(clock), y, recordAngle(clock))
    + group(x, y, tidy(angle), 1, group(-side / 2, -side / 2, 0, 1, squareSleeveAt(squareSleeve(scheme, 'cool', side, true), clock)));
};

export const stickerAt = ({scheme, item}: {scheme: Scheme; item: StickerItem}, clock: Clock) => {
  const {radius, edge: sticker, coolTilt} = STICKER_FLOWER;
  switch (item) {
    case 'flower': return flowerAt(flower(scheme, {radius, colors: [MAIN, CREAM, WARM, DEEP], sticker}), CENTER, CENTER, flowerAngle(clock));
    case 'flower-cool': return flowerAt(flower(scheme, {radius, colors: [COOL, CREAM, MAIN, WARM], sticker}), CENTER, CENTER, coolTilt + flowerAngle(clock, -1));
    case 'record': return recordAt(record(scheme, STICKER_RECORD, MAIN, WARM), CENTER, CENTER, recordAngle(clock));
    case 'sleeve': return sleeveSticker(scheme, clock);
  }
};
