import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {TAU} from '../src/loop';
import {
  getTokyoStreetLightLevel, linearRole, pickTokyoSignHalos, pickTokyoStreetLights, TOKYO_AMBIENT, TOKYO_LIGHT_SPILL, TOKYO_SIGN_BRIGHTNESS,
  TOKYO_STREET_FILL, TOKYO_STREET_LIGHT_TOTAL, tokyoFillLights, tokyoStreetLightColors, tokyoStreetLights,
  TOKYO_SIGN_GLOW, TOKYO_SIGN_HALO, TOKYO_STREET_LIGHT, tokyoFogSpill, tokyoLightSign, tokyoRainSpill, tokyoRoadSpill, tokyoShaderLights,
  tokyoSignHaloMask, tokyoSignHaloOpacity, tokyoSignHaloTexels, tokyoSignLightWeight, tokyoStreetIrradiance, tokyoStreetLightColor, tokyoStreetLightGlsl,
  TOKYO_NEON_BODY,
  type TokyoLightSign,
} from '../src/backgrounds/tokyo/lights';
import {createTokyoSignLife, getTokyoSignLevel, type TokyoSignFinish} from '../src/backgrounds/tokyo/motion';
import {createTokyoFog, createWetRoadShader, wetRoadShader} from '../src/backgrounds/tokyo/effects';
import {createTokyoRainField} from '../src/backgrounds/tokyo/rain';

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);

// The 46 sign anchors of the street, copied by hand from the generated tokyo-signs.json (which is not in git):
// finish, palette role (0 cool, 1 hot, 2 warm), x, y, z, width, height. Index 23 is the tube sign that fails on seed 2089.
const ROWS: [TokyoSignFinish, 0 | 1 | 2, number, number, number, number, number][] = [
  ['paint', 0, -9.08, 6.5, 4.65, 1.24, 3.7], ['paint', 1, -13.12, 3.35, 4.37, 5.048, 0.85],
  ['lightbox', 2, -9.43, 10, 1.4, 0.74, 2.35], ['paint', 2, -9.3, 4.5, -0.35, 1.44, 0.54],
  ['lightbox', 1, -9.13, 6.97, -9.5, 0.92, 4.45], ['wayfinding', 2, -14.26, 3.35, -9.78, 6.968, 0.85],
  ['paint', 0, -9.43, 10.72, -12.75, 0.74, 2.35], ['paint', 2, -9.3, 4.82, -14.5, 1.44, 0.54],
  ['tiles', 2, -9.19, 7.44, -22.65, 0.85, 4.7], ['lightbox', 0, -13.12, 3.35, -22.93, 5.048, 0.85],
  ['paint', 1, -9.43, 11.44, -25.9, 0.74, 2.35], ['paint', 2, -9.3, 4.5, -27.65, 1.44, 0.54],
  ['wayfinding', 0, -9.08, 6.5, -38.8, 1.1, 3.25], ['neon', 1, -14.26, 3.35, -39.08, 6.968, 0.85],
  ['lightbox', 2, -9.43, 10, -42.05, 0.74, 2.35], ['paint', 2, -9.3, 4.82, -43.8, 1.44, 0.54],
  ['neon', 1, -9.13, 6.97, -52.95, 0.82, 2.6], ['paint', 0, -9.43, 10.72, -56.2, 0.74, 2.35],
  ['paint', 2, -9.19, 7.44, -68.1, 1.18, 4], ['paint', 1, -9.43, 11.44, -71.35, 0.74, 2.35],
  ['paint', 0, -9.08, 6.5, -81.25, 1.24, 3.7], ['lightbox', 1, -9.13, 6.97, -97.4, 0.92, 4.45],
  ['tiles', 2, -9.19, 7.44, -111.55, 0.85, 4.7],
  ['neon', 1, 9.08, 6.5, 4.65, 1.1, 3.25], ['wayfinding', 1, 13.88, 3.35, 4.37, 6.328, 0.85],
  ['neon', 2, 9.43, 10, 1.4, 0.56, 2.8], ['paint', 2, 9.3, 4.5, -0.35, 1.44, 0.54],
  ['paint', 2, 9.13, 6.97, -9.5, 0.82, 2.6], ['lightbox', 2, 15.02, 3.35, -9.78, 8.248, 0.85],
  ['lightbox', 0, 9.43, 10.72, -12.75, 0.56, 2.8], ['paint', 2, 9.3, 4.82, -14.5, 1.44, 0.54],
  ['paint', 0, 9.19, 7.44, -22.65, 1.18, 4], ['neon', 0, 13.88, 3.35, -22.93, 6.328, 0.85],
  ['neon', 1, 9.43, 11.44, -25.9, 0.56, 2.8], ['paint', 2, 9.3, 4.5, -27.65, 1.44, 0.54],
  ['lightbox', 1, 9.08, 6.5, -38.8, 1.24, 3.7], ['neon', 1, 15.02, 3.35, -39.08, 8.248, 0.85],
  ['neon', 2, 9.43, 10, -42.05, 0.56, 2.8], ['paint', 2, 9.3, 4.82, -43.8, 1.44, 0.54],
  ['neon', 2, 9.13, 6.97, -52.95, 0.92, 4.45], ['lightbox', 0, 9.43, 10.72, -56.2, 0.56, 2.8],
  ['lightbox', 0, 9.19, 7.44, -68.1, 0.85, 4.7], ['neon', 1, 9.43, 11.44, -71.35, 0.56, 2.8],
  ['neon', 1, 9.08, 6.5, -81.25, 1.1, 3.25], ['paint', 2, 9.13, 6.97, -97.4, 0.82, 2.6],
  ['paint', 0, 9.19, 7.44, -111.55, 1.18, 4],
];
const SIGNS: TokyoLightSign[] = ROWS.map(([finish, role, x, y, z, width, height]) => ({finish, role, position: [x, y, z], width, height}));
// Light weights by hand: face area x brightness x glow. A neon face is 3.2 x 0.35, a lightbox 0.85 x 1, tiles 1.05 x 0.5.
const NEON = 3.2 * 0.35;
const BOX = 0.85;

test('Tokyo sign brightness lifts the three tube colours over the bloom threshold', () => {
  // Rec. 709 luma of the three asset colours in linear light, by hand from the sRGB curve.
  const linear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luma = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => linear(Number.parseInt(hex.slice(at, at + 2), 16) / 255));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  near(luma('#FF6956'), 0.3204, 0.0005);
  for (const tube of ['#46D9EB', '#FF6956', '#FFC274']) {
    assert.ok(luma(tube) * TOKYO_SIGN_BRIGHTNESS.neon > 1, `${tube} passes the bloom threshold`);
  }
  // No more than it takes: the darkest tube sits just over the threshold, so the lettering keeps its colour.
  assert.ok(luma('#FF6956') * TOKYO_SIGN_BRIGHTNESS.neon < 1.1);
  assert.deepEqual(TOKYO_SIGN_BRIGHTNESS, {neon: 3.2, lightbox: 0.85, paint: 0.85, tiles: 1.05, wayfinding: 1.05});
  assert.ok(source('src/backgrounds/tokyo/signs.ts').includes('const brightness = TOKYO_SIGN_BRIGHTNESS[finish];'));
});

test('Tokyo sign light weighs face area, brightness and finish', () => {
  near(tokyoSignLightWeight({width: 1.1, height: 3.25, finish: 'neon'}), 1.1 * 3.25 * 3.2 * 0.35);
  near(tokyoSignLightWeight({width: 2, height: 3, finish: 'lightbox'}), 5.1);
  near(tokyoSignLightWeight({width: 2, height: 3, finish: 'tiles'}), 3.15);
  // Twice the face, twice the light: both sides count.
  near(tokyoSignLightWeight({width: 4, height: 3, finish: 'lightbox'}), 10.2);
  near(tokyoSignLightWeight({width: 2, height: 6, finish: 'lightbox'}), 10.2);
  // Boards lit from outside give no light of their own.
  assert.equal(tokyoSignLightWeight({width: 2, height: 3, finish: 'paint'}), 0);
  assert.equal(tokyoSignLightWeight({width: 2, height: 3, finish: 'wayfinding'}), 0);
  assert.deepEqual(TOKYO_SIGN_GLOW, {neon: 0.35, lightbox: 1, tiles: 0.5, paint: 0, wayfinding: 0});
});

test('Tokyo street lights group the luminous signs by side and depth', () => {
  const lights = pickTokyoStreetLights(SIGNS);
  assert.deepEqual(pickTokyoStreetLights(SIGNS), lights, 'the same signs give the same lights');
  assert.equal(TOKYO_STREET_LIGHT.count, 8);
  assert.equal(lights.length, 8);
  // From the camera into the street, by hand from the table: 15 m bands from z 10, signs behind z -50 left out.
  assert.deepEqual(lights.map((light) => light.members.map(({index}) => index)),
    [[23, 25], [2], [4], [28, 29], [8, 9], [32, 33], [35, 36, 37], [13, 14]]);
  assert.deepEqual(lights.map((light) => Math.sign(light.position[0])), [1, -1, -1, 1, -1, 1, 1, -1]);
  for (const light of lights) {
    near(light.members.reduce((sum, {share}) => sum + share, 0), 1);
    near(light.shares[0] + light.shares[1] + light.shares[2], 1);
    assert.ok(light.power > 0 && light.power <= 1);
    near(light.intensity, 92 * light.power);
  }

  // The front right group, by hand: the failing coral tube (23) and the amber tube above it (25).
  const a = 1.1 * 3.25 * NEON;
  const b = 0.56 * 2.8 * NEON;
  const front = lights[0]!;
  near(front.weight, a + b);
  near(front.weight, 5.76016, 1e-9);
  // 2 m off the signs towards the road, 0.6 m in front of the faces; the weighted height (7.57) is over the 4.8 m cap.
  near(front.position[0], (a * 9.08 + b * 9.43) / (a + b) - 2);
  near((a * 6.5 + b * 10) / (a + b), 7.5671, 0.0001);
  assert.equal(front.position[1], 4.8);
  near(front.position[2], (a * 4.65 + b * 1.4) / (a + b) + 0.6);
  near(front.position[0], 7.1867, 0.0001);
  near(front.position[2], 4.2591, 0.0001);
  near(front.members[0]!.share, a / (a + b));
  assert.deepEqual(front.shares.map((share) => Math.round(share * 1e4) / 1e4), [0, 0.6951, 0.3049]);
  // 5.76 of lit tube is over the full weight of 5.5: the group is at full power.
  assert.ok(a + b > 5.5);
  assert.equal(front.power, 1);
  assert.equal(front.intensity, 92);

  // A single lightbox blade on the left: the light leaves the facade towards the road on that side too.
  const left = lights[2]!;
  near(left.position[0], -9.13 + 2);
  assert.equal(left.position[1], 4.8);
  near(left.position[2], -9.5 + 0.6);
  near(left.weight, 0.92 * 4.45 * BOX);
  // Under the full weight the power is the share of it, by hand: 3.4799 / 5.5.
  near(left.power, (0.92 * 4.45 * BOX) / 5.5);
  near(left.power, 0.63271, 0.00001);
  // The one small lightbox over the left front (2) gives about a quarter: it tints its wall and leaves the cool fill its colour.
  near(lights[1]!.weight, 0.74 * 2.35 * BOX);
  near(lights[1]!.power, 0.26875, 0.00001);
  near(lights[1]!.intensity, 24.725, 0.001);
  assert.deepEqual(left.shares, [0, 1, 0]);

  // Tiles count by half, beside a cool lightbox.
  const tiles = 0.85 * 4.7 * 1.05 * 0.5;
  const hotel = 5.048 * 0.85 * BOX;
  near(lights[4]!.weight, tiles + hotel);
  near(lights[4]!.shares[0], hotel / (tiles + hotel));
  near(lights[4]!.shares[2], tiles / (tiles + hotel));
  // A wide fascia in a set-back shop front (x 15.02) never pulls its light behind the facade line: 9.4 - 2, on its side.
  const fascia = 8.248 * 0.85 * BOX;
  const record = 0.56 * 2.8 * BOX;
  assert.ok((fascia * 15.02 + record * 9.43) / (fascia + record) > 13.9);
  near(lights[3]!.position[0], 7.4);
  near(lights[7]!.position[0], -7.4);
  // A low group keeps its weighted height: the fascia at 3.35 m and the blade at 10.72 m.
  near(lights[3]!.position[1], (fascia * 3.35 + record * 10.72) / (fascia + record));
  near(lights[3]!.position[1], 4.697, 0.001);
  // A group past the full weight is at full power, never over it.
  assert.ok(lights[6]!.weight > 13 && lights[6]!.weight < 14);
  assert.equal(lights[6]!.power, 1);
  assert.equal(lights[6]!.intensity, 92);
});

test('Tokyo street lights keep a fixed count and leave the far signs out', () => {
  // The strongest three, still ordered from the camera into the street.
  assert.deepEqual(pickTokyoStreetLights(SIGNS, 3).map((light) => light.members.map(({index}) => index)),
    [[32, 33], [35, 36, 37], [13, 14]]);
  // A street with fewer groups than lights gets dark ones: the count of lights fixes the compiled shaders.
  const twelve = pickTokyoStreetLights(SIGNS, 12);
  assert.equal(twelve.length, 12);
  assert.deepEqual(twelve.slice(0, 8), pickTokyoStreetLights(SIGNS));
  for (const dark of twelve.slice(8)) assert.deepEqual(dark, {position: [0, 0, 0], weight: 0, power: 0, intensity: 0, range: 9, shares: [0, 0, 0], members: []});
  assert.equal(pickTokyoStreetLights([], 8).length, 8);
  assert.equal(getTokyoStreetLightLevel(twelve[11]!, SIGNS.map(() => 1)), 0);
  assert.throws(() => pickTokyoStreetLights(SIGNS, 0), /whole count of 1 or more/);
  assert.throws(() => pickTokyoStreetLights(SIGNS, 2.5), /whole count of 1 or more/);

  // Tube signs at z -52.95 (16 and 39) and the lightbox at -56.2 (40) are behind the cut.
  assert.equal(TOKYO_STREET_LIGHT.nearZ, -50);
  const members = pickTokyoStreetLights(SIGNS, 12).flatMap((light) => light.members.map(({index}) => index));
  for (const far of [16, 39, 40, 41, 42, 43]) assert.ok(!members.includes(far), `sign ${far} is too far to light the street`);
  const box = (z: number): TokyoLightSign => ({finish: 'lightbox', role: 0, position: [9, 6, z], width: 2, height: 2});
  assert.equal(pickTokyoStreetLights([box(-49.9)], 1)[0]!.members.length, 1);
  assert.equal(pickTokyoStreetLights([box(-50)], 1)[0]!.members.length, 0);
  // Bands are 15 m long from z 10: -4.9 shares a light with 4, -5.1 does not; the two sides never share one.
  assert.equal(pickTokyoStreetLights([box(4), box(-4.9)], 2).filter((light) => light.members.length > 0).length, 1);
  assert.equal(pickTokyoStreetLights([box(4), box(-5.1)], 2).filter((light) => light.members.length > 0).length, 2);
  assert.equal(pickTokyoStreetLights([box(4), {...box(4), position: [-9, 6, 4]}], 2).filter((light) => light.members.length > 0).length, 2);
  // A sign in front of the first band still lights the street, in the first band: it shares a light with 4.
  near(pickTokyoStreetLights([box(12)], 1)[0]!.position[2], 12.6);
  assert.equal(pickTokyoStreetLights([box(12), box(4)], 2).filter((light) => light.members.length > 0).length, 1);
});

test('Tokyo street light takes its colour from the palette roles of its signs', () => {
  const roles = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  // The shares are cubed before they mix: 1/64, 1/8 and 1/64 of 10/64, so the strongest role takes eight tenths.
  assert.equal(TOKYO_STREET_LIGHT.roleFocus, 3);
  const focused = tokyoStreetLightColor({shares: [0.25, 0.5, 0.25]}, roles);
  near(focused[0], 0.1); near(focused[1], 0.8); near(focused[2], 0.1);
  // The front right group (0.6951 coral, 0.3049 amber) lights its wall coral: 0.33585 of 0.33585 + 0.02834.
  const frontRight = tokyoStreetLightColor({shares: [0, 0.6951, 0.3049]}, roles);
  assert.equal(frontRight[0], 0); near(frontRight[1], 0.9222, 0.0001); near(frontRight[2], 0.0778, 0.0001);
  // A dark light has no colour, so the shaders write no line for it.
  assert.deepEqual(tokyoStreetLightColor({shares: [0, 0, 0]}, roles), [0, 0, 0]);
  assert.deepEqual(tokyoStreetLightColor({shares: [0, 1, 0]}, [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6], [0.7, 0.8, 0.9]]), [0.4, 0.5, 0.6]);
  const mixed = tokyoStreetLightColor({shares: [0.5, 0, 0.5]}, [[0.2, 0.4, 0.6], [9, 9, 9], [0.6, 0.2, 0]]);
  near(mixed[0], 0.4); near(mixed[1], 0.3); near(mixed[2], 0.3);
  // A shader takes the colour at the power of the light, and its position as it is.
  const lights = pickTokyoStreetLights(SIGNS);
  const shader = tokyoShaderLights(lights, lights.map(() => [0.5, 1, 0.25] as const));
  assert.equal(shader.length, 8);
  assert.deepEqual(shader[2]!.position, lights[2]!.position);
  near(shader[2]!.color[0], 0.5 * lights[2]!.power); near(shader[2]!.color[1], lights[2]!.power); near(shader[2]!.color[2], 0.25 * lights[2]!.power);
  assert.deepEqual(shader[6]!.color, [0.5, 1, 0.25]);
  // A role colour reaches the light in linear RGB, by hand from the sRGB curve: #FF6956 is 255, 105, 86.
  const coral = linearRole('#FF6956');
  near(coral[0], 1); near(coral[1], 0.141263, 0.000001); near(coral[2], 0.093059, 0.000001);
  // An anchor of the asset becomes a light sign: its own box, the finish of its lettering and the role of its asset colour.
  assert.deepEqual(tokyoLightSign({position: [9.08, 6.5, 4.65], width: 1.1, height: 3.25, color: '#ff6956'}, 'neon'),
    {position: [9.08, 6.5, 4.65], width: 1.1, height: 3.25, finish: 'neon', role: 1});
  assert.equal(tokyoLightSign({position: [0, 0, 0], width: 1, height: 2, color: '#46D9EB'}, 'paint').role, 0);
  assert.equal(tokyoLightSign({position: [0, 0, 0], width: 1, height: 2, color: '#FFC274'}, 'tiles').role, 2);
});

test('Tokyo street light follows the level of its signs, so a wall dims with the sign that fails', () => {
  const lights = pickTokyoStreetLights(SIGNS);
  const steady = SIGNS.map(() => 1);
  for (const light of lights) near(getTokyoStreetLightLevel(light, steady), 1);
  // The front right light is 69.5% the coral tube: with that tube at a tenth, the light keeps 0.3049 + 0.0695.
  const failed = steady.map((level, index) => (index === 23 ? 0.1 : level));
  near(getTokyoStreetLightLevel(lights[0]!, failed), 0.3744, 0.0001);
  for (const light of lights.slice(1)) near(getTokyoStreetLightLevel(light, failed), 1);
  near(getTokyoStreetLightLevel(lights[0]!, steady.map(() => 0.5)), 0.5);

  // The real flicker on the preset seed: the nearest tube (sign 23, front right) only breathes, and the two tubes of the
  // mid right (signs 32 and 33) are steady at frame 416 of 720 and both in a failed step at 427.
  const life = createTokyoSignLife(SIGNS.map((sign) => ({z: sign.position[2], finish: sign.finish})), 2089);
  assert.equal(life[23]!.bursts.length, 0, 'the front right tube only breathes');
  assert.ok(life[32]!.bursts.length > 0 && life[33]!.bursts.length > 0, 'the two tubes of the mid right fail');
  const levels = (frame: number, amount: number) => life.map((sign) => getTokyoSignLevel(sign, TAU * frame / 720, amount));
  const before = getTokyoStreetLightLevel(lights[5]!, levels(416, 1));
  const during = getTokyoStreetLightLevel(lights[5]!, levels(427, 1));
  assert.ok(before > 0.85 && before < 1.15, `steady light before the burst: ${before}`);
  assert.ok(during < 0.6 * before, `the light drops with its signs: ${during} against ${before}`);
  assert.ok(during > 0.05, 'failed tubes dim and never go dark');
  // The front right light, whose tube no longer fails, and a light with no failing sign hold their level
  // through the frames where the front right tube used to stutter.
  near(getTokyoStreetLightLevel(lights[0]!, levels(216, 1)), getTokyoStreetLightLevel(lights[0]!, levels(214, 1)), 0.02);
  near(getTokyoStreetLightLevel(lights[2]!, levels(216, 1)), getTokyoStreetLightLevel(lights[2]!, levels(214, 1)), 0.02);
  // With signFlicker 0 nothing moves.
  near(getTokyoStreetLightLevel(lights[5]!, levels(427, 0)), 1);

  const scene = source('src/backgrounds/tokyo/scene.ts');
  for (const text of [
    'const streetLights = tokyoStreetLights(lightSigns);',
    'const fillColors = palette.lights.map(linearRole);',
    'const streetColors = tokyoStreetLightColors(streetLights, roleColors, fillColors);',
    'const lightSigns = anchors.map((anchor) => tokyoLightSign(anchor, tokyoSignFinish(anchor.text)));',
    'const color = new THREE.Color().setRGB(streetColors[i]![0], streetColors[i]![1], streetColors[i]![2], THREE.LinearSRGBColorSpace);',
    'const halos = pickTokyoSignHalos(lightSigns).map((halo) => {',
    'const mask = new THREE.DataTexture(tokyoSignHaloTexels(halo), TOKYO_SIGN_HALO.mask, TOKYO_SIGN_HALO.mask);',
    'mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;',
    'alphaMap: mask,',
    'scene.add(sprite); return {halo, sprite};',
    'const light = new THREE.PointLight(color, street.intensity, street.range, TOKYO_STREET_LIGHT.decay);',
    'light.position.fromArray(street.position); scene.add(light);',
    'const level = getTokyoStreetLightLevel(street, signLevels.value);',
    'streetLevels.value[i] = level;',
    'pointLights[i]!.intensity = street.intensity * level;',
    'shader: createWetRoadShader(streetSpill.lights),',
    'roadMaterial.uniforms.uTokyoStreetLevel = streetLevels;',
    'createTokyoFog(scene, palette, streetSpill);',
    'sprite.material.opacity = tokyoSignHaloOpacity(props.atmosphere, signLevels.value[halo.index]!);',
    'sprite.position.fromArray(halo.position); sprite.scale.set(halo.width, halo.height, 1);',
  ]) assert.ok(scene.includes(text), `scene.ts lacks: ${text}`);
  // The sign levels are written before the lights read them, and a light is never switched off.
  assert.ok(scene.indexOf('signLevels.value[i] = level;') < scene.indexOf('getTokyoStreetLightLevel(street, signLevels.value)'));
  assert.ok(!scene.includes('.visible'));
  assert.equal(scene.match(/new THREE\.PointLight\(/g)?.length, 1);
});

test('Tokyo street light reaches the wall and the pavement and ends at its range', () => {
  assert.deepEqual([TOKYO_STREET_LIGHT.intensity, TOKYO_STREET_LIGHT.range, TOKYO_STREET_LIGHT.decay], [92, 9, 2]);
  assert.deepEqual([TOKYO_STREET_LIGHT.toStreet, TOKYO_STREET_LIGHT.facade, TOKYO_STREET_LIGHT.maxHeight, TOKYO_STREET_LIGHT.forward], [2, 9.4, 4.8, 0.6]);
  // Inverse square with THREE's smooth window, by hand: 92 / d² x (1 - (d / 9)^4)².
  near(tokyoStreetIrradiance(2), 22.8880, 0.0001);
  near(tokyoStreetIrradiance(6), 1.645667, 0.000001);
  near(tokyoStreetIrradiance(6), (92 / 36) * (1 - (6 / 9) ** 4) ** 2);
  assert.equal(tokyoStreetIrradiance(9), 0);
  assert.equal(tokyoStreetIrradiance(12), 0);
  assert.equal(tokyoStreetIrradiance(30), 0);
  // The wall beside a sign light (2 m) gets under half of what a street light of the first look gave at its 1.6 m (145 / 1.6²): a sign tints its wall, with no hot pool and no flare on a sign frame.
  assert.ok(tokyoStreetIrradiance(2) < 0.5 * (145 / 2.56) && tokyoStreetIrradiance(2) > 0.4 * (145 / 2.56));
  // Sky and moon sit 15% under the old 1.8 and 2.4, so the sign colour shows on the walls.
  assert.deepEqual(TOKYO_AMBIENT, {sky: 1.53, moon: 2.04});
  near(TOKYO_AMBIENT.sky / 1.8, 0.85); near(TOKYO_AMBIENT.moon / 2.4, 0.85);
  const scene = source('src/backgrounds/tokyo/scene.ts');
  assert.ok(scene.includes("scene.add(new THREE.HemisphereLight('#8DAAC8', '#25303B', TOKYO_AMBIENT.sky));"));
  assert.ok(scene.includes("const moonlight = new THREE.DirectionalLight('#85AACA', TOKYO_AMBIENT.moon);"));
  for (let d = 0.5; d < 9; d += 0.5) assert.ok(tokyoStreetIrradiance(d + 0.5) < tokyoStreetIrradiance(d), 'light falls with distance');
});

test('Tokyo street light spills on asphalt, mist and rain by the same numbers the shaders carry', () => {
  assert.deepEqual(TOKYO_LIGHT_SPILL, {roadGain: 0.01, roadFalloff: 0.05, fogGain: 0.06, fogFalloff: 0.1, rainGain: 0.8, rainFalloff: 0.12});
  near(tokyoRoadSpill(0), 0.01);
  near(tokyoRoadSpill(6), 0.01 / 2.8);
  near(tokyoRoadSpill(20), 0.01 / 21);
  near(tokyoFogSpill(0), 0.06);
  near(tokyoFogSpill(10), 0.06 * Math.exp(-1));
  near(tokyoFogSpill(10), 0.022073, 0.000001);
  near(tokyoRainSpill(0), 0.8);
  near(tokyoRainSpill(10), 0.240955, 0.000001);

  const lights = [{position: [1, 2, -3], color: [0.5, 0.25, 0]}, {position: [0, 0, 0], color: [0, 0, 0]}, {position: [-7.13, 6.97, -8.9], color: [0.125, 1, 0.0625]}] as const;
  const road = tokyoStreetLightGlsl('tokyoStreetRoad', lights, 'road');
  assert.ok(road.includes('uniform float uTokyoStreetLevel[3];'));
  assert.ok(road.includes('vec3 tokyoStreetRoad(vec3 p) {'));
  assert.ok(road.includes('d = distance(p, vec3(1.0, 2.0, -3.0)); sum += vec3(0.5, 0.25, 0.0) * (uTokyoStreetLevel[0] * (0.01 / (1.0 + d * d * 0.05)));'));
  assert.ok(road.includes('d = distance(p, vec3(-7.13, 6.97, -8.9)); sum += vec3(0.125, 1.0, 0.0625) * (uTokyoStreetLevel[2] * (0.01 / (1.0 + d * d * 0.05)));'));
  // A dark light keeps its index and writes no line.
  assert.ok(!road.includes('uTokyoStreetLevel[1]'));
  assert.equal(road.match(/sum \+=/g)?.length, 2);
  assert.ok(tokyoStreetLightGlsl('tokyoStreetFog', lights, 'fog').includes('sum += vec3(0.5, 0.25, 0.0) * (uTokyoStreetLevel[0] * (0.06 * exp(-d * 0.1)));'));
  assert.ok(tokyoStreetLightGlsl('tokyoStreetRain', lights, 'rain').includes('sum += vec3(0.5, 0.25, 0.0) * (uTokyoStreetLevel[0] * (0.8 * exp(-d * 0.12)));'));
  // No lights: the function adds nothing and declares no uniform.
  const none = tokyoStreetLightGlsl('tokyoStreetRoad', [], 'road');
  assert.ok(none.includes('vec3 tokyoStreetRoad(vec3 p) {') && none.includes('return sum;') && !none.includes('uniform'));
  for (const glsl of [road, none]) for (const leak of ['undefined', 'NaN', '${', '[object']) assert.ok(!glsl.includes(leak), `the template leaked ${leak}`);

  // The road adds the spill to the dry asphalt, before the mirror is mixed in.
  const lit = createWetRoadShader(lights).fragmentShader;
  assert.ok(lit.includes(road));
  for (const shader of [lit, wetRoadShader.fragmentShader]) {
    assert.ok(shader.includes('asphalt += tokyoStreetRoad(worldPosition) * (0.6 + patches);'));
    assert.ok(shader.indexOf('asphalt += tokyoStreetRoad') < shader.indexOf('float wetness = '));
    assert.ok(shader.indexOf('asphalt *= 1.0 - (fracture') < shader.indexOf('asphalt += tokyoStreetRoad'));
  }
  assert.ok(!wetRoadShader.fragmentShader.includes('uniform float uTokyoStreetLevel'));
  assert.deepEqual(createWetRoadShader(lights).uniforms.uTokyoStreetLevel.value, [1, 1, 1]);

  // The mist sheets read the same lights at their world position, through the uniform the scene writes.
  const levels = {value: [1, 1, 1]};
  const fogScene = new THREE.Scene();
  createTokyoFog(fogScene, {fogCool: [0.13, 0.29, 0.34], fogWarm: [0.38, 0.24, 0.21]}, {lights, levels});
  const sheets = fogScene.children.filter((child): child is THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => child instanceof THREE.Mesh);
  assert.equal(sheets.length, 4);
  for (const sheet of sheets) {
    assert.ok(sheet.material.vertexShader.includes('fogWorld = (modelMatrix * vec4(position, 1.0)).xyz;'));
    assert.ok(sheet.material.fragmentShader.includes(tokyoStreetLightGlsl('tokyoStreetFog', lights, 'fog')));
    assert.ok(sheet.material.fragmentShader.includes('tint += tokyoStreetFog(fogWorld);'));
    assert.ok(sheet.material.fragmentShader.indexOf('vec3 tint = mix(') < sheet.material.fragmentShader.indexOf('tint += tokyoStreetFog(fogWorld);'));
    assert.equal(sheet.material.uniforms.uTokyoStreetLevel, levels);
  }

  // The three rain materials carry the same levels.
  const rainScene = new THREE.Scene();
  const street = pickTokyoStreetLights(SIGNS);
  const rainLevels = {value: street.map(() => 1)};
  createTokyoRainField(rainScene, 2089, 1080, [[0.08, 0.38, 0.48], [0.44, 0.17, 0.1], [0.32, 0.23, 0.12]], 12, {lights: street, levels: rainLevels});
  const rain = rainScene.children.filter((child): child is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> => child instanceof THREE.Mesh);
  assert.equal(rain.length, 3);
  for (const mesh of rain) assert.equal(mesh.material.uniforms.uTokyoStreetLevel, rainLevels);
  const streak = rain.find((mesh) => mesh.name === 'tokyo-rain-streaks')!.material.vertexShader;
  assert.ok(streak.includes('uniform float uTokyoStreetLevel[8];'));
  // The single hot lightbox on the left hands the rain the hot tint at its power: 0.44 x 0.92 x 4.45 x 0.85 / 5.5 = 0.278392.
  assert.ok(streak.includes('d = distance(p, vec3(-7.13, 4.8, -8.9)); sum += vec3(0.278392, 0.107561, 0.063271) * (uTokyoStreetLevel[2] * (0.8 * exp(-d * 0.12)));'));
});

test('Tokyo sign haze sits around the luminous signs near the camera', () => {
  assert.deepEqual(TOKYO_SIGN_HALO, {nearZ: -30, reach: 0.9, offset: 0.3, opacity: 0.2, gain: 1.5, cut: 0.12, mask: 64});
  const halos = pickTokyoSignHalos(SIGNS);
  // Neon, lightbox and tile signs in front of z -30; painted and wayfinding boards have none.
  assert.deepEqual(halos.map(({index}) => index), [2, 4, 8, 9, 23, 25, 28, 29, 32, 33]);
  // The failing blade (1.1 x 3.25): 0.3 m in front of the face, 0.9 of its width out on every side.
  const blade = halos.find(({index}) => index === 23)!;
  near(blade.position[0], 9.08); near(blade.position[1], 6.5); near(blade.position[2], 4.95);
  near(blade.width, 1.1 + 2 * 0.99);
  near(blade.height, 3.25 + 2 * 0.99);
  near(blade.margin, 0.99);
  // The haze leaves the face alone (0.55 x 1.625 m from the centre) and is whole 0.12 m outside it, on every side.
  assert.equal(tokyoSignHaloMask(blade, 0, 0), 0);
  assert.equal(tokyoSignHaloMask(blade, 0.54, 0), 0);
  assert.equal(tokyoSignHaloMask(blade, 0, 1.6), 0);
  assert.equal(tokyoSignHaloMask(blade, -0.5, -1.6), 0);
  near(tokyoSignHaloMask(blade, 0.61, 0), 0.5);
  near(tokyoSignHaloMask(blade, -0.61, 0), 0.5);
  near(tokyoSignHaloMask(blade, 0, 1.685), 0.5);
  near(tokyoSignHaloMask(blade, 0, -1.685), 0.5);
  near(tokyoSignHaloMask(blade, 0.58, 0), 0.15625);
  near(tokyoSignHaloMask(blade, 0.586, 1.673), 0.5);
  assert.equal(tokyoSignHaloMask(blade, 0.7, 0), 1);
  assert.equal(tokyoSignHaloMask(blade, 1.5, 2.6), 1);
  // The same mask as texels, row by row from the bottom left: 64 x 64 of a 3.08 x 5.23 m sprite, grey with full alpha.
  const texels = tokyoSignHaloTexels(blade);
  assert.equal(texels.length, 64 * 64 * 4);
  const texel = (row: number, column: number) => [...texels.slice((row * 64 + column) * 4, (row * 64 + column) * 4 + 4)];
  assert.deepEqual(texel(32, 32), [0, 0, 0, 255]);
  assert.deepEqual(texel(32, 43), [1, 1, 1, 255]);
  assert.deepEqual(texel(32, 44), [101, 101, 101, 255]);
  assert.deepEqual(texel(32, 45), [236, 236, 236, 255]);
  assert.deepEqual(texel(32, 46), [255, 255, 255, 255]);
  assert.deepEqual(texel(32, 19), texel(32, 44));
  assert.deepEqual(texel(50, 32), [0, 0, 0, 255]);
  assert.deepEqual(texel(46, 32), [0, 0, 0, 255]);
  assert.deepEqual(texel(52, 32), [97, 97, 97, 255]);
  assert.deepEqual(texel(53, 32), [255, 255, 255, 255]);
  assert.deepEqual(texel(0, 0), [255, 255, 255, 255]);
  // A wide fascia (8.248 x 0.85) measures by its short side too.
  const fascia = halos.find(({index}) => index === 28)!;
  near(fascia.width, 8.248 + 2 * 0.765);
  near(fascia.height, 0.85 + 2 * 0.765);
  // The owner's references: the haze reaches between half and one sign width past the face.
  for (const halo of halos) {
    const sign = SIGNS[halo.index]!;
    const reach = (halo.width - sign.width) / 2 / Math.min(sign.width, sign.height);
    assert.ok(reach >= 0.5 && reach <= 1, `halo ${halo.index} reaches ${reach} sign widths`);
    near((halo.height - sign.height) / 2, (halo.width - sign.width) / 2);
  }
  const lightbox = (z: number): TokyoLightSign => ({finish: 'lightbox', role: 0, position: [9, 6, z], width: 2, height: 2});
  assert.equal(pickTokyoSignHalos([lightbox(-29.9)]).length, 1);
  assert.equal(pickTokyoSignHalos([lightbox(-30)]).length, 0);
  // It follows the air and the level of its sign, and is gone with either.
  near(tokyoSignHaloOpacity(1, 1), 0.2);
  near(tokyoSignHaloOpacity(0.95, 1), 0.19);
  near(tokyoSignHaloOpacity(1, 0.2), 0.04);
  assert.equal(tokyoSignHaloOpacity(0, 1), 0);
  assert.equal(tokyoSignHaloOpacity(1, 0), 0);
});

// FILL-BEGIN
const FILL_INTENSITY = 125;
const FILL_GAINS = [1, 0.24, 0.9, 0.15];
const FILL_SPILL = 0.15;
// FILL-END

test('Tokyo street fill keeps the cool left and the warm right under the sign lights', () => {
  // The four street lights of the approved look, by hand: where each hangs and its share of the fill intensity.
  assert.deepEqual(TOKYO_STREET_FILL, {
    sites: [
      {x: -7.8, z: 0, gain: FILL_GAINS[0]}, {x: 7.8, z: -4, gain: FILL_GAINS[1]},
      {x: -7.8, z: -27, gain: FILL_GAINS[2]}, {x: 7.8, z: -48, gain: FILL_GAINS[3]},
    ],
    height: 4.8, intensity: FILL_INTENSITY, range: 26, spill: FILL_SPILL,
  });
  assert.ok(FILL_INTENSITY > 0 && FILL_GAINS.every((gain) => gain > 0 && gain <= 1), 'every fill light is lit');
  const fills = tokyoFillLights();
  assert.deepEqual(fills.map((light) => light.position), [[-7.8, 4.8, 0], [7.8, 4.8, -4], [-7.8, 4.8, -27], [7.8, 4.8, -48]]);
  assert.deepEqual(fills.map((light) => light.range), [26, 26, 26, 26]);
  // Cool on the left front, hot on the right front, warm deeper on the left, cool at the far right: the roles of the palette lights.
  assert.deepEqual(fills.map((light) => light.shares), [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]]);
  assert.deepEqual(fills.map((light) => light.fill), [0, 1, 2, 3]);
  fills.forEach((light, index) => {
    near(light.intensity, FILL_INTENSITY * FILL_GAINS[index]!);
    // What rain, asphalt and mist get: the spill share by the gain of the site.
    near(light.power, FILL_SPILL * FILL_GAINS[index]!);
    assert.ok(light.power > 0 && light.power <= 1);
    assert.equal(light.weight, 0);
    assert.deepEqual(light.members, []);
    // Steady: no sign level moves a fill light.
    assert.equal(getTokyoStreetLightLevel(light, SIGNS.map(() => 0)), 1);
    assert.equal(getTokyoStreetLightLevel(light, SIGNS.map(() => 0.3)), 1);
  });
  // The cool fill is the strong one; the hot fill stays well under the tube light beside it, so that wall still dims with the tube.
  const signLights = pickTokyoStreetLights(SIGNS);
  assert.ok(fills[1]!.intensity < 0.4 * signLights[0]!.intensity, `${fills[1]!.intensity} against ${signLights[0]!.intensity}`);
  assert.ok(fills[0]!.intensity > 3 * fills[1]!.intensity);
  // The warm fill of the mid left keeps that stretch amber: over the hot one and the far one, still under the leading cool one.
  assert.ok(fills[2]!.intensity > 1.5 * fills[1]!.intensity && fills[2]!.intensity > 3 * fills[3]!.intensity);
  assert.ok(fills[2]!.intensity < fills[0]!.intensity && fills[2]!.intensity >= 0.75 * fills[0]!.intensity);
  for (const light of signLights) { assert.equal(light.range, 9); assert.equal(light.fill, undefined); }

  // Twelve lights, always: the eight of the signs, then the four fills.
  assert.equal(TOKYO_STREET_LIGHT_TOTAL, 12);
  const all = tokyoStreetLights(SIGNS);
  assert.equal(all.length, 12);
  assert.deepEqual(all.slice(0, 8), signLights);
  assert.deepEqual(all.slice(8), fills);
  const bare = tokyoStreetLights([]);
  assert.equal(bare.length, 12);
  assert.deepEqual(bare.slice(8), fills);
  for (const dark of bare.slice(0, 8)) assert.equal(dark.intensity, 0);

  // Colours: a sign light by the roles of its signs, a fill light the palette light of its site.
  const roles = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  const fillColors: [number, number, number][] = [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6], [0.7, 0.8, 0.9], [0.15, 0.25, 0.35]];
  const colors = tokyoStreetLightColors(all, roles, fillColors);
  assert.deepEqual(colors.slice(8), fillColors);
  // The third sign light is the single hot lightbox on the left.
  assert.deepEqual(colors[2], [0, 1, 0]);
  assert.deepEqual(colors.slice(0, 8), signLights.map((light) => tokyoStreetLightColor(light, roles)));

  // The rain reads the same twelve: the cool fill hands it the cool tint, the hot fill the hot tint, each at its power.
  const rainScene = new THREE.Scene();
  createTokyoRainField(rainScene, 2089, 1080, [[0.08, 0.38, 0.48], [0.44, 0.17, 0.1], [0.32, 0.23, 0.12]], 12, {lights: all, levels: {value: all.map(() => 1)}});
  const streak = rainScene.children.filter((child): child is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> => child instanceof THREE.Mesh)
    .find((mesh) => mesh.name === 'tokyo-rain-streaks')!.material.vertexShader;
  assert.ok(streak.includes('uniform float uTokyoStreetLevel[12];'));
  const glsl = (value: number) => { const rounded = Math.round(value * 1e6) / 1e6; return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded); };
  const tinted = (tint: number[], power: number) => `vec3(${tint.map((channel) => glsl(channel * power)).join(', ')})`;
  const power = (index: number) => FILL_SPILL * FILL_GAINS[index]!;
  assert.ok(streak.includes(`d = distance(p, vec3(-7.8, 4.8, 0.0)); sum += ${tinted([0.08, 0.38, 0.48], power(0))} * (uTokyoStreetLevel[8] * (0.8 * exp(-d * 0.12)));`));
  assert.ok(streak.includes(`d = distance(p, vec3(7.8, 4.8, -4.0)); sum += ${tinted([0.44, 0.17, 0.1], power(1))} * (uTokyoStreetLevel[9] * (0.8 * exp(-d * 0.12)));`));
  assert.ok(streak.includes(`d = distance(p, vec3(-7.8, 4.8, -27.0)); sum += ${tinted([0.32, 0.23, 0.12], power(2))} * (uTokyoStreetLevel[10] * (0.8 * exp(-d * 0.12)));`));
  assert.ok(streak.includes(`d = distance(p, vec3(7.8, 4.8, -48.0)); sum += ${tinted([0.08, 0.38, 0.48], power(3))} * (uTokyoStreetLevel[11] * (0.8 * exp(-d * 0.12)));`));
});

test('Tokyo sign frames return a small share of the street light, and only the frames', () => {
  assert.equal(TOKYO_NEON_BODY, 0.08);
  // The street-side edge of the frame of the tube sign (index 23) faces the light of its own group 1.243 m off
  // (the frame is 0.1 m wider than the face on each side). By hand: 92 / 1.243^2 = 59.5 of irradiance, and a
  // diffuse body returns 1 / pi of it. At the full coral body of the city model (1 in linear red) that was 18.9, a
  // burn; now it is 1.5, about what the tube itself gives off (1.1 in the city model).
  const light = pickTokyoStreetLights(SIGNS)[0]!;
  const edge = SIGNS[23]!.position[0] - SIGNS[23]!.width / 2 - 0.1 - light.position[0];
  near(edge, 1.2433, 1e-3);
  const returned = (tokyoStreetIrradiance(edge) / Math.PI) * TOKYO_NEON_BODY;
  assert.ok(tokyoStreetIrradiance(edge) / Math.PI > 16, 'the full body burned out');
  assert.ok(returned > 1 && returned < 2, `${returned}`);

  // The scene dims the body in the shader of the neon batch, where the vertex is tagged as the frame of a sign
  // (-1 outside every frame): awning strips, facade trims and lamp heads keep the body the street lights colour.
  const scene = source('src/backgrounds/tokyo/scene.ts');
  for (const text of [
    'shader.uniforms.uTokyoFrameBody = {value: TOKYO_NEON_BODY};',
    '\\nuniform float uTokyoFrameBody;\\nvarying float vTokyoSign;`',
    '\n          if (vTokyoSign > -0.5) diffuseColor.rgb *= uTokyoFrameBody;`);',
  ]) assert.equal(scene.split(text).length, 2, text);
  // After the emissive chunk and so before the lights read the diffuse colour, in the hook that tags the frames.
  const hook = scene.slice(scene.indexOf("hookTokyoMaterial(object.material, 'tokyo-sign-frame'"), scene.indexOf("if (object.material.name === 'metal')"));
  assert.ok(hook.indexOf("'#include <emissivemap_fragment>', `#include <emissivemap_fragment>") > 0);
  assert.ok(hook.indexOf('diffuseColor.rgb *= uTokyoFrameBody;') > hook.indexOf("'#include <emissivemap_fragment>', `#include <emissivemap_fragment>"));
  // Nothing dims a whole neon material any more: its colour is the retinted body, and no other line scales it.
  const neon = scene.slice(scene.indexOf('if (emissive && body) {'), scene.indexOf('neonMaterials.add(material.name);'));
  assert.equal(neon.split('material.color').length, 2, 'the retint is the only writer of the colour of a neon material');
  assert.ok(scene.includes('material.color.setRGB(body[0], body[1], body[2], THREE.LinearSRGBColorSpace);\n          neonMaterials.add(material.name);'));
  assert.equal(scene.split('uTokyoFrameBody').length, 4);
});
