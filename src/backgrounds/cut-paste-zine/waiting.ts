/**
 * The waiting screen of Cut and Paste Zine: an open zine on the cutting mat, two photocopied pages stapled
 * at the fold over a blue and a pink sheet, with a strip of blank paper taped across them for the words.
 *
 * The sheets round it, the zine and the strip come from one stream of draws, in this order: the drawing
 * the owner approved (W-01) is that stream.
 */
import {createSketch, rect, SHADOW, type Sketch} from '../../overlays/cut-paste-zine/context';
import {crease, PAPER, paper, sheet, staple, tapeAt, torn} from '../../overlays/cut-paste-zine/paper';
import type {Drawing} from '../../overlays/cut-paste-zine/pose';
import {halftone, newsprint, page, photoBlot, photoCrumple, print, xerox} from '../../overlays/cut-paste-zine/print';
import {drawGrid} from './mat';
import {WAITING_SHEETS} from './scene';

const SEED = 60;
type SheetId = (typeof WAITING_SHEETS)[number]['id'];
const DRAWS: Record<SheetId, (s: Sketch, w: number, h: number, lift: number) => string> = {
  'waiting-news': (s, w, h, lift) => newsprint(s, w, h, PAPER.news, lift, {sides: [0, 9, 11, 0], page: {cols: 4, k: 4.8, head: 46, photo: 0}}),
  'waiting-blue': (s, w, h, lift) => torn(s, w, h, PAPER.blue, lift, {sides: [0, 0, 12, 9], folds: crease(s, 0, 150, w, 130)}),
  'waiting-pink': (s, w, h, lift) => {
    const body = s.fixed(71, () => { const blot = photoBlot(s, w, h, 3); return halftone(s, w, h, (x, y) => blot(x, y) * 0.66 - 0.1, 6, '#000', {jitter: 0.08}); });
    return xerox(s, w, h, PAPER.pink, lift, {sides: [12, 8, 0, 0], copy: {glass: [0, 26, 0, 0], turn: 1.4, variant: 1, hairs: 4, body}});
  },
  'waiting-photo': (s, w, h, lift) => newsprint(s, w, h, PAPER.news, lift, {sides: [9, 0, 0, 7], page: {cols: 3, k: 5.2, head: 0, photo: 0.6, pitch: 5.6, copied: true}}),
};

/** One page of the zine, and where its top left corner lies. */
const PAGE = {x: 330, y: 128, width: 630, height: 824} as const;
/** The strip for the words: it lies crooked, torn at both ends. */
const STRIP = {x: 392, y: 426, width: 1140, height: 226, turn: -1.1} as const;
/** Where words fit on the strip, in the screen's px. */
export const WAITING_TEXT = {x: 430, y: 440, width: 1070, height: 184} as const;

/** Each page dips into the fold: a shade that runs out over 46 px of the left one and 60 of the right. */
const fold = (s: Sketch, h: number) => {
  const left = s.id('g'), right = s.id('g'), stop = (offset: number, opacity: number) => `<stop offset="${offset}" stop-color="${SHADOW}" stop-opacity="${opacity}"/>`;
  s.define(`<linearGradient id="${left}">${stop(0, 0)}${stop(1, 0.42)}</linearGradient><linearGradient id="${right}">${stop(0, 0.34)}${stop(0.25, 0.12)}${stop(1, 0)}</linearGradient>`);
  return rect(PAGE.width - 46, 0, 46, h, `url(#${left})`) + rect(PAGE.width, 0, 60, h, `url(#${right})`);
};
/** Paper under the fold: each page is cut up to 2.2 px off, and the sheets below would show as a line of blue and pink between the two. */
const underFold = (h: number) => rect(PAGE.width - 5, 1, 10, h - 5, PAPER.grey);
const leftPage = (s: Sketch, w: number, h: number) => sheet(s, {w, h, fill: PAPER.white, height: 6, inner: print(s, 811, w, h, {
  glass: [0, 0, 15, 20], turn: -0.7, variant: 1, dust: 1.4, hairs: 3, body: s.fixed(812, () => {
    const crumple = photoCrumple(s, w - 60, 330, 34);
    return `<g transform="translate(46 34)">${halftone(s, w - 92, 236, crumple, 6.4, '#000', {jitter: 0.07})}</g><g transform="translate(34 590)">${page(s, w - 66, 224, {cols: 3, k: 5.6, head: 0, photo: 0, pad: 10})}</g>`;
  }),
})});
const rightPage = (s: Sketch, w: number, h: number) => sheet(s, {w, h, fill: PAPER.grey, height: 6, inner: print(s, 821, w, h, {
  glass: [18, 14, 0, 0], turn: 0.6, variant: 2, dust: 1.2, hairs: 3, body: s.fixed(822, () => {
    const writing = `<g transform="translate(22 30)">${page(s, w - 60, 250, {cols: 3, k: 5.6, head: 44, photo: 0, pad: 10})}</g>`, blot = photoBlot(s, w, 260, 3.2);
    return writing + halftone(s, w - 70, 224, (x, y) => blot(x, y), 6.4, '#000', {x0: 28, y0: 580, jitter: 0.07});
  }),
})});

const drawZine = (s: Sketch) => {
  const {x, y, width: w, height: h} = PAGE;
  let drawn = s.at(x - 16, y + 18, -2.1, () => paper(s, 2 * w + 8, h, PAPER.blue, 16));
  drawn += s.at(x + 10, y + 2, 0.9, () => torn(s, 2 * w + 14, h + 6, PAPER.pink, 10, {sides: [0, 9, 6, 0]}));
  drawn += s.at(x, y, -0.6, () => underFold(h) + leftPage(s, w, h) + s.at(w, 0, 0, () => rightPage(s, w, h)) + fold(s, h) +
    s.at(w - 1, 210, 90, () => staple(s, 34)) + s.at(w - 1, h - 236, 90, () => staple(s, 34)));
  drawn += s.at(STRIP.x, STRIP.y, STRIP.turn, () => paper(s, STRIP.width, STRIP.height, PAPER.white, 7, {err: 1.5, calm: true, wild: 0.7, sides: [0, 11, 0, 6]}));
  return drawn + tapeAt(s, 402, 440, 128, -38, 34) + tapeAt(s, 1524, 636, 118, -33, 34);
};

type Placed = {id: string; x: number; y: number; turn: number};
/** The mat with its loose sheets, one still drawing for the whole loop, and the zine in each of its four prints. */
export const drawWaiting = (seed: number, loose: readonly Placed[]): {ground: Drawing; zine: (copy: number) => Drawing} => {
  const mat = createSketch('table-', {seed}), marks = drawGrid(mat), s = createSketch('waiting-', {seed: SEED});
  const sheets = WAITING_SHEETS.map(({id, width, height, lift}) => {
    const {x, y, turn} = loose.find((placed) => placed.id === id)!;
    return s.at(x, y, turn, () => DRAWS[id](s, width, height, lift));
  });
  const next = s.state();
  return {
    ground: {defs: mat.defs() + s.defs(), body: marks + sheets.join('')},
    zine: (copy) => { const own = createSketch(`zine-${copy}-`, {seed: next, copy}), body = drawZine(own); return {defs: own.defs(), body}; },
  };
};
