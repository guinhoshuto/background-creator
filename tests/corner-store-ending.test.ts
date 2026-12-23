import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreLoopFrame, cornerStoreLoopSchema} from '../src/backgrounds/CornerStoreLoop';
import {ENDING_TEXT} from '../src/backgrounds/corner-store/ending';
import {getCornerStoreLayers, getCornerStoreScene} from '../src/backgrounds/corner-store/scene';
import {paintedOn} from './helpers/text-area';

/**
 * The ending screen of the Corner Store background: rules with the approved numbers written out, and one
 * hash per layer in tests/__snapshots__/corner-store-ending.json. An intended change of drawing regenerates
 * it, and its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-ending.test.ts
 */

/** The loop as sold: 12 s at 60 fps. */
const FRAMES = 720;
const propsOf = (seed = 17) => cornerStoreLoopSchema.parse({scene: 'ending', seed});
const layers = (frame = 0, seed?: number) => getCornerStoreLayers(propsOf(seed), frame, FRAMES);
const elements = (type: string, frame = 0, seed?: number) =>
  getCornerStoreScene(propsOf(seed), frame, FRAMES).filter((element) => element.type === type);
const one = (type: string, key: string, frame: number) => Number(elements(type, frame)[0]![key]);
const near = (value: number, expected: number, error = 1e-3, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);
const count = (svg: string, part: string) => svg.split(part).length - 1;

const SHEET = 'M516 152h888a8 8 0 0 1 8 8v450a8 8 0 0 1 -8 8h-888a8 8 0 0 1 -8 -8v-450a8 8 0 0 1 8 -8z';
const SHEET_FILL = `<path d="${SHEET}" fill="#FFF4D9" stroke="#1D37A6" stroke-width="8"`;
const HANDLE = '<path d="M912 640h96a12 12 0 0 1 12 12v2a12 12 0 0 1 -12 12h-96a12 12 0 0 1 -12 -12v-2a12 12 0 0 1 12 -12z" fill="#FFF4D9"';
const BAR = 'M256 630h1408a8 8 0 0 1 8 8v30a8 8 0 0 1 -8 8h-1408a8 8 0 0 1 -8 -8v-30a8 8 0 0 1 8 -8z';

test('the shutter ends at 676, two thirds down, with a line every 34 px up to the awning', () => {
  const {back} = layers();
  assert.equal(count(back, `<path d="${BAR}" fill="#E4391B" stroke="#1D37A6" stroke-width="7"`), 1);
  assert.ok(back.includes('<rect x="256" y="110" width="1408" height="520" fill="#CFE3F2"/>'));
  const lines = [...back.matchAll(/<path d="M256 (\d+)H1664" fill="none" stroke="#1D37A6" stroke-width="4.5"/g)].map(([, y]) => Number(y));
  assert.deepEqual(lines, [630, 596, 562, 528, 494, 460, 426, 392, 358, 324, 290, 256, 222, 188, 154, 120]);
});

test('the shutter runs in two rails 52 px wide, each with its shade on the wall', () => {
  const {back} = layers();
  for (const [x, groove] of [[204, 244], [1664, 1676]] as const) {
    assert.equal(count(back, `<path d="M${x} 90h52v856h-52z" fill="#FFF4D9" stroke="#1D37A6" stroke-width="7"`), 1, `the rail at ${x}`);
    assert.equal(count(back, `<path d="M${x + 16} 100h52v840h-52z" fill="#C47C06"`), 1, `the shade of the rail at ${x}`);
    assert.equal(count(back, `<path d="M${groove} 100V950" fill="none" stroke="#122475" stroke-width="9"`), 1, `the groove at ${groove}`);
  }
});

/** The rows of slots as drawn: the left edge of each slot, the row's top and its colour. */
const slots = (frame: number) => [...layers(frame).moving.matchAll(/<path d="((?:M[\d.]+ [\d.]+h24a7 7[^z]*z)+)" fill="([^"]+)" stroke="#1D37A6" stroke-width="4"/g)]
  .map(([, d, fill]) => {
    const each = [...d!.matchAll(/M([\d.]+) ([\d.]+)h24a7/g)];
    return {xs: each.map(([, x]) => Number(x) - 7), y: Number(each[0]![2]), rgb: fill!.match(/\d+/g)!.slice(0, 3).map(Number)};
  });

test('seven slats have slots, every other one, and none is drawn where the notice hides it', () => {
  const rows = slots(0);
  assert.deepEqual(rows.map(({y}) => y), [164, 232, 300, 368, 436, 504, 572]);
  // The notice and its shadow go from 504 to 1430: the slots at 477 and 1405 show in part.
  for (const {xs} of rows) assert.deepEqual(xs, [303, 361, 419, 477, 1405, 1463, 1521, 1579]);
});

test('a shade goes down the slots, slat by slat, every 4 seconds; the loop starts with all of them lit', () => {
  const lights = (frame: number) => elements('slots', frame).map(({light}) => Number(Number(light).toFixed(3)));
  assert.deepEqual(lights(0), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(lights(24), [0.5, 0.994, 1, 1, 1, 1, 1]);
  assert.deepEqual(lights(120), [1, 1, 0.655, 0.054, 0.206, 0.854, 1]);
  // Each slat is at its darkest 0.36 s after the one above.
  for (let row = 0; row < 7; row++) {
    const darkest = Array.from({length: 241}, (_, i) => Number(elements('slots', i)[row]!.light));
    const at = darkest.indexOf(Math.min(...darkest));
    assert.ok(Math.abs(at - (48 + 21.6 * row)) <= 1, `slat ${row} is darkest at frame ${at}`);
    assert.ok(Math.min(...darkest) < 0.01);
  }
  assert.deepEqual(lights(240 + 120), lights(120));
  assert.notDeepEqual(lights(240 - 60), lights(60));
  // Drawn as the scene says, from full yellow to one flat amber.
  assert.deepEqual(slots(0).map(({rgb}) => rgb), Array(7).fill([255, 198, 49]));
  assert.deepEqual(slots(48)[0]!.rgb, [217, 134, 8]);
  assert.deepEqual(slots(24)[0]!.rgb, [236, 166, 29]);
});

test('the ring hangs from the bar and swings 5 degrees to each side in 4 seconds, at rest at the start', () => {
  for (const [frame, angle] of [[0, 0], [20, 2.5], [60, 5], [120, 0], [180, -5], [240, 0], [300, 5]] as const) near(one('ring', 'angle', frame), angle, 1e-9, `frame ${frame}:`);
  for (const [frame, angle] of [[0, '0'], [60, '5'], [180, '-5']] as const) {
    assert.ok(layers(frame).moving.includes(`<g transform="translate(960 668) rotate(${angle}) scale(1)"><path d="M0 0v84" fill="none" stroke="#1D37A6" stroke-width="13"`), `frame ${frame}`);
  }
  const {moving} = layers();
  // The cord ends where the ring starts, and the handle is over the pivot.
  assert.equal(count(moving, '<circle cx="0" cy="108" r="24" fill="none"'), 2);
  assert.ok(moving.indexOf('translate(960 668)') < moving.indexOf(HANDLE));
});

test('the rays behind the sign grow by 6% every other second, in a step, never on the seam', () => {
  const size = (frame: number) => one('rays', 'scale', frame);
  for (const [frame, scale] of [[0, 1], [29, 1], [30, 1.06], [89, 1.06], [90, 1], [149, 1], [150, 1.06], [690, 1], [719, 1]] as const) assert.equal(size(frame), scale, `frame ${frame}`);
  assert.equal(Array.from({length: FRAMES}, (_, i) => size(i) !== size(i + 1)).filter(Boolean).length, 12);
  const star = 'd="M196.0 0.0L133.9 23.6';
  assert.ok(layers(0).moving.includes(`<g transform="translate(1822 330) rotate(0) scale(1)"><path ${star}`));
  assert.ok(layers(30).moving.includes(`<g transform="translate(1822 330) rotate(0) scale(1.06)"><path ${star}`));
  // Only on the wall: from the shade of the rail to the edge of the screen.
  const [, id] = /<g clip-path="url\(#([^)]+)\)"><g transform="translate\(1822 330\)/.exec(layers().moving)!;
  assert.ok(layers().moving.includes(`<clipPath id="${id}"><path d="M1732 0h188v1080h-188z"/></clipPath>`));
});

test('the awning has 15 scallops from edge to edge and only its valance sways', () => {
  const hems = (frame: number) => [...layers(frame).moving.matchAll(/<g transform="matrix\(1 0 (-?[\d.]+) ([\d.]+) /g)].map(([, shear, height]) => [Number(shear), Number(height)] as const);
  assert.equal(hems(0).length, 15);
  assert.deepEqual(hems(0)[0], [0, 1]);
  near(hems(60)[0]![0], 3 / 80, 1e-5, 'a quarter of a sway later, the first hem leans 3 px right;');
  near(hems(120)[0]![1], 0.91, 1e-5);
  const {back, moving} = layers();
  assert.ok(moving.endsWith('<path d="M-20 46H1940" fill="none" stroke="#1D37A6" stroke-width="8.399999999999999" stroke-linejoin="round" stroke-linecap="round" />'));
  // The roof is cut by the top of the screen, leaning a quarter of a scallop.
  assert.match(back, /<path d="M12\.66\d* -20L-20 46h130\.66/);
});

test('the notice and its four strips of tape are where they were approved', () => {
  const {moving} = layers();
  assert.equal(count(moving, SHEET_FILL), 1);
  assert.equal(count(moving, `<path d="${SHEET}" fill="none" stroke="#1D37A6" stroke-width="8"`), 1);
  assert.match(moving, new RegExp(`<path d="M256 0h1408v627h-1408z"/></clipPath><g [^>]+><path d="${SHEET}" fill="#8FB6D9"[^>]+transform="translate\\(18 14\\)"`));
  const strips = [...moving.matchAll(/<g transform="translate\((\d+) (\d+)\) rotate\((-?\d+)\) scale\(1\)"><path d="M(-\d+) -20H/g)].map((found) => found.slice(1).map(Number));
  assert.deepEqual(strips, [[522, 166, -42, -60], [1398, 166, 42, -60], [492, 554, -6, -42], [1428, 554, 6, -42]]);
});

test('the light leaves under the shutter over the dark pavement', () => {
  const {back} = layers(), spill = 'M486 964L1434 964L1514 1080L406 1080z';
  assert.ok(back.includes('<rect x="0" y="940" width="1920" height="140" fill="#1D37A6"/>'));
  assert.equal(count(back, `<path d="${spill}" fill="#FFC631"`), 1);
  assert.equal(count(back, `<path d="${spill}"/></clipPath>`), 1);
  assert.ok(back.endsWith('<path d="M-10 940H1930v24H-10z" fill="#FFF4D9" stroke="#1D37A6" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" />'));
});

test('the crates, the broom and the bucket stand where they were approved, each over a flat blue shadow', () => {
  const {front} = layers();
  const at = [...front.matchAll(/<g transform="translate\((-?[\d.]+) (-?[\d.]+)\) rotate\((-?[\d.]+)\) scale\((1\.\d+)\)">/g)].map((found) => found.slice(1).map(Number));
  assert.deepEqual(at, [
    [208, 1068, 0, 1.12], [190, 1056, 0, 1.12], [214, 888, -1.5, 1.12], [196, 876, -1.5, 1.12],
    [1862, 1070, -7, 1.02], [1846, 1058, -7, 1.02], [1682, 1076, 0, 1.12], [1664, 1064, 0, 1.12],
  ]);
  for (const [x, y] of [[208, 1068], [214, 888], [1862, 1070], [1682, 1076]]) {
    const shadow = front.split(`<g transform="translate(${x} ${y})`)[1]!.split('<g transform="translate(1')[0]!;
    assert.deepEqual([...new Set(shadow.match(/#[0-9A-F]{6}/gi))], ['#1D37A6'], `the shadow at ${x}`);
  }
  // The upper crate's shadow stops at the lower crate; four oranges stand in it, behind its front.
  assert.match(front, /<path d="M0 0h1920v874h-1920z"\/><\/clipPath><g [^>]+><g transform="translate\(214 888\)/);
  const load = front.split('translate(196 876)')[1]!;
  const order = ['M-150 -164h300', ...[-104, -36, 34, 104].map((x) => `translate(${x} -138)`), 'M-160 -150h320'].map((part) => load.indexOf(part));
  assert.ok(order.every((where, i) => where > (order[i - 1] ?? -1)), `oranges in the crate: ${order}`);
});

test('the sign is lit, over its shade, and hangs from two cords that come down from behind the awning', () => {
  const {moving, front} = layers();
  for (const x of [1782, 1862]) {
    assert.equal(count(moving, `<path d="M${x} 60v168" fill="none" stroke="#1D37A6" stroke-width="13"`), 1);
    assert.equal(count(moving, `<path d="M${x} 60v168" fill="none" stroke="#FFF4D9" stroke-width="4"`), 1);
  }
  assert.match(front, /<path d="M1766 240h140[^"]*" fill="#C47C06"/);
  assert.match(front, /<path d="M1752 226h140[^"]*" fill="#FFF4D9" stroke="#1D37A6" stroke-width="8"/);
  assert.match(front, /<path d="M1758 242h128[^"]*" fill="#1D37A6"/);
  assert.ok(front.includes('<g transform="translate(1822 326) rotate(0) scale(1)">'));
});

test('everything is drawn in the approved order', () => {
  const {back, moving, front} = layers(), all = back + moving + front;
  const order = {
    wall: '<rect x="0" y="0" width="1920" height="1080" fill="#EFAC1E"/>', goods: 'M1230 918h440v30h-440z', shutter: BAR, rail: 'M1664 90h52v856h-52z',
    pavement: 'M486 964L', rays: 'M196.0 0.0L', slots: 'M310 164h24', shade: 'transform="translate(18 14)"', notice: SHEET_FILL,
    tape: 'translate(522 166)', ring: 'translate(960 668)', handle: HANDLE, cords: 'M1782 60v168', awning: '<g transform="matrix(',
    sign: 'translate(1822 326)', lower: 'translate(190 1056)', upper: 'translate(196 876)', broom: 'translate(1846 1058)', bucket: 'translate(1664 1064)',
  };
  const at = Object.entries(order).map(([name, part]) => [name, all.indexOf(part)] as const);
  at.forEach(([name, where], i) => assert.ok(where > (at[i - 1]?.[1] ?? -1), `${name} is out of order`));
});

test('the seed picks the goods and their price tags, and nothing else', () => {
  const a = layers(0, 5), b = layers(0, 6);
  assert.notEqual(a.back, b.back);
  assert.notDeepEqual(elements('tag', 0, 5).map(({x}) => x), elements('tag', 0, 6).map(({x}) => x));
  const names = (svg: string) => svg.replaceAll(/cs-corner-store-ending-\d+-\d+/g, 'id');
  assert.equal(names(a.front), names(b.front));
  assert.equal(names(a.moving), names(b.moving));
  layers(0, 7);
  assert.equal(layers(0, 5).back, a.back, 'the same seed gives the same shop');
  // Every tag of the scene is drawn, hanging from the board at 752 or the one at 914.
  const tags = elements('tag');
  assert.ok(tags.length > 8);
  assert.equal(layers().back.match(/ \d+h56v2[68]h-56z"/g)!.length, tags.length);
  for (const {x, y} of tags) {
    assert.ok([755, 917].includes(Number(y)));
    assert.ok(layers().back.includes(`<path d="M${Number(x) - 28} ${y}h56v`), `the tag at ${x}`);
  }
});

test('the cooler holds drinks only', () => {
  const cooler = layers().back.split('fill="#F7FBFD"')[1]!.split('M1236 550v420')[0]!;
  const bodies = [...cooler.matchAll(/<g transform="translate\([\d.]+ (?:770|918)\) rotate\([^)]+\) scale\([^)]+\)"><path d="([^"]+)"/g)].map(([, d]) => d!);
  assert.ok(bodies.length >= 10, `${bodies.length} drinks`);
  // The can, the bottle and the juice, whose straw is drawn first.
  for (const d of bodies) assert.ok(['M-62 -178', 'M-18 -300', 'M10 -150l'].some((start) => d.startsWith(start)), d);
});

// ---- the text area

/** Every shape of an SVG text that paints on the text area. */
const onText = (svg: string) => paintedOn({x: 542, y: 184, width: 836, height: 408}, svg);

test('nothing is drawn on the text area of the notice, on any frame', () => {
  assert.deepEqual(ENDING_TEXT, {x: 542, y: 184, width: 836, height: 408});
  // The reader sees what does paint there: the notice over its shadow, a line across it, a dot on it, a rect turned into it.
  assert.equal(onText(layers().moving.split(SHEET_FILL)[0]! + SHEET_FILL + '/>').length, 2);
  assert.equal(onText('<path d="M0 400H1920" fill="none" stroke="#000000" stroke-width="1"/>').length, 1);
  assert.equal(onText('<path d="M1370 300h.01" fill="none" stroke="#000000" stroke-width="3"/>').length, 1);
  assert.equal(onText('<g transform="translate(540 100) rotate(45)"><rect x="0" y="0" width="200" height="10" fill="#000000"/></g>').length, 1);
  assert.equal(onText('<path d="M0 180H1920" fill="none" stroke="#000000" stroke-width="7"/>').length, 0);
  for (let i = 0; i < 24; i++) {
    const {moving} = layers(i * 30 + 7), [before, after] = moving.split(SHEET_FILL);
    assert.ok(before && after);
    assert.deepEqual(onText(after.slice(after.indexOf('/>') + 2)), [], `frame ${i * 30 + 7}`);
  }
  assert.deepEqual(onText(layers().front), []);
});

// ---- the layers

test('what stands still is the same text on every frame, and what moves is light', () => {
  const first = layers(3);
  for (const frame of [4, 61, 200]) {
    const {back, front} = layers(frame);
    assert.equal(back, first.back);
    assert.equal(front, first.front);
  }
  for (let frame = 0; frame < FRAMES; frame += 40) {
    const {moving} = layers(frame);
    assert.ok(moving.length < 150 * 1024, `${moving.length} characters on frame ${frame}`);
    // No product, at any of the shelves' scales.
    assert.doesNotMatch(moving, /scale\(0\.\d+\)/);
  }
  const markup = renderToStaticMarkup(CornerStoreLoopFrame({props: propsOf(), frame: 90, durationInFrames: FRAMES}));
  const {back, moving, front} = layers(90), at = [back, moving, front].map((svg) => markup.indexOf(`>${svg}</svg>`));
  assert.ok(at[0]! > 0 && at[0]! < at[1]! && at[1]! < at[2]!);
});

test('no text, blend, filter or image; clip ids are unique and all of them exist', () => {
  const {back, moving, front} = layers(77), svg = back + moving + front;
  assert.doesNotMatch(svg, /<text|mix-blend|filter|<image|NaN|undefined|Infinity/);
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id!), known = new Set(ids);
  assert.equal(known.size, ids.length);
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(known.has(id!), id);
});

test('frame N is frame 0 again, drawn the same', () => {
  for (const seconds of [0.4, 7.3, 12]) {
    const props = {...propsOf(), durationSeconds: seconds}, frames = Math.round(seconds * 60);
    assert.equal(getCornerStoreLayers(props, frames, frames).moving, getCornerStoreLayers(props, 0, frames).moving, `${seconds} s`);
    assert.notEqual(getCornerStoreLayers(props, frames - 1, frames).moving, getCornerStoreLayers(props, 0, frames).moving);
  }
});

test('a loop twice as long moves at the same speed', () => {
  const long = {...propsOf(), durationSeconds: 24};
  // The rays only tell the two speeds apart on 40 and 100: on 60 both have them grown.
  for (const frame of [40, 60, 100]) assert.equal(getCornerStoreLayers(long, frame, 2 * FRAMES).moving, layers(frame).moving, `frame ${frame}`);
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-ending.json', import.meta.url));

test('the drawings are the approved ones', () => {
  const current: Record<string, string> = {};
  for (const frame of [0, 100]) {
    for (const [layer, svg] of Object.entries(layers(frame))) {
      if (frame === 0 || layer === 'moving') current[`${layer} ${frame}`] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
    }
  }
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'tests/__snapshots__/corner-store-ending.json is missing');
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string>;
  assert.deepEqual(Object.keys(baseline), Object.keys(current));
  assert.deepEqual(Object.keys(current).filter((name) => baseline[name] !== current[name]), [], 'drawings that differ from tests/__snapshots__/corner-store-ending.json. '
    + 'If the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-ending.test.ts');
});
