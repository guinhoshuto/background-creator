/**
 * The chat sheet of Cut and Paste Zine: a photocopied sheet over a blue one over a page of newspaper,
 * with a big tear in the lower right corner and a strip pulled off the top. The middle, where the chat
 * program writes, is a flat black that no copy touches: a line drawn there would sit under a message.
 */
import {clamp, drawPiece, path, rect, type Area, type PieceBox} from './context';
import {PIECE_SEED, TURN_REF, turnFor} from './layout';
import {areaPath, away, PAPER, paper, ragged, rip, sheet, TONER} from './paper';
import {halftone, newsprint, page, photoBlot, print} from './print';

const SEED = PIECE_SEED.chat;
/** area: where the chat program writes. tear: how deep the torn corner goes. */
export const drawChatSheet = ({w, h, copy}: PieceBox, {area, tear}: {area: Area; tear: number}) => drawPiece('chat-toner', {w, h, seed: SEED, copy}, (s) => {
  const m = SEED * 1009, lean = (degrees: number) => turnFor(degrees, w, TURN_REF.chat), foot = area.y + area.height, low = h - foot;
  // What the tear shows: a page of newspaper, and a blue sheet between the two.
  let drawn = s.at(-3, 8, lean(0.45), () => newsprint(s, w + 1, h - 9, PAPER.news, 10, {sides: [0, 8, 7, 0], wild: 0.7, page: {cols: 3, k: 5.2, head: 0, photo: 0}}));
  drawn += s.at(5, 6, lean(-0.6), () => paper(s, w - 6, h - tear * 0.42, PAPER.blue, 5));

  // The print: one blurred photograph of nothing. It darkens towards the text area, never evenly, and burns out again in the lower left corner.
  const photo = s.fixed(m + 1, () => photoBlot(s, w, h, 3.3));
  const burn = (x: number, y: number) => clamp((y - foot - low * 0.42) / (low * 0.62)) * clamp(1.25 - x / (w * 0.62));
  const tone = (x: number, y: number) => {
    const d = away(area, x, y), pale = 1 - photo(x, y);
    if (d < 8) return 1;
    return y > foot ? 1.12 - (d - 8) / (low * 0.95) - pale * 0.35 - burn(x, y) * 0.25 : 1.1 - (d - 8) / 44 - pale * 0.75;
  };
  const body = s.fixed(m + 2, () => halftone(s, w + 30, h + 30, (x, y) => tone(x - 15, y - 15), 5.8, '#000', {x0: -15, y0: -15, jitter: 0.07})) + path(areaPath(area, 8), '#000');
  const copied = print(s, m + 3, w, h, {glass: [7, 0, 0, 8], turn: -0.8, hairs: 4, dust: 0.8, body}), core = path(ragged(s, area, m + 4), TONER);
  const outline = [[0, 1], [w - 1, 0], [w, h - tear], [w - 17, h - tear * 0.8], [w - 74, h - tear * 0.62], [w - 98, h - tear * 0.36], [w - 178, h - tear * 0.22], [w - 224, h - 5], [0, h]] as const;
  drawn += s.at(0, 0, lean(0.12), () => sheet(s, {
    w, h, fill: PAPER.pink, height: 6, pts: outline, sides: [0, 4, 12, 13, 12, 12, 13, 3, 0], wild: 0.8, calm: true, light: 0.3, inner: copied + core,
  }));

  const x = w - 168, y = area.y; // a strip pulled off the top band
  const under = rect(x - 10, 0, 190, y, PAPER.blue) + `<g transform="translate(${x - 6} 6) rotate(2)">${page(s, 180, y, {cols: 2, head: 0, photo: 0, k: 5.4, pad: 0})}</g>`;
  return drawn + rip(s, [
    [x, 17], [x + 46, 12], [x + 104, 15], [x + 146, 10], [x + 158, y * 0.42], [x + 112, y * 0.62], [x + 60, y * 0.55], [x + 24, y * 0.64],
  ], under, 4, {width: 9, dir: [0.4, 0.9], wild: 0.5});
});
