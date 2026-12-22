/**
 * The two frames of the stream grid. Their neighbours are 24 px away, so the paper keeps close to the
 * window: at most half that gap where another piece sits beside it, and more only towards the edge of
 * the stream. They were drawn on the stream, and keep its coordinates: `at` is where the window sits there.
 */
import {createSketch, path, rect, type Area, type PieceBox, type Sketch} from './context';
import {cutWindow} from './frame-sheet';
import {PIECE_SEED, TURN_REF, turnFor} from './layout';
import {opening, PAPER, rip, tapeAt, torn, TONER} from './paper';
import {halftone, page, toner, xerox} from './print';

const turned = (x: number, y: number, degrees: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${degrees})">${body}</g>`;

/** The game: the grey photocopy under a white sheet, whose bands carry weak toner, and a bite in the top one. fold: px the white sheet comes down at the top, in a file whose bleed would cut it. */
export const gameSheets = (s: Sketch, at: Area, fold = 0) => {
  const {x, y, width: w, height: h} = at, lean = (degrees: number) => turnFor(degrees, w, TURN_REF.game), wide = w + 16, reach = Math.min(420, h - 12);
  let drawn = s.at(x - 18, y - 34, lean(-0.28), () => xerox(s, w + 42, h + 58, PAPER.grey, 13, {copy: {glass: [16, 16, 16, 16], turn: 0.2, dust: 0.1}}));
  // Only the bands that will show are printed: above, below and to the right of the window.
  const above = path(`M${wide - 784} -6H${wide + 6}V44H${wide}L${wide - 6} 13Q${wide - 324} 6 ${wide - 784} -6z`, '#000') +
    halftone(s, 300, 38, (px) => 0.85 * (1 - px / 300), 5, '#000', {x0: 4}) + turned(330, 12, 0.5, page(s, 190, 34, {cols: 1, head: 0, photo: 0, k: 4.2, pad: 0}));
  let bands = turned(4, 4, 0, toner(s, wide, 38, {variant: 0, turn: 0, dust: 1.5, body: above}));
  const below = path('M0 20V11Q500 13 900 17V20z', '#000') + halftone(s, 434, 17, (px) => 0.9 * Math.sin((Math.PI * px) / 434), 5, '#000', {x0: wide - 434});
  bands += turned(4, -fold + h + 43, 0, toner(s, wide, 17, {variant: 1, turn: 0, dust: 2, body: below}));
  bands += turned(wide - 1, 44 - fold, 0, toner(s, 13, h - 12, {variant: 2, turn: 0, dust: 3, hairs: 1, body: path(`M14 0V${reach}L9 ${reach - 8}L5 0z`, '#000')}));
  drawn += s.at(x - 12, y - 42 + fold, lean(0.12), () => torn(s, w + 34, h + 64 - fold, PAPER.white, 5, {sides: [4, 13, 7, 0], err: 1.5, inner: bands}));
  const b = x + w - 622, t = y - 30;
  const under = rect(b - 18, t - 16, 350, 48, PAPER.blue) + turned(b - 12, t - 12, 1, `<g opacity=".8">${page(s, 340, 60, {cols: 2, head: 0, photo: 0, k: 5, pad: 0})}</g>`);
  drawn += rip(s, [[b, t], [b + 62, t - 7], [b + 172, t - 3], [b + 270, t - 8], [b + 312, t + 6], [b + 262, t + 20], [b + 147, t + 17], [b + 62, t + 22]], under, 5, {width: 9, wild: 0.6});
  return drawn + opening(s, at, [5, 7, 4, 3], TONER, 5);
};
/** The camera. fold: px the pink sheet comes down at the top, in a file whose bleed would cut it. */
export const cameraSheets = (s: Sketch, at: Area, fold = 0) => {
  const {x, y, width: w, height: h} = at, lean = (degrees: number) => turnFor(degrees, w, TURN_REF.cam);
  let drawn = s.at(x - 6, y - 48 + fold, lean(1.5), () => torn(s, w + 32, h + 64 - fold, PAPER.pink, 9, {sides: [6, 10, 8, 5]}));
  drawn += s.at(x - 13, y - 41, lean(-0.5), () => xerox(s, w + 34, h + 64, PAPER.white, 5, {copy: {
    glass: [17, 13, 12, 5], turn: 1.1, variant: 1, dust: 1.4, body: halftone(s, w + 34, 90, (px, py) => 0.75 - py / 110 - px / 900, 5.4, '#000', {jitter: 0.05}),
  }}));
  return drawn + opening(s, at, [6, 3, 5, 4], PAPER.white, 4);
};

/** Where the approved windows sit on the 1920×1080 stream. */
export const GAME_AT = {x: 52, y: 82};
export const CAMERA_AT = {x: 1518, y: 82};
const TAPE_SEED = 80;
/** Px the tape of the game goes further up than its white sheet, which only folds by what is left. */
const TAPE_OVER_SHEET = 9;

const inFile = (name: string, seed: number, from: {x: number; y: number}, {w, h, copy = 0}: PieceBox, fold: number, draw: (s: Sketch, at: Area) => string) => {
  const s = createSketch(`${[name, w, h, copy, ...(fold ? [`fold${fold}`] : [])].join('-')}---`, {seed, copy}), at = {...from, width: w, height: h};
  // Outside everything drawn: a tall sheet leans further out.
  const far = Math.max(99, Math.round(h * 0.05));
  const outer = `M${at.x - far} ${at.y - far}h${w + 2 * far}v${h + 2 * far}h${-w - 2 * far}z`;
  const body = cutWindow(s, outer, `M${at.x} ${at.y}h${w}v${h}h${-w}z`, draw(s, at));
  return `<g transform="translate(${-at.x} ${-at.y})"><defs>${s.defs()}</defs>${body}</g>`;
};
/** One strip of tape per frame, whole inside its own bleed: on the stream they held two pieces together, and a file holds one. fold: see topFold in layout-frame.ts. */
export const drawGameFrame = (box: PieceBox, fold = 0) => inFile('frame-game', PIECE_SEED.game, GAME_AT, box, fold, (s, at) =>
  gameSheets(s, at, Math.max(0, fold - TAPE_OVER_SHEET)) + s.fixed(TAPE_SEED, () => tapeAt(s, at.x - 2, at.y - 22 + fold, 84, -44)));
export const drawCameraFrame = (box: PieceBox, fold = 0) => inFile('frame-camera', PIECE_SEED.cam, CAMERA_AT, box, fold, (s, at) =>
  cameraSheets(s, at, fold) + s.fixed(TAPE_SEED, () => tapeAt(s, at.x + at.width / 2 + 6, at.y - 41 + fold, 122, -4, 27)));
