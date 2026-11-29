import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  createTokyoDirectionD01,
  TOKYO_D01_BEACON, TOKYO_D01_MOUNT, TOKYO_D01_PICTURE, TOKYO_D01_SCREEN_FRAGMENT, TOKYO_D01_SCREENS, TOKYO_D01_SPILL, TOKYO_D01_TOWER_LIGHT,
  tokyoD01ScreenColor, tokyoD01ScreenMean, tokyoD01ScreenParts, tokyoD01ScreenPixel, tokyoD01ScreenState, tokyoD01SpillColor, tokyoD01TowerBars,
  type TokyoD01ScreenState,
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

/** The mean of the picture over the screen, by sampling the pixel function on a grid. */
const integrate = (state: TokyoD01ScreenState, cells = 240) => {
  const sum = {a: 0, b: 0, bar: 0};
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const pixel = tokyoD01ScreenPixel(state, (column + 0.5) / cells, (row + 0.5) / cells);
      sum.a += pixel.a; sum.b += pixel.b; sum.bar += pixel.bar;
    }
  }
  return {a: sum.a / cells ** 2, b: sum.b / cells ** 2, bar: sum.bar / cells ** 2};
};

test('Tokyo look d01: three contained screens on the walls, none on the avenue', () => {
  assert.deepEqual(TOKYO_D01_SCREENS.map((screen) => [screen.name, screen.facing]), [['front-D0', 'front'], ['side-E1', 'right'], ['side-D1', 'left']]);
  for (const screen of TOKYO_D01_SCREENS) {
    assert.ok(Math.abs(screen.centre[0]) >= 9, `${screen.name} is off the avenue`);
    assert.ok(Number.isInteger(screen.wipe.turns) && screen.wipe.turns >= 1, `${screen.name}: whole wipes per loop`);
    assert.ok(Number.isInteger(screen.scroll) && screen.scroll !== 0, `${screen.name}: whole passes per loop`);
    // Contained: no field over 0.2 and no lamp over 1.6 (the study had fields at 0.42 and lamps at 2.4).
    for (const field of screen.fields) assert.ok(field.level > 0.05 && field.level <= 0.2, `${screen.name}: field level ${field.level}`);
    assert.ok(screen.lampGain > 0 && screen.lampGain <= 1.6, `${screen.name}: lamp gain`);
    assert.notEqual(screen.fields[0].role, screen.fields[1].role, `${screen.name}: two fields of different roles`);
    // A row of bars is at least 0.25 m tall on the wall, or it shimmers with the camera sway.
    assert.ok((screen.height / 6) * 0.32 >= 0.25, `${screen.name}: bar height`);
  }
  // The timing the look was drawn with: wipes per loop and passes of the bars (the front bars run down).
  assert.deepEqual(TOKYO_D01_SCREENS.map((screen) => [screen.wipe.turns, screen.scroll]), [[2, 1], [1, -1], [3, 2]]);
  // Smaller than the study: the front screen was 4.0 x 6.5 m and the side ones 9.5 m along the wall.
  assert.ok(TOKYO_D01_SCREENS[0]!.width * TOKYO_D01_SCREENS[0]!.height <= 0.75 * 4 * 6.5);
  assert.ok(TOKYO_D01_SCREENS[1]!.width <= 8 && TOKYO_D01_SCREENS[2]!.width <= 8);
  // The bars stay under the bloom threshold and under the white that clips.
  assert.ok(TOKYO_D01_PICTURE.bar > 0.3 && TOKYO_D01_PICTURE.bar <= 0.6);
});

test('Tokyo look d01: the wipe and the bars of a screen are whole cycles of the loop', () => {
  const state = (turns: number, offset: number, scroll: number, phase: number) => tokyoD01ScreenState({wipe: {turns, offset}, scroll}, phase);
  close(state(2, 0, 1, 0).share, 0.12, 'the wipe starts at its lowest');
  close(state(2, 0.5, 1, 0).share, 0.88, 'half a turn later it is at its highest');
  close(state(2, 0.25, 1, 0).share, 0.5, 'a quarter turn in, half way', 1e-12);
  close(state(2, 0, 1, Math.PI / 2).share, 0.88, 'two wipes per loop: highest a quarter loop in');
  close(state(1, 0, 1, Math.PI / 2).share, 0.5, 'one wipe per loop: half way a quarter loop in', 1e-12);
  close(state(1, 0, 1, Math.PI / 2).scroll, 0.25, 'one pass per loop');
  close(state(1, 0, -1, Math.PI / 2).scroll, 0.75, 'a negative pass runs the other way');
  close(state(1, 0, 2, Math.PI / 2).scroll, 0.5, 'two passes per loop');
  for (const screen of TOKYO_D01_SCREENS) {
    const share = (phase: number) => tokyoD01ScreenState(screen, phase).share;
    for (let step = 0; step < 720; step++) {
      const value = share((step / 720) * TAU);
      assert.ok(value >= 0.12 - 1e-9 && value <= 0.88 + 1e-9, `${screen.name}: both fields always show (${value})`);
    }
    close(share(TAU), share(0), `${screen.name}: wipe seam`, 1e-9);
    close(speed(share, TAU), speed(share, 0), `${screen.name}: wipe seam speed`, 1e-6);
    // The picture after a loop is the picture at the start, pixel by pixel, and one frame before the seam it is close.
    for (const phase of [0, 1.3]) {
      const before = tokyoD01ScreenState(screen, phase);
      const after = tokyoD01ScreenState(screen, phase + TAU);
      for (let row = 0; row < 40; row++) {
        for (let column = 0; column < 12; column++) {
          const [u, v] = [(column + 0.5) / 12, (row + 0.37) / 40];
          const [a, b] = [tokyoD01ScreenPixel(before, u, v), tokyoD01ScreenPixel(after, u, v)];
          closeAll([a.a, a.b, a.bar], [b.a, b.b, b.bar], `${screen.name}: pixel repeats`, 1e-6);
        }
      }
    }
  }
});

test('Tokyo look d01: the picture is two fields split by the wipe line, under one white bar per row', () => {
  const still = {share: 0.5, scroll: 0};
  // Row 0 (v 0 to 1/6) reaches 82% of the width inside the 10% margins: from u 0.1 to 0.756.
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.5, 1 / 12), {a: 0, b: 0, bar: 1});
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.75, 1 / 12), {a: 0, b: 0, bar: 1});
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.77, 1 / 12), {a: 0, b: 1, bar: 0}, 'past the bar, under the wipe line: the second field');
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.05, 1 / 12), {a: 0, b: 1, bar: 0}, 'the margin has no bar');
  // Row 3 (v 0.5 to 0.667) reaches 30%: to u 0.34; above the wipe line the field is the first one.
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.3, 7 / 12), {a: 0, b: 0, bar: 1});
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.4, 7 / 12), {a: 1, b: 0, bar: 0});
  // A bar takes the middle 32% of its row (0.34 to 0.66): none at 6% and at 90% of the row.
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.3, (4 + 0.06) / 6), {a: 1, b: 0, bar: 0});
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.3, (4 + 0.9) / 6), {a: 1, b: 0, bar: 0});
  assert.deepEqual(tokyoD01ScreenPixel(still, 0.3, (4 + 0.4) / 6), {a: 0, b: 0, bar: 1});
  close(tokyoD01ScreenPixel(still, 0.3, (4 + 0.34) / 6).bar, 0.5, 'the edge of a bar is soft', 1e-9);
  // The wipe line: the second field below it, the first above, half and half on it.
  close(tokyoD01ScreenPixel({share: 0.3, scroll: 0}, 0.95, 0.3).b, 0.5, 'on the line', 1e-9);
  assert.equal(tokyoD01ScreenPixel({share: 0.3, scroll: 0}, 0.95, 0.28).b, 1);
  assert.equal(tokyoD01ScreenPixel({share: 0.3, scroll: 0}, 0.95, 0.32).a, 1);
  // A positive pass runs the bars down: one row later, the place of row 0 shows row 1 (46%, to u 0.468), and
  // one row earlier it shows row 5 (54%, to u 0.532).
  assert.equal(tokyoD01ScreenPixel({share: 0.5, scroll: 1 / 6}, 0.5, 1 / 12).bar, 0);
  assert.equal(tokyoD01ScreenPixel({share: 0.5, scroll: 1 / 6}, 0.45, 1 / 12).bar, 1);
  assert.equal(tokyoD01ScreenPixel({share: 0.5, scroll: 5 / 6}, 0.5, 1 / 12).bar, 1);
  assert.equal(tokyoD01ScreenPixel({share: 0.5, scroll: 5 / 6}, 0.54, 1 / 12).bar, 0);
  for (const text of [
    'float rows = (vUv.y + uScroll) * 6.0;',
    'float row = mod(floor(rows), 6.0);',
    'float reach = row < 0.5 ? 0.82 : row < 1.5 ? 0.46 : row < 2.5 ? 0.68 : row < 3.5 ? 0.3 : row < 4.5 ? 0.74 : 0.54;',
    'smoothstep(0.34 - 0.04, 0.34 + 0.04, along) * (1.0 - smoothstep(0.66 - 0.04, 0.66 + 0.04, along))',
    'step(0.1, vUv.x) * step(vUv.x, 0.1 + reach * (1.0 - 2.0 * 0.1))',
    'float wipe = 1.0 - smoothstep(uShare - 0.01, uShare + 0.01, vUv.y);',
    'gl_FragColor = vec4(mix(mix(uFieldA, uFieldB, wipe), uBar, inRow * inReach), 1.0);',
  ]) assert.ok(TOKYO_D01_SCREEN_FRAGMENT.includes(text), `screen shader lacks: ${text}`);
});

test('Tokyo look d01: the light a screen throws is the mean of its picture at every phase', () => {
  // Mean reach 0.59 of the 80% between the margins, on 32% of every row.
  close(tokyoD01ScreenMean({share: 0.5}).bar, 0.59 * 0.8 * 0.32, 'bar share', 1e-12);
  close(tokyoD01ScreenMean({share: 0.25}).b, (1 - 0.15104) * 0.25, 'second field share', 1e-9);
  close(tokyoD01ScreenMean({share: 0.25}).a, (1 - 0.15104) * 0.75, 'first field share', 1e-9);
  for (const screen of TOKYO_D01_SCREENS) {
    for (let step = 0; step < 8; step++) {
      const state = tokyoD01ScreenState(screen, ((step + 0.3) / 8) * TAU);
      const [mean, sampled] = [tokyoD01ScreenMean(state), integrate(state)];
      close(mean.bar, sampled.bar, `${screen.name} step ${step}: bars`, 0.004);
      // The rows are not equally long, so the fields follow the wipe line within the bars of one row.
      close(mean.a, sampled.a, `${screen.name} step ${step}: first field`, 0.02);
      close(mean.b, sampled.b, `${screen.name} step ${step}: second field`, 0.02);
      close(sampled.a + sampled.b + sampled.bar, 1, 'the shares add up', 1e-9);
    }
  }
  const identity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  closeAll(
    tokyoD01ScreenColor({fields: [{role: 1, level: 0.5}, {role: 2, level: 0.25}]}, {a: 0.5, b: 0.3, bar: 0.2}, identity, [1, 1, 1]),
    [0.2 * 0.5, 0.5 * 0.5 + 0.2 * 0.5, 0.3 * 0.25 + 0.2 * 0.5], 'colour of some weights',
  );
  // Two lights at most three: one for the front screen, one between the two side screens, every screen in one.
  assert.deepEqual(TOKYO_D01_SPILL.map((light) => [light.name, [...light.screens]]), [['front', [0]], ['sides', [1, 2]]]);
  const [front, sides] = TOKYO_D01_SPILL;
  assert.ok(front.position[2] > TOKYO_D01_SCREENS[0]!.centre[2] + 4, 'the front light hangs in front of its screen');
  // Written out: the front light is 7.6 m in front of the picture and inside its outline (10.5 to 14.1 m across, 6.6 to 11.8 m up).
  assert.deepEqual(TOKYO_D01_SPILL.map((light) => [...light.position]), [[11, 9, 12], [0, 20.6, -16.25]]);
  assert.ok(Math.abs(front.position[0] - TOKYO_D01_SCREENS[0]!.centre[0]) < TOKYO_D01_SCREENS[0]!.width / 2, 'the front light is not beside its screen');
  assert.ok(Math.abs(front.position[1] - TOKYO_D01_SCREENS[0]!.centre[1]) < TOKYO_D01_SCREENS[0]!.height / 2, 'the front light is not above or below its screen');
  assert.equal(sides.position[0], 0);
  assert.equal(sides.position[2], TOKYO_D01_SCREENS[1]!.centre[2]);
  assert.ok(sides.position[1] > 15, 'the side light hangs high, off the street');
  for (const light of TOKYO_D01_SPILL) assert.ok(light.intensity > 0 && light.intensity <= 150 && light.range > 0 && light.range <= 30, `${light.name}: contained`);
  // Written out for the side light: side-E1 is 7.5 x 8 (cyan 0.11 over coral 0.15), side-D1 7.5 x 6.5 (amber 0.1 over cyan 0.11).
  const wipe = (turns: number, offset: number, phase: number) => 0.5 - 0.38 * Math.cos(turns * phase + offset * TAU);
  for (const phase of [0, 0.9, 2.6, 4.4]) {
    const [e1, d1] = [wipe(1, 0.12, phase), wipe(3, 0.61, phase)];
    const fields = 1 - 0.15104;
    const bars = 0.15104 * 0.5;
    const expected = [
      (60 * (fields * e1 * 0.15 + bars) + 48.75 * bars) / 108.75,
      (60 * bars + 48.75 * (fields * (1 - d1) * 0.1 + bars)) / 108.75,
      (60 * (fields * (1 - e1) * 0.11 + bars) + 48.75 * (fields * d1 * 0.11 + bars)) / 108.75,
    ];
    // Roles as pure red, green and blue: role 0 (cyan) reads on the third channel here, role 1 on the first, role 2 on the second.
    closeAll(tokyoD01SpillColor(sides, phase, [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [1, 1, 1]), expected, `side light at ${phase}`, 1e-9);
    closeAll(tokyoD01SpillColor(sides, phase + TAU, identity, [1, 1, 1]), tokyoD01SpillColor(sides, phase, identity, [1, 1, 1]), 'the light repeats after a loop', 1e-9);
  }
  // The front light, written out: coral 0.17 over amber 0.1, two wipes per loop starting 0.37 of a turn in.
  for (const phase of [0, 0.9, 2.6]) {
    const share = wipe(2, 0.37, phase);
    closeAll(
      tokyoD01SpillColor(front, phase, identity, [1, 1, 1]),
      [0.15104 * 0.5, (1 - 0.15104) * (1 - share) * 0.17 + 0.15104 * 0.5, (1 - 0.15104) * share * 0.1 + 0.15104 * 0.5], `front light at ${phase}`, 1e-9,
    );
  }
  // The light moves with the picture: over the loop each light changes by a visible share.
  for (const light of TOKYO_D01_SPILL) {
    const reds = Array.from({length: 120}, (_, step) => tokyoD01SpillColor(light, (step / 120) * TAU, identity, [0, 0, 0])[light.name === 'front' ? 1 : 0]);
    assert.ok(Math.max(...reds) > 1.5 * Math.min(...reds), `${light.name}: the light follows the wipe`);
  }
});

test('Tokyo look d01: every screen hangs from its wall, with the rail on the housing and a lamp at the end of each arm', () => {
  // The walls as the generator builds them: the front of the first right building at z 4, the side walls at x -10 and 10.
  const WALL = {front: 4, side: 10};
  const front = tokyoD01ScreenParts(TOKYO_D01_SCREENS[0]!);
  assert.equal(front.rotationY, 0);
  closeAll(front.housing.position, [12.3, 9.2, 4.175], 'front housing position');
  closeAll(front.housing.size, [4, 5.6, 0.35], 'front housing size');
  closeAll(front.rail.position, [12.3, 12.04, 4.31], 'front rail position');
  closeAll(front.rail.size, [4, 0.08, 0.08], 'front rail size');
  assert.equal(front.arms.length, 5);
  front.arms.forEach((arm, index) => {
    closeAll(arm.position, [12.3 + [-1.44, -0.72, 0, 0.72, 1.44][index]!, 12.04, 4.85], `front arm ${index}`);
    closeAll(arm.size, [0.06, 0.06, 1], `front arm ${index} size`);
    closeAll(front.lamps[index]!.position, [arm.position[0], 11.97, 5.35], `front lamp ${index}`);
    closeAll(front.lamps[index]!.size, [0.3, 0.16, 0.22], `front lamp ${index} size`);
  });
  const left = tokyoD01ScreenParts(TOKYO_D01_SCREENS[1]!);
  close(left.rotationY, Math.PI / 2, 'the screen of the left wall looks at +x');
  closeAll(left.housing.position, [-9.56, 21.5, -16.25], 'left housing position');
  closeAll(left.housing.size, [0.88, 8.4, 7.9], 'left housing size');
  closeAll(left.rail.position, [-9.16, 25.74, -16.25], 'left rail position');
  closeAll(left.rail.size, [0.08, 0.08, 7.9], 'left rail size');
  closeAll(left.arms.map((arm) => arm.position[2]), [-3.125, -1.875, -0.625, 0.625, 1.875, 3.125].map((offset) => -16.25 + offset), 'left arms along the wall');
  closeAll(left.arms[0]!.position, [-8.57, 25.74, -19.375], 'left arm');
  closeAll(left.arms[0]!.size, [1.1, 0.06, 0.06], 'left arm size');
  closeAll(left.lamps[0]!.position, [-8.02, 25.67, -19.375], 'left lamp');
  closeAll(left.lamps[0]!.size, [0.22, 0.16, 0.3], 'left lamp size');
  const right = tokyoD01ScreenParts(TOKYO_D01_SCREENS[2]!);
  close(right.rotationY, -Math.PI / 2, 'the screen of the right wall looks at -x');
  closeAll(right.housing.position, [9.56, 19.75, -16.25], 'right housing position');
  closeAll(right.rail.position, [9.16, 23.24, -16.25], 'right rail position');
  closeAll(right.arms[5]!.position, [8.57, 23.24, -13.125], 'right arm');
  closeAll(right.lamps[5]!.position, [8.02, 23.17, -13.125], 'right lamp');

  // Nothing floats, on any screen.
  for (const screen of TOKYO_D01_SCREENS) {
    const parts = tokyoD01ScreenParts(screen);
    const axis = screen.facing === 'front' ? 2 : 0;
    const out = screen.facing === 'left' ? -1 : 1;
    const wall = screen.facing === 'front' ? WALL.front : -out * WALL.side;
    const back = out > 0 ? low(parts.housing, axis) : high(parts.housing, axis);
    const face = out > 0 ? high(parts.housing, axis) : low(parts.housing, axis);
    close(back, wall, `${screen.name}: the housing reaches the wall`);
    assert.ok((screen.centre[axis] - face) * out > 0 && (screen.centre[axis] - face) * out <= 0.05, `${screen.name}: the picture sits just in front of its housing`);
    assert.ok(low(parts.housing, 1) < screen.centre[1] - screen.height / 2 && high(parts.housing, 1) > screen.centre[1] + screen.height / 2, `${screen.name}: the housing frames the picture`);
    close(low(parts.rail, 1), high(parts.housing, 1), `${screen.name}: the rail sits on the housing`);
    assert.equal(parts.arms.length, screen.lamps);
    parts.arms.forEach((arm, index) => {
      const lamp = parts.lamps[index]!;
      close(out > 0 ? low(arm, axis) : high(arm, axis), face, `${screen.name}: an arm starts at the rail`);
      close(out > 0 ? high(arm, axis) : low(arm, axis), lamp.position[axis], `${screen.name}: a lamp hangs at the end of its arm`);
      assert.ok(high(lamp, 1) > low(arm, 1) && lamp.position[1] < arm.position[1], `${screen.name}: the lamp hangs from the arm, touching it`);
      assert.ok(low(arm, 1) >= low(parts.rail, 1) && high(arm, 1) <= high(parts.rail, 1), `${screen.name}: the arm leaves the rail at its height`);
      const along = screen.facing === 'front' ? 0 : 2;
      assert.ok(Math.abs(lamp.position[along] - screen.centre[along]) < screen.width / 2, `${screen.name}: the lamps hang over the picture`);
    });
    // Off the avenue: every part is on a wall, above the street furniture.
    for (const part of [parts.housing, parts.rail, ...parts.arms, ...parts.lamps]) {
      assert.ok(low(part, 1) > 5 && Math.abs(part.position[0]) > 7.5, `${screen.name}: a part hangs over the avenue`);
    }
  }
  assert.deepEqual(TOKYO_D01_MOUNT.wall, WALL);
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
  assert.ok(line.includes("describe('Look drawn over the street: district is the lit district (LED screens, cobalt sky, lit tower), megacity the megacity in the distance, hologram the holographic layer; none leaves every pixel as it is')") && !/QA|study/.test(line), 'the prop is described as a look');
  assert.equal(/\bd0[123]\b/.test(line), false, 'the description names the values, not the study numbers');
  // The doc carries the table a pack round reads: the name the buyer sees, the value and the file.
  const doc = source('docs/themes/tokyo-future.md');
  for (const row of [
    '| Neon District | `district` | `directions/d01.ts` | `tests/tokyo-direction-d01.test.ts` |',
    '| Megacity | `megacity` | `directions/d02.ts` | `tests/tokyo-direction-d02.test.ts` |',
    '| Hologram | `hologram` | `directions/d03.ts` | `tests/tokyo-direction-d03.test.ts` |',
  ]) assert.ok(doc.includes(row), `the theme doc lacks the row: ${row}`);
  assert.ok(line.indexOf('.describe(') < line.indexOf(".default('none')"), 'describe before default');
  // No preset carries a direction in this round: the stills ask for it with props.
  assert.equal('direction' in (JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>), false);
  assert.ok(source('src/backgrounds/tokyo/scene.ts').includes("directions.draw(props.direction ?? 'none', {phase: motion.phase, backgroundColor: props.backgroundColor});"));
  for (const file of ['src/backgrounds/tokyo/directions/d01.ts', 'src/backgrounds/tokyo/directions/shared.ts']) {
    const text = source(file).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    // Light colours come from palette roles, the frame is the only clock, and nothing blends additively.
    assert.equal(/#[0-9a-fA-F]{6}\b|\b0x[0-9a-fA-F]{6}\b/.test(text), false, `${file}: a hex literal`);
    assert.equal(/Math\.random|Date\.now|performance\.now|AdditiveBlending|mixBlendMode/.test(text), false, `${file}: clock, random or additive blend`);
  }
  const look = source('src/backgrounds/tokyo/directions/d01.ts');
  for (const text of [
    'fragmentShader: TOKYO_D01_SCREEN_FRAGMENT, fog: false}',
    'const state = tokyoD01ScreenState(screen, frame.phase);',
    'uniforms.uShare.value = state.share;',
    'uniforms.uScroll.value = state.scroll;',
    'const color = tokyoD01SpillColor(light, frame.phase, roles, white);',
    'uFieldA: {value: vector(roles[screen.fields[0].role]!, screen.fields[0].level)},',
    'uFieldB: {value: vector(roles[screen.fields[1].role]!, screen.fields[1].level)},',
    'uBar: {value: vector(white, TOKYO_D01_PICTURE.bar)},',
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

  // The colours: the cyan, coral and amber roles, the cold white of the screens, the sky cobalt and the beacon red.
  const roles = palette.colors.map(linearRole);
  const [cyan, coral, amber] = roles as [Rgb, Rgb, Rgb];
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

  // Screens, written out: centre, turn about y, where the picture looks, its size and its two fields.
  const faces = shaped('PlaneGeometry');
  const FACES = [
    {at: [12.3, 9.2, 4.37], turn: 0, looks: [0, 0, 1], size: [3.6, 5.2], a: scaled(coral, 0.17), b: scaled(amber, 0.1)},
    {at: [-9.1, 21.5, -16.25], turn: Math.PI / 2, looks: [1, 0, 0], size: [7.5, 8], a: scaled(cyan, 0.11), b: scaled(coral, 0.15)},
    {at: [9.1, 19.75, -16.25], turn: -Math.PI / 2, looks: [-1, 0, 0], size: [7.5, 6.5], a: scaled(amber, 0.1), b: scaled(cyan, 0.11)},
  ];
  assert.equal(faces.length, FACES.length);
  faces.forEach((face, index) => {
    const expected = FACES[index]!;
    closeAll(face.position.toArray(), expected.at, `screen ${index} centre`);
    close(face.rotation.y, expected.turn, `screen ${index} turn`);
    // The picture looks at the camera or across the avenue, never into its wall.
    closeAll(new THREE.Vector3(0, 0, 1).applyEuler(face.rotation).toArray(), expected.looks, `screen ${index} looks`, 1e-12);
    const plane = (face.geometry as THREE.PlaneGeometry).parameters;
    assert.deepEqual([plane.width, plane.height], expected.size);
    const material = face.material as THREE.ShaderMaterial;
    assert.equal(material.fragmentShader, TOKYO_D01_SCREEN_FRAGMENT);
    assert.equal(material.fog, false);
    closeAll(vec(uniform(face, 'uFieldA')), expected.a, `screen ${index} first field`);
    closeAll(vec(uniform(face, 'uFieldB')), expected.b, `screen ${index} second field`);
    closeAll(vec(uniform(face, 'uBar')), scaled(white, 0.5), `screen ${index} bars`);
  });

  // The two lights, written out: position, intensity, reach and falloff. They are dark until the first frame.
  const lights = group.children.filter((child): child is THREE.PointLight => child instanceof THREE.PointLight);
  assert.deepEqual(lights.map((light) => [...light.position.toArray(), light.intensity, light.distance, light.decay]), [[11, 9, 12, 80, 30, 2], [0, 20.6, -16.25, 150, 30, 2]]);
  for (const light of lights) assert.deepEqual([light.color.r, light.color.g, light.color.b], [0, 0, 0]);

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

  // Everything that glows, in order: the lamps over each screen, the bars of the tower, the windows of each distant tower.
  const glowing = [
    ...TOKYO_D01_SCREENS.flatMap((screen) => tokyoD01ScreenParts(screen).lamps.map((lamp) => ({position: lamp.position, size: lamp.size, color: scaled(white, screen.lampGain)}))),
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
  // Written out: the first lamp of the front screen, the first lamp of the left wall and the lowest lit floor of the tower.
  const GLOWING = [
    {index: 0, position: [10.86, 11.97, 5.35], size: [0.3, 0.16, 0.22], color: scaled(white, 1)},
    {index: 5, position: [-8.02, 25.67, -19.375], size: [0.22, 0.16, 0.3], color: scaled(white, 1.6)},
    {index: 17, position: [-2, 11, -107.15], size: [4.7, 0.55, 0.05], color: scaled(lamps[2]!, 0.2)},
  ];
  for (const bar of GLOWING) {
    closeAll(instance(glow, bar.index).position, bar.position, `glow ${bar.index} written out`, 1e-4);
    closeAll(instance(glow, bar.index).size, bar.size, `glow ${bar.index} size written out`, 1e-5);
    closeAll(colorAt(bar.index), bar.color, `glow ${bar.index} colour written out`, 1e-6);
  }
  // The windows of each distant tower are on its own front face, 0.2 m proud of it.
  let pane = 17 + 24;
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

  // The dark parts, in order: housing, rail and arms of each screen, then one mast per distant tower.
  const parts = [
    ...TOKYO_D01_SCREENS.flatMap((screen) => {
      const {housing, rail, arms} = tokyoD01ScreenParts(screen);
      return [housing, rail, ...arms];
    }),
    ...boxes.map((box) => tokyoBeaconMast(box).mast),
  ];
  assert.equal(dark.count, 3 + 3 + 17 + 39);
  assert.equal(parts.length, dark.count);
  parts.forEach((part, index) => {
    closeAll(instance(dark, index).position, part.position, `dark ${index} position`, 1e-4);
    closeAll(instance(dark, index).size, part.size, `dark ${index} size`, 1e-5);
  });
  // Written out: the housing of the front screen reaches the wall at z 4, and every mast grips the front face of its tower.
  closeAll(instance(dark, 0).position, [12.3, 9.2, 4.175], 'front housing', 1e-5);
  closeAll(instance(dark, 0).size, [4, 5.6, 0.35], 'front housing size', 1e-5);
  SKYLINE_TOWERS.forEach((tower, index) => {
    closeAll(instance(dark, 23 + index).position, [tower.x + 4, tower.height + 1, tower.front + 0.15], `mast ${index}`, 1e-4);
    closeAll(instance(dark, 23 + index).size, [0.3, 6, 0.3], `mast ${index} size`, 1e-6);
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
  // colour, each screen gets its wipe and its bar pass, and each light the mean colour of its screens.
  const WIPES = [[2, 0.37, 1], [1, 0.12, -1], [3, 0.61, 2]] as const;
  for (const phase of [1.3, 4.1]) {
    camera.position.x += 0.25;
    layer.draw({phase, backgroundColor: '#0A1230'});
    assert.equal(uniform(dome, 'uPhase'), phase, 'the clouds get the phase');
    assert.equal(uniform(beacons, 'uPhase'), phase, 'the beacons get the phase');
    assert.deepEqual(dome.position.toArray(), camera.position.toArray(), 'the dome follows the camera');
    const zenith = uniform(dome, 'uZenith') as THREE.Color;
    closeAll([zenith.r, zenith.g, zenith.b], linearRole('#0A1230'), 'the zenith is the background colour', 1e-6);
    faces.forEach((face, index) => {
      const [turns, offset, scroll] = WIPES[index]!;
      const pass = (scroll * phase) / TAU;
      close(uniform(face, 'uShare') as number, 0.5 - 0.38 * Math.cos(turns * phase + offset * TAU), `screen ${index} wipe at ${phase}`);
      close(uniform(face, 'uScroll') as number, pass - Math.floor(pass), `screen ${index} bar pass at ${phase}`);
    });
    lights.forEach((light, index) => {
      closeAll([light.color.r, light.color.g, light.color.b], tokyoD01SpillColor(TOKYO_D01_SPILL[index]!, phase, roles, white), `light ${index} colour at ${phase}`);
      assert.ok(light.color.r + light.color.g + light.color.b > 0.05, `light ${index} is lit at ${phase}`);
    });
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
  assert.equal(freed, 2 * (1 + 3 + 2 + 2 + 1), 'dome, screens, rings, the two box batches and the beacons');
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
