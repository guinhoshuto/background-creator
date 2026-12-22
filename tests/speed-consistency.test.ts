import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {reportSpeed} from '../src/overlays/shared';
import {sizesForKind} from '../src/sizes';
import {SPEED_KINDS, SPEED_THEMES, SPEED_TOLERANCE, speedError, speedTable, type SpeedRow} from './helpers/speed-table';
import {isBareKit, themePresetNames} from './helpers/themes';

/**
 * A pack sells one theme in every size, so the sizes must move as one family: every moving layer
 * of every theme preset stays within ±35% of the speed it asks for, on every named size of its
 * kind, at the preset's own duration.
 *
 * The only way past the tolerance is the loop's floor: a pattern that travels at all travels at
 * least one whole period per cycle, so a preset asking for less than that shows one period per
 * cycle. Such rows must be listed here, by preset, size and layer, with the reason; today none is.
 */
const DOCUMENTED_MINIMUMS: readonly string[] = [];

const rowId = (row: SpeedRow) => `${row.preset}/${row.size}/${row.layer}`;

const ROWS = speedTable();

test('Speed: each moving layer stays within ±35% of the requested speed, at every size of every theme', () => {
  const outside = ROWS.filter((row) => Math.abs(speedError(row)) > SPEED_TOLERANCE + 1e-9);
  for (const row of outside) {
    assert.ok(row.atMinimum, `${rowId(row)}: ${row.requested} → ${reportSpeed(row.effective)} px/s without being at the minimum of one period per cycle`);
  }
  // Exactly the documented minimums may be outside the tolerance, and they must still be there.
  assert.deepEqual(outside.map(rowId).sort(), [...DOCUMENTED_MINIMUMS].sort());
});

// Dies with (.cache/illustration-inspired-overlay/mutations-boxes-f2.json): F2-3, fillSpeed 16 → 0 in
// block-sticker-pop-indigo-pop.json; F2-4, strokeSpeed 48 → 0 in border-sticker-pop-fine-line.json.
test('Speed: the table covers every theme, kind and size, and matches what the file reports', () => {
  for (const kind of SPEED_KINDS) {
    // A bare kit's only motion is the trembling line, which changes by whole drawings: it has no speed to ask for.
    for (const theme of SPEED_THEMES) {
      const {strokeMotion} = JSON.parse(readFileSync(new URL(`../presets/${kind}-${theme}.json`, import.meta.url), 'utf8')) as {strokeMotion: string};
      assert.equal(strokeMotion === 'tremble', isBareKit(theme), `${kind}-${theme}`);
    }
    // A kit's box styles (KIT_BOX_STYLES) move too, each in every size, like the theme's main preset.
    for (const preset of SPEED_THEMES.flatMap((theme) => themePresetNames(kind, theme))) {
      const rows = ROWS.filter((row) => row.preset === preset);
      // Every other theme moves something in every kind: a still preset would not need this test.
      assert.deepEqual([...new Set(rows.map((row) => row.size))], isBareKit(preset.slice(kind.length + 1)) ? [] : sizesForKind(kind).map((size) => size.id), preset);
    }
  }
  // The sidecar, the export log and the pack manifest report the same speeds (one decimal).
  for (const row of ROWS) {
    if (row.reported === null) continue;
    assert.equal(row.reported, reportSpeed(row.effective), rowId(row));
  }
});

test('Speed: the cases that ran several times faster at the large sizes now follow the request', () => {
  const at = (preset: string, size: string, layer: SpeedRow['layer']) =>
    ROWS.find((row) => row.preset === preset && row.size === size && row.layer === layer)!;
  // The neon comets asked 160 px/s and ran ~735 on fullscreen, ~362 on chat-column; the chat's
  // gradient asked 16 and ran ~414. Their periods are fixed px now (or a sway, for the gradient).
  for (const [preset, size, layer] of [
    ['border-neon', 'fullscreen', 'stroke'], ['border-neon', 'webcam-16x9', 'stroke'], ['chat-neon', 'chat-column', 'stroke'],
    ['chat-neon', 'chat-column', 'fill'], ['block-glass', 'lower-third', 'stroke'], ['border-halloween', 'fullscreen-vertical', 'fill'],
  ] as const) {
    const row = at(preset, size, layer);
    assert.ok(Math.abs(speedError(row)) <= SPEED_TOLERANCE, `${rowId(row)}: ${reportSpeed(row.effective)} px/s`);
  }
  // The gradient's sway and the embers are exact; the glass sheens too unless they would merge.
  assert.equal(at('chat-neon', 'chat-column', 'fill').effective, 16);
  assert.equal(at('border-halloween', 'fullscreen-vertical', 'fill').effective, 40);
  assert.equal(at('chat-glass', 'chat-vertical', 'fill').effective, 60);
});
