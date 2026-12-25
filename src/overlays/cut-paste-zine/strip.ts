/**
 * The strips of Cut and Paste Zine: the bar in three builds (newspaper, blue paper, photocopy), each with
 * two empty slips for a label and a name, and the label by itself, with one. No two are assembled the same way.
 */
import {clamp, drawPiece, type Area, type FlatBox, type Sketch} from './context';
import {PIECE_SEED, TURN_REF, turnFor} from './layout';
import {isSmallLabel, type StripBuild} from './layout-block';
import {crease, PAPER, paper, sheet, staple, torn, unshaded, type SheetLook} from './paper';
import {halftone, newsprint, page, photoBlot, photoCrumple, print} from './print';

/** Where text fits on each slip: the one for the name and, on a bar, the small one for its label. */
export type SlipAreas = {name: Area; label: Area | null};

const SEED = PIECE_SEED.strip;
/** The colour of the small slip in each build. */
const LABEL_PAPER = {news: PAPER.pink, blue: PAPER.lime, xerox: PAPER.blue} as const;

type Lean = (degrees: number) => number;
/** The tallest slip that takes its whole turn: past it the turn shrinks, or the foot of the slip would leave the text beside it. */
const SLIP_TALL = 720;
const slip = (s: Sketch, area: Area, fill: string, tilt: number, height: number, padX: number, padY: number, look: SheetLook = {}) =>
  s.at(area.x - padX, area.y - padY, tilt * Math.min(1, SLIP_TALL / area.height), () => paper(s, area.width + 2 * padX, area.height + 2 * padY, fill, height, {err: 0.9, calm: true, wild: 0.6, ...look}));
const labelSlip = (s: Sketch, area: Area | null, build: StripBuild, tilt: number) => (area ? slip(s, area, LABEL_PAPER[build], tilt, 2.4, 9, 4) : '');

const news = (s: Sketch, w: number, h: number, _m: number, areas: SlipAreas, lean: Lean) =>
  s.at(4, 9, lean(0.9), () => paper(s, w - 10, h - 9, PAPER.blue, 7)) +
  s.at(-3, 4, lean(-0.5), () => newsprint(s, w + 3, h - 4, PAPER.news, 5, {sides: [8, 11, 5, 0], wild: 0.75, page: {cols: 4, k: 5.2, head: 0, photo: 0.95, pad: 9, pitch: 5.4, copied: true}})) +
  slip(s, areas.name, PAPER.white, lean(-0.6), 4, 12, 7, {sides: [0, 9, 0, 0]}) + labelSlip(s, areas.label, 'news', lean(0.9));

const blue = (s: Sketch, w: number, h: number, m: number, areas: SlipAreas, lean: Lean) => {
  const writing = () => `<g transform="translate(${w - 156} 22) rotate(3)">${page(s, 160, h, {cols: 1, head: 0, photo: 0, k: 6.2, pad: 0})}</g>`;
  const under = () => print(s, m + 1, w + 8, h, {glass: [0, 15, 13, 13], turn: 0.6, variant: 2, body: s.fixed(m + 2, writing)});
  const x = w - 6, y = h - 2;
  return s.at(-6, 4, lean(-0.6), () => sheet(s, {w: w + 8, h: h - 1, fill: PAPER.white, height: 8, inner: under()})) +
    // The blue sheet lost a bite on its right side, down to the photocopy.
    s.at(1, 0, lean(0.45), () => sheet(s, {
      w: x, h: y, fill: PAPER.blue, height: 6, fold: 38, back: PAPER.white, folds: crease(s, x - 116, 0, x - 122, h, 0.9), wild: 0.62,
      pts: [
        [1, 1], [x - 38, 0], [x, 33], [x - 1, y * 0.44], [x - 50, y * 0.47], [x - 88, y * 0.42], [x - 122, y * 0.55], [x - 104, y * 0.72], [x - 58, y * 0.77], [x - 2, y * 0.87], [x - 1, y], [0, y - 1],
      ],
      sides: [0, 0, 0, 6, 8, 7, 9, 4, 5, 5, 0, 0],
    })) + slip(s, areas.name, PAPER.white, lean(0.6), 3, 12, 7) + labelSlip(s, areas.label, 'blue', lean(-1));
};

const xerox = (s: Sketch, w: number, h: number, m: number, {name, label}: SlipAreas, lean: Lean) => {
  const x0 = name.x + name.width - 40, photo = s.fixed(m + 3, () => photoCrumple(s, w - x0, h, 13));
  const body = () => s.fixed(m + 2, () => halftone(s, w - x0, h, (x, y) => photo(x, y) * clamp(x / 26 + 0.25), 5.6, '#000', {x0, jitter: 0.07}));
  return s.at(5, -4, lean(1), () => torn(s, w - 8, h, PAPER.pink, 7, {sides: [6, 8, 9, 5], wild: 0.7})) +
    s.at(-2, 5, lean(-0.4), () => sheet(s, {w: w + 3, h: h - 4, fill: PAPER.grey, height: 4, inner: print(s, m + 1, w + 3, h, {glass: [0, 20, 9, 0], turn: -1.1, variant: 1, dust: 1.5, body: body()})})) +
    // A lime tab shows under the name.
    slip(s, {x: name.x - 6, y: h - 26, width: 60, height: 12}, PAPER.lime, -3, 2, 12, 5, {calm: false}) + slip(s, name, PAPER.white, lean(0.45), 6, 12, 7) + labelSlip(s, label, 'xerox', lean(-0.8)) +
    s.at(6, 30, 78, () => staple(s, 26)) + s.at(w - 36, 16, 24, () => staple(s));
};

/** A photocopied strip on coloured paper, with a clean slip over it. The small one keeps the same three sheets, with less in each. */
const single = (s: Sketch, w: number, h: number, m: number, {name}: SlipAreas, lean: Lean, flat: boolean) => {
  const small = isSmallLabel(h), photo = s.fixed(m + 3, () => photoBlot(s, w, h, 3.2)), width = w + 2, height = h - 3, corner = small ? 7 : 12;
  const tone = (x: number, y: number) => clamp((x < w / 2 ? 0.85 - x / (w * 0.45) : (x - w * 0.62) / (w * 0.4)) + (photo(x, y) - 0.45) * 0.7);
  const under = s.at(small ? 3 : 4, small ? 5 : 7, lean(small ? 0.5 : 0.7), () =>
    torn(s, w - 4, h - (small ? 3 : 5), small ? PAPER.pink : PAPER.blue, small ? 5 : 7, {...unshaded(flat), sides: [0, small ? 6 : 9, small ? 6 : 9, 0], wild: small ? 0.45 : 0.7}));
  const body = s.fixed(m + 2, () => halftone(s, w, h, tone, small ? 5.4 : 5.8, '#000', {jitter: 0.06}));
  return under + s.at(-3, 0, lean(-0.35), () => sheet(s, {
    w: width, h: height, fill: small ? PAPER.white : PAPER.pink, height: 4, pts: [[0, 0], [width, 0], [width, height - corner], [width - corner, height], [0, height]],
    sides: small ? [3, 7, 5, 4, 0] : [4, 11, 8, 6, 0], wild: small ? 0.45 : 0.7,
    inner: print(s, m + 1, w + 2, h, {glass: [0, 0, small ? 6 : 9, small ? 7 : 10], turn: 0.5, variant: 2, dust: 1.2, hairs: 1, body}),
  })) + slip(s, name, PAPER.white, lean(small ? 0.3 : 0.5), 3, small ? 8 : 12, small ? 7 : 9, {sides: [0, small ? 6 : 9, 0, 0], wild: small ? 0.45 : 0.6});
};

const BUILDS = {news, blue, xerox, label: single};
export const drawStrip = (build: StripBuild | 'label', {w, h, copy, flat = false}: FlatBox, areas: SlipAreas) => drawPiece('strip-' + build, {w, h, seed: SEED, copy}, (s) =>
  BUILDS[build](s, w, h, SEED * 1019 + w, areas, (degrees) => turnFor(degrees, w, build === 'label' ? TURN_REF.label : TURN_REF.strip), flat));
