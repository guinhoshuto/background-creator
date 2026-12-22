import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreBlockFrame} from '../src/overlays/corner-store/CornerStoreBlock';
import {
  blockOutline, blockReach, cornerStoreBlockSchema, getCornerStoreBlockLayout, getCornerStoreBlockMotion,
} from '../src/overlays/corner-store/layout-block';
import {pathLength, samplePath, sealIcons, type Point} from '../src/overlays/corner-store/parts';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

/**
 * The coupon, the snack pack and the bottle cap as they are drawn: rules with the approved numbers
 * written out, and one hash per size, color and ornament option in
 * tests/__snapshots__/corner-store-block.json. An intended change of drawing regenerates it, and its
 * diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-block.test.ts
 */

const YELLOW_DARK = '#E09E12', RED = '#E4391B', GREEN = '#3E9B4A', ORANGE = '#FF8A1E', CREAM = '#FFF4D9', BLUE = '#1D37A6', BLUE_DARK = '#122475', YELLOW = '#FFC631';
const parse = (input: object) => cornerStoreBlockSchema.strict().parse(input);
const named = (id: string, more: object = {}) => parse({...sizeProps(getSize(id)), ...more});
type Props = ReturnType<typeof parse>;
const SIZES = sizesForKind('block').map(({id}) => id);
const framesOf = (props: Props) => Math.round(props.durationSeconds * 60);
const draw = (props: Props, frame = 0) => renderToStaticMarkup(createElement(CornerStoreBlockFrame, {props, frame, durationInFrames: framesOf(props)}));
const near = (value: number, expected: number, error: number, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);

// ---- reading a drawing: every painted shape as points in the box's own px, transforms applied

type Matrix = readonly [number, number, number, number, number, number];
type Shape = {tag: string; lines: Point[][]; fill: string; stroke: string; half: number; clipped: boolean; angle: number};
const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const matrixOf = (text = ''): Matrix => [...text.matchAll(/(translate|rotate|scale)\(([^)]+)\)/g)].reduce<Matrix>((all, [, kind, list]) => {
  const [x = 0, y] = list!.trim().split(/[ ,]+/).map(Number), turn = (x * Math.PI) / 180;
  return times(all, kind === 'translate' ? [1, 0, 0, 1, x, y ?? 0] : kind === 'scale' ? [x, 0, 0, y ?? x, 0, 0]
    : [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]);
}, [1, 0, 0, 1, 0, 0]);
const ring = (cx: number, cy: number, rx: number, ry: number): Point[] =>
  Array.from({length: 181}, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 90), cy + ry * Math.sin((i * Math.PI) / 90)] as const);

/** The shapes of a file, in the order they are painted. The box's corner is (0, 0). */
const shapesOf = (svg: string, bleed: number): Shape[] => {
  const shapes: Shape[] = [];
  let at: {matrix: Matrix; clipped: boolean} = {matrix: [1, 0, 0, 1, -bleed, -bleed], clipped: false};
  const stack: (typeof at)[] = [];
  for (const [, tag, body] of svg.replace(/<clipPath.*?<\/clipPath>/gs, '').matchAll(/<(\/?g|path|circle|ellipse|rect)\b([^>]*)>/g)) {
    if (tag === '/g') { at = stack.pop()!; continue; }
    const value = (name: string) => new RegExp(`(?:^| )${name}="([^"]*)"`).exec(body!)?.[1];
    const number = (name: string) => Number(value(name) ?? 0);
    const matrix = times(at.matrix, matrixOf(value('transform')));
    if (tag === 'g') { stack.push(at); at = {matrix, clipped: at.clipped || value('clip-path') !== undefined}; continue; }
    const local = tag === 'path' ? samplePath(value('d')!) : tag === 'rect'
      ? samplePath(`M${number('x')} ${number('y')}h${number('width')}v${number('height')}h${-number('width')}z`)
      : [ring(number('cx'), number('cy'), number('r') || number('rx'), number('r') || number('ry'))];
    const [a, b, c, d, e, f] = matrix;
    shapes.push({
      tag: tag!, fill: value('fill') ?? 'none', stroke: value('stroke') ?? 'none', clipped: at.clipped, angle: (Math.atan2(b, a) * 180) / Math.PI,
      half: (value('stroke') ?? 'none') === 'none' ? 0 : (number('stroke-width') * Math.hypot(a, b)) / 2,
      lines: local.map((line) => line.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f] as const)),
    });
  }
  return shapes;
};
const bounds = (shapes: readonly Shape[]) => {
  const out = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
  for (const {lines, half} of shapes) for (const line of lines) for (const [x, y] of line) {
    out.left = Math.min(out.left, x - half); out.right = Math.max(out.right, x + half);
    out.top = Math.min(out.top, y - half); out.bottom = Math.max(out.bottom, y + half);
  }
  return out;
};
const inside = (line: readonly Point[], x: number, y: number) => line.reduce((hit, [x1, y1], i) => {
  const [x0, y0] = line[(i || line.length) - 1]!;
  return (y0 > y) !== (y1 > y) && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0) ? !hit : hit;
}, false);
/** Whether the segment enters the open rectangle (Liang-Barsky). */
const crosses = ([x0, y0]: Point, [x1, y1]: Point, left: number, top: number, right: number, bottom: number) => {
  let from = 0, to = 1;
  for (const [step, room] of [[x0 - x1, x0 - left], [x1 - x0, right - x0], [y0 - y1, y0 - top], [y1 - y0, bottom - y0]] as const) {
    if (step === 0) { if (room <= 0) return false; } else if (step < 0) from = Math.max(from, room / step); else to = Math.min(to, room / step);
  }
  return from < to;
};
const inkIn = ({lines, half}: Shape, {x, y, width, height}: {x: number; y: number; width: number; height: number}) =>
  lines.some((line) => line.some((point, i) => i > 0 && crosses(line[i - 1]!, point, x - half, y - half, x + width + half, y + height + half)));

const OPTIONS = SIZES.flatMap((id) => (['store', 'none'] as const).map((ornaments) => ({id, ornaments, name: `${id} ${ornaments}`})));

/** The paper under the text and whatever is painted over it inside the text area. */
const onText = (props: Props, frame: number) => {
  const {content, box} = getCornerStoreBlockLayout(props), shapes = shapesOf(draw(props, frame), props.bleed);
  const text = {...content!, x: content!.x - box.x, y: content!.y - box.y};
  assert.ok(shapes.length > 8);
  const paper = shapes.filter(({fill, lines}) => fill !== 'none' && lines.some((line) => inside(line, text.x + text.width / 2, text.y + text.height / 2))).at(-1)!;
  // The pack's label and the cap's disc cover what is printed below them.
  return {paper: paper.fill, ink: shapes.slice(shapes.indexOf(paper)).filter((shape) => inkIn(shape, text)).map(({fill, stroke}) => `${fill} ${stroke}`)};
};

// ---- every piece

test('corner store blocks: no dot, line or ornament ever enters the text area, which lies on one flat paper', () => {
  for (const {id, ornaments, name} of OPTIONS) {
    const props = named(id, {ornaments}), expected = {label: GREEN, title: CREAM}[id] ?? (props.width >= 2 * props.height ? RED : CREAM);
    for (const frame of [0, 100, 333]) {
      const {paper, ink} = onText(props, frame);
      assert.deepEqual(ink, [], `${name}, frame ${frame}`);
      assert.equal(paper, expected, `${name}: the paper under the text`);
    }
  }
});

test('corner store coupon: one whose candy would lie on the text is refused, and every accepted one keeps them apart', () => {
  const issues = (input: object) => cornerStoreBlockSchema.safeParse({shape: 'rectangle', bleed: 32, ...input}).error?.issues.map(({path, message}) => `${path.join('.')}: ${message}`) ?? [];
  assert.deepEqual(issues({width: 1000, height: 80}),
    ['ornaments: The candy covers the text of a 1000×80 coupon: use ornaments none, or a size that keeps them apart (lower-third is 1200×160).']);
  assert.deepEqual(issues({width: 300, height: 96}),
    ['ornaments: The candy covers the text of a 300×96 coupon: use ornaments none, or a size that keeps them apart (label is 480×96).']);
  for (const [width, height] of [[300, 150], [400, 112], [462, 96], [1000, 96], [1200, 100]]) assert.equal(issues({width, height}).length, 1, `${width}×${height}`);
  // The ways out, the grid's coupon, whose candy hangs below the text, and the two versions without a candy.
  const free = [
    {width: 1000, height: 80, ornaments: 'none'}, {width: 300, height: 96, ornaments: 'none'}, {width: 300, height: 96, ornamentOpenSides: ['bottom']},
    {width: 300, height: 96, bleed: 0}, {width: 300, height: 78}, {width: 464, height: 96}, {width: 1000, height: 102}, {width: 998, height: 80},
  ];
  for (const input of free) assert.deepEqual(issues(input), [], JSON.stringify(input));
  // A flat coupon has no candy, but the bleed its alert asks for would bring one back onto the text: the way out counts it.
  const panel = {...sizeProps(getSize('twitch-panel')), alert: true, durationSeconds: 5};
  assert.match(issues(panel).join(), /^alert: .*raise bleed to 20 with ornaments none, or turn alert off\.$/);
  assert.deepEqual(issues({...panel, bleed: 20, ornaments: 'none'}), []);
  // The rule against the drawing, where each version of it is tightest.
  for (const [width, height] of [[464, 80], [464, 96], [464, 220], [480, 96], [998, 80], [1000, 102], [1000, 104], [1000, 200], [1000, 202], [1300, 102]] as const) {
    const props = parse({width, height, bleed: 32});
    assert.ok(candyOf(props), `${width}×${height} has its candy`);
    assert.deepEqual(onText(props, 0).ink, [], `${width}×${height}`);
  }
});

test('corner store blocks: each drawing changes version at its own measure', () => {
  const text = (width: number, height: number, more: object = {}) => {
    const {x, y, ...size} = getCornerStoreBlockLayout(parse({width, height, bleed: 32, ornaments: 'none', ...more})).content!;
    return [x - 32, y - 32, size.width, size.height];
  };
  assert.deepEqual([text(600, 78), text(600, 80)], [[103, 10, 407, 58], [118, 17, 392, 46]], 'a low coupon is the small one');
  assert.deepEqual([text(998, 160), text(1000, 160)], [[194, 17, 654, 126], [194, 17, 638, 126]], 'a wide one has the bar code');
  assert.deepEqual([text(198, 198, {shape: 'circle'}), text(200, 200, {shape: 'circle'})], [[52, 52, 94, 94], [58, 58, 84, 84]], 'a small cap has a plain disc');
  const candy = (width: number, height: number, more: object = {}) => candyOf(parse({width, height, bleed: 32, ...more}))?.scale ?? null;
  assert.deepEqual([candy(600, 78), candy(600, 80)], [null, 0.56], 'a low coupon has no candy');
  assert.deepEqual([candy(998, 160), candy(1000, 160)], [0.56, 0.88], 'a wide one has a larger candy');
  assert.deepEqual([candy(1200, 200), candy(1200, 202)], [0.88, 1], 'and a tall wide one the largest');
  assert.deepEqual([candy(198, 198, {shape: 'circle'}), candy(200, 200, {shape: 'circle'})], [null, 0.8], 'a small cap has no candy');
  assert.deepEqual([candy(400, 400, {shape: 'circle'}), candy(402, 402, {shape: 'circle'})], [0.8, 1.05], 'a large one has a larger candy');
});

test('corner store blocks: each frame is a new drawing, so nothing of the one before stays on screen', () => {
  assert.equal(CornerStoreBlockFrame({props: named('label'), frame: 7, durationInFrames: 720}).key, '7');
});

test('corner store blocks: the text areas of the three drawings', () => {
  const text = (id: string) => { const {x, y, width, height} = getCornerStoreBlockLayout(named(id, {bleed: 64})).content!; return [x - 64, y - 64, width, height]; };
  assert.deepEqual(text('lower-third'), [194, 17, 838, 126]);
  assert.deepEqual(text('label'), [133, 17, 275, 62]);
  assert.deepEqual(text('label-sm'), [90, 10, 182, 44]);
  assert.deepEqual(text('list'), [48, 88, 378, 562]);
  assert.deepEqual(text('circle'), [90, 90, 140, 140]);
  assert.deepEqual(text('circle-sm'), [43, 43, 74, 74]);
});

test('corner store blocks: each piece reaches as far as its layout says, in every pose, and never past the bleed', () => {
  for (const {id, ornaments, name} of OPTIONS) {
    const props = named(id, {ornaments}), reach = blockReach(props);
    for (const frame of [0, 57, 100, 333]) {
      const drawn = bounds(shapesOf(draw(props, frame), props.bleed).filter(({clipped}) => !clipped));
      const past = {left: -drawn.left, top: -drawn.top, right: drawn.right - props.width, bottom: drawn.bottom - props.height};
      for (const side of ['left', 'top', 'right', 'bottom'] as const) {
        assert.ok(past[side] <= reach[side] + 0.05, `${name}, frame ${frame}: ${past[side]} px on the ${side}, declared ${reach[side]}`);
        // The title's candy ends 32.03 px above the box, in a 32 px bleed: a twentieth of a pixel does not show.
        assert.ok(past[side] <= props.bleed + 0.05, `${name}: cut on the ${side}, ${past[side]}`);
      }
    }
  }
});

test('corner store blocks: a file without bleed holds the flat print, whole inside the box', () => {
  for (const [id, shapeCount] of [['twitch-panel', 1], ['label-sm', 1], ['card', 0], ['circle', 0]] as const) {
    const props = named(id, {bleed: 0}), svg = draw(props), {left, top, right, bottom} = bounds(shapesOf(svg, 0).filter(({clipped}) => !clipped));
    assert.ok(left >= 0 && top >= 0 && right <= props.width && bottom <= props.height, `${id}: ${[left, top, right, bottom]}`);
    assert.ok(!svg.includes(YELLOW_DARK), `${id}: a flat file has no shadow`);
    assert.equal(sealsOf(svg).length, shapeCount, `${id}: only the coupon keeps its seal`);
    assert.equal(draw(named(id, {bleed: 0, ornaments: 'none'})), svg, `${id}: nothing loose to take off`);
  }
});

test('corner store blocks: the flat shadow falls right and down, less under the small ones', () => {
  for (const [id, fall] of [['lower-third', 8], ['label', 8], ['label-sm', 6], ['card', 9], ['list', 9], ['circle', 9], ['circle-sm', 6]] as const) {
    const [shadow, paper] = shapesOf(draw(named(id)), named(id).bleed);
    assert.equal(shadow!.fill, YELLOW_DARK, id);
    const under = bounds([shadow!]), over = bounds([paper!]);
    near(under.left - over.left, fall, 1e-6, id);
    near(under.top - over.top, fall, 1e-6, id);
  }
});

test('corner store blocks: auto draws each size in its color, and a tone every one it comes in', () => {
  const paperOf = (props: Props) => shapesOf(draw(props), props.bleed).find(({fill}) => fill !== YELLOW_DARK)!.fill;
  const paper = Object.fromEntries(SIZES.map((id) => [id, paperOf(named(id))]));
  assert.deepEqual(paper, {
    'lower-third': RED, 'label-sm': RED, 'layout-bar': RED, card: RED, 'twitch-panel': RED, 'circle-sm': RED, circle: RED, 'circle-lg': RED,
    label: GREEN, square: GREEN, title: CREAM, list: ORANGE,
  });
  assert.equal(paperOf(named('label', {bleed: 64})), GREEN, 'the bleed does not change the color');
  assert.equal(paperOf(named('title', {bleed: 48})), CREAM);
  assert.equal(paperOf(named('card', {tone: 'orange'})), ORANGE);
  assert.equal(paperOf(named('circle', {tone: 'green'})), GREEN);
  assert.equal(paperOf(named('layout-bar', {tone: 'cream'})), CREAM);
});

test('corner store blocks: a color a piece does not come in is refused, and an alert that is no coupon or does not fit', () => {
  const refused = (id: string, more: object) => cornerStoreBlockSchema.safeParse({...sizeProps(getSize(id)), ...more}).error?.issues.map(({path}) => path.join('.')) ?? [];
  assert.deepEqual(refused('card', {tone: 'cream'}), ['tone']);
  assert.deepEqual(refused('circle', {tone: 'cream'}), ['tone']);
  assert.deepEqual(refused('label', {tone: 'orange'}), ['tone']);
  const alert = {alert: true, durationSeconds: 5};
  assert.deepEqual(refused('card', {...alert, bleed: 64}), ['alert']);
  assert.deepEqual(refused('circle', {...alert, bleed: 64}), ['alert']);
  assert.deepEqual(refused('layout-bar', alert), []);
  assert.deepEqual(refused('label-sm', alert), []);
  for (const id of ['label', 'lower-third', 'title', 'twitch-panel']) assert.deepEqual(refused(id, alert), ['alert'], id);
  assert.deepEqual(refused('layout-bar', {alert: true, durationSeconds: 1}), ['durationSeconds']);
  assert.deepEqual(refused('card', {bleed: 8}), ['bleed']);
  assert.deepEqual(refused('layout-bar', {width: 160}), ['width']);
});

// ---- what moves

const lineOf = (svg: string) => {
  const [text] = /<path [^>]*pathLength[^>]*>/.exec(svg)!, value = (name: string) => new RegExp(` ${name}="([^"]+)"`).exec(text)![1]!;
  return {d: value('d'), width: Number(value('stroke-width')), length: Number(value('pathLength')), offset: -Number(value('stroke-dashoffset')), at: svg.indexOf(text)};
};
type SealLayer = {x: number; y: number; angle: number; fill: string; at: number};
/** The star layers of a seal, by their sixteen teeth: the shadow's and the star's. */
function sealsOf(svg: string): SealLayer[] {
  return [...svg.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\) rotate\((-?[\d.]+)\) scale\(1\)"><path d="([^"]+)" fill="([^"]+)"/g)]
    .filter(([, , , , d]) => d!.split('L').length === 32).map(({1: x, 2: y, 3: angle, 5: fill, index}) => ({x: Number(x), y: Number(y), angle: Number(angle), fill: fill!, at: index}));
}
const turned = (from: number, to: number, whole: number) => (((to - from) % whole) + whole) % whole;

test('corner store blocks: the line runs on the real outline, over its first blue and under the seal and the candy', () => {
  for (const {id, ornaments, name} of OPTIONS) {
    const props = named(id, {ornaments}), svg = draw(props), line = lineOf(svg);
    assert.equal(line.d, blockOutline(props), name);
    assert.equal(line.width, ['label-sm', 'circle-sm'].includes(id) ? 5 : 6, name);
    const first = svg.indexOf(`<path d="${line.d}" fill="none" stroke="${BLUE}" stroke-width="${line.width}"`);
    assert.ok(first >= 0 && first < line.at, `${name}: the first blue lies under it, as wide`);
    for (const seal of sealsOf(svg)) assert.ok(seal.at > line.at, `${name}: under the seal`);
    near(line.length / 48, pathLength(line.d) / 48, 0.5, `${name}: whole dashes,`);
    assert.equal(line.length % 48, 0);
  }
});

test('corner store blocks: frame N is frame 0, and nothing changes speed there', () => {
  for (const id of ['layout-bar', 'card', 'circle']) for (const durationSeconds of [12, 0.4, 5, 7.3]) {
    const props = named(id, {durationSeconds}), last = framesOf(props), at = (frame: number) => draw(props, frame);
    assert.equal(at(last), at(0), `${id}, ${durationSeconds} s`);
    assert.notEqual(at(1), at(0));
    const steps = [0, last / 2 | 0, last - 1].map((frame) => {
      const [now, next] = [at(frame), at(frame + 1)];
      return {line: turned(lineOf(now).offset, lineOf(next).offset, 48), seal: sealsOf(now).length ? turned(sealsOf(now)[0]!.angle, sealsOf(next)[0]!.angle, 360) : 0};
    });
    const cycles = Math.max(1, Math.round(durationSeconds));
    for (const {line, seal} of steps) {
      near(line, (48 * cycles) / last, 0.0003, `${id}, ${durationSeconds} s: the line, px a frame,`);
      near(seal, id === 'circle' ? 0 : 360 / last, 0.0003, `${id}, ${durationSeconds} s: the seal, degrees a frame,`);
    }
  }
});

test('corner store blocks: the reported speed is the one drawn, on each real outline', () => {
  const speeds = Object.fromEntries(['label-sm', 'layout-bar', 'lower-third', 'card', 'circle-sm', 'circle'].map((id) => [id, getCornerStoreBlockMotion(named(id)).strokeSpeed]));
  for (const [id, speed] of Object.entries(speeds)) {
    const props = named(id), [now, next] = [lineOf(draw(props, 10)), lineOf(draw(props, 11))];
    near(speed as number, ((next.offset - now.offset) * 60 * pathLength(now.d)) / now.length, 0.06, id);
    assert.equal(getCornerStoreBlockMotion(named(id)).fillSpeed, 0);
  }
  // The coupon's notches and the pack's teeth make their outlines longer than the box's: 1104 and 2134 px, not 1136 and 2000.
  near(pathLength(blockOutline(named('layout-bar'))), 2 * 450 + 2 * (106 - 40) + 2 * Math.PI * 20, 0.05);
  assert.ok(pathLength(blockOutline(named('card'))) > 2100);
});

test('corner store blocks: the seal turns once in the loop with its icon upright', () => {
  for (const [id, tilt] of [['lower-third', -8], ['label', -8], ['label-sm', -8], ['card', 10], ['list', 10]] as const) {
    const props = named(id);
    for (const [frame, angle] of [[0, tilt], [180, tilt + 90], [360, tilt + 180]] as const) {
      const svg = draw(props, frame), seals = sealsOf(svg), star = seals.at(-1)!;
      for (const layer of seals) assert.equal(layer.angle, angle, `${id}, frame ${frame}`);
      const icon = svg.slice(star.at + 1).split('<g transform="').slice(1).find((text) => text.startsWith(`translate(${star.x} ${star.y})`));
      if (id === 'label-sm') assert.equal(icon, undefined, 'the small seal has no icon');
      else assert.ok(icon!.startsWith(`translate(${star.x} ${star.y}) rotate(${tilt}) `), `${id}, frame ${frame}: the icon stays upright`);
    }
  }
});

test('corner store blocks: the alert pops a whole coupon round its middle, empty at both ends of the file', () => {
  for (const id of ['layout-bar', 'label-sm']) {
    const props = named(id, {alert: true, durationSeconds: 5}), {bleed, width, height} = props, step = (n: number) => shapesOf(draw(props, Math.ceil((n * 300) / 40)), bleed);
    assert.equal(step(0).length, 0);
    assert.equal(step(39).length, 0);
    assert.equal(draw(props, 300), draw(props, 0));
    const body = (n: number) => bounds([step(n).find(({fill}) => fill === RED)!]);
    for (const [n, scale] of [[1, 0.86], [2, 1.08], [3, 0.98], [4, 1], [20, 1], [37, 1.06], [38, 0.55]] as const) {
      const {left, right, top, bottom} = body(n), line = id === 'label-sm' ? 5 : 6;
      near(right - left, (width - line) * scale, 1e-6, `${id}, step ${n}:`);
      near((left + right) / 2, width / 2, 1e-6);
      near((top + bottom) / 2, height / 2, 1e-6);
    }
    const {left, top, right, bottom} = bounds(step(2).filter(({clipped}) => !clipped));
    assert.ok(left >= -bleed && top >= -bleed && right <= width + bleed && bottom <= height + bleed, `${id}: the largest pose is cut, ${[left, top, right, bottom]}`);
  }
  assert.equal(getCornerStoreBlockLayout(named('layout-bar', {alert: true, durationSeconds: 5})).outset, 30);
});

// ---- the coupon

/** The candy a piece wears, if any: the middle of its wrapper, its tilt, its size and its color. */
const candyOf = (props: Props) => {
  const last = shapesOf(draw(props), props.bleed).filter(({clipped}) => !clipped).slice(-3);
  const groups = [...draw(props).matchAll(/<g transform="translate\((-?[\d.]+) (-?[\d.]+)\) rotate\((-?[\d.]+)\) scale\((0\.\d+|1\.05|1)\)"><path d="M-34 -22l/g)];
  if (!groups.length) return null;
  // The shadow first, then the candy: its base is at the group's origin and its middle 22 units up.
  const [, x, y, angle, scale] = groups.at(-1)!.map(Number) as [number, number, number, number, number], turn = (angle * Math.PI) / 180;
  assert.equal(groups.length, 2);
  assert.ok(last.length > 0);
  const text = draw(props).slice(groups.at(-1)!.index);
  return {x: Math.round(x + Math.sin(turn) * 22 * scale), y: Math.round(y - Math.cos(turn) * 22 * scale), angle, scale, color: [RED, GREEN].filter((color) => text.includes(`fill="${color}"`)).join()};
};

test('corner store coupon: the candy lies on the top right corner; on the grid it hangs from the bottom one', () => {
  assert.deepEqual(candyOf(named('lower-third')), {x: 1138, y: 0, angle: -10, scale: 0.88, color: GREEN});
  assert.deepEqual(candyOf(named('title')), {x: 1138, y: 0, angle: -10, scale: 1, color: GREEN});
  assert.deepEqual(candyOf(named('label')), {x: 449, y: 0, angle: -10, scale: 0.56, color: RED}, 'red on a green coupon');
  assert.deepEqual(candyOf(named('layout-bar')), {x: 422, y: 113, angle: 6, scale: 0.52, color: GREEN});
  assert.deepEqual(candyOf(named('layout-bar', {tone: 'green'})), {x: 422, y: 113, angle: 6, scale: 0.52, color: RED});
  for (const props of [named('label-sm'), named('twitch-panel'), named('label', {ornaments: 'none'}), named('layout-bar', {ornaments: 'none'})]) assert.equal(candyOf(props), null);
});

test('corner store coupon: a round notch bites into the middle of each end, with the thin rule round it', () => {
  for (const [id, notch, middle] of [['lower-third', 29, 80], ['label', 17, 48], ['label-sm', 12, 32], ['title', 34, 120]] as const) {
    const props = named(id), line = id === 'label-sm' ? 5 : 6, [outline] = samplePath(blockOutline(props)) as [Point[]];
    for (const side of [1, -1]) {
      const x = (px: number) => (side === 1 ? px : props.width - px);
      assert.ok(!inside(outline, x(line / 2 + notch - 0.5), middle), `${id}: the notch is ${notch} px deep`);
      assert.ok(inside(outline, x(line / 2 + notch + 0.5), middle), id);
      assert.ok(inside(outline, x(line / 2 + 1), middle - notch - 1), `${id}: paper above the notch`);
      assert.ok(!inside(outline, x(line / 2 + 1), middle - notch + 2), `${id}: and none in it`);
      assert.ok(!inside(outline, x(line / 2 - 1), middle - notch - 6), `${id}: it bites in, it does not stick out`);
    }
    const rules = shapesOf(draw(props), props.bleed).filter(({stroke, half}) => stroke === (id === 'title' ? BLUE_DARK : CREAM) && half === 1.25);
    assert.equal(rules.length, id === 'label-sm' ? 0 : 1, `${id}: the rule`);
    if (rules.length) {
      near(bounds(rules).left, 9 - 1.25, 1e-6, id);
      assert.ok(!inside(rules[0]!.lines[0]!, 9 + notch + 4.5, middle) && inside(rules[0]!.lines[0]!, 9 + notch + 5.5, middle), `${id}: 5 px outside the notch`);
    }
  }
});

test('corner store coupon: the seal, its icon by color, and the perforation beside it', () => {
  const sealOf = (props: Props) => { const {x, y, fill} = sealsOf(draw(props)).at(-1)!; return [Number(x.toFixed(2)), y, fill]; };
  assert.deepEqual(sealOf(named('lower-third')), [102.6, 80, YELLOW]);
  assert.deepEqual(sealOf(named('label')), [65.96, 48, YELLOW]);
  assert.deepEqual(sealOf(named('title')), [128, 120, RED]);
  assert.deepEqual(sealOf(named('label-sm')), [44.64, 32, YELLOW]);
  const has = (props: Props, icon: string) => draw(props).includes(icon);
  for (const [tone, icon] of [['red', 'heart'], ['green', 'star'], ['cream', 'coin']] as const) {
    for (const name of ['heart', 'star', 'coin'] as const) {
      // A 1200x240 coupon: its seal is 82 px, the largest.
      assert.equal(has(named('title', {tone}), sealIcons[name](82)), name === icon, `${tone}: ${name}`);
    }
  }
  const dashed = (id: string) => [...draw(named(id)).matchAll(/<path d="M(\d+) (\d+)V(\d+)" [^>]*stroke-dasharray="([^"]+)"/g)].map(([, ...rest]) => rest.join(' '));
  assert.deepEqual(dashed('label'), ['115 17 80 2 11']);
  assert.deepEqual(dashed('label-sm'), ['78 13 52 2 8']);
  assert.deepEqual(dashed('lower-third'), ['176 17 144 2 11', '1054 17 144 2 11'], 'a wide one tears off at both ends');
});

test('corner store coupon: the bar code lies on its side after the second perforation, on the wide ones only', () => {
  const codeOf = (id: string, ink: string) => shapesOf(draw(named(id)), named(id).bleed).filter(({fill, angle}) => fill === ink && Math.round(angle) === 90);
  for (const [id, ink, left, top, right, bottom] of [['lower-third', CREAM, 1070, 32, 1134, 128], ['title', BLUE_DARK, 1015, 48, 1111, 192]] as const) {
    const [code, ...others] = codeOf(id, ink), drawn = bounds([code!]);
    assert.equal(others.length, 0);
    near(drawn.left, left, 0.01, id);
    near(drawn.right, right, 0.01, id);
    near(drawn.top, top, 0.01, id);
    assert.ok(drawn.bottom <= bottom && drawn.bottom > bottom - 12, `${id}: ends at ${drawn.bottom}`);
    for (const bar of code!.lines) assert.ok(new Set(bar.map(([x]) => Math.round(x))).size === 2 && Math.abs(bar[1]![1] - bar[0]![1]) < 6.1, `${id}: bars lie flat`);
  }
  for (const id of ['label', 'layout-bar', 'label-sm']) assert.equal(codeOf(id, CREAM).length, 0, id);
});

// ---- the snack pack

test('corner store pack: teeth of about 15 px point out at both ends, and the sides bend in', () => {
  for (const [id, teeth] of [['card', 42], ['square', 32], ['list', 32]] as const) {
    const props = named(id), {width, height} = props, [outline] = samplePath(blockOutline(props)) as [Point[]];
    const tips = (y: number) => outline.filter(([, at]) => Math.abs(at - y) < 0.01).map(([x]) => x);
    assert.equal(tips(4).length, teeth, `${id}: the top`);
    assert.equal(tips(height - 4).length, teeth, `${id}: the bottom`);
    near(Math.min(...tips(4)), 3 + (width - 6) / teeth / 2, 0.01, id);
    assert.ok(outline.every(([, y]) => y >= 4 - 0.01 && y <= height - 4 + 0.01));
    const middle = outline.filter(([, y]) => Math.abs(y - height / 2) < 2).map(([x]) => x);
    near(Math.max(...middle.filter((x) => x < width / 2)), 9.5, 0.05, id);
  }
});

test('corner store pack: the crimps, the checkered band beside the seal, the label and the gloss', () => {
  const props = named('card'), shapes = shapesOf(draw(props), props.bleed), plain = shapesOf(draw(named('card', {ornaments: 'none'})), props.bleed);
  const crimps = shapes.filter(({stroke, half, lines}) => stroke === BLUE && half === 1.5 && lines[0]!.length === 2);
  assert.equal(crimps.length, 2 * 41, 'one between every two teeth, at both ends');
  const [first, last] = [bounds([crimps[0]!]), bounds([crimps.at(-1)!])];
  assert.deepEqual([first.top + 1.5, first.bottom - 1.5, last.top + 1.5, last.bottom - 1.5], [15, 29, 331, 345]);
  const band = (all: Shape[]) => all.filter(({tag}) => tag === 'rect');
  assert.deepEqual(bounds(band(shapes).slice(0, 1)), {left: 46, top: 46, right: 46 + 486, bottom: 64});
  assert.deepEqual(bounds(band(plain).slice(0, 1)), {left: 46, top: 46, right: 46 + 540, bottom: 64});
  assert.deepEqual(band(shapes).map(({fill}) => fill), [CREAM, ...Array<string>(54).fill(BLUE)]);
  const seal = sealsOf(draw(props));
  assert.deepEqual(seal.map(({x, y, fill}) => [x, y, fill]), [[617, 37, YELLOW_DARK], [612, 32, YELLOW]]);
  const star = shapes.find(({fill, lines}) => fill === YELLOW && lines[0]!.length === 33)!;
  near(Math.max(...star.lines[0]!.map(([x, y]) => Math.hypot(x - 612, y - 32))) + star.half, 38, 0.1, 'the seal\'s radius,');
  assert.equal(sealsOf(draw(named('list'))).at(-1)!.x, 452);
  assert.equal(sealsOf(draw(named('card', {ornaments: 'none'}))).length, 0);
  const label = shapes.filter(({fill, half}) => fill === CREAM && half === 0).find(({tag}) => tag === 'path')!;
  assert.deepEqual(bounds([label]), {left: 30, top: 72, right: 610, bottom: 306});
  const gloss = shapes.filter(({stroke, half}) => stroke === CREAM && half === 3);
  assert.equal(gloss.length, 1);
  const {left, right, top, bottom} = bounds(gloss);
  assert.ok(left > 9.5 && right < 27.5, `the gloss lies between the left side and the label: ${left} to ${right}`);
  near(top, 77, 0.01);
  near(bottom, 80 + 288 * 0.36 + 3, 0.01);
});

// ---- the bottle cap

test('corner store cap: 21 teeth round the rim, a pleat between every two, a cream disc and the gloss', () => {
  for (const [id, low, high] of [['circle-sm', 151.1 - 80, 157.5 - 80], ['circle', 144.2, 157], ['circle-lg', 223, 237]] as const) {
    const props = named(id), c = props.width / 2, [outline] = samplePath(blockOutline(props)) as [Point[]];
    const radii = outline.slice(0, -1).map(([x, y]) => Math.hypot(x - c, y - c));
    near(Math.min(...radii), low, 0.1, id);
    near(Math.max(...radii), high, 0.1, id);
    assert.equal(radii.filter((r, i) => r > radii.at(i - 1)! && r >= radii[(i + 1) % radii.length]!).length, 21, id);
  }
  const props = named('circle'), shapes = shapesOf(draw(props), props.bleed);
  const pleats = shapes.find(({stroke, half, lines}) => stroke === BLUE && half === 1.75 && lines.length === 21)!;
  const turns = pleats.lines.map(([[x, y]]: Point[]) => (((Math.atan2(y - 160, x - 160) / (2 * Math.PI)) * 21 + 21) % 1));
  for (const turn of turns) near(turn, 0.5, 1e-6, 'a pleat sits between two teeth,');
  const [outline] = samplePath(blockOutline(props)) as [Point[]];
  near(Math.hypot(outline[0]![0] - 160, outline[0]![1] - 160), 157, 0.1, 'and a tooth points right,');
  const disc = shapes.filter(({tag, fill}) => tag === 'circle' && fill === CREAM);
  near(bounds(disc.slice(0, 1)).right, 160 + 150.6 * 0.79, 0.01);
  const gloss = bounds(shapes.filter(({stroke, half, tag}) => stroke === CREAM && half === 3 && tag === 'path'));
  assert.deepEqual([gloss.left, gloss.top, gloss.right, gloss.bottom].map(Math.round), [38, 43, 100, 109], 'the gloss is at the upper left');
});

test('corner store cap: the candy leans on the lower right rim, never in the color of the cap', () => {
  assert.deepEqual(candyOf(named('circle')), {x: 271, y: 274, angle: -28, scale: 0.8, color: GREEN});
  assert.deepEqual(candyOf(named('circle-lg')), {x: 410, y: 415, angle: -28, scale: 1.05, color: GREEN});
  assert.equal(candyOf(named('circle', {tone: 'green'}))!.color, RED);
  for (const props of [named('circle-sm'), named('circle', {ornaments: 'none'}), named('circle', {bleed: 0})]) assert.equal(candyOf(props), null);
});

// ---- the approved drawings

const SNAPSHOT = fileURLToPath(new URL('./__snapshots__/corner-store-block.json', import.meta.url));
test('the approved board draws the same: one hash per size, color and ornament option', () => {
  const hashes: Record<string, string> = {};
  for (const {id, ornaments, name} of OPTIONS) for (const tone of ['auto', 'red', 'green', 'cream', 'orange']) {
    const input = {...sizeProps(getSize(id)), ornaments, tone};
    if (cornerStoreBlockSchema.safeParse(input).success) hashes[`${name} ${tone}`] = createHash('sha256').update(draw(parse(input), 90)).digest('hex').slice(0, 16);
  }
  if (process.env.UPDATE_SNAPSHOTS) writeFileSync(SNAPSHOT, `${JSON.stringify(hashes, null, 2)}\n`);
  assert.ok(existsSync(SNAPSHOT), 'run it once with UPDATE_SNAPSHOTS=1');
  assert.deepEqual(hashes, JSON.parse(readFileSync(SNAPSHOT, 'utf8')));
});
