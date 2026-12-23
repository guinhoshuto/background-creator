import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CornerStoreStickerFrame} from '../src/overlays/corner-store/CornerStoreSticker';
import type {Clock} from '../src/overlays/corner-store/motion';
import {CORNER_STORE_PRODUCTS, cornerStoreStickerSchema} from '../src/overlays/corner-store/schema';
import {PRODUCT_POSES, productPoseAt, stickerAt, type StickerProduct} from '../src/overlays/corner-store/sticker';
import {inkOf} from './helpers/ink';

/**
 * The Corner Store's loose stickers: rules with the approved numbers written out, and one hash per
 * product and pose in tests/__snapshots__/corner-store-sticker.json. An intended change regenerates it:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-sticker.test.ts
 */

/** The first frame of a step, in the pack's loop: 12 s at 60 fps, eight steps a second. */
const step = (index: number): Clock => ({frame: Math.ceil(index * 7.5), frames: 720, seconds: 12});
const SIDE = 304;
/** Left, top, right and bottom of the ink; the dots are left out, since the outline that clips them is drawn as well. */
const span = (markup: string) => {
  const ink = inkOf(markup.replace(/<path d="[^"]*h\.01"[^>]*\/>/g, ''));
  return [
    Math.min(...ink.map((p) => p.x - p.half)), Math.min(...ink.map((p) => p.y - p.half)),
    Math.max(...ink.map((p) => p.x + p.half)), Math.max(...ink.map((p) => p.y + p.half)),
  ].map((value) => Math.round(value * 10) / 10);
};
/** The four groups around a drawing: the shadow's pose and rest, then the product's. */
const groupsOf = (markup: string, scale: number, tilt: number) => ({
  outer: [...markup.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\) rotate\((-?[\d.]+)\) scale\(([\d.]+)\)"><g transform="translate\([^)]+\) rotate\((-?\d+)\) scale\(([\d.]+)\)">/g)]
    .filter((match) => Number(match[6]) === scale && Number(match[5]) === tilt).map((match) => match.slice(1, 5).map(Number)),
});

const RESTS = {
  can: {scale: 1.2, tilt: 0, x: 148, y: 150}, onigiri: {scale: 1.99, tilt: 0, x: 148, y: 149},
  candy: {scale: 2.06, tilt: -43, x: 148, y: 148}, orange: {scale: 1.86, tilt: 0, x: 148, y: 166},
} as const;

test('corner store stickers: each product rests as approved, with its flat shadow 8 px down and right', () => {
  assert.deepEqual(Object.keys(RESTS), [...CORNER_STORE_PRODUCTS]);
  for (const product of CORNER_STORE_PRODUCTS) {
    const {scale, tilt, x, y} = RESTS[product];
    assert.deepEqual(groupsOf(stickerAt(product, step(0)), scale, tilt).outer, [[x + 8, y + 8, 0, 1], [x, y, 0, 1]], product);
  }
  const spans = Object.fromEntries(CORNER_STORE_PRODUCTS.map((product) => [product, span(stickerAt(product, step(0)))]));
  assert.deepEqual(spans, {
    can: [69.7, 22.9, 235.7, 292.7], onigiri: [11.2, 19.6, 294.4, 284.9], candy: [16.8, 21.8, 287.2, 282.2], orange: [40.3, 10.5, 265.1, 282.4],
  });
});

test('corner store stickers: the poses are the drawn ones, and the shadow falls the same way in each', () => {
  const poses: Record<StickerProduct, readonly (readonly [number, number])[]> = {
    can: [[0, 1], [5, 0.98], [-3, 1], [6, 0.96], [-6, 0.98], [2, 1], [-4, 0.96], [3, 0.99]],
    onigiri: [[0, 1], [3, 0.98], [-1, 0.99], [-4, 0.97]],
    candy: [[0, 1], [7, 0.97], [-4, 1], [5, 0.94], [-7, 0.97], [3, 1], [-5, 0.95], [4, 0.98]],
    orange: [[0, 1], [6, 0.97], [-2, 0.99], [-6, 0.96]],
  };
  for (const product of CORNER_STORE_PRODUCTS) {
    const {scale, tilt, x, y} = RESTS[product], table = poses[product];
    assert.equal(PRODUCT_POSES[product].length, table.length, product);
    for (let index = 0; index < 8; index++) {
      const [turn, size] = table[index % table.length]!;
      assert.deepEqual(groupsOf(stickerAt(product, step(index)), scale, tilt).outer, [[x + 8, y + 8, turn, size], [x, y, turn, size]], `${product}, step ${index}`);
    }
  }
});

test('corner store stickers: every pose fits the file, shadow included', () => {
  for (const product of CORNER_STORE_PRODUCTS) {
    for (let index = 0; index < 8; index++) {
      const [left, top, right, bottom] = span(stickerAt(product, step(index)));
      assert.ok(Math.min(left!, top!, SIDE - right!, SIDE - bottom!) >= 7, `${product}, step ${index}: ${[left, top, right, bottom]}`);
    }
  }
});

test('corner store stickers: eight poses a second, each held, and the loop closes on the rest', () => {
  for (const product of CORNER_STORE_PRODUCTS) {
    assert.equal(8 % PRODUCT_POSES[product].length, 0, `${product}: a table that fits every whole second`);
    const changes = (clock: Omit<Clock, 'frame'>) => Array.from({length: clock.frames}, (_, frame) => frame)
      .filter((frame) => productPoseAt(product, {...clock, frame}) !== productPoseAt(product, {...clock, frame: frame + 1})).map((frame) => frame + 1);
    const held = changes({frames: 720, seconds: 12});
    assert.equal(held.length, 96, `${product}: the last step changes at the seam, like any other`);
    assert.ok(held.every((frame, i) => [7, 8].includes(frame - (held[i - 1] ?? 0))), `${product}: 7 or 8 frames a pose, across the seam too`);
    for (const seconds of [0.4, 5, 7.3, 12]) {
      const frames = Math.round(seconds * 60), at = (frame: number) => stickerAt(product, {frame, frames, seconds});
      assert.equal(at(frames), at(0), `${product}, ${seconds} s`);
      assert.notEqual(at(frames - 1), at(frames), `${product}, ${seconds} s: the pose before the seam is another`);
    }
  }
});

test('corner store stickers: the composition draws the product, flat and without lettering', () => {
  for (const product of CORNER_STORE_PRODUCTS) {
    const markup = renderToStaticMarkup(createElement(CornerStoreStickerFrame, {props: cornerStoreStickerSchema.parse({product}), frame: 8, durationInFrames: 720}));
    assert.ok(markup.includes(stickerAt(product, step(1))), product);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|<text|<image|<filter|filter=|blend/, product);
  }
});

test('corner store stickers: the drawing remounts every frame, so a render tab rasters it whole', () => {
  const canvas = CornerStoreStickerFrame({props: cornerStoreStickerSchema.parse({}), frame: 7, durationInFrames: 720});
  assert.equal(canvas.key, '7');
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-sticker.json', import.meta.url));

test('corner store stickers: every product draws as approved', () => {
  const current = Object.fromEntries(CORNER_STORE_PRODUCTS.flatMap((product) => [0, 1].map((index) =>
    [`${product} step ${index}`, createHash('sha256').update(stickerAt(product, step(index))).digest('hex').slice(0, 16)])));
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'missing tests/__snapshots__/corner-store-sticker.json: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-sticker.test.ts');
  assert.deepEqual(current, JSON.parse(readFileSync(BASELINE_FILE, 'utf8')), 'if the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-sticker.test.ts');
});
