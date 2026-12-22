/**
 * What the table of Cut and Paste Zine shows, at its real size: the cutting mat with its knife marks,
 * the loose sheets that never move, and the six sheets of the three piles, each drawn once round its own centre.
 */
import {createSketch, f1, rect, SHADOW, SHADOW_BLUR, SHADOW_X, SHADOW_Y, shade, type Sketch} from '../../overlays/cut-paste-zine/context';
import type {Pose} from '../../overlays/cut-paste-zine/motion';
import {crease, PAPER, torn, type SheetLook, type Silhouette} from '../../overlays/cut-paste-zine/paper';
import {halftone, newsprint, page, photoBlot, photoCrumple, xerox} from '../../overlays/cut-paste-zine/print';
import {PILE_SHEETS, type PileSheet} from './falls';
import {LOOSE_SHEETS} from './scene';

const W = 1920, H = 1080;
const grid = (s: Sketch) => {
  let fine = '', bold = '', cuts = '';
  for (let x = 14; x < W; x += 20) if (((x - 14) / 20) % 5) fine += `M${x} 0V${H}`; else bold += `M${x} 0V${H}`;
  for (let y = 10; y < H; y += 20) if (((y - 10) / 20) % 5) fine += `M0 ${y}H${W}`; else bold += `M0 ${y}H${W}`;
  for (let i = 0; i < 130; i++) {
    const x = s.between(0, W), y = s.between(0, H), angle = s.pick([0, 0, 1.57, 1.57, s.between(0, 3.1)]) + s.between(-0.06, 0.06), length = s.between(20, 210);
    cuts += `M${f1(x)} ${f1(y)}l${f1(Math.cos(angle) * length)} ${f1(Math.sin(angle) * length)}`;
  }
  return rect(0, 0, W, H, PAPER.table) + `<g fill="none" stroke="${PAPER.line}"><path d="${fine}" stroke-width=".8" opacity=".2"/><path d="${bold}" stroke-width="1.1" opacity=".42"/>` +
    `<path d="${cuts}" stroke-width="1" opacity=".3"/><path d="${cuts}" stroke="${SHADOW}" stroke-width="1" opacity=".35" transform="translate(.9 1)"/></g>` +
    rect(0, 0, W, H, 'url(#grain)') + rect(0, 0, W, H, 'url(#light)');
};

type LooseId = (typeof LOOSE_SHEETS)[number]['id'];
type SheetDraw = {seed: number; draw: (s: Sketch, w: number, h: number, lift: number) => string};
const LOOSE_DRAWS: Record<LooseId, SheetDraw> = {
  'blue-corner': {seed: 11, draw: (s, w, h, lift) => torn(s, w, h, PAPER.blue, lift, {sides: [0, 0, 13, 9], folds: crease(s, 0, 120, 660, 96)})},
  'crumpled-copy': {seed: 12, draw: (s, w, h, lift) => xerox(s, w, h, PAPER.white, lift, {sides: [0, 0, 10, 0], copy: {
    glass: [0, 60, 0, 18], turn: 2, variant: 1, body: halftone(s, 300, 330, photoCrumple(s, 300, 330, 30), 5.6, '#000', {x0: 30, y0: 20, jitter: 0.08}),
  }})},
  newspaper: {seed: 13, draw: (s, w, h, lift) => newsprint(s, w, h, PAPER.news, lift, {sides: [10, 5, 0, 0], page: {cols: 3, k: 4.7, head: 44, photo: 0}})},
  'pink-copy': {seed: 14, draw: (s, w, h, lift) => {
    const blot = s.fixed(9, () => photoBlot(s, 740, 420, 3));
    return xerox(s, w, h, PAPER.pink, lift, {sides: [13, 8, 0, 0], folds: crease(s, 470, 0, 486, 420), copy: {
      glass: [0, 30, 0, 0], turn: 1.6, variant: 1, hairs: 5, body: halftone(s, w, h, (x, y) => blot(x, y) * 0.62 - 0.1, 6, '#000', {jitter: 0.08}),
    }});
  }},
  'blue-foot': {seed: 15, draw: (s, w, h, lift) => torn(s, w, h, PAPER.blue, lift, {sides: [11, 0, 0, 7]})},
  'typed-page': {seed: 16, draw: (s, w, h, lift) => xerox(s, w, h, PAPER.grey, lift, {sides: [0, 0, 0, 0], copy: {
    glass: [22, 26, 0, 0], turn: -1.7, variant: 2, body: page(s, w, h, {cols: 2, k: 6, head: 40, photo: 0.6, pitch: 6}),
  }})},
  'news-scrap': {seed: 17, draw: (s, w, h, lift) => newsprint(s, w, h, PAPER.news, lift, {sides: [0, 6, 7, 4], page: {cols: 1, head: 0, photo: 0, k: 5}})},
  'white-scrap': {seed: 18, draw: (s, w, h, lift) => torn(s, w, h, PAPER.white, lift, {sides: [5, 9, 3, 0]})},
  'grey-scrap': {seed: 20, draw: (s, w, h, lift) => torn(s, w, h, PAPER.grey, lift, {sides: [4, 0, 9, 8]})},
};

export type Drawing = {defs: string; body: string};
type Placed = {id: string; x: number; y: number; turn: number};
/** The mat, with new knife marks for every seed, and its loose sheets where the scene lays them: one still drawing for the whole loop. */
export const drawMat = (seed: number, loose: readonly Placed[]): Drawing => {
  const s = createSketch('table-', {seed}), marks = grid(s);
  const sheets = LOOSE_SHEETS.map(({id, width, height, lift}) => {
    const {x, y, turn} = loose.find((sheet) => sheet.id === id)!, {seed: own, draw} = LOOSE_DRAWS[id];
    return s.fixed(own, () => s.at(x, y, turn, () => draw(s, width, height, lift)));
  });
  return {defs: s.defs(), body: marks + sheets.join('')};
};

type PileDraw = {seed: number; draw: (s: Sketch, w: number, h: number, look: SheetLook) => string};
const PILE_DRAWS: Record<PileSheet, PileDraw> = {
  'top-a': {seed: 117, draw: (s, w, h, look) => newsprint(s, w, h, PAPER.news, 0, {...look, sides: [0, 7, 11, 5], page: {cols: 4, head: 0, photo: 0, k: 5}})},
  'top-b': {seed: 118, draw: (s, w, h, look) => torn(s, w, h, PAPER.pink, 0, {...look, sides: [0, 9, 12, 4], folds: crease(s, 0, 112, 440, 92, 0.9)})},
  'bottom-a': {seed: 121, draw: (s, w, h, look) => torn(s, w, h, PAPER.pink, 0, {...look, sides: [10, 7, 6, 9], folds: crease(s, 300, 0, 286, 196, 0.8)})},
  'bottom-b': {seed: 122, draw: (s, w, h, look) => xerox(s, w, h, PAPER.white, 0, {...look, sides: [9, 0, 7, 0], copy: {
    glass: [0, 22, 0, 20], turn: -1.1, variant: 2, hairs: 2, body: page(s, w, h, {cols: 5, k: 5.4, head: 0, photo: 0}),
  }})},
  'right-a': {seed: 119, draw: (s, w, h, look) => torn(s, w, h, PAPER.white, 0, {...look, sides: [9, 0, 11, 6], folds: crease(s, 0, 214, 330, 196, 0.9)})},
  'right-b': {seed: 120, draw: (s, w, h, look) => xerox(s, w, h, PAPER.pink, 0, {...look, sides: [8, 0, 10, 0], copy: {
    glass: [0, 0, 16, 12], turn: 1.3, variant: 1, hairs: 3, body: halftone(s, w, h, (_x, y) => 0.05 + (0.75 * y) / h, 5.8, '#000', {jitter: 0.08}),
  }})},
};
export type LooseSheet = Drawing & {silhouette: string};
/** A sheet that falls: no shadow of its own, at its resting angle, round its centre. */
export const drawPileSheet = (id: PileSheet): LooseSheet => {
  const {width, height, angle} = PILE_SHEETS[id], {seed, draw} = PILE_DRAWS[id], s = createSketch(`${id}-`, {seed});
  let silhouette = '';
  // at() leaves the tilt in the drawing's own shadows (the folded corners); the sheet's shadow comes from its pose.
  const bare = (outline: Silhouette) => { silhouette = outline.d; };
  let drawn = '';
  s.at(0, 0, angle, () => (drawn = draw(s, width, height, {bare})));
  return {defs: s.defs(), body: `<g transform="rotate(${angle}) translate(${-width / 2} ${-height / 2})">${drawn}</g>`, silhouette};
};

const f2 = (value: number) => (Math.round(value * 100) / 100).toString();
const placed = ({x, y, turn, scale}: Pose) => `translate(${f2(x)} ${f2(y)}) rotate(${f2(turn)}) scale(${scale.toFixed(4)})`;
/** The shadow of a sheet in the air, by the one light: it slides, softens and fades with the height. ref: the id of its blur. */
export const poseShadow = (id: PileSheet, pose: Pose, silhouette: string, ref: string) => {
  const {width, height, angle} = PILE_SHEETS[id], t = (-(pose.turn + angle) * Math.PI) / 180, x = (SHADOW_X * pose.height) / pose.scale, y = (SHADOW_Y * pose.height) / pose.scale;
  return `<filter id="${ref}" x="-.8" y="-.8" width="2.6" height="2.6" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f2((pose.height * SHADOW_BLUR) / pose.scale)}"/></filter>` +
    `<g transform="${placed(pose)} rotate(${angle}) translate(${f2(x * Math.cos(t) - y * Math.sin(t) - width / 2)} ${f2(x * Math.sin(t) + y * Math.cos(t) - height / 2)})">` +
    `<path d="${silhouette}" fill="${SHADOW}" opacity="${shade(pose.height).toFixed(3)}" filter="url(#${ref})"/></g>`;
};
/** A sheet in its pose, over its shadow. */
export const poseSheet = (id: PileSheet, pose: Pose, {body, silhouette}: LooseSheet, ref: string) =>
  poseShadow(id, pose, silhouette, ref) + `<g transform="${placed(pose)}">${body}</g>`;
