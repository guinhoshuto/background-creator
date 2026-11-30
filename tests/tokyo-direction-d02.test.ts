import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  createTokyoDirectionD02,
  TOKYO_D02_BEACON, TOKYO_D02_BEAM, TOKYO_D02_BEAM_FRAGMENT, TOKYO_D02_BEAM_VERTEX, TOKYO_D02_CALM, TOKYO_D02_LANES, TOKYO_D02_MEGATOWER,
  TOKYO_D02_MEGATOWERS, TOKYO_D02_RING_CEILING, TOKYO_D02_RING_FRAGMENT, TOKYO_D02_RING_PULSE, TOKYO_D02_RINGS, TOKYO_D02_SKY, TOKYO_D02_SPOKE, TOKYO_D02_TOWER_LIGHT,
  TOKYO_D02_TRAFFIC, TOKYO_D02_TRAFFIC_VERTEX,
  tokyoD02AboveCalm, tokyoD02BeamAlpha, tokyoD02BeamAngle, tokyoD02BeamQuads, tokyoD02BeamTurn, tokyoD02LaneSlots, tokyoD02MegatowerParts,
  tokyoD02RingCeiling, tokyoD02RingGain, tokyoD02RingLevel, tokyoD02RingSpokes, tokyoD02RingSupport, tokyoD02SkylineBeacon, tokyoD02TowerPanes, tokyoD02VehiclePlace,
} from '../src/backgrounds/tokyo/directions/d02';
import {TOKYO_DIRECTIONS} from '../src/backgrounds/tokyo/directions/index';
import {TOKYO_SKY_FRAGMENT, TOKYO_TOWER, tokyoShare, type TokyoBar} from '../src/backgrounds/tokyo/directions/shared';
import {linearRole} from '../src/backgrounds/tokyo/lights';
import {getTokyoPalette, TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_VIOLET, tokyoRoleColor, type Rgb} from '../src/backgrounds/tokyo/palette';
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

/** The fixed share of the looks, ported to 64-bit integers: an oracle that shares no code with `tokyoShare`. */
const port = (a: number, b: number, c: number) => {
  const mask = 0xffffffffn;
  const word = (value: number) => BigInt.asUintN(32, BigInt(value));
  const times = (x: bigint, y: bigint) => (x * y) & mask;
  let h = (times(word(a + 11), 374761393n) + times(word(b + 7), 668265263n) + times(word(c + 3), 1274126177n)) & mask;
  h = times(h ^ (h >> 13n), 1103515245n);
  return Number(h ^ (h >> 16n)) / 4294967296;
};
/** The calm line written out: more than 0.27 m of height per metre of ground from the eye at (1.3, 5, 19). */
const aboveCalm = (x: number, y: number, z: number) => y - 5 > 0.27 * Math.hypot(x - 1.3, z - 19);

test('Tokyo look d02: the oracle of the fixed share prints what a Python port printed, and agrees with the module', () => {
  // The four values a Python port printed for the d01 test.
  close(port(0, 0, 0), 0.524741076, 'port(0, 0, 0)', 1e-9);
  close(port(3, 7, 2), 0.641548778, 'port(3, 7, 2)', 1e-9);
  close(port(76, 1, 5), 0.981687427, 'port(76, 1, 5)', 1e-9);
  close(port(12, 41, 9), 0.714853928, 'port(12, 41, 9)', 1e-9);
  for (const [a, b, c] of [[100, 27, 3], [16, -1, 5], [201, 41, 9], [105, 8 * 31 + 5, 20]] as const) assert.equal(tokyoShare(a, b, c), port(a, b, c));
});

test('Tokyo look d02: the calm line keeps the bright things over the centre third', () => {
  assert.deepEqual(TOKYO_D02_CALM, {eye: [1.3, 5, 19], slope: 0.27});
  // 100 m of ground from the eye: the line is 27 m over the eye, at 32 m.
  assert.equal(tokyoD02AboveCalm([101.3, 32.1, 19]), true);
  assert.equal(tokyoD02AboveCalm([101.3, 31.9, 19]), false);
  assert.equal(tokyoD02AboveCalm([1.3, 32.1, -81]), true);
  assert.equal(tokyoD02AboveCalm([1.3, 31.9, -81]), false);
  assert.equal(tokyoD02AboveCalm([-58.7, 32.1, -61]), true);
  assert.equal(tokyoD02AboveCalm([-58.7, 31.9, -61]), false);
  // Right on the line is not above it; under the eye nothing is.
  assert.equal(tokyoD02AboveCalm([1.3, 5, 19]), false);
  assert.equal(tokyoD02AboveCalm([1.3, -40, -81]), false);
  // The central tower crosses the line near 39 m: the frame row 360 px is at 37 m on it.
  assert.equal(tokyoD02AboveCalm([-2, 38.5, -107.15]), false);
  assert.equal(tokyoD02AboveCalm([-2, 39.5, -107.15]), true);
});

test('Tokyo look d02: six thick rings stack up the tower, two of them over the rings of the model', () => {
  assert.deepEqual(TOKYO_D02_RINGS, [
    {y: 42, radius: 5.6, tube: 0.42}, {y: 46.6, radius: 5.2, tube: 0.41}, {y: 51.2, radius: 4.8, tube: 0.4},
    {y: 55.85, radius: 4.2, tube: 0.38}, {y: 63.25, radius: 2.95, tube: 0.34}, {y: 69.5, radius: 1.5, tube: 0.24},
  ]);
  // The model has its rings at 55.85 m (radius 4.2, tube 0.16) and 63.25 m (radius 2.95, tube 0.14).
  assert.deepEqual(TOKYO_TOWER.rings, [{y: 55.85, radius: 4.2, tube: 0.16}, {y: 63.25, radius: 2.95, tube: 0.14}]);
  TOKYO_D02_RINGS.forEach((ring, index) => {
    assert.ok(ring.tube > 0.2, `ring ${index} is thicker than the rings of the model`);
    // Above the calm line, under the tip of the mast, and clear of the wall it circles.
    assert.ok(aboveCalm(-2, ring.y, -110 + ring.radius) && ring.y < 75.15, `ring ${index} height`);
    assert.ok(ring.radius - ring.tube > tokyoD02RingSupport(ring.y)[1], `ring ${index} clears the tower`);
    if (index > 0) assert.ok(ring.radius < TOKYO_D02_RINGS[index - 1]!.radius && ring.y > TOKYO_D02_RINGS[index - 1]!.y + 4, `ring ${index} narrows going up`);
  });
});

test('Tokyo look d02: the pulse of the rings climbs the tower twice per loop and closes the loop', () => {
  assert.deepEqual(TOKYO_D02_RING_PULSE, {turns: 2, step: 1 / 6, lead: 1 / 3, floor: 0.7, swing: 1.2, power: 2});
  // At phase 0: sin(120 deg) squared is 0.75 for the first ring, sin(60 deg) squared for the second, 0 for the third.
  close(tokyoD02RingGain(0, 0), 0.7 + 1.2 * 0.75, 'ring 0 at phase 0', 1e-12);
  close(tokyoD02RingGain(0, 1), 0.7 + 1.2 * 0.75, 'ring 1 at phase 0', 1e-12);
  close(tokyoD02RingGain(0, 2), 0.7, 'ring 2 at phase 0', 1e-12);
  close(tokyoD02RingGain(0, 3), 0.7, 'ring 3 at phase 0 (negative half)', 1e-12);
  // sin(165 deg) = 0.2588190451.
  close(tokyoD02RingGain(Math.PI / 8, 0), 0.7 + 1.2 * 0.2588190451 ** 2, 'ring 0 at pi/8', 1e-9);
  // A quarter of the loop (frame 180 of 720): the two rings over the model are near their peak.
  close(tokyoD02RingGain(Math.PI / 2, 3), 1.6, 'ring 3 at a quarter', 1e-12);
  close(tokyoD02RingGain(Math.PI / 2, 4), 1.6, 'ring 4 at a quarter', 1e-12);
  close(tokyoD02RingGain(Math.PI / 2, 0), 0.7, 'ring 0 at a quarter', 1e-12);
  for (let index = 0; index < 6; index++) {
    // Each ring peaks 30 degrees of phase after the one below it: the pulse goes up.
    const peak = -Math.PI / 12 + (index * Math.PI) / 6;
    close(tokyoD02RingGain(peak, index), 1.9, `ring ${index} peak`, 1e-12);
    close(tokyoD02RingGain(peak + Math.PI, index), 1.9, `ring ${index} second peak`, 1e-12);
    close(tokyoD02RingGain(peak + Math.PI / 2, index), 0.7, `ring ${index} rest`, 1e-12);
    for (const phase of [0, 0.37, 1.9, 4.4]) {
      const gain = tokyoD02RingGain(phase, index);
      assert.ok(gain >= 0.7 && gain <= 1.9 + 1e-12, `ring ${index} gain in range at ${phase}`);
      close(tokyoD02RingGain(phase + TAU, index), gain, `ring ${index} repeats at ${phase}`, 1e-9);
      close(speed((p) => tokyoD02RingGain(p, index), phase + TAU), speed((p) => tokyoD02RingGain(p, index), phase), `ring ${index} speed at the seam`, 1e-6);
    }
  }
  for (const text of [
    `float pulse = pow(max(0.0, sin(2.0 * uPhase + (${1 / 3} - uIndex * ${1 / 6}) * 6.28318530718)), 2.0);`,
    'uniform float uCeiling;',
    'gl_FragColor = vec4(uColor * min(0.7 + 1.2 * pulse, uCeiling), 1.0);',
  ]) assert.ok(TOKYO_D02_RING_FRAGMENT.includes(text), `the ring shader lacks: ${text}`);
});

test('Tokyo look d02: no ring crosses the bloom threshold, so the tower never lights or goes out in one frame', () => {
  // The scene's bloom: threshold 1 on three's luminance(); a texel over it passes whole, a flat ring blinked with it
  // (measured 2026-11-30 on dry stills of the region 780,0,360,360: +8.9 luma from frame 10 to 11, -9.1 from 49 to 50).
  assert.ok(source('src/backgrounds/tokyo/scene.ts').includes('new UnrealBloomPass(new THREE.Vector2(width, height), 0.62, 0.7, 1.0)'));
  const weights = THREE.ColorManagement.getLuminanceCoefficients(new THREE.Vector3(), THREE.LinearSRGBColorSpace).toArray();
  closeAll([...TOKYO_D02_RING_CEILING.weights], weights, 'the weights of three luminance()', 1e-12);
  assert.equal(TOKYO_D02_RING_CEILING.luma, 0.95);
  const luminance = (rgb: Rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  // #46D9EB in linear light is (0.0612461, 0.6938718, 0.8307699), luminance 0.5692596: the cap is 0.95 / 0.5692596.
  const cyan = linearRole('#46D9EB');
  closeAll([...cyan], [0.0612461, 0.6938718, 0.8307699], 'linear cyan', 1e-6);
  close(tokyoD02RingCeiling(cyan), 1.6688345, 'the cap of the cyan ring', 1e-6);
  // A dim colour never reaches the threshold: the cap is the top of the pulse. A black ring divides by zero into Infinity and keeps the top.
  close(tokyoD02RingCeiling([0.1, 0.1, 0.1]), 1.9, 'the cap of a dim ring', 1e-12);
  close(tokyoD02RingCeiling([0, 0, 0]), 1.9, 'the cap of a black ring', 1e-12);
  close(tokyoD02RingCeiling([1, 1, 1]), 0.95, 'the cap of a white ring', 1e-12);
  for (const hex of ['#46D9EB', '#FFFFFF', '#00FF66', '#3050FF', '#FF2050', '#204060']) {
    const color = linearRole(hex);
    const ceiling = tokyoD02RingCeiling(color);
    for (let index = 0; index < 6; index++) {
      let before = tokyoD02RingLevel(-TAU / 720, index, ceiling);
      for (let frame = 0; frame < 720; frame++) {
        const phase = (frame / 720) * TAU;
        const level = tokyoD02RingLevel(phase, index, ceiling);
        assert.ok(luminance(color) * level < 0.96, `${hex} ring ${index} frame ${frame} stays under the threshold`);
        assert.ok(level >= 0.7 - 1e-12 && level <= 1.9 + 1e-12, `${hex} ring ${index} frame ${frame} in range`);
        // A ramp, never a step: the pulse moves at most 1.2 * pi / 180 per frame (2 turns over 720 frames).
        assert.ok(Math.abs(level - before) <= 0.021, `${hex} ring ${index} frame ${frame} moves ${Math.abs(level - before)}`);
        before = level;
      }
      close(tokyoD02RingLevel(TAU, index, ceiling), tokyoD02RingLevel(0, index, ceiling), `${hex} ring ${index} closes the loop`, 1e-9);
    }
  }
  // Under the cap the ring is the pulse itself: frame 180 (a quarter) keeps both rings over the model at 1.6.
  close(tokyoD02RingLevel(Math.PI / 2, 3, 1.6688345), 1.6, 'ring 3 at a quarter, under the cap', 1e-12);
  close(tokyoD02RingLevel(Math.PI / 2, 4, 1.6688345), 1.6, 'ring 4 at a quarter, under the cap', 1e-12);
  close(tokyoD02RingLevel(-Math.PI / 12, 0, 1.6688345), 1.6688345, 'ring 0 at its peak, held at the cap', 1e-12);
});

test('Tokyo look d02: every ring is held by four spokes from the tower, each with a strip of light under it', () => {
  assert.deepEqual(TOKYO_D02_SPOKE, {thick: 0.5, bite: 0.1, strip: 0.2, stripGain: 0.5});
  // The tower: body 5.2 x 5.4 m up to 55 m, crown 3.8 x 4.1 m up to 66.5 m, then the mast.
  assert.deepEqual(tokyoD02RingSupport(54.9), [2.6, 2.7].map((value, index) => (index === 1 ? -107.3 + 110 : value)));
  closeAll(tokyoD02RingSupport(42), [2.6, 2.7], 'body');
  closeAll(tokyoD02RingSupport(55), [1.9, 2.05], 'crown from 55 m', 1e-9);
  closeAll(tokyoD02RingSupport(66.4), [1.9, 2.05], 'crown', 1e-9);
  assert.deepEqual(tokyoD02RingSupport(66.5), [0, 0]);
  // The lowest ring (42 m, radius 5.6) on the body: arms from 0.1 m inside the wall to the centre line of the tube.
  const lowest = tokyoD02RingSpokes({y: 42, radius: 5.6});
  assert.equal(lowest.length, 4);
  const ARMS = [
    {at: [2.05, 42, -110], size: [3.1, 0.5, 0.5]}, {at: [-6.05, 42, -110], size: [3.1, 0.5, 0.5]},
    {at: [-2, 42, -105.9], size: [0.5, 0.5, 3]}, {at: [-2, 42, -114.1], size: [0.5, 0.5, 3]},
  ];
  lowest.forEach((spoke, index) => {
    closeAll(spoke.arm.position, ARMS[index]!.at, `arm ${index} position`);
    closeAll(spoke.arm.size, ARMS[index]!.size, `arm ${index} size`);
    // The strip hangs under the arm, as long as the arm and 0.2 m thick: 42 - 0.25 - 0.1.
    closeAll(spoke.strip.position, [ARMS[index]!.at[0]!, 41.65, ARMS[index]!.at[2]!], `strip ${index} position`);
    closeAll(spoke.strip.size, ARMS[index]!.size.map((size) => (size === 0.5 ? 0.2 : size)), `strip ${index} size`);
    close(high(spoke.strip, 1), low(spoke.arm, 1), `strip ${index} touches the arm`);
  });
  // The ring over the first ring of the model, on the crown, and the top ring, on the mast.
  closeAll(tokyoD02RingSpokes({y: 55.85, radius: 4.2})[0]!.arm.position, [1, 55.85, -110], 'crown arm +x');
  closeAll(tokyoD02RingSpokes({y: 55.85, radius: 4.2})[0]!.arm.size, [2.4, 0.5, 0.5], 'crown arm +x size');
  closeAll(tokyoD02RingSpokes({y: 55.85, radius: 4.2})[2]!.arm.position, [-2, 55.85, -106.925], 'crown arm +z');
  closeAll(tokyoD02RingSpokes({y: 55.85, radius: 4.2})[3]!.arm.size, [0.5, 0.5, 2.25], 'crown arm -z size');
  closeAll(tokyoD02RingSpokes({y: 69.5, radius: 1.5})[1]!.arm.position, [-2.7, 69.5, -110], 'mast arm -x');
  closeAll(tokyoD02RingSpokes({y: 69.5, radius: 1.5})[1]!.arm.size, [1.6, 0.5, 0.5], 'mast arm -x size');
  for (const ring of TOKYO_D02_RINGS) {
    const [halfX, halfZ] = tokyoD02RingSupport(ring.y);
    tokyoD02RingSpokes(ring).forEach(({arm}, index) => {
      const axis = index < 2 ? 0 : 2;
      const centre = axis === 0 ? -2 : -110;
      const inner = Math.min(Math.abs(low(arm, axis) - centre), Math.abs(high(arm, axis) - centre));
      const outer = Math.max(Math.abs(low(arm, axis) - centre), Math.abs(high(arm, axis) - centre));
      assert.ok(inner < (axis === 0 ? halfX : halfZ) || inner < 0.2, `ring at ${ring.y}, arm ${index}: starts inside the tower`);
      close(outer, ring.radius, `ring at ${ring.y}, arm ${index}: ends in the tube`);
      assert.ok(arm.size[1] > ring.tube, 'an arm is thicker than the tube it holds, so it shows');
    });
  }
});

test('Tokyo look d02: the tower has three columns of panes, dim under the calm line, and three fins on the crown', () => {
  assert.deepEqual(TOKYO_D02_TOWER_LIGHT, {
    paneFrom: 8, paneStep: 1.5, panePitch: 1.55, paneSize: [1.25, 0.9], paneProud: 0.15,
    lit: 0.82, gain: 0.85, calmLit: 0.3, calmGain: 0.15, white: 0.6,
    fins: 3, finPitch: 1.1, finWidth: 0.36, finFoot: 1.2, finHead: 0.5, finProud: 0.12, finGain: 1,
    lampY: 67.6, lampRadius: 0.7, lampGain: 2.6,
  });
  // The grid written out: 31 floors from 8 m every 1.5 m (the last at 53 m), columns 1.55 m apart, 0.15 m proud of the face at z -107.3.
  const expected: {at: number[]; tone: string; gain: number}[] = [];
  for (let floor = 0; floor < 31; floor++) {
    const y = 8 + 1.5 * floor;
    for (const column of [-1, 0, 1]) {
      const bright = aboveCalm(-2 + 1.55 * column, y, -107.15);
      if (port(16 + 3 * floor, column, 5) >= (bright ? 0.82 : 0.3)) continue;
      expected.push({at: [-2 + 1.55 * column, y, -107.15], tone: port(16 + 3 * floor, column, 9) < 0.6 ? 'white' : 'cool', gain: bright ? 0.85 : 0.15});
    }
  }
  const all = tokyoD02TowerPanes();
  const panes = all.filter((pane) => pane.part === 'pane');
  assert.equal(panes.length, expected.length);
  panes.forEach((pane, index) => {
    closeAll(pane.position, expected[index]!.at, `pane ${index} position`);
    assert.deepEqual(pane.size, [1.25, 0.9, 0.05]);
    assert.deepEqual([pane.tone, pane.gain], [expected[index]!.tone, expected[index]!.gain], `pane ${index} tone and gain`);
    assert.ok(low(pane, 0) > -2 - 2.6 && high(pane, 0) < -2 + 2.6, `pane ${index} is on the face`);
  });
  // Under the calm line (39 m on this face) the tower stays dim and sparse; above it, most panes are lit.
  const dim = panes.filter((pane) => pane.position[1] < 39.1);
  const bright = panes.filter((pane) => pane.position[1] > 39.1);
  assert.ok(dim.every((pane) => pane.gain === 0.15) && bright.every((pane) => pane.gain === 0.85));
  assert.ok(dim.length > 0 && dim.length < 0.45 * 63, `${dim.length} dim panes of 63 places`);
  assert.ok(bright.length > 0.65 * 30 && bright.length < 30, `${bright.length} bright panes of 30 places`);
  assert.ok(panes.some((pane) => pane.tone === 'white') && panes.some((pane) => pane.tone === 'cool'));
  assert.ok(panes.filter((pane) => pane.tone === 'white').length > panes.filter((pane) => pane.tone === 'cool').length, 'more white than cyan');
  // Fins: three vertical bars on the crown face (z -107.95), from 56.2 m to 66 m, 1.1 m apart.
  const fins = all.filter((pane) => pane.part === 'fin');
  assert.equal(all.length, panes.length + 3);
  assert.deepEqual(fins.map((fin) => [fin.tone, fin.gain]), [['white', 1], ['white', 1], ['white', 1]]);
  [-3.1, -2, -0.9].forEach((x, index) => {
    closeAll(fins[index]!.position, [x, 61.1, -107.83], `fin ${index} position`);
    closeAll(fins[index]!.size, [0.36, 9.8, 0.05], `fin ${index} size`);
    assert.ok(fins[index]!.size[1] > 10 * fins[index]!.size[0], 'a fin is vertical, not a rung');
    assert.ok(low(fins[index]!, 0) > -2 - 1.9 && high(fins[index]!, 0) < -2 + 1.9, `fin ${index} is on the crown`);
  });
});

test('Tokyo look d02: the beam turns once per loop around the lamp and fades along and across', () => {
  assert.deepEqual(TOKYO_D02_BEAM, {turns: 1, offset: -1.04, length: 70, nearHalf: 0.7, farHalf: 6.5, alongPower: 1.4, acrossPower: 1.5, weakArm: 0.55, alpha: 0.5, tint: 0.8});
  close(tokyoD02BeamAngle(0), -1.04, 'angle at 0', 1e-12);
  close(tokyoD02BeamAngle(Math.PI / 2), 0.5307963268, 'angle at a quarter', 1e-9);
  close(tokyoD02BeamAngle(1.7 + TAU) - tokyoD02BeamAngle(1.7), TAU, 'one turn per loop', 1e-12);
  // At a quarter of the loop the strong arm points right (+x) and a little towards the camera (+z).
  closeAll(tokyoD02BeamTurn([10, 2, 0], Math.PI / 2), [8.62405, 2, 5.0622], 'strong arm at a quarter', 1e-4);
  closeAll(tokyoD02BeamTurn([0, -1, 10], Math.PI / 2), [-5.0622, -1, 8.62405], 'a point off the axis', 1e-4);
  closeAll(tokyoD02BeamTurn([10, 2, 0], 1.04), [10, 2, 0], 'no turn when the angle is 0', 1e-12);
  for (const phase of [0, 0.9, 3.3]) {
    closeAll(tokyoD02BeamTurn([31, 4, -3], phase + TAU), tokyoD02BeamTurn([31, 4, -3], phase), `the beam repeats at ${phase}`, 1e-9);
    close(speed((p) => tokyoD02BeamTurn([31, 4, -3], p)[0], phase + TAU), speed((p) => tokyoD02BeamTurn([31, 4, -3], p)[0], phase), `x speed at the seam, ${phase}`, 1e-6);
    close(speed((p) => tokyoD02BeamTurn([31, 4, -3], p)[2], phase + TAU), speed((p) => tokyoD02BeamTurn([31, 4, -3], p)[2], phase), `z speed at the seam, ${phase}`, 1e-6);
    close(Math.hypot(...tokyoD02BeamTurn([31, 4, -3], phase)), Math.hypot(31, 4, 3), 'a turn keeps the length', 1e-9);
  }
  // Opacity: 0.5 at the lamp; half way (35 m) 0.5^1.4 of it; the weak arm 0.55 of that; nothing at the end or off the cone.
  close(tokyoD02BeamAlpha(0, 0), 0.5, 'at the lamp', 1e-12);
  close(tokyoD02BeamAlpha(35, 0), 0.5 * 0.378929142, 'half way', 1e-9);
  close(tokyoD02BeamAlpha(-35, 0), 0.5 * 0.378929142 * 0.55, 'half way down the weak arm', 1e-9);
  // Half way the cone is 3.6 m wide to each side: 1.8 m off the axis leaves 0.5^1.5.
  close(tokyoD02BeamAlpha(35, 1.8), 0.5 * 0.378929142 * 0.353553391, 'half way, half off', 1e-9);
  close(tokyoD02BeamAlpha(0, 0.35), 0.5 * 0.353553391, 'at the lamp, half off', 1e-9);
  assert.equal(tokyoD02BeamAlpha(70, 0), 0);
  assert.equal(tokyoD02BeamAlpha(84, 0), 0);
  assert.equal(tokyoD02BeamAlpha(35, 3.6), 0);
  assert.equal(tokyoD02BeamAlpha(10, 5), 0);
  assert.ok(tokyoD02BeamAlpha(69, 6) > 0, 'the far end is wide');
  // Geometry: two arms of two crossed quads, from 1.4 m wide at the lamp to 13 m wide at 70 m.
  const quads = tokyoD02BeamQuads();
  closeAll(quads.positions, [
    0, -0.7, 0, 0, 0.7, 0, 70, -6.5, 0, 70, 6.5, 0,
    0, 0, -0.7, 0, 0, 0.7, 70, 0, -6.5, 70, 0, 6.5,
    -0, -0.7, 0, -0, 0.7, 0, -70, -6.5, 0, -70, 6.5, 0,
    -0, 0, -0.7, -0, 0, 0.7, -70, 0, -6.5, -70, 0, 6.5,
  ], 'beam corners', 0);
  assert.deepEqual(quads.index, [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7, 8, 9, 10, 10, 9, 11, 12, 13, 14, 14, 13, 15]);
  for (const text of ['float a = 1.0 * uPhase + -1.04;', 'vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a))']) {
    assert.ok(TOKYO_D02_BEAM_VERTEX.includes(text), `the beam vertex shader lacks: ${text}`);
  }
  for (const text of [
    'float reach = abs(vLocal.x) / 70.0;',
    'max(0.0, 1.0 - length(vLocal.yz) / mix(0.7, 6.5, reach));',
    'pow(max(0.0, 1.0 - reach), 1.4) * (vLocal.x < 0.0 ? 0.55 : 1.0);',
    'gl_FragColor = vec4(uColor, 0.5 * fade * pow(across, 1.5));',
  ]) assert.ok(TOKYO_D02_BEAM_FRAGMENT.includes(text), `the beam fragment shader lacks: ${text}`);
});

test('Tokyo look d02: three megatowers stand behind the skyline, stepped, darker than the central tower, with a mast and a light', () => {
  assert.deepEqual(TOKYO_D02_MEGATOWERS, [
    {x: -29, front: -285, width: 14, height: 148}, {x: 11, front: -325, width: 17, height: 125}, {x: 22, front: -300, width: 16, height: 178},
  ]);
  assert.deepEqual(TOKYO_D02_MEGATOWER, {
    shade: 0.55, stepAt: 0.74, stepWidth: 0.62, mastHeight: 14, mastWidth: 1.2, lightProud: 0.2,
    pitch: [2.8, 3.8], pane: [2, 2.3], side: 1, head: 2.5, proud: 0.3, lit: 0.66, gainLow: 0.12, gainHigh: 0.28, tones: [0.5, 0.8],
  });
  assert.ok(TOKYO_D02_MEGATOWER.shade < 1, 'the body is darker than the haze that colours the central tower');
  assert.ok(TOKYO_D02_MEGATOWER.gainHigh < TOKYO_D02_TOWER_LIGHT.gain / 3, 'its windows are much dimmer than the panes of the central tower');
  // The first one, written out: 14 m wide, 148 m tall, stepping in at 109.52 m to 8.68 m; mast to 162 m.
  const first = tokyoD02MegatowerParts({x: -29, front: -285, width: 14, height: 148}, 0);
  closeAll(first.blocks[0].position, [-29, 54.76, -292], 'lower block position');
  closeAll(first.blocks[0].size, [14, 109.52, 14], 'lower block size');
  closeAll(first.blocks[1].position, [-29, 128.76, -292], 'upper block position');
  closeAll(first.blocks[1].size, [8.68, 38.48, 8.68], 'upper block size');
  closeAll(first.mast.position, [-29, 155, -292], 'mast position');
  closeAll(first.mast.size, [1.2, 14, 1.2], 'mast size');
  // The light is on the tip, just proud of the face of the mast towards the camera: -292 + 0.6 + 0.2.
  closeAll(first.light, [-29, 162, -291.2], 'light');
  // Windows: lower block 4 columns x 28 rows on the face at z -285, upper block 2 columns x 9 rows on its own face
  // (z -292 + 4.34), 0.3 m proud; only cells above the calm line, 66% of them lit.
  const cells: {at: number[]; tone: number; gain: number}[] = [];
  let places = 0;
  const grid = (seed: number, xs: readonly number[], rows: number, bottom: number, z: number) => {
    for (let row = 0; row < rows; row++) {
      xs.forEach((x, column) => {
        const y = bottom + 1.9 + 3.8 * row;
        if (!aboveCalm(x, y, z)) return;
        places++;
        if (port(seed, row, column) >= 0.66) return;
        const pick = port(seed, row * 31 + 5, column * 17 + 3);
        cells.push({at: [x, y, z], tone: pick < 0.5 ? 2 : pick < 0.8 ? 1 : 0, gain: 0.12 + 0.16 * port(seed, column, row + 97)});
      });
    }
  };
  grid(100, [-33.2, -30.4, -27.6, -24.8], 28, 0, -284.7);
  grid(101, [-30.4, -27.6], 9, 109.52, -287.36);
  assert.equal(first.windows.length, cells.length);
  first.windows.forEach((pane, index) => {
    closeAll(pane.position, cells[index]!.at, `window ${index} position`);
    assert.deepEqual(pane.size, [2, 2.3, 0.05]);
    assert.equal(pane.tone, cells[index]!.tone, `window ${index} tone`);
    close(pane.gain, cells[index]!.gain, `window ${index} gain`, 1e-12);
  });
  assert.ok(places >= 30 && cells.length > 0.5 * places && cells.length < 0.82 * places, `${cells.length} lit of ${places} places`);
  assert.ok(new Set(first.windows.map((pane) => pane.tone)).size === 3, 'the three lamp tones are used');
  // The lower block is under the calm line up to about 87 m: no window is lit down there.
  assert.ok(Math.min(...first.windows.map((pane) => pane.position[1])) > 86, 'no window under the calm line');

  TOKYO_D02_MEGATOWERS.forEach((tower, index) => {
    const parts = tokyoD02MegatowerParts(tower, index);
    const [lower, upper] = parts.blocks;
    // Behind the three rows of distant towers (the last row ends near z -220) and the air lanes; inside the far plane (420 m).
    assert.ok(high(lower, 2) < -280, `megatower ${index} is behind the skyline`);
    assert.ok(Math.hypot(low(lower, 0) - 1.3, low(lower, 2) - 19, tower.height) < 400 && Math.hypot(high(lower, 0) - 1.3, low(lower, 2) - 19, tower.height) < 400, `megatower ${index} is inside the dome`);
    close(low(lower, 1), 0, `megatower ${index} stands on the ground`);
    close(high(lower, 1), low(upper, 1), `megatower ${index}: the upper block sits on the lower one`);
    close(high(upper, 1), tower.height, `megatower ${index} height`);
    close(high(upper, 1), low(parts.mast, 1), `megatower ${index}: the mast stands on the roof`);
    close(high(parts.mast, 1), parts.light[1], `megatower ${index}: the light is on the tip`);
    close(parts.light[2], high(parts.mast, 2) + 0.2, `megatower ${index}: the light is proud of the mast`);
    assert.ok(upper.size[0] < lower.size[0] && low(upper, 0) > low(lower, 0) && high(upper, 2) < high(lower, 2), `megatower ${index} steps in`);
    assert.ok(aboveCalm(tower.x, tower.height - 20, tower.front), `megatower ${index}: its top 20 m show over the calm line`);
    assert.ok(parts.windows.length >= 6, `megatower ${index} has lit windows (${parts.windows.length})`);
    for (const pane of parts.windows) {
      const block = pane.position[1] > high(lower, 1) ? upper : lower;
      assert.ok(low(pane, 0) > low(block, 0) && high(pane, 0) < high(block, 0) && low(pane, 1) > low(block, 1) && high(pane, 1) < high(block, 1), `megatower ${index}: a window is on its face`);
      close(pane.position[2], high(block, 2) + 0.3, `megatower ${index}: a window is proud of its face`);
      assert.ok(aboveCalm(pane.position[0], pane.position[1], pane.position[2]) && pane.gain >= 0.12 && pane.gain <= 0.28, `megatower ${index}: window gain and height`);
    }
  });
  // Another index draws another pattern.
  assert.notDeepEqual(tokyoD02MegatowerParts(TOKYO_D02_MEGATOWERS[0], 1).windows.map((pane) => pane.position), first.windows.map((pane) => pane.position));
  // The middle megatower closes the slit of sky that reaches the street right of the central tower (world x 6 to 15 at its depth).
  const middle = tokyoD02MegatowerParts(TOKYO_D02_MEGATOWERS[1], 1).blocks[0];
  assert.ok(low(middle, 0) < 6 && high(middle, 0) > 15, 'the middle megatower spans the slit');
});

test('Tokyo look d02: a distant tower keeps its warning light only above the calm line', () => {
  assert.deepEqual(TOKYO_D02_BEACON, {size: 6, gain: 2.6});
  // 31 m tall, 180 m away: its light at 35 m would fall inside the centre third.
  assert.equal(tokyoD02SkylineBeacon({min: [0, 0, -170], max: [8, 31, -160]}), null);
  // 70 m tall: the shared mast, gripping the front face, with the light 4 m over the roof.
  const tall = tokyoD02SkylineBeacon({min: [0, 0, -170], max: [8, 70, -160]});
  assert.ok(tall);
  closeAll(tall.light, [4, 74, -159.65], 'light');
  closeAll(tall.mast.position, [4, 71, -159.85], 'mast position');
  closeAll(tall.mast.size, [0.3, 6, 0.3], 'mast size');
  // The line for this tower is at 5 + 0.27 * hypot(2.7, 178.65) = 53.24 m.
  assert.equal(tokyoD02SkylineBeacon({min: [0, 0, -170], max: [8, 49, -160]}), null);
  assert.ok(tokyoD02SkylineBeacon({min: [0, 0, -170], max: [8, 49.5, -160]}));
});

test('Tokyo look d02: air traffic runs on three straight lanes, evenly spaced, each with its direction', () => {
  assert.deepEqual(TOKYO_D02_LANES, [
    {y: 104, z: -235, turns: 1, vehicles: 10, lead: 0}, {y: 118, z: -250, turns: -2, vehicles: 10, lead: 0.35}, {y: 134, z: -265, turns: 1, vehicles: 10, lead: 0.7},
  ]);
  assert.deepEqual(TOKYO_D02_TRAFFIC, {half: 80, tail: 2.6, headSize: 5, headGain: 1.6, rearSize: 3.5, rearGain: 1.8});
  assert.ok(TOKYO_D02_LANES.some((lane) => lane.turns > 0) && TOKYO_D02_LANES.some((lane) => lane.turns < 0), 'both directions fly');
  closeAll(tokyoD02LaneSlots({vehicles: 4, lead: 0}), [0, 0.25, 0.5, 0.75], 'slots');
  closeAll(tokyoD02LaneSlots({vehicles: 10, lead: 0.35}), [0.035, 0.135, 0.235, 0.335, 0.435, 0.535, 0.635, 0.735, 0.835, 0.935], 'shifted slots');
  // A lane going +x: the head light half way round is at x 0, its tail light 2.6 m behind (to the left).
  const right = {y: 104, z: -235, turns: 1};
  closeAll(tokyoD02VehiclePlace(right, 0.5, 0, 0), [0, 104, -235], 'head');
  closeAll(tokyoD02VehiclePlace(right, 0.5, 0, 1), [-2.6, 104, -235], 'tail', 1e-9);
  closeAll(tokyoD02VehiclePlace(right, 0, 0, 0), [-80, 104, -235], 'start of the lap');
  // A fifth of the lap in: 32 m from the start, not 32 m before the end.
  closeAll(tokyoD02VehiclePlace(right, 0.2, 0, 0), [-48, 104, -235], 'a fifth of the lap', 1e-9);
  closeAll(tokyoD02VehiclePlace({y: 118, z: -250, turns: -2}, 0.035, 0, 0), [-74.4, 118, -250], 'a shifted slot', 1e-9);
  closeAll(tokyoD02VehiclePlace(right, 0.5, Math.PI / 2, 0), [40, 104, -235], 'a quarter of the loop later', 1e-9);
  // A lane going -x twice per loop: an eighth of the loop takes a quarter of the lap back; the tail is to the right.
  const left = {y: 118, z: -250, turns: -2};
  closeAll(tokyoD02VehiclePlace(left, 0.5, Math.PI / 4, 0), [-40, 118, -250], 'head going left', 1e-9);
  closeAll(tokyoD02VehiclePlace(left, 0.5, Math.PI / 4, 1), [-37.4, 118, -250], 'tail going left', 1e-9);
  for (const lane of TOKYO_D02_LANES) {
    const slots = tokyoD02LaneSlots(lane);
    assert.equal(slots.length, 10);
    for (const phase of [0.3, 2.2, 5.1]) {
      const xs = slots.map((slot) => tokyoD02VehiclePlace(lane, slot, phase, 0)[0]).sort((a, b) => a - b);
      // Ten vehicles on a lap of 160 m: 16 m apart, all the way round.
      for (let i = 1; i < xs.length; i++) close(xs[i]! - xs[i - 1]!, 16, `lane at ${lane.y}: gap ${i} at ${phase}`, 1e-9);
      for (const slot of slots) {
        const head = tokyoD02VehiclePlace(lane, slot, phase, 0);
        assert.ok(head[0] >= -80 && head[0] < 80 && head[1] === lane.y && head[2] === lane.z, 'a vehicle stays on its lane');
        closeAll(tokyoD02VehiclePlace(lane, slot, phase + TAU, 0), head, 'a vehicle repeats after a loop', 1e-9);
        if (Math.abs(head[0]) < 45) {
          // In the part of the lap the sky wedge shows: steady speed, with the sign of the lane, the same after a loop.
          const rate = speed((p) => tokyoD02VehiclePlace(lane, slot, p, 0)[0], phase);
          close(rate, (lane.turns * 160) / TAU, `lane at ${lane.y}: speed`, 1e-6);
          close(speed((p) => tokyoD02VehiclePlace(lane, slot, p, 0)[0], phase + TAU), rate, `lane at ${lane.y}: speed at the seam`, 1e-6);
          close((head[0] - tokyoD02VehiclePlace(lane, slot, phase, 1)[0]) * Math.sign(lane.turns), 2.6, `lane at ${lane.y}: the tail follows`, 1e-9);
        }
      }
    }
    // Above the roofs (the tallest distant tower is 78 m, its mast light at 82 m) and the calm line, behind the last
    // row of distant towers (it ends near z -220) and in front of the megatowers.
    assert.ok(lane.y > 95 && aboveCalm(0, lane.y, lane.z), `lane at ${lane.y} is above the roofs`);
    assert.ok(lane.z < -225 && lane.z > Math.max(...TOKYO_D02_MEGATOWERS.map((tower) => tower.front)) + 10, `lane at ${lane.y} is between the skyline and the megatowers`);
    assert.ok(Number.isInteger(lane.turns) && Math.abs(lane.turns) >= 1, 'whole laps per loop');
  }
  assert.equal(new Set(TOKYO_D02_LANES.map((lane) => lane.lead)).size, 3, 'the lanes do not line up');
  // The lap wraps at x -80 and +80, behind the street buildings: the sky wedge shows x -45 to 45 at most.
  assert.ok(TOKYO_D02_TRAFFIC.half > 60);
  for (const text of [
    `float lap = route.z * uPhase / 6.28318530718 + slot.x - sign(route.z) * slot.y * ${2.6 / 160};`,
    'vec3 place = vec3(-80.0 + 160.0 * fract(lap), route.x, route.y);',
    'vColor = mix(uHead, uRear, slot.y);',
    'gl_PointSize = mix(5.0, 3.5, slot.y);',
  ]) assert.ok(TOKYO_D02_TRAFFIC_VERTEX.includes(text), `the traffic shader lacks: ${text}`);
});

test('Tokyo look d02: the look is wired as a product look and follows the fixed rules', () => {
  assert.deepEqual([...TOKYO_DIRECTIONS], ['none', 'district', 'megacity', 'hologram']);
  assert.equal(tokyoFutureLoopSchema.parse({direction: 'megacity'}).direction, 'megacity');
  assert.equal(tokyoFutureLoopSchema.safeParse({direction: 'd02'}).success, false, 'the study number is no longer a value');
  assert.ok(source('src/backgrounds/tokyo/directions/index.ts').includes('  megacity: createTokyoDirectionD02,'));
  assert.equal('direction' in (JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>), false);
  const look = source('src/backgrounds/tokyo/directions/d02.ts');
  const code = look.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  // Light colours come from palette roles, the frame is the only clock, nothing blends additively, and the street gets no light.
  assert.equal(/#[0-9a-fA-F]{6}\b|\b0x[0-9a-fA-F]{6}\b/.test(code), false, 'a hex literal');
  assert.equal(/Math\.random|Date\.now|performance\.now|AdditiveBlending|mixBlendMode/.test(code), false, 'clock, random or additive blend');
  assert.equal(/PointLight|SpotLight|DirectionalLight|PlaneGeometry|CanvasTexture/.test(code), false, 'a light on the street or a screen');
  assert.equal(/QA only|study/i.test(look), false, 'the file is a look, not a study');
  for (const text of [
    'phase.value = frame.phase;',
    'dome.draw(camera, frame.backgroundColor);',
    'disposeTokyoLook(scene, group);',
    'const beacon = tokyoD02SkylineBeacon(box);',
    'if (!beacon) return;',
    'dark.push(beacon.mast);',
    'dark.push(spoke.arm);',
  ]) assert.ok(look.includes(text), `d02.ts lacks: ${text}`);
});

// A stand-in for the city model: the 39 distant towers as concrete boxes (24 vertices each, as the batches hold
// them) under a moved parent, so the corners have to be read in world space, plus two boxes the look must skip.
const SKYLINE_TOWERS = Array.from({length: 39}, (_, index) => ({x: -80 + 4 * index, height: 20 + 2 * index, front: -140 - 2 * index}));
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
const scaled = (rgb: Rgb, gain: number) => [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
const uniform = (object: {material: THREE.Material | THREE.Material[]}, name: string): unknown => (object.material as THREE.ShaderMaterial).uniforms[name]!.value;
const vec = (value: unknown) => (value as THREE.Vector3).toArray();
/** Centre, size and colour of one box of an instanced batch. */
const instance = (mesh: THREE.InstancedMesh, index: number) => {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(index, matrix);
  const e: readonly number[] = matrix.elements;
  const color = mesh.instanceColor ? Array.from(mesh.instanceColor.array.slice(index * 3, index * 3 + 3)) : [];
  return {position: [e[12]!, e[13]!, e[14]!], size: [e[0]!, e[5]!, e[10]!], color};
};

test('Tokyo look d02: the scene holds the layout with every colour from its role, and each frame moves it with the phase', () => {
  const scene = new THREE.Scene();
  // The camera of the scene (scene.ts): its far plane is at 420 m.
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420);
  camera.position.set(0.4, 1.7, 9);
  const palette = getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274']);
  const layer = createTokyoDirectionD02({scene, city: buildCity(SKYLINE_TOWERS), camera, palette});
  assert.equal(scene.children.length, 1);
  const group = scene.children[0]!;
  assert.equal(group.name, 'tokyo-direction-d02');

  const [cyan, , amber] = palette.colors.map(linearRole) as [Rgb, Rgb, Rgb];
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const violet = linearRole(tokyoRoleColor(palette, TOKYO_SKY_VIOLET));
  const red = linearRole(tokyoRoleColor(palette, TOKYO_BEACON));
  const haze = linearRole(palette.fog);
  const lamps = palette.windows.map(linearRole);
  assert.ok(violet[2] > 3 * violet[1] && violet[0] > 2 * violet[1], 'the sky violet is a violet');
  assert.ok(cyan[2] > 2 * cyan[0] && amber[0] > 2 * amber[2] && red[0] > 4 * red[1], 'cyan, amber and red are what they say');

  const plain = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh));
  const shaped = (type: string) => plain.filter((mesh) => mesh.geometry.type === type);

  // Sky: the shared dome, with the violet over the roofs and the stronger cyan and amber glows.
  assert.deepEqual(TOKYO_D02_SKY, {violet: 2.6, glowCool: 3.2, glowWarm: 3.6});
  const spheres = shaped('SphereGeometry');
  assert.equal(spheres.length, 2);
  const dome = spheres.find((mesh) => mesh.material instanceof THREE.ShaderMaterial)!;
  assert.equal((dome.material as THREE.ShaderMaterial).fragmentShader, TOKYO_SKY_FRAGMENT);
  closeAll(vec(uniform(dome, 'uCobalt')), scaled(violet, 2.6), 'sky violet');
  closeAll(vec(uniform(dome, 'uGlowCool')), scaled(cyan, 3.2), 'cool glow');
  closeAll(vec(uniform(dome, 'uGlowWarm')), scaled(amber, 3.6), 'warm glow');
  assert.equal(group.children[0], dome, 'the dome is the first thing the look draws');

  // Rings: six tori around the axis of the tower, lying flat, cyan, without the haze, each with its place in the pulse.
  const rings = shaped('TorusGeometry');
  assert.equal(rings.length, 6);
  const RINGS = [[42, 5.6, 0.42], [46.6, 5.2, 0.41], [51.2, 4.8, 0.4], [55.85, 4.2, 0.38], [63.25, 2.95, 0.34], [69.5, 1.5, 0.24]];
  rings.forEach((ring, index) => {
    closeAll(ring.position.toArray(), [-2, RINGS[index]![0]!, -110], `ring ${index} position`);
    close(ring.rotation.x, Math.PI / 2, `ring ${index} lies flat`);
    const torus = (ring.geometry as THREE.TorusGeometry).parameters;
    assert.deepEqual([torus.radius, torus.tube], [RINGS[index]![1], RINGS[index]![2]]);
    const material = ring.material as THREE.ShaderMaterial;
    assert.equal(material.fragmentShader, TOKYO_D02_RING_FRAGMENT);
    assert.equal(material.fog, false);
    closeAll(vec(uniform(ring, 'uColor')), cyan, `ring ${index} colour`);
    assert.equal(uniform(ring, 'uIndex'), index);
    close(uniform(ring, 'uCeiling') as number, 1.6688345, `ring ${index} cap from the cyan`, 1e-6);
  });

  // Lamp: a cold white ball on the crown, bright enough to bloom, without the haze.
  const lamp = spheres.find((mesh) => mesh.material instanceof THREE.MeshBasicMaterial)!;
  closeAll(lamp.position.toArray(), [-2, 67.6, -110], 'lamp position');
  assert.equal((lamp.geometry as THREE.SphereGeometry).parameters.radius, 0.7);
  closeAll((lamp.material as THREE.MeshBasicMaterial).color.toArray(), scaled(white, 2.6), 'lamp colour', 1e-6);
  assert.equal((lamp.material as THREE.MeshBasicMaterial).fog, false);
  assert.ok(67.6 > TOKYO_TOWER.crownTop && 67.6 - 0.7 < TOKYO_TOWER.crownTop + 0.5 && 67.6 < TOKYO_TOWER.tip, 'the lamp sits on the crown, under the tip of the mast');

  // Beam: its pivot is the lamp; plain transparency, seen from both sides, never written to depth.
  const beam = plain.find((mesh) => mesh.geometry.type === 'BufferGeometry')!;
  closeAll(beam.position.toArray(), [-2, 67.6, -110], 'beam pivot');
  const beamMaterial = beam.material as THREE.ShaderMaterial;
  assert.deepEqual([beamMaterial.vertexShader, beamMaterial.fragmentShader], [TOKYO_D02_BEAM_VERTEX, TOKYO_D02_BEAM_FRAGMENT]);
  assert.deepEqual([beamMaterial.transparent, beamMaterial.depthWrite, beamMaterial.side, beamMaterial.fog, beamMaterial.blending, beam.frustumCulled], [true, false, THREE.DoubleSide, false, THREE.NormalBlending, false]);
  closeAll(vec(uniform(beam, 'uColor')), scaled(white, 0.8), 'beam colour');
  assert.deepEqual(Array.from(beam.geometry.getAttribute('position').array), tokyoD02BeamQuads().positions.map((value) => Math.fround(value)));
  assert.deepEqual(Array.from(beam.geometry.getIndex()!.array), tokyoD02BeamQuads().index);
  assert.equal(plain.length, 1 + 6 + 1 + 1, 'dome, rings, lamp and beam');

  // Boxes that glow, in order: megatowers (two blocks, mast, windows), tower panes and fins, ring strips, distant windows.
  const batches = group.children.filter((child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh);
  assert.equal(batches.length, 2);
  const [glow, dark] = batches as [THREE.InstancedMesh, THREE.InstancedMesh];
  assert.ok(glow.material instanceof THREE.MeshBasicMaterial && glow.material.fog === false, 'the glow batch ignores the haze');
  assert.ok(dark.material instanceof THREE.MeshStandardMaterial && dark.material.fog === true, 'the dark batch takes the haze');
  const megas = TOKYO_D02_MEGATOWERS.map((tower, index) => tokyoD02MegatowerParts(tower, index));
  const panes = tokyoD02TowerPanes();
  let at = 0;
  megas.forEach((parts, index) => {
    for (const body of [...parts.blocks, parts.mast]) {
      const box = instance(glow, at++);
      closeAll(box.position, body.position, `megatower ${index} body position`, 1e-4);
      closeAll(box.size, body.size, `megatower ${index} body size`, 1e-4);
      closeAll(box.color, scaled(haze, 0.55), `megatower ${index} body colour`, 1e-6);
    }
    for (const pane of parts.windows) {
      const box = instance(glow, at++);
      closeAll(box.position, pane.position, `megatower ${index} window position`, 1e-4);
      closeAll(box.color, scaled(lamps[pane.tone]!, pane.gain), `megatower ${index} window colour`, 1e-6);
    }
  });
  for (const pane of panes) {
    const box = instance(glow, at++);
    closeAll(box.position, pane.position, 'tower pane position', 1e-4);
    closeAll(box.size, pane.size, 'tower pane size', 1e-5);
    closeAll(box.color, scaled(pane.tone === 'white' ? white : cyan, pane.gain), 'tower pane colour', 1e-6);
  }
  TOKYO_D02_RINGS.forEach((ring, index) => {
    tokyoD02RingSpokes(ring).forEach((spoke, arm) => {
      const strip = instance(glow, at++);
      closeAll(strip.position, spoke.strip.position, `ring ${index} strip ${arm} position`, 1e-4);
      closeAll(strip.size, spoke.strip.size, `ring ${index} strip ${arm} size`, 1e-5);
      closeAll(strip.color, scaled(cyan, 0.5), `ring ${index} strip ${arm} colour`, 1e-6);
      const box = instance(dark, index * 4 + arm);
      closeAll(box.position, spoke.arm.position, `ring ${index} arm ${arm} position`, 1e-4);
      closeAll(box.size, spoke.arm.size, `ring ${index} arm ${arm} size`, 1e-5);
    });
  });
  // The distant windows are the shared grid (the d01 test covers it): the first one of the first tower.
  assert.ok(glow.count > at + 39, 'the distant towers add their windows');
  const firstWindow = instance(glow, at);
  assert.ok(firstWindow.position[0] > -80 && firstWindow.position[0] < -72 && Math.abs(firstWindow.position[2] - -139.8) < 1e-4, 'the first distant window is on the first tower');

  // Warning lights: the tip of the central tower, the three megatowers, then the distant towers above the calm line,
  // each of those on a mast in the dark batch.
  const kept = SKYLINE_TOWERS.map((tower, index) => ({tower, index})).filter(({tower}) => aboveCalm(tower.x + 4, tower.height + 4, tower.front + 0.35));
  assert.ok(kept.length >= 15 && kept.length <= 30, `${kept.length} of the 39 stand-in towers reach over the calm line`);
  assert.equal(dark.count, 24 + kept.length);
  kept.forEach(({tower}, order) => {
    const mast = instance(dark, 24 + order);
    closeAll(mast.position, [tower.x + 4, tower.height + 1, tower.front + 0.15], `mast ${order} position`, 1e-4);
    closeAll(mast.size, [0.3, 6, 0.3], `mast ${order} size`, 1e-5);
  });
  const points = group.children.filter((child): child is THREE.Points => child instanceof THREE.Points);
  assert.equal(points.length, 2);
  const [beacons, traffic] = points as [THREE.Points, THREE.Points];
  const beaconAt = Array.from(beacons.geometry.getAttribute('position').array);
  const beaconSeed = Array.from(beacons.geometry.getAttribute('seed').array);
  assert.equal(beaconSeed.length, 1 + 3 + kept.length);
  closeAll(beaconAt.slice(0, 12), [-2, 75.15, -110, -29, 162, -291.2, 11, 139, -332.7, 22, 192, -307.2], 'tip and megatower lights', 1e-4);
  closeAll(beaconSeed.slice(0, 4), [0.6, port(200, 41, 9), port(201, 41, 9), port(202, 41, 9)], 'tip and megatower beats', 1e-6);
  kept.forEach(({tower, index}, order) => {
    closeAll(beaconAt.slice(12 + order * 3, 15 + order * 3), [tower.x + 4, tower.height + 4, tower.front + 0.35], `distant light ${order}`, 1e-4);
    close(beaconSeed[4 + order]!, port(index, 41, 9), `distant beat ${order}`, 1e-6);
  });
  closeAll(vec(uniform(beacons, 'uColor')), scaled(red, 2.6), 'beacon colour');
  assert.equal(uniform(beacons, 'uSize'), 6);
  assert.deepEqual([(beacons.material as THREE.ShaderMaterial).fog, (beacons.material as THREE.ShaderMaterial).blending], [false, THREE.NormalBlending]);

  // Air traffic: two points per vehicle (head, then tail), 3 lanes of 10; plain transparency, without the haze.
  const route = Array.from(traffic.geometry.getAttribute('route').array);
  const slot = Array.from(traffic.geometry.getAttribute('slot').array);
  assert.equal(route.length, 3 * 10 * 2 * 3);
  assert.equal(traffic.geometry.getAttribute('position').count, 60);
  closeAll(route.slice(0, 6), [104, -235, 1, 104, -235, 1], 'first vehicle route');
  closeAll(slot.slice(0, 8), [0, 0, 0, 1, 0.1, 0, 0.1, 1], 'first slots', 1e-6);
  closeAll(route.slice(60, 63), [118, -250, -2], 'second lane route');
  closeAll(slot.slice(40, 44), [0.035, 0, 0.035, 1], 'second lane slots', 1e-6);
  closeAll(route.slice(120, 123), [134, -265, 1], 'third lane route');
  const trafficMaterial = traffic.material as THREE.ShaderMaterial;
  assert.equal(trafficMaterial.vertexShader, TOKYO_D02_TRAFFIC_VERTEX);
  assert.deepEqual([trafficMaterial.transparent, trafficMaterial.depthWrite, trafficMaterial.depthTest, trafficMaterial.fog, trafficMaterial.blending, traffic.frustumCulled], [true, false, true, false, THREE.NormalBlending, false]);
  closeAll(vec(uniform(traffic, 'uHead')), scaled(white, 1.6), 'head light colour');
  closeAll(vec(uniform(traffic, 'uRear')), scaled(red, 1.8), 'tail light colour');
  assert.equal(group.children.length, 9 + 2 + 2, 'nothing else is in the look');

  // A frame: every animated material reads the same phase, and the dome follows the camera with the sky colour prop.
  layer.draw({phase: 1.25, backgroundColor: '#08131D'});
  for (const object of [dome, ...rings, beam, beacons, traffic]) assert.equal(uniform(object, 'uPhase'), 1.25);
  assert.deepEqual(dome.position.toArray(), [0.4, 1.7, 9]);
  closeAll((uniform(dome, 'uZenith') as THREE.Color).toArray(), new THREE.Color('#08131D').toArray(), 'zenith');
  layer.draw({phase: 4.5, backgroundColor: '#08131D'});
  for (const object of [dome, ...rings, beam, beacons, traffic]) assert.equal(uniform(object, 'uPhase'), 4.5);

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
  assert.equal(freed, 2 * (1 + 6 + 1 + 1 + 2 + 2), 'dome, rings, lamp, beam, the two box batches and the two sets of points');
});

test('Tokyo look d02: a city model without its 39 distant towers is refused with the way out', () => {
  const scene = new THREE.Scene();
  const context = {scene, camera: new THREE.PerspectiveCamera(52, 16 / 9, 0.15, 420), palette: getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274'])};
  assert.throws(
    () => createTokyoDirectionD02({...context, city: buildCity(SKYLINE_TOWERS.slice(1))}),
    /Tokyo look d02 expected 39 distant towers in the city model and found 38\. Run npm run build:tokyo\./,
  );
  assert.equal(scene.children.length, 0, 'a refused look leaves nothing in the scene');
});
