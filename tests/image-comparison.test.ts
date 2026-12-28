import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertAlphaPreserved, compareAlpha, compositedRgbError} from '../scripts/image-comparison';

const black = [0, 0, 0] as const;
const white = [255, 255, 255] as const;
const rgba = (...values: number[]) => Uint8Array.from(values);

test('hidden RGB does not affect the visible comparison', () => {
  assert.equal(compositedRgbError(rgba(255, 0, 0, 0), rgba(0, 255, 255, 0), white), 0);
});

test('partial alpha weights color error by its visible contribution', () => {
  const actual = rgba(110, 110, 110, 51);
  const expected = rgba(100, 100, 100, 51);
  assert(Math.abs(compositedRgbError(actual, expected, black) - 2) < 1e-10);
  assert(Math.abs(compositedRgbError(actual, expected, white) - 2) < 1e-10);
});

test('opaque errors remain unchanged and empty canvas cannot dilute them', () => {
  const actual = rgba(130, 130, 130, 255, 0, 0, 0, 0);
  const expected = rgba(100, 100, 100, 255, 0, 0, 0, 0);
  assert.equal(compositedRgbError(actual, expected, white), 30);
});

test('missing alpha and mismatched frame sizes are detected', () => {
  assert.equal(compositedRgbError(rgba(0, 0, 0, 255), rgba(0, 0, 0, 0), white), 255);
  assert.throws(() => compositedRgbError(rgba(0, 0, 0, 0), rgba(), black));
});

// Issue #47 (BGC-63): a piece with straight edges and opaque ink has no partial alpha to preserve.
const SIDE = 100;
/** A square of opaque ink, 80 px wide, on a clear canvas of 100, with `edge` as the alpha of its left column. */
const square = (edge: number) => {
  const frame = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 10; y < 90; y++) for (let x = 10; x < 90; x++) frame.set([120, 60, 200, x === 10 ? edge : 255], (y * SIDE + x) * 4);
  return frame;
};
const hard = square(255);
const soft = square(128);

test('straight edges and opaque ink pass, exported as they are or with the partial pixels a lossy codec adds', () => {
  assert.deepEqual(compareAlpha(hard, hard), {
    minAlpha: 0, maxAlpha: 255, partialPixels: 0, referencePartialPixels: 0, meanAlphaError: 0, meanVisibleAlphaError: 0,
  });
  assertAlphaPreserved(compareAlpha(hard, hard));
  assertAlphaPreserved(compareAlpha(square(254), hard));
});

test('a soft edge passes, and is refused once its alpha is cut to 0 and 255, which the mean error alone lets through', () => {
  assertAlphaPreserved(compareAlpha(soft, soft));
  const cut = compareAlpha(hard, soft);
  assert.deepEqual(cut, {
    minAlpha: 0, maxAlpha: 255, partialPixels: 0, referencePartialPixels: 80,
    meanAlphaError: (80 * 127) / (SIDE * SIDE), meanVisibleAlphaError: (80 * 127) / (80 * 80),
  });
  assert(cut.meanVisibleAlphaError < 2);
  assert.throws(() => assertAlphaPreserved(cut), {
    message: 'Alpha was not preserved: 80 partial pixels in the reference PNG, 0 in the export, whose alpha goes from 0 to 255.',
  });
});

test('an export that lost its transparency is refused, whatever its edges are', () => {
  const filled = (alpha: number) => new Uint8Array(SIDE * SIDE * 4).fill(alpha);
  for (const reference of [hard, soft]) {
    assert.throws(() => assertAlphaPreserved(compareAlpha(filled(255), reference)), /^Error: Alpha was not preserved: .* from 255 to 255\.$/);
    assert.throws(() => assertAlphaPreserved(compareAlpha(filled(0), reference)), /^Error: Alpha was not preserved: .* from 0 to 0\.$/);
  }
});

test('the alpha error counts every pixel in one mean and only the visible ones in the other', () => {
  const {meanAlphaError, meanVisibleAlphaError} = compareAlpha(
    rgba(0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 40, 0, 0, 0, 0),
    rgba(0, 0, 0, 40, 0, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0),
  );
  assert.equal(meanAlphaError, 30);
  assert.equal(meanVisibleAlphaError, 40);
  assert.equal(compareAlpha(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0)).meanVisibleAlphaError, 0);
  assert.throws(() => compareAlpha(rgba(0, 0, 0, 0), rgba()));
});
