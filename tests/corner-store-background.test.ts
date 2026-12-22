import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import type {ReactElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreLoopFrame, cornerStoreLoopSchema} from '../src/backgrounds/CornerStoreLoop';
import {getCornerStoreLayers, getCornerStoreScene} from '../src/backgrounds/corner-store/scene';

/**
 * The Corner Store background, both scenes: rules with the approved numbers written out, and one hash per
 * layer in tests/__snapshots__/corner-store-background.json. An intended change of drawing regenerates it,
 * and its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-background.test.ts
 */

/** The loop as sold: 12 s at 60 fps. */
const FRAMES = 720;
type Scene = 'store' | 'waiting';
const propsOf = (scene: Scene, seed = scene === 'store' ? 21 : 33) => cornerStoreLoopSchema.parse({scene, seed});
const layers = (scene: Scene, frame = 0, seed?: number) => getCornerStoreLayers(propsOf(scene, seed), frame, FRAMES);
const elements = (scene: Scene, type: string, frame = 0, seed?: number) =>
  getCornerStoreScene(propsOf(scene, seed), frame, FRAMES).filter((element) => element.type === type);
const one = (scene: Scene, type: string, key: string, frame: number) => Number(elements(scene, type, frame)[0]![key]);
const near = (value: number, expected: number, error = 1e-3, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);

type Placed = {x: number; y: number; angle: number; scale: number};
/** Every product standing on (x, y): placeProduct writes translate, rotate and scale in one attribute. */
const placed = (svg: string): Placed[] =>
  [...svg.matchAll(/<g transform="translate\((-?[\d.]+) (-?[\d.]+)\) rotate\((-?[\d.]+)\) scale\(([\d.]+)\)">/g)]
    .map(([, x, y, angle, scale]) => ({x: Number(x), y: Number(y), angle: Number(angle), scale: Number(scale)}));
const has = (svg: string, x: number, y: number, angle: number, scale: number) =>
  placed(svg).some((it) => it.x === x && it.y === y && it.angle === angle && it.scale === scale);

test('the shelves are at the approved heights, one board each', () => {
  for (const [scene, heights, thick] of [['store', [262, 542, 822], 18], ['waiting', [366, 618, 870], 22]] as const) {
    assert.deepEqual(elements(scene, 'shelf').map(({y}) => y), heights);
    const boards = [...layers(scene).back.matchAll(new RegExp(`<path d="M-10 (\\d+)h1940v${thick}h-1940z"`, 'g'))].map(([, y]) => Number(y));
    assert.deepEqual(boards, heights);
  }
});

type Stocked = {x: number; shape: string; color: string};
/** The products of one shelf, left to right: the outline tells which product it is, the first shop colour which one of them. */
const stocked = (seed: number, y: number): Stocked[] =>
  layers('store', 0, seed).back.split(/(?=<g transform="translate\(-?[\d.]+ -?[\d.]+\) rotate\(-?[\d.]+\) scale\((?:0\.[7-9]|1\.[01])\d*\)">)/).slice(1)
    .map((drawing) => ({
      ...placed(drawing)[0]!, shape: / d="([^"]+)"/.exec(drawing)![1]!, color: /fill="(#E4391B|#3E9B4A|#FF8A1E)"/.exec(drawing)![1]!,
    }))
    .filter((it) => it.y === y).sort((a, b) => a.x - b.x);

test('no shelf is empty anywhere across the store, whatever the seed', () => {
  for (const seed of [21, 1, 2, 3, 33, -7, 2026]) {
    for (const y of [262, 542, 822]) {
      const row = stocked(seed, y).map(({x}) => x);
      // Nothing stands right behind the giant can, where a cap would peep over its lid.
      assert.ok(y === 822 ? row[0]! > 270 && row[0]! < 445 : row[0]! < 20, `seed ${seed}, shelf ${y}: starts at ${row[0]}`);
      assert.ok(row.at(-1)! > 1860, `seed ${seed}, shelf ${y}: ends at ${row.at(-1)}`);
      row.forEach((x, i) => { if (i) assert.ok(x - row[i - 1]! < 180, `seed ${seed}, shelf ${y}: a hole before x ${x}`); });
    }
  }
});

test('the shelves are varied, whatever the seed', () => {
  for (const seed of [21, 5, 33, ...Array.from({length: 40}, (_, i) => 100 + i)]) {
    const rows = [262, 542, 822].map((y) => stocked(seed, y));
    rows.forEach((row, level) => row.forEach((it, i) => {
      const next = row[i + 1], where = `seed ${seed}, shelf ${level + 1}, x ${it.x}`;
      // The next one is one more of the same, or another product in another colour.
      if (next) assert.equal(it.shape === next.shape, it.color === next.color, where);
      for (const under of rows[level + 1] ?? []) {
        if (under.shape === it.shape && under.color === it.color) assert.ok(Math.abs(under.x - it.x) > 80, `${where}: the same one is right under it`);
      }
    }));
  }
});

test('the store fills the screen: big products under the board above, and the shade of each board on the wall', () => {
  const {back} = layers('store');
  // A bottle, the tallest, is 190 px at shelf scale 1: 19 px of wall over it.
  assert.ok(placed(back).some(({scale}) => scale === 0.58 * 1.28));
  for (const y of [262, 542, 822]) {
    const board = back.indexOf(`<path d="M-10 ${y}h1940v18h-1940z"`), shade = back.slice(0, board);
    const dots = [...shade.matchAll(/M(-?[\d.]+) (-?[\d.]+)h\.01/g)].map(([, , at]) => Number(at)).filter((at) => at > y + 30 && at < y + 60);
    assert.ok(dots.length > 400, `${dots.length} dots under the board at ${y}`);
  }
  // The counter: its far edge, over a blue top that goes on behind the checks.
  assert.ok(back.endsWith('<rect x="0" y="974" width="1920" height="106" fill="#1D37A6"/><rect x="0" y="974" width="1920" height="6" fill="#122475"/>'), back.slice(-160));
});

test('the seed shuffles the shelves and nothing else', () => {
  for (const scene of ['store', 'waiting'] as const) {
    const a = layers(scene, 0, 5), b = layers(scene, 0, 6);
    assert.notEqual(a.back, b.back);
    assert.notDeepEqual(elements(scene, 'tag', 0, 5).map(({x}) => x), elements(scene, 'tag', 0, 6).map(({x}) => x));
    const names = (svg: string) => svg.replaceAll(/cs-corner-store-\w+-\d+-\d+/g, 'id');
    assert.equal(names(a.front), names(b.front));
    layers(scene, 0, 7);
    assert.equal(layers(scene, 0, 5).back, a.back, 'the same seed gives the same shop');
  }
});

test('the giants stand where they were approved, in front of the shelves and of what moves', () => {
  const store = layers('store'), waiting = layers('waiting');
  assert.ok(has(store.front, 74, 1150, 7, 2.75), 'the store can');
  assert.ok(has(store.front, 1716, 1292, -4, 1.85), 'the store bowl');
  // Each over a flat blue shadow.
  for (const [x, y, angle, scale] of [[94, 1164, 7, 2.75], [1736, 1306, -4, 1.85]]) {
    const shadow = store.front.split(`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">`)[1]!.split('<g transform="translate(')[0]!;
    assert.deepEqual([...new Set(shadow.match(/#[0-9A-F]{6}/gi))], ['#1D37A6']);
  }
  // The can's contour is drawn again a little to the right, over the red that misses it.
  assert.ok(store.front.includes('<g transform="translate(74 1150) rotate(7) scale(2.75)"><path d="M55 -194q10 6 8 16v158q0 12 -10 18" fill="none" stroke="#1D37A6"'));
  // The chopsticks stand in the bowl, with one wave of noodles in front of their ends.
  const order = ['translate(1716 1292)', 'M1838 900L1932 612', 'M1882 906L1978 640', 'M1812 906q30 -28'].map((part) => store.front.indexOf(part));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `bowl, chopsticks, noodles: ${order}`);
  assert.ok(has(waiting.front, 250, 1130, -3, 1.86), 'the waiting bowl');
  assert.ok(has(waiting.front, 1690, 1216, 9, 4.35), 'the waiting can');
  for (const {back, moving} of [store, waiting]) assert.ok(placed(back + moving).every(({scale}) => scale <= 1.8), 'a giant is only in front');
  assert.ok(store.back.includes('d="M-10 822h1940v18h-1940z"') && !store.front.includes('M-10 822'));
});

test('the contour of the register\'s lid is over its dots', () => {
  const lid = [...layers('waiting').back.matchAll(/<path d="M584 868H1332L1376 930V938H540V930z" fill="([^"]+)" stroke="([^"]+)" stroke-width="(\d+)"/g)];
  assert.deepEqual(lid.map(([, fill, stroke, width]) => [fill, stroke, width]).at(-1), ['none', '#1D37A6', '8']);
  assert.equal(lid.length, 2);
});

test('the shop as sold: the yellow wall, seed 21, the store, and each still layer on its own compositor layer', () => {
  const props = cornerStoreLoopSchema.parse({});
  assert.deepEqual([props.backgroundColor, props.seed, props.scene], ['#FFC631', 21, 'store']);
  const markup = renderToStaticMarkup(CornerStoreLoopFrame({props, frame: 0, durationInFrames: FRAMES}));
  assert.match(markup, /^<div style="[^"]*background(-color)?:#FFC631/);
  assert.deepEqual([...markup.matchAll(/<svg [^>]*>/g)].map(([tag]) => tag.includes('will-change:transform')), [true, false, true]);
  assert.equal(markup.match(/will-change:transform/g)!.length, 2);
});

test('the frame draws the back, then what moves, then the front', () => {
  for (const scene of ['store', 'waiting'] as const) {
    const markup = renderToStaticMarkup(CornerStoreLoopFrame({props: propsOf(scene), frame: 90, durationInFrames: FRAMES}));
    const {back, moving, front} = layers(scene, 90), at = [back, moving, front].map((svg) => markup.indexOf(`>${svg}</svg>`));
    assert.ok(at[0]! > 0 && at[0]! < at[1]! && at[1]! < at[2]!, scene);
    assert.equal(markup.match(/<svg /g)!.length, 3);
    assert.equal(markup.match(/position:absolute/g)!.length >= 3, true);
  }
});

test('the still layers are mounted once: same component, key and text on every frame', () => {
  type Layer = ReactElement<{svg?: string}> & {type: {$$typeof?: symbol} | string};
  const parts = (scene: Scene, frame: number) =>
    (CornerStoreLoopFrame({props: propsOf(scene), frame, durationInFrames: FRAMES}) as ReactElement<{children: Layer[]}>).props.children;
  for (const scene of ['store', 'waiting'] as const) {
    const a = parts(scene, 3), b = parts(scene, 4);
    assert.deepEqual(a.map(({key}) => key), ['back', '3', 'front']);
    assert.deepEqual(b.map(({key}) => key), ['back', '4', 'front']);
    for (const i of [0, 2]) {
      assert.equal(a[i]!.type, b[i]!.type);
      assert.equal((a[i]!.type as {$$typeof?: symbol}).$$typeof, Symbol.for('react.memo'));
      assert.equal(a[i]!.props.svg, b[i]!.props.svg);
    }
    // Nearly all the dots are in the layers that stand still.
    const dots = (svg: string) => svg.match(/h\.01/g)?.length ?? 0, {back, moving, front} = layers(scene, 4);
    assert.ok(dots(moving) * 6 < dots(back) + dots(front), `${scene}: ${dots(moving)} dots are drawn again on each frame`);
  }
});

/** The moving group of the belt: how far it is, and what it carries. */
const belt = (frame: number) => {
  const {moving} = layers('store', frame), [, x, body] = /<g transform="translate\((-?[\d.]+) 0\)">(.*)<\/g>$/s.exec(moving)!;
  // The group closes only at the end, so everything after its opening moves by the same x.
  let depth = 1;
  for (const [tag] of body!.matchAll(/<\/?g[ >]/g)) {
    depth += tag.startsWith('</') ? -1 : 1;
    assert.ok(depth > 0, 'the belt is one group');
  }
  return {x: Number(x), body: body!, products: placed(body!).filter(({x: at, y}) => y > 1020 && y < 1045 && at > -700)};
};

test('the belt runs to the right at 44 px/s, products and checks together, at the same speed over the seam', () => {
  assert.equal(belt(0).x, 0);
  near(belt(60).x, 44, 1e-3, 'after one second,');
  near(belt(719).x, 528 - 44 / 60, 1e-3, 'on the last frame,');
  for (const frame of [1, 100, 359, 719, 720]) {
    const step = one('store', 'belt', 'x', frame) - one('store', 'belt', 'x', frame - 1);
    near(((step % 528) + 528) % 528, 44 / 60, 1e-6, `frame ${frame}: a step of`);
  }
  const {body, products} = belt(300);
  assert.equal(body, belt(0).body);
  assert.match(body, /M-528 1036h2464v44h-2464z/);
  // One period to the right the products are the same, so the seam is a step like any other.
  const key = ({x, y, angle, scale}: Placed) => [x, y, angle, scale].join(' '), all = new Set(products.map(key));
  const visible = products.filter(({x}) => x > -100 && x < 2020);
  assert.ok(visible.length >= 38, `${visible.length} products on the belt`);
  for (const it of visible) assert.ok(all.has(key({...it, x: it.x - 528})), `${key(it)} has a copy one period back`);
  // The checks repeat every 44 px, 12 times a period.
  const checks = [...body.matchAll(/M(-?[\d.]+) 1036\.00h22\.00v22\.00/g)].map(([, x]) => Number(x));
  assert.deepEqual(checks.slice(0, 2), [-506, -462]);
  assert.ok(checks.includes(-506 + 528) && Math.max(...checks) >= 1920 - 44);
});

test('no two alike stand together on the belt', () => {
  const row = belt(0).products.filter(({x}) => x > 0 && x < 528).sort((a, b) => a.x - b.x).map(({x, y, angle, scale}) => [x, y, angle, scale]);
  assert.deepEqual(row, [
    // Each with its flat shadow, 9 px to the right and 6 px down.
    [28, 1034, -8, 0.8], [37, 1040, -8, 0.8], [98, 1026, -3, 0.95], [107, 1032, -3, 0.95], [234, 1026, 2, 0.8], [243, 1032, 2, 0.8],
    [370, 1028, 0, 0.92], [379, 1034, 0, 0.92], [492, 1026, 0, 0.74], [501, 1032, 0, 0.74],
  ]);
  // The candies are in front of all the others: a neighbour would cut their wrappers.
  const candies = belt(0).products.map(({y, scale}) => scale === 0.8 && y >= 1034);
  assert.ok(candies.includes(true) && candies.lastIndexOf(false) < candies.indexOf(true));
});

test('the price tags swing 4 degrees about their own top, each at its own time by the seed', () => {
  const swing = (seed: number, frame: number) => elements('store', 'tag', frame, seed).map(({angle}) => Number(angle));
  const max = Array(swing(21, 0).length).fill(0) as number[];
  for (let frame = 0; frame < 240; frame += 4) swing(21, frame).forEach((angle, i) => { max[i] = Math.max(max[i]!, Math.abs(angle)); });
  max.forEach((angle) => near(angle, 4, 0.05, 'the widest swing,'));
  // Three swings a loop.
  swing(21, 240).forEach((angle, i) => near(angle, swing(21, 0)[i]!, 1e-9));
  assert.ok(Math.abs(swing(21, 120)[0]! - swing(21, 0)[0]!) > 1);
  // The first three at the start and half a second later, by the approved seed.
  for (const [frame, angles] of [[0, [1.6508, 1.3069, 3.9128]], [30, [-1.409, -1.7491, 2.1796]]] as const) {
    angles.forEach((angle, i) => near(swing(21, frame)[i]!, angle, 1e-3, `tag ${i} at frame ${frame},`));
  }
  assert.ok(new Set(swing(21, 0).map((angle) => angle.toFixed(3))).size > 30, 'the tags do not swing together');
  assert.notDeepEqual(swing(5, 0).slice(0, 5), swing(6, 0).slice(0, 5));
  // Drawn as the scene says, about the point where each one hangs, over its board.
  const {moving} = layers('store', 30), drawn = [...moving.matchAll(/<g transform="rotate\((-?[\d.]+) (-?[\d.]+) (-?[\d.]+)\)"><path d="M(-?[\d.]+) (\d+)h56v24h-56z"/g)];
  const tags = elements('store', 'tag', 30);
  assert.equal(drawn.length, tags.length);
  drawn.forEach(([, angle, x, y, left, top], i) => {
    near(Number(angle), Number(tags[i]!.angle));
    near(Number(x), Number(left) + 28);
    assert.equal(y, top);
    assert.ok([265, 545, 825].includes(Number(y)));
  });
});

test('the receipt starts 14 px below its highest, comes up in three feeds and goes back', () => {
  for (const [frame, y] of [[0, 14], [40, 14 - 14 / 3], [70, 14 - 28 / 3], [108, 0], [130, 0], [239, 14], [240, 14], [348, 0]] as const) {
    near(one('waiting', 'paper', 'y', frame), y, 1e-3, `frame ${frame},`);
  }
  assert.match(layers('waiting', 0).moving, /<g transform="translate\(0 14\)"><path d="M632 930V150/);
  assert.match(layers('waiting', 108).moving, /<g transform="translate\(0 0\)"><path d="M632 930V150/);
  // The sheet and its contour go on 14 px inside the slot, which ends at 916.
  assert.match(layers('waiting', 0).moving, /<path d="M0 0h1920v916h-1920z"\/>/);
  assert.equal(layers('waiting', 0).moving.match(/d="M632 930V150[^"]*V930"/g)!.length, 1);
});

test('nothing stands behind the torn edge of the receipt, whatever the seed', () => {
  /** Scale on this shelf and half the width of each product tall enough to pass the edge at its lowest. */
  const TALL: Readonly<Record<string, number>> = {'0.696': 38, '0.864': 62, '1.032': 51, '0.96': 73};
  let tall = 0;
  for (const seed of [33, ...Array.from({length: 20}, (_, i) => i)]) {
    for (const {x, y, scale} of placed(layers('waiting', 0, seed).back)) {
      const half = TALL[String(Number(scale.toFixed(3)))];
      if (y !== 366 || !half) continue;
      tall += 1;
      assert.ok(x + half <= 634 || x - half >= 1294, `seed ${seed}: a product at x ${x} shows over the receipt`);
    }
  }
  assert.ok(tall > 70, `${tall} tall products beside the receipt`);
});

test('the perforations run whole periods of 19 px, one way', () => {
  const offset = (frame: number) => Number(/stroke-dasharray="5 14" stroke-dashoffset="(-?[\d.]+)"/.exec(layers('waiting', frame).moving)![1]);
  // 30 periods in 12 s: 47.5 px/s.
  assert.equal(offset(0), 0);
  near(offset(12), -9.5);
  near(offset(719), -(19 - 47.5 / 60));
  assert.match(layers('waiting').moving, /M676 452H1252M676 776H1252/);
});

test('the seal turns once a loop, clockwise, and its bolt stays upright', () => {
  near(one('waiting', 'seal', 'angle', 60), 30, 1e-9);
  for (const frame of [1, 360, 719, 720]) {
    const step = one('waiting', 'seal', 'angle', frame) - one('waiting', 'seal', 'angle', frame - 1);
    near(((step % 360) + 360) % 360, 0.5, 1e-9, `frame ${frame}: a step of`);
  }
  const {moving} = layers('waiting', 60);
  assert.ok(has(moving, 1338, 166, 40, 1), 'the star');
  assert.ok(has(moving, 1348, 176, 40, 1), 'its shadow');
  assert.ok(has(moving, 1338, 166, 10, 1), 'the bolt');
});

test('the four lights of the register blink one after the other', () => {
  const levels = (frame: number) => elements('waiting', 'light', frame).map(({opacity}) => Number(opacity.toFixed(3)));
  assert.deepEqual(levels(15), [1, 0.5, 0, 0.5]);
  assert.deepEqual(levels(30), [0.5, 1, 0.5, 0]);
  assert.deepEqual(elements('waiting', 'light').map(({x}) => x), [1193, 1227, 1261, 1295]);
  const drawn = [...layers('waiting', 15).moving.matchAll(/fill="#6FE07E" opacity="([\d.]+)"/g)].map(([, level]) => Number(level));
  assert.deepEqual(drawn, [1, 0.5, 0, 0.5]);
});

test('the awning of the waiting screen: 19 scallops from edge to edge, only the valance sways', () => {
  const {back, moving} = layers('waiting', 0), later = layers('waiting', 60).moving;
  const hems = (svg: string) => [...svg.matchAll(/<g transform="matrix\(1 0 (-?[\d.]+) ([\d.]+) /g)].map(([, shear, height]) => [Number(shear), Number(height)] as const);
  assert.equal(hems(moving).length, 19);
  assert.deepEqual(hems(moving)[0], [0, 1]);
  near(hems(later)[0]![0], 3 / 72, 1e-5, 'a quarter of a sway later, the first hem leans 3 px right;');
  assert.ok(moving.includes('<path d="M-20 44H1940" fill="none" stroke="#1D37A6" stroke-width="8.399999999999999"'));
  // The roof is cut by the top of the screen, leaning a quarter of a scallop, with no line along its edge.
  assert.match(back, /<path d="M5\.78\d* -20L-20 44h103\.15/);
  assert.ok(!back.includes('-20H'));
});

test('no text, blend, filter or image; clip ids are unique and all of them exist', () => {
  for (const scene of ['store', 'waiting'] as const) {
    const {back, moving, front} = layers(scene, 77), svg = back + moving + front;
    assert.doesNotMatch(svg, /<text|mix-blend|filter|<image|NaN|undefined|Infinity/);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id!), known = new Set(ids);
    assert.equal(known.size, ids.length);
    for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(known.has(id!), id);
  }
});

test('frame N is frame 0 again, drawn the same', () => {
  for (const scene of ['store', 'waiting'] as const) {
    for (const seconds of [0.4, 7.3, 12]) {
      const props = {...propsOf(scene), durationSeconds: seconds}, frames = Math.round(seconds * 60);
      assert.equal(getCornerStoreLayers(props, frames, frames).moving, getCornerStoreLayers(props, 0, frames).moving, `${scene}, ${seconds} s`);
      assert.notEqual(getCornerStoreLayers(props, frames - 1, frames).moving, getCornerStoreLayers(props, 0, frames).moving);
    }
  }
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-background.json', import.meta.url));

test('the drawings are the approved ones', () => {
  const current: Record<string, string> = {};
  for (const scene of ['store', 'waiting'] as const) {
    for (const frame of [0, 100]) {
      for (const [layer, svg] of Object.entries(layers(scene, frame))) {
        if (frame === 0 || layer === 'moving') current[`${scene} ${layer} ${frame}`] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
      }
    }
  }
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'tests/__snapshots__/corner-store-background.json is missing');
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string>;
  assert.deepEqual(Object.keys(baseline), Object.keys(current));
  assert.deepEqual(Object.keys(current).filter((name) => baseline[name] !== current[name]), [], 'drawings that differ from tests/__snapshots__/corner-store-background.json. '
    + 'If the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-background.test.ts');
});
