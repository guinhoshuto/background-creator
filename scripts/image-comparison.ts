/** Compare visible colors after compositing; straight RGB is undefined at zero alpha. */
export const compositedRgbError = (
  actual: Uint8Array,
  expected: Uint8Array,
  background: readonly [number, number, number],
) => {
  if (actual.length !== expected.length || actual.length % 4 !== 0) {
    throw new Error('The RGBA frames must have the same size.');
  }
  let total = 0;
  let count = 0;
  for (let i = 0; i < actual.length; i += 4) {
    const actualAlpha = actual[i + 3] / 255;
    const expectedAlpha = expected[i + 3] / 255;
    // Do not dilute errors in sparse shapes by counting the empty canvas.
    if (actualAlpha === 0 && expectedAlpha === 0) continue;
    for (let c = 0; c < 3; c++) {
      const actualColor = actual[i + c] * actualAlpha + background[c] * (1 - actualAlpha);
      const expectedColor = expected[i + c] * expectedAlpha + background[c] * (1 - expectedAlpha);
      total += Math.abs(actualColor - expectedColor);
      count++;
    }
  }
  return total / Math.max(1, count);
};

/** The alpha of a decoded export next to its reference PNG; a partial pixel is neither opaque nor clear. */
export const compareAlpha = (actual: Uint8Array, expected: Uint8Array) => {
  if (actual.length !== expected.length || actual.length % 4 !== 0) {
    throw new Error('The RGBA frames must have the same size.');
  }
  let minAlpha = 255;
  let maxAlpha = 0;
  let partialPixels = 0;
  let referencePartialPixels = 0;
  let alphaError = 0;
  let visiblePixels = 0;
  for (let i = 3; i < actual.length; i += 4) {
    const alpha = actual[i];
    const reference = expected[i];
    minAlpha = Math.min(minAlpha, alpha);
    maxAlpha = Math.max(maxAlpha, alpha);
    if (alpha > 0 && alpha < 255) partialPixels++;
    if (reference > 0 && reference < 255) referencePartialPixels++;
    alphaError += Math.abs(alpha - reference);
    if (alpha > 0 || reference > 0) visiblePixels++;
  }
  return {
    minAlpha, maxAlpha, partialPixels, referencePartialPixels,
    meanAlphaError: alphaError / (actual.length / 4),
    // Averaging over the empty canvas would let a thin border with a wrong alpha pass.
    meanVisibleAlphaError: alphaError / Math.max(1, visiblePixels),
  };
};

/**
 * Refuses a transparent export that lost its transparency or its soft edges. Partial alpha is asked only of a piece
 * whose reference has it: straight edges in opaque ink have none (#47).
 */
export const assertAlphaPreserved = ({minAlpha, maxAlpha, partialPixels, referencePartialPixels}: ReturnType<typeof compareAlpha>) => {
  if (minAlpha < 240 && maxAlpha > 20 && (partialPixels > 0 || referencePartialPixels === 0)) return;
  throw new Error(`Alpha was not preserved: ${referencePartialPixels} partial pixels in the reference PNG, ${partialPixels} in the export, whose alpha goes from ${minAlpha} to ${maxAlpha}.`);
};
