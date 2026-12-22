import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreChatFrame} from '../src/overlays/corner-store/CornerStoreChat';
import {
  PAPER_FEED, cornerStoreChatSchema, getCornerStoreChatLayout, getCornerStoreChatMotion, receiptGeometry,
} from '../src/overlays/corner-store/layout-chat';
import {nudgeAt, type Clock} from '../src/overlays/corner-store/motion';
import {pathLength} from '../src/overlays/corner-store/parts';
import {receiptAt} from '../src/overlays/corner-store/receipt';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {inkOf} from './helpers/ink';

/**
 * The Corner Store's receipt: rules with the approved numbers written out, and one hash per size in
 * tests/__snapshots__/corner-store-chat.json. An intended change of drawing regenerates it:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-chat.test.ts
 */

/** 12 s at 60 fps, the pack's loop, at a time in seconds. */
const at = (seconds: number): Clock => ({frame: Math.round(seconds * 60), frames: 720, seconds: 12});
/** The paper all the way out: between the third feed and the way back. */
const FED = at(1.8);
const SIZES = sizesForKind('chat').map((size) => ({
  id: size.id, width: size.width, height: size.height, bleed: size.bleed, grid: size.id.startsWith('layout'),
}));
const draw = (id: string, clock = at(0), ornaments = true) => {
  const size = SIZES.find((one) => one.id === id)!;
  return receiptAt({width: size.width, height: size.height, ornaments, grid: size.grid}, clock);
};
/** A dot is drawn as a line of almost no length: one point is enough to place it. */
const points = (markup: string) => inkOf(markup.replaceAll('h.01', ''));
/** Every dot is clipped by an outline that is drawn as well, so a drawing reaches as far without them. */
const withoutDots = (markup: string) => markup.replace(/<path d="[^"]*h\.01"[^>]*\/>/g, '');
/** The points of the elements whose text matches; clip shapes, which carry no fill, stay. */
const inkWith = (markup: string, pattern: RegExp) =>
  points(markup.replace(/<(?:path|circle|ellipse|rect)[^>]*\/>/g, (element) => (!/ fill=/.test(element) || pattern.test(element) ? element : '')));
const span = (ink: readonly {x: number; y: number; half: number}[]) => ({
  left: Math.min(...ink.map((p) => p.x - p.half)), top: Math.min(...ink.map((p) => p.y - p.half)),
  right: Math.max(...ink.map((p) => p.x + p.half)), bottom: Math.max(...ink.map((p) => p.y + p.half)),
});
const near = (value: number, expected: number, error = 0.01, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);
const count = (text: string, part: string) => text.split(part).length - 1;

const RULE = /stroke-dasharray="3 9"/, BARS = /fill="#122475" stroke="none"/, DOTS = /stroke="#F1CB88"/;
const SHEET = /fill="#FFF4D9" stroke="none"/, CONTOUR = /fill="none" stroke="#1D37A6" stroke-width="5"/;
const LIP = /fill="none" stroke="#122475" stroke-width="5"/, SHADOW = /fill="#E09E12" stroke="none"/;
const elementOf = (markup: string, pattern: RegExp) => markup.match(/<path [^>]*\/>/g)!.filter((element) => pattern.test(element));

test('corner store receipt: the register, the bar code and the teeth follow the approved measures', () => {
  // register height, bar code top and height, dashed rule, whole teeth
  const expected: Record<string, [number, number, number, number, number]> = {
    'chat-compact': [52, 406, 34, 388, 19], 'chat-standard': [52, 518, 42, 500, 22], 'chat-tall': [64, 706, 54, 688, 22],
    'chat-column': [64, 922, 54, 904, 24], 'chat-vertical': [54, 555, 45, 537, 54], 'layout-chat': [55, 561, 45, 543, 19],
    'layout-chat-tall': [64, 896, 54, 878, 19], 'layout-chat-lg': [60, 620, 50, 602, 19],
  };
  assert.deepEqual(SIZES.map((size) => size.id).sort(), Object.keys(expected).sort());
  for (const {id, width, height} of SIZES) {
    const [register, codeTop, codeHeight, rule, teeth] = expected[id]!, markup = draw(id, at(0), false);
    const shell = span(inkWith(markup, /fill="none" stroke="#1D37A6" stroke-width="6"/));
    assert.deepEqual(shell, {left: -6, top: 0, right: width + 6, bottom: register}, `${id}: register`);
    const bars = span(inkWith(markup, BARS));
    assert.deepEqual([bars.top, bars.bottom], [codeTop, codeTop + codeHeight], `${id}: bar code`);
    near((bars.left + bars.right) / 2, width / 2, 5, `${id}: the bar code's middle`);
    assert.deepEqual([...new Set(inkWith(markup, RULE).map((p) => p.y))], [rule], `${id}: rule`);
    const contour = elementOf(markup, CONTOUR)[0]!, steps = [...contour.matchAll(/l(-?[\d.]+) (-?[\d.]+)/g)].map((step) => [Number(step[1]), Number(step[2])]);
    assert.equal(steps.length, 2 * teeth, `${id}: teeth`);
    assert.ok(steps.every(([, y], i) => y === (i % 2 ? -14 : 14)), `${id}: 14 px deep`);
    near(steps[0]![0]! * 2 * teeth, 28 - width, 1e-6, `${id}: the teeth fill the paper's width,`);
    near(span(inkWith(markup, SHEET)).bottom, height - 4, 0.01, `${id}: the tips`);
  }
});

test('corner store receipt: the text area has the approved margins', () => {
  // 14 px from the paper's left edge, 22 from its right, 18 under the register, 12 over the rule.
  const text = (id: string) => receiptGeometry(getSize(id)).text;
  assert.deepEqual(text('chat-compact'), {x: 28, y: 70, width: 296, height: 306});
  assert.deepEqual(text('chat-vertical'), {x: 28, y: 72, width: 896, height: 453});
  assert.deepEqual(text('layout-chat-lg'), {x: 28, y: 78, width: 300, height: 512});
});

test('corner store receipt: nothing is drawn over the text area, at rest, on the way or fed', () => {
  for (const {id, width, height} of SIZES) {
    const {x, y, width: w, height: h} = receiptGeometry({width, height}).text;
    for (const clock of [at(0), at(0.95), FED, at(3)]) {
      // Read without the clips: more ink than what shows, each point with its whole width.
      const inside = points(draw(id, clock).replace(/ clip-path="[^"]*"/g, '')).filter((p) => p.x + p.half > x && p.x - p.half < x + w && p.y + p.half > y && p.y - p.half < y + h);
      assert.deepEqual(inside, [], `${id} at frame ${clock.frame}`);
    }
  }
});

test('corner store receipt: the paper comes 14 px out with its print, its torn edge and its shadow', () => {
  assert.equal(PAPER_FEED, 14);
  assert.equal(nudgeAt(FED), PAPER_FEED);
  for (const id of ['chat-standard', 'layout-chat-lg', 'chat-vertical']) {
    const rest = draw(id, at(0), false), fed = draw(id, FED, false);
    for (const [name, pattern] of Object.entries({RULE, BARS, SHEET, CONTOUR, SHADOW})) {
      near(span(inkWith(fed, pattern)).bottom - span(inkWith(rest, pattern)).bottom, 14, 0.01, `${id}: ${name}`);
    }
    // The dots down the right edge are printed on the paper.
    const text = receiptGeometry(SIZES.find((size) => size.id === id)!).text;
    const edgeTop = (markup: string) => Math.min(...inkWith(markup, DOTS).filter((p) => p.y > text.y - 4).map((p) => p.y));
    near(edgeTop(fed) - edgeTop(rest), 14, 0.11, `${id}: edge dots`);
    // On the way: held after the first feed, and just into the way back. Played backwards it would be 2.70 and 12.92.
    for (const [seconds, out] of [[0.65, 4.67], [2.5, 12.71]] as const) {
      near(span(inkWith(draw(id, at(seconds), false), SHEET)).bottom - span(inkWith(rest, SHEET)).bottom, out, 0.05, `${id} at ${seconds} s:`);
    }
  }
});

test('corner store receipt: the slot, its lip and its shade stay still, and so do the register and the loose pieces', () => {
  for (const {id, width, height} of SIZES) {
    const rest = draw(id), fed = draw(id, FED), {text} = receiptGeometry({width, height});
    const shade = (markup: string) => inkWith(markup, DOTS).filter((p) => p.y < text.y - 4 && p.x < text.x + text.width)
      .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).sort();
    assert.ok(shade(rest).length > 100, `${id}: the slot casts a shade`);
    assert.deepEqual(shade(fed), shade(rest), `${id}: shade`);
    const lip = `<path d="M11 31H${width - 11}" fill="none" stroke="#122475" stroke-width="5"`;
    assert.equal(count(rest, lip), 1, `${id}: lip`);
    assert.equal(rest.split(lip)[1], fed.split(lip)[1], `${id}: the lip and what is over it`);
    const still = (markup: string) => markup.split('<clipPath id="cs-receipt').slice(0, 2).join('').replace(/stroke-dashoffset="[^"]*"/, '').replace(/ opacity="[^"]*"/g, '');
    assert.equal(still(rest), still(fed), `${id}: register`);
  }
});

test('corner store receipt: the paper comes from inside the slot, over it and under its lip', () => {
  for (const {id} of SIZES) {
    const markup = draw(id, FED, false), sheet = elementOf(markup, SHEET)[0]!, contour = elementOf(markup, CONTOUR)[0]!;
    // Both still start behind the lip with the paper 14 px out.
    assert.ok(Number(sheet.match(/ d="M14 (-?[\d.]+)h/)![1]) + 14 <= 31, `${id}: sheet`);
    assert.ok(Math.max(Number(contour.match(/ d="M[\d.]+ (-?[\d.]+)V/)![1]), Number(contour.match(/V(-?[\d.]+)" fill/)![1])) + 14 <= 31, `${id}: contour`);
    assert.ok(span(inkWith(markup, SHEET)).top >= 31 && span(inkWith(markup, CONTOUR)).top >= 31, `${id}: nothing over the slot's lip`);
    const windows = [...markup.matchAll(/<clipPath id="[^"]+"><path d="M-20 (\d+)h/g)].map((match) => Number(match[1]));
    assert.deepEqual(windows, [31, 38], `${id}: the paper shows from the lip down, its shadow from 7 px lower`);
    const order = [elementOf(markup, /fill="#122475" stroke="#1D37A6" stroke-width="5"/)[0]!, sheet, elementOf(markup, RULE)[0]!, contour, elementOf(markup, LIP)[0]!]
      .map((element) => markup.indexOf(element));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `${id}: slot, sheet, print, contour, lip`);
    assert.ok(order.every((place) => place > 0));
  }
});

test('corner store receipt: the shadows fall 9 px right, the register\'s 9 down and the paper\'s 7', () => {
  const shadows = elementOf(draw('chat-standard', at(0), false), SHADOW).map((element) => element.match(/transform="([^"]+)"/)![1]);
  assert.deepEqual(shadows, ['translate(9 9)', 'translate(9 7)']);
});

test('corner store receipt: an orange at the foot, a candy only off the grid, and neither in the plain version', () => {
  const orange = (markup: string, scale: number, x: number, y: number) => {
    assert.equal(count(markup, `rotate(8) scale(${scale})`), 2, 'the orange and its shadow');
    // Its middle: the 56-unit radius of the drawing, turned by 8 degrees about it.
    const [, bx, by] = [...markup.matchAll(/translate\(([\d.-]+) ([\d.-]+)\) rotate\(8\)/g)].at(-1)!.map(Number), turn = (8 * Math.PI) / 180;
    near(bx! + Math.sin(turn) * 56 * scale, x);
    near(by! - Math.cos(turn) * 56 * scale, y);
  };
  orange(draw('chat-standard'), 0.46, 378, 580);
  orange(draw('layout-chat-lg'), 0.46, 342, 690);
  orange(draw('chat-vertical'), 0.62, 938, 620);
  for (const {id, grid, width} of SIZES) {
    const markup = draw(id), candies = [...markup.matchAll(/translate\(([\d.-]+) ([\d.-]+)\) rotate\(-6\) scale\(0\.6\)/g)];
    assert.equal(candies.length, grid ? 0 : 1, `${id}: candy`);
    if (candies[0]) {
      const turn = (-6 * Math.PI) / 180;
      near(Number(candies[0][1]) + Math.sin(turn) * 13.2, width > 700 ? 90 : 58);
      near(Number(candies[0][2]) - Math.cos(turn) * 13.2, -12);
    }
    assert.doesNotMatch(draw(id, at(0), false), /rotate\((8|-6)\)/, `${id}: plain`);
  }
});

test('corner store receipt: the drawing stays inside the reach the layout declares, with the paper fed too', () => {
  for (const {id, width, height} of SIZES) {
    for (const ornaments of ['store', 'none'] as const) {
      const props = cornerStoreChatSchema.parse({...sizeProps(getSize(id)), ornaments}), {outset} = getCornerStoreChatLayout(props);
      for (const clock of [at(0), FED]) {
        const {left, top, right, bottom} = span(points(withoutDots(draw(id, clock, ornaments === 'store'))));
        const reach = Math.max(-left, -top, right - width, bottom - height);
        assert.ok(reach <= outset + 1e-6 && outset <= props.bleed, `${id} ${ornaments} at ${clock.frame}: drawn ${reach}, declared ${outset}`);
      }
    }
  }
});

test('corner store receipt: the line runs clockwise round the register at the speed the entry reports', () => {
  const line = (clock: Clock) => draw('chat-standard', clock).match(/<path d="([^"]+)" fill="none" stroke="#3350C0" stroke-width="6"[^>]*pathLength="(\d+)" [^>]*stroke-dashoffset="([^"]+)"/)!;
  const [, outline, length] = line(at(0));
  assert.equal(Number(length) % 48, 0);
  const perSecond = (-Number(line(at(0.5))[3]) - -Number(line(at(0))[3])) * 2;
  const {strokeSpeed} = getCornerStoreChatMotion(cornerStoreChatSchema.parse({}));
  near((perSecond * pathLength(outline!)) / Number(length), strokeSpeed, 0.05);
  assert.equal(strokeSpeed, 49.1);
  assert.equal(getCornerStoreChatMotion(cornerStoreChatSchema.parse({durationSeconds: 0.4})).strokeSpeed, 122.7);
});

test('corner store receipt: the two lights take turns, once a second, and frame 0 has the yellow one on', () => {
  const levels = (clock: Clock) => [...draw('chat-standard', clock).matchAll(/ opacity="([\d.]+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(levels(at(0)), [1, 0]);
  assert.deepEqual(levels(at(0.5)), [0, 1]);
  assert.deepEqual(levels(at(1)), [1, 0]);
  const [yellow, green] = [...draw('chat-standard').matchAll(/<circle cx="(\d+)" cy="12.5" r="2.4\d*" fill="([^"]+)"/g)].map((match) => [match[1], match[2]]);
  assert.deepEqual([yellow, green], [['376', '#FFC631'], ['390', '#6FE07E']]);
});

test('corner store receipt: frame N is frame 0 and nothing jumps at the seam, at any duration', () => {
  for (const seconds of [0.4, 5, 7.3, 12]) {
    const frames = Math.round(seconds * 60), draw = (frame: number) =>
      receiptAt({width: 400, height: 600, ornaments: true, grid: false}, {frame, frames, seconds});
    assert.equal(draw(frames), draw(0), `${seconds} s`);
    const offset = (frame: number) => -Number(draw(frame).match(/stroke-dashoffset="([^"]+)"/)![1]);
    const step = (frame: number) => (offset(frame + 1) - offset(frame) + 48) % 48;
    near(step(frames - 1), step(0), 2e-4, `${seconds} s: the line's step`);
    near(step(frames - 1), step(5), 2e-4, `${seconds} s: the line's step`);
    const feed = (frame: number) => nudgeAt({frame, frames, seconds});
    near(feed(frames - 1), feed(0), 1e-9, `${seconds} s: the paper rests at the seam`);
  }
});

test('corner store chat: the composition puts the receipt in the box, flat and without lettering', () => {
  const props = cornerStoreChatSchema.parse({}), still = (extra: object, frame = 0) =>
    renderToStaticMarkup(createElement(CornerStoreChatFrame, {props: {...props, ...extra}, frame, durationInFrames: 720}));
  assert.ok(still({}).includes(`<g transform="translate(32 32)">${draw('chat-standard')}</g>`));
  assert.ok(still({ornaments: 'none'}).includes(draw('chat-standard', at(0), false)));
  assert.ok(still({}, 108).includes(draw('chat-standard', FED)));
  assert.equal(count(still({ornamentOpenSides: ['right', 'bottom']}), 'rotate(-6)'), 0, 'the grid has no candy');
  assert.doesNotMatch(still({}), /NaN|undefined|Infinity|<text|<image|<filter|filter=|blend/);
});

test('corner store chat: the drawing remounts every frame, so a render tab rasters it whole', () => {
  const canvas = CornerStoreChatFrame({props: cornerStoreChatSchema.parse({}), frame: 7, durationInFrames: 720});
  assert.equal(canvas.key, '7');
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-chat.json', import.meta.url));
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

test('corner store receipt: every size draws as approved', () => {
  const current = Object.fromEntries(SIZES.flatMap(({id}) => [
    [id, hash(draw(id))], [`${id} plain`, hash(draw(id, at(0), false))], [`${id} fed`, hash(draw(id, FED))],
  ]));
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'missing tests/__snapshots__/corner-store-chat.json: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-chat.test.ts');
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string>;
  assert.deepEqual(current, baseline, 'if the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-chat.test.ts');
});
