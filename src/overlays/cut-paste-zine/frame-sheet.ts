/**
 * The frames of Cut and Paste Zine that stand alone, straight or round. The box is the transparent
 * window, and the paper goes outwards into the bleed.
 */
import {clamp, drawPiece, f1, path, poly, rect, type PieceBox, type Point, type Sketch} from './context';
import {PIECE_SEED, TURN_REF, turnFor} from './layout';
import {around, knife, PAPER, paper, rip, sheet, tapeAt, torn} from './paper';
import {halftone, newsprint, photoBlot, print} from './print';

const SEED = PIECE_SEED.frame;

/** Cuts the window out of everything drawn: no paper and no shadow falls inside it. window: its path. outer: the rest of the file. */
export const cutWindow = (s: Sketch, outer: string, window: string, drawn: string) => {
  const id = s.prefix + 'win';
  s.define(`<clipPath id="${id}"><path clip-rule="evenodd" d="${outer}${window}"/></clipPath>`);
  return `<g clip-path="url(#${id})">${drawn}</g>`;
};
/** Everything round a window at 0,0, as far as any bleed goes. */
const outside = (w: number, h: number) => `M-99 -99H${w + 99}V${h + 99}H-99z`;

export const drawFrame = ({w, h, copy}: PieceBox) => drawPiece('frame-rect', {w, h, seed: SEED, copy}, (s) => {
  const m = SEED * 1013 + w, width = w + 56, height = h + 56, corner = 38, bite = w * 0.6, lean = (degrees: number) => turnFor(degrees, w, TURN_REF.frame);
  let drawn = s.at(-30, -26, lean(0.3), () => torn(s, w + 60, h + 49, PAPER.pink, 6, {sides: [5, 9, 9, 6], wild: 0.75}));
  drawn += s.at(w - 92, h - 62, -3, () => torn(s, 118, 92, PAPER.blue, 3, {sides: [0, 4, 5, 0], wild: 0.5})); // seen through the missing corner
  drawn += s.at(bite - 44, -27, 0.8, () => paper(s, 158, 24, PAPER.blue, 2)); // seen through the bite in the top edge
  const pts: Point[] = [
    [0, 1], [bite, 0], [bite + 9, 6], [bite + 40, 11], [bite + 88, 8], [bite + 112, 0], [width - 1, 0],
    [width, height - corner], [width - 15, height - corner * 0.5], [width - corner * 1.15, height], [0, height - 1],
  ];
  const photo = s.fixed(m + 1, () => photoBlot(s, width, height, 3.4));
  const tone = (x: number, y: number) =>
    (Math.min(x, y, width - x, height - y) > 34 ? 0 : clamp(photo(x, y) * 1.1 + 0.25 * (1 - (2 * x) / width) * (y < 40 ? 1 : -1)));
  const body = s.fixed(m + 2, () => halftone(s, width, height, tone, 5.8, '#000', {jitter: 0.07}));
  drawn += s.at(-28, -28, lean(-0.22), () => sheet(s, {
    w: width, h: height, fill: PAPER.white, height: 5, pts, sides: [0, 4, 6, 7, 5, 0, 3, 6, 7, 0, 0], wild: 0.5,
    inner: print(s, m + 3, width, height, {glass: [9, 7, 9, 5], turn: 0.35, variant: 1, dust: 1.5, hairs: 3, body}),
  }));
  drawn += knife(s, [[-4.4, -6.4], [w + 2.4, -4.6], [w + 4, h + 3.4], [-2.6, h + 5.6]], PAPER.white, 4) + tapeAt(s, -13, -13, 54, -45, 19);
  return cutWindow(s, outside(w, h), `M0 0h${w}v${h}h${-w}z`, drawn);
});

const SNIPS = 44;
export const drawRoundFrame = ({w, copy}: Omit<PieceBox, 'h'>) => drawPiece('frame-round', {w, h: w, seed: SEED, copy}, (s) => {
  const m = SEED * 1013 + w, radius = w / 2, c = radius, big = radius > 170;
  // Two scraps in the corners the circle leaves free, then a ring cut with scissors, then the photocopy torn round it.
  let drawn = s.at(w * 0.02 - 22, w * 0.72, -7, () =>
    newsprint(s, w * 0.34, w * 0.27, PAPER.news, 3, {sides: [4, 5, 9, 7], wild: 0.6, page: {cols: big ? 2 : 1, k: 5.4, head: 0, photo: 0}}));
  drawn += s.at(w * 0.7, -22, 9, () => torn(s, w * 0.27, w * 0.3, PAPER.blue, 3, {sides: [3, 9, 5, 0], wild: 0.6}));
  drawn += sheet(s, {w, h: w, fill: PAPER.pink, height: 6, pts: around(s, c + 2, c + 3, radius + 31, big ? 23 : 17, 1.6)});
  // The last side is cut, not torn: a tear that closes on itself would leave a step where it began.
  const pts = around(s, c - 2, c - 2, radius + 24, SNIPS, 0.8, -2.5);
  const sides = pts.map((_, i) => (i === SNIPS - 1 ? 0 : 3.5 + 8.5 * clamp(0.5 + 0.75 * Math.cos((i / SNIPS) * 2 * Math.PI - Math.PI / 2 - 0.9))));
  const photo = s.fixed(m + 1, () => photoBlot(s, w + 80, w + 80, 3.4));
  const tone = (x: number, y: number) => {
    const d = Math.hypot(x - 40 - c, y - 40 - c) - radius;
    return d < -4 || d > 40 ? 0 : clamp(photo(x, y) * 1.05 + 0.32 * Math.cos(Math.atan2(y - 40 - c, x - 40 - c) - 2.5));
  };
  // The bare glass of the copier, thicker towards the upper right.
  const glass = () => path(`M-60 -60H${w + 60}V${w + 60}H-60z` + poly(around(s, c - 7, c + 8, radius + 14.5, 60, 0.9)), '#000', 'fill-rule="evenodd"');
  const body = s.fixed(m + 2, () => `<g transform="translate(-40 -40)">${halftone(s, w + 80, w + 80, tone, 5.8, '#000', {jitter: 0.07})}</g>` + glass());
  drawn += sheet(s, {w, h: w, fill: PAPER.white, height: 5, pts, sides, wild: 0.62, inner: print(s, m + 3, w, w, {body, variant: 1, dust: 1.6, hairs: 2})});
  if (big) { // a strip pulled off the lower left
    const point = (reach: number, t: number): Point => [c + reach * Math.cos(t), c + reach * Math.sin(t)];
    const arc = (reach: number, from: number, to: number) => Array.from({length: 7}, (_, i) => point(reach, from + ((to - from) * i) / 6));
    const from = 2.24, to = 2.68, across = w * 0.4, down = w * 0.45;
    const under = () => print(s, m + 5, across, down, {variant: 2, hairs: 1, body: s.fixed(m + 6, () => halftone(s, across, down, (_x, y) => 0.12 + y / w, 5.8, '#000', {jitter: 0.06}))});
    drawn += rip(s, [
      ...arc(radius + 20, from, to), point(radius + 12, to + 0.1), ...arc(radius + 8.5, to - 0.03, from + 0.06), point(radius + 17, from - 0.12),
    ], rect(-40, 0, w, w + 40, PAPER.blue) + `<g transform="translate(-40 ${f1(w * 0.6)})">${under()}</g>`, 3, {width: 5, dir: [0.7, 0.7], wild: 0.25});
  }
  drawn += knife(s, around(s, c + 0.8, c + 1, radius + 4.2, 31, 0.7, -1.8), PAPER.white, 4);
  drawn += tapeAt(s, c + (radius + 20) * Math.cos(-2.2), c + (radius + 20) * Math.sin(-2.2), big ? 74 : 60, (-2.2 * 180) / Math.PI + 90, 20);
  return cutWindow(s, outside(w, w), `M0 ${c}a${radius} ${radius} 0 1 0 ${w} 0a${radius} ${radius} 0 1 0 ${-w} 0z`, drawn);
});
