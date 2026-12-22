import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SundayGrooveChatFrame} from '../src/overlays/sunday-groove/SundayGrooveChat';
import {CHAT_FLOWER_TILT, backCoverAt, chatAt} from '../src/overlays/sunday-groove/back-cover';
import {chatArcs, chatFlower, chatRecord, chatText, type ChatProps} from '../src/overlays/sunday-groove/geometry-chat';
import {chatSides, getSundayGrooveChatLayout, sundayGrooveChatSchema} from '../src/overlays/sunday-groove/layout-chat';
import type {Clock} from '../src/overlays/sunday-groove/motion';
import {SCHEMES, type Scheme} from '../src/overlays/sunday-groove/palette';
import {recordAt, record} from '../src/overlays/sunday-groove/parts';
import {sizeProps, sizesForKind} from '../src/sizes';
import {inkOf} from './helpers/ink';

/**
 * The Sunday Groove chat: rules with the approved numbers written out, and one hash per size in
 * tests/__snapshots__/sunday-groove-chat.json. An intended change of drawing regenerates it:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-chat.test.ts
 */

/** 12 s at 60 fps, the pack's loop, at a time in seconds. */
const at = (seconds: number): Clock => ({frame: Math.round(seconds * 60), frames: 720, seconds: 12});
const TIMES = [0, 1.45, 2.9, 5.35, 8.2, 11.6];
const props = (size: object, more: object = {}) => sundayGrooveChatSchema.parse({...size, ...more});
const SIZES = sizesForKind('chat').map((size) => ({id: size.id, size: sizeProps(size)}));
/** A dot is drawn as a line of almost no length: one point is enough to place it. */
const points = (markup: string) => inkOf(markup.replaceAll('h.01', ''));
const DISC = (piece: ChatProps & {scheme: Scheme}, turn: number) => {
  const disc = chatRecord(piece)!;
  return recordAt(record(piece.scheme, disc.radius, 0, 3), disc.x, disc.y, turn);
};

test('sunday groove chat: the record is the first thing drawn, under the cover and its shadow, and turns six times', () => {
  const piece = props({}), rest = chatAt(piece, at(0));
  assert.ok(rest.startsWith(DISC(piece, 0)), 'nothing under the record');
  assert.ok(chatAt(piece, at(0.5)).startsWith(DISC(piece, 90)), 'a quarter of a turn in half a second');
  assert.ok(rest.slice(DISC(piece, 0).length).startsWith(backCoverAt(piece, at(0))), 'the cover goes over it');
  assert.equal(chatAt(props({}, {ornaments: 'none'}), at(0)), backCoverAt(piece, at(0)), 'plain, only the cover is left');
});

test('sunday groove chat: nothing lies on the text area, at any size, frame or option', () => {
  for (const {id, size} of SIZES) {
    for (const ornaments of ['groove', 'none']) {
      const piece = props(size, {ornaments}), {x, y, width, height} = chatText(piece);
      for (const seconds of TIMES) {
        const all = chatAt(piece, at(seconds)), over = ornaments === 'groove' ? all.slice(all.indexOf(backCoverAt(piece, at(seconds)))) : all;
        const inside = points(over).filter((p) => p.x + p.half > x && p.x - p.half < x + width && p.y + p.half > y && p.y - p.half < y + height);
        assert.deepEqual(inside.slice(0, 2), [], `${id} ${ornaments} at ${seconds} s`);
      }
    }
  }
});

test('sunday groove chat: the drawing stays in the reach the file is told', () => {
  for (const {id, size} of SIZES) {
    for (const ornaments of ['groove', 'none']) {
      const piece = props(size, {ornaments}), sides = chatSides(piece);
      for (const seconds of TIMES.slice(0, 3)) {
        const ink = points(chatAt(piece, at(seconds)));
        assert.ok(Math.min(...ink.map((p) => p.x - p.half)) >= -sides.left - 0.01, `${id}: left`);
        assert.ok(Math.min(...ink.map((p) => p.y - p.half)) >= -sides.top - 0.01, `${id}: top`);
        assert.ok(Math.max(...ink.map((p) => p.x + p.half)) <= piece.width + sides.right + 0.01, `${id}: right`);
        assert.ok(Math.max(...ink.map((p) => p.y + p.half)) <= piece.height + sides.bottom + 0.01, `${id}: bottom`);
      }
    }
  }
  // A file without bleed: no shadow either.
  const flat = points(chatAt(props({}, {bleed: 0}), at(0)));
  assert.deepEqual([Math.max(...flat.map((p) => p.x + p.half)), Math.max(...flat.map((p) => p.y + p.half))], [400, 600]);
});

/** The groups of the two rainbows, as [place, colours of the bands from the outside in, their radii]. */
const rainbows = (markup: string) => [...markup.matchAll(/<g transform="(translate\([^)]*\) scale\([^)]*\))">((?:<circle [^>]*\/>)+)<\/g>/g)].map(([, place, circles]) => ({
  place, bands: [...circles!.matchAll(/ r="([\d.]+)" fill="(#[0-9A-F]{6})"/g)].map(([, r, fill]) => [Number(r), fill] as const),
}));
test('sunday groove chat: a rainbow in the top right corner, a low one in the bottom left, whose bands flow out one set per loop', () => {
  const [top, low] = rainbows(backCoverAt({scheme: 'orange-teal', width: 400, height: 800}, at(0)));
  assert.equal(top!.place, 'translate(366 -2) scale(1.5 0.95)');
  assert.equal(low!.place, 'translate(40 810) scale(1.9 0.62)');
  assert.deepEqual(top!.bands.slice(0, 4), [[128, '#E2611F'], [104, '#F1AE2B'], [80, '#1E8C86'], [56, '#FBE6BE']]);
  assert.deepEqual(low!.bands.slice(0, 3), [[118, '#1E8C86'], [90, '#F1AE2B'], [62, '#E2611F']]);
  // Half a second: a sixth of a band of 24 px, outwards, while the outer edge stays.
  const [later] = rainbows(backCoverAt({scheme: 'orange-teal', width: 400, height: 800}, at(0.5)));
  assert.deepEqual(later!.bands.slice(0, 3), [[128, '#E2611F'], [108, '#F1AE2B'], [84, '#1E8C86']]);
  // The contour keeps its px on a low chat, 4.6 before the stretch.
  for (const height of [480, 600, 800]) assert.deepEqual(chatArcs({width: 400, height}).map(({sx, line}) => Number((sx * line).toFixed(1))), [6.9, 8.7], `${height}`);
});

test('sunday groove chat: the flower leans 12 degrees on the corner under the text and turns by one petal per loop', () => {
  assert.equal(CHAT_FLOWER_TILT, 12);
  const piece = props({width: 400, height: 800}), turn = (seconds: number) => Number(chatAt(piece, at(seconds)).slice(-60_000).match(/.*<g transform="translate\([\d.]+ [\d.]+\) rotate\(([\d.]+)\) scale\(1\)">/s)![1]);
  assert.equal(turn(0), 12);
  assert.equal(turn(6), 34.5);
});

test('sunday groove chat: the flower has a cream edge 5 px wide, 4 on a radius of 40 or less, with the contour outside it', () => {
  const edge = (height: number, bleed: number) => {
    const piece = props({width: 400, height, bleed}), {radius} = chatFlower(piece)!, body = chatAt(piece, at(0)).split('</g></g>').at(-1)!;
    const [cream, petals] = [...body.matchAll(/<path d="M([\d.]+) 0A[^"]*z" fill="(#[0-9A-F]{6})" stroke="#33170C"/g)].map(([, reach, fill]) => ({tip: Number(reach) * (Math.cos(Math.PI / 8) + Math.sin(Math.PI / 8)), fill}));
    return [radius, cream!.fill, petals!.fill, Number((cream!.tip - petals!.tip).toFixed(1))];
  };
  assert.deepEqual(edge(800, 32), [56, '#FBE6BE', '#1E8C86', 5]);
  assert.deepEqual(edge(400, 30), [40, '#FBE6BE', '#1E8C86', 4]);
});

test('sunday groove chat: no light runs on the contour', () => {
  for (const {size} of SIZES) for (const ornaments of ['groove', 'none']) assert.doesNotMatch(chatAt(props(size, {ornaments}), at(3)), /dasharray/);
});

test('sunday groove chat: the loop closes, whatever its length, and no frame uses text, filters or blends', () => {
  for (const clock of [{frames: 720, seconds: 12}, {frames: 24, seconds: 0.4}, {frames: 438, seconds: 7.3}]) {
    for (const ornaments of ['groove', 'none']) {
      const piece = props({}, {ornaments}), frame = (n: number) => chatAt(piece, {...clock, frame: n});
      assert.equal(frame(clock.frames), frame(0));
      assert.notEqual(frame(1), frame(0));
    }
  }
  for (const scheme of SCHEMES) assert.doesNotMatch(chatAt(props({}, {scheme}), at(3)), /<text|filter|blend|NaN|undefined/);
});

test('sunday groove chat: the component draws that, moved by the bleed', () => {
  const piece = props({}, {scheme: 'tomato-pink'}), {box} = getSundayGrooveChatLayout(piece);
  const markup = renderToStaticMarkup(createElement(SundayGrooveChatFrame, {props: piece, frame: 90, durationInFrames: 720}));
  assert.ok(markup.includes(`<g transform="translate(${box.x} ${box.y})">${chatAt(piece, at(1.5))}</g>`));
  assert.deepEqual([box.x, box.y], [32, 32]);
});

const BASELINE_FILE = fileURLToPath(new URL('./__snapshots__/sunday-groove-chat.json', import.meta.url));
test('sunday groove chat: the drawing matches its baseline', () => {
  const hash = (markup: string) => createHash('sha256').update(markup).digest('hex').slice(0, 16);
  const current = Object.fromEntries([
    ...SIZES.flatMap(({id, size}) => [[id, hash(chatAt(props(size), at(2.5)))], [`${id} plain`, hash(chatAt(props(size, {ornaments: 'none'}), at(2.5)))]]),
    ...SCHEMES.map((scheme) => [scheme, hash(chatAt(props({}, {scheme}), at(0)))]),
  ]);
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'missing tests/__snapshots__/sunday-groove-chat.json: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-chat.test.ts');
  assert.deepEqual(current, JSON.parse(readFileSync(BASELINE_FILE, 'utf8')), 'if the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-chat.test.ts');
});
