import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SundayGrooveFrameArt} from '../src/overlays/sunday-groove/SundayGrooveFrame';
import {frameFlowers, frameReach, frameWindow} from '../src/overlays/sunday-groove/geometry-frame';
import {samplePath} from '../src/overlays/sunday-groove/ink';
import {getSundayGrooveMask, sundayGrooveFrameSchema} from '../src/overlays/sunday-groove/layout-frame';
import type {SundayGrooveFrameProps} from '../src/overlays/sunday-groove/schema';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

/**
 * The Sunday Groove frames, read as pictures: `paint` answers which colour the drawing leaves at a point of the box's own px
 * (the window's, but on a whole screen), so each rule below is a colour at a literal place. One hash per size and version
 * holds the rest, in tests/__snapshots__/sunday-groove-frame.json. An intended change of drawing regenerates it, and its
 * diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-frame.test.ts
 */

const INK = '#33170C', MAIN = '#E2611F', CREAM = '#FBE6BE', COOL = '#1E8C86', WARM = '#F1AE2B';
/** The wood in orange-teal, its dark grain and its light one. */
const WOOD = ['#8F4820', '#6C3518', '#A55C2D'];
const BLACK = '#210F08', GROOVE = '#742A0F';

const frame = (id: string, more: object = {}) => sundayGrooveFrameSchema.strict().parse({...sizeProps(getSize(id)), ...more});
const markup = (props: SundayGrooveFrameProps, at = 0, durationInFrames = Math.round(props.durationSeconds * 60)) =>
  renderToStaticMarkup(createElement(SundayGrooveFrameArt, {props, frame: at, durationInFrames}));

const IDS = sizesForKind('border').map(({id}) => id);
/** Every named size with and without flowers, and the grid's game with the bleed its pack uses. */
const CASES: [string, SundayGrooveFrameProps][] = [
  ...IDS.flatMap((id) => ['groove', 'none'].map((ornaments): [string, SundayGrooveFrameProps] => [`${id} ${ornaments}`, frame(id, {ornaments})])),
  ['layout-game groove 84', frame('layout-game', {bleed: 84})],
];

// ---- a small reader of the drawing

type Point = readonly [number, number];
type Matrix = readonly [number, number, number, number, number, number];
type Line = {points: Point[]; box: readonly [number, number, number, number]};
/** `box` goes round all the lines: most points are out of most shapes. */
type Area = {lines: Line[]; box: Line['box']; evenOdd: boolean};
type Clip = Area & {inverse: Matrix};
/** `key` tells two frames' shapes apart: one drawn alike in both has the same. */
type Shape = {key: string; inverse: Matrix; clips: Clip[]; area: Area; fill: string; stroke: string; width: number; faint: boolean; dots: boolean; runs: boolean};

const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const inverted = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};
const matrixOf = (transform = ''): Matrix => [...transform.matchAll(/(\w+)\(([^)]*)\)/g)].reduce<Matrix>((all, [, name, list]) => {
  const n = list!.trim().split(/[ ,]+/).map(Number), turn = (n[0]! * Math.PI) / 180;
  assert.ok(['translate', 'scale', 'rotate'].includes(name!), `the reader knows no ${name}`);
  return times(all, name === 'translate' ? [1, 0, 0, 1, n[0]!, n[1] ?? 0] : name === 'scale' ? [n[0]!, 0, 0, n[1] ?? n[0]!, 0, 0]
    : [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]);
}, [1, 0, 0, 1, 0, 0]);

const read = new Map<string, Omit<Area, 'evenOdd'>>();
const boxOf = (points: readonly Point[]): Line['box'] => {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const areaOf = (d: string, evenOdd: boolean): Area => {
  if (!read.has(d)) {
    const lines = samplePath(d).map((points) => ({points, box: boxOf(points)}));
    read.set(d, {lines, box: boxOf(lines.flatMap(({box: [x0, y0, x1, y1]}) => [[x0, y0], [x1, y1]] as const))});
  }
  return {...read.get(d)!, evenOdd};
};
const attribute = (attributes: string, name: string) => new RegExp(`(?:^| )${name}="([^"]*)"`).exec(attributes)?.[1];

/** Every painted shape, bottom to top, in the box's own px. */
const shapesOf = (svg: string, bleed: number): Shape[] => {
  const clips = new Map<string, Area>();
  const body = svg.slice(svg.indexOf('<svg')).replace(/<clipPath id="([^"]+)"><path ([^>]*)\/><\/clipPath>/g, (_, id: string, attributes: string) => {
    clips.set(id, areaOf(attribute(attributes, 'd')!, attributes.includes('evenodd')));
    return '';
  });
  type Level = {matrix: Matrix; clips: Clip[]; opacity: number};
  const shapes: Shape[] = [], stack: Level[] = [{matrix: [1, 0, 0, 1, -bleed, -bleed], clips: [], opacity: 1}];
  for (const [, close, tag, attributes, single] of body.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (close) {
      if (tag === 'g') stack.pop();
      continue;
    }
    const top = stack.at(-1)!, matrix = times(top.matrix, matrixOf(attribute(attributes!, 'transform')));
    const id = /url\(#([^)]+)\)/.exec(attribute(attributes!, 'clip-path') ?? '')?.[1], opacity = top.opacity * Number(attribute(attributes!, 'opacity') ?? 1);
    const inside = id ? [...top.clips, {...clips.get(id)!, inverse: inverted(matrix)}] : top.clips;
    if (tag === 'g' && !single) {
      stack.push({matrix, clips: inside, opacity});
      continue;
    }
    if (!['path', 'circle'].includes(tag!)) continue;
    const n = (name: string) => Number(attribute(attributes!, name));
    const d = tag === 'path' ? attribute(attributes!, 'd')!
      : `M${n('cx') - n('r')} ${n('cy')}a${n('r')} ${n('r')} 0 1 0 ${2 * n('r')} 0a${n('r')} ${n('r')} 0 1 0 ${-2 * n('r')} 0z`;
    shapes.push({
      key: `${attributes} ${matrix.join(' ')} ${inside.length}`,
      inverse: inverted(matrix), clips: inside, area: areaOf(d, attributes!.includes('evenodd')),
      fill: attribute(attributes!, 'fill') ?? 'none', stroke: attribute(attributes!, 'stroke') ?? 'none', width: Number(attribute(attributes!, 'stroke-width') ?? 0),
      faint: opacity < 0.5, dots: d.includes('h.01'), runs: attributes!.includes('pathLength'),
    });
  }
  return shapes;
};
const move = ([a, b, c, d, e, f]: Matrix, x: number, y: number): Point => [a * x + c * y + e, b * x + d * y + f];
const near = ([x0, y0, x1, y1]: Line['box'], x: number, y: number, by: number) => x >= x0 - by && x <= x1 + by && y >= y0 - by && y <= y1 + by;
const filled = ({lines, evenOdd}: Area, x: number, y: number) => {
  let winding = 0, crossings = 0;
  for (const {points, box} of lines) {
    if (!near(box, x, y, 0)) continue;
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[(i + 1) % points.length]!;
      if (ay > y === by > y || x >= ax + ((y - ay) / (by - ay)) * (bx - ax)) continue;
      winding += by > ay ? 1 : -1;
      crossings++;
    }
  }
  return evenOdd ? crossings % 2 === 1 : winding !== 0;
};
const stroked = ({lines}: Area, half: number, x: number, y: number) => lines.some(({points, box}) => near(box, x, y, half) && points.some(([bx, by], i) => {
  if (!i) return false;
  const [ax, ay] = points[i - 1]!, dx = bx - ax, dy = by - ay, size = dx * dx + dy * dy;
  const t = size ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / size)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy) < half;
}));
/** The colour a shape leaves at (x, y), or null. */
const colorIn = (shape: Shape, x: number, y: number): string | null => {
  const [px, py] = move(shape.inverse, x, y);
  if (!near(shape.area.box, px, py, shape.width / 2)) return null;
  // The clips first: they are short, and leave most points out.
  if (!shape.clips.every((clip) => filled(clip, ...move(clip.inverse, x, y)))) return null;
  if (shape.stroke !== 'none' && stroked(shape.area, shape.width / 2, px, py)) return shape.stroke;
  return shape.fill !== 'none' && filled(shape.area, px, py) ? shape.fill : null;
};
/** The colour at a point, without the dots, the running lights and what is see-through; null where nothing is drawn. */
const picture = (props: SundayGrooveFrameProps, at = 0) => {
  const shapes = shapesOf(markup(props, at), props.bleed).filter(({dots, runs, faint}) => !dots && !runs && !faint).reverse();
  return (x: number, y: number) => {
    for (const shape of shapes) {
      const color = colorIn(shape, x, y);
      if (color) return color;
    }
    return null;
  };
};
/** Whether anything at all, a shadow or a light too, falls on one of the points; `seen` skips what was already asked about. */
const touches = (props: SundayGrooveFrameProps, at: number, points: readonly Point[], seen: Set<string>) => {
  for (const shape of shapesOf(markup(props, at), props.bleed)) {
    if (seen.has(shape.key)) continue;
    seen.add(shape.key);
    for (const [x, y] of points) if (colorIn(shape, x, y)) return `${shape.fill}/${shape.stroke} at ${x}, ${y}, frame ${at}`;
  }
  return null;
};
/** The colours met along a line, each once per stretch. */
const across = (paint: (x: number, y: number) => string | null, from: Point, to: Point, step = 0.25) => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]), met: (string | null)[] = [];
  for (let at = step / 2; at < length; at += step) {
    const color = paint(from[0] + ((to[0] - from[0]) * at) / length, from[1] + ((to[1] - from[1]) * at) / length);
    if (color !== met.at(-1) || !met.length) met.push(color);
  }
  return met;
};
const flowersOf = (svg: string) => [...svg.matchAll(/<g transform="translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)[^"]*">/g)].map(([, x, y, turn]) => [x, y, turn].map(Number));
const lightsOf = (svg: string) => [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([\d.]+)"[^>]*pathLength="(\d+)"[^>]*stroke-dashoffset="([-\d.]+)"/g)]
  .map(([, d, color, width, length, offset]) => ({d: d!, color: color!, width: Number(width), length: Number(length), offset: Number(offset)}));

// ---- the rules

/** Points half a px inside the window, all the way round its edge and corners, and a grid over the rest. */
const inWindow = (props: SundayGrooveFrameProps): Point[] => {
  const {x, y, width, height, radius} = frameWindow(props), points: Point[] = [], near = 0.5, turn = radius - near;
  for (let at = radius; at <= width - radius; at += 8) points.push([at, near], [at, height - near]);
  for (let at = radius; at <= height - radius; at += 8) points.push([near, at], [width - near, at]);
  for (let i = 0; i <= 30; i++) {
    const a = turn * Math.cos((i * Math.PI) / 60), b = turn * Math.sin((i * Math.PI) / 60);
    points.push([radius - a, radius - b], [width - radius + a, radius - b], [radius - a, height - radius + b], [width - radius + a, height - radius + b]);
  }
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const px = (width * i) / 12, py = (height * j) / 12, dx = Math.max(radius - px, px - (width - radius), 0), dy = Math.max(radius - py, py - (height - radius), 0);
    if (Math.hypot(dx, dy) < radius) points.push([px, py]);
  }
  return points.map(([px, py]) => [x + px, y + py]);
};
test('nothing is drawn in the window, at 24 frames of the loop, shadows and lights included', () => {
  for (const [name, props] of [...CASES, ...IDS.filter((id) => !id.startsWith('fullscreen')).map((id) => [`${id} at 84`, frame(id, {bleed: 84})] as const)]) {
    const points = inWindow(props), seen = new Set<string>();
    for (let k = 0; k < 24; k++) assert.equal(touches(props, k * 30 + (k % 5) * 3, points, seen), null, name);
  }
});

test('the ring round the window is 5 px of ink, all of it outside', () => {
  for (const id of ['gameplay', 'layout-game', 'webcam-16x9', 'webcam-vertical', 'webcam-round', 'layout-cam-16x9']) {
    const paint = picture(frame(id, {ornaments: 'none'})), {width, height} = frame(id), y = height / 2;
    assert.deepEqual([paint(-0.2, y), paint(-4.8, y), paint(width + 0.2, y), paint(width + 4.8, y), paint(width / 2, -4.8), paint(width / 2, height + 4.8)], Array(6).fill(INK), id);
    assert.deepEqual([paint(0.2, y), paint(width - 0.2, y)], [null, null], id);
    assert.notEqual(paint(width + 5.3, y), INK, id);
  }
});

test('nothing is drawn past the declared reach, and each side of a plain frame goes that far', () => {
  for (const [name, props] of CASES) {
    if (props.fit === 'screen') continue;
    const {left, top, right, bottom} = frameReach(props), {width, height} = props, out = 0.2, points: Point[] = [], reached: Point[][] = [[], [], [], []];
    for (let at = -85; at < width + 85; at += 4) points.push([at, -top - out], [at, height + bottom + out]);
    for (let at = -85; at < height + 85; at += 4) points.push([-left - out, at], [width + right + out, at]);
    const seen = new Set<string>();
    for (const at of [0, 60, 180, 187, 350]) assert.equal(touches(props, at, points, seen), null, name);
    if (props.ornaments !== 'none') continue;
    for (let at = -40; at < width + 40; at += 4) {
      reached[0]!.push([at, out - top]);
      reached[1]!.push([at, height + bottom - out]);
    }
    for (let at = -40; at < height + 40; at += 4) {
      reached[2]!.push([out - left, at]);
      reached[3]!.push([width + right - out, at]);
    }
    for (const side of reached) assert.ok(touches(props, 0, side, new Set()), name);
  }
});

test('the shadow falls right and down only', () => {
  // Past the contour: 10 and 12 px from a TV and a camera of the grid, 9 and 11 from the other plastic, none from a record.
  for (const [id, side, foot, x, y] of [['gameplay', 25.5, 25.5, 10, 12], ['layout-cam-16x9', 25.5, 25.5, 10, 12], ['webcam-16x9', 33.5, 33.5, 9, 11], ['webcam-square', 33.5, 33.5, 9, 11]] as const) {
    const props = frame(id, {ornaments: 'none'}), {width, height} = props, paint = picture(props), middle = height / 2, top = id === 'webcam-16x9' || id === 'webcam-square' ? 33.5 : 45.5;
    assert.deepEqual([side + x - 0.3, side + x + 0.3].map((out) => paint(width + out, middle)), [INK, null], `${id}, right`);
    assert.deepEqual([foot + y - 0.3, foot + y + 0.3].map((out) => paint(width / 2, height + out)), [INK, null], `${id}, below`);
    assert.deepEqual([paint(width / 2, 0.3 - top), paint(width / 2, -top - 0.3)], [INK, null], `${id}, above`);
  }
  const round = picture(frame('webcam-round', {ornaments: 'none'}));
  for (const [x, y] of [[443.3, 200], [200, 443.3], [-43.3, 200], [200, -43.3]] as const) assert.equal(round(x, y), INK);
});

test('the TV: cloth, three stripes, three knobs and a lamp, one row on the wood of the top band', () => {
  for (const [id, right] of [['gameplay', 1462], ['layout-game', 1430]] as const) {
    const paint = picture(frame(id, {ornaments: 'none'})), column = (x: number) => across(paint, [x, -46], [x, 0]).map((color) => (color && WOOD.includes(color) ? 'wood' : color))
      .filter((color, i, all) => color !== all[i - 1]);
    // From the top down: the three stripes in their order, with wood between them, and clear of the contour and the ring.
    assert.deepEqual(column(600), [null, INK, 'wood', MAIN, 'wood', WARM, 'wood', COOL, 'wood', INK], id);
    assert.deepEqual([[395, -31], [right - 283, -31], [600, -28.5], [600, -24.5], [600, -19.5], [600, -15.5], [600, -10.5]].map(([x, y]) => paint(x!, y!)), [MAIN, MAIN, MAIN, WARM, WARM, COOL, COOL], id);
    assert.deepEqual([392, right - 280].map((x) => WOOD.includes(paint(x, -31)!)), [true, true], 'where the stripes start and end');
    // The cloth.
    assert.deepEqual(column(200), [null, INK, 'wood', INK, CREAM, INK, 'wood', INK], id);
    assert.deepEqual([28.5, 357].map((x) => paint(x, -22)), [INK, INK]);
    // The knobs: colour in one half, and the pointer in the direction of each.
    const at = [right - 230, right - 176, right - 122];
    assert.deepEqual(at.map((x) => paint(x - 1, -14)), [MAIN, WARM, COOL], id);
    assert.deepEqual([paint(at[0]! + 5, -28), paint(at[1]! - 6, -27.5), paint(at[2]!, -30)], [INK, INK, INK], 'the pointers');
    assert.deepEqual([paint(at[0]! - 6, -27.5), paint(at[1]! + 5, -28), paint(at[2]! - 5, -28)], [MAIN, WARM, COOL], 'and nothing the other way');
    assert.deepEqual(column(at[1]! + 3).filter((color) => color === 'wood').length, 2, 'wood above and below a knob');
    assert.deepEqual([paint(right - 72, -22), paint(right - 72, -28.5)], [WARM, INK], 'the lamp');
    assert.ok(WOOD.includes(paint(right - 72, -31)!));
    // The cabinet's wood on the other three sides, right to its contour.
    const {width, height} = frame(id);
    for (const [x, y] of [[-7, 300], [width + 12, 300], [500, height + 12]] as const) assert.ok(WOOD.includes(paint(x, y)!), `${id}: wood at ${x}, ${y}`);
    assert.deepEqual([paint(-12, 300), paint(width + 22, 300), paint(500, height + 22), paint(500, -42)], [INK, INK, INK, INK]);
  }
});

test('green-mustard: the third stripe and the third knob are cream, with a warm light, and the other schemes keep their cool', () => {
  const GREEN = {main: '#8A9A35', warm: '#E3A92B', cream: '#F7EBCB'};
  for (const [id, y] of [['gameplay', [-31, -22, -13]], ['layout-game', [-31, -22, -13]], ['fullscreen', [5, 12, 19]], ['fullscreen-vertical', [5, 12, 19]]] as const) {
    const props = frame(id, {ornaments: 'none', scheme: 'green-mustard'}), paint = picture(props), third = lightsOf(markup(props))[2]!;
    assert.deepEqual(y.map((at) => paint(600, at)), [GREEN.main, GREEN.warm, GREEN.cream], id);
    assert.equal(third.color, GREEN.warm, `${id}: white on cream would not show`);
    if (id.startsWith('full')) continue;
    const right = props.width + 22;
    assert.deepEqual([230, 176, 122].map((x) => paint(right - x - 1, -14)), [GREEN.main, GREEN.warm, GREEN.cream], id);
    assert.equal(paint(right - 122, -30), '#262310', 'its pointer');
  }
  const pink = picture(frame('gameplay', {ornaments: 'none', scheme: 'tomato-pink'}));
  assert.deepEqual([pink(600, -13), pink(1339, -14)], ['#7E2B59', '#7E2B59']);
});

test('the plastic: a main shell with a warm lip, and a cool one with a cream lip when the camera is not wider than tall', () => {
  const rings = (id: string) => {
    const props = frame(id, {ornaments: 'none'}), paint = picture(props), {width, height} = props;
    return [across(paint, [-36, height / 2], [0, height / 2]), across(paint, [width / 2, -36], [width / 2, 0]), across(paint, [width, height / 2], [width + 26, height / 2]).reverse()];
  };
  for (const id of ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3']) {
    assert.deepEqual(rings(id), [[null, INK, MAIN, INK, WARM, INK], [null, INK, MAIN, INK, WARM, INK], [MAIN, INK, WARM, INK]], id);
  }
  for (const id of ['webcam-square', 'webcam-vertical']) {
    assert.deepEqual(rings(id), [[null, INK, COOL, INK, CREAM, INK], [null, INK, COOL, INK, CREAM, INK], [COOL, INK, CREAM, INK]], id);
  }
  // Bands of one width all the way round, corners too: 8.5 px of shell and 8 of lip.
  const paint = picture(frame('webcam-16x9', {ornaments: 'none'})), corner = (out: number): Point => [30 - (30 + out) * Math.SQRT1_2, 30 - (30 + out) * Math.SQRT1_2];
  assert.deepEqual([5.4, 12.6, 13.4, 17.6, 18.4, 26.1, 26.9].map((out) => paint(...corner(out))), [WARM, WARM, INK, INK, MAIN, MAIN, INK]);
  assert.deepEqual([5.4, 12.6, 13.4, 17.6, 18.4, 26.1, 26.9].map((out) => paint(-out, 180)), [WARM, WARM, INK, INK, MAIN, MAIN, INK]);
});

test('the plastic on the grid: a high brow, and a lip above and below that tapers under the ring at the sides', () => {
  for (const id of ['layout-cam-16x9', 'layout-cam']) {
    const props = frame(id, {ornaments: 'none'}), {width, height} = props, paint = picture(props);
    assert.deepEqual(across(paint, [width / 2, -47], [width / 2, 0]), [null, INK, MAIN, INK, WARM, INK], id);
    assert.deepEqual(across(paint, [width / 2, height], [width / 2, height + 38]), [INK, WARM, INK, MAIN, INK, null], id);
    assert.deepEqual(across(paint, [-17, height / 2], [0, height / 2]), [null, INK, MAIN, INK], id);
    assert.deepEqual(across(paint, [width, height / 2], [width + 36, height / 2]), [INK, MAIN, INK, null], id);
    assert.deepEqual([paint(width / 2, -38), paint(width / 2, -25), paint(width / 2, -19), paint(width / 2, -5.5)], [MAIN, MAIN, WARM, WARM], id);
    // The shell never breaks on its way round the four corners.
    for (const [cx, cy, sx, sy] of [[30, 30, -1, -1], [width - 30, 30, 1, -1], [30, height - 30, -1, 1], [width - 30, height - 30, 1, 1]] as const) {
      for (let turn = 0; turn <= 90; turn += 6) {
        const x = Math.cos((turn * Math.PI) / 180) * sx, y = Math.sin((turn * Math.PI) / 180) * sy, met = across(paint, [cx + 30 * x, cy + 30 * y], [cx + 90 * x, cy + 90 * y], 0.5);
        assert.ok(met.includes(MAIN), `${id}: no shell at ${turn} degrees of corner ${sx}, ${sy}`);
      }
    }
  }
});

test('the record: a warm ring, three grooves in the black and a rim, at every size', () => {
  for (const id of ['webcam-round-sm', 'webcam-round', 'webcam-round-lg']) {
    const props = frame(id, {ornaments: 'none'}), paint = picture(props), middle = props.width / 2;
    assert.deepEqual(across(paint, [middle, -45], [middle, 0], 0.1), [null, INK, BLACK, GROOVE, BLACK, GROOVE, BLACK, GROOVE, BLACK, WARM, BLACK, INK], id);
    assert.deepEqual([-43.2, -36.8, -30, -25, -20, -14.8, -7.2, -6.5].map((y) => paint(middle, y)), [INK, INK, GROOVE, GROOVE, GROOVE, WARM, WARM, BLACK], id);
    // Two wedges of still light, up on the right and down on the left; nothing on the record turns.
    const wedges = shapesOf(markup(props, 100), props.bleed).filter(({faint}) => faint), lit = (angle: number) =>
      wedges.some((shape) => colorIn(shape, middle + (middle + 22) * Math.cos(angle), middle + (middle + 22) * Math.sin(angle)) === '#FFFFFF');
    assert.deepEqual([-0.7, -0.51, -0.89, -0.7 + Math.PI, -0.45, -0.95, 0.7, 0.7 + Math.PI].map(lit), [true, true, true, true, false, false, false, false], id);
    assert.equal(flowersOf(markup(props, 100)).length, 0, id);
  }
});

test('a whole screen: 28 px of wood inwards, with the three stripes on the top band', () => {
  for (const id of ['fullscreen', 'fullscreen-vertical']) {
    const props = frame(id, {ornaments: 'none'}), {width, height} = props, paint = picture(props), wooden = (x: number, y: number) => WOOD.includes(paint(x, y)!);
    assert.deepEqual([wooden(0.3, 0.3), wooden(width - 0.3, height - 0.3), wooden(22.5, 500), wooden(width - 22.5, 500), wooden(500, height - 22.5)], Array(5).fill(true), id);
    assert.deepEqual([paint(23.5, 500), paint(27.8, 500), paint(28.2, 500), paint(width - 27.8, 500), paint(width - 28.2, 500), paint(500, height - 27.8), paint(500, height - 28.2)],
      [INK, INK, null, INK, null, INK, null], id);
    assert.deepEqual([3.3, 6.7, 10.3, 13.7, 17.3, 20.7].map((y) => paint(500, y)), [MAIN, MAIN, WARM, WARM, COOL, COOL], id);
    assert.deepEqual([1, 8.5, 15.5, 22].map((y) => wooden(500, y)), [true, true, true, true], id);
    assert.deepEqual([65, width - 65].map((x) => paint(x, 12)), [WARM, WARM]);
    assert.deepEqual([62, width - 62].map((x) => wooden(x, 12)), [true, true]);
    assert.equal(markup(props), markup(frame(id)), 'it takes no ornament');
  }
});

test('the flowers: their corner, their colours from the petals in, and the way each one turns', () => {
  // The middle of a petal of each ring, at its angle at rest: the outer petal, then the three rings inside it.
  const looks = (id: string, more: object = {}) => {
    const props = frame(id, more), paint = picture(props), last = flowersOf(markup(props, 360)), first = flowersOf(markup(props));
    return frameFlowers(props).map(({x, y, radius}) => {
      // Two groups per flower, its shadow and itself.
      const at = first.findIndex(([a, b]) => a === x && b === y), [, , turn] = first[at]!, angle = ((turn! + 22.5) * Math.PI) / 180;
      const rings = [0.86, 0.6, 0.375, 0.22].map((share) => paint(x + Math.cos(angle) * radius * share, y + Math.sin(angle) * radius * share));
      return [x < 0 ? 'left' : 'right', y < 0 ? 'top' : 'bottom', ...rings, turn, last[at]![2]! - turn!];
    });
  };
  assert.deepEqual(looks('layout-game', {bleed: 84}), [
    ['left', 'top', COOL, CREAM, MAIN, WARM, 8, 22.5], ['right', 'top', WARM, CREAM, MAIN, COOL, 0, -22.5], ['left', 'bottom', CREAM, MAIN, WARM, COOL, 12, -22.5],
  ]);
  assert.deepEqual(looks('gameplay', {bleed: 84}).map((look) => look.slice(0, 3)), [['left', 'top', COOL], ['right', 'top', WARM], ['left', 'bottom', CREAM]]);
  assert.deepEqual(looks('webcam-16x9', {bleed: 84}), [['right', 'top', WARM, CREAM, MAIN, COOL, 0, 22.5], ['left', 'bottom', COOL, CREAM, WARM, MAIN, 10, -22.5]]);
  assert.deepEqual(looks('webcam-vertical', {bleed: 84}), [['right', 'top', MAIN, CREAM, WARM, '#A93A12', 8, 22.5], ['left', 'bottom', WARM, CREAM, MAIN, COOL, 10, -22.5]]);
  assert.deepEqual(looks('layout-cam-16x9', {bleed: 84}), [['right', 'top', WARM, CREAM, MAIN, COOL, 0, 22.5]], 'on the grid only the corner of the scene');
  assert.deepEqual(looks('webcam-round'), [['right', 'bottom', MAIN, CREAM, WARM, COOL, 0, 22.5]]);
});

test('the flowers of a camera on the grid: only on a corner whose two sides both face the margin of the scene', () => {
  // The grid opens the top and the right; a scene in a mirror opens the left, and a camera between two pieces only one side.
  for (const id of ['layout-cam', 'layout-cam-16x9']) {
    const corners = (...ornamentOpenSides: string[]) => frameFlowers(frame(id, {bleed: 84, ornamentOpenSides}))
      .map(({x, y}) => `${y < 0 ? 'top' : 'bottom'}-${x < 0 ? 'left' : 'right'}`);
    assert.deepEqual([corners('top', 'right'), corners('left', 'bottom')], [['top-right'], ['bottom-left']], id);
    for (const open of [['top'], ['right'], ['left'], ['bottom'], ['left', 'top'], ['right', 'bottom'], ['left', 'right'], ['top', 'bottom']]) {
      assert.deepEqual(corners(...open), [], `${id} open to the ${open.join(' and the ')}`);
    }
  }
});

test('each flower is a sticker: a cream edge out of its petals, 4 px on one up to 40 px of radius and 5 above, in a contour of its own', () => {
  // Out along the middle of a petal that points away from the frame: the edge, its contour, and the air.
  for (const [id, index, radius, petal, cream, ink, air] of [
    ['gameplay', 0, 42, 210.5, [43.6, 45.4], [46.2, 47.8], 48.6], ['gameplay', 1, 34, -67.5, [35.5, 36.5], [37.2, 38.9], 39.6],
    ['gameplay', 2, 26, 124.5, [27.5, 28.5], [29.2, 30.9], 31.6], ['webcam-16x9', 0, 44, -67.5, [45.6, 47.4], [48.2, 49.8], 50.6], ['webcam-round', 0, 44, 22.5, [45.6, 47.4], [48.2, 49.8], 50.6],
  ] as const) {
    const props = frame(id, {bleed: 84}), paint = picture(props), spot = frameFlowers(props)[index]!, turn = (petal * Math.PI) / 180;
    const out = (at: number) => paint(spot.x + Math.cos(turn) * at, spot.y + Math.sin(turn) * at);
    assert.equal(spot.radius, radius, id);
    assert.deepEqual([...cream, ...ink, air].map(out), [CREAM, CREAM, INK, INK, null], `${id}, flower ${index}`);
  }
});

test('the TV: three flowers, each smaller than the last, and none over a knob or the lamp', () => {
  for (const id of ['gameplay', 'layout-game']) {
    for (const bleed of [48, 64, 84]) {
      const props = frame(id, {bleed}), plain = picture(frame(id, {bleed, ornaments: 'none'})), paint = picture(props), radii = frameFlowers(props).map(({radius}) => radius);
      assert.equal(radii.length, 3, `${id} at ${bleed}`);
      assert.ok(radii[0]! - radii[1]! >= 3 && radii[1]! - radii[2]! >= 3, `${id} at ${bleed}: ${radii}`);
      for (const [from, reach] of [[230, 14.9], [176, 14.9], [122, 14.9], [72, 7.4]] as const) {
        for (let turn = 0; turn < 24; turn++) {
          const x = props.width + 22 - from + reach * Math.cos((turn * Math.PI) / 12), y = -22 + reach * Math.sin((turn * Math.PI) / 12);
          assert.equal(paint(x, y), plain(x, y), `${id} at ${bleed}: ${x}, ${y}`);
        }
      }
    }
  }
});

test('a flower leans on its frame, never loose in the air', () => {
  for (const id of IDS) {
    for (const bleed of id.startsWith('fullscreen') ? [0] : [48, 64, 84]) {
      const props = frame(id, {bleed}), plain = picture(frame(id, {bleed, ornaments: 'none'}));
      for (const {x, y, radius} of frameFlowers(props)) {
        let on = 0;
        for (let i = 0; i < 48; i++) if (plain(x + radius * 0.85 * Math.cos((i * Math.PI) / 24), y + radius * 0.85 * Math.sin((i * Math.PI) / 24))) on++;
        assert.ok(on >= 10, `${id} at ${bleed}: ${on} of 48 points of its petals on the frame`);
      }
    }
  }
});

test('on the grid nothing goes further than 12 px past the frame towards a neighbour', () => {
  for (const [id, sides] of [['layout-game', ['right', 'bottom']], ['layout-cam-16x9', ['left', 'bottom']], ['layout-cam', ['left', 'bottom']]] as const) {
    for (const bleed of [48, 84]) {
      const props = frame(id, {bleed}), {width, height} = props, points: Point[] = [];
      for (let at = -80; at < width + 80; at += 2) if (sides.includes('bottom' as never)) points.push([at, height + 25.5 + 12.2]);
      for (let at = -80; at < height + 80; at += 2) {
        if (sides.includes('right' as never)) points.push([width + 25.5 + 12.2, at]);
        if (sides.includes('left' as never)) points.push([-15.5 - 12.2, at]);
      }
      const seen = new Set<string>();
      for (const at of [0, 90, 200, 360, 500]) assert.equal(touches(props, at, points, seen), null, `${id} at ${bleed}`);
    }
  }
});

test('the lights: on the stripes, the lip and the ring, one after the other on stripes side by side', () => {
  const lights = (id: string, at = 0) => lightsOf(markup(frame(id), at));
  for (const id of ['gameplay', 'layout-game', 'fullscreen']) {
    const [main, warm, cool] = lights(id);
    assert.deepEqual([main!.color, warm!.color, cool!.color], ['#F3C0A5', '#F9DFAA', '#A5D1CF'], id);
    assert.deepEqual([main!.offset, warm!.offset, cool!.offset].map((offset) => Math.round(offset) + 0), [0, -80, -160], 'a third of a period apart');
  }
  assert.deepEqual(lights('webcam-16x9').map(({color, width}) => [color, width]), [['#FAE3B5', 4]]);
  assert.deepEqual(lights('webcam-vertical').map(({color, width}) => [color, width]), [[WARM, 4]], 'a warm streak on the cream lip');
  assert.deepEqual(lights('layout-cam-16x9').map(({color, width}) => [color, width]), [['#FAE3B5', 3]]);
  assert.deepEqual(lights('webcam-round').map(({color, width}) => [color, width]), [['#F9DFAA', 4]]);
  // On its own paint wherever it shows.
  for (const [id, x, y, color] of [['webcam-16x9', 320, -9, WARM], ['webcam-16x9', -9, 180, WARM], ['webcam-vertical', 180, 649, CREAM], ['layout-cam-16x9', 170, -12, WARM], ['layout-cam-16x9', 170, 199, WARM], ['webcam-round', 200, -11, WARM]] as const) {
    const props = frame(id, {ornaments: 'none'}), paint = picture(props), half = id.startsWith('layout') ? 1.4 : 1.9, across = x < 0 ? [half, 0] : [0, half];
    assert.ok(shapesOf(markup(props), props.bleed).filter(({runs}) => runs).every((shape) => colorIn(shape, x, y)), `${id}: a light at ${x}, ${y}`);
    assert.deepEqual([paint(x + across[0]!, y + across[1]!), paint(x - across[0]!, y - across[1]!)], [color, color], id);
  }
});

test('the light of a plastic lip shows on the lip alone, never on the ink it tapers into', () => {
  for (const [id, lip] of [['layout-cam-16x9', WARM], ['layout-cam', WARM], ['webcam-16x9', WARM], ['webcam-vertical', CREAM]] as const) {
    const props = frame(id, {ornaments: 'none'}), shapes = shapesOf(markup(props), props.bleed).reverse(), under = picture(props), light = lightsOf(markup(props))[0]!;
    let lit = 0;
    for (const [x, y] of samplePath(light.d).flat()) {
      for (let turn = 0; turn < 8; turn++) {
        const px = x + (light.width / 2 - 0.05) * Math.cos((turn * Math.PI) / 4), py = y + (light.width / 2 - 0.05) * Math.sin((turn * Math.PI) / 4);
        if (!shapes.find((shape) => colorIn(shape, px, py))?.runs) continue;
        lit++;
        assert.equal(under(px, py), lip, `${id}: a light on ${under(px, py)} at ${px}, ${py}`);
      }
    }
    assert.ok(lit > 100, `${id}: ${lit} points of light`);
  }
});

test('frame N is frame 0, at any duration, and the motion keeps its speed across the seam', () => {
  for (const [name, base] of CASES) {
    for (const durationSeconds of [12, 5, 0.4]) {
      const props = {...base, durationSeconds}, frames = Math.round(durationSeconds * 60);
      assert.equal(markup(props, frames, frames), markup(props, 0, frames), `${name}, ${durationSeconds} s`);
    }
    const moving = (at: number) => [...lightsOf(markup(base, at)).map(({offset}) => ({value: offset, turn: 240})), ...flowersOf(markup(base, at)).map(([, , value]) => ({value: value!, turn: 45}))];
    const [before, first, after] = [719, 0, 1].map(moving), step = (a: number, b: number, turn: number) => ((((b - a) % turn) + 1.5 * turn) % turn) - turn / 2;
    assert.ok(first!.length > 0);
    first!.forEach(({value, turn}, i) => {
      const into = step(before![i]!.value, value, turn), out = step(value, after![i]!.value, turn);
      assert.ok(Math.abs(into - out) < 2e-3 && Math.abs(out) > 1e-3, `${name}, motion ${i}: ${into} before the seam, ${out} after`);
    });
  }
});

test('the three schemes draw the same shapes in their own colours', () => {
  const shapes = (props: SundayGrooveFrameProps) => markup(props, 37).replace(/#[0-9A-F]{6}/g, '#').replace(/(orange-teal|green-mustard|tomato-pink)/g, '');
  for (const id of IDS) for (const scheme of ['green-mustard', 'tomato-pink']) assert.equal(shapes(frame(id, {scheme})), shapes(frame(id)), `${id}, ${scheme}`);
});

test('each frame mounts a new canvas, and does not depend on what was drawn before it', () => {
  for (const props of [frame('webcam-16x9'), sundayGrooveFrameSchema.parse(getSundayGrooveMask(frame('webcam-round'))!)]) {
    assert.deepEqual([3, 4].map((at) => SundayGrooveFrameArt({props, frame: at, durationInFrames: 720}).key), ['3', '4']);
  }
  const props = frame('webcam-16x9'), alone = markup(props, 7);
  for (const [, other] of CASES) markup(other, 0);
  assert.equal(markup(props, 7), alone);
});

test('the art of each size and version matches its snapshot, in the three schemes', () => {
  const file = fileURLToPath(new URL('./__snapshots__/sunday-groove-frame.json', import.meta.url));
  const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
  const actual = Object.fromEntries((['orange-teal', 'green-mustard', 'tomato-pink'] as const).flatMap((scheme) =>
    CASES.map(([name, props]) => [`${scheme} ${name}`, `${hash(markup({...props, scheme}, 0))} ${hash(markup({...props, scheme}, 37))}`])));
  if (process.env.UPDATE_SNAPSHOTS === '1') writeFileSync(file, `${JSON.stringify(actual, null, 1)}\n`);
  assert.ok(existsSync(file), 'No snapshot yet: run UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-frame.test.ts');
  assert.deepEqual(actual, JSON.parse(readFileSync(file, 'utf8')));
});
