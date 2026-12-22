// The shop's wall, behind every scene: a grid of tiles and a screen of dots that fades down from the ceiling.
import {YELLOW, YELLOW_LIGHT, halftone, rect, smooth} from '../../overlays/corner-store/ink';

export const STAGE = {width: 1920, height: 1080} as const;

const TILE = 96;
/**
 * The joints of the tiles, the first one at `offset` px. In `store` and `waiting` the wall's own colour is the
 * composition's backgroundColor; `break` and `ending` paint theirs.
 */
export const tiles = (offset: number) => {
  let s = '';
  for (let x = offset; x < STAGE.width; x += TILE) s += rect(x, 0, 5, STAGE.height, YELLOW_LIGHT);
  for (let y = offset; y < STAGE.height; y += TILE) s += rect(0, y, STAGE.width, 5, YELLOW_LIGHT);
  return s;
};

/** The dots at the top of the wall: `amount` at `from` px and above, none at `to`. */
export const ceilingShade = (amount: number, from: number, to: number) =>
  halftone(YELLOW, (_, y) => amount * (1 - smooth(from, to, y)), 0, 0, STAGE.width, to, 9);
