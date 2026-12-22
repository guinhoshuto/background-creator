import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreFrameArt} from '../src/overlays/corner-store/CornerStoreFrame';
import {chatReach, cornerStoreChatSchema} from '../src/overlays/corner-store/layout-chat';
import {
  cornerStoreFrameSchema, frameReach, frameWindow, getCornerStoreFrameLayout, getCornerStoreFrameMotion, getCornerStoreMask, isCeiling,
} from '../src/overlays/corner-store/layout-frame';
import {samplePath, type Point} from '../src/overlays/corner-store/parts';
import type {CornerStoreFrameProps} from '../src/overlays/corner-store/schema';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {STREAM_LAYOUT, STREAM_LAYOUT_16X9} from '../src/stream-grid';

/**
 * The Corner Store frames, read as pictures: `paint` answers which colour the drawing leaves at a point
 * of the window's own px, so each rule below is a colour at a literal place. One hash per piece, size and
 * version holds the rest, in tests/__snapshots__/corner-store-frame.json. An intended change of drawing
 * regenerates it, and its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-frame.test.ts
 */

const YELLOW = '#FFC631', SHADE = '#E09E12', RED = '#E4391B', RED_DARK = '#B3250E', BLUE = '#1D37A6', BLUE_DARK = '#122475';
const CREAM = '#FFF4D9', GREEN = '#3E9B4A', ICE = '#CFE3F2', WHITE = '#FFFFFF';

const frame = (id: string, more: object = {}) => cornerStoreFrameSchema.strict().parse({...sizeProps(getSize(id)), ...more});
const markup = (props: CornerStoreFrameProps, at = 0, durationInFrames = props.durationSeconds * 60) =>
  renderToStaticMarkup(createElement(CornerStoreFrameArt, {props, frame: at, durationInFrames}));

// ---- a small reader of the drawing

type Matrix = readonly [number, number, number, number, number, number];
type Line = {points: Point[]; box: readonly [number, number, number, number]};
type Area = {lines: Line[]; evenOdd: boolean};
type Clip = Area & {inverse: Matrix};
/** `key` tells two frames' shapes apart: one drawn alike in both has the same. */
type Shape = {key: string; inverse: Matrix; clips: Clip[]; area: Area; fill: string; stroke: string; width: number; dots: boolean; runs: boolean};

const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const inverted = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};
const matrixOf = (transform = ''): Matrix => [...transform.matchAll(/(\w+)\(([^)]*)\)/g)].reduce<Matrix>((all, [, name, list]) => {
  const n = list!.trim().split(/[ ,]+/).map(Number), turn = (n[0]! * Math.PI) / 180;
  const one: Matrix = name === 'translate' ? [1, 0, 0, 1, n[0]!, n[1]!] : name === 'scale' ? [n[0]!, 0, 0, n[0]!, 0, 0]
    : name === 'rotate' ? [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0] : (n as unknown as Matrix);
  return times(all, one);
}, [1, 0, 0, 1, 0, 0]);

const read = new Map<string, Line[]>();
const linesOf = (d: string) => {
  if (!read.has(d)) {
    read.set(d, samplePath(d).map((points) => {
      const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
      return {points, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]};
    }));
  }
  return read.get(d)!;
};
const attribute = (attributes: string, name: string) => new RegExp(`(?:^| )${name}="([^"]*)"`).exec(attributes)?.[1];

/** Every painted shape, bottom to top, in the window's own px. A light under half its level counts as off. */
const shapesOf = (svg: string, bleed: number): Shape[] => {
  const clips = new Map<string, Area>();
  const body = svg.slice(svg.indexOf('<svg')).replace(/<clipPath id="([^"]+)"><path ([^>]*)\/><\/clipPath>/g, (_, id: string, attributes: string) => {
    clips.set(id, {lines: linesOf(attribute(attributes, 'd')!), evenOdd: attributes.includes('evenodd')});
    return '';
  });
  const shapes: Shape[] = [], stack: {matrix: Matrix; clips: Clip[]}[] = [{matrix: [1, 0, 0, 1, -bleed, -bleed], clips: []}];
  for (const [, close, tag, attributes, single] of body.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (close) {
      if (tag === 'g') stack.pop();
      continue;
    }
    const top = stack.at(-1)!, matrix = times(top.matrix, matrixOf(attribute(attributes!, 'transform')));
    const id = /url\(#([^)]+)\)/.exec(attribute(attributes!, 'clip-path') ?? '')?.[1];
    const inside = id ? [...top.clips, {...clips.get(id)!, inverse: inverted(matrix)}] : top.clips;
    if (tag === 'g' && !single) {
      stack.push({matrix, clips: inside});
      continue;
    }
    if (!['path', 'circle', 'rect'].includes(tag!) || Number(attribute(attributes!, 'opacity') ?? 1) < 0.5) continue;
    const n = (name: string) => Number(attribute(attributes!, name));
    const d = tag === 'path' ? attribute(attributes!, 'd')!
      : tag === 'rect' ? `M${n('x')} ${n('y')}h${n('width')}v${n('height')}h${-n('width')}z`
        : `M${n('cx') - n('r')} ${n('cy')}a${n('r')} ${n('r')} 0 1 0 ${2 * n('r')} 0a${n('r')} ${n('r')} 0 1 0 ${-2 * n('r')} 0z`;
    shapes.push({
      key: `${attributes} ${matrix.join(' ')}`,
      inverse: inverted(matrix), clips: inside, area: {lines: linesOf(d), evenOdd: attributes!.includes('evenodd')},
      fill: attribute(attributes!, 'fill') ?? 'none', stroke: attribute(attributes!, 'stroke') ?? 'none', width: Number(attribute(attributes!, 'stroke-width') ?? 0),
      dots: d.includes('h.01'), runs: attributes!.includes('pathLength'),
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
/** The colour at (x, y) from the window's corner, without the dots and the running line unless `all`; null where nothing is drawn. */
const paintIn = (shapes: Shape[], x: number, y: number, all = false): string | null => {
  let color: string | null = null;
  for (const shape of shapes) {
    if (!all && (shape.dots || shape.runs)) continue;
    const [px, py] = move(shape.inverse, x, y);
    const fill = shape.fill !== 'none' && filled(shape.area, px, py), stroke = shape.stroke !== 'none' && stroked(shape.area, shape.width / 2, px, py);
    if ((fill || stroke) && shape.clips.every((clip) => {
      const [cx, cy] = move(clip.inverse, x, y);
      return filled(clip, cx, cy);
    })) color = stroke ? shape.stroke : shape.fill;
  }
  return color;
};
const picture = (props: CornerStoreFrameProps, at = 0) => {
  const shapes = shapesOf(markup(props, at), props.bleed);
  return (x: number, y: number, all = false) => paintIn(shapes, x, y, all);
};

/** Whether anything is drawn at a point, frame after frame: what an earlier frame already drew there is not read again. */
const coverage = (props: CornerStoreFrameProps, seen = new Set<string>()) => {
  return (at: number) => {
    const fresh = shapesOf(markup(props, at), props.bleed).filter(({key}) => !seen.has(key));
    fresh.forEach(({key}) => seen.add(key));
    return (x: number, y: number) => paintIn(fresh, x, y, true);
  };
};

const CAMERAS = ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-vertical', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg',
  'layout-cam-16x9', 'layout-cam'];
/** Every named size, each camera in its two looks, and the two versions that hang from the ceiling. */
const CASES: [string, CornerStoreFrameProps][] = (['store', 'none'] as const).flatMap((ornaments) => [
  ...sizesForKind('border').map(({id}) => [`${id} ${ornaments}`, frame(id, {ornaments})] as [string, CornerStoreFrameProps]),
  ...CAMERAS.map((id) => [`${id} checker ${ornaments}`, frame(id, {ornaments, look: 'checker'})] as [string, CornerStoreFrameProps]),
  ...['layout-game', 'layout-cam-16x9', 'layout-cam'].map((id) => [`${id} bleed 84 ${ornaments}`, frame(id, {ornaments, bleed: 84})] as [string, CornerStoreFrameProps]),
]);

// ---- the rules

test('nothing is drawn in the window, at any frame, but the ceiling awning above 32 px', () => {
  // With and without ornaments, a size shares its body and its points: the second one reads only what is new.
  const seen = new Map<string, Set<string>>();
  for (const [name, props] of CASES) {
    const {x, y, width, height, radius} = frameWindow(props), ceiling = isCeiling(props) && props.width === 1408;
    const points: Point[] = [];
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) points.push([0.5 + ((width - 1) * i) / 12, 0.5 + ((height - 1) * j) / 12]);
    for (let at = 0.5; at < width; at += 23) points.push([at, 0.5], [at, height - 0.5], [at, 32.3]);
    for (let at = 0.5; at < height; at += 23) points.push([0.5, at], [width - 0.5, at]);
    if (props.shape === 'circle') for (let i = 0; i < 90; i++) points.push([radius + (radius - 0.5) * Math.cos(i / 14.3), radius + (radius - 0.5) * Math.sin(i / 14.3)]);
    const clear = points.filter(([px, py]) => {
      const dx = Math.max(radius - px, px - (width - radius), 0), dy = Math.max(radius - py, py - (height - radius), 0);
      return Math.hypot(dx, dy) <= radius - 0.4 || dx === 0 || dy === 0;
    }).filter(([, py]) => !ceiling || py > 32.2);
    const same = JSON.stringify([width, height, props.shape, props.look, props.bleed, ceiling]);
    if (!seen.has(same)) seen.set(same, new Set());
    const cover = coverage(props, seen.get(same));
    for (let k = 0; k < 24; k++) {
      const paint = cover(k * 30 + (k % 5) * 3);
      for (const [px, py] of clear) assert.equal(paint(x + px, y + py), null, `${name}, step ${k}: something at ${px}, ${py} of the window`);
    }
  }
});

test('nothing is drawn past the reach the layout declares', () => {
  for (const [name, props] of CASES) {
    if (props.fit === 'screen') continue;
    const {left, top, right, bottom} = frameReach(props), out = 0.3, cover = coverage(props);
    for (const step of [0, 60, 180, 187]) {
      const paint = cover(step);
      for (let x = -left; x <= props.width + right; x += 7) {
        assert.equal(paint(x, -top - out), null, `${name}: above at ${x}`);
        assert.equal(paint(x, props.height + bottom + out), null, `${name}: below at ${x}`);
      }
      for (let y = -top; y <= props.height + bottom; y += 3) {
        assert.equal(paint(-left - out, y), null, `${name}: left at ${y}`);
        assert.equal(paint(props.width + right + out, y), null, `${name}: right at ${y}`);
      }
    }
  }
});

test('door: handle on the right, three lights, a grille and a 12 px shadow', () => {
  const paint = picture(frame('layout-game', {ornaments: 'none'}));
  assert.equal(paint(1427, 415), CREAM, 'the handle');
  assert.equal(paint(1427, 292), BLUE_DARK, 'its outline, at 36.6% of the height');
  assert.equal(paint(1434, 545), SHADE, 'its shadow');
  assert.equal(paint(1422, 350), WHITE, 'its glint');
  assert.equal(paint(-19, 415), null, 'nothing on the left');
  assert.deepEqual([18, 34, 50, 66].map((x) => paint(x, 803)), [RED, YELLOW, GREEN, BLUE]);
  assert.deepEqual([1198, 1204, 1367, 1380].map((x) => paint(x, 803)), [ICE, BLUE, ICE, BLUE], 'fourteen vents');
  assert.deepEqual([-41, -43].map((y) => paint(700, y)), [BLUE, null]);
  assert.deepEqual([813, 825, 827].map((y) => paint(700, y)), [BLUE, SHADE, null]);
  assert.deepEqual([1429, 1441, 1443].map((x) => paint(x, 700)), [BLUE, SHADE, null]);
});

/** Middle of a scallop, given the ends and the count. */
const middles = (from: number, to: number, count: number) => Array.from({length: count}, (_, i) => from + ((to - from) * (i + 0.5)) / count);
const swings = (props: CornerStoreFrameProps, at: number) =>
  [...markup(props, at).matchAll(/matrix\(1 0 ([-\d.]+) ([-\d.]+) /g)].map(([, shear, height]) => [Number(shear), Number(height)] as const);

test('ceiling awning: 15 scallops from the top of the scene, 32 px into the window at rest', () => {
  const props = frame('layout-game', {bleed: 84});
  // Scallop 5 follows the first by 0.3 of a 4 s sway, so it rests at frame 72.
  const rest = picture(props, 72);
  assert.deepEqual([31.5, 32.3].map((y) => rest(497, y)), [BLUE, null]);
  assert.deepEqual(swings(props, 72)[5], [0, 1]);
  const paint = picture(props);
  assert.equal(swings(props, 0).length, 15);
  assert.deepEqual(middles(-50, 1442, 15).map((x) => paint(x, 10)), Array.from({length: 15}, (_, i) => (i % 2 ? CREAM : RED)));
  assert.equal(paint(700, -40), BLUE, 'the hinge');
  // The roof leans in by 0.4 of its 70 px: 28 px at its top, 17.6 at the file's edge.
  assert.deepEqual([1419, 1429].map((x) => paint(x, -84)), [RED_DARK, null]);
  assert.deepEqual([1441, 1449].map((x) => paint(x, -40)), [BLUE, null], 'it stops before the camera, 40 px from the window');
  const layout = getCornerStoreFrameLayout(props);
  assert.deepEqual([layout.hole!.y - 84, layout.content.y - 84], [32, 0]);
});

test('short awning: all of it above the window, and on the grid clear of the camera', () => {
  for (const [id, end] of [['gameplay', 43], ['layout-game', 34]] as const) {
    const props = frame(id), {width} = props, paint = picture(props);
    assert.equal(swings(props, 0).length, 15, id);
    assert.deepEqual(middles(-end, width + end, 15).map((x) => paint(x, -12)), Array.from({length: 15}, (_, i) => (i % 2 ? CREAM : RED)), id);
    assert.deepEqual([width + end + 2, width + end + 4].map((x) => paint(x, -29)), [BLUE, null], `${id}: right end`);
    assert.deepEqual([-end - 2, -end - 4].map((x) => paint(x, -29)), [BLUE, null], `${id}: left end`);
    assert.deepEqual([-47, -48].map((y) => paint(700, y)), [BLUE, null], `${id}: top`);
  }
  assert.equal(picture(frame('gameplay', {ornaments: 'none'}))(700, -44), null);
  // Both sold sizes take 15; a width of its own shows the scallop's: one per 98 px of window, to an odd count.
  const own = frame('gameplay', {width: 1320});
  assert.equal(swings(own, 0).length, 13);
  assert.deepEqual(middles(-43, 1363, 13).map((x) => picture(own)(x, -12)), Array.from({length: 13}, (_, i) => (i % 2 ? CREAM : RED)));
});

test('awning: each scallop swings to the right first and lifts, 0.06 of a sway after the one before', () => {
  const props = frame('layout-game', {bleed: 84});
  const swing = swings(props, 60);
  // A quarter of a sway: 3 px over the 69.5 px valance, half of the 9% lift. Scallop 5 is still coming back.
  assert.deepEqual(swing[0], [0.043165, 0.955]);
  assert.deepEqual(swing[5], [-0.013339, 0.997798]);
  assert.deepEqual(swings(props, 120)[0], [0, 0.91]);
  assert.ok(swings(props, 180)[0]![0] < 0);
  assert.deepEqual(swings(props, 240), swings(props, 0));
  // The first one's left edge really moves right, and uncovers the wall.
  assert.deepEqual([0, 60].map((at) => picture(props, at)(-52, -8)), [BLUE, null]);
});

test('round sign: blue on cream at the awning\'s left end, with no green in it', () => {
  const props = frame('layout-game', {bleed: 84}), paint = picture(props);
  assert.deepEqual([57, 47, 60.9].map((r) => paint(-32 + r, -80)), [CREAM, BLUE, CREAM]);
  assert.equal(paint(-32 + 64, -80), BLUE, 'its outline, 64 px out');
  assert.equal(paint(-32, -80 + 64), BLUE);
  assert.equal(paint(-32 + 49, -80 + 55), SHADE, 'its shadow, down and right');
  assert.equal(markup(props).split(GREEN).length - 1, 1, 'the one green is the panel\'s third light');
  assert.equal(markup(frame('layout-game')).includes('translate(-32 -80)'), false);
});

test('monitor: its band per side, on the grid and off it', () => {
  const off = picture(frame('webcam-16x9', {ornaments: 'none'})), grid = picture(frame('layout-cam-16x9', {ornaments: 'none'}));
  assert.deepEqual([[-26.5, 180], [-27.5, 180], [320, -27.5], [320, -28.5], [666.5, 180], [320, 391.5]].map(([x, y]) => off(x!, y!)), [BLUE, null, BLUE, null, BLUE, BLUE]);
  assert.deepEqual([[672.5, 180], [673.5, 180], [320, 397.5], [320, 398.5]].map(([x, y]) => off(x!, y!)), [SHADE, null, SHADE, null]);
  assert.deepEqual([[-17.5, 96], [-18.5, 96], [170, -30.5], [170, -31.5], [357.5, 96], [170, 207.5]].map(([x, y]) => grid(x!, y!)), [BLUE, null, BLUE, null, BLUE, BLUE]);
  assert.deepEqual([[361, 96], [362, 96], [170, 211], [170, 212]].map(([x, y]) => grid(x!, y!)), [SHADE, null, SHADE, null]);
  assert.deepEqual([off(-15, 180), off(-5, 180), off(-9, 180)], [CREAM, BLUE_DARK, BLUE], 'the case, the inner band and its edge');
});

test('monitor: the light sits on the wide band, on at frame 0 and off half a second later', () => {
  for (const [props, x, y] of [[frame('webcam-16x9'), 636, 380], [frame('layout-cam-16x9'), 330, -19], [frame('layout-cam'), 330, -19]] as const) {
    assert.deepEqual([0, 30, 60].map((at) => picture(props, at)(x, y)), [RED, '#5E1A2E', RED]);
    assert.match(markup(props, 30), /<circle [^>]*fill="#E4391B" opacity="0"\/>/);
    // Halfway between the two, going off and coming back: frame 0 sits in the middle of the light's half second.
    for (const at of [15, 45]) assert.match(markup(props, at), /<circle [^>]*fill="#E4391B" opacity="0\.5"\/>/, `frame ${at}`);
  }
});

test('monitor: the arm hangs from a flange 46 px up, or from the top of the scene on the ceiling version', () => {
  for (const [id, middle] of [['webcam-16x9', 320], ['layout-cam-16x9', 170], ['webcam-round', 200]] as const) {
    const paint = picture(frame(id));
    assert.deepEqual([paint(middle, -40.5), paint(middle + 60, -47.5), paint(middle + 60, -48.5)], [RED, BLUE, null], id);
    assert.equal(paint(middle + 52, -40.5), CREAM, `${id}: a screw`);
    assert.equal(paint(middle, -60), null, id);
    assert.equal(picture(frame(id, {ornaments: 'none'}))(middle, -40.5), null, id);
  }
  const ceiling = picture(frame('layout-cam-16x9', {bleed: 84}));
  assert.deepEqual([[160, -60], [160, -78], [122, -30.6], [170, -35], [215, -35]].map(([x, y]) => ceiling(x!, y!)), [ICE, ICE, BLUE, CREAM, CREAM]);
  assert.equal(ceiling(230, -45), null, 'no flange');
  assert.equal(picture(frame('webcam-16x9', {bleed: 84}))(320, -60), null, 'off the grid the bleed alone does not reach the ceiling');
});

test('camera seal: a red dot on yellow at the top right corner, one turn per loop, off with the ornaments', () => {
  for (const [props, x, y, inner] of [
    [frame('webcam-16x9'), 660, -19, 12], [frame('webcam-16x9', {look: 'checker'}), 660, -19, 12], [frame('layout-cam-16x9', {look: 'checker'}), 353, -13, 9],
    [frame('webcam-round'), 368.29, 31.71, 13], [frame('webcam-round', {look: 'checker'}), 368.29, 31.71, 13],
  ] as const) {
    const paint = picture(props);
    assert.deepEqual([paint(x, y), paint(x + inner, y), paint(x - inner, y)], [RED, YELLOW, YELLOW]);
    assert.notEqual(picture({...props, ornaments: 'none'})(x + inner, y), YELLOW);
    assert.ok(markup(props, 180).includes('rotate(90)'), 'a quarter of the loop, a quarter turn');
  }
  // On the grid the monitor's corner faces the scene's edge and goes without it.
  assert.equal(picture(frame('layout-cam-16x9'))(353, -13) === RED, false);
  assert.equal(markup(frame('layout-cam-16x9'), 180).includes('rotate(90)'), false);
});

const polar = (c: number, r: number, angle: number): readonly [number, number] => [c + r * Math.cos(angle), c + r * Math.sin(angle)];

test('mirror: four red segments on the diagonals and a glint on the upper left', () => {
  const paint = picture(frame('webcam-round', {ornaments: 'none'})), at = (angle: number) => paint(...polar(200, 217, angle));
  for (let i = 0; i < 4; i++) {
    const diagonal = (i * Math.PI) / 2 + Math.PI / 4;
    assert.deepEqual([-0.4, -0.33, 0, 0.33, 0.4].map((turn) => at(diagonal + turn)), [CREAM, RED, RED, RED, CREAM], `segment ${i}`);
  }
  assert.deepEqual([-0.03, 0.03, 0.15, 0.27, 0.33].map((up) => at(Math.PI + up)), [CREAM, WHITE, WHITE, WHITE, CREAM]);
  assert.deepEqual([201, 206, 212, 226, 229.5, 230.5].map((r) => paint(200 - r, 200)), [BLUE_DARK, BLUE_DARK, CREAM, BLUE, BLUE, null]);
  assert.equal(paint(...polar(200, 236, Math.PI / 4)), SHADE);
});

test('round frames: the light body stops 2 px under the dark ring, with no edge of its own at the window', () => {
  for (const look of ['store', 'checker'] as const) {
    for (const [id, c] of [['webcam-round-sm', 140], ['webcam-round', 200], ['webcam-round-lg', 280]] as const) {
      const shapes = shapesOf(markup(frame(id, {ornaments: 'none', look})), 48);
      const light = shapes.filter(({fill}) => fill === CREAM || fill === RED), dark = shapes.filter(({stroke}) => stroke === BLUE_DARK || stroke === BLUE);
      for (let i = 0; i < 40; i++) {
        const at = (r: number) => polar(c, c + r, i / 6.3);
        assert.deepEqual([0.3, 1.7].map((r) => paintIn(light, ...at(r), true)), [null, null], `${id} ${look}: light under the ring's edge`);
        assert.notEqual(paintIn(light, ...at(2.3), true), null, `${id} ${look}: the body starts under the ring`);
        assert.notEqual(paintIn(dark, ...at(0.3), true), null, `${id} ${look}: the ring starts at the window`);
      }
    }
  }
});

test('round checker: an even count of cells, the two rows opposed all the way round', () => {
  for (const [id, c, cells] of [['webcam-round-sm', 140, 82], ['webcam-round', 200, 114], ['webcam-round-lg', 280, 156]] as const) {
    const paint = picture(frame(id, {ornaments: 'none', look: 'checker'}));
    const row = (r: number) => Array.from({length: cells}, (_, i) => paint(...polar(c, c + r, ((i + 0.5) / cells) * 2 * Math.PI)));
    const even = Array.from({length: cells}, (_, i) => (i % 2 ? RED : CREAM));
    assert.deepEqual(row(11), even, `${id}: inner row`);
    assert.deepEqual(row(22), even.map((color) => (color === RED ? CREAM : RED)), `${id}: outer row`);
    assert.deepEqual([paint(c - c - 31.5, c), paint(c - c - 32.5, c)], [BLUE, null], id);
  }
});

test('checker: whole cells from corner to corner', () => {
  // 640 + 54 px hold 58 cells and 360 + 54 hold 35; on the grid 340 + 31 px hold 41 cells of about 9.
  for (const [id, width, left, top, span, columns] of [['webcam-16x9', 640, 27, 27, 694, 58], ['layout-cam-16x9', 340, 15.5, 17.5, 371, 41]] as const) {
    const paint = picture(frame(id, {ornaments: 'none', look: 'checker'})), cell = span / columns;
    const row = Array.from({length: columns - 2}, (_, i) => paint(-left + (i + 1.5) * cell, -top + cell * 0.8));
    assert.deepEqual(row, Array.from({length: columns - 2}, (_, i) => (i % 2 ? CREAM : RED)), id);
    assert.equal(paint(width / 2, -2), BLUE, 'the band round the window');
  }
  const paint = picture(frame('webcam-16x9', {ornaments: 'none', look: 'checker'}));
  assert.deepEqual([paint(-29.5, 100), paint(-30.5, 100), paint(675, 100), paint(677, 100)], [BLUE, null, SHADE, null]);
});

test('full screen: a 28 px frame drawn inwards, with the handle on its right, and no ornament to leave out', () => {
  for (const [id, w, h] of [['fullscreen', 1920, 1080], ['fullscreen-vertical', 1080, 1920]] as const) {
    const paint = picture(frame(id));
    assert.deepEqual([paint(0.5, 0.5), paint(27.5, h / 2), paint(28.5, h / 2)], [BLUE, BLUE_DARK, null], id);
    assert.deepEqual([paint(w - 11, h / 2), paint(11, h / 2)], [CREAM, BLUE], `${id}: handle`);
    assert.deepEqual([46, 62, 78].map((x) => paint(x, h - 15.5)), [RED, YELLOW, GREEN], id);
    assert.equal(paint(w - 240, h - 15), ICE, id);
    assert.equal(markup(frame(id)), markup(frame(id, {ornaments: 'none'})), id);
  }
});

test('grid: 24 px between the camera, shadow included, and the register below it', () => {
  for (const [camId, chatId, camAt, chatAt, stream] of [
    ['layout-cam-16x9', 'layout-chat-lg', [1518, 82, 340, 192], [1506, 320, 364, 710], STREAM_LAYOUT_16X9],
    ['layout-cam', 'layout-chat', [1518, 82, 340, 256], [1506, 384, 364, 646], STREAM_LAYOUT],
  ] as const) {
    const chat = cornerStoreChatSchema.parse(sizeProps(getSize(chatId)));
    assert.deepEqual([stream.cam.box, stream.chat.box].map(({x, y, width, height}) => [x, y, width, height]), [camAt, chatAt]);
    for (const bleed of [48, 84]) {
      const cam = frame(camId, {bleed});
      assert.deepEqual([cam.width, cam.height, chat.width, chat.height], [camAt[2], camAt[3], chatAt[2], chatAt[3]]);
      const camEnds = camAt[1] + camAt[3] + frameReach(cam).bottom, chatStarts = chatAt[1] - chatReach({...chat, ornaments: 'none'}).top;
      assert.ok(chatStarts - camEnds >= 24, `${camId}, bleed ${bleed}: ${chatStarts - camEnds} px`);
      assert.equal(picture(cam)(170, camAt[3] + 20.1), null);
    }
    // The game's window ends at 1460 and the camera's frame starts at 1500: neither awning touches it.
    for (const bleed of [48, 84]) {
      const game = frame('layout-game', {bleed});
      for (const step of [0, 30, 60, 90, 187]) {
        const paint = picture(game, step);
        for (let y = -46; y < 32; y += 2) assert.equal(paint(1500 - 52, y, true), null, `bleed ${bleed}, frame ${step}, y ${y}`);
      }
    }
  }
});

test('window corners: 8 px on the door and the screen, square on the cameras, and the mask that follows', () => {
  assert.deepEqual(['gameplay', 'layout-game', 'fullscreen', 'webcam-16x9'].map((id) => frameWindow(frame(id)).radius), [8, 8, 8, 0]);
  assert.equal(getCornerStoreMask(frame('gameplay'))!.radius, 8);
  assert.equal(getCornerStoreMask(frame('webcam-16x9')), null);
  const door = picture(frame('layout-game')), monitor = picture(frame('webcam-16x9'));
  assert.deepEqual([door(1, 1), door(1407, 791), monitor(0.5, 0.5), monitor(639.5, 359.5)], [BLUE_DARK, BLUE_DARK, null, null]);
});

// ---- the running line and the loop

/** Each running line's colour, width, dashes and offset. */
const running = (svg: string) => [...svg.matchAll(/stroke="([^"]+)" stroke-width="([^"]+)" stroke-linejoin="round" pathLength="(\d+)" stroke-dasharray="([^"]+)" stroke-dashoffset="([^"]+)"/g)]
  .map(([, color, width, length, dash, offset]) => ({color, width: Number(width), length: Number(length), dash, offset: Number(offset)}));

test('every frame has one line running on its outline, whole dashes, 48 px a second, clockwise', () => {
  for (const [id, more, color, width] of [
    ['gameplay', {}, '#7C93E6', 3], ['fullscreen', {}, '#7C93E6', 3], ['webcam-16x9', {}, '#3350C0', 6], ['layout-cam-16x9', {}, '#3350C0', 5],
    ['webcam-round', {}, '#3350C0', 6], ['webcam-round', {look: 'checker'}, '#3350C0', 6], ['layout-cam-16x9', {look: 'checker'}, '#3350C0', 5],
  ] as const) {
    const lines = running(markup(frame(id, more), 15));
    assert.equal(lines.length, 1, id);
    assert.deepEqual([lines[0]!.color, lines[0]!.width, lines[0]!.dash, lines[0]!.offset, lines[0]!.length % 48], [color, width, '24 24', -12, 0], id);
  }
});

test('the reported speed is the line\'s own, on the outline it really runs along', () => {
  const speed = (id: string, more: object = {}) => getCornerStoreFrameMotion(frame(id, more)).strokeSpeed;
  // The grid monitor's outline is 1175.7 px and takes 24 dashes of 48: each one is 2% longer on screen.
  assert.equal(speed('layout-cam-16x9'), 49);
  assert.equal(speed('webcam-16x9'), 48);
  assert.equal(speed('webcam-round'), 47.5);
  assert.equal(speed('gameplay'), 47.8);
  assert.equal(speed('fullscreen'), 48.1);
  // One whole period at least, however short the file.
  assert.equal(speed('webcam-16x9', {durationSeconds: 0.4}), 120);
});

test('the loop closes at every duration: frame N is frame 0, and nothing changes speed at the seam', () => {
  for (const [name, base] of CASES) {
    for (const seconds of [12, 7.3, 0.4]) {
      const props = {...base, durationSeconds: seconds}, frames = Math.round(seconds * 60);
      assert.equal(markup(props, frames, frames), markup(props, 0, frames), `${name}, ${seconds} s`);
    }
  }
  const moving = (props: CornerStoreFrameProps, at: number) => {
    const svg = markup(props, at);
    return [...running(svg).map(({offset}) => ({value: offset, turn: 48})), ...[...svg.matchAll(/rotate\(([-\d.]+)\)/g)].map(([, angle]) => ({value: Number(angle), turn: 360})),
      ...swings(props, at).flat().map((value) => ({value, turn: Infinity}))];
  };
  for (const props of [frame('webcam-16x9'), frame('webcam-round', {look: 'checker'}), frame('layout-game', {bleed: 84}), frame('gameplay')]) {
    const [before, first, after] = [719, 0, 1].map((at) => moving(props, at));
    assert.ok(first!.length > 0);
    first!.forEach(({value, turn}, i) => {
      const step = (a: number, b: number) => (turn === Infinity ? b - a : ((((b - a) % turn) + 1.5 * turn) % turn) - turn / 2);
      const into = step(before![i]!.value, value), out = step(value, after![i]!.value);
      assert.ok(Math.abs(into - out) < 1e-3, `motion ${i}: ${into} before the seam, ${out} after`);
    });
  }
});

test('each frame mounts a new canvas, so none keeps the drawing of the one before', () => {
  for (const props of [frame('webcam-16x9'), cornerStoreFrameSchema.parse(getCornerStoreMask(frame('webcam-round'))!)]) {
    assert.deepEqual([3, 4].map((at) => CornerStoreFrameArt({props, frame: at, durationInFrames: 720}).key), ['3', '4']);
  }
});

test('a frame does not depend on the drawings built before it', () => {
  const props = frame('webcam-16x9'), alone = markup(props, 7);
  for (const [, other] of CASES) markup(other, 0);
  assert.equal(markup(props, 7), alone);
});

test('the art of each piece, size and version matches its snapshot', () => {
  const file = fileURLToPath(new URL('./__snapshots__/corner-store-frame.json', import.meta.url));
  const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
  const actual = Object.fromEntries(CASES.map(([name, props]) => [name, `${hash(markup(props, 0))} ${hash(markup(props, 37))}`]));
  if (process.env.UPDATE_SNAPSHOTS === '1') writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
  assert.ok(existsSync(file), 'No snapshot yet: run UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-frame.test.ts');
  assert.deepEqual(actual, JSON.parse(readFileSync(file, 'utf8')));
});
