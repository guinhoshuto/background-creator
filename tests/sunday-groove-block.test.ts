import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SundayGrooveBlockFrame} from '../src/overlays/sunday-groove/SundayGrooveBlock';
import {ALERT_LOOK, alertAt, alertPosed, alertSlide} from '../src/overlays/sunday-groove/alert';
import {cardAt} from '../src/overlays/sunday-groove/card';
import {alertGeometry, alertThread, blockPiece, blockText, labelGeometry, ringPath, sleeveGeometry} from '../src/overlays/sunday-groove/geometry-block';
import {frameSides, sundayGrooveFrameSchema} from '../src/overlays/sunday-groove/layout-frame';
import {colorOf, contrast, inkOf as inkColor, recordBlack, shadeOf, tidy} from '../src/overlays/sunday-groove/ink';
import {labelAt} from '../src/overlays/sunday-groove/label';
import {
  alertSides, blockSides, blockTone, getSundayGrooveBlockLayout, getSundayGrooveBlockMotion, sundayGrooveBlockSchema,
} from '../src/overlays/sunday-groove/layout-block';
import {alertAt as poseAt, type Clock} from '../src/overlays/sunday-groove/motion';
import {SCHEMES, TONES, TONE_TINT, type Scheme, type Tone} from '../src/overlays/sunday-groove/palette';
import {recordReach} from '../src/overlays/sunday-groove/parts';
import type {SundayGrooveBlockProps} from '../src/overlays/sunday-groove/schema';
import {longSleeveAt, paperTextColor, sleeveAt, toneTextColor} from '../src/overlays/sunday-groove/sleeve';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';
import {inkOf} from './helpers/ink';

/**
 * The Sunday Groove text boxes and the alert: rules with the approved numbers written out, and one hash per size, tone and pose in
 * tests/__snapshots__/sunday-groove-block.json. An intended change of drawing regenerates it:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-block.test.ts
 */

/** 12 s at 60 fps, the pack's loop, at a time in seconds; the alert's file lasts 5 s. */
const at = (seconds: number): Clock => ({frame: Math.round(seconds * 60), frames: 720, seconds: 12});
const alertClock = (frame: number): Clock => ({frame, frames: 300, seconds: 5});
const TIMES = [0, 1.45, 3.1, 7.7, 11.6];
const OT: Scheme = 'orange-teal';
const named = (id: string, more: object = {}) => sundayGrooveBlockSchema.parse({...sizeProps(getSize(id)), ...more});
const drawn = (props: SundayGrooveBlockProps, clock: Clock) =>
  ({sleeve: sleeveAt, card: cardAt, label: labelAt})[blockPiece(props)]({...props, tone: blockTone(props)}, clock);
/** Every dot is inside an outline that is drawn as well, but for those at the foot of a sleeve, which may lie under the text. */
const points = (markup: string) => inkOf(markup.replace(/<path d="[^"]*h\.01"[^>]*\/>/g, ''));
type Area = {x: number; y: number; width: number; height: number};
/** What lies on an area, but for what is under the box or the paper: the flat shadow, and the light on a record, whose wedges meet in the middle. */
const within = (markup: string, {x, y, width, height}: Area) =>
  points(markup.replace(/<path [^>]*(?:transform="translate\([68] (?:7|10)\)"|fill="#FFFFFF"[^>]*)\/>/g, '')).filter((p) => {
    const off = Math.hypot(Math.max(x - p.x, p.x - x - width, 0), Math.max(y - p.y, p.y - y - height, 0));
    return off === 0 || off < p.half;
  });
const reachOf = (markup: string, {width, height}: {width: number; height: number}) => {
  const ink = points(markup);
  return {
    left: -Math.min(...ink.map((p) => p.x - p.half)), top: -Math.min(...ink.map((p) => p.y - p.half)),
    right: Math.max(...ink.map((p) => p.x + p.half)) - width, bottom: Math.max(...ink.map((p) => p.y + p.half)) - height,
  };
};
const inReach = (markup: string, box: {width: number; height: number}, sides: Record<'left' | 'top' | 'right' | 'bottom', number>, message: string) => {
  const reach = reachOf(markup, box);
  for (const side of ['left', 'top', 'right', 'bottom'] as const) assert.ok(reach[side] <= sides[side] + 0.01, `${message}: ${side} ${reach[side]} past ${sides[side]}`);
};
const sleeve = (tone: Tone, clock = at(0), height = 160) => longSleeveAt({scheme: OT, tone, width: 1000, height}, clock);
const circles = (markup: string) => [...markup.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)" fill="([^"]+)"/g)]
  .map(([, x, y, r, fill]) => ({x: Number(x), y: Number(y), r: Number(r), fill: fill!}));
/** Fills of a flower's four rings, in the order they are drawn. */
const rings = (markup: string) => [...markup.matchAll(/<path d="M[^"]*A[^"]*z" fill="(#[0-9A-F]{6})" stroke="#33170C"/g)].map(([, fill]) => fill);
const SLEEVES = ['label-sm', 'label', 'lower-third', 'title', 'layout-bar', 'twitch-panel'];

test('sunday groove sleeves: the record is drawn first, and the sleeve and its shadow go over it', () => {
  for (const id of SLEEVES.slice(0, 5)) {
    const props = named(id), tone = blockTone(props), {sleeve: body, record} = sleeveGeometry(props, tone), all = drawn(props, at(1));
    const alone = longSleeveAt({scheme: OT, tone, width: body.width, height: props.height, hasRecord: true}, at(1));
    assert.ok(all.endsWith(alone) && all.length > alone.length, id);
    assert.ok(all.startsWith(`<g transform="translate(${record!.x} ${record!.y})`), id);
    assert.equal(drawn(named(id, {ornaments: 'none'}), at(1)), longSleeveAt({scheme: OT, tone, width: props.width, height: props.height}, at(1)), `${id} plain`);
  }
  // Half a second turns a record by 90 degrees; each tone's label starts at its own angle.
  const turn = (tone: Tone, seconds: number) => Number(sleeveAt({...named('layout-bar'), tone}, at(seconds)).match(/<g transform="rotate\(([\d.]+)\)">/)![1]);
  assert.deepEqual([turn('cool', 0), turn('main', 0), turn('warm', 0), turn('main', 0.5)], [0, 40, 80, 130]);
});

test('sunday groove sleeves: cool has arcs, main rays and a flower, warm a big flower, each in its own colour', () => {
  for (const tone of TONES) assert.ok(sleeve(tone).includes(`fill="${colorOf(OT, TONE_TINT[tone])}" stroke="#33170C" stroke-width="7"`), tone);
  const arcs = circles(sleeve('cool')).slice(0, 4);
  assert.deepEqual(arcs.map(({x, y, r, fill}) => [x, y, r, fill]), [
    [1008, 166, 163.2, '#FBE6BE'], [1008, 166, 125.13, '#E2611F'], [1008, 166, 87.05, '#F1AE2B'], [1008, 166, 48.98, '#FBE6BE'],
  ]);
  // One set of three bands per loop: in two seconds, half a band outwards.
  assert.equal(circles(sleeve('cool', at(2)))[1]!.r, 144.16);
  const main = sleeve('main');
  assert.equal(main.match(/<path d="M0 0L[^"]*z" fill="#FBE6BE"/g)!.length, 14);
  assert.match(main, /translate\(961\.6 80\) rotate\(0\)/);
  assert.match(sleeve('main', at(3)), /translate\(961\.6 80\) rotate\(12\.8571\)/, 'half a ray and its gap in a quarter of the loop');
  assert.deepEqual(rings(main).slice(-4), ['#1E8C86', '#FBE6BE', '#E2611F', '#F1AE2B']);
  assert.match(main, /translate\(953\.6 80\) rotate\(0\)/);
  assert.match(sleeve('main', at(6)), /translate\(953\.6 80\) rotate\(-22\.5\)/, 'the flower turns against the rays');
  const warm = sleeve('warm');
  assert.deepEqual(rings(warm).slice(-4), ['#E2611F', '#FBE6BE', '#A93A12', '#FBE6BE']);
  assert.match(warm, /translate\(974\.4 112\) rotate\(10\)/);
  assert.match(sleeve('warm', at(6)), /translate\(974\.4 112\) rotate\(32\.5\)/);
  assert.equal(circles(sleeve('cool', at(0), 64)).length, 0, 'the small label has no art');
});

test('sunday groove sleeves: the dots cover the lowest 22%, in the shade of the sleeve, and grow towards the foot', () => {
  for (const tone of TONES) {
    const foot = [...sleeve(tone).matchAll(new RegExp(`<path d="([^"]*h\\.01)" fill="none" stroke="${shadeOf(OT, TONE_TINT[tone])}" stroke-linecap="round" stroke-width="([\\d.]+)"`, 'g'))].slice(-3);
    const bands = foot.map(([, d, size]) => ({size: Number(size), ys: [...d!.matchAll(/M[-\d.]+ ([-\d.]+)h/g)].map(([, y]) => Number(y))}));
    assert.deepEqual(bands.map(({size}) => size), [4.2, 3.3, 2.4], tone);
    assert.ok(Math.min(...bands.flatMap(({ys}) => ys)) >= 124.7 && Math.max(...bands.flatMap(({ys}) => ys)) <= 160, tone);
    assert.ok(Math.min(...bands[0]!.ys) > Math.max(...bands[1]!.ys) && Math.min(...bands[1]!.ys) > Math.max(...bands[2]!.ys), `${tone}: the biggest at the foot`);
  }
});

test('sunday groove sleeves: the dots run only on the plain small label, where nothing else moves: 12 meshes to the right per loop', () => {
  const foot = (seconds: number, clock = at(seconds)) => drawn(named('label-sm', {ornaments: 'none'}), clock).match(/<g transform="translate\(([\d.]+) 0\)">((?:<path d="[^"]*h\.01"[^>]*\/>){3})<\/g><\/g>/)!;
  assert.deepEqual([0, 0.25, 0.75, 1, 1.5].map((seconds) => Number(foot(seconds)[1])), [0, 2.8284, 8.4853, 0, 5.6569], 'a mesh of 11.3 px per second');
  assert.equal(Number(foot(0, {frame: 15, frames: 300, seconds: 5})[1]), 2.8284, 'at the same speed in a loop of 5 s');
  assert.equal(foot(0)[2], foot(0.5)[2]);
  // From a mesh before the sleeve to its end: no gap opens on the left as the dots move.
  for (const [, d] of foot(0)[2]!.matchAll(/d="([^"]+)"/g)) {
    const xs = [...d!.matchAll(/M([-\d.]+) /g)].map(([, x]) => Number(x));
    assert.ok(Math.min(...xs) <= -5 && Math.max(...xs) >= 320 - 11.4, `${Math.min(...xs)} ${Math.max(...xs)}`);
  }
  for (const {id} of sizesForKind('block')) {
    for (const ornaments of ['groove', 'none']) {
      if (id === 'label-sm' && ornaments === 'none') continue;
      assert.doesNotMatch(drawn(named(id, {ornaments}), at(1.25)), /<g transform="translate\([\d.]+ 0\)">/, `${id} ${ornaments}`);
    }
  }
});

test('sunday groove blocks: something moves in every size, and a light runs on nothing but a plain round box\'s ring', () => {
  for (const {id} of sizesForKind('block')) {
    for (const ornaments of ['groove', 'none']) {
      const props = named(id, {ornaments}), markup = drawn(props, at(0.3));
      assert.notEqual(markup, drawn(props, at(0)), `${id} ${ornaments}`);
      assert.equal(markup.match(/dasharray/g)?.length ?? 0, props.shape === 'circle' && ornaments === 'none' ? 1 : 0, `${id} ${ornaments}`);
    }
  }
  const light = (tone: Tone, clock = at(0)) => labelAt({...named('circle', {ornaments: 'none'}), tone}, clock).match(/<path d="([^"]+)" fill="none" stroke="(#[0-9A-F]{6})" stroke-width="([\d.]+)"[^>]*dashoffset="(-?[\d.]+)"/)!.slice(1);
  // The middle of the ring, half its width, in its own colour, lighter.
  assert.deepEqual(TONES.map((tone) => light(tone).slice(0, 3)), ['#F3C0A5', '#A5D1CF', '#F9DFAA'].map((color) => [ringPath({width: 320}), color, '4']));
  const reach = points(`<path d="${light('main')[0]}" fill="none" stroke="#000000" stroke-width="4"/>`).map((p) => Math.hypot(p.x - 160, p.y - 160));
  assert.ok(Math.min(...reach) > 113 && Math.max(...reach) < 113.2);
  assert.ok(Number(light('main', at(0.5))[3]) < -30, 'it runs');
});

test('sunday groove cards: a big rainbow at the bottom right, a small one at the top left, led by the tone', () => {
  const props = named('card'), bands = (tone: Tone) => circles(cardAt({...props, tone}, at(0)));
  const from = (x: number, tone: Tone = 'main') => bands(tone).filter((one) => one.x === x && one.y === (x ? 360 : 0)).map(({r, fill}) => [r, fill]);
  assert.deepEqual(from(640).slice(0, 4), [[119, '#E2611F'], [93.62, '#F1AE2B'], [68.23, '#1E8C86'], [42.85, '#FBE6BE']]);
  assert.deepEqual(from(0).filter(([r]) => Number(r) > 25).slice(0, 3), [[74, '#1E8C86'], [53.09, '#F1AE2B'], [32.18, '#E2611F']]);
  // Every band of both, and the flower's rings after its cream edge, by tone.
  assert.deepEqual(TONES.map((tone) => from(640, tone).slice(0, 4).map(([, fill]) => fill)),
    [['#E2611F', '#F1AE2B', '#1E8C86', '#FBE6BE'], ['#1E8C86', '#F1AE2B', '#E2611F', '#FBE6BE'], ['#F1AE2B', '#E2611F', '#1E8C86', '#FBE6BE']]);
  assert.deepEqual(TONES.map((tone) => from(0, tone).slice(0, 3).map(([, fill]) => fill)),
    [['#1E8C86', '#F1AE2B', '#E2611F'], ['#E2611F', '#F1AE2B', '#1E8C86'], ['#1E8C86', '#E2611F', '#F1AE2B']]);
  for (const tone of TONES) assert.deepEqual(rings(cardAt({...props, tone}, at(0))).slice(-5), ['#FBE6BE', '#F1AE2B', '#FBE6BE', '#E2611F', '#1E8C86']);
  assert.notEqual(cardAt({...props, tone: 'main'}, at(1)), cardAt({...props, tone: 'main'}, at(0)));
});

test('sunday groove round labels: cream paper at 0.66 of the record, in a ring of the tone, over the grooves', () => {
  const props = named('circle'), {label} = labelGeometry(props);
  assert.equal(label, 105.6);
  for (const tone of TONES) {
    const all = circles(labelAt({...props, tone, ornaments: 'none'}, at(0)));
    assert.deepEqual(all.at(-1), {x: 0, y: 0, r: 105.6, fill: '#FBE6BE'}, 'the paper is on top');
    assert.equal(all[0]!.fill, recordBlack(OT));
    assert.ok(all.slice(1, -2).length >= 3 && all.slice(1, -2).every(({r}) => r > 117), 'the grooves stay off the ring');
    assert.deepEqual(rings(labelAt({...props, tone}, at(0))).slice(-5), {
      main: ['#FBE6BE', '#E2611F', '#FBE6BE', '#F1AE2B', '#1E8C86'], cool: ['#FBE6BE', '#1E8C86', '#FBE6BE', '#F1AE2B', '#E2611F'],
      warm: ['#FBE6BE', '#F1AE2B', '#FBE6BE', '#E2611F', '#1E8C86'],
    }[tone], tone);
    assert.match(labelAt({...props, tone}, at(0)), new RegExp(`r="113.1" fill="none" stroke="${colorOf(OT, TONE_TINT[tone])}" stroke-width="8"`));
  }
});

test('sunday groove blocks: nothing lies on the text area but the dots of the foot, at any size, tone, frame or option', () => {
  for (const {id} of sizesForKind('block')) {
    for (const tone of TONES) {
      for (const ornaments of ['groove', 'none']) {
        if (ornaments === 'groove' && id === 'twitch-panel') continue;
        const props = named(id, {tone, ornaments}), text = blockText(props, tone), disc = blockPiece(props) === 'sleeve' ? sleeveGeometry(props, tone).record : null;
        if (disc) assert.ok(disc.x - recordReach(disc.radius) > text.x + text.width - props.height, id);
        for (const seconds of TIMES) {
          const all = drawn(props, at(seconds)), body: string = disc ? longSleeveAt({scheme: OT, tone, width: sleeveGeometry(props, tone).sleeve.width, height: props.height}, at(seconds)) : all;
          assert.deepEqual(within(body, text).slice(0, 2), [], `${id} ${tone} ${ornaments} at ${seconds} s`);
        }
      }
    }
  }
});

test('sunday groove blocks: the drawing stays in the reach the file is told, and the flat panel in its box', () => {
  for (const {id} of sizesForKind('block')) {
    for (const ornaments of ['groove', 'none']) {
      const props = named(id, {ornaments});
      for (const seconds of TIMES.slice(0, 2)) inReach(drawn(props, at(seconds)), props, blockSides(props), `${id} ${ornaments}`);
    }
  }
  assert.deepEqual(blockSides(named('twitch-panel')), {left: 0, top: 0, right: 0, bottom: 0});
});

test('sunday groove text: cream or ink reads on every tone of every scheme, dots included, at 3:1 or more', () => {
  const picked = Object.fromEntries(SCHEMES.map((scheme) => [scheme, TONES.map((tone) => (toneTextColor(scheme, tone) === inkColor(scheme) ? 'ink' : 'cream'))]));
  assert.deepEqual(picked, {'orange-teal': ['ink', 'cream', 'ink'], 'green-mustard': ['ink', 'cream', 'ink'], 'tomato-pink': ['cream', 'cream', 'ink']});
  for (const scheme of SCHEMES) {
    for (const tone of TONES) {
      for (const ground of [colorOf(scheme, TONE_TINT[tone]), shadeOf(scheme, TONE_TINT[tone])]) {
        assert.ok(contrast(toneTextColor(scheme, tone), ground) >= 3, `${scheme} ${tone} on ${ground}`);
      }
    }
    assert.ok(contrast(paperTextColor(scheme), colorOf(scheme, 1)) >= 7, scheme);
  }
});

test('sunday groove boxes: no drawing module reaches React, zod or remotion, so a widget can bundle them', () => {
  const seen = new Set<string>(), outside = new Set<string>();
  const follow = (file: URL) => {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)(?! type)[^;]*? from '([^']+)'/gm)) {
      if (from!.startsWith('.')) follow([`${from}.ts`, `${from}/index.ts`].map((path) => new URL(path, file)).find((url) => existsSync(url))!);
      else outside.add(from!);
    }
  };
  for (const name of ['back-cover', 'sleeve', 'card', 'label', 'alert', 'sticker', 'geometry-chat', 'geometry-block']) follow(new URL(`../src/overlays/sunday-groove/${name}.ts`, import.meta.url));
  assert.ok(seen.size > 10);
  assert.deepEqual([...outside], []);
});

// ---- the alert

const bar = {scheme: OT, tone: 'main', width: 456, height: 112} as const, third = {scheme: OT, tone: 'main', width: 1200, height: 160} as const;
/** Which of the three parts a markup draws, in order. */
const parts = (markup: string) => [...markup.matchAll(/id="cs-sunday-(banner|square)|fill="(#[0-9A-F]{6})" stroke="#33170C" stroke-width="[\d.]+"\/><circle cx="0" cy="0" r="[\d.]+" fill="none"/g)].map(([, name]) => name ?? 'record');

test('sunday groove alert: the sleeve pops in, the record comes out, the banner opens, and they leave the other way', () => {
  const seen = (seconds: number) => parts(alertAt(bar, alertClock(Math.round(seconds * 60))));
  assert.deepEqual([0, 0.1, 0.3, 0.6, 1, 2.5, 4.3, 4.5, 4.7, 4.9].map(seen), [
    [], [], ['square'], ['record', 'square'], ['banner', 'record', 'square'], ['banner', 'record', 'square'], ['banner', 'record', 'square'],
    ['record', 'square'], ['square'], [],
  ]);
  for (const frame of [0, 299, 300]) assert.equal(alertAt(bar, alertClock(frame)), '', `frame ${frame} is empty`);
  // The pop goes 7% past the size and the sleeve rests at 4 degrees to the left.
  const pop = Math.max(...Array.from({length: 40}, (_, i) => poseAt(alertClock(i + 8))?.sleeve ?? 0));
  assert.ok(pop > 1.07 && pop < 1.071, String(pop));
  assert.match(alertAt(bar, alertClock(150)), new RegExp(`translate\\(56 56\\) rotate\\(${Number(poseAt(alertClock(150))!.tilt.toFixed(4))}\\) scale\\(1\\)`));
});

test('sunday groove alert: the banner opens from behind the record, and the record from behind the sleeve', () => {
  for (const props of [bar, third]) {
    const {banner, record, sleeve: square} = alertGeometry(props), end = banner.x + banner.width;
    const right = (pose: {record: number; banner: number}) => { const {shift} = alertSlide(props, pose); return end + shift; };
    assert.equal(right({record: 1, banner: 1}), end);
    assert.equal(right({record: 1, banner: 0}), record.to + banner.closed);
    assert.equal(alertSlide(props, {record: 0, banner: 0}).x, square.x, 'the record starts behind the middle of the sleeve');
    let last = 0, shrunk = 0, popped = 0;
    for (let frame = 0; frame < 300; frame++) {
      const pose = poseAt(alertClock(frame));
      if (!pose || !pose.record) continue;
      const {x} = alertSlide(props, pose), disc = recordReach(record.radius);
      if (pose.banner > 0) { assert.ok(right(pose) >= x, `frame ${frame}`); last = frame; }
      // The record never shows round a sleeve that shrinks: on the left it stays inside the sleeve, at the scale it is drawn with.
      const [, turn, drawnScale] = alertPosed(props, pose, alertClock(frame))
        .match(new RegExp(`<g transform="translate\\(${tidy(x)} ${record.y}\\) rotate\\((\\S+)\\) scale\\((\\S+)\\)">`))!, scale = Number(drawnScale);
      assert.equal(turn, '0');
      assert.equal(scale, tidy(Math.min(1, pose.sleeve)), `frame ${frame}: the record shrinks with the sleeve and never pops past its size`);
      assert.ok(x - disc * scale >= square.x - (square.side / 2) * pose.sleeve, `frame ${frame}: the record shows left of the sleeve`);
      if (scale < 1) shrunk++;
      if (pose.sleeve > 1) popped++;
    }
    assert.ok(last > 250);
    assert.ok(shrunk > 5 && popped > 5, `${shrunk} frames with the record in a smaller sleeve, ${popped} in one that pops`);
    // Closed, no point of the banner shows out of the record.
    const closed = alertPosed(props, {sleeve: 1, record: 1, banner: 1e-9, tilt: -4, recordAngle: 0}, alertClock(60));
    const only = closed.slice(0, closed.indexOf(`<g transform="translate(${record.to} ${record.y})`));
    const loose = points(only).filter((p) => Math.hypot(p.x - record.to, p.y - record.y) + p.half > recordReach(record.radius));
    assert.ok(only.includes('cs-sunday-banner') && points(only).length > 20);
    assert.deepEqual(loose.slice(0, 2), []);
  }
});

test('sunday groove alert: at rest nothing lies on the banner\'s text area, in any tone', () => {
  for (const {width, height} of [bar, third]) {
    for (const tone of TONES) {
      const {text} = alertGeometry({width, height});
      // From the last part to arrive to the first to leave.
      for (const frame of [84, 120, 171, 240]) assert.deepEqual(within(alertAt({scheme: OT, tone, width, height}, alertClock(frame)), text).slice(0, 2), [], `${width} ${tone} ${frame}`);
    }
  }
  assert.deepEqual([alertGeometry(bar).text, alertGeometry(third).text], [{x: 202, y: 26, width: 232, height: 60}, {x: 317, y: 38, width: 861, height: 84}]);
});

test('sunday groove alert: every frame stays in the reach the file is told', () => {
  for (const props of [bar, third]) for (let frame = 6; frame < 300; frame += frame < 90 || frame > 240 ? 3 : 24) {
    const markup = alertAt(props, alertClock(frame));
    if (markup) inReach(markup, props, alertSides(props), `${props.width} at frame ${frame}`);
  }
});

test('sunday groove alert: on the stream grid it never touches the frame of the game over it, the pop included', () => {
  const {game, bars} = STREAM_LAYOUT_16X9, tv = sundayGrooveFrameSchema.parse({...sizeProps(getSize('layout-game')), ornaments: 'none'});
  const gap = bars[1]!.box.y - (game.box.y + game.box.height + frameSides(tv).bottom);
  assert.ok(gap >= 7, `${gap} px between the frame and the bar`);
  let top = 0;
  for (let frame = 0; frame < 300; frame++) {
    const markup = alertAt(bar, alertClock(frame));
    if (markup) top = Math.max(top, reachOf(markup, bar).top);
  }
  assert.ok(top > 4 && top < gap, `the alert goes ${top} px over its box`);
});

test('sunday groove alert: the light runs on the cream thread inside the banner, never on its contour', () => {
  for (const props of [bar, third]) {
    const thread = alertThread(props), width = props === bar ? 2.5 : 3, markup = alertAt(props, alertClock(150));
    const strokes = [...markup.matchAll(/<path d="([^"]+)" fill="none" stroke="(#[0-9A-F]{6})" stroke-width="([\d.]+)"/g)].filter(([, d]) => d === thread);
    assert.deepEqual(strokes.map(([, , color, across]) => [color, Number(across)]), [['#FBE6BE', width], ['#FFFFFF', width]], 'over the thread, as wide as it');
    assert.equal(markup.match(/dasharray/g)!.length, 1);
    const offset = (frame: number) => Number(alertAt(props, alertClock(frame)).match(/dashoffset="(-?[\d.]+)"/)![1]);
    assert.ok(offset(151) < offset(150), 'and it moves');
  }
});

test('sunday groove alert: two at different poses on one page share their clips', () => {
  const clips = new Map<string, string>();
  for (const props of [bar, third]) {
    for (const frame of [48, 60, 150, 262]) {
      for (const [, id, shape] of alertAt(props, alertClock(frame)).matchAll(/<clipPath id="([^"]+)">(.*?)<\/clipPath>/g)) {
        assert.equal(clips.get(id!) ?? shape, shape, `${id} at frame ${frame}`);
        clips.set(id!, shape!);
      }
    }
  }
  assert.equal([...clips.keys()].filter((id) => id.includes('banner')).length, 2);
  // The cut is at the middle of the record, wherever the record is.
  for (const frame of [52, 60, 150]) {
    const pose = poseAt(alertClock(frame))!, {x} = alertSlide(bar, pose), banner = alertAt(bar, alertClock(frame)).split('cs-sunday-banner')[2]!;
    const ink = points(alertAt(bar, alertClock(frame)).slice(0, alertAt(bar, alertClock(frame)).indexOf(`<g transform="translate(${Number(x.toFixed(4))} 56)`)));
    assert.ok(banner && Math.min(...ink.map((p) => p.x)) >= x - 0.01 && Math.min(...ink.map((p) => p.x)) < x + 12, `frame ${frame}`);
    // The other end is never cut: the middle of the shadow's contour is 3.5 px past the box.
    if (pose.banner === 1) assert.ok(Math.max(...ink.map((p) => p.x)) > 459, `frame ${frame}: the end of the banner`);
  }
});

test('sunday groove alert: the banner takes the tone, main by default on both sizes, and the sleeve another one', () => {
  assert.deepEqual(['lower-third', 'layout-bar'].map((id) => blockTone(named(id, {alert: true, durationSeconds: 5}))), ['main', 'main']);
  assert.equal(blockTone(named('lower-third', {alert: true, durationSeconds: 5, tone: 'warm'})), 'warm');
  assert.deepEqual(TONES.map((tone) => ALERT_LOOK[tone].sleeve), ['cool', 'warm', 'main']);
  for (const tone of TONES) assert.ok(alertAt({...bar, tone}, alertClock(150)).includes(`fill="${colorOf(OT, TONE_TINT[tone])}" stroke="#33170C" stroke-width="5"`), tone);
  for (const id of ['lower-third', 'layout-bar']) {
    const {strokeSpeed} = getSundayGrooveBlockMotion(named(id, {alert: true, durationSeconds: 5}));
    assert.ok(Math.abs(strokeSpeed - 72) <= 72 * 0.35, `${id}: ${strokeSpeed}`);
  }
});

test('sunday groove blocks: the loop closes, whatever its length, and no frame uses text, filters or blends', () => {
  for (const id of ['layout-bar', 'lower-third', 'label', 'label-sm', 'card', 'circle']) {
    for (const clock of [{frames: 720, seconds: 12}, {frames: 24, seconds: 0.4}, {frames: 438, seconds: 7.3}]) {
      for (const ornaments of ['groove', 'none']) {
        const frame = (n: number) => drawn(named(id, {ornaments}), {...clock, frame: n});
        assert.equal(frame(clock.frames), frame(0), `${id} ${ornaments}`);
        assert.notEqual(frame(1), frame(0), `${id} ${ornaments}`);
      }
    }
    for (const scheme of SCHEMES) assert.doesNotMatch(drawn(named(id, {scheme}), at(3)), /<text|filter|blend|NaN|undefined/, id);
  }
  assert.doesNotMatch(alertAt(third, alertClock(60)), /<text|filter|blend|NaN|undefined/);
});

test('sunday groove blocks: the component draws the piece of each box, and the alert, moved by the bleed', () => {
  const markup = (props: SundayGrooveBlockProps, frame: number, frames: number) => renderToStaticMarkup(createElement(SundayGrooveBlockFrame, {props, frame, durationInFrames: frames}));
  for (const id of ['label', 'card', 'circle']) {
    const props = named(id, {scheme: 'green-mustard'}), {box} = getSundayGrooveBlockLayout(props);
    assert.ok(markup(props, 90, 720).includes(`<g transform="translate(${box.x} ${box.y})">${drawn(props, at(1.5))}</g>`), id);
  }
  const props = named('lower-third', {alert: true, durationSeconds: 5});
  assert.ok(markup(props, 150, 300).includes(`<g transform="translate(32 32)">${alertAt(third, alertClock(150))}</g>`));
  assert.ok(markup(props, 0, 300).includes('<g transform="translate(32 32)"></g>'));
});

const BASELINE_FILE = fileURLToPath(new URL('./__snapshots__/sunday-groove-block.json', import.meta.url));
test('sunday groove blocks: the drawing matches its baseline', () => {
  const hash = (markup: string) => createHash('sha256').update(markup).digest('hex').slice(0, 16);
  const current = Object.fromEntries([
    ...sizesForKind('block').flatMap(({id}) => [[id, hash(drawn(named(id), at(2.5)))], [`${id} plain`, hash(drawn(named(id, {ornaments: 'none'}), at(2.5)))]]),
    ...SCHEMES.flatMap((scheme) => TONES.map((tone) => [`${scheme} ${tone}`, hash(drawn(named('layout-bar', {scheme, tone}), at(0)))])),
    ...TONES.flatMap((tone) => [20, 62, 150, 262].map((frame) => [`alert ${tone} ${frame}`, hash(alertAt({...bar, tone}, alertClock(frame)))])),
  ]);
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'missing tests/__snapshots__/sunday-groove-block.json: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-block.test.ts');
  assert.deepEqual(current, JSON.parse(readFileSync(BASELINE_FILE, 'utf8')), 'if the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-block.test.ts');
});
