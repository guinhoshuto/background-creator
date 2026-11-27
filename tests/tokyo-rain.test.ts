import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {TAU} from '../src/loop';
import {
  createTokyoRain, getTokyoDropState, getTokyoImpactState, getTokyoSplashState, tokyoCrownWetness, tokyoDropExposure,
  tokyoRingCoverage, tokyoRingGain, tokyoStreakDimming, tokyoStreakFootprint, tokyoStreakFwhm,
  TOKYO_LOOP_SECONDS, TOKYO_RAIN_COUNT, TOKYO_RAIN_HERO_COUNT, type TokyoRainDrop,
} from '../src/backgrounds/tokyo/motion';
import {createTokyoRainField, tokyoRainShaders} from '../src/backgrounds/tokyo/rain';
import {getTokyoPalette} from '../src/backgrounds/tokyo/palette';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

const close = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const preset = JSON.parse(readFileSync(new URL('../presets/tokyo-after-rain.json', import.meta.url), 'utf8')) as
  {durationSeconds: number; seed: number; colors: [string, string, string]};
/** Metres covered by one pixel at this depth: 1080 rows and the 52 degree vertical field of the scene camera. */
const pixelSize = (depth: number) => 2 * depth * Math.tan((26 * Math.PI) / 180) / 1080;

// Three drops copied from HEAD ddece7d, createTokyoRain(19): one per layer that existed.
const headDrops = [
  {index: 7, shutter: [30, 16], drop: {x: -16.2244800045155, z: 10.286598592996597, offset: 0.29521750030107796, turns: 3, length: 0.05066977568757716, width: 0.013754014715552331, opacity: 0.4408962495625019, drift: 0.7045948821119964, windPhase: 3.8148719912681157}},
  {index: 512, shutter: [45, 15], drop: {x: -11.775989216286689, z: -16.162776032462716, offset: 0.09985884721390903, turns: 5, length: 0.09404678470408677, width: 0.007280173234641552, opacity: 0.31358958020806316, drift: 0.6552014356479049, windPhase: 0.5806761565898442}},
  {index: 1700, shutter: [48, 12], drop: {x: -5.694584744982421, z: -83.19484527688473, offset: 0.6617943237069994, turns: 3, length: 0.0564162054839393, width: 0.010944344063289464, opacity: 0.25213939383625983, drift: 0.9671636992832646, windPhase: 0.5595482036115114}},
] as const;

test('Tokyo rain keeps the 1800 seeded drops and only lengthens their exposure', () => {
  const drops = createTokyoRain(19);
  assert.equal(TOKYO_RAIN_COUNT, 1832);
  assert.equal(TOKYO_RAIN_HERO_COUNT, 32);
  assert.equal(drops.length, 1832);
  for (const {index, shutter, drop: head} of headDrops) {
    const drop = drops[index]!;
    for (const key of ['x', 'z', 'offset', 'turns', 'width', 'opacity', 'drift', 'windPhase'] as const) {
      assert.equal(drop[key], head[key], `${index}.${key}`);
    }
    // HEAD drew exposure = 1 / (90 + r * 50); the same r now feeds this layer's shutter.
    const speed = 2 * head.turns;
    const r = (speed / head.length - 90) / 50;
    assert.ok(r >= 0 && r < 1);
    close(drop.length, speed / (shutter[0] + r * shutter[1]), 1e-12);
    // Position and impact follow the trajectory, which the exposure does not touch.
    const state = getTokyoDropState(drop, 2.13);
    const before = getTokyoDropState(head, 2.13);
    for (const key of ['x', 'y', 'z', 'opacity', 'impactX', 'impactZ', 'impactAge'] as const) assert.equal(state[key], before[key]);
  }
});

test('Tokyo rain exposes each layer long enough to bridge two frames, the hero layer longest', () => {
  const drops = createTokyoRain(preset.seed);
  const layers = [
    {from: 0, to: 160, min: 1 / 46, max: 1 / 30, near: 11, far: -12},
    {from: 160, to: 900, min: 1 / 60, max: 1 / 45, near: -12, far: -52},
    {from: 900, to: 1800, min: 1 / 60, max: 1 / 48, near: -52, far: -128},
    {from: 1800, to: 1832, min: 1 / 32, max: 1 / 22, near: 13, far: 4},
  ];
  for (const {from, to, min, max, near, far} of layers) {
    const exposures = drops.slice(from, to).map((drop) => tokyoDropExposure(drop));
    for (const exposure of exposures) assert.ok(exposure >= min - 1e-12 && exposure <= max + 1e-12, `${from}: ${1 / exposure}`);
    // The whole range is used, not one end of it.
    assert.ok(Math.max(...exposures) > min + (max - min) * 0.8 && Math.min(...exposures) < min + (max - min) * 0.2);
    const depths = drops.slice(from, to).map(({z}) => z);
    for (const z of depths) assert.ok(z <= near && z >= far, `${from}: z ${z}`);
    // The whole depth range is used as well: a layer squeezed into part of it leaves a gap in the street.
    assert.ok(Math.max(...depths) > near - (near - far) * 0.12 && Math.min(...depths) < far + (near - far) * 0.12,
      `${from}: z ${Math.min(...depths)} to ${Math.max(...depths)}`);
  }
  for (const drop of drops) {
    // Fall between two frames at 60 fps, against the streak that has to cover it.
    assert.ok(drop.length >= (2 * drop.turns) / 60 - 1e-12);
    close(tokyoDropExposure(drop), drop.length / (2 * drop.turns), 1e-15);
  }
});

test('Tokyo near streaks read at 1080p: a median of 12 px by 1.2 px, softened instead of brightened', () => {
  // Hand-computed footprint at 21 m: nearPresence = 1 - smoothstep(0.5) = 0.5.
  const mid = tokyoStreakFootprint(21, 0.012, 0.25, 0.01);
  close(mid.nearPresence, 0.5);
  close(mid.length, 0.25 * 1.09);
  close(mid.halfWidth, 0.01 * (0.8 + 0.5 * 1.6));
  close(mid.coverage, (0.012 * 1.08) / 0.016);
  close(mid.glow, 1.5);
  close(mid.tint, 1.04);
  // Beyond 32 m nothing is added: the raster floor is the far one and the light gain is 1.
  const far = tokyoStreakFootprint(60, 0.012, 0.2, 0.05);
  assert.deepEqual([far.nearPresence, far.length, far.glow, far.tint], [0, 0.2, 1, 1]);
  close(far.halfWidth, 0.05 * 0.8);
  close(far.coverage, 0.012 / 0.04);
  // At 8 m the defocus widens the drop past the floor: 1 + (1 - smoothstep(0.1)) * 0.8 = 1.7776.
  const near = tokyoStreakFootprint(8, 0.012, 0.3, 0.001);
  close(near.nearPresence, 1);
  close(near.length, 0.3 * 1.18);
  close(near.halfWidth, 0.012 * 1.16 * 1.7776);
  close(near.coverage, 1 / 1.7776);
  close(near.glow, 2);
  // The near field is 8% brighter as a whole, never darker.
  close(near.tint, 1.08);
  // A thin drop under the near floor keeps half of its alpha instead of a quarter.
  const thin = tokyoStreakFootprint(8, 0.006, 0.3, 0.012);
  close(thin.halfWidth, 0.012 * 2.4);
  close(thin.coverage, 0.5);
  close(tokyoStreakFootprint(60, 0.006, 0.3, 0.05).coverage, 0.006 / 0.04);
  // exp(-across^2 * 5) falls to one half at across = sqrt(ln 2 / 5).
  close(tokyoStreakFwhm(2), 4 * 0.3723297411, 1e-9);

  const nearLayer = createTokyoRain(preset.seed).slice(0, 160).map((drop) => {
    const depth = 19 - drop.z;
    const footprint = tokyoStreakFootprint(depth, drop.width, drop.length, pixelSize(depth));
    return {length: footprint.length / pixelSize(depth), width: tokyoStreakFwhm(footprint.halfWidth) / pixelSize(depth)};
  });
  const length = median(nearLayer.map((streak) => streak.length));
  const width = median(nearLayer.map((streak) => streak.width));
  assert.ok(length >= 12 && length < 24, `median length ${length} px`);
  assert.ok(width >= 1.2 && width < 2, `median width ${width} px`);
});

test('Tokyo streaks lose alpha with the square root of their exposure', () => {
  close(tokyoStreakDimming(1 / 115), 1);
  close(tokyoStreakDimming(4 / 115), 0.5);
  close(tokyoStreakDimming(1 / 46), Math.sqrt(46 / 115));
  // Three times the length costs 42% of the alpha: ink grows by 1.73, not by 3.
  close(tokyoStreakDimming(3 / 115) * 3, Math.sqrt(3));
});

const size0: TokyoRainDrop = {x: 2, z: -8, offset: 0.25, turns: 4, length: 0.2, width: 0.006, opacity: 0.4, drift: 1, windPhase: 0.9};
const size1: TokyoRainDrop = {...size0, width: 0.018};
const contact = (0.25 * TAU) / 4;
const after = (seconds: number) => contact + (seconds * TAU) / 12;

test('Tokyo splash crowns rise and fall over the contact, wider and taller for larger drops', () => {
  for (const [drop, life, height, width] of [[size0, 0.16, 0.07, 0.05], [size1, 0.24, 0.16, 0.1]] as const) {
    const peak = getTokyoSplashState(drop, after(life / 2));
    close(peak.u, 0.5);
    close(peak.height, height);
    close(peak.width, width * 0.8);
    close(peak.opacity, 0.5 ** 1.5 * 0.8);
    // Ballistic: symmetric around the apex, three quarters of it at a quarter of the life.
    close(getTokyoSplashState(drop, after(life / 4)).height, height * 0.75);
    close(getTokyoSplashState(drop, after(life * 3 / 4)).height, height * 0.75);
    close(getTokyoSplashState(drop, after(life / 4)).width, width * 0.7);
    close(getTokyoSplashState(drop, after(life * 3 / 4)).opacity, 0.25 ** 1.5 * 0.8);
    // It starts from nothing and is over at the end of its life.
    const born = getTokyoSplashState(drop, after(1e-7));
    assert.ok(born.opacity < 1e-9 && born.height < 1e-5 && born.height > 0);
    close(born.width, width * 0.6, 1e-6);
    const last = getTokyoSplashState(drop, after(life - 0.001));
    assert.ok(last.opacity > 0 && last.opacity < 0.001 && last.height > 0);
    assert.deepEqual(
      {...getTokyoSplashState(drop, after(life + 0.001)), x: 0},
      {x: 0, z: -8, u: 1, height: 0, width, opacity: 0},
    );
    // The attack takes 0.02 s: halfway through it, smoothstep gives one half.
    close(getTokyoSplashState(drop, after(0.01)).opacity, 0.5 * (1 - 0.01 / life) ** 1.5 * 0.8);
    // Same point as the ring, frozen at the touchdown.
    const ring = getTokyoImpactState(drop, after(0.05));
    const crown = getTokyoSplashState(drop, after(0.05));
    assert.equal(crown.x, ring.x);
    assert.equal(crown.z, ring.z);
    close(crown.x, getTokyoDropState(drop, contact - 1e-10).x, 1e-8);
  }
  assert.equal(tokyoCrownWetness(0), 0.4);
  assert.equal(tokyoCrownWetness(1), 1);
  close(tokyoCrownWetness(0.5), 0.7);
});

test('Tokyo splash crowns stay on the roadway, repeat with the loop and cross its seam', () => {
  const keys = ['x', 'z', 'u', 'height', 'width', 'opacity'] as const;
  let onRoad = 0;
  for (const drop of createTokyoRain(preset.seed)) {
    const touch = (drop.offset * TAU) / drop.turns;
    const crown = getTokyoSplashState(drop, touch + (0.06 * TAU) / 12);
    const road = Math.abs(crown.x) < 5.8 && crown.z > -62 && crown.z < 11;
    if (road) {
      onRoad++;
      assert.ok(crown.opacity > 0 && crown.height > 0.04 && crown.height <= 0.16);
    } else assert.deepEqual([crown.opacity, crown.height], [0, 0]);
    // The fastest drop returns after 2 s; every crown is long gone by 0.25 s.
    assert.equal(getTokyoSplashState(drop, touch + (0.25 * TAU) / 12).opacity, 0);
    for (const phase of [0, 0.8, 3.4, 6.1]) {
      const state = getTokyoSplashState(drop, phase);
      const repeated = getTokyoSplashState(drop, phase + TAU);
      for (const key of keys) close(state[key], repeated[key]);
    }
    const epsilon = 1e-7;
    const [before, start, next] = [-epsilon, 0, epsilon].map((phase) => getTokyoSplashState(drop, phase));
    for (const key of ['opacity', 'x'] as const) {
      assert.ok(Math.abs(before![key] - start![key]) < 1e-5, `${key}: position seam`);
      assert.ok(Math.abs((start![key] - before![key]) - (next![key] - start![key])) < 1e-8, `${key}: speed seam`);
    }
  }
  assert.ok(onRoad > 250 && onRoad < 450, `${onRoad} drops land on the roadway`);
  // Each edge of the roadway, one at a time.
  // drift 1 lands the drop 0.5 m to the right of its x, plus the breeze sampled at the contact.
  const landing = 0.5 + 0.12 * Math.sin(contact + 0.9);
  for (const [impactX, z, visible] of [[5.75, -8, true], [5.85, -8, false], [-5.75, -8, true], [-5.85, -8, false], [2, -61.9, true], [2, -62.1, false], [2, 10.9, true], [2, 11.1, false]] as const) {
    const x = impactX - landing;
    const drop = {...size0, x, z};
    close(getTokyoSplashState(drop, after(0.05)).x, impactX);
    assert.equal(getTokyoSplashState(drop, after(0.05)).opacity > 0, visible, `crown at ${impactX}, ${z}`);
    assert.equal(getTokyoImpactState(drop, after(0.05)).opacity > 0, visible, `ring at ${impactX}, ${z}`);
  }
});

test('Tokyo impact rings grow to 32 to 54 cm on the water and are gone within 0.7 s', () => {
  for (const [drop, life, radius] of [[size0, 0.5, 0.3], [size1, 0.7, 0.52]] as const) {
    const half = getTokyoImpactState(drop, after(life / 2));
    close(half.age, 0.5);
    close(half.radius, 0.018 + radius * 0.75);
    close(half.opacity, 0.25 * 0.9);
    const end = getTokyoImpactState(drop, after(life + 0.01));
    assert.deepEqual([end.age, end.opacity], [1, 0]);
    close(end.radius, 0.018 + radius);
    close(getTokyoImpactState(drop, after(1e-9)).radius, 0.018, 1e-6);
    // The attack takes 0.035 s.
    close(getTokyoImpactState(drop, after(0.0175)).opacity, 0.5 * (1 - 0.0175 / life) ** 2 * 0.9);
    close(getTokyoImpactState(drop, after(0.035)).opacity, (1 - 0.035 / life) ** 2 * 0.9);
  }
  // A 2.2 px stroke: full on the line, half at 1.1 px, nothing past 1.6 px.
  assert.equal(tokyoRingCoverage(0), 1);
  assert.equal(tokyoRingCoverage(0.6), 1);
  close(tokyoRingCoverage(1.1), 0.5);
  assert.equal(tokyoRingCoverage(1.6), 0);
  // A ring a few pixels tall keeps a share of its alpha, never less than 0.3.
  assert.equal(tokyoRingGain(0.05), 1);
  close(tokyoRingGain(0.32), 0.5);
  assert.equal(tokyoRingGain(2), 0.3);
});

test('Tokyo rain follows the loop duration it is given and the preset keeps the tuned 12 s', () => {
  assert.equal(TOKYO_LOOP_SECONDS, 12);
  assert.equal(preset.durationSeconds, 12);
  assert.equal(tokyoFutureLoopSchema.parse({}).durationSeconds, 12);
  const seconds = 0.00001;
  for (const loopSeconds of [6, 12, 16]) {
    const drops = createTokyoRain(19, loopSeconds);
    for (const index of [3, 400, 1500, 1810]) {
      const drop = drops[index]!;
      const delta = (seconds * TAU) / loopSeconds;
      const phase = ((drop.offset + 0.4) * TAU) / drop.turns;
      const state = getTokyoDropState(drop, phase, loopSeconds);
      const before = getTokyoDropState(drop, phase - delta, loopSeconds);
      const next = getTokyoDropState(drop, phase + delta, loopSeconds);
      const vx = (next.x - before.x) / (2 * seconds);
      const vy = (next.y - before.y) / (2 * seconds);
      close(vy, (-24 * drop.turns) / loopSeconds, 1e-6);
      // The streak is the path of its exposure at the measured velocity.
      const exposure = tokyoDropExposure(drop, loopSeconds);
      assert.ok(exposure >= 1 / 60 - 1e-12 && exposure <= 1 / 22 + 1e-12);
      close(state.tailY, -vy * exposure, 1e-7);
      close(state.tailX, -vx * exposure, 1e-7);
      close(next.impactAge - before.impactAge, 2 * seconds, 1e-9);
      close(getTokyoSplashState(drop, phase, loopSeconds).x, state.impactX);
      close(getTokyoImpactState(drop, phase, loopSeconds).x, state.impactX);
    }
  }
  // Ages are seconds: the same 0.25 s after a contact is the same ring at any loop duration.
  for (const loopSeconds of [6, 16]) {
    const phase = contact + (0.25 * TAU) / loopSeconds;
    close(getTokyoImpactState(size0, phase, loopSeconds).age, 0.5);
    close(getTokyoSplashState(size1, contact + (0.12 * TAU) / loopSeconds, loopSeconds).u, 0.5);
  }
});

test('Tokyo rain shaders are built from the tested constants', () => {
  const shaders = tokyoRainShaders(getTokyoPalette(preset.colors).rainTints);
  const has = (shader: string, text: string) => assert.ok(shader.includes(text), `missing: ${text}`);
  has(shaders.streakVertex, 'float nearPresence = 1.0 - smoothstep(10.0, 32.0, depth);');
  has(shaders.streakVertex, 'trail *= 1.0 + nearPresence * 0.18;');
  has(shaders.streakVertex, 'float defocus = 1.0 + (1.0 - smoothstep(7.0, 17.0, depth)) * 0.8;');
  has(shaders.streakVertex, 'float physicalWidth = dropWidth * (1.0 + nearPresence * 0.16);');
  has(shaders.streakVertex, 'float width = max(physicalWidth * defocus, pixelSize * mix(0.8, 2.4, nearPresence));');
  has(shaders.streakVertex, 'float coverage = max(min(1.0, physicalWidth / width), 0.5 * nearPresence);');
  has(shaders.streakVertex, 'visibility = dropAlpha * (1.0 + nearPresence * 0.12) * coverage');
  has(shaders.streakVertex, 'tint = (rainLight(dropCenter) + rainGlow(dropCenter) * nearPresence * 1.0)');
  has(shaders.streakVertex, '* (1.0 + nearPresence * 0.08);');
  has(shaders.streakVertex, 'return rainLight(p) - vec3(0.16, 0.22, 0.28);');
  has(shaders.streakFragment, 'float core = exp(-across * across * 5.0);');
  has(shaders.ringFragment, 'float gain = clamp(0.16 / aa, 0.3, 1.0);');
  has(shaders.ringFragment, 'float ring = (1.0 - smoothstep(0.6, 1.6, abs(r - 0.76) / slope)) * gain;');
  has(shaders.ringFragment, 'float inner = (1.0 - smoothstep(0.6, 1.6, abs(r - 0.43) / slope)) * gain');
  has(shaders.ringFragment, '* visibility * amount * water);');
  // What has no pure twin is pinned as text: signs, gates and the shape of the crown. The still judges how it looks.
  has(shaders.ringFragment, 'float slope = max(length(vec2(dFdx(r), dFdy(r))), 0.0001);');
  has(shaders.ringFragment, '* gain * smoothstep(0.12, 0.35, age) * 0.3;');
  has(shaders.ringFragment, 'float water = smoothstep(0.28, 0.76, tokyoPuddle(waterPosition));');
  has(shaders.crownVertex, 'vec3(position.x * 0.5 * crownSize.x, 0.0, 0.0) + up * uv.y * crownSize.y;');
  has(shaders.crownVertex, 'vec3 up = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;');
  has(shaders.crownVertex, 'vec4 base = modelViewMatrix * vec4(crownCenter, 1.0);');
  has(shaders.crownVertex, 'crownUv = vec2(position.x, uv.y);');
  has(shaders.crownVertex, 'waterPosition = crownCenter.xz;');
  has(shaders.crownFragment, 'float side = abs(crownUv.x);');
  has(shaders.crownFragment, 'float rise = crownUv.y;');
  has(shaders.crownVertex, 'visibility = crownAlpha * exp(-fogDensity * fogDensity * base.z * base.z);');
  has(shaders.crownVertex, 'tint = rainLight(crownCenter) + rainGlow(crownCenter) * 1.0;');
  has(shaders.crownFragment, 'float arm = (side - 0.55 * rise) * 4.0;');
  has(shaders.crownFragment, 'float arms = exp(-arm * arm) * (1.0 - rise * 0.5)');
  has(shaders.crownFragment, '* smoothstep(0.0, 0.1, rise) * (1.0 - smoothstep(0.8, 1.0, rise));');
  has(shaders.crownFragment, 'float glint = exp(-(crownUv.x * crownUv.x * 6.0 + rise * rise * 30.0));');
  has(shaders.crownFragment, 'float edge = 1.0 - smoothstep(0.75, 1.0, side);');
  has(shaders.crownFragment, 'float water = smoothstep(0.28, 0.76, tokyoPuddle(waterPosition));');
  has(shaders.crownFragment, 'vec4(tint, (arms + glint) * edge * visibility * amount * mix(0.4, 1.0, water));');
});

test('Tokyo rain field draws streaks, rings and crowns from the pure states', () => {
  const scene = new THREE.Scene();
  const tints = getTokyoPalette(preset.colors).rainTints;
  const field = createTokyoRainField(scene, preset.seed, 1080, tints);
  const drops = createTokyoRain(preset.seed);
  const meshes = Object.fromEntries(scene.children.map((child) => [child.name, child as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>]));
  assert.deepEqual(Object.keys(meshes), ['tokyo-rain-streaks', 'tokyo-rain-rings', 'tokyo-rain-crowns']);
  const shaders = tokyoRainShaders(tints);
  assert.equal(meshes['tokyo-rain-streaks']!.material.vertexShader, shaders.streakVertex);
  assert.equal(meshes['tokyo-rain-rings']!.material.fragmentShader, shaders.ringFragment);
  assert.equal(meshes['tokyo-rain-crowns']!.material.vertexShader, shaders.crownVertex);
  assert.equal(meshes['tokyo-rain-crowns']!.material.fragmentShader, shaders.crownFragment);
  for (const mesh of Object.values(meshes)) {
    assert.equal(mesh.geometry.instanceCount, 1832);
    // Every instance sits away from the quad it is drawn from: culling by that quad would drop the whole layer.
    assert.equal(mesh.frustumCulled, false);
    // Plain alpha: rain never adds light over the scene and never writes depth.
    assert.equal(mesh.material.blending, THREE.NormalBlending);
    assert.equal(mesh.material.transparent, true);
    assert.equal(mesh.material.depthWrite, false);
  }
  // Every per-frame attribute is flagged for upload on every draw: one left out stays on the GPU as first sent.
  const perFrame = {
    'tokyo-rain-streaks': ['dropCenter', 'dropTail', 'dropAlpha'],
    'tokyo-rain-rings': ['impactCenter', 'impactRadius', 'impactAlpha', 'impactAge'],
    'tokyo-rain-crowns': ['crownCenter', 'crownSize', 'crownAlpha'],
  };
  const uploads = () => Object.entries(perFrame).flatMap(([mesh, names]) => names.map((name) => {
    const attribute = meshes[mesh]!.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
    assert.equal(attribute.usage, THREE.DynamicDrawUsage, name);
    return attribute.version;
  }));
  const created = uploads();
  field.draw(0.4, 1, 1);
  const first = uploads();
  // The raster floor of a streak is in pixels of the frame being rendered.
  assert.equal(meshes['tokyo-rain-streaks']!.material.uniforms.viewportHeight!.value, 1080);
  const phase = 2.13;
  field.draw(phase, 0.66, 0.95);
  const second = uploads();
  assert.equal(created.length, 10);
  created.forEach((version, i) => assert.ok(first[i]! > version && second[i]! > first[i]!, `attribute ${i}: ${version}, ${first[i]}, ${second[i]}`));
  const array = (mesh: string, name: string) => meshes[mesh]!.geometry.getAttribute(name).array as Float32Array;
  const single = (value: number) => Math.fround(value);
  let crowns = 0;
  drops.forEach((drop, i) => {
    const state = getTokyoDropState(drop, phase);
    assert.equal(array('tokyo-rain-streaks', 'dropAlpha')[i], single(state.opacity * Math.sqrt(drop.turns * 2 / (115 * drop.length))));
    assert.equal(array('tokyo-rain-streaks', 'dropTail')[i * 2 + 1], single(drop.length));
    assert.equal(array('tokyo-rain-streaks', 'dropTail')[i * 2], single(state.tailX));
    assert.equal(array('tokyo-rain-streaks', 'dropWidth')[i], single(drop.width));
    assert.deepEqual(
      [...array('tokyo-rain-streaks', 'dropCenter').slice(i * 3, i * 3 + 3)], [single(state.x), single(state.y), single(drop.z)]);
    const crown = getTokyoSplashState(drop, phase);
    const contactPoint = [single(state.impactX), single(0.025), single(drop.z)];
    assert.deepEqual([...array('tokyo-rain-crowns', 'crownCenter').slice(i * 3, i * 3 + 3)], contactPoint);
    assert.deepEqual([...array('tokyo-rain-rings', 'impactCenter').slice(i * 3, i * 3 + 3)], contactPoint);
    const ring = getTokyoImpactState(drop, phase);
    assert.equal(array('tokyo-rain-rings', 'impactAlpha')[i], single(ring.opacity));
    assert.equal(array('tokyo-rain-rings', 'impactAge')[i], single(ring.age));
    assert.deepEqual([...array('tokyo-rain-crowns', 'crownSize').slice(i * 2, i * 2 + 2)], [single(crown.width), single(crown.height)]);
    assert.equal(array('tokyo-rain-crowns', 'crownAlpha')[i], single(crown.opacity));
    assert.equal(array('tokyo-rain-rings', 'impactRadius')[i], single(getTokyoImpactState(drop, phase).radius));
    if (crown.opacity > 0) crowns++;
  });
  assert.ok(crowns >= 10 && crowns <= 60, `${crowns} crowns alive in one frame`);
  for (const mesh of Object.values(meshes)) {
    assert.equal(mesh.material.uniforms.amount!.value, 0.66);
    close(mesh.material.uniforms.fogDensity!.value, 0.95 * 0.012);
  }
  // A caller with another loop duration gets streaks exposed for it.
  const other = new THREE.Scene();
  createTokyoRainField(other, preset.seed, 1080, tints, 6).draw(phase, 0.66, 0.95);
  const [streaks6, rings6, crowns6] = other.children.map((child) => (child as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry);
  const tails = streaks6!.getAttribute('dropTail').array;
  close(tails[1]!, drops[0]!.length * 2, 1e-6);
  let visible = 0;
  createTokyoRain(preset.seed, 6).forEach((drop, i) => {
    const state = getTokyoDropState(drop, phase, 6);
    assert.equal(tails[i * 2], single(state.tailX));
    assert.equal(tails[i * 2 + 1], single(drop.length));
    // Twice the fall speed with the same shutter: the exposure, and so the alpha, are those of the 12 s loop.
    assert.equal(streaks6!.getAttribute('dropAlpha').array[i], single(state.opacity * Math.sqrt(drop.turns * 4 / (115 * drop.length))));
    assert.equal(rings6!.getAttribute('impactRadius').array[i], single(getTokyoImpactState(drop, phase, 6).radius));
    assert.equal(crowns6!.getAttribute('crownAlpha').array[i], single(getTokyoSplashState(drop, phase, 6).opacity));
    if (state.opacity > 0) visible++;
  });
  assert.ok(visible > 1700);
});
