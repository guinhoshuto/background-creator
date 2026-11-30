import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tokyoPuddleMask, tokyoSurfaceNoise, wetRoadShader} from '../src/backgrounds/tokyo/effects';
import {
  glslFloat,
  REFLECTION_TAPS,
  ROAD_GRAIN,
  ROAD_RIPPLES,
  tokyoReflectionKernel,
  tokyoReflectionReach,
  tokyoReflectionStep,
  tokyoReflectionTaps,
  tokyoReflectionTargetSize,
  tokyoRippleFade,
  tokyoRoadFresnel,
  tokyoRoadFresnelGain,
  tokyoRoadRipple,
  tokyoRoadRoughness,
} from '../src/backgrounds/tokyo/road';

const TAU = Math.PI * 2;
const FRAME_WIDTH = 1920;
const FRAME_HEIGHT = 1080;
// Measured on the preset's camera (5 m up, at z = 19): a road point `d` metres deep sits about
// 5590 / d pixels under the horizon at 1080p (410 px at z = 5, 195 px at z = -10).
const HORIZON_PX_METRES = 5590;
const NEAREST_ROAD_DEPTH = 12.5;
const shader = wetRoadShader.fragmentShader;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

test('Tokyo road is rough when dry and a near mirror under standing water', () => {
  assert.equal(tokyoRoadRoughness(0), 1);
  assert.ok(tokyoRoadRoughness(1) > 0 && tokyoRoadRoughness(1) <= 0.1 + 1e-12, 'a puddle keeps the reflected lettering readable');
  for (let step = 0; step < 10; step++) {
    assert.ok(tokyoRoadRoughness((step + 1) / 10) < tokyoRoadRoughness(step / 10), `water smooths the road at ${step}`);
  }
  assert.equal(tokyoRoadRoughness(-1), 1);
  assert.equal(tokyoRoadRoughness(2), tokyoRoadRoughness(1));
});

test('Tokyo reflection samples form a normalized gaussian streak that leans toward the viewer', () => {
  const kernel = tokyoReflectionKernel();
  assert.equal(kernel.length, 11);
  assert.equal(REFLECTION_TAPS, kernel.length);
  assert.ok(Math.abs(sum(kernel.map(({weight}) => weight)) - 1) < 1e-12, 'weights keep the energy');
  for (let index = 1; index < kernel.length; index++) {
    assert.ok(Math.abs(kernel[index]!.t - kernel[index - 1]!.t - tokyoReflectionStep()) < 1e-12, 'even spacing');
  }
  assert.ok(Math.abs(kernel[0]!.t + 0.35) < 1e-12, 'a short tail away from the viewer');
  assert.ok(Math.abs(kernel.at(-1)!.t - 1) < 1e-12, 'the full reach toward the viewer');
  const peak = kernel.reduce((best, tap) => (tap.weight > best.weight ? tap : best));
  assert.ok(Math.abs(peak.t) <= tokyoReflectionStep() / 2, 'the mirror point stays the brightest');
  for (const {t, weight} of kernel) {
    const expected = Math.exp(-2.5 * (t * t - kernel[0]!.t * kernel[0]!.t));
    assert.ok(Math.abs(weight / kernel[0]!.weight - expected) < 1e-9, `gaussian weight at ${t}`);
  }
  const lean = sum(kernel.map(({t, weight}) => t * weight));
  assert.ok(lean > 0.1 && lean < 0.5, `lean ${lean}`);
});

test('Tokyo reflection streak is vertical, follows the roughness and shrinks with distance', () => {
  const kernel = tokyoReflectionKernel();
  const dry = tokyoReflectionTaps(1, NEAREST_ROAD_DEPTH);
  assert.deepEqual(dry.map(({weight}) => weight), kernel.map(({weight}) => weight));
  for (const tap of dry) assert.equal(Math.abs(tap.x), 0, 'no sideways sample: that was the zigzag');
  const up = (roughness: number, depth: number) => Math.max(...tokyoReflectionTaps(roughness, depth).map(({y}) => y)) * FRAME_HEIGHT;
  const down = (roughness: number, depth: number) => -Math.min(...tokyoReflectionTaps(roughness, depth).map(({y}) => y)) * FRAME_HEIGHT;
  assert.ok(up(1, NEAREST_ROAD_DEPTH) > 40 && up(1, NEAREST_ROAD_DEPTH) < 60, `dry reach ${up(1, NEAREST_ROAD_DEPTH)} px`);
  assert.ok(up(0.1, NEAREST_ROAD_DEPTH) > 3 && up(0.1, NEAREST_ROAD_DEPTH) < 7, `puddle reach ${up(0.1, NEAREST_ROAD_DEPTH)} px`);
  assert.ok(down(1, NEAREST_ROAD_DEPTH) > 5 && up(1, NEAREST_ROAD_DEPTH) > down(1, NEAREST_ROAD_DEPTH) * 2, 'samples higher on the screen pull the light toward the viewer');
  assert.ok(up(0.2, 20) < up(0.5, 20) && up(0.5, 20) < up(1, 20));

  assert.equal(tokyoReflectionReach(1, 7), tokyoReflectionReach(1, 14));
  assert.ok(Math.abs(tokyoReflectionReach(1, 28) / tokyoReflectionReach(1, 14) - 0.5) < 1e-12, 'perspective halves the streak at twice the depth');
  for (let depth = NEAREST_ROAD_DEPTH; depth <= 300; depth += 2.5) {
    assert.ok(up(1, depth) < 0.15 * HORIZON_PX_METRES / depth, `the streak never reaches the horizon at ${depth} m`);
  }

  // The per-pixel jitter slides every sample by half a gap; the bilinear texels of the half-size mirror
  // (two texels, four pixels of the frame) cover the rest, so the longest streak leaves no band.
  const low = tokyoReflectionTaps(1, NEAREST_ROAD_DEPTH, 0);
  const high = tokyoReflectionTaps(1, NEAREST_ROAD_DEPTH, 1);
  const centred = tokyoReflectionTaps(1, NEAREST_ROAD_DEPTH);
  const gap = tokyoReflectionStep() * tokyoReflectionReach(1, NEAREST_ROAD_DEPTH);
  for (let index = 0; index < kernel.length; index++) {
    assert.ok(Math.abs(centred[index]!.y - kernel[index]!.t * tokyoReflectionReach(1, NEAREST_ROAD_DEPTH)) < 1e-12);
    assert.ok(Math.abs(high[index]!.y - low[index]!.y - gap * 0.5) < 1e-12, 'jitter spans half a gap');
    assert.ok(Math.abs(high[index]!.y + low[index]!.y - centred[index]!.y * 2) < 1e-12, 'jitter is centred on the sample');
    if (index > 0) assert.ok((low[index]!.y - high[index - 1]!.y) * FRAME_HEIGHT <= 4, 'the gap left open fits two mirror texels');
  }
});

test('Tokyo puddle ripples are whole loop harmonics that cross in different directions', () => {
  assert.equal(ROAD_RIPPLES.length, 3);
  for (const {direction, frequency, turns, amplitude} of ROAD_RIPPLES) {
    assert.ok(Number.isInteger(turns) && Math.abs(turns) >= 1, `whole cycles per loop: ${turns}`);
    assert.ok(Math.abs(Math.hypot(...direction) - 1) < 1e-9, 'unit direction');
    const wavelength = TAU / frequency;
    assert.ok(wavelength > 0.3 && wavelength < 1.2, `wavelength ${wavelength} m`);
    assert.ok(amplitude * FRAME_HEIGHT > 0.8 && amplitude * FRAME_HEIGHT < 2.5, `amplitude ${amplitude * FRAME_HEIGHT} px`);
  }
  for (let a = 0; a < ROAD_RIPPLES.length; a++) {
    for (let b = a + 1; b < ROAD_RIPPLES.length; b++) {
      const dot = ROAD_RIPPLES[a]!.direction[0] * ROAD_RIPPLES[b]!.direction[0] + ROAD_RIPPLES[a]!.direction[1] * ROAD_RIPPLES[b]!.direction[1];
      assert.ok(Math.abs(dot) <= 0.85, `ripples ${a} and ${b} are not one coherent wave`);
    }
  }
});

test('Tokyo puddle ripples repeat every loop, keep their speed across the seam and stay on the water', () => {
  for (const [x, z] of [[1.7, -3.2], [-4.4, 6.1], [0.3, -41]] as const) {
    const at = (phase: number, pool = 1, metresPerPixel = 0.01, depth = NEAREST_ROAD_DEPTH) => tokyoRoadRipple({x, z, phase, pool, metresPerPixel, depth});
    for (const phase of [0, 0.4, 2.9]) {
      for (const axis of [0, 1] as const) assert.ok(Math.abs(at(phase + TAU)[axis] - at(phase)[axis]) < 1e-12, 'repeats after one loop');
    }
    const step = 0.000001;
    const [before, start, after, end] = [at(TAU - step), at(0), at(step), at(TAU)];
    for (const axis of [0, 1] as const) {
      assert.ok(Math.abs(end[axis] - start[axis]) < 1e-12, 'position seam');
      assert.ok(Math.abs((end[axis] - before[axis]) - (after[axis] - start[axis])) < 1e-12, 'speed seam');
    }
    assert.ok(Math.hypot(at(1)[0] - at(0)[0], at(1)[1] - at(0)[1]) > 0.00005, 'the water moves');
    assert.equal(Math.hypot(...at(1, 0)), 0, 'dry asphalt carries no ripple');
    for (const axis of [0, 1] as const) assert.ok(Math.abs(at(1, 0.5)[axis] - at(1)[axis] / 2) < 1e-15);
    assert.equal(Math.hypot(...at(1, 1, 10)), 0, 'a ripple smaller than the pixel is gone');
    assert.equal(Math.abs(at(1)[0]), 0, 'a ripple never pushes the image sideways: that drew the sawtooth');
    assert.ok(Math.abs(at(1, 1, 0.01, 28)[1] - at(1)[1] / 2) < 1e-15, 'ripples shrink with perspective like the streak');
    assert.equal(at(1, 1, 0.01, 7)[1], at(1)[1]);
  }
  let widest = 0;
  for (let index = 0; index < 400; index++) {
    const [u, v] = tokyoRoadRipple({x: index * 0.137, z: index * -0.211, phase: index * 0.61, pool: 1, metresPerPixel: 0.01, depth: NEAREST_ROAD_DEPTH});
    widest = Math.max(widest, Math.hypot(u * FRAME_WIDTH, v * FRAME_HEIGHT));
  }
  assert.ok(widest > 1.5 && widest < 5, `largest shift ${widest} px`);
});

test('Tokyo puddle ripples add up to the sums worked out by hand', () => {
  const near = {pool: 1, metresPerPixel: 0.01, depth: NEAREST_ROAD_DEPTH};
  const along = (point: {x: number; z: number; phase: number; pool: number; metresPerPixel: number; depth: number}, expected: number, message: string) => {
    const [sideways, shift] = tokyoRoadRipple(point);
    assert.equal(Math.abs(sideways), 0, message);
    assert.ok(Math.abs(shift - expected) < 1e-12, `${message}: ${shift} against ${expected}`);
  };
  // At the origin only the loop phase is left: 4, -3 and 2 turns, each added to its wave.
  along({x: 0, z: 0, phase: 0.1, ...near}, Math.sin(0.4) * 0.0016 + Math.sin(-0.3) * 0.0011 + Math.sin(0.2) * 0.0013, 'phase times turns');
  // One metre along x reads the first component of every direction, one metre along z the second.
  along({x: 1, z: 0, phase: 0, ...near}, Math.sin(0.28 * 9) * 0.0016 + Math.sin(-0.6 * 13) * 0.0011 + Math.sin(0.96 * 6) * 0.0013, 'x follows direction[0]');
  along({x: 0, z: 1, phase: 0, ...near}, Math.sin(0.96 * 9) * 0.0016 + Math.sin(0.8 * 13) * 0.0011 + Math.sin(-0.28 * 6) * 0.0013, 'z follows direction[1]');
  // Each ripple fades by its own period. At 0.12 m per pixel the 6 rad/m ripple spans 8.7 px and is whole;
  // the 9 rad/m one spans 5.8 px (smoothstep at 0.225059: 0.870844 left) and the 13 rad/m one 4 px
  // (smoothstep at 0.591752: 0.363917 left).
  along(
    {x: 0, z: 0, phase: 0.1, pool: 1, metresPerPixel: 0.12, depth: NEAREST_ROAD_DEPTH},
    Math.sin(0.4) * 0.0016 * 0.8708442800687783 + Math.sin(-0.3) * 0.0011 * 0.36391650548236243 + Math.sin(0.2) * 0.0013,
    'each ripple fades by its own frequency',
  );
  // At 0.35 m per pixel even the longest ripple (6 rad/m) spans under three pixels.
  assert.equal(Math.hypot(...tokyoRoadRipple({x: 0, z: 0, phase: 0.1, pool: 1, metresPerPixel: 0.35, depth: NEAREST_ROAD_DEPTH})), 0);
});

test('Tokyo ripples fade out before their period falls under three pixels', () => {
  assert.equal(tokyoRippleFade(TAU / 12), 1);
  assert.equal(tokyoRippleFade(TAU / 8), 1);
  assert.equal(tokyoRippleFade(TAU / 3), 0);
  assert.equal(tokyoRippleFade(TAU / 2), 0);
  const half = tokyoRippleFade(TAU / 5);
  assert.ok(half > 0.2 && half < 0.8, `fade at five pixels: ${half}`);
  for (let period = 12; period > 2; period -= 0.5) {
    assert.ok(tokyoRippleFade(TAU / (period - 0.5)) <= tokyoRippleFade(TAU / period), `fade at ${period} px`);
  }
});

test('Tokyo wet road mirrors more at grazing angles, following Schlick', () => {
  assert.ok(Math.abs(tokyoRoadFresnel(1) - 0.04) < 1e-12, 'water seen from above');
  assert.equal(tokyoRoadFresnel(0), 1);
  assert.ok(Math.abs(tokyoRoadFresnel(0.5) - (0.04 + 0.96 / 32)) < 1e-12, 'fifth power');
  assert.equal(tokyoRoadFresnel(-0.2), 1);
  assert.ok(Math.abs(tokyoRoadFresnel(1.3) - 0.04) < 1e-12);
  for (let cosine = 0; cosine < 1; cosine += 0.05) {
    assert.ok(tokyoRoadFresnel(cosine + 0.05) < tokyoRoadFresnel(cosine), `fresnel falls at ${cosine}`);
  }
  assert.ok(Math.abs(tokyoRoadFresnelGain(0) - 1.6) < 1e-12);
  assert.ok(tokyoRoadFresnelGain(1) >= 1 && tokyoRoadFresnelGain(1) < 1.05);
  const cosineAt = (distance: number) => 5 / Math.hypot(5, distance);
  assert.ok(tokyoRoadFresnelGain(cosineAt(60)) > tokyoRoadFresnelGain(cosineAt(13)) + 0.2, 'the far road mirrors more than the road at the camera');
});

test('Tokyo mirror pass renders at half the frame per side', () => {
  assert.deepEqual(tokyoReflectionTargetSize(1920, 1080), {width: 960, height: 540});
  assert.deepEqual(tokyoReflectionTargetSize(1280, 720), {width: 640, height: 360});
  assert.deepEqual(tokyoReflectionTargetSize(1, 1), {width: 1, height: 1});
  const scene = readFileSync(new URL('../src/backgrounds/tokyo/scene.ts', import.meta.url), 'utf8');
  assert.ok(scene.includes('const mirror = tokyoReflectionTargetSize(width, height);'));
  assert.ok(scene.includes('textureWidth: mirror.width, textureHeight: mirror.height, clipBias: 0.003, multisample: 4,'));
});

test('Tokyo asphalt grain turns every octave off the noise lattice and leaves the puddles alone', () => {
  const [cosine, sine] = ROAD_GRAIN.turn;
  assert.ok(Math.abs(cosine * cosine + sine * sine - 1) < 1e-12, 'a pure rotation keeps the grain scale');
  const degrees = Math.atan2(sine, cosine) * 180 / Math.PI;
  for (const octave of [1, 2, 3]) {
    const offAxis = (degrees * octave) % 90;
    assert.ok(offAxis >= 15 && offAxis <= 75, `octave ${octave} sits ${offAxis} degrees off the lattice`);
  }
  assert.ok(ROAD_GRAIN.warpAmplitude >= 0.5 && ROAD_GRAIN.warpAmplitude <= 1.5, 'the bend spans about one patch');
  assert.ok(ROAD_GRAIN.warpFrequency >= 0.2 && ROAD_GRAIN.warpFrequency <= 1, 'the bend is wider than a patch');
  for (const line of [
    'mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);',
    'vec2 a = turn * p, b = turn * a, c = turn * b;',
    'return tokyoNoise(a) * 0.57 + tokyoNoise(b * 2.07 + 31.2) * 0.28',
    '+ tokyoNoise(c * 4.13 + 73.1) * 0.15;',
    'vec2 bend = vec2(tokyoNoise(p * 0.45 + 17.3), tokyoNoise(p * 0.45 + 51.9)) - 0.5;',
    'return p + bend * 0.9;',
    'vec2 worn = tokyoAsphaltWarp(p);',
    'float patches = tokyoAsphaltFbm(worn * 1.4);',
    'float fracture = 1.0 - smoothstep(0.013, 0.045, abs(tokyoAsphaltFbm(worn * 2.1) - 0.48));',
    'float pool = tokyoPuddle(p);',
  ]) assert.ok(shader.includes(line), line);
  // Rain impacts read the same mask: standing water stays where it was.
  assert.equal(tokyoPuddleMask.trim(), 'float tokyoPuddle(vec2 p) {\n  return smoothstep(0.35, 0.68, tokyoFbm(p * vec2(0.8, 0.38)));\n}');
  assert.ok(tokyoSurfaceNoise.includes('float tokyoFbm(vec2 p) {\n  return tokyoNoise(p) * 0.57 + tokyoNoise(p * 2.07 + 31.2) * 0.28\n    + tokyoNoise(p * 4.13 + 73.1) * 0.15;\n}'));
});

test('Tokyo road shader is assembled from the tested sums', () => {
  assert.equal(glslFloat(1), '1.0');
  assert.equal(glslFloat(-3), '-3.0');
  assert.equal(glslFloat(0.00035), '0.00035');
  assert.equal(glslFloat(TAU / 3), '2.094395');
  assert.equal(glslFloat(1e-9), '0.0');
  for (const line of [
    'float rough = mix(1.0, 0.1, pool);',
    'float nearness = min(1.0, 14.0 / reflectionUv.w);',
    'float reach = 0.045 * rough * nearness;',
    'vec2 along = vec2(0.0, 1.0) * reach;',
    'float jitter = (tokyoRandom(gl_FragCoord.xy) - 0.5) * 0.0675;',
    'vec3 reflection = vec3(0.0);',
    'float swell = 0.0;',
    'float wave0 = dot(p, vec2(0.28, 0.96)) * 9.0;',
    'swell += sin(wave0 + phase * 4.0) * 0.0016 * (1.0 - smoothstep(0.785398, 2.094395, fwidth(wave0)));',
    'float wave1 = dot(p, vec2(-0.6, 0.8)) * 13.0;',
    'swell += sin(wave1 + phase * -3.0) * 0.0011 * (1.0 - smoothstep(0.785398, 2.094395, fwidth(wave1)));',
    'float wave2 = dot(p, vec2(0.96, -0.28)) * 6.0;',
    'swell += sin(wave2 + phase * 2.0) * 0.0013 * (1.0 - smoothstep(0.785398, 2.094395, fwidth(wave2)));',
    'uv += vec2(0.0, 1.0) * (swell * pool * nearness);',
    'float wetness = mix(0.44, 0.14 + pool * 0.53, weathering);',
    'float facing = clamp(normalize(cameraPosition - worldPosition).y, 0.0, 1.0);',
    'float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);',
    'wetness = min(wetness * mix(1.0, 1.6, fresnel), 1.0);',
    'gl_FragColor = vec4(mix(asphalt, reflection, wetness), 1.0);',
  ]) assert.ok(shader.includes(line), line);
  assert.ok(shader.indexOf('float pool = tokyoPuddle(p);') < shader.indexOf('float wave0'), 'the puddle gates the ripples');
  assert.ok(shader.indexOf('uv += vec2(0.0, 1.0) * (swell') < shader.indexOf('vec3 reflection = vec3(0.0);'), 'ripples move the samples');
  assert.ok(shader.indexOf('float wetness = mix(') < shader.indexOf('float facing'), 'Fresnel lifts the mixed wetness');

  const taps = [...shader.matchAll(/reflection \+= texture2D\(tDiffuse, clamp\(uv \+ along \* \((-?\d+\.\d+) \+ jitter\), 0\.001, 0\.999\)\)\.rgb \* (\d+\.\d+);/g)];
  assert.equal(taps.length, 11);
  assert.equal(shader.split('texture2D(tDiffuse').length - 1, 11, 'every sample is a clamped tap of the kernel');
  assert.equal(taps[0]![1], '-0.35');
  assert.equal(taps.at(-1)![1], '1.0');
  assert.ok(Math.abs(sum(taps.map((tap) => Number(tap[2]))) - 1) < 0.00001);
  const kernel = tokyoReflectionKernel();
  taps.forEach((tap, index) => {
    assert.ok(Math.abs(Number(tap[1]) - kernel[index]!.t) < 0.000001);
    assert.ok(Math.abs(Number(tap[2]) - kernel[index]!.weight) < 0.000001);
  });
  // The earlier coherent sine and its three diagonal samples are gone.
  for (const gone of ['ripple * 0.0008', 'vec2(0.001, 0.0028)', 'uv + blur']) assert.ok(!shader.includes(gone), gone);
});
