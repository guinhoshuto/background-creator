import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  createTokyoDirectionD01,
  TOKYO_D01_BEACON, TOKYO_D01_TOWER_LIGHT, tokyoD01TowerBars,
} from '../src/backgrounds/tokyo/directions/d01';
import {createTokyoDirections, TOKYO_DIRECTIONS} from '../src/backgrounds/tokyo/directions/index';
import {
  TOKYO_BEACON_PULSE, TOKYO_BEACON_VERTEX, TOKYO_SKY, TOKYO_SKY_FRAGMENT, TOKYO_SKYLINE, TOKYO_TOWER,
  tokyoBeaconMast, tokyoBeaconPulse, tokyoShare, tokyoSkyColor, tokyoSkyDrift, tokyoSkylineBoxes, tokyoSkylineWindows,
  type TokyoBar,
} from '../src/backgrounds/tokyo/directions/shared';
import {linearRole} from '../src/backgrounds/tokyo/lights';
import {getTokyoPalette, TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb} from '../src/backgrounds/tokyo/palette';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

const TAU = Math.PI * 2;
const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const close = (actual: number, expected: number, message: string, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not ${expected}`);
const closeAll = (actual: readonly number[], expected: readonly number[], message: string, tolerance = 1e-9) => {
  assert.equal(actual.length, expected.length, `${message}: length`);
  actual.forEach((value, index) => close(value, expected[index]!, `${message}[${index}]`, tolerance));
};
const low = (bar: TokyoBar, axis: 0 | 1 | 2) => bar.position[axis] - bar.size[axis] / 2;
const high = (bar: TokyoBar, axis: 0 | 1 | 2) => bar.position[axis] + bar.size[axis] / 2;
/** Central difference of a function of the phase. */
const speed = (value: (phase: number) => number, phase: number) => (value(phase + 1e-4) - value(phase - 1e-4)) / 2e-4;

// A distant tower as the generator writes one: 8 m wide, 31 m tall, its front face at z -160.
const TOWER_BOX = {min: [0, 0, -170], max: [8, 31, -160]} as const;
// The 24 vertices of a box (6 faces of 4 corners), as the concrete batches hold them.
const boxVertices = (min: readonly number[], max: readonly number[]) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    for (let corner = 0; corner < 4; corner++) {
      out.push(corner & 1 ? max[0]! : min[0]!, corner & 2 ? max[1]! : min[1]!, face % 2 ? max[2]! : min[2]!);
    }
  }
  return out;
};

test('Tokyo looks: the fixed share is the hash a Python port of it prints', () => {
  // Printed by a Python port (32-bit multiplies, unsigned shifts), not by the module under test.
  close(tokyoShare(0, 0, 0), 0.524741076, 'share(0, 0, 0)', 1e-9);
  close(tokyoShare(3, 7, 2), 0.641548778, 'share(3, 7, 2)', 1e-9);
  close(tokyoShare(76, 1, 5), 0.981687427, 'share(76, 1, 5)', 1e-9);
  close(tokyoShare(12, 41, 9), 0.714853928, 'share(12, 41, 9)', 1e-9);
});

test('Tokyo looks: the distant towers are the tall boxes behind the street', () => {
  assert.deepEqual(TOKYO_SKYLINE, {behindZ: -135, minHeight: 10, count: 39});
  const positions = [
    ...boxVertices([0, 0, -170], [8, 31, -160]), // a distant tower
    ...boxVertices([-12, 0, -40], [-10, 30, -20]), // a street building: in front of z -135
    ...boxVertices([20, 60, -180], [24, 63, -176]), // a roof box: too short
  ];
  assert.deepEqual(tokyoSkylineBoxes(positions), [{min: [0, 0, -170], max: [8, 31, -160]}]);
});

test('Tokyo looks: a distant tower gets a centred window grid on its front face, 60% lit and dimmed with distance', () => {
  // The lit cells (row, column, tone) and the brightness share of each, from the Python port of the hash.
  const expected = [
    [0, 0, 2, 0.674033], [0, 1, 1, 0.723912], [1, 0, 0, 0.730807], [1, 1, 1, 0.993404], [1, 2, 0, 0.988585], [2, 0, 2, 0.81456], [2, 1, 2, 0.388538],
    [2, 2, 2, 0.475397], [3, 1, 1, 0.380662], [3, 2, 2, 0.318229], [4, 1, 2, 0.044924], [4, 2, 2, 0.094587], [5, 0, 0, 0.653532], [5, 1, 1, 0.823984],
    [6, 0, 2, 0.712183], [6, 1, 1, 0.719693], [7, 1, 0, 0.28924], [7, 2, 1, 0.616763], [8, 1, 2, 0.619774], [8, 2, 2, 0.72769],
  ] as const;
  const windows = tokyoSkylineWindows(TOWER_BOX, 4);
  assert.equal(windows.length, expected.length);
  // 25 m behind the first row: 0.45 * exp(-25 / 90) at most, and 60% of that at least.
  const fade = 0.45 * Math.exp(-25 / 90);
  windows.forEach((pane, index) => {
    const [row, column, tone, share] = expected[index]!;
    // Three columns 1.9 m apart, centred on the 8 m face: 2.1, 4.0 and 5.9; rows every 3 m from 3 m up; 0.2 m proud of the face.
    closeAll(pane.position, [2.1 + 1.9 * column, 3 + 3 * row, -159.8], `pane ${index} position`);
    assert.deepEqual(pane.size, [1.15, 1.5, 0.05]);
    assert.equal(pane.tone, tone, `pane ${index} tone`);
    close(pane.gain, fade * (0.6 + 0.4 * share), `pane ${index} gain`, 1e-6);
    assert.ok(pane.position[1] + pane.size[1] / 2 < TOWER_BOX.max[1], 'a pane stays under the roof line');
  });
  // A tower in the first row keeps the whole 0.45; one row further back is dimmer.
  const near = tokyoSkylineWindows({min: [0, 0, -145], max: [8, 31, -135]}, 4);
  close(Math.max(...near.map((pane) => pane.gain)), 0.45 * (0.6 + 0.4 * 0.993404), 'first row gain', 1e-6);
  // Over many towers the lit share is the 60% of the references (50 to 70%).
  let lit = 0;
  let cells = 0;
  for (let index = 0; index < 39; index++) {
    lit += tokyoSkylineWindows({min: [0, 0, -170], max: [9, 40, -160]}, index).length;
    cells += 4 * 12;
  }
  assert.ok(Math.abs(lit / cells - 0.6) < 0.03, `lit share ${lit / cells}`);
});

test('Tokyo looks: a warning light sits on a mast that grips the front face of its tower', () => {
  const {light, mast} = tokyoBeaconMast(TOWER_BOX);
  closeAll(light, [4, 35, -159.65], 'light');
  closeAll(mast.position, [4, 32, -159.85], 'mast position');
  closeAll(mast.size, [0.3, 6, 0.3], 'mast size');
  close(low(mast, 2), TOWER_BOX.max[2], 'the back of the mast touches the wall');
  assert.ok(low(mast, 1) < TOWER_BOX.max[1] - 1, 'the foot of the mast overlaps the wall below the roof line');
  close(high(mast, 1), light[1], 'the light is at the top of the mast');
  assert.ok(light[2] > high(mast, 2), 'the light is in front of the mast');
  assert.ok(light[1] - TOWER_BOX.max[1] >= 4, 'the light clears the roof box');
});

test('Tokyo looks: warning lights pulse six whole times per loop and never go off', () => {
  close(tokyoBeaconPulse(0, 0), 0.3, 'floor at the zero of the sine');
  close(tokyoBeaconPulse(Math.PI / 12, 0), 1, 'peak when 6 * phase is a quarter turn');
  close(tokyoBeaconPulse(0, 0.25), 1, 'a seed is a share of a turn');
  close(tokyoBeaconPulse(Math.PI / 36, 0), 0.3 + 0.7 * 0.5 ** 6, 'half a sine to the sixth power');
  close(tokyoBeaconPulse(Math.PI / 4, 0), 0.3, 'the negative half of the sine stays at the floor');
  for (const seed of [0, 0.31, 0.6, 0.97]) {
    let peaks = 0;
    for (let step = 0; step < 3600; step++) {
      const before = tokyoBeaconPulse((step / 3600) * TAU, seed);
      const after = tokyoBeaconPulse(((step + 1) / 3600) * TAU, seed);
      assert.ok(before >= 0.3 - 1e-12 && before <= 1 + 1e-12, 'range');
      if (before < 0.65 && after >= 0.65) peaks++;
    }
    assert.equal(peaks, 6, `six pulses per loop (seed ${seed})`);
    for (const phase of [0, 0.4, 2.2]) close(tokyoBeaconPulse(phase + TAU, seed), tokyoBeaconPulse(phase, seed), 'repeats after a loop', 1e-9);
    close(speed((phase) => tokyoBeaconPulse(phase, seed), TAU), speed((phase) => tokyoBeaconPulse(phase, seed), 0), 'seam speed', 1e-6);
  }
  assert.ok(Number.isInteger(TOKYO_BEACON_PULSE.turns));
  for (const text of ['vPulse = 0.3 + 0.7 * pow(max(0.0, sin(6.0 * uPhase + seed * 6.28318530718)), 6.0);']) {
    assert.ok(TOKYO_BEACON_VERTEX.includes(text), `beacon shader lacks: ${text}`);
  }
});

test('Tokyo looks: the sky runs from cobalt at the roofs to the background colour overhead, with a low city glow', () => {
  const colours = {zenith: [0.01, 0.02, 0.04], cobalt: [0.1, 0.2, 0.5], glowCool: [0, 0.5, 1], glowWarm: [1, 0.5, 0]} as const;
  // Horizon, clear: 36% of the cobalt plus the whole warm glow (0.09).
  closeAll(tokyoSkyColor({elevation: 0, cloud: 0, ...colours}), [0.036 + 0.09, 0.072 + 0.045, 0.18], 'horizon');
  closeAll(tokyoSkyColor({elevation: -0.3, cloud: 0, ...colours}), [0.126, 0.117, 0.18], 'below the horizon is the horizon');
  // High up, clear: the background plus 16% of the cobalt, and a cool glow that has fallen by exp(-0.5 / 0.16).
  const glow = 0.09 * Math.exp(-0.5 / 0.16);
  const clear = [0.01 + 0.016, 0.02 + 0.032, 0.04 + 0.08];
  const open = [clear[0]!, clear[1]! + 0.5 * glow, clear[2]! + glow];
  closeAll(tokyoSkyColor({elevation: 0.5, cloud: 0, ...colours}), open, 'overhead');
  // Under a full cloud: 55% of the clear sky, the underside lit by the mixed glow colour, 60% of the glow, 85% cover.
  const lit = 0.012 + 0.05 * Math.exp(-0.5 / 0.28);
  const clouded = [clear[0]! * 0.55 + 0.55 * lit, clear[1]! * 0.55 + 0.5 * lit + 0.5 * glow * 0.6, clear[2]! * 0.55 + 0.45 * lit + glow * 0.6];
  closeAll(tokyoSkyColor({elevation: 0.5, cloud: 1, ...colours}), open.map((value, i) => value + (clouded[i]! - value) * 0.85), 'clouded');
  // Half way up the gradient (elevation 0.26: the smoothstep of 0.5 is 0.5).
  const half = tokyoSkyColor({elevation: 0.26, cloud: 0, ...colours, glowCool: [0, 0, 0], glowWarm: [0, 0, 0]});
  closeAll(half, [(0.036 + 0.026) / 2, (0.072 + 0.052) / 2, (0.18 + 0.12) / 2], 'half way');
  // A field, not a light: never over the ceiling, whatever the glow; and never pure black, even with a black background.
  assert.deepEqual(tokyoSkyColor({elevation: 0, cloud: 0, ...colours, glowWarm: [100, 100, 100]}), [0.9, 0.9, 0.9]);
  for (const elevation of [0, 0.2, 0.6, 1]) {
    for (const cloud of [0, 0.5, 1]) {
      const color = tokyoSkyColor({elevation, cloud, ...colours, zenith: [0, 0, 0]});
      assert.ok(Math.min(...color) > 0.005, `sky at ${elevation} with cloud ${cloud} is not black`);
    }
  }
  // The glow is strongest at the horizon.
  const glowAt = (elevation: number) => tokyoSkyColor({elevation, cloud: 0, zenith: [0, 0, 0], cobalt: [0, 0, 0], glowCool: [1, 1, 1], glowWarm: [1, 1, 1]})[0];
  close(glowAt(0), 0.09, 'glow at the horizon');
  close(glowAt(0.16), 0.09 / Math.E, 'glow one fall above');
  // The clouds are lit from below: brighter near the horizon than overhead.
  const cloudAt = (elevation: number) => tokyoSkyColor({elevation, cloud: 1, zenith: [0, 0, 0], cobalt: [0, 0, 0], glowCool: [0, 0, 0], glowWarm: [1, 1, 1]})[0];
  // At the horizon the open sky is the glow (0.09); the cloud is its lit underside (55% warm) plus 60% of the glow.
  close(cloudAt(0), 0.09 + (0.55 * (0.012 + 0.05) + 0.09 * 0.6 - 0.09) * 0.85, 'cloud underside at the horizon');
  assert.ok(cloudAt(0) > cloudAt(0.5) && cloudAt(0.5) > 0.012 * 0.55 * 0.85);

  closeAll(tokyoSkyDrift(0), [0.3, 0], 'drift at 0');
  closeAll(tokyoSkyDrift(Math.PI / 2), [0, 0.3], 'drift a quarter loop in', 1e-12);
  for (const phase of [0, 0.7, 3.1]) {
    closeAll(tokyoSkyDrift(phase + TAU), tokyoSkyDrift(phase), 'drift repeats after a loop', 1e-9);
    close(Math.hypot(...tokyoSkyDrift(phase)), 0.3, 'drift radius');
  }
  for (const axis of [0, 1] as const) close(speed((phase) => tokyoSkyDrift(phase)[axis], TAU), speed((phase) => tokyoSkyDrift(phase)[axis], 0), 'drift seam speed', 1e-6);
  assert.ok(Number.isInteger(TOKYO_SKY.cloud.turns));
  for (const text of [
    'mix(uCobalt * 0.36, uZenith + uCobalt * 0.16, smoothstep(0.02, 0.5, e))',
    'mix(uGlowWarm, uGlowCool, smoothstep(0.0, 0.22, e)) * 0.09 * exp(-e / 0.16)',
    '0.3 * vec2(cos(1.0 * uPhase), sin(1.0 * uPhase))',
    'smoothstep(0.4, 0.74, tokyoSkyFbm(dir.xz / (e + 0.12) * 7.0 + drift))',
    'clear * 0.55 + mix(uGlowWarm, uGlowCool, 0.45) * (0.012 + 0.05 * exp(-e / 0.28)) + glow * 0.6',
    'mix(clear + glow, clouded, cloud * 0.85)',
    'min(color, vec3(0.9))',
    'float e = max(dir.y, 0.0);',
  ]) assert.ok(TOKYO_SKY_FRAGMENT.includes(text), `sky shader lacks: ${text}`);
});

test('Tokyo look d01: no screen and no light of its own on the street (owner, 2026-11-30)', () => {
  // The owner took the three LED screens out with everything that came with them: picture, housing, rail,
  // floodlights and the light they threw on the facades. The street keeps its own signs and light.
  const look = source('src/backgrounds/tokyo/directions/d01.ts').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  for (const gone of ['PlaneGeometry', 'PointLight', 'SpotLight', 'ShaderMaterial', 'uShare', 'uScroll', 'SCREEN_FRAGMENT']) {
    assert.equal(look.includes(gone), false, `d01.ts still has ${gone}`);
  }
});

test('Tokyo look d01: the tower is a dense stack of lit floors under a crown of vertical fins, dim where it crosses the calm centre', () => {
  assert.deepEqual(TOKYO_TOWER, {
    x: -2, z: -110, bodyFront: -107.3, bodyHalf: 2.6, bodyTop: 55, crownFront: -107.95, crownHalf: 1.9, crownTop: 66.5,
    rings: [{y: 55.85, radius: 4.2, tube: 0.16}, {y: 63.25, radius: 2.95, tube: 0.14}], tip: 75.15,
  });
  // The two rings wrap the tower: one around the top of the body, a smaller one around the crown, both thin tubes.
  const [lower, upper] = TOKYO_TOWER.rings;
  assert.ok(lower.y > 55 && lower.y < upper.y && upper.y < 66.5, 'the rings sit between the top of the body and the top of the crown');
  assert.ok(lower.radius > 2.6 && upper.radius > 1.9 && upper.radius < lower.radius, 'each ring clears the tower it wraps');
  assert.ok(upper.tube > 0.1 && upper.tube <= lower.tube && lower.tube < 0.2, 'the rings are thin tubes');
  const bars = tokyoD01TowerBars();
  for (const bar of bars) assert.equal(bar.size[2], 0.05, `a ${bar.part} is a thin plate`);
  // The lit floors (height, window tone) from the Python port of the hash: 40% of the floors below 37 m, every
  // 3 m, and 85% of them above, every 1.5 m.
  const floors = [[11, 2], [14, 2], [17, 1], [23, 1], [26, 2], [35, 2], [39.5, 2], [41, 1], [44, 2], [45.5, 1], [47, 2], [48.5, 2], [50, 1], [51.5, 2], [53, 2]] as const;
  const drawn = bars.filter((bar) => bar.part === 'floor');
  assert.deepEqual(drawn.map((bar) => [bar.position[1], bar.tone]), floors);
  for (const bar of drawn) {
    const calm = bar.position[1] < 37;
    closeAll([bar.position[0], bar.position[2]], [-2, -107.15], 'a floor is on the front face, just proud of it');
    closeAll(bar.size, [4.7, calm ? 0.55 : 0.8, 0.05], 'floor size');
    assert.equal(bar.gain, calm ? 0.2 : 0.9, 'floor gain');
  }
  const columns = bars.filter((bar) => bar.part === 'column');
  closeAll(columns.map((bar) => bar.position[0]), [-4.45, -4.45, 0.45, 0.45], 'column x');
  assert.deepEqual(columns.map((bar) => [bar.position[1], bar.size[1], bar.gain, bar.tone]), [[21.5, 31, 0.14, 'white'], [46, 18, 0.5, 'white'], [21.5, 31, 0.14, 'white'], [46, 18, 0.5, 'white']]);
  for (const bar of columns) {
    assert.equal(bar.size[0], 0.22, 'column width');
    close(bar.position[2], -107.15, 'column depth');
    assert.ok(Math.abs(bar.position[0] - -2) + bar.size[0] / 2 <= 2.6, 'a column stays on the body');
  }
  // The crown: five fins that stand on the body and step up to the middle. No bar lies across it.
  const fins = bars.filter((bar) => bar.part === 'fin');
  closeAll(fins.map((bar) => bar.position[0]), [-3.4, -2.7, -2, -1.3, -0.6], 'fin x');
  closeAll(fins.map((bar) => high(bar, 1)), [60.5, 63, 66, 63, 60.5], 'fin tops');
  for (const fin of fins) {
    close(low(fin, 1), 55, 'a fin stands on the body');
    close(fin.position[2], -107.83, 'a fin is just proud of the crown glass');
    assert.equal(fin.size[0], 0.36);
    assert.equal(fin.gain, 1);
    assert.ok(fin.size[1] >= 10 * fin.size[0], 'a fin is a tall strip');
    assert.ok(Math.abs(fin.position[0] - -2) + fin.size[0] / 2 <= 1.9 && high(fin, 1) <= 66.5, 'a fin stays on the crown');
  }
  assert.equal(new Set(fins.map((fin) => fin.position[0].toFixed(3))).size, 5, 'no two fins stack on one column');
  assert.equal(bars.filter((bar) => bar.position[1] > 55 && bar.size[0] > bar.size[1]).length, 0, 'nothing wider than tall on the crown: no rungs');
  assert.equal(bars.length, floors.length + 4 + 5);
  // Calm centre: what lies wholly below 37 m (the part of the tower inside the centre third) stays dim.
  for (const bar of bars) {
    if (high(bar, 1) <= 37) assert.ok(bar.gain <= 0.2, `a ${bar.part} below the calm line is dim`);
    assert.ok(bar.gain > 0 && bar.gain <= 1, 'under the bloom threshold');
  }
  assert.equal(TOKYO_D01_TOWER_LIGHT.calmBelow, 37);
  // The rings are the one part of the tower that blooms: over the threshold in cyan, and no more than the study had.
  assert.ok(TOKYO_D01_TOWER_LIGHT.rings >= 2 && TOKYO_D01_TOWER_LIGHT.rings <= 2.4);
  assert.deepEqual(TOKYO_D01_BEACON, {size: 6, gain: 2.6});
});

test('Tokyo look d01: the direction prop is a product prop, and the look follows the fixed rules', () => {
  assert.deepEqual([...TOKYO_DIRECTIONS], ['none', 'district', 'megacity', 'hologram']);
  assert.equal(tokyoFutureLoopSchema.parse({}).direction, 'none');
  assert.equal(tokyoFutureLoopSchema.parse({direction: 'district'}).direction, 'district');
  assert.equal(tokyoFutureLoopSchema.safeParse({direction: 'd04'}).success, false);
  // The study numbers were the values until the looks got their names: each is refused, and the message lists the values to use.
  for (const old of ['d01', 'd02', 'd03']) {
    const refused = tokyoFutureLoopSchema.safeParse({direction: old});
    assert.equal(refused.success, false, `${old} is refused`);
    const issue = refused.error!.issues[0]!;
    assert.deepEqual(issue.path, ['direction']);
    assert.equal(issue.message, 'Invalid option: expected one of "none"|"district"|"megacity"|"hologram"');
  }
  const line = source('src/backgrounds/TokyoFutureLoop.tsx').split('\n').find((text) => text.includes('direction: z.enum(TOKYO_DIRECTIONS)'))!;
  assert.ok(line.includes("describe('Look drawn over the street: district is the lit district (cobalt sky, lit tower, warning lights), megacity the megacity in the distance, hologram the holographic layer; none leaves every pixel as it is')") && !/QA|study/.test(line), 'the prop is described as a look');
  assert.equal(/\bd0[123]\b/.test(line), false, 'the description names the values, not the study numbers');
  // The doc carries the table a pack round reads: the name the buyer sees, the value and the file.
  const doc = source('docs/themes/tokyo-future.md');
  for (const row of [
    '| Neon District | `district` | `directions/d01.ts` | `tests/tokyo-direction-d01.test.ts` |',
    '| Megacity | `megacity` | `directions/d02.ts` | `tests/tokyo-direction-d02.test.ts` |',
    '| Hologram | `hologram` | `directions/d03.ts` | `tests/tokyo-direction-d03.test.ts` |',
  ]) assert.ok(doc.includes(row), `the theme doc lacks the row: ${row}`);
  assert.ok(line.indexOf('.describe(') < line.indexOf(".default('none')"), 'describe before default');
  // The preset names direction none: the offline preview reads it raw and draws no look; the stills ask for a look with props.
  assert.equal((JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>).direction, 'none', 'the preset draws no look');
  assert.ok(source('src/backgrounds/tokyo/scene.ts').includes("directions.draw(props.direction ?? 'none', {phase: motion.phase, backgroundColor: props.backgroundColor});"));
  for (const file of ['src/backgrounds/tokyo/directions/d01.ts', 'src/backgrounds/tokyo/directions/shared.ts']) {
    const text = source(file).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    // Light colours come from palette roles, the frame is the only clock, and nothing blends additively.
    assert.equal(/#[0-9a-fA-F]{6}\b|\b0x[0-9a-fA-F]{6}\b/.test(text), false, `${file}: a hex literal`);
    assert.equal(/Math\.random|Date\.now|performance\.now|AdditiveBlending|mixBlendMode/.test(text), false, `${file}: clock, random or additive blend`);
  }
  const look = source('src/backgrounds/tokyo/directions/d01.ts');
  for (const text of [
    'const {light, mast} = tokyoBeaconMast(box);',
    'dark.push(mast);',
  ]) assert.ok(look.includes(text), `d01.ts lacks: ${text}`);
});

// A stand-in for the city model: the 39 distant towers as concrete boxes (24 vertices each, as the batches hold
// them) under a moved parent, so the corners have to be read in world space, plus two boxes the look must skip.
const SKYLINE_TOWERS = Array.from({length: 39}, (_, index) => ({x: -80 + 4 * index, height: 20 + index, front: -140 - 2 * index}));
const buildCity = (towers: readonly {x: number; height: number; front: number}[]) => {
  const city = new THREE.Group();
  city.position.set(0, 0, -20);
  const add = (name: string, min: readonly [number, number, number], max: readonly [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]), new THREE.MeshBasicMaterial({name}));
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2 + 20);
    city.add(mesh);
  };
  towers.forEach((tower, index) => add(index % 2 ? 'concrete_dark' : 'concrete', [tower.x, 0, tower.front - 10], [tower.x + 8, tower.height, tower.front]));
  add('concrete', [-12, 0, -40], [-10, 30, -20]); // a street building, in front of z -135
  add('glass', [40, 0, -200], [48, 50, -190]); // a tall box of another material
  return city;
};
// tokyoShare(index, 41, 9) for the 39 towers, printed by the Python port of the hash.
const BEACON_SEEDS = [
  0.436899, 0.864373, 0.434227, 0.18, 0.120714, 0.506583, 0.276088, 0.269508, 0.848762, 0.08304, 0.903655, 0.48326, 0.714854,
  0.053745, 0.058534, 0.522587, 0.024706, 0.252179, 0.847261, 0.273387, 0.339556, 0.46053, 0.86183, 0.759083, 0.756199, 0.725318,
  0.43116, 0.043377, 0.365591, 0.241803, 0.548883, 0.057629, 0.054239, 0.662326, 0.111579, 0.090474, 0.218266, 0.787905, 0.39088,
];
const scaled = (rgb: Rgb, gain: number) => [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
const uniform = (object: {material: THREE.Material | THREE.Material[]}, name: string): unknown => (object.material as THREE.ShaderMaterial).uniforms[name]!.value;
const vec = (value: unknown) => (value as THREE.Vector3).toArray();
/** Centre and size of one box of an instanced batch. */
const instance = (mesh: THREE.InstancedMesh, index: number) => {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(index, matrix);
  const e: readonly number[] = matrix.elements;
  return {position: [e[12]!, e[13]!, e[14]!], size: [e[0]!, e[5]!, e[10]!]};
};

test('Tokyo look d01: the scene holds the layout with every colour from its role, and each frame moves it with the phase', () => {
  const scene = new THREE.Scene();
  // The camera of the scene (scene.ts): its far plane is at 420 m.
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420);
  camera.position.set(0.4, 1.7, 9);
  const palette = getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274']);
  const layer = createTokyoDirectionD01({scene, city: buildCity(SKYLINE_TOWERS), camera, palette});
  assert.equal(scene.children.length, 1);
  const group = scene.children[0]!;
  assert.equal(group.name, 'tokyo-direction-d01');

  // The colours: the cyan, coral and amber roles, the cold white of the tower, the sky cobalt and the beacon red.
  const roles = palette.colors.map(linearRole);
  const [cyan, , amber] = roles as [Rgb, Rgb, Rgb];
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  const red = linearRole(tokyoRoleColor(palette, TOKYO_BEACON));
  const lamps = palette.windows.map(linearRole);
  assert.ok(Math.min(...white) > 0.5, 'the screen white is a bright near-white');
  assert.ok(cobalt[2] > 2 * cobalt[0] && cobalt[2] < 0.5, 'the sky cobalt is a deep blue');
  assert.ok(red[0] > 0.8 && red[0] > 4 * red[1] && red[0] > 4 * red[2], 'the beacon red is red');
  assert.ok(cyan[2] > 2 * cyan[0] && amber[0] > 2 * amber[2], 'cyan and amber are what they say');

  const plain = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh));
  const shaped = (type: string) => plain.filter((mesh) => mesh.geometry.type === type);

  // Sky dome: inside the far plane, seen from inside, drawn first and never written to depth; its glow is cyan
  // above and amber at the horizon.
  assert.equal(shaped('SphereGeometry').length, 1);
  const dome = shaped('SphereGeometry')[0]!;
  const sky = dome.material as THREE.ShaderMaterial;
  const radius = (dome.geometry as THREE.SphereGeometry).parameters.radius;
  assert.ok(radius > camera.near && radius < camera.far, 'the dome is inside the far plane');
  assert.equal(sky.fragmentShader, TOKYO_SKY_FRAGMENT);
  assert.deepEqual([sky.side, sky.depthWrite, sky.fog, dome.frustumCulled], [THREE.BackSide, false, false, false]);
  assert.ok(dome.renderOrder < 0, 'the dome is drawn first');
  closeAll(vec(uniform(dome, 'uCobalt')), cobalt, 'sky cobalt');
  closeAll(vec(uniform(dome, 'uGlowCool')), cyan, 'cool glow');
  closeAll(vec(uniform(dome, 'uGlowWarm')), amber, 'warm glow');

  // No screen and no screen light: the only planes and lights of the street are its own.
  assert.equal(shaped('PlaneGeometry').length, 0, 'no screen');
  assert.equal(group.children.some((child) => child instanceof THREE.Light), false, 'no light of its own');

  // The two rings of the tower, written out: flat, around its axis, cyan and bright enough to bloom.
  const rings = shaped('TorusGeometry');
  const RINGS = [[55.85, 4.2, 0.16], [63.25, 2.95, 0.14]] as const;
  assert.equal(rings.length, RINGS.length);
  rings.forEach((ring, index) => {
    const [y, around, tube] = RINGS[index]!;
    assert.deepEqual(ring.position.toArray(), [-2, y, -110]);
    close(ring.rotation.x, Math.PI / 2, 'a ring lies flat');
    const torus = (ring.geometry as THREE.TorusGeometry).parameters;
    assert.deepEqual([torus.radius, torus.tube], [around, tube]);
    const material = ring.material as THREE.MeshBasicMaterial;
    closeAll([material.color.r, material.color.g, material.color.b], scaled(cyan, 2.4), 'ring colour');
    assert.equal(material.fog, false);
  });

  const boxes = SKYLINE_TOWERS.map((tower) => ({min: [tower.x, 0, tower.front - 10], max: [tower.x + 8, tower.height, tower.front]}) as const);
  const batches = group.children.filter((child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh);
  assert.equal(batches.length, 2);
  const glow = batches.find((mesh) => mesh.material instanceof THREE.MeshBasicMaterial)!;
  const dark = batches.find((mesh) => mesh.material instanceof THREE.MeshStandardMaterial)!;

  // Everything that glows, in order: the bars of the tower, the windows of each distant tower.
  const glowing = [
    ...tokyoD01TowerBars().map((bar) => ({position: bar.position, size: bar.size, color: scaled(bar.tone === 'white' ? white : lamps[bar.tone]!, bar.gain)})),
    ...boxes.flatMap((box, index) => tokyoSkylineWindows(box, index).map((pane) => ({position: pane.position, size: pane.size, color: scaled(lamps[pane.tone]!, pane.gain)}))),
  ];
  assert.equal(glow.count, glowing.length);
  const tint = new THREE.Color();
  const colorAt = (index: number) => {
    glow.getColorAt(index, tint);
    return [tint.r, tint.g, tint.b];
  };
  glowing.forEach((bar, index) => {
    const drawn = instance(glow, index);
    closeAll(drawn.position, bar.position, `glow ${index} position`, 1e-4);
    closeAll(drawn.size, bar.size, `glow ${index} size`, 1e-5);
    closeAll(colorAt(index), bar.color, `glow ${index} colour`, 1e-6);
    assert.ok(Math.min(...colorAt(index)) > 0, `glow ${index} is lit`);
  });
  // Written out: the lowest lit floor of the tower comes first.
  const GLOWING = [
    {index: 0, position: [-2, 11, -107.15], size: [4.7, 0.55, 0.05], color: scaled(lamps[2]!, 0.2)},
  ];
  for (const bar of GLOWING) {
    closeAll(instance(glow, bar.index).position, bar.position, `glow ${bar.index} written out`, 1e-4);
    closeAll(instance(glow, bar.index).size, bar.size, `glow ${bar.index} size written out`, 1e-5);
    closeAll(colorAt(bar.index), bar.color, `glow ${bar.index} colour written out`, 1e-6);
  }
  // The windows of each distant tower are on its own front face, 0.2 m proud of it.
  let pane = 24;
  boxes.forEach((box, index) => {
    const count = tokyoSkylineWindows(box, index).length;
    assert.ok(count > 0, `tower ${index} has lit windows`);
    for (const end = pane + count; pane < end; pane++) {
      const {position} = instance(glow, pane);
      assert.ok(position[0]! > box.min[0] && position[0]! < box.max[0] && position[1]! > 0 && position[1]! < box.max[1], `window ${pane} is on tower ${index}`);
      close(position[2]!, box.max[2] + 0.2, `window ${pane} depth`, 1e-4);
    }
  });
  assert.equal(pane, glow.count);
  assert.equal((glow.material as THREE.MeshBasicMaterial).fog, false);

  // The dark parts: one mast per distant tower, nothing else.
  const parts = boxes.map((box) => tokyoBeaconMast(box).mast);
  assert.equal(dark.count, 39);
  assert.equal(parts.length, dark.count);
  parts.forEach((part, index) => {
    closeAll(instance(dark, index).position, part.position, `dark ${index} position`, 1e-4);
    closeAll(instance(dark, index).size, part.size, `dark ${index} size`, 1e-5);
  });
  // Written out: every mast grips the front face of its tower.
  SKYLINE_TOWERS.forEach((tower, index) => {
    closeAll(instance(dark, index).position, [tower.x + 4, tower.height + 1, tower.front + 0.15], `mast ${index}`, 1e-4);
    closeAll(instance(dark, index).size, [0.3, 6, 0.3], `mast ${index} size`, 1e-6);
  });
  // Dark blue-grey metal that takes the street light and the haze.
  const steel = dark.material as THREE.MeshStandardMaterial;
  closeAll([steel.color.r, steel.color.g, steel.color.b], [0.02, 0.024, 0.03], 'dark parts');
  assert.deepEqual([steel.roughness, steel.metalness, steel.fog], [0.7, 0.3, true]);

  // Warning lights: the tip of the central tower, then the top of each mast, each on its own beat.
  const beacons = group.children.find((child): child is THREE.Points => child instanceof THREE.Points)!;
  const spots = beacons.geometry.getAttribute('position');
  const beats = beacons.geometry.getAttribute('seed');
  assert.deepEqual([spots.count, beats.count], [40, 40]);
  closeAll([spots.getX(0), spots.getY(0), spots.getZ(0)], [-2, 75.15, -110], 'the tip of the central tower', 1e-4);
  SKYLINE_TOWERS.forEach((tower, index) => {
    closeAll([spots.getX(index + 1), spots.getY(index + 1), spots.getZ(index + 1)], [tower.x + 4, tower.height + 4, tower.front + 0.35], `beacon ${index}`, 1e-4);
  });
  const seeds = Array.from({length: beats.count}, (_, index) => beats.getX(index));
  closeAll(seeds, [0.6, ...BEACON_SEEDS], 'beacon seeds', 2e-6);
  assert.equal(new Set(seeds).size, 40, 'no two beacons share a beat');
  const lamp = beacons.material as THREE.ShaderMaterial;
  assert.equal(lamp.vertexShader, TOKYO_BEACON_VERTEX);
  assert.deepEqual([lamp.transparent, lamp.depthWrite, lamp.fog, lamp.blending], [true, false, false, THREE.NormalBlending]);
  assert.equal(uniform(beacons, 'uSize'), 6);
  closeAll(vec(uniform(beacons, 'uColor')), scaled(red, 2.6), 'beacon colour');

  // Every frame: the phase reaches the clouds and the beacons, the dome follows the camera and takes the sky
  // colour.
  for (const phase of [1.3, 4.1]) {
    camera.position.x += 0.25;
    layer.draw({phase, backgroundColor: '#0A1230'});
    assert.equal(uniform(dome, 'uPhase'), phase, 'the clouds get the phase');
    assert.equal(uniform(beacons, 'uPhase'), phase, 'the beacons get the phase');
    assert.deepEqual(dome.position.toArray(), camera.position.toArray(), 'the dome follows the camera');
    const zenith = uniform(dome, 'uZenith') as THREE.Color;
    closeAll([zenith.r, zenith.g, zenith.b], linearRole('#0A1230'), 'the zenith is the background colour', 1e-6);
  }

  // Dispose: the look leaves the scene and frees every geometry and material it made.
  let freed = 0;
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
  layer.dispose();
  assert.equal(scene.children.length, 0, 'the look left the scene');
  assert.equal(freed, 2 * (1 + 2 + 2 + 1), 'dome, rings, the two box batches and the beacons');
});

test('Tokyo looks: each value of the direction prop builds its own look, one at a time, and none builds nothing', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420);
  camera.position.set(0.4, 1.7, 9);
  const directions = createTokyoDirections({scene, city: buildCity(SKYLINE_TOWERS), camera, palette: getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274'])});
  const frame = {phase: 0, backgroundColor: '#0A1230'};
  const built = () => scene.children.map((child) => child.name);
  directions.draw('none', frame);
  assert.deepEqual(built(), []);
  // The group of a look carries the number of its file.
  directions.draw('district', frame);
  assert.deepEqual(built(), ['tokyo-direction-d01']);
  directions.draw('megacity', frame);
  assert.deepEqual(built(), ['tokyo-direction-d02'], 'the look before leaves the scene');
  directions.draw('hologram', frame);
  assert.deepEqual(built(), ['tokyo-direction-d03']);
  directions.draw('hologram', frame);
  assert.deepEqual(built(), ['tokyo-direction-d03'], 'the same value does not build the look twice');
  directions.draw('none', frame);
  assert.deepEqual(built(), []);
  directions.draw('district', frame);
  directions.dispose();
  assert.deepEqual(built(), []);
});

test('Tokyo look d01: a city model without its 39 distant towers is refused with the way out', () => {
  const scene = new THREE.Scene();
  const context = {scene, camera: new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420), palette: getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274'])};
  assert.throws(
    () => createTokyoDirectionD01({...context, city: buildCity(SKYLINE_TOWERS.slice(1))}),
    /expected 39 distant towers in the city model and found 38\. Run npm run build:tokyo\./,
  );
  assert.equal(scene.children.length, 0, 'a refused look leaves nothing in the scene');
});
