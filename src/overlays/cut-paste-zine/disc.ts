/**
 * The round block of Cut and Paste Zine: a disc of white paper over a ring of photocopy, both cut with
 * scissors. From 240 px up it also gets pink paper, two scraps and a tape.
 */
import {clamp, drawPiece, path, poly, type FlatBox} from './context';
import {PIECE_SEED} from './layout';
import {around, PAPER, sheet, tapeAt, torn, unshaded} from './paper';
import {halftone, newsprint, photoBlot, print} from './print';

const SEED = PIECE_SEED.disc;
/** Scissors go round in this many snips. */
const SNIPS = 44;

/** radius: the white disc, where text goes. ring: the photocopy that shows round it. */
export const drawDisc = ({w, copy, flat = false}: Omit<FlatBox, 'h'>, {radius, ring}: {radius: number; ring: number}) => drawPiece('disc', {w, h: w, seed: SEED, copy}, (s) => {
  const c = w / 2, m = SEED * 1021 + w, big = w >= 240, wide = w > 400;
  let drawn = ''; // unshaded: only the sheets below everything else
  if (big) {
    drawn += s.at(w * 0.02 - 6, w * 0.735, -7, () =>
      newsprint(s, w * 0.33, w * 0.26, PAPER.news, 3, {...unshaded(flat), sides: [4, 5, 9, 7], wild: 0.6, page: {cols: wide ? 2 : 1, k: 5.4, head: 0, photo: 0}}));
    drawn += s.at(w * 0.71, -8, 9, () => torn(s, w * 0.27, w * 0.3, PAPER.blue, 3, {...unshaded(flat), sides: [3, 9, 5, 0], wild: 0.6}));
    drawn += sheet(s, {...unshaded(flat), w, h: w, fill: PAPER.pink, height: 6, pts: around(s, c + 3, c + 4, c + 4, 23, 1.6)});
  }
  // The last side is cut, not torn: a tear that closes on itself would leave a step where it began.
  const pts = around(s, c, c, c - 1, SNIPS, 0.8, -2), base = big ? 3.5 : 2.5, more = big ? 6.5 : 4;
  const sides = pts.map((_, i) => (i === SNIPS - 1 ? 0 : base + more * clamp(0.5 + 0.75 * Math.cos((i / SNIPS) * 2 * Math.PI - Math.PI / 2 - 0.9))));
  const photo = s.fixed(m + 1, () => photoBlot(s, w, w, 3.4));
  const tone = (x: number, y: number) => {
    const d = c - Math.hypot(x - c, y - c);
    return d > ring + 14 || d < -4 ? 0 : clamp(photo(x, y) * 1.1 + 0.42 * Math.cos(Math.atan2(y - c, x - c) + 0.7));
  };
  // The bare glass of the copier, thicker towards the upper right.
  const glass = () => path(`M-60 -60H${w + 60}V${w + 60}H-60z` + poly(around(s, c - 5, c + 6, c - (big ? 9 : 6), 60, 0.9)), '#000', 'fill-rule="evenodd"');
  const body = s.fixed(m + 2, () => halftone(s, w, w, tone, big ? 5.8 : 5.2, '#000', {jitter: 0.07}) + glass());
  drawn += sheet(s, {...unshaded(flat && !big), w, h: w, fill: PAPER.white, height: 5, pts, sides, wild: 0.55, inner: print(s, m + 3, w, w, {body, variant: 1, dust: 1.4, hairs: big ? 2 : 0})});
  drawn += sheet(s, {w, h: w, fill: PAPER.white, height: big ? 4 : 3, calm: true, pts: around(s, c, c, radius + 3, big ? 29 : 19, 0.8, -1.4)});
  if (big) {
    const t = -2.25, reach = c - ring * 0.45;
    drawn += tapeAt(s, c + reach * Math.cos(t), c + reach * Math.sin(t), wide ? 72 : 58, (t * 180) / Math.PI + 90, 19);
  }
  return drawn;
});
