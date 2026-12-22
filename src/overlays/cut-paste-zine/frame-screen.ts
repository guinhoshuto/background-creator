/**
 * The whole-screen frame of Cut and Paste Zine: torn strips come in from the edge of the file, which cuts
 * the paper on purpose. There is no bleed, and the inside of the file is empty.
 */
import {clamp, drawPiece, f1, fbm2, rect, type PieceBox} from './context';
import {cutWindow} from './frame-sheet';
import {PIECE_SEED} from './layout';
import {SCREEN_HOLE} from './layout-frame';
import {PAPER, rip, sheet, tapeAt, torn} from './paper';
import {halftone, newsprint, page, print, type TonerOptions} from './print';

const SEED = PIECE_SEED.screen;
/** Px the print comes in from the edge. */
const SCREEN_IN = 38;

export const drawScreenFrame = ({w, h, copy}: PieceBox) => drawPiece('screen', {w, h, seed: SEED, copy}, (s) => {
  // over: px of every strip that stay outside the file. k: the tilts were drawn at 1920.
  const m = SEED * 1031 + w, over = 30, deep = SCREEN_IN + over, k = 1920 / Math.max(w, h);
  const copied = (i: number, width: number, height: number, glass: TonerOptions['glass'], variant: number) => {
    const cloud = s.fixed(m + i * 10, () => fbm2(s, 230)), photo = (x: number, y: number) => clamp((cloud(x, y) - 0.5) * 3.8 + 0.5);
    const body = s.fixed(m + i * 10 + 2, () => halftone(s, width, height, (x, y) => clamp(photo(x, y) * 1.15 - 0.05), 5.8, '#000', {jitter: 0.07}));
    return print(s, m + i * 10 + 1, width, height, {glass, turn: 0.08, corner: 0, variant, dust: 1.6, hairs: 4, body});
  };
  // Below: pink on the left and along the foot, a page of newspaper down the right side.
  let drawn = s.at(-over, -24, -0.1 * k, () => torn(s, deep + 9, h + 48, PAPER.pink, 5, {sides: [0, 8, 0, 0], wild: 0.8}));
  drawn += s.at(-24, h - SCREEN_IN - 9, 0.08 * k, () => torn(s, w + 48, deep + 9, PAPER.pink, 5, {sides: [8, 0, 0, 0], wild: 0.8}));
  drawn += s.at(w - SCREEN_IN - 11, -24, 0.06 * k, () =>
    newsprint(s, deep + 11, h + 48, PAPER.news, 5, {sides: [0, 0, 0, 7], wild: 0.8, page: {cols: 1, k: 5.2, head: 0, photo: 0, pad: 6}}));
  drawn += s.at(w * 0.9, -over - 9, 0.7, () => torn(s, w * 0.14, deep + 12, PAPER.blue, 4, {sides: [0, 0, 9, 0], wild: 0.8}));
  // Above: the photocopies.
  drawn += s.at(-over, -24, 0.07 * k, () =>
    sheet(s, {w: deep, h: h + 48, fill: PAPER.white, height: 5, sides: [0, 9, 0, 0], wild: 0.7, inner: copied(1, deep, h + 48, [0, 0, 0, over + 13], 2)}));
  drawn += s.at(w - SCREEN_IN + 4, h * 0.34, 0.05 * k, () =>
    sheet(s, {w: deep, h: h * 0.7, fill: PAPER.white, height: 5, sides: [8, 0, 0, 9], wild: 0.7, inner: copied(2, deep, h * 0.7, [0, over + 9, 0, 0], 2)}));
  drawn += s.at(-24, h - SCREEN_IN, -0.05 * k, () =>
    sheet(s, {w: w + 48, h: deep, fill: PAPER.white, height: 5, sides: [9, 0, 0, 0], wild: 0.7, inner: copied(3, w + 48, deep, [0, 0, over + 12, 0], 1)}));
  drawn += s.at(-24, -over, 0.05 * k, () =>
    sheet(s, {w: w * 0.93, h: deep, fill: PAPER.white, height: 6, sides: [0, 11, 9, 0], wild: 0.7, inner: copied(4, w * 0.93, deep, [over + 13, 0, 0, 0], 0)}));
  // A strip pulled off the top edge.
  const x = w * 0.56, long = Math.min(300, w * 0.24);
  const under = () => `<g transform="translate(${f1(x - 14)} -2) rotate(1)" opacity=".8">${page(s, long + 30, 50, {cols: 2, head: 0, photo: 0, k: 5, pad: 0})}</g>`;
  drawn += rip(s, [
    [x, 12], [x + long * 0.2, 6], [x + long * 0.6, 9], [x + long * 0.9, 5], [x + long, 17], [x + long * 0.84, 27], [x + long * 0.46, 25], [x + long * 0.2, 29],
  ], rect(x - 20, -4, long + 40, 48, PAPER.blue) + under(), 5, {width: 8, wild: 0.55});
  drawn += tapeAt(s, 35, 35, 118, -45, 27) + tapeAt(s, w - 35, h - 35, 118, -45, 27);
  const hole = SCREEN_HOLE;
  return cutWindow(s, `M0 0H${w}V${h}H0z`, `M${hole} ${hole}H${w - hole}V${h - hole}H${hole}z`, drawn);
});
