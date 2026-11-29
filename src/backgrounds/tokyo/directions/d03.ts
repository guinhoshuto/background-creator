// Look d03 "Holographic layer" of the Tokyo street: translucent columns of lettering projected beside the tall
// facades, each from an emitter bracketed to the wall; bands of lettering turning around the central tower, each
// thrown by a projector collar on the tower through a cone of light; drones as points of light with a trail over
// the roofs; and the shared night sky, held back. No LED screen, no new street light, nothing on the avenue.
// The numbers live in pure functions with exported constants, and the GLSL is built from the same constants.
// The lettering is drawn once, at creation, into a small texture from a 5 x 7 dot font (generic words only);
// every motion is a whole number of cycles of `phase`, and no material blends additively.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';
import {
  createTokyoDarkBars, createTokyoGlowBars, createTokyoSkyDome, disposeTokyoLook, TOKYO_TOWER, tokyoGlsl, tokyoShare,
  type TokyoBar, type TokyoGlowBar, type Vec3,
} from './shared';

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (low: number, high: number, x: number) => {
  const t = clamp01((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};

/** Gains over the shared sky: the holograms are the light of this look, so the city glow stays under the one of d01. */
export const TOKYO_D03_SKY = {cobalt: 1, glowCool: 0.9, glowWarm: 0.8} as const;

/**
 * The dot font of the holograms: glyphs of 5 x 7 dots (rows from the top, `#` is a lit dot), each in a cell of
 * 7 x 9 texels with a blank margin all around. `edge` turns the filtered texel into a soft-edged dot.
 */
export const TOKYO_D03_FONT = {cols: 5, rows: 7, cellWidth: 7, cellHeight: 9, left: 1, top: 1, edge: [0.35, 0.65]} as const;
export const TOKYO_D03_GLYPHS: Record<string, string> = {
  A: '.###. #...# #...# ##### #...# #...# #...#',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  N: '#...# ##..# #.#.# #..## #...# #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
  2: '.###. #...# ....# ...#. ..#.. .#... #####',
  4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
};
/** Generic words only, as on the signs of the street: no brand, no name. */
export const TOKYO_D03_WORDS = ['DATA', 'LINK', 'SYNC', 'OPEN', 'INFO', 'NEXT', 'LIVE', '24H'] as const;

/** One dot of a glyph: `x` from the left, `y` from the top. A space, and everything outside the glyph, is dark. */
export const tokyoD03GlyphDot = (letter: string, x: number, y: number): 0 | 1 => {
  if (letter === ' ') return 0;
  const glyph = TOKYO_D03_GLYPHS[letter];
  if (!glyph) throw new Error(`Tokyo look d03 has no glyph for "${letter}"; add it to TOKYO_D03_GLYPHS or use another word.`);
  if (x < 0 || x >= TOKYO_D03_FONT.cols || y < 0 || y >= TOKYO_D03_FONT.rows) return 0;
  return glyph.split(' ')[y]![x] === '#' ? 1 : 0;
};

/**
 * The lettering of a run of `cells`: whole words from the list, starting at word `start`, one blank between two
 * words; a word that does not fit whole is skipped, and what is left over stays blank. Never a cut word.
 */
export const tokyoD03Letters = (start: number, cells: number): string => {
  const words = TOKYO_D03_WORDS;
  let text = '';
  let misses = 0;
  for (let next = start; misses < words.length; next++) {
    const word = words[next % words.length]!;
    const lead = text === '' ? '' : ' ';
    if (text.length + lead.length + word.length <= cells) {
      text += lead + word;
      misses = 0;
    } else misses++;
  }
  return text.padEnd(cells, ' ');
};

/**
 * Lettering columns: a sheet facing the camera (+z) over the pavement, between the kerb (|x| 7.04) and the facade
 * (|x| 10), above the signs (up to y 12.9) and the balconies (up to y 14.8), under the roof of its building.
 * `role` is the palette role of its colour, `cols` the columns of letters side by side, `streams` the runs of
 * the bright head down the sheet per loop.
 */
export const TOKYO_D03_COLUMNS = [
  {name: 'E1', side: -1, z: -13, bottom: 15.5, top: 31, role: 0, cols: 2, rows: 12, streams: 2, gain: 1.15},
  {name: 'D1', side: 1, z: -14.5, bottom: 15.5, top: 24.5, role: 1, cols: 2, rows: 7, streams: 3, gain: 1.15},
  {name: 'D2', side: 1, z: -27, bottom: 18, top: 35, role: 0, cols: 2, rows: 13, streams: 2, gain: 1.05},
  {name: 'E3', side: -1, z: -42.5, bottom: 21.5, top: 38, role: 1, cols: 2, rows: 13, streams: 3, gain: 1},
  {name: 'D4', side: 1, z: -57, bottom: 27, top: 41, role: 0, cols: 1, rows: 8, streams: 2, gain: 0.95},
  {name: 'E5', side: -1, z: -72, bottom: 30, top: 42.5, role: 0, cols: 1, rows: 7, streams: 3, gain: 0.9},
] as const;
/** Centre of a sheet from the avenue axis, its width (from |x| 7.7 to 9.4) and the face of the wall. */
export const TOKYO_D03_COLUMN = {x: 8.55, width: 1.7, wall: 10} as const;

/**
 * The emitter of a column: a dark arm from the wall to the inner edge of the sheet, on a plate bolted to the
 * wall, with a lit strip on top where the sheet starts. Its thickness grows with the distance from the camera
 * (`grow` metres per metre of depth from `eyeZ`, never under `thick`), so the far ones still read as held.
 */
export const TOKYO_D03_EMITTER = {eyeZ: 19, grow: 0.0095, thick: 0.3, deep: 1.3, bite: 0.1, plate: 0.2, plateTall: 3, plateDeep: 2, strip: 0.35, stripDeep: 0.8, stripGain: 1.5} as const;

export type TokyoD03Rig = {sheet: TokyoBar; arm: TokyoBar; plate: TokyoBar; strip: TokyoBar};
export const tokyoD03ColumnRig = (column: {side: number; z: number; bottom: number; top: number}): TokyoD03Rig => {
  const emitter = TOKYO_D03_EMITTER;
  const {x, width, wall} = TOKYO_D03_COLUMN;
  const thick = Math.max(emitter.thick, emitter.grow * (emitter.eyeZ - column.z));
  const light = thick * emitter.strip;
  const inner = x - width / 2;
  const outer = wall + emitter.bite;
  // The strip sits between the arm and the foot of the sheet.
  const armY = column.bottom - light - thick / 2;
  return {
    sheet: {position: [column.side * x, (column.bottom + column.top) / 2, column.z], size: [width, column.top - column.bottom, 0]},
    arm: {position: [column.side * (inner + outer) / 2, armY, column.z], size: [outer - inner, thick, thick * emitter.deep]},
    plate: {position: [column.side * (wall - emitter.plate / 2), armY, column.z], size: [emitter.plate, thick * emitter.plateTall, thick * emitter.plateDeep]},
    strip: {position: [column.side * x, column.bottom - light / 2, column.z], size: [width, light, thick * emitter.stripDeep]},
  };
};

/**
 * How a sheet is lit. The letters stay readable as a faint `ghost`; a bright head runs down each column of
 * letters with a `tail` fading above it; the sheet itself is a thin field with scan lines climbing, a line on
 * both edges and a glow over the emitter (`foot`, falling by e every `footLength` metres); it fades out at the top.
 */
export const TOKYO_D03_SHEET = {
  ghost: 0.2, tail: 0.7, tailPower: 3, head: 0.9, headWhite: 0.7, headLift: 0.3, field: 0.04, scanDepth: 0.3, scanLines: 3, scanTurns: 2,
  edge: 0.03, edgeAlpha: 0.16, fadeTop: 0.15, foot: 0.3, footLength: 1.6,
} as const;

/** Where a row of letters (0 at the top) is on the run of the head: 1 at the head, falling to 0 up the tail. */
export const tokyoD03StreamRun = (row: number, rows: number, streams: number, offset: number, phase: number) =>
  fract(row / rows - streams * phase / TAU - offset);

/** The scan lines of a sheet at a height (`lift` 0 at the foot, 1 at the top). */
export const tokyoD03SheetScan = (lift: number, rows: number, phase: number) => {
  const sheet = TOKYO_D03_SHEET;
  return 1 - sheet.scanDepth + sheet.scanDepth * Math.sin(TAU * lift * rows * sheet.scanLines - sheet.scanTurns * phase);
};

/** How much of a letter is the bright head of the stream. */
export const tokyoD03SheetHead = (ink: number, run: number) => smooth(TOKYO_D03_SHEET.head, 1, run) * ink;

/** Opacity of a sheet at a point: `across` 0 to 1 over its width, `lift` over its height of `height` metres. */
export const tokyoD03SheetAlpha = ({ink, run, scan, across, lift, height}: {ink: number; run: number; scan: number; across: number; lift: number; height: number}) => {
  const sheet = TOKYO_D03_SHEET;
  const edge = (across <= sheet.edge ? 1 : 0) + (across >= 1 - sheet.edge ? 1 : 0);
  const fade = 1 - smooth(1 - sheet.fadeTop, 1, lift);
  const foot = sheet.foot * Math.exp(-lift * height / sheet.footLength);
  return clamp01((ink * (sheet.ghost + sheet.tail * Math.pow(run, sheet.tailPower)) + sheet.field * scan + sheet.edgeAlpha * edge + foot) * fade);
};

/** Colour of a sheet at a point: its tint, whitened and lifted at the head. */
export const tokyoD03SheetColor = (tint: Rgb, white: Rgb, head: number): Rgb => {
  const sheet = TOKYO_D03_SHEET;
  const channel = (i: 0 | 1 | 2) => (tint[i] + (white[i] - tint[i]) * head * sheet.headWhite) * (1 + sheet.headLift * head);
  return [channel(0), channel(1), channel(2)];
};

/**
 * Lettering bands around the central tower (the model's own rings sit at y 55.85 and 63.25): open cylinders,
 * tilted a little, the lettering turning a whole number of times per loop. `emitter` is the height of the
 * projector collar on the tower that throws the band; all of it stays above y 37, where the tower leaves the
 * calm centre of the frame, and inside the wedge of sky between the buildings.
 */
export const TOKYO_D03_BANDS = [
  {y: 45, radius: 7.4, height: 3, tilt: 0.1, turns: 1, role: 0, segments: 30, gain: 1.2, emitter: 41.5},
  {y: 52, radius: 6.2, height: 2.6, tilt: -0.14, turns: -2, role: 1, segments: 29, gain: 1.2, emitter: 49},
  {y: 59.6, radius: 5.2, height: 2.4, tilt: 0.08, turns: 1, role: 0, segments: 26, gain: 1.3, emitter: 56.6},
  {y: 68.6, radius: 3.6, height: 1.8, tilt: -0.1, turns: -1, role: 0, segments: 24, gain: 1.4, emitter: 65.6},
] as const;
/**
 * How a band is drawn: `sides` quads around; the letters between two heights of the band (0 at the lower rim),
 * a ruler of `ticks` per letter under them, a line on both rims, a thin field; the far half, seen from inside
 * through the near one, keeps `back` of it.
 */
export const TOKYO_D03_BAND = {
  sides: 96, letter: [0.22, 0.86], ink: 0.85, ticks: 2, tick: [0.07, 0.15], tickAlpha: 0.4, rim: [0.05, 0.94], rimAlpha: 0.9, rimWhite: 0.35,
  field: 0.07, back: 0.4,
} as const;
/**
 * The projector of a band: a dark collar around the tower, `proud` of its wall, with a lit strip on top, and a
 * cone of light from the strip to the lower rim of the band, brightest at the collar, with `rays` soft rays.
 */
export const TOKYO_D03_PROJECTOR = {proud: 0.5, tall: 0.7, strip: 0.3, stripGain: 1.2, cone: 0.26, conePower: 1.5, rays: 12, rayDepth: 0.4} as const;

/** Half width (x) and half depth (z) of the tower at a height: the body, or the crown over it. */
export const tokyoD03TowerHalf = (y: number): readonly [number, number] =>
  y < TOKYO_TOWER.bodyTop ? [TOKYO_TOWER.bodyHalf, TOKYO_TOWER.bodyFront - TOKYO_TOWER.z] : [TOKYO_TOWER.crownHalf, TOKYO_TOWER.crownFront - TOKYO_TOWER.z];

export type TokyoD03Projector = {collar: TokyoBar; strip: TokyoBar; apex: {y: number; radius: number}};
export const tokyoD03BandProjector = (band: {emitter: number}): TokyoD03Projector => {
  const projector = TOKYO_D03_PROJECTOR;
  const [halfX, halfZ] = tokyoD03TowerHalf(band.emitter);
  const size = [2 * (halfX + projector.proud), 2 * (halfZ + projector.proud)] as const;
  return {
    collar: {position: [TOKYO_TOWER.x, band.emitter, TOKYO_TOWER.z], size: [size[0], projector.tall, size[1]]},
    strip: {position: [TOKYO_TOWER.x, band.emitter + projector.tall / 2 + projector.strip / 2, TOKYO_TOWER.z], size: [size[0], projector.strip, size[1]]},
    apex: {y: band.emitter + projector.tall / 2 + projector.strip, radius: halfX + projector.proud},
  };
};

/**
 * A band and its cone as one mesh, around the centre of the band: per side, the lower and the upper rim of the
 * band (`part` 0, `uv.y` 0 to 1 up the band) and the cone from the projector to the lower rim (`part` 1, `uv.y`
 * 0 at the projector to 1 at the rim). `uv.x` runs once around, to the right on the side that faces +z.
 */
export const tokyoD03BandMesh = (band: {y: number; radius: number; height: number; emitter: number}): {position: number[]; uv: number[]; part: number[]; index: number[]} => {
  const sides = TOKYO_D03_BAND.sides;
  const apex = tokyoD03BandProjector(band).apex;
  const position: number[] = [];
  const uv: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  for (let side = 0; side <= sides; side++) {
    const around = side / sides;
    const x = Math.sin(TAU * around);
    const z = Math.cos(TAU * around);
    position.push(band.radius * x, -band.height / 2, band.radius * z, band.radius * x, band.height / 2, band.radius * z);
    position.push(apex.radius * x, apex.y - band.y, apex.radius * z, band.radius * x, -band.height / 2, band.radius * z);
    uv.push(around, 0, around, 1, around, 0, around, 1);
    part.push(0, 0, 1, 1);
    if (side === sides) break;
    const a = side * 4;
    // Outside faces wind counter-clockwise, so the far half can be told apart by `gl_FrontFacing`.
    index.push(a, a + 4, a + 5, a, a + 5, a + 1, a + 2, a + 6, a + 7, a + 2, a + 7, a + 3);
  }
  return {position, uv, part, index};
};

/** Where on the lettering a point of the band is: once around, turned by the loop. */
export const tokyoD03BandAround = (u: number, turns: number, phase: number) => fract(u + turns * phase / TAU);

/** Opacity of a band at a point: `around` along the lettering, `lift` up the band, `ink` the letter there. */
export const tokyoD03BandAlpha = ({ink, around, lift, segments, front}: {ink: number; around: number; lift: number; segments: number; front: boolean}) => {
  const band = TOKYO_D03_BAND;
  const letter = lift >= band.letter[0] && lift <= band.letter[1] ? ink : 0;
  const tick = fract(around * segments * band.ticks) >= 0.5 && lift >= band.tick[0] && lift <= band.tick[1] ? 1 : 0;
  const rim = (lift <= band.rim[0] ? 1 : 0) + (lift >= band.rim[1] ? 1 : 0);
  return clamp01((letter * band.ink + tick * band.tickAlpha + rim * band.rimAlpha + band.field) * (front ? 1 : band.back));
};

/**
 * Opacity of the cone of light: `along` 0 at the projector to 1 at the band. Past the band it is nothing: the GPU
 * reads a little outside a triangle at its edges, and a negative base would put a NaN into the bloom (a black frame).
 */
export const tokyoD03ConeAlpha = (along: number, around: number, front: boolean) => {
  const projector = TOKYO_D03_PROJECTOR;
  const rays = 1 - projector.rayDepth + projector.rayDepth * (0.5 + 0.5 * Math.sin(TAU * around * projector.rays));
  return projector.cone * Math.pow(Math.max(0, 1 - along), projector.conePower) * rays * (front ? 1 : TOKYO_D03_BAND.back);
};

/** A block of lettering in the texture: `x` texels from the left, `lines` from the top, one letter per cell. */
export type TokyoD03Block = {x: number; cols: number; rows: number; lines: string[]};
/**
 * The six columns, then the four bands, side by side. A column reads down each of its columns of letters; the
 * second one starts three words after the first, so the two never show the same word side by side.
 */
export const tokyoD03Blocks = (): TokyoD03Block[] => {
  const blocks: TokyoD03Block[] = [];
  let x = 0;
  const push = (cols: number, rows: number, lines: string[]) => {
    blocks.push({x, cols, rows, lines});
    x += cols * TOKYO_D03_FONT.cellWidth;
  };
  TOKYO_D03_COLUMNS.forEach((column, index) => {
    const down = Array.from({length: column.cols}, (_, col) => tokyoD03Letters(index * 2 + col * 3, column.rows));
    push(column.cols, column.rows, Array.from({length: column.rows}, (_, row) => down.map((text) => text[row]!).join('')));
  });
  TOKYO_D03_BANDS.forEach((band, index) => push(band.segments, 1, [tokyoD03Letters(index * 2, band.segments)]));
  return blocks;
};

/** The lettering texture, one byte per texel, row 0 at the bottom (`v` 0): every block starts at the bottom. */
export const tokyoD03Atlas = (): {width: number; height: number; data: Uint8Array} => {
  const font = TOKYO_D03_FONT;
  const blocks = tokyoD03Blocks();
  const last = blocks[blocks.length - 1]!;
  const width = last.x + last.cols * font.cellWidth;
  const height = Math.max(...blocks.map((block) => block.rows)) * font.cellHeight;
  const data = new Uint8Array(width * height);
  for (const block of blocks) {
    for (let ty = 0; ty < block.rows * font.cellHeight; ty++) {
      const line = block.lines[block.rows - 1 - Math.floor(ty / font.cellHeight)]!;
      const dotY = font.cellHeight - 1 - (ty % font.cellHeight) - font.top;
      for (let tx = 0; tx < block.cols * font.cellWidth; tx++) {
        const dot = tokyoD03GlyphDot(line[Math.floor(tx / font.cellWidth)]!, (tx % font.cellWidth) - font.left, dotY);
        data[ty * width + block.x + tx] = dot * 255;
      }
    }
  }
  return {width, height, data};
};

/** Where a block sits in the texture: `u` of its left edge, its width in `u` and its height in `v`. */
export const tokyoD03BlockUv = (block: TokyoD03Block, atlas: {width: number; height: number}): Vec3 =>
  [block.x / atlas.width, block.cols * TOKYO_D03_FONT.cellWidth / atlas.width, block.rows * TOKYO_D03_FONT.cellHeight / atlas.height];

/**
 * Every sheet in one mesh, the farthest first (they are translucent): four corners per column with, per corner,
 * `grid` (columns of letters, rows, height in metres), `stream` (runs per loop and the place of the head in each
 * column of letters), `atlas` (its block of the texture) and `look` (palette role, gain).
 */
export const tokyoD03Sheets = (): {position: number[]; uv: number[]; grid: number[]; stream: number[]; atlas: number[]; look: number[]; index: number[]} => {
  const texture = tokyoD03Atlas();
  const blocks = tokyoD03Blocks();
  const out = {position: [] as number[], uv: [] as number[], grid: [] as number[], stream: [] as number[], atlas: [] as number[], look: [] as number[], index: [] as number[]};
  const order = TOKYO_D03_COLUMNS.map((column, index) => ({column, index})).sort((a, b) => a.column.z - b.column.z);
  order.forEach(({column, index}, slot) => {
    const {position, size} = tokyoD03ColumnRig(column).sheet;
    const block = tokyoD03BlockUv(blocks[index]!, texture);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      out.position.push(position[0] + (u - 0.5) * size[0], position[1] + (v - 0.5) * size[1], position[2]);
      out.uv.push(u, v);
      out.grid.push(column.cols, column.rows, size[1]);
      out.stream.push(column.streams, tokyoShare(index, 0, 17), tokyoShare(index, 1, 17));
      out.atlas.push(block[0], block[1], block[2]);
      out.look.push(column.role, column.gain);
    }
    const a = slot * 4;
    out.index.push(a, a + 1, a + 2, a, a + 2, a + 3);
  });
  return out;
};

/**
 * Drone routes: closed ellipses (centre, half sizes in x and z, a rise of `bob` metres along the lap), a whole
 * number of laps per loop. `corridor` flies between the facades (|x| under 10); the others pass over the roofs
 * and behind the buildings, so only the stretch over the avenue shows.
 */
export const TOKYO_D03_ROUTES = [
  {name: 'corridor', centre: [0, 38, -62], halfX: 8.6, halfZ: 16, bob: 3, turns: 2, drones: 5, role: 0},
  {name: 'roofs', centre: [0, 47, -88], halfX: 17, halfZ: 20, bob: 4, turns: 1, drones: 6, role: 0},
  {name: 'tower', centre: [-1, 56, -104], halfX: 22, halfZ: 14, bob: 5, turns: -1, drones: 6, role: 1},
  {name: 'far', centre: [2, 64, -130], halfX: 30, halfZ: 18, bob: 6, turns: 1, drones: 7, role: 0},
] as const;
/** A trail: this many points behind the head, over this many metres of the route. */
export const TOKYO_D03_TRAIL = {points: 40, metres: 8} as const;
/** Head and trail of a drone: point sizes in px, gains over the colour, and how the trail thins out. */
export const TOKYO_D03_DRONE = {head: 6, headGain: 2.2, near: 3.6, far: 1.8, trailGain: 1.5, trailAlpha: 0.75, trailPower: 1.6, jitter: 0.7} as const;

/** The angle a whole trail spans on its route. */
export const tokyoD03TrailSpan = (route: {halfX: number; halfZ: number}) => TOKYO_D03_TRAIL.metres / ((route.halfX + route.halfZ) / 2);

/** Where each drone of a route starts on its lap (0 to 1): evenly spread, each pushed on by a fixed share of a slot. */
export const tokyoD03DroneSlots = (route: {drones: number}, index: number) =>
  Array.from({length: route.drones}, (_, drone) => (drone + TOKYO_D03_DRONE.jitter * tokyoShare(index, drone, 31)) / route.drones);

/** A point of a drone: `trail` 0 at the head to 1 at the end of the trail, which hangs behind the flight. */
export const tokyoD03DronePlace = (route: {centre: Vec3; halfX: number; halfZ: number; bob: number; turns: number}, slot: number, trail: number, phase: number): Vec3 => {
  const angle = route.turns * phase + TAU * slot - Math.sign(route.turns) * trail * tokyoD03TrailSpan(route);
  return [route.centre[0] + route.halfX * Math.cos(angle), route.centre[1] + route.bob * Math.sin(angle), route.centre[2] + route.halfZ * Math.sin(angle)];
};

const g = tokyoGlsl;
const FONT = TOKYO_D03_FONT;
const SHEET = TOKYO_D03_SHEET;
export const TOKYO_D03_SHEET_VERTEX = /* glsl */ `
  attribute vec3 grid; attribute vec3 stream; attribute vec3 atlas; attribute vec3 tint;
  varying vec2 vUv; varying vec3 vGrid; varying vec3 vStream; varying vec3 vAtlas; varying vec3 vTint;
  void main() {
    vUv = uv; vGrid = grid; vStream = stream; vAtlas = atlas; vTint = tint;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const TOKYO_D03_SHEET_FRAGMENT = /* glsl */ `
  uniform float uPhase; uniform sampler2D uLettering; uniform vec3 uWhite;
  varying vec2 vUv; varying vec3 vGrid; varying vec3 vStream; varying vec3 vAtlas; varying vec3 vTint;
  const float TAU = 6.28318530718;
  void main() {
    vec2 id = floor(vUv * vGrid.xy);
    float ink = smoothstep(${g(FONT.edge[0])}, ${g(FONT.edge[1])}, texture2D(uLettering, vec2(vAtlas.x + vUv.x * vAtlas.y, vUv.y * vAtlas.z)).r);
    float offset = mix(vStream.y, vStream.z, step(0.5, id.x));
    float run = fract((vGrid.y - 1.0 - id.y) / vGrid.y - vStream.x * uPhase / TAU - offset);
    float head = smoothstep(${g(SHEET.head)}, 1.0, run) * ink;
    float scan = ${g(1 - SHEET.scanDepth)} + ${g(SHEET.scanDepth)} * sin(TAU * vUv.y * vGrid.y * ${g(SHEET.scanLines)} - ${g(SHEET.scanTurns)} * uPhase);
    float edge = step(vUv.x, ${g(SHEET.edge)}) + step(${g(1 - SHEET.edge)}, vUv.x);
    float fade = 1.0 - smoothstep(${g(1 - SHEET.fadeTop)}, 1.0, vUv.y);
    float foot = ${g(SHEET.foot)} * exp(-vUv.y * vGrid.z / ${g(SHEET.footLength)});
    float alpha = (ink * (${g(SHEET.ghost)} + ${g(SHEET.tail)} * pow(run, ${g(SHEET.tailPower)})) + ${g(SHEET.field)} * scan + ${g(SHEET.edgeAlpha)} * edge + foot) * fade;
    vec3 color = mix(vTint, uWhite, head * ${g(SHEET.headWhite)}) * (1.0 + ${g(SHEET.headLift)} * head);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

const BAND = TOKYO_D03_BAND;
const PROJECTOR = TOKYO_D03_PROJECTOR;
export const TOKYO_D03_BAND_VERTEX = /* glsl */ `
  attribute float part; varying vec2 vUv; varying float vPart;
  void main() { vUv = uv; vPart = part; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
export const TOKYO_D03_BAND_FRAGMENT = /* glsl */ `
  uniform float uPhase; uniform float uTurns; uniform float uSegments; uniform float uGain;
  uniform vec3 uAtlas; uniform vec3 uColor; uniform vec3 uWhite; uniform sampler2D uLettering;
  varying vec2 vUv; varying float vPart;
  const float TAU = 6.28318530718;
  void main() {
    float around = fract(vUv.x + uTurns * uPhase / TAU);
    float face = gl_FrontFacing ? 1.0 : ${g(BAND.back)};
    if (vPart > 0.5) {
      float rays = ${g(1 - PROJECTOR.rayDepth)} + ${g(PROJECTOR.rayDepth)} * (0.5 + 0.5 * sin(TAU * around * ${g(PROJECTOR.rays)}));
      gl_FragColor = vec4(uColor * uGain, ${g(PROJECTOR.cone)} * pow(max(1.0 - vUv.y, 0.0), ${g(PROJECTOR.conePower)}) * rays * face);
      return;
    }
    float zone = step(${g(BAND.letter[0])}, vUv.y) * step(vUv.y, ${g(BAND.letter[1])});
    float up = clamp((vUv.y - ${g(BAND.letter[0])}) / (${g(BAND.letter[1])} - ${g(BAND.letter[0])}), 0.0, 1.0);
    float ink = smoothstep(${g(FONT.edge[0])}, ${g(FONT.edge[1])}, texture2D(uLettering, vec2(uAtlas.x + around * uAtlas.y, up * uAtlas.z)).r) * zone;
    float ticks = step(0.5, fract(around * uSegments * ${g(BAND.ticks)})) * step(${g(BAND.tick[0])}, vUv.y) * step(vUv.y, ${g(BAND.tick[1])});
    float rim = step(vUv.y, ${g(BAND.rim[0])}) + step(${g(BAND.rim[1])}, vUv.y);
    float alpha = (ink * ${g(BAND.ink)} + ticks * ${g(BAND.tickAlpha)} + rim * ${g(BAND.rimAlpha)} + ${g(BAND.field)}) * face;
    vec3 color = mix(uColor, uWhite, rim * ${g(BAND.rimWhite)});
    gl_FragColor = vec4(color * uGain, clamp(alpha, 0.0, 1.0));
  }
`;

const DRONE = TOKYO_D03_DRONE;
export const TOKYO_D03_DRONE_VERTEX = /* glsl */ `
  // orbit: centre and half size in x; shape: half size in z, rise, laps per loop, place on the lap (0..1);
  // trail: 0 at the head to 1 at the end of the trail, and the angle the whole trail spans.
  attribute vec4 orbit; attribute vec4 shape; attribute vec2 trail; attribute vec3 tint;
  uniform float uPhase; uniform vec3 uWhite;
  varying vec3 vColor; varying float vAlpha;
  const float TAU = 6.28318530718;
  void main() {
    float angle = shape.z * uPhase + TAU * shape.w - sign(shape.z) * trail.x * trail.y;
    vec3 place = vec3(orbit.x + orbit.w * cos(angle), orbit.y + shape.y * sin(angle), orbit.z + shape.x * sin(angle));
    float head = step(trail.x, 0.001);
    vColor = mix(tint * ${g(DRONE.trailGain)}, uWhite * ${g(DRONE.headGain)}, head);
    vAlpha = mix(${g(DRONE.trailAlpha)} * pow(1.0 - trail.x, ${g(DRONE.trailPower)}), 1.0, head);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
    gl_PointSize = mix(mix(${g(DRONE.near)}, ${g(DRONE.far)}, trail.x), ${g(DRONE.head)}, head);
  }
`;
export const TOKYO_D03_DRONE_FRAGMENT = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vColor, alpha * vAlpha);
  }
`;

export const createTokyoDirectionD03 = ({scene, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d03';
  const roles = palette.colors.map(linearRole);
  const cool = roles[0]!;
  const warm = roles[2]!;
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  const phase = {value: 0};
  const scaled = (rgb: Rgb, gain: number): Rgb => [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
  const vector = (rgb: Rgb, gain = 1) => new THREE.Vector3(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);
  const hologram = {transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false} as const;

  const dome = createTokyoSkyDome({
    phase, cobalt: scaled(cobalt, TOKYO_D03_SKY.cobalt), glowCool: scaled(cool, TOKYO_D03_SKY.glowCool), glowWarm: scaled(warm, TOKYO_D03_SKY.glowWarm),
  });
  group.add(dome.mesh);

  // The lettering, drawn once: the dot font written into a texture that the sheets and the bands read.
  const atlas = tokyoD03Atlas();
  const texels = new Uint8Array(atlas.width * atlas.height * 4);
  atlas.data.forEach((value, texel) => texels.set([value, value, value, 255], texel * 4));
  const lettering = new THREE.DataTexture(texels, atlas.width, atlas.height, THREE.RGBAFormat);
  lettering.magFilter = THREE.LinearFilter;
  lettering.minFilter = THREE.LinearFilter;
  lettering.needsUpdate = true;
  const blocks = tokyoD03Blocks();

  const glow: TokyoGlowBar[] = [];
  const dark: TokyoBar[] = [];

  // Lettering columns: one mesh of sheets, and per column the emitter that throws it, held by the wall.
  const sheets = tokyoD03Sheets();
  const tints: number[] = [];
  for (let corner = 0; corner < sheets.look.length; corner += 2) {
    const color = roles[sheets.look[corner]!]!;
    const gain = sheets.look[corner + 1]!;
    tints.push(color[0] * gain, color[1] * gain, color[2] * gain);
  }
  const sheetGeometry = new THREE.BufferGeometry();
  sheetGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sheets.position, 3));
  sheetGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(sheets.uv, 2));
  sheetGeometry.setAttribute('grid', new THREE.Float32BufferAttribute(sheets.grid, 3));
  sheetGeometry.setAttribute('stream', new THREE.Float32BufferAttribute(sheets.stream, 3));
  sheetGeometry.setAttribute('atlas', new THREE.Float32BufferAttribute(sheets.atlas, 3));
  sheetGeometry.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
  sheetGeometry.setIndex(sheets.index);
  const sheetMesh = new THREE.Mesh(sheetGeometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uLettering: {value: lettering}, uWhite: {value: vector(white)}},
    vertexShader: TOKYO_D03_SHEET_VERTEX, fragmentShader: TOKYO_D03_SHEET_FRAGMENT, ...hologram,
  }));
  sheetMesh.frustumCulled = false;
  group.add(sheetMesh);
  for (const column of TOKYO_D03_COLUMNS) {
    const rig = tokyoD03ColumnRig(column);
    dark.push(rig.arm, rig.plate);
    glow.push({...rig.strip, color: roles[column.role]!, gain: TOKYO_D03_EMITTER.stripGain * column.gain});
  }

  // Lettering bands around the central tower, each with its cone of light, and the projector collars on the tower.
  TOKYO_D03_BANDS.forEach((band, index) => {
    const parts = tokyoD03BandMesh(band);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(parts.position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(parts.uv, 2));
    geometry.setAttribute('part', new THREE.Float32BufferAttribute(parts.part, 1));
    geometry.setIndex(parts.index);
    const block = tokyoD03BlockUv(blocks[TOKYO_D03_COLUMNS.length + index]!, atlas);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: {
        uPhase: phase, uTurns: {value: band.turns}, uSegments: {value: band.segments}, uGain: {value: band.gain},
        uAtlas: {value: new THREE.Vector3(block[0], block[1], block[2])}, uColor: {value: vector(roles[band.role]!)}, uWhite: {value: vector(white)},
        uLettering: {value: lettering},
      },
      vertexShader: TOKYO_D03_BAND_VERTEX, fragmentShader: TOKYO_D03_BAND_FRAGMENT, ...hologram,
    }));
    mesh.position.set(TOKYO_TOWER.x, band.y, TOKYO_TOWER.z);
    mesh.rotation.set(band.tilt * 0.5, 0, band.tilt);
    mesh.frustumCulled = false;
    group.add(mesh);
    const projector = tokyoD03BandProjector(band);
    dark.push(projector.collar);
    glow.push({...projector.strip, color: roles[band.role]!, gain: TOKYO_D03_PROJECTOR.stripGain});
  });

  group.add(createTokyoGlowBars(glow), createTokyoDarkBars(dark));

  // Drones: a head and a trail of points per drone, placed on its route by the vertex shader.
  const orbits: number[] = [];
  const shapes: number[] = [];
  const trails: number[] = [];
  const droneTints: number[] = [];
  TOKYO_D03_ROUTES.forEach((route, index) => {
    const span = tokyoD03TrailSpan(route);
    const color = roles[route.role]!;
    for (const slot of tokyoD03DroneSlots(route, index)) {
      for (let point = 0; point <= TOKYO_D03_TRAIL.points; point++) {
        orbits.push(route.centre[0], route.centre[1], route.centre[2], route.halfX);
        shapes.push(route.halfZ, route.bob, route.turns, slot);
        trails.push(point / TOKYO_D03_TRAIL.points, span);
        droneTints.push(color[0], color[1], color[2]);
      }
    }
  });
  const droneGeometry = new THREE.BufferGeometry();
  droneGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((trails.length / 2) * 3), 3));
  droneGeometry.setAttribute('orbit', new THREE.Float32BufferAttribute(orbits, 4));
  droneGeometry.setAttribute('shape', new THREE.Float32BufferAttribute(shapes, 4));
  droneGeometry.setAttribute('trail', new THREE.Float32BufferAttribute(trails, 2));
  droneGeometry.setAttribute('tint', new THREE.Float32BufferAttribute(droneTints, 3));
  const drones = new THREE.Points(droneGeometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uWhite: {value: vector(white)}},
    vertexShader: TOKYO_D03_DRONE_VERTEX, fragmentShader: TOKYO_D03_DRONE_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  drones.frustumCulled = false;
  group.add(drones);

  scene.add(group);
  return {
    draw(frame) {
      phase.value = frame.phase;
      dome.draw(camera, frame.backgroundColor);
    },
    dispose() {
      disposeTokyoLook(scene, group);
      lettering.dispose();
    },
  };
};
