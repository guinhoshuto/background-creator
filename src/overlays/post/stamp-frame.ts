// The still frame of the Pen Pal Post kit, as SVG markup: a port of the approved scene (review PP-01) for
// rectangular windows and of the wax seal (review RD-03) for round ones, both of 2026-12-21. Every measure
// is in px and none scales with the window. Our own drawing, in code.
import {inscribedRect, roundRect} from '../shared/geometry';
import {getBoxCanvas, type AssetLayout} from '../shared/box';
import type {FrameFit} from '../shared/layout';
import type {PanelShape} from '../shared/shape';
import {C, at, boxPath, ell, grainDefs, hollow, line, liveGrain, outsideOf, path, perforatedBox, stampMark, wavePath, type Box} from './art';

export type StampFrameInput = {width: number; height: number; bleed: number; fit: FrameFit; shape: PanelShape; accentColor: string};

/** The paper around a rectangular window: the drawn frame the layout grid keeps room for (GRID_REACH). */
export const PAPER = {left: 12, top: 42, right: 22, bottom: 22} as const;
/** The perforation. The scene's holes (radius 7, 11 px apart) touched the accent line on the 12 px side; these share their centres. */
export const HOLE = {radius: 5, gap: 15} as const;
const SHADOW = {x: 9, y: 11, stroke: 6} as const;
/** Ink stroked under the paper: only its outer half shows. */
const OUTLINE = 7;
/** The accent line, laid against the window from outside. */
const ACCENT = 5;
/** What the ink (top, left) and the shadow (right, bottom) need inside the file of a full-screen frame. */
const SCREEN_INSET = {left: Math.ceil(OUTLINE / 2), top: Math.ceil(OUTLINE / 2), right: SHADOW.x + SHADOW.stroke / 2, bottom: SHADOW.y + SHADOW.stroke / 2} as const;

/** The line the marks, the cancellation and the value dots sit on, above the window. */
const MARK_LINE = 20;
/** From this window width on, the top has room for the four marks, the cancellation and the three dots. */
export const WIDE_FROM = 560;
const WIDE = {marks: ['light', 'yarn', 'cactus', 'bloom'], left: 30, step: 44, dots: 3, right: 64} as const;
const NARROW = {marks: ['radio', 'comet'], left: 16, step: 40, dots: 2, right: 32} as const;
const DOT = {radius: 6, step: 20} as const;
/** The cancellation, measured from the window's right side. */
const CANCEL = {waves: 330, width: 176, bow: 7, bows: 6, rows: [-8, 0, 8], stroke: 3, ring: 130, radius: 13, core: 6} as const;

/** The wax ring: how far its edge stands from the window, and the two waves that bend it ([px, turns, degrees]). */
const WAX = {reach: 27, waves: [[4, 7, 20], [2.5, 4, 80]], outline: 6} as const;
/** The light on the wax: two strokes that run inside the ink edge, `gap` px off it, wherever the waves take it. */
const GLINT = {width: 5, gap: 1, spans: [[-150, -118], [-110, -105]]} as const;
const WAX_REACH = WAX.reach + WAX.waves[0][0] + WAX.waves[1][0];

/** The canvas, the window the camera shows through and, around a rectangular one, the paper. */
export const getStampFrame = ({width, height, bleed, fit, shape}: Omit<StampFrameInput, 'accentColor'>) => {
  const {canvas, box} = getBoxCanvas({width, height, bleed});
  const window: Box = fit === 'window' ? box : {
    x: box.x + SCREEN_INSET.left + PAPER.left, y: box.y + SCREEN_INSET.top + PAPER.top,
    width: width - SCREEN_INSET.left - PAPER.left - PAPER.right - SCREEN_INSET.right,
    height: height - SCREEN_INSET.top - PAPER.top - PAPER.bottom - SCREEN_INSET.bottom,
  };
  const paper: Box = {
    x: window.x - PAPER.left, y: window.y - PAPER.top,
    width: window.width + PAPER.left + PAPER.right, height: window.height + PAPER.top + PAPER.bottom,
  };
  const outset = fit === 'screen' ? 0 : shape === 'circle' ? WAX_REACH + SHADOW.y : PAPER.top + OUTLINE / 2;
  return {canvas, box, window, paper, outset};
};

export const getStampFrameLayout = (props: StampFrameInput): AssetLayout => {
  const {canvas, box, window, outset} = getStampFrame(props);
  const hole = props.shape === 'circle' ? inscribedRect(roundRect(window, window.width / 2)) : {...window};
  return {canvas, box, content: {...window}, hole, outset};
};

/** Marks on the left, cancellation and value dots on the right, as in the scene; the window's width alone decides which. */
const topMarks = ({x, y, width}: Box) => {
  const set = width >= WIDE_FROM ? WIDE : NARROW, right = x + width, row = y - MARK_LINE;
  const marks = set.marks.map((name, i) => stampMark(name, x + set.left + i * set.step, row)).join('');
  const dots = Array.from({length: set.dots}, (_, i) => path(ell(right - set.right + i * DOT.step, row, DOT.radius), C.ink)).join('');
  const cancel = set !== WIDE ? '' : CANCEL.rows.map((dy) => line(wavePath(right - CANCEL.waves, row + dy, CANCEL.width, CANCEL.bow, CANCEL.bows), CANCEL.stroke, C.brick)).join('')
    + path(ell(right - CANCEL.ring, row, CANCEL.radius), 'none', C.brick, CANCEL.stroke) + path(ell(right - CANCEL.ring, row, CANCEL.core), C.brick);
  return marks + dots + cancel;
};

const paperMarkup = (props: StampFrameInput, id: string) => {
  const {canvas, window, paper} = getStampFrame(props);
  const edge = perforatedBox(paper, HOLE.radius, HOLE.gap), hole = boxPath(window), half = ACCENT / 2;
  const around = {x: window.x - half, y: window.y - half, width: window.width + ACCENT, height: window.height + ACCENT};
  return outsideOf(id, canvas, hole, at(SHADOW.x, SHADOW.y, 0, 1, path(edge, C.bgDark, C.bgDark, SHADOW.stroke)))
    + path(edge, 'none', C.ink, OUTLINE) + hollow(edge, hole, C.paper!) + path(boxPath(around), 'none', props.accentColor, ACCENT) + topMarks(window);
};

/** The approved drawing keeps two decimals here, and so does the port. */
const cents = (value: number) => Number(value.toFixed(2));
const radians = (degrees: number) => degrees * Math.PI / 180;
const onCircle = (radius: number, degrees: number) => `${cents(Math.cos(radians(degrees)) * radius)} ${cents(Math.sin(radians(degrees)) * radius)}`;
/** The waves' push outwards (or inwards, below 0) at this angle, in px. */
const waxBend = (degrees: number) => WAX.waves.reduce((sum, [size, turns, shift]) => sum + size * Math.sin(radians(degrees * turns + shift)), 0);
/** The edge of the wax around a window of this radius, centred on 0 0: a circle bent by two waves of whole turns. */
export const waxEdge = (radius: number) => {
  let d = '';
  for (let degrees = 0; degrees < 360; degrees += 2) d += (degrees ? 'L' : 'M') + onCircle(radius + WAX.reach + waxBend(degrees), degrees);
  return d + 'z';
};
/** The light on that wax. It follows the edge: on a plain circle it covered the ink where the edge dips between two bumps. */
export const waxGlints = (radius: number) => GLINT.spans.map(([from, to]) => {
  const middle = radius + WAX.reach - WAX.outline / 2 - GLINT.gap - GLINT.width / 2;
  let d = '';
  for (let degrees = from; degrees <= to; degrees++) d += (d ? 'L' : 'M') + onCircle(middle + waxBend(degrees), degrees);
  return line(d, GLINT.width, C.blush);
}).join('');

const waxMarkup = (props: StampFrameInput, id: string) => {
  const {canvas, window} = getStampFrame(props), radius = window.width / 2, cx = window.x + radius, cy = window.y + radius;
  const edge = waxEdge(radius), hole = ell(0, 0, radius);
  const ring = (offset: number, colour: string, width: number) => path(ell(0, 0, radius + offset), 'none', colour, width);
  return grainDefs('gd', C.brick!)
    + outsideOf(id, canvas, ell(cx, cy, radius), at(cx + SHADOW.x, cy + SHADOW.y, 0, 1, path(edge, C.bgDark)))
    + at(cx, cy, 0, 1, hollow(edge, hole, C.coral!) + `<g fill-rule="evenodd">${liveGrain(`${edge}${hole}`, C.brick!, 'gd')}</g>` + path(edge, 'none', C.ink, WAX.outline)
      // The innermost ink line is the approved one minus the 1 px it laid over the window.
      + ring(5, C.brick!, 9) + ring(10, C.ink!, 3.5) + ring(1.5, C.ink!, 3) + waxGlints(radius));
};

/** The whole frame, in canvas px. `id` names its clip path: two frames in one document need their own. */
export const stampFrameMarkup = (props: StampFrameInput, id = 'stamp-frame') =>
  (props.shape === 'circle' ? waxMarkup(props, id) : paperMarkup(props, id));
