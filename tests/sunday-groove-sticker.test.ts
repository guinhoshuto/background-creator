import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SundayGrooveStickerFrame, sundayGrooveStickerCatalogEntry} from '../src/overlays/sunday-groove/SundayGrooveSticker';
import {samplePath} from '../src/overlays/sunday-groove/ink';
import type {Clock} from '../src/overlays/sunday-groove/motion';
import {SCHEMES} from '../src/overlays/sunday-groove/palette';
import {SUNDAY_GROOVE_ITEMS} from '../src/overlays/sunday-groove/schema';
import {slideAt, stickerAt, type StickerItem} from '../src/overlays/sunday-groove/sticker';
import {STICKER_CANVAS} from '../src/overlays/stickers/StickerLoop';
import {inkOf} from './helpers/ink';

/**
 * The Sunday Groove stickers: rules with the approved numbers written out, and one hash per item in
 * tests/__snapshots__/sunday-groove-sticker.json. An intended change of drawing regenerates it:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-sticker.test.ts
 */

const at = (seconds: number): Clock => ({frame: Math.round(seconds * 60), frames: 720, seconds: 12});
const draw = (item: StickerItem, seconds = 0) => stickerAt({scheme: 'orange-teal', item}, at(seconds));
const points = (markup: string) => inkOf(markup.replace(/<path d="[^"]*h\.01"[^>]*\/>/g, ''));
const angles = (markup: string) => [...markup.matchAll(/rotate\((-?[\d.]+)\)/g)].map(([, angle]) => Number(angle));

test('sunday groove stickers: the flowers and the record are 256 px across, in the middle of the canvas', () => {
  const near = (across: number, item: string) => assert.ok(Math.abs(across - 256) < 0.5, `${item}: ${across}`);
  for (const item of ['flower', 'flower-cool'] as const) {
    // The flat shadow is the first group; then come the cream edge and, 10 px in, the petals.
    const body = draw(item).split('</g></g>')[1]!, [edge, petals] = [...body.matchAll(/<path d="([^"]+)" fill="[^"]+" stroke="[^"]+" stroke-width="([\d.]+)"/g)]
      .map(([, d, line]) => ({tip: Math.max(...samplePath(d!).flat().map(([x, y]) => Math.hypot(x, y))), line: Number(line)}));
    assert.ok(body.startsWith('<g transform="translate(152 152)'), item);
    near(2 * edge!.tip + edge!.line, item);
    assert.ok(Math.abs(edge!.tip - petals!.tip - 10) < 0.6, `${item}: the cream edge`);
  }
  near(2 * Math.max(...points(draw('record')).map((p) => Math.hypot(p.x - 152, p.y - 152) + p.half)), 'record');
});

test('sunday groove stickers: nothing is cut by the canvas, at any frame', () => {
  assert.deepEqual(STICKER_CANVAS, {width: 304, height: 304});
  for (const item of SUNDAY_GROOVE_ITEMS) {
    for (let seconds = 0; seconds < 12; seconds += 0.5) {
      for (const {x, y, half} of points(draw(item, seconds))) {
        assert.ok(x - half >= 1 && y - half >= 1 && x + half <= 303 && y + half <= 303, `${item} at ${seconds} s: ${x} ${y}`);
      }
    }
  }
});

test('sunday groove stickers: a flower turns by one petal, the cool one the other way, and the record six times', () => {
  assert.deepEqual([angles(draw('flower'))[0], angles(draw('flower', 6))[0]], [0, 22.5]);
  assert.deepEqual([angles(draw('flower-cool'))[0], angles(draw('flower-cool', 6))[0]], [10, -12.5]);
  assert.deepEqual([angles(draw('record'))[1], angles(draw('record', 0.5))[1]], [0, 90]);
  const outer = (item: StickerItem) => [...draw(item).matchAll(/<path d="M[^"]*A[^"]*z" fill="(#[0-9A-F]{6})"/g)].slice(1, 6).map(([, fill]) => fill);
  assert.deepEqual(outer('flower'), ['#FBE6BE', '#E2611F', '#FBE6BE', '#F1AE2B', '#A93A12']);
  assert.deepEqual(outer('flower-cool'), ['#FBE6BE', '#1E8C86', '#FBE6BE', '#E2611F', '#F1AE2B']);
});

test('sunday groove stickers: the record slides out from under the sleeve once per loop, which sways twice', () => {
  assert.deepEqual([slideAt(at(0)), slideAt(at(6)), slideAt(at(12))], [1, 0, 1]);
  assert.ok(Math.abs(slideAt(at(3)) - 0.5) < 1e-9);
  const record = (seconds: number) => Number(draw('sleeve', seconds).match(/^<g transform="translate\(([\d.]+) 149\)/)![1]);
  assert.deepEqual([record(0), record(6)], [211, 116]);
  const tilt = (seconds: number) => Number(draw('sleeve', seconds).match(/translate\(112 149\) rotate\((-?[\d.]+)\)/)![1]);
  assert.deepEqual([tilt(0), tilt(1.5), tilt(4.5), tilt(7.5)], [-3, -1.5, -4.5, -1.5]);
  // All the way in, nothing of the record shows round the sleeve: 88 px of radius behind a side of 204.
  const disc = points(draw('sleeve', 6).slice(0, draw('sleeve', 6).indexOf('<g transform="translate(112 149)')));
  assert.ok(disc.every(({x, y, half}) => Math.abs(x - 112) + half < 100 && Math.abs(y - 149) + half < 100));
});

test('sunday groove stickers: the loop closes, whatever its length, and the component draws it', () => {
  for (const item of SUNDAY_GROOVE_ITEMS) {
    for (const clock of [{frames: 720, seconds: 12}, {frames: 24, seconds: 0.4}, {frames: 438, seconds: 7.3}]) {
      const frame = (n: number) => stickerAt({scheme: 'tomato-pink', item}, {...clock, frame: n});
      assert.equal(frame(clock.frames), frame(0), item);
      assert.notEqual(frame(1), frame(0), item);
    }
    const props = sundayGrooveStickerCatalogEntry.schema.parse({item});
    assert.ok(renderToStaticMarkup(createElement(SundayGrooveStickerFrame, {props, frame: 90, durationInFrames: 720})).includes(`<g>${draw(item, 1.5)}</g>`), item);
  }
});

const BASELINE_FILE = fileURLToPath(new URL('./__snapshots__/sunday-groove-sticker.json', import.meta.url));
test('sunday groove stickers: the drawing matches its baseline', () => {
  const hash = (markup: string) => createHash('sha256').update(markup).digest('hex').slice(0, 16);
  const current = Object.fromEntries(SCHEMES.flatMap((scheme) => SUNDAY_GROOVE_ITEMS.map((item) => [`${scheme} ${item}`, hash(stickerAt({scheme, item}, at(2.5)))])));
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'missing tests/__snapshots__/sunday-groove-sticker.json: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-sticker.test.ts');
  assert.deepEqual(current, JSON.parse(readFileSync(BASELINE_FILE, 'utf8')), 'if the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-sticker.test.ts');
});
