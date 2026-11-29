import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  createTokyoDirectionD03,
  TOKYO_D03_BAND, TOKYO_D03_BAND_FRAGMENT, TOKYO_D03_BAND_VERTEX, TOKYO_D03_BANDS, TOKYO_D03_COLUMN, TOKYO_D03_COLUMNS, TOKYO_D03_DRONE,
  TOKYO_D03_DRONE_FRAGMENT,
  TOKYO_D03_DRONE_VERTEX, TOKYO_D03_EMITTER, TOKYO_D03_FONT, TOKYO_D03_GLYPHS, TOKYO_D03_PROJECTOR, TOKYO_D03_ROUTES, TOKYO_D03_SHEET,
  TOKYO_D03_SHEET_FRAGMENT, TOKYO_D03_SHEET_VERTEX, TOKYO_D03_SKY, TOKYO_D03_TRAIL, TOKYO_D03_WORDS,
  tokyoD03Atlas, tokyoD03BandAlpha, tokyoD03BandAround, tokyoD03BandMesh, tokyoD03BandProjector, tokyoD03Blocks, tokyoD03BlockUv,
  tokyoD03ColumnRig, tokyoD03ConeAlpha, tokyoD03DronePlace, tokyoD03DroneSlots, tokyoD03GlyphDot, tokyoD03Letters, tokyoD03SheetAlpha,
  tokyoD03SheetColor, tokyoD03SheetHead, tokyoD03Sheets, tokyoD03SheetScan, tokyoD03StreamRun, tokyoD03TowerHalf, tokyoD03TrailSpan,
} from '../src/backgrounds/tokyo/directions/d03';
import {TOKYO_DIRECTIONS} from '../src/backgrounds/tokyo/directions/index';
import {TOKYO_SKY_FRAGMENT, type TokyoBar} from '../src/backgrounds/tokyo/directions/shared';
import {linearRole} from '../src/backgrounds/tokyo/lights';
import {getTokyoPalette, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb} from '../src/backgrounds/tokyo/palette';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

const TAU = Math.PI * 2;
const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const close = (actual: number, expected: number, message: string, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not ${expected}`);
const closeAll = (actual: readonly number[], expected: readonly number[], message: string, tolerance = 1e-9) => {
  assert.equal(actual.length, expected.length, `${message}: length`);
  actual.forEach((value, index) => close(value, expected[index]!, `${message}[${index}]`, tolerance));
};
const bar = (actual: TokyoBar, position: readonly number[], size: readonly number[], message: string, tolerance = 1e-9) => {
  closeAll(actual.position, position, `${message} position`, tolerance);
  closeAll(actual.size, size, `${message} size`, tolerance);
};
/** Central difference of a function of the phase. */
const speed = (value: (phase: number) => number, phase: number) => (value(phase + 1e-4) - value(phase - 1e-4)) / 2e-4;

/** The fixed share of the looks, ported to 64-bit integers: an oracle that shares no code with `tokyoShare`. */
const port = (a: number, b: number, c: number) => {
  const mask = 0xffffffffn;
  const word = (value: number) => BigInt.asUintN(32, BigInt(value));
  const times = (x: bigint, y: bigint) => (x * y) & mask;
  let h = (times(word(a + 11), 374761393n) + times(word(b + 7), 668265263n) + times(word(c + 3), 1274126177n)) & mask;
  h = times(h ^ (h >> 13n), 1103515245n);
  return Number(h ^ (h >> 16n)) / 4294967296;
};

test('Tokyo look d03: the dot font draws the letters of generic words, and nothing else', () => {
  // The four values a Python port printed for the d01 test.
  close(port(0, 0, 0), 0.524741076, 'port(0, 0, 0)', 1e-9);
  close(port(12, 41, 9), 0.714853928, 'port(12, 41, 9)', 1e-9);
  assert.deepEqual(TOKYO_D03_FONT, {cols: 5, rows: 7, cellWidth: 7, cellHeight: 9, left: 1, top: 1, edge: [0.35, 0.65]});
  assert.deepEqual([...TOKYO_D03_WORDS], ['DATA', 'LINK', 'SYNC', 'OPEN', 'INFO', 'NEXT', 'LIVE', '24H']);
  // Lit dots per glyph, counted by hand on the drawings.
  const dots: Record<string, number> = {A: 18, C: 13, D: 18, E: 18, F: 14, H: 17, I: 11, K: 14, L: 11, N: 17, O: 16, P: 15, S: 15, T: 11, V: 13, X: 13, Y: 10, 2: 14, 4: 14};
  assert.deepEqual(Object.keys(TOKYO_D03_GLYPHS).sort(), Object.keys(dots).sort());
  assert.deepEqual([...new Set(TOKYO_D03_WORDS.join(''))].sort(), Object.keys(dots).sort(), 'every glyph is used by a word and every letter has a glyph');
  for (const [letter, count] of Object.entries(dots)) {
    const rows = TOKYO_D03_GLYPHS[letter]!.split(' ');
    assert.equal(rows.length, 7, `${letter} rows`);
    for (const row of rows) assert.match(row, /^[#.]{5}$/, `${letter} row`);
    let lit = 0;
    for (let y = -1; y <= 7; y++) for (let x = -1; x <= 5; x++) lit += tokyoD03GlyphDot(letter, x, y);
    assert.equal(lit, count, `${letter} dots`);
  }
  // Every drawing, dot by dot, as one number per glyph (dot x of row y is bit 5y + x): printed by a Python port that
  // parsed the glyph table on 2026-11-28, after the letters were read on the still. A redrawn glyph has to change it here.
  const shapes: Record<string, number> = {2: 33357578798, 4: 8891181448, A: 18842895918, C: 15603893806, D: 16694953519, E: 33321092159, F: 1108837439, H: 18842895921, I: 15170932878, K: 18560947505, L: 33320633377, N: 18842703473, O: 15621211694, P: 1108854319, S: 16660235326, T: 4433514655, V: 4648912433, X: 18834663985, Y: 4433521201};
  for (const [letter, shape] of Object.entries(shapes)) {
    let value = 0;
    for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) value += tokyoD03GlyphDot(letter, x, y) * 2 ** (y * 5 + x);
    assert.equal(value, shape, `${letter} drawing`);
  }
  assert.equal(Object.keys(shapes).length, 19);
  // The A: a bar on top without its corners, the cross bar on the fourth row, open at the foot.
  assert.deepEqual([0, 1, 2, 3, 4].map((x) => tokyoD03GlyphDot('A', x, 0)), [0, 1, 1, 1, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((x) => tokyoD03GlyphDot('A', x, 3)), [1, 1, 1, 1, 1]);
  assert.deepEqual([0, 1, 2, 3, 4].map((x) => tokyoD03GlyphDot('A', x, 6)), [1, 0, 0, 0, 1]);
  // The L: a stem on the left (x, then y) and a foot.
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((y) => tokyoD03GlyphDot('L', 0, y)), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((y) => tokyoD03GlyphDot('L', 4, y)), [0, 0, 0, 0, 0, 0, 1]);
  // Outside the glyph, and a space, are dark; an unknown letter is refused with the way out.
  assert.deepEqual([tokyoD03GlyphDot('T', -1, 0), tokyoD03GlyphDot('T', 5, 0), tokyoD03GlyphDot('T', 2, -1), tokyoD03GlyphDot('T', 2, 7)], [0, 0, 0, 0]);
  assert.deepEqual([tokyoD03GlyphDot('T', 0, 0), tokyoD03GlyphDot('T', 4, 0), tokyoD03GlyphDot('T', 2, 6)], [1, 1, 1]);
  assert.equal(tokyoD03GlyphDot(' ', 2, 3), 0);
  assert.throws(() => tokyoD03GlyphDot('Q', 0, 0), /Tokyo look d03 has no glyph for "Q"; add it to TOKYO_D03_GLYPHS or use another word\./);
});

test('Tokyo look d03: a run of cells carries whole words with one blank between them, never a cut word', () => {
  assert.equal(tokyoD03Letters(0, 12), 'DATA LINK   ');
  assert.equal(tokyoD03Letters(1, 12), 'LINK SYNC   ');
  assert.equal(tokyoD03Letters(2, 7), 'SYNC   ');
  assert.equal(tokyoD03Letters(4, 13), 'INFO NEXT 24H');
  assert.equal(tokyoD03Letters(7, 13), '24H DATA LINK');
  assert.equal(tokyoD03Letters(8, 8), 'DATA 24H');
  assert.equal(tokyoD03Letters(0, 30), 'DATA LINK SYNC OPEN INFO NEXT ');
  assert.equal(tokyoD03Letters(0, 4), 'DATA');
  assert.equal(tokyoD03Letters(0, 3), '24H');
  assert.equal(tokyoD03Letters(0, 2), '  ');
  // More cells than the eight words take: the list starts over. A word that only fits after seven others missed still goes in.
  assert.equal(tokyoD03Letters(0, 43), 'DATA LINK SYNC OPEN INFO NEXT LIVE 24H DATA');
  assert.equal(tokyoD03Letters(7, 7), '24H 24H');
  // The lettering of the look: the columns read down, the bands read around and end on a blank, so they wrap clean.
  const blocks = tokyoD03Blocks();
  assert.deepEqual(blocks.map((block) => [block.x, block.cols, block.rows]), [
    [0, 2, 12], [14, 2, 7], [28, 2, 13], [42, 2, 13], [56, 1, 8], [63, 1, 7], [70, 30, 1], [280, 29, 1], [483, 26, 1], [665, 24, 1],
  ]);
  // The second column of letters of a sheet starts three words after the first: DATA LINK beside OPEN INFO.
  assert.deepEqual(blocks[0]!.lines, ['DO', 'AP', 'TE', 'AN', '  ', 'LI', 'IN', 'NF', 'KO', '  ', '  ', '  ']);
  assert.deepEqual(blocks[1]!.lines, ['SN', 'YE', 'NX', 'CT', '  ', '  ', '  ']);
  // D2 is INFO NEXT 24H beside 24H DATA LINK: one word apart, both columns ended on 24H and read 22 / 44 / HH.
  assert.deepEqual(blocks[2]!.lines.join('|'), 'I2|N4|FH|O | D|NA|ET|XA|T | L|2I|4N|HK');
  assert.deepEqual(blocks[3]!.lines.join('|'), 'LL|II|VN|EK|  |2S|4Y|HN| C|D |A2|T4|AH');
  // No sheet shows a word beside itself: the words of its two columns of letters never start on the same line.
  for (const block of blocks.slice(0, 4)) {
    const starts = [0, 1].map((col) => {
      const down = block.lines.map((line) => line[col]!).join('');
      return [...down.matchAll(/\S+/g)].map((word) => `${word.index}:${word[0]}`);
    });
    assert.deepEqual(starts[0]!.filter((word) => starts[1]!.includes(word)), [], `block at ${block.x}`);
  }
  assert.deepEqual(blocks[4]!.lines.join(''), 'DATA 24H');
  assert.deepEqual(blocks[5]!.lines.join(''), 'SYNC   ');
  assert.deepEqual(blocks.slice(6).map((block) => block.lines), [
    ['DATA LINK SYNC OPEN INFO NEXT '], ['SYNC OPEN INFO NEXT LIVE 24H '], ['INFO NEXT LIVE 24H DATA   '], ['LIVE 24H DATA LINK SYNC '],
  ]);
  for (const block of blocks.slice(6)) assert.equal(block.lines[0]!.at(-1), ' ', 'a band ends on a blank');
});

test('Tokyo look d03: the lettering texture holds every block from the bottom up, with a margin around each letter', () => {
  const atlas = tokyoD03Atlas();
  assert.deepEqual([atlas.width, atlas.height, atlas.data.length], [833, 117, 833 * 117]);
  const at = (x: number, y: number) => atlas.data[y * 833 + x]!;
  const row = (y: number, from: number, to: number) => Array.from({length: to - from}, (_, i) => at(from + i, y));
  // Column E1 is 12 letters tall (108 texels): its first line, `DO`, is at the top. The top texel row of a cell is margin.
  assert.deepEqual(row(107, 0, 14), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // First dot row of D (####.) and of O (.###.), each after one texel of margin on the left.
  assert.deepEqual(row(106, 0, 14), [0, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 0, 0]);
  // Second dot row: D is #...#, O is #...#
  assert.deepEqual(row(105, 0, 14), [0, 255, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 255, 0]);
  // Last dot row: D is ####., O is .###.; under it, a texel row of margin.
  assert.deepEqual(row(100, 0, 14), [0, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 0, 0]);
  assert.deepEqual(row(99, 0, 14), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // The second line of E1 is `AP`: the top of the A (.###.) and of the P (####.).
  assert.deepEqual(row(97, 0, 14), [0, 0, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 0, 0]);
  // Its three last lines are blank: nothing lit in the 27 texel rows at the bottom.
  for (let y = 0; y < 27; y++) assert.equal(row(y, 0, 14).some((value) => value !== 0), false, `E1 bottom row ${y}`);
  // The first band is one line at the bottom: D, A, T, A... from texel 70. Over its 9 rows the texture is empty there.
  assert.deepEqual(row(7, 70, 84), [0, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 0, 0]);
  assert.deepEqual(row(8, 70, 84), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(row(0, 70, 84), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  let band = 0;
  let over = 0;
  for (let x = 70; x < 280; x++) {
    for (let y = 0; y < 117; y++) {
      if (y < 9) band += at(x, y) / 255;
      else over += at(x, y);
    }
  }
  // DATA 65, LINK 53, SYNC 55, OPEN 66, INFO 58, NEXT 59 lit dots.
  assert.equal(band, 65 + 53 + 55 + 66 + 58 + 59);
  assert.equal(over, 0);
  assert.equal(atlas.data.every((value) => value === 0 || value === 255), true);
  // Where a block sits in the texture.
  closeAll(tokyoD03BlockUv({x: 0, cols: 2, rows: 12, lines: []}, atlas), [0, 14 / 833, 108 / 117], 'E1 block');
  closeAll(tokyoD03BlockUv({x: 70, cols: 30, rows: 1, lines: []}, atlas), [70 / 833, 210 / 833, 9 / 117], 'first band block');
  closeAll(tokyoD03BlockUv({x: 10, cols: 3, rows: 2, lines: []}, {width: 100, height: 50}), [0.1, 0.21, 0.36], 'a block in another texture');
});

test('Tokyo look d03: six lettering columns hang over the pavement, each thrown by an emitter held by the wall', () => {
  assert.deepEqual(TOKYO_D03_COLUMNS.map((c) => [c.name, c.side, c.z, c.bottom, c.top, c.role, c.cols, c.rows, c.streams, c.gain]), [
    ['E1', -1, -13, 15.5, 31, 0, 2, 12, 2, 1.15],
    ['D1', 1, -14.5, 15.5, 24.5, 1, 2, 7, 3, 1.15],
    ['D2', 1, -27, 18, 35, 0, 2, 13, 2, 1.05],
    ['E3', -1, -42.5, 21.5, 38, 1, 2, 13, 3, 1],
    ['D4', 1, -57, 27, 41, 0, 1, 8, 2, 0.95],
    ['E5', -1, -72, 30, 42.5, 0, 1, 7, 3, 0.9],
  ]);
  assert.deepEqual(TOKYO_D03_COLUMN, {x: 8.55, width: 1.7, wall: 10});
  assert.deepEqual(TOKYO_D03_EMITTER, {eyeZ: 19, grow: 0.0095, thick: 0.3, deep: 1.3, bite: 0.1, plate: 0.2, plateTall: 3, plateDeep: 2, strip: 0.35, stripDeep: 0.8, stripGain: 1.5});
  // Roofs of the buildings the columns hang on (city generator): E1 32, D1 25, D2 36, E3 39, D4 42, E5 43 m.
  const roofs = [32, 25, 36, 39, 42, 43];
  TOKYO_D03_COLUMNS.forEach((column, index) => {
    assert.ok(column.top < roofs[index]!, `${column.name} stays under its roof`);
    assert.ok(column.bottom > 14.8, `${column.name} clears the balconies`);
    assert.ok(Number.isInteger(column.streams), `${column.name} runs whole streams`);
  });
  // E1, 32 m from the eye: 0.304 m thick. The strip of light (0.1064 m) sits between the arm and the foot of the sheet.
  const near = tokyoD03ColumnRig(TOKYO_D03_COLUMNS[0]);
  bar(near.sheet, [-8.55, 23.25, -13], [1.7, 15.5, 0], 'E1 sheet');
  bar(near.arm, [-8.9, 15.2416, -13], [2.4, 0.304, 0.3952], 'E1 arm');
  bar(near.plate, [-9.9, 15.2416, -13], [0.2, 0.912, 0.608], 'E1 plate');
  bar(near.strip, [-8.55, 15.4468, -13], [1.7, 0.1064, 0.2432], 'E1 strip');
  // E5, 91 m from the eye: 0.8645 m thick, so it still reads from the camera.
  const far = tokyoD03ColumnRig(TOKYO_D03_COLUMNS[5]);
  bar(far.sheet, [-8.55, 36.25, -72], [1.7, 12.5, 0], 'E5 sheet');
  bar(far.arm, [-8.9, 29.265175, -72], [2.4, 0.8645, 1.12385], 'E5 arm');
  bar(far.plate, [-9.9, 29.265175, -72], [0.2, 2.5935, 1.729], 'E5 plate');
  bar(far.strip, [-8.55, 29.8487125, -72], [1.7, 0.302575, 0.6916], 'E5 strip');
  // On the right side everything mirrors; closer than 31.6 m the emitter keeps its 0.3 m.
  const right = tokyoD03ColumnRig({side: 1, z: 0, bottom: 10, top: 12});
  bar(right.sheet, [8.55, 11, 0], [1.7, 2, 0], 'right sheet');
  bar(right.arm, [8.9, 9.745, 0], [2.4, 0.3, 0.39], 'right arm');
  bar(right.plate, [9.9, 9.745, 0], [0.2, 0.9, 0.6], 'right plate');
  bar(right.strip, [8.55, 9.9475, 0], [1.7, 0.105, 0.24], 'right strip');
  // Held: the arm starts inside the wall, ends at the inner edge of the sheet, the strip touches the arm and the sheet.
  for (const column of TOKYO_D03_COLUMNS) {
    const rig = tokyoD03ColumnRig(column);
    const reach = [Math.abs(rig.arm.position[0]) - rig.arm.size[0] / 2, Math.abs(rig.arm.position[0]) + rig.arm.size[0] / 2];
    close(reach[0]!, 7.7, `${column.name} arm reaches the inner edge of the sheet`);
    close(reach[1]!, 10.1, `${column.name} arm bites the wall`);
    close(rig.strip.position[1] + rig.strip.size[1] / 2, column.bottom, `${column.name} strip ends at the foot of the sheet`);
    close(rig.strip.position[1] - rig.strip.size[1] / 2, rig.arm.position[1] + rig.arm.size[1] / 2, `${column.name} strip stands on the arm`);
    close(Math.abs(rig.plate.position[0]) + rig.plate.size[0] / 2, 10, `${column.name} plate is on the wall`);
    assert.ok(rig.plate.size[1] > rig.arm.size[1] && rig.plate.size[2] > rig.arm.size[2], `${column.name} plate is larger than the arm`);
    assert.ok(Math.abs(rig.sheet.position[0]) - rig.sheet.size[0] / 2 > 7.04, `${column.name} stays over the pavement`);
  }
});

test('Tokyo look d03: the head of a stream runs down the sheet a whole number of times and closes the loop', () => {
  assert.deepEqual(TOKYO_D03_SHEET, {
    ghost: 0.2, tail: 0.7, tailPower: 3, head: 0.9, headWhite: 0.7, headLift: 0.3, field: 0.04, scanDepth: 0.3, scanLines: 3, scanTurns: 2,
    edge: 0.03, edgeAlpha: 0.16, fadeTop: 0.15, foot: 0.3, footLength: 1.6,
  });
  close(tokyoD03StreamRun(3, 12, 2, 0.1, 0), 0.15, 'row 3 of 12 at the start');
  close(tokyoD03StreamRun(3, 12, 2, 0.1, TAU / 4), 0.65, 'a quarter of the loop later, two streams');
  close(tokyoD03StreamRun(0, 12, 3, 0.25, 0), 0.75, 'the offset alone');
  close(tokyoD03StreamRun(6, 12, 3, 0, TAU / 12), 0.25, 'three streams');
  for (const phase of [0, 0.7, 2.9, 5.1]) {
    for (const streams of [2, 3]) {
      const run = (at: number) => tokyoD03StreamRun(5, 12, streams, 0.13, at);
      close(run(phase + TAU), run(phase), `repeats at phase ${phase}`, 1e-9);
      close(speed(run, phase), -streams / TAU, `speed at ${phase}`, 1e-6);
      // The head moves down: one row lower one row-time later.
      close(tokyoD03StreamRun(6, 12, streams, 0.13, phase + TAU / (12 * streams)), run(phase), `the head moves down at ${phase}`, 1e-9);
      assert.ok(run(phase) >= 0 && run(phase) < 1);
    }
  }
  // Scan lines: three per row of letters, climbing twice per loop.
  close(tokyoD03SheetScan(0, 12, 0), 0.7, 'scan at the foot');
  close(tokyoD03SheetScan(1 / 144, 12, 0), 1, 'scan crest');
  close(tokyoD03SheetScan(1 / 144, 12, Math.PI / 2), 0.4, 'scan trough half a line later');
  close(tokyoD03SheetScan(3 / 144, 12, 0), 0.4, 'scan trough');
  // The lines climb: an eighth of the loop in, the trough that was a quarter of a line under the foot has reached it.
  close(tokyoD03SheetScan(0, 12, Math.PI / 4), 0.4, 'the trough reaches the foot');
  close(tokyoD03SheetScan(2 / 144, 12, Math.PI / 4), 1, 'and the crest is a quarter of a line higher');
  close(tokyoD03SheetScan(0.37, 7, 1.1 + TAU), tokyoD03SheetScan(0.37, 7, 1.1), 'scan repeats', 1e-9);
  close(speed((phase) => tokyoD03SheetScan(0.37, 7, phase), TAU), speed((phase) => tokyoD03SheetScan(0.37, 7, phase), 0), 'scan speed at the seam', 1e-6);
  // The head: the last tenth of the run, only on a letter.
  close(tokyoD03SheetHead(0.8, 0.95), 0.4, 'half way into the head');
  close(tokyoD03SheetHead(1, 0.9), 0, 'before the head');
  close(tokyoD03SheetHead(1, 1), 1, 'at the head');
  close(tokyoD03SheetHead(0, 1), 0, 'no letter, no head');
  // Opacity, term by term (letter, field, edge, foot glow, fade at the top).
  const point = {ink: 1, run: 0.5, scan: 1, across: 0.5, lift: 0.5, height: 3.2};
  close(tokyoD03SheetAlpha(point), 0.2 + 0.7 * 0.125 + 0.04 + 0.3 * Math.exp(-1), 'a letter half way up the tail');
  close(tokyoD03SheetAlpha({...point, ink: 0}), 0.04 + 0.3 * Math.exp(-1), 'between letters');
  close(tokyoD03SheetAlpha({...point, ink: 0, scan: 0.4}), 0.016 + 0.3 * Math.exp(-1), 'a scan trough');
  close(tokyoD03SheetAlpha({...point, ink: 0, height: 6.4}), 0.04 + 0.3 * Math.exp(-2), 'a taller sheet');
  close(tokyoD03SheetAlpha({...point, ink: 0, lift: 0.25}), 0.04 + 0.3 * Math.exp(-0.5), 'nearer the emitter');
  close(tokyoD03SheetAlpha({...point, ink: 0, across: 0.02}), 0.2 + 0.3 * Math.exp(-1), 'left edge');
  close(tokyoD03SheetAlpha({...point, ink: 0, across: 0.98}), 0.2 + 0.3 * Math.exp(-1), 'right edge');
  close(tokyoD03SheetAlpha({...point, ink: 0, across: 0.04}), 0.04 + 0.3 * Math.exp(-1), 'inside the left edge');
  close(tokyoD03SheetAlpha({...point, ink: 0, across: 0.96}), 0.04 + 0.3 * Math.exp(-1), 'inside the right edge');
  close(tokyoD03SheetAlpha({...point, run: 1, lift: 0.84, height: 0}), 1, 'the head over the emitter glow clamps at 1');
  close(tokyoD03SheetAlpha({...point, run: 0, lift: 0.925, height: 0}), (0.2 + 0.04 + 0.3) * 0.5, 'half faded');
  close(tokyoD03SheetAlpha({...point, lift: 1}), 0, 'gone at the top');
  close(tokyoD03SheetAlpha({...point, lift: 0.85, height: 0, run: 0}), 0.54, 'whole until the fade starts');
  // Colour: the tint, whitened by 70% and lifted by 30% at the head.
  closeAll(tokyoD03SheetColor([0.2, 0.4, 0.6], [1, 1, 1], 0), [0.2, 0.4, 0.6], 'tint');
  closeAll(tokyoD03SheetColor([0.2, 0.4, 0.6], [1, 1, 1], 0.5), [0.552, 0.7015, 0.851], 'half head');
  closeAll(tokyoD03SheetColor([0.2, 0.4, 0.6], [0.8, 0.9, 1], 1), [(0.2 + 0.6 * 0.7) * 1.3, (0.4 + 0.5 * 0.7) * 1.3, (0.6 + 0.4 * 0.7) * 1.3], 'head');
  for (const text of [
    'smoothstep(0.35, 0.65, texture2D(uLettering, vec2(vAtlas.x + vUv.x * vAtlas.y, vUv.y * vAtlas.z)).r)',
    'vec2 id = floor(vUv * vGrid.xy);',
    'float offset = mix(vStream.y, vStream.z, step(0.5, id.x));',
    'fract((vGrid.y - 1.0 - id.y) / vGrid.y - vStream.x * uPhase / TAU - offset)',
    'smoothstep(0.9, 1.0, run) * ink',
    '0.7 + 0.3 * sin(TAU * vUv.y * vGrid.y * 3.0 - 2.0 * uPhase)',
    'step(vUv.x, 0.03) + step(0.97, vUv.x)',
    '1.0 - smoothstep(0.85, 1.0, vUv.y)',
    '0.3 * exp(-vUv.y * vGrid.z / 1.6)',
    '(ink * (0.2 + 0.7 * pow(run, 3.0)) + 0.04 * scan + 0.16 * edge + foot) * fade',
    'mix(vTint, uWhite, head * 0.7) * (1.0 + 0.3 * head)',
    'gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));',
    'const float TAU = 6.28318530718;',
  ]) assert.ok(TOKYO_D03_SHEET_FRAGMENT.includes(text), `the sheet shader holds: ${text}`);
  assert.ok(TOKYO_D03_SHEET_VERTEX.includes('vUv = uv; vGrid = grid; vStream = stream; vAtlas = atlas; vTint = tint;'));
  assert.ok(TOKYO_D03_SHEET_VERTEX.includes('gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);'));
});

test('Tokyo look d03: every sheet is in one mesh, the farthest first, with its letters, streams and look', () => {
  const sheets = tokyoD03Sheets();
  assert.deepEqual([sheets.position.length, sheets.uv.length, sheets.grid.length, sheets.stream.length, sheets.atlas.length, sheets.look.length, sheets.index.length], [72, 48, 72, 72, 72, 48, 36]);
  // E5 first (z -72), E1 last (z -13).
  closeAll(sheets.position.slice(0, 12), [-9.4, 30, -72, -7.7, 30, -72, -7.7, 42.5, -72, -9.4, 42.5, -72], 'E5 corners');
  closeAll(sheets.position.slice(60, 72), [-9.4, 15.5, -13, -7.7, 15.5, -13, -7.7, 31, -13, -9.4, 31, -13], 'E1 corners');
  closeAll(sheets.position.slice(12, 18), [7.7, 27, -57, 9.4, 27, -57], 'D4 foot');
  assert.deepEqual(Array.from({length: 6}, (_, slot) => sheets.position[slot * 12 + 2]), [-72, -57, -42.5, -27, -14.5, -13]);
  for (let slot = 0; slot < 6; slot++) assert.deepEqual(sheets.uv.slice(slot * 8, slot * 8 + 8), [0, 0, 1, 0, 1, 1, 0, 1], `uv of sheet ${slot}`);
  assert.deepEqual(sheets.index.slice(0, 6), [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(sheets.index.slice(30, 36), [20, 21, 22, 20, 22, 23]);
  // Per corner: columns of letters, rows, height in metres; streams and the head offset of each column of letters.
  for (let corner = 0; corner < 4; corner++) {
    closeAll(sheets.grid.slice(corner * 3, corner * 3 + 3), [1, 7, 12.5], `E5 grid ${corner}`);
    closeAll(sheets.stream.slice(corner * 3, corner * 3 + 3), [3, port(5, 0, 17), port(5, 1, 17)], `E5 stream ${corner}`);
    closeAll(sheets.atlas.slice(corner * 3, corner * 3 + 3), [63 / 833, 7 / 833, 63 / 117], `E5 atlas ${corner}`);
    closeAll(sheets.look.slice(corner * 2, corner * 2 + 2), [0, 0.9], `E5 look ${corner}`);
    closeAll(sheets.grid.slice(60 + corner * 3, 63 + corner * 3), [2, 12, 15.5], `E1 grid ${corner}`);
    closeAll(sheets.stream.slice(60 + corner * 3, 63 + corner * 3), [2, port(0, 0, 17), port(0, 1, 17)], `E1 stream ${corner}`);
    closeAll(sheets.atlas.slice(60 + corner * 3, 63 + corner * 3), [0, 14 / 833, 108 / 117], `E1 atlas ${corner}`);
    closeAll(sheets.look.slice(40 + corner * 2, 42 + corner * 2), [0, 1.15], `E1 look ${corner}`);
    // E3 (third from the far end) is the hot colour; D1 (fifth) too.
    closeAll(sheets.look.slice(16 + corner * 2, 18 + corner * 2), [1, 1], `E3 look ${corner}`);
    closeAll(sheets.look.slice(32 + corner * 2, 34 + corner * 2), [1, 1.15], `D1 look ${corner}`);
    closeAll(sheets.atlas.slice(48 + corner * 3, 51 + corner * 3), [14 / 833, 14 / 833, 63 / 117], `D1 atlas ${corner}`);
  }
  assert.notEqual(port(0, 0, 17), port(0, 1, 17), 'the two columns of letters of a sheet run apart');
});

test('Tokyo look d03: four lettering bands turn around the tower, each thrown by a projector collar through a cone of light', () => {
  assert.deepEqual(TOKYO_D03_BANDS.map((b) => [b.y, b.radius, b.height, b.tilt, b.turns, b.role, b.segments, b.gain, b.emitter]), [
    [45, 7.4, 3, 0.1, 1, 0, 30, 1.2, 41.5],
    [52, 6.2, 2.6, -0.14, -2, 1, 29, 1.2, 49],
    [59.6, 5.2, 2.4, 0.08, 1, 0, 26, 1.3, 56.6],
    [68.6, 3.6, 1.8, -0.1, -1, 0, 24, 1.4, 65.6],
  ]);
  assert.deepEqual(TOKYO_D03_BAND, {
    sides: 96, letter: [0.22, 0.86], ink: 0.85, ticks: 2, tick: [0.07, 0.15], tickAlpha: 0.4, rim: [0.05, 0.94], rimAlpha: 0.9, rimWhite: 0.35, field: 0.07, back: 0.4,
  });
  assert.deepEqual(TOKYO_D03_PROJECTOR, {proud: 0.5, tall: 0.7, strip: 0.3, stripGain: 1.2, cone: 0.26, conePower: 1.5, rays: 12, rayDepth: 0.4});
  // The tower (city generator): body 5.2 x 5.4 up to 55 m, crown 3.8 x 4.1 up to 66.5 m.
  closeAll(tokyoD03TowerHalf(41.5), [2.6, 2.7], 'body');
  closeAll(tokyoD03TowerHalf(54.99), [2.6, 2.7], 'top of the body');
  closeAll(tokyoD03TowerHalf(55), [1.9, 2.05], 'foot of the crown', 1e-9);
  closeAll(tokyoD03TowerHalf(65.6), [1.9, 2.05], 'crown', 1e-9);
  // First projector, on the body: half a metre proud of the wall all around, the strip on top, the cone from the strip.
  const first = tokyoD03BandProjector(TOKYO_D03_BANDS[0]);
  bar(first.collar, [-2, 41.5, -110], [6.2, 0.7, 6.4], 'first collar');
  bar(first.strip, [-2, 42, -110], [6.2, 0.3, 6.4], 'first strip');
  close(first.apex.y, 42.15, 'first apex height');
  close(first.apex.radius, 3.1, 'first apex radius');
  const third = tokyoD03BandProjector(TOKYO_D03_BANDS[2]);
  bar(third.collar, [-2, 56.6, -110], [4.8, 0.7, 5.1], 'third collar');
  bar(third.strip, [-2, 57.1, -110], [4.8, 0.3, 5.1], 'third strip');
  close(third.apex.y, 57.25, 'third apex height');
  close(third.apex.radius, 2.4, 'third apex radius');
  // Every projector is on the tower (under the top of the crown), clear of the model's rings (y 55.85 and 63.25), and
  // its cone climbs outwards to the lower rim of its band. Nothing reaches down to y 37, the calm centre of the frame.
  for (const band of TOKYO_D03_BANDS) {
    const projector = tokyoD03BandProjector(band);
    assert.ok(projector.apex.y <= 66.5, 'the projector is on the tower');
    assert.ok(projector.apex.y < band.y - band.height / 2 - 1, 'the cone climbs at least a metre');
    assert.ok(projector.apex.radius < band.radius - 1, 'the cone opens');
    assert.ok(band.emitter - 0.35 > 37, 'over the calm centre');
    for (const ring of [55.85, 63.25]) assert.ok(Math.abs(band.emitter - ring) > 0.6 && Math.abs(band.y - ring) > band.height / 2 + 0.3, 'clear of the rings of the model');
    assert.ok(Number.isInteger(band.turns) && Number.isInteger(band.segments), 'whole turns, whole letters');
  }
  // The mesh of the first band: 97 sides of four corners (band foot, band top, cone foot, cone top).
  const mesh = tokyoD03BandMesh(TOKYO_D03_BANDS[0]);
  assert.deepEqual([mesh.position.length, mesh.uv.length, mesh.part.length, mesh.index.length], [97 * 12, 97 * 8, 97 * 4, 96 * 12]);
  closeAll(mesh.position.slice(0, 12), [0, -1.5, 7.4, 0, 1.5, 7.4, 0, -2.85, 3.1, 0, -1.5, 7.4], 'side 0', 1e-9);
  closeAll(mesh.position.slice(24 * 12, 25 * 12), [7.4, -1.5, 0, 7.4, 1.5, 0, 3.1, -2.85, 0, 7.4, -1.5, 0], 'a quarter around: to the right', 1e-9);
  closeAll(mesh.position.slice(48 * 12, 49 * 12), [0, -1.5, -7.4, 0, 1.5, -7.4, 0, -2.85, -3.1, 0, -1.5, -7.4], 'half way around: behind', 1e-9);
  closeAll(mesh.position.slice(96 * 12), [0, -1.5, 7.4, 0, 1.5, 7.4, 0, -2.85, 3.1, 0, -1.5, 7.4], 'the last side closes on the first', 1e-9);
  assert.deepEqual(mesh.uv.slice(24 * 8, 25 * 8), [0.25, 0, 0.25, 1, 0.25, 0, 0.25, 1]);
  assert.deepEqual(mesh.uv.slice(96 * 8), [1, 0, 1, 1, 1, 0, 1, 1]);
  assert.deepEqual(mesh.part.slice(0, 8), [0, 0, 1, 1, 0, 0, 1, 1]);
  assert.deepEqual(mesh.index.slice(0, 12), [0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3]);
  assert.deepEqual(mesh.index.slice(95 * 12), [380, 384, 385, 380, 385, 381, 382, 386, 387, 382, 387, 383]);
  // Every triangle winds counter-clockwise seen from outside: its normal points away from the axis.
  for (let triangle = 0; triangle < mesh.index.length; triangle += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => new THREE.Vector3().fromArray(mesh.position, mesh.index[triangle + corner]! * 3)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    const centre = a.clone().add(b).add(c);
    assert.ok(normal.x * centre.x + normal.z * centre.z > 0, `triangle ${triangle / 3} faces out`);
  }
  // Another band: its own radius, height and drop to the projector.
  const other = tokyoD03BandMesh({y: 20, radius: 2, height: 1, emitter: 10});
  closeAll(other.position.slice(24 * 12, 25 * 12), [2, -0.5, 0, 2, 0.5, 0, 3.1, 10.65 - 20, 0, 2, -0.5, 0], 'another band', 1e-9);

  // The lettering turns with the loop, a whole number of times.
  close(tokyoD03BandAround(0.3, 1, TAU / 4), 0.55, 'one turn');
  close(tokyoD03BandAround(0.3, -2, TAU / 4), 0.8, 'two turns the other way');
  close(tokyoD03BandAround(0.9, 1, TAU / 4), 0.15, 'wraps');
  for (const turns of [1, -2, -1]) {
    close(tokyoD03BandAround(0.3, turns, 1.7 + TAU), tokyoD03BandAround(0.3, turns, 1.7), `band repeats with ${turns} turns`, 1e-9);
    close(speed((phase) => tokyoD03BandAround(0.3, turns, phase), 1.7), turns / TAU, `band speed with ${turns} turns`, 1e-6);
  }
  // Opacity up the band: rim, ruler of ticks, gap, letters, gap, rim.
  const at = {ink: 1, around: 0, lift: 0.5, segments: 30, front: true};
  close(tokyoD03BandAlpha(at), 0.92, 'a letter');
  close(tokyoD03BandAlpha({...at, front: false}), 0.368, 'a letter on the far half');
  close(tokyoD03BandAlpha({...at, ink: 0}), 0.07, 'between letters');
  close(tokyoD03BandAlpha({...at, lift: 0.22}), 0.92, 'the foot of the letters');
  close(tokyoD03BandAlpha({...at, lift: 0.86}), 0.92, 'the top of the letters');
  close(tokyoD03BandAlpha({...at, lift: 0.2}), 0.07, 'under the letters');
  close(tokyoD03BandAlpha({...at, lift: 0.9}), 0.07, 'over the letters');
  close(tokyoD03BandAlpha({...at, lift: 0.1, around: 0.0125}), 0.47, 'a tick');
  close(tokyoD03BandAlpha({...at, lift: 0.1, around: 0.004}), 0.07, 'between ticks');
  close(tokyoD03BandAlpha({...at, lift: 0.1, around: 0.0125, segments: 15}), 0.07, 'ticks follow the letters');
  close(tokyoD03BandAlpha({...at, lift: 0.1, around: 0.0125 + 1 / 60}), 0.47, 'two ticks per letter');
  close(tokyoD03BandAlpha({...at, lift: 0.07, around: 0.0125}), 0.47, 'the foot of a tick');
  close(tokyoD03BandAlpha({...at, lift: 0.15, around: 0.0125}), 0.47, 'the top of a tick');
  close(tokyoD03BandAlpha({...at, lift: 0.06, around: 0.0125}), 0.07, 'under the ticks');
  close(tokyoD03BandAlpha({...at, lift: 0.16, around: 0.0125}), 0.07, 'over the ticks');
  close(tokyoD03BandAlpha({...at, lift: 0.05}), 0.97, 'lower rim');
  close(tokyoD03BandAlpha({...at, lift: 0.94}), 0.97, 'upper rim');
  close(tokyoD03BandAlpha({...at, lift: 0.94, front: false}), 0.388, 'upper rim on the far half');
  // The cone: brightest at the projector, gone at the band, twelve soft rays around.
  close(tokyoD03ConeAlpha(0, 1 / 48, true), 0.26, 'a ray at the projector');
  close(tokyoD03ConeAlpha(0, 0, true), 0.208, 'between ray and gap');
  close(tokyoD03ConeAlpha(0, 3 / 48, true), 0.156, 'a gap');
  close(tokyoD03ConeAlpha(0, 1 / 48 + 1 / 12, true), 0.26, 'the next ray');
  close(tokyoD03ConeAlpha(0.75, 0, true), 0.026, 'three quarters up');
  close(tokyoD03ConeAlpha(1, 0, true), 0, 'at the band');
  // A hair past the band (the GPU extrapolates at the edge of a triangle): nothing, and never a NaN.
  assert.equal(tokyoD03ConeAlpha(1.01, 0, true), 0);
  close(tokyoD03ConeAlpha(0, 1 / 48, false), 0.104, 'on the far half');
  for (const text of [
    'float around = fract(vUv.x + uTurns * uPhase / TAU);',
    'float face = gl_FrontFacing ? 1.0 : 0.4;',
    'if (vPart > 0.5) {',
    'float rays = 0.6 + 0.4 * (0.5 + 0.5 * sin(TAU * around * 12.0));',
    'gl_FragColor = vec4(uColor * uGain, 0.26 * pow(max(1.0 - vUv.y, 0.0), 1.5) * rays * face);',
    'float zone = step(0.22, vUv.y) * step(vUv.y, 0.86);',
    'float up = clamp((vUv.y - 0.22) / (0.86 - 0.22), 0.0, 1.0);',
    'smoothstep(0.35, 0.65, texture2D(uLettering, vec2(uAtlas.x + around * uAtlas.y, up * uAtlas.z)).r) * zone;',
    'float ticks = step(0.5, fract(around * uSegments * 2.0)) * step(0.07, vUv.y) * step(vUv.y, 0.15);',
    'float rim = step(vUv.y, 0.05) + step(0.94, vUv.y);',
    'float alpha = (ink * 0.85 + ticks * 0.4 + rim * 0.9 + 0.07) * face;',
    'vec3 color = mix(uColor, uWhite, rim * 0.35);',
    'gl_FragColor = vec4(color * uGain, clamp(alpha, 0.0, 1.0));',
    'const float TAU = 6.28318530718;',
  ]) assert.ok(TOKYO_D03_BAND_FRAGMENT.includes(text), `the band shader holds: ${text}`);
  // The cone ends its branch: without the return the band would be drawn over it.
  assert.match(TOKYO_D03_BAND_FRAGMENT, /rays \* face\);\s+return;\s+\}/);
  assert.ok(TOKYO_D03_BAND_VERTEX.includes('vUv = uv; vPart = part; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'));
});

test('Tokyo look d03: drones fly closed routes a whole number of times, each with a trail behind it', () => {
  assert.deepEqual(TOKYO_D03_ROUTES.map((r) => [r.name, ...r.centre, r.halfX, r.halfZ, r.bob, r.turns, r.drones, r.role]), [
    ['corridor', 0, 38, -62, 8.6, 16, 3, 2, 5, 0],
    ['roofs', 0, 47, -88, 17, 20, 4, 1, 6, 0],
    ['tower', -1, 56, -104, 22, 14, 5, -1, 6, 1],
    ['far', 2, 64, -130, 30, 18, 6, 1, 7, 0],
  ]);
  assert.deepEqual(TOKYO_D03_TRAIL, {points: 40, metres: 8});
  assert.deepEqual(TOKYO_D03_DRONE, {head: 6, headGain: 2.2, near: 3.6, far: 1.8, trailGain: 1.5, trailAlpha: 0.75, trailPower: 1.6, jitter: 0.7});
  // The corridor route stays between the facades (|x| 10), and every route over the roofs of the street it crosses.
  assert.ok(TOKYO_D03_ROUTES[0].halfX < 10);
  for (const route of TOKYO_D03_ROUTES) assert.ok(Number.isInteger(route.turns) && route.centre[1] - route.bob > 34, `${route.name}: whole laps, over the street`);
  close(tokyoD03TrailSpan(TOKYO_D03_ROUTES[0]), 8 / 12.3, 'trail span of the corridor');
  close(tokyoD03TrailSpan({halfX: 30, halfZ: 18}), 1 / 3, 'trail span of the far route');
  closeAll(tokyoD03DroneSlots(TOKYO_D03_ROUTES[0], 0), [0, 1, 2, 3, 4].map((drone) => (drone + 0.7 * port(0, drone, 31)) / 5), 'slots of the corridor');
  closeAll(tokyoD03DroneSlots({drones: 2}, 3), [0.35 * port(3, 0, 31), 0.5 + 0.35 * port(3, 1, 31)], 'slots of another route');
  const corridor = TOKYO_D03_ROUTES[0];
  const tower = TOKYO_D03_ROUTES[2];
  closeAll(tokyoD03DronePlace(corridor, 0, 0, 0), [8.6, 38, -62], 'start of the lap');
  closeAll(tokyoD03DronePlace(corridor, 0.25, 0, 0), [0, 41, -46], 'a quarter of the lap: far side up');
  closeAll(tokyoD03DronePlace(corridor, 0, 0, Math.PI / 4), [0, 41, -46], 'two laps per loop');
  closeAll(tokyoD03DronePlace(tower, 0, 0, Math.PI / 2), [-1, 51, -118], 'the tower route flies the other way');
  closeAll(tokyoD03DronePlace(tower, 0.5, 0, 0), [-23, 56, -104], 'half a lap');
  for (const route of [corridor, tower]) {
    for (const phase of [0, 1.3, 4.4]) {
      const head = (at: number) => tokyoD03DronePlace(route, 0.37, 0, at);
      closeAll(tokyoD03DronePlace(route, 0.37, 0, phase + TAU), head(phase), `${route.name} closes the loop`, 1e-9);
      // The end of the trail is where the head was a moment ago; half the trail, half that moment.
      const span = route === corridor ? 8 / 12.3 : 8 / 18;
      closeAll(tokyoD03DronePlace(route, 0.37, 1, phase), head(phase - span / Math.abs(route.turns)), `${route.name} trail end`, 1e-9);
      closeAll(tokyoD03DronePlace(route, 0.37, 0.5, phase), head(phase - span / 2 / Math.abs(route.turns)), `${route.name} mid trail`, 1e-9);
      for (const axis of [0, 1, 2] as const) {
        close(speed((at) => head(at)[axis], phase + TAU), speed((at) => head(at)[axis], phase), `${route.name} speed at the seam, axis ${axis}`, 1e-5);
      }
    }
  }
  for (const text of [
    'float angle = shape.z * uPhase + TAU * shape.w - sign(shape.z) * trail.x * trail.y;',
    'vec3 place = vec3(orbit.x + orbit.w * cos(angle), orbit.y + shape.y * sin(angle), orbit.z + shape.x * sin(angle));',
    'vColor = mix(tint * 1.5, uWhite * 2.2, head);',
    'vAlpha = mix(0.75 * pow(1.0 - trail.x, 1.6), 1.0, head);',
    'gl_PointSize = mix(mix(3.6, 1.8, trail.x), 6.0, head);',
    // Only the first point of a trail (0) is the head; the next one is at 1 / 40.
    'float head = step(trail.x, 0.001);',
    'gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);',
    'const float TAU = 6.28318530718;',
  ]) assert.ok(TOKYO_D03_DRONE_VERTEX.includes(text), `the drone shader holds: ${text}`);
  // A round point with a soft border, and the trail fades through the alpha the vertex hands over.
  for (const text of [
    'float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));',
    'gl_FragColor = vec4(vColor, alpha * vAlpha);',
  ]) assert.ok(TOKYO_D03_DRONE_FRAGMENT.includes(text), `the drone fragment shader holds: ${text}`);
});

test('Tokyo look d03: the look is wired as a product look and follows the fixed rules', () => {
  assert.deepEqual([...TOKYO_DIRECTIONS], ['none', 'district', 'megacity', 'hologram']);
  assert.equal(tokyoFutureLoopSchema.parse({direction: 'hologram'}).direction, 'hologram');
  assert.equal(tokyoFutureLoopSchema.safeParse({direction: 'd03'}).success, false, 'the study number is no longer a value');
  assert.ok(source('src/backgrounds/tokyo/directions/index.ts').includes('  hologram: createTokyoDirectionD03,'));
  assert.equal('direction' in (JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>), false);
  const look = source('src/backgrounds/tokyo/directions/d03.ts');
  const code = look.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  // Light colours come from palette roles, the frame is the only clock, nothing blends additively, and the street gets no light.
  assert.equal(/#[0-9a-fA-F]{6}\b|\b0x[0-9a-fA-F]{6}\b/.test(code), false, 'a hex literal');
  assert.equal(/Math\.random|Date\.now|performance\.now|AdditiveBlending|mixBlendMode/.test(code), false, 'clock, random or additive blend');
  assert.equal(/PointLight|SpotLight|DirectionalLight|CanvasTexture|getContext/.test(code), false, 'a light on the street, or lettering drawn on a canvas');
  assert.equal(/QA only|study/i.test(look), false, 'the file is a look, not a study');
  assert.equal(/QA only|raw direction study/i.test(source('src/backgrounds/tokyo/directions/index.ts')), false, 'no look is described as a study');
  assert.ok(source('docs/themes/tokyo-future.md').includes('`hologram`, the holographic layer'), 'the theme doc describes the look');
});

test('Tokyo look d03: the scene holds the layout with every colour from its role, and each frame moves it with the phase', () => {
  const scene = new THREE.Scene();
  // The camera of the scene (scene.ts): its far plane is at 420 m.
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420);
  camera.position.set(0.4, 1.7, 9);
  const palette = getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274']);
  const layer = createTokyoDirectionD03({scene, city: new THREE.Group(), camera, palette});
  assert.equal(scene.children.length, 1);
  const group = scene.children[0]!;
  assert.equal(group.name, 'tokyo-direction-d03');
  assert.equal(group.children.length, 9, 'dome, sheets, four bands, the two box batches and the drones');

  const [cyan, coral, amber] = palette.colors.map(linearRole) as [Rgb, Rgb, Rgb];
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  assert.ok(cyan[2] > cyan[0] && coral[0] > coral[2] && amber[0] > amber[2], 'cyan, coral and amber are what they say');
  const scaled = (rgb: Rgb, gain: number) => [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
  const uniform = (object: THREE.Object3D, name: string) => ((object as THREE.Mesh).material as THREE.ShaderMaterial).uniforms[name]!.value as unknown;
  const vec = (value: unknown) => (value as THREE.Vector3).toArray();
  const attribute = (object: THREE.Object3D, name: string) => Array.from(((object as THREE.Mesh).geometry as THREE.BufferGeometry).getAttribute(name).array);
  const instance = (mesh: THREE.InstancedMesh, index: number) => {
    const m = mesh.instanceMatrix.array;
    const o = index * 16;
    return {position: [m[o + 12]!, m[o + 13]!, m[o + 14]!], size: [m[o]!, m[o + 5]!, m[o + 10]!]};
  };
  const tone = (mesh: THREE.InstancedMesh, index: number) => Array.from(mesh.instanceColor!.array.slice(index * 3, index * 3 + 3));

  // Sky: the shared dome, held back (cobalt as is, 90% of the cool glow, 80% of the warm one).
  assert.deepEqual(TOKYO_D03_SKY, {cobalt: 1, glowCool: 0.9, glowWarm: 0.8});
  const dome = group.children[0] as THREE.Mesh;
  assert.equal((dome.material as THREE.ShaderMaterial).fragmentShader, TOKYO_SKY_FRAGMENT);
  closeAll(vec(uniform(dome, 'uCobalt')), scaled(cobalt, 1), 'sky cobalt');
  closeAll(vec(uniform(dome, 'uGlowCool')), scaled(cyan, 0.9), 'sky cool glow');
  closeAll(vec(uniform(dome, 'uGlowWarm')), scaled(amber, 0.8), 'sky warm glow');
  assert.ok(cobalt[2] > 2 * cobalt[0], 'the cobalt is a blue');

  // The lettering texture: drawn once, filtered, read by the sheets and by every band.
  const lettering = uniform(group.children[1]!, 'uLettering') as THREE.DataTexture;
  assert.ok(lettering instanceof THREE.DataTexture);
  assert.deepEqual([lettering.image.width, lettering.image.height, lettering.format, lettering.magFilter, lettering.minFilter], [833, 117, THREE.RGBAFormat, THREE.LinearFilter, THREE.LinearFilter]);
  const texels = lettering.image.data as Uint8Array;
  assert.equal(texels.length, 833 * 117 * 4);
  // The first dot of the D of column E1 (texel 1, 106) and the margin beside it (texel 0, 106).
  assert.deepEqual(Array.from(texels.slice((106 * 833 + 1) * 4, (106 * 833 + 1) * 4 + 4)), [255, 255, 255, 255]);
  assert.deepEqual(Array.from(texels.slice(106 * 833 * 4, 106 * 833 * 4 + 4)), [0, 0, 0, 255]);
  assert.ok(lettering.version > 0, 'the texture is flagged for upload');

  // Sheets: one translucent mesh without the haze, plain blending.
  const sheets = group.children[1] as THREE.Mesh;
  const sheetMaterial = sheets.material as THREE.ShaderMaterial;
  assert.deepEqual([sheetMaterial.vertexShader, sheetMaterial.fragmentShader], [TOKYO_D03_SHEET_VERTEX, TOKYO_D03_SHEET_FRAGMENT]);
  assert.deepEqual([sheetMaterial.transparent, sheetMaterial.depthWrite, sheetMaterial.depthTest, sheetMaterial.side, sheetMaterial.fog, sheetMaterial.blending, sheets.frustumCulled], [true, false, true, THREE.DoubleSide, false, THREE.NormalBlending, false]);
  closeAll(vec(uniform(sheets, 'uWhite')), [...white], 'sheet white');
  assert.equal(sheets.geometry.getAttribute('position').count, 24);
  assert.deepEqual(Array.from(sheets.geometry.getIndex()!.array.slice(0, 6)), [0, 1, 2, 0, 2, 3]);
  closeAll(attribute(sheets, 'position').slice(0, 6), [-9.4, 30, -72, -7.7, 30, -72], 'E5 foot', 1e-5);
  closeAll(attribute(sheets, 'uv').slice(0, 8), [0, 0, 1, 0, 1, 1, 0, 1], 'E5 uv');
  closeAll(attribute(sheets, 'grid').slice(0, 3), [1, 7, 12.5], 'E5 grid', 1e-6);
  closeAll(attribute(sheets, 'stream').slice(0, 3), [3, port(5, 0, 17), port(5, 1, 17)], 'E5 stream', 1e-6);
  closeAll(attribute(sheets, 'atlas').slice(0, 3), [63 / 833, 7 / 833, 63 / 117], 'E5 atlas', 1e-6);
  // Tints, far to near: E5 cyan 0.9, D4 cyan 0.95, E3 coral 1, D2 cyan 1.05, D1 coral 1.15, E1 cyan 1.15.
  const tints = attribute(sheets, 'tint');
  assert.equal(tints.length, 72);
  [scaled(cyan, 0.9), scaled(cyan, 0.95), scaled(coral, 1), scaled(cyan, 1.05), scaled(coral, 1.15), scaled(cyan, 1.15)].forEach((tint, slot) => {
    for (let corner = 0; corner < 4; corner++) closeAll(tints.slice(slot * 12 + corner * 3, slot * 12 + corner * 3 + 3), tint, `tint of sheet ${slot}, corner ${corner}`, 1e-6);
  });

  // Bands: each one mesh on the tower axis at its height, tilted, with its turns, letters and block of the texture.
  const bands = group.children.slice(2, 6) as THREE.Mesh[];
  const expected = [
    {y: 45, tilt: 0.1, turns: 1, segments: 30, gain: 1.2, color: cyan, block: [70 / 833, 210 / 833, 9 / 117], radius: 7.4},
    {y: 52, tilt: -0.14, turns: -2, segments: 29, gain: 1.2, color: coral, block: [280 / 833, 203 / 833, 9 / 117], radius: 6.2},
    {y: 59.6, tilt: 0.08, turns: 1, segments: 26, gain: 1.3, color: cyan, block: [483 / 833, 182 / 833, 9 / 117], radius: 5.2},
    {y: 68.6, tilt: -0.1, turns: -1, segments: 24, gain: 1.4, color: cyan, block: [665 / 833, 168 / 833, 9 / 117], radius: 3.6},
  ];
  bands.forEach((band, index) => {
    const want = expected[index]!;
    const material = band.material as THREE.ShaderMaterial;
    closeAll(band.position.toArray(), [-2, want.y, -110], `band ${index} position`);
    closeAll([band.rotation.x, band.rotation.y, band.rotation.z], [want.tilt / 2, 0, want.tilt], `band ${index} tilt`);
    assert.deepEqual([uniform(band, 'uTurns'), uniform(band, 'uSegments'), uniform(band, 'uGain')], [want.turns, want.segments, want.gain], `band ${index} uniforms`);
    closeAll(vec(uniform(band, 'uAtlas')), want.block, `band ${index} block`);
    closeAll(vec(uniform(band, 'uColor')), [...want.color], `band ${index} colour`);
    closeAll(vec(uniform(band, 'uWhite')), [...white], `band ${index} white`);
    assert.equal(uniform(band, 'uLettering'), lettering, `band ${index} reads the same texture`);
    assert.deepEqual([material.vertexShader, material.fragmentShader], [TOKYO_D03_BAND_VERTEX, TOKYO_D03_BAND_FRAGMENT]);
    assert.deepEqual([material.transparent, material.depthWrite, material.depthTest, material.side, material.fog, material.blending, band.frustumCulled], [true, false, true, THREE.DoubleSide, false, THREE.NormalBlending, false]);
    assert.equal(band.geometry.getAttribute('position').count, 97 * 4);
    assert.equal(band.geometry.getIndex()!.count, 96 * 12);
    closeAll(attribute(band, 'position').slice(24 * 12, 24 * 12 + 3), [want.radius, -[3, 2.6, 2.4, 1.8][index]! / 2, 0], `band ${index} rim`, 1e-5);
    assert.deepEqual(attribute(band, 'part').slice(0, 4), [0, 0, 1, 1]);
    assert.deepEqual(attribute(band, 'uv').slice(24 * 8, 24 * 8 + 4), [0.25, 0, 0.25, 1]);
  });

  // Boxes that glow, without the haze: the six emitter strips in the colour of their column, then the four projector strips.
  const glow = group.children[6] as THREE.InstancedMesh;
  const dark = group.children[7] as THREE.InstancedMesh;
  assert.ok(glow instanceof THREE.InstancedMesh && dark instanceof THREE.InstancedMesh);
  assert.equal((glow.material as THREE.MeshBasicMaterial).fog, false);
  assert.ok(dark.material instanceof THREE.MeshStandardMaterial, 'arms, plates and collars take the street light and the haze');
  assert.deepEqual([glow.count, dark.count], [10, 16]);
  bar(instance(glow, 0) as unknown as TokyoBar, [-8.55, 15.4468, -13], [1.7, 0.1064, 0.2432], 'E1 strip', 1e-5);
  bar(instance(glow, 5) as unknown as TokyoBar, [-8.55, 29.8487125, -72], [1.7, 0.302575, 0.6916], 'E5 strip', 1e-5);
  closeAll(tone(glow, 0), scaled(cyan, 1.5 * 1.15), 'E1 strip colour', 1e-6);
  closeAll(tone(glow, 1), scaled(coral, 1.5 * 1.15), 'D1 strip colour', 1e-6);
  closeAll(tone(glow, 3), scaled(coral, 1.5), 'E3 strip colour', 1e-6);
  closeAll(tone(glow, 5), scaled(cyan, 1.5 * 0.9), 'E5 strip colour', 1e-6);
  // Every lit strip, by hand: the role of its column or band and its gain (emitters 1.5 times the column, projectors 1.2).
  const strips: [string, Rgb, number][] = [
    ['E1', cyan, 1.5 * 1.15], ['D1', coral, 1.5 * 1.15], ['D2', cyan, 1.5 * 1.05], ['E3', coral, 1.5], ['D4', cyan, 1.5 * 0.95], ['E5', cyan, 1.5 * 0.9],
    ['band 1', cyan, 1.2], ['band 2', coral, 1.2], ['band 3', cyan, 1.2], ['band 4', cyan, 1.2],
  ];
  assert.equal(strips.length, glow.count);
  strips.forEach(([name, role, gain], index) => closeAll(tone(glow, index), scaled(role, gain), `${name} strip colour`, 1e-6));
  bar(instance(glow, 6) as unknown as TokyoBar, [-2, 42, -110], [6.2, 0.3, 6.4], 'first projector strip', 1e-5);
  bar(instance(glow, 9) as unknown as TokyoBar, [-2, 66.1, -110], [4.8, 0.3, 5.1], 'last projector strip', 1e-5);
  closeAll(tone(glow, 6), scaled(cyan, 1.2), 'first projector strip colour', 1e-6);
  closeAll(tone(glow, 7), scaled(coral, 1.2), 'second projector strip colour', 1e-6);
  // Dark boxes: arm and plate per column, then the four collars.
  bar(instance(dark, 0) as unknown as TokyoBar, [-8.9, 15.2416, -13], [2.4, 0.304, 0.3952], 'E1 arm', 1e-5);
  bar(instance(dark, 1) as unknown as TokyoBar, [-9.9, 15.2416, -13], [0.2, 0.912, 0.608], 'E1 plate', 1e-5);
  bar(instance(dark, 2) as unknown as TokyoBar, [8.9, 15.5 - 0.31825 * 0.35 - 0.159125, -14.5], [2.4, 0.31825, 0.31825 * 1.3], 'D1 arm', 1e-5);
  bar(instance(dark, 11) as unknown as TokyoBar, [-9.9, 29.265175, -72], [0.2, 2.5935, 1.729], 'E5 plate', 1e-5);
  bar(instance(dark, 12) as unknown as TokyoBar, [-2, 41.5, -110], [6.2, 0.7, 6.4], 'first collar', 1e-5);
  bar(instance(dark, 15) as unknown as TokyoBar, [-2, 65.6, -110], [4.8, 0.7, 5.1], 'last collar', 1e-5);

  // Drones: a head and 40 trail points per drone, 24 drones on four routes; plain transparency, without the haze.
  const drones = group.children[8] as THREE.Points;
  assert.ok(drones instanceof THREE.Points);
  const droneMaterial = drones.material as THREE.ShaderMaterial;
  assert.deepEqual([droneMaterial.vertexShader, droneMaterial.fragmentShader], [TOKYO_D03_DRONE_VERTEX, TOKYO_D03_DRONE_FRAGMENT]);
  assert.deepEqual([droneMaterial.transparent, droneMaterial.depthWrite, droneMaterial.depthTest, droneMaterial.fog, droneMaterial.blending, drones.frustumCulled], [true, false, true, false, THREE.NormalBlending, false]);
  assert.equal(drones.geometry.getAttribute('position').count, 24 * 41);
  const orbit = attribute(drones, 'orbit');
  const shape = attribute(drones, 'shape');
  const trail = attribute(drones, 'trail');
  const droneTint = attribute(drones, 'tint');
  assert.deepEqual([orbit.length, shape.length, trail.length, droneTint.length], [24 * 41 * 4, 24 * 41 * 4, 24 * 41 * 2, 24 * 41 * 3]);
  closeAll(orbit.slice(0, 4), [0, 38, -62, 8.6], 'corridor orbit', 1e-5);
  closeAll(shape.slice(0, 4), [16, 3, 2, 0.7 * port(0, 0, 31) / 5], 'corridor shape, first drone', 1e-6);
  closeAll(shape.slice(41 * 4, 41 * 4 + 4), [16, 3, 2, (1 + 0.7 * port(0, 1, 31)) / 5], 'corridor shape, second drone', 1e-6);
  closeAll(trail.slice(0, 6), [0, 8 / 12.3, 1 / 40, 8 / 12.3, 2 / 40, 8 / 12.3], 'head, then the trail', 1e-6);
  closeAll(trail.slice(80, 82), [1, 8 / 12.3], 'end of the trail', 1e-6);
  // The third route (after 5 + 6 drones) is the coral one, the other way around.
  closeAll(orbit.slice(11 * 41 * 4, 11 * 41 * 4 + 4), [-1, 56, -104, 22], 'tower orbit', 1e-5);
  closeAll(shape.slice(11 * 41 * 4, 11 * 41 * 4 + 4), [14, 5, -1, 0.7 * port(2, 0, 31) / 6], 'tower shape', 1e-6);
  closeAll(trail.slice(11 * 41 * 2, 11 * 41 * 2 + 2), [0, 8 / 18], 'tower trail span', 1e-6);
  closeAll(droneTint.slice(0, 3), [...cyan], 'corridor tint', 1e-6);
  closeAll(droneTint.slice(11 * 41 * 3, 11 * 41 * 3 + 3), [...coral], 'tower tint', 1e-6);
  closeAll(droneTint.slice(17 * 41 * 3, 17 * 41 * 3 + 3), [...cyan], 'far tint', 1e-6);
  closeAll(vec(uniform(drones, 'uWhite')), [...white], 'drone white');

  // A frame: every animated material reads the same phase, and the dome follows the camera with the sky colour prop.
  layer.draw({phase: 1.25, backgroundColor: '#08131D'});
  for (const object of [dome, sheets, ...bands, drones]) assert.equal(uniform(object, 'uPhase'), 1.25);
  assert.deepEqual(dome.position.toArray(), [0.4, 1.7, 9]);
  closeAll((uniform(dome, 'uZenith') as THREE.Color).toArray(), new THREE.Color('#08131D').toArray(), 'zenith');
  layer.draw({phase: 4.5, backgroundColor: '#08131D'});
  for (const object of [dome, sheets, ...bands, drones]) assert.equal(uniform(object, 'uPhase'), 4.5);

  // Dispose: the look leaves the scene and frees every geometry, every material and the lettering texture.
  let freed = 0;
  let texture = 0;
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      (object.geometry as THREE.BufferGeometry).addEventListener('dispose', () => {
        freed++;
      });
      (object.material as THREE.Material).addEventListener('dispose', () => {
        freed++;
      });
    }
  });
  lettering.addEventListener('dispose', () => {
    texture++;
  });
  layer.dispose();
  assert.equal(scene.children.length, 0, 'the look left the scene');
  assert.equal(freed, 2 * 9, 'dome, sheets, four bands, the two box batches and the drones');
  assert.equal(texture, 1, 'the lettering texture is freed');
});
