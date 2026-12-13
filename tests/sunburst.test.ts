import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {resolveExport} from '../scripts/export';
import {
  CENTER_X, CENTER_Y, RAY_LENGTH, closesLoop, getClosingSpins, getMaxHalfWidth, getRayField, getSunburstScene, sunburstLoopSchema,
  type SunburstLoopProps,
} from '../src/backgrounds/SunburstLoop';
import {createSeededRandom, randomBetween, TAU} from '../src/loop';
import {getCompositionMetadata, hasTransparentBackground} from '../src/settings';

/** The scene's own seeded wave placement, rebuilt here so the field can be probed directly. */
const getWaveOffset = (props: SunburstLoopProps) => {
  const random = createSeededRandom(props.seed + 137);
  randomBetween(random, 0, 360 / props.rayCount);
  return randomBetween(random, 0, TAU);
};

const FRAMES = [0, 1, 97, 173, 300, 451, 599];

/** Perceived brightness of a #RRGGBB colour, on the same 0–255 scale as its channels. */
const luminance = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
  return 0.299 * red! + 0.587 * green! + 0.114 * blue!;
};
const PRESETS = [
  'sunburst-crimson.json', 'sunburst-sand.json', 'sunburst-ocean.json', 'sunburst-moss.json',
];

test('Sunburst: the defaults describe ten seconds of a red fan', () => {
  const props = sunburstLoopSchema.parse({});
  assert.equal(props.durationSeconds, 10);
  assert.equal(props.seed, 23);
  assert.equal(props.rayCount, 20);
  assert.equal(props.rayWidth, 0.5);
  assert.equal(props.swirl, 0.5);
  assert.equal(props.spin, 2);
  assert.equal(props.coreFade, 0.7);
  assert.equal(props.coreShade, 0.6);
  assert.equal(props.backgroundColor, '#5A0F18');
  assert.deepEqual(props.colors, ['#9E1A26', '#C42A36']);
  assert.deepEqual(getCompositionMetadata(props), {
    width: 1920, height: 1080, fps: 60, durationInFrames: 600,
  });
});

test('Sunburst: the scene keeps the counts and valid visual values throughout the cycle', () => {
  for (const rayCount of [6, 20, 48]) {
    const props = sunburstLoopSchema.parse({rayCount});
    for (const frame of FRAMES) {
      const scene = getSunburstScene(props, frame, 600);
      assert.equal(scene.length, rayCount + 2);
      assert.equal(scene.filter(({kind}) => kind === 'ray').length, rayCount);
      assert.equal(scene.filter(({kind}) => kind === 'shade').length, 1);
      assert.equal(scene.filter(({kind}) => kind === 'core').length, 1);
      for (const item of scene) {
        for (const key of ['angle', 'halfWidth', 'radius', 'opacity', 'variant'] as const) {
          assert.ok(Number.isFinite(item[key]), `${item.kind}.${key}`);
        }
        assert.ok(item.opacity >= 0 && item.opacity <= 1, `${item.kind}: valid opacity`);
        assert.ok(item.radius > 0, `${item.kind}: positive radius`);
        assert.ok(item.variant >= 0 && item.variant < props.colors.length, `${item.kind}: palette colour`);
      }
    }
  }
});

test('Sunburst: the rays never touch and always reach past the corners of the frame', () => {
  // Half the diagonal: a ray shorter than this would leave the corners uncovered.
  const cornerDistance = Math.hypot(CENTER_X, CENTER_Y);
  for (const extreme of [
    {rayCount: 6, rayWidth: 0.8, swirl: 1, spin: 24},
    {rayCount: 20, rayWidth: 0.8, swirl: 1, spin: 0},
    {rayCount: 48, rayWidth: 0.8, swirl: 1, spin: -24},
    {rayCount: 46, rayWidth: 0.15, swirl: 0, spin: 2},
  ]) {
    const props = sunburstLoopSchema.parse({...extreme, seed: 2026});
    const step = 360 / props.rayCount;
    const maxHalfWidth = getMaxHalfWidth(props);
    assert.ok(maxHalfWidth * 2 < step, `${props.rayCount} rays: the gap vanishes`);
    for (const frame of [0, 1, 53, 199, 377, 599]) {
      const rays = getSunburstScene(props, frame, 600).filter(({kind}) => kind === 'ray');
      for (let index = 0; index < rays.length; index++) {
        const ray = rays[index]!;
        const next = rays[(index + 1) % rays.length]!;
        assert.ok(ray.halfWidth > 0 && ray.halfWidth <= maxHalfWidth, `ray ${index}: width within the limit`);
        assert.ok(ray.halfWidth + next.halfWidth < step, `rays ${index} and ${index + 1} touched`);
        // The arc closes the wedge, so the whole outer edge stays at this distance.
        assert.ok(ray.radius > cornerDistance, `ray ${index}: does not reach the corners`);
        assert.equal(ray.radius, RAY_LENGTH);
      }
      // The fan swings as one piece: the step between neighbours never changes.
      for (let index = 1; index < rays.length; index++) {
        assert.ok(Math.abs(rays[index]!.angle - rays[index - 1]!.angle - step) < 1e-9, 'uneven step');
      }
    }
  }
});

test('Sunburst: the fan turns one way only, at a constant speed', () => {
  for (const spin of [4, 2, -2, 24]) {
    const props = sunburstLoopSchema.parse({spin, rayCount: 20});
    const step = 360 / props.rayCount;
    const leadAngle = (frame: number) =>
      getSunburstScene(props, frame, 600).find(({kind}) => kind === 'ray')!.angle;
    const perFrame = leadAngle(1) - leadAngle(0);
    // One whole cycle advances exactly `spin` steps: that is what brings back the same picture.
    assert.ok(Math.abs(perFrame * 600 - spin * step) < 1e-9, `${spin}: advance per cycle`);
    for (let frame = 0; frame < 600; frame += 29) {
      // No stop, no turning back and no speeding up: the same advance at any point of the cycle.
      assert.ok(Math.abs(leadAngle(frame + 1) - leadAngle(frame) - perFrame) < 1e-9, `frame ${frame}`);
      assert.equal(Math.sign(leadAngle(frame + 1) - leadAngle(frame)), Math.sign(spin), `frame ${frame}: side`);
    }
    // And the frame after the last one is the first again.
    assert.deepEqual(getSunburstScene(props, 600, 600), getSunburstScene(props, 0, 600));
  }
  // Still is still: spin zero lets the fan slip to neither side.
  const still = sunburstLoopSchema.parse({spin: 0});
  const angles = (frame: number) =>
    getSunburstScene(still, frame, 600).filter(({kind}) => kind === 'ray').map(({angle}) => angle);
  for (const frame of FRAMES) assert.deepEqual(angles(frame), angles(0));
});

test('Sunburst: at the seam the picture carries on, even with the rays changing places', () => {
  const normalizedStep = 1e-6;
  for (const spin of [4, -2]) {
    for (const seed of [23, -7]) {
      const props = sunburstLoopSchema.parse({spin, seed});
      const waveOffset = getWaveOffset(props);
      // What lasts across the seam is the field: what a place in the frame asks of whoever arrives there.
      for (const angle of [0, 37.5, 180, 359]) {
        const field = (phase: number) => getRayField(props, angle, phase, waveOffset);
        const beginning = field(0);
        const before = field(TAU * (1 - normalizedStep));
        const after = field(TAU * normalizedStep);
        for (const key of ['halfWidth', 'opacity'] as const) {
          const leftVelocity = (beginning[key] - before[key]) / normalizedStep;
          const rightVelocity = (after[key] - beginning[key]) / normalizedStep;
          assert.ok(Math.abs(leftVelocity - rightVelocity) < 0.1 + Math.abs(leftVelocity) * 0.001,
            `${angle}°.${key}: ${leftVelocity} vs ${rightVelocity}`);
        }
      }
      // And the ray that reaches its neighbour's place arrives with that place's shape.
      const last = getSunburstScene(props, 600 * (1 - normalizedStep), 600)
        .filter(({kind}) => kind === 'ray');
      const first = getSunburstScene(props, 0, 600).filter(({kind}) => kind === 'ray');
      for (let index = 0; index < first.length; index++) {
        const arriving = last[index]!;
        const leaving = first[(index + spin + first.length * 2) % first.length]!;
        assert.ok(Math.abs(arriving.halfWidth - leaving.halfWidth) < 1e-3, `ray ${index}: width at the seam`);
        assert.ok(Math.abs(arriving.opacity - leaving.opacity) < 1e-3, `ray ${index}: opacity at the seam`);
      }
    }
  }
});

test('Sunburst: with the motion controls at zero the scene keeps advancing', () => {
  const frozen = sunburstLoopSchema.parse({swirl: 0, spin: 0, coreShade: 0});
  assert.notDeepEqual(getSunburstScene(frozen, 0, 600), getSunburstScene(frozen, 599, 600));
  for (const frame of FRAMES) {
    for (const item of getSunburstScene(frozen, frame, 600)) {
      assert.ok(item.radius > 0 && item.opacity >= 0 && item.opacity <= 1);
      if (item.kind !== 'ray') assert.equal(item.opacity, 0, 'coreShade zero must remove the core shade');
    }
  }
});

test('Sunburst: computing frames changes neither the parameters nor earlier results', () => {
  const props = sunburstLoopSchema.parse({seed: -2026, rayCount: 34});
  const originalProps = structuredClone(props);
  const firstScene = getSunburstScene(props, 173, 600);
  const originalScene = structuredClone(firstScene);
  getSunburstScene(props, 451, 600);
  getSunburstScene(sunburstLoopSchema.parse({seed: 19}), 173, 600);
  assert.deepEqual(props, originalProps);
  assert.deepEqual(firstScene, originalScene);
  assert.deepEqual(getSunburstScene(props, 173, 600), originalScene);
});

test('Sunburst: the four colour variants share the schema and change only the palette', () => {
  const variations = PRESETS.map((filename) => {
    const raw: unknown = JSON.parse(readFileSync(new URL(`../presets/${filename}`, import.meta.url), 'utf8'));
    return {filename, props: sunburstLoopSchema.strict().parse(raw)};
  });
  const palettes = new Set<string>();
  for (const {filename, props} of variations) {
    assert.ok(props.colors.length >= 2, `${filename}: palette with at least two colours`);
    palettes.add(`${props.backgroundColor}|${props.colors.join(',')}`);
    // Two tones of one family: the ray separates from the gap without cutting it.
    for (const color of props.colors) {
      const distance = Math.abs(luminance(color) - luminance(props.backgroundColor));
      assert.ok(distance >= 15, `${filename}: ${color} vanishes into the background`);
      assert.ok(distance <= 70, `${filename}: ${color} contrasts too much with the background`);
    }
    for (const frame of FRAMES) {
      const scene = getSunburstScene(props, frame, 600);
      assert.equal(scene.length, props.rayCount + 2, filename);
      assert.ok(scene.every(({opacity, radius}) => opacity >= 0 && opacity <= 1 && radius > 0), filename);
    }
  }
  assert.equal(palettes.size, PRESETS.length, 'the variants must have different palettes');
});

test('Sunburst: the export keeps the alpha rule and the duration it shares with the preview', () => {
  for (const format of ['mp4', 'webm', 'gif'] as const) {
    for (const transparent of [false, true]) {
      const resolved = resolveExport({compositionId: 'SunburstLoop', format, props: {transparent}});
      const metadata = getCompositionMetadata(resolved.props);
      assert.equal(resolved.props.backgroundColor, '#5A0F18');
      assert.equal(resolved.props.durationSeconds, 10);
      assert.equal(metadata.durationInFrames, format === 'gif' ? 500 : 600);
      assert.equal(hasTransparentBackground(resolved.props), format === 'webm' && transparent);
    }
  }
});

/**
 * The picture a fan shows at one instant: for each place around the ring, the colour and the
 * shape of the ray standing there. The frame just before the seam stands in for "frame N",
 * which the loop wraps back to 0.
 */
const pictureAt = (props: SunburstLoopProps, frame: number) =>
  getSunburstScene(props, frame, 600)
    .filter(({kind}) => kind === 'ray')
    .map(({angle, variant, halfWidth, opacity}) => ({angle: ((angle % 360) + 360) % 360, variant, halfWidth, opacity}))
    .sort((a, b) => a.angle - b.angle);

const picturesMatch = (props: SunburstLoopProps) => {
  const start = pictureAt(props, 0);
  const end = pictureAt(props, 600 * (1 - 1e-9));
  return start.every((place, index) => {
    const other = end[index]!;
    const gap = Math.abs(place.angle - other.angle);
    return Math.min(gap, 360 - gap) < 1e-4 && place.variant === other.variant
      && Math.abs(place.halfWidth - other.halfWidth) < 1e-4 && Math.abs(place.opacity - other.opacity) < 1e-4;
  });
};

const PALETTE = ['#111111', '#222222', '#333333', '#444444', '#555555'];

test('Sunburst: the seam closes exactly when the schema rule says it does', () => {
  // The seam of the picture, measured on the scene, agrees with the rule the schema enforces.
  for (const colorCount of [2, 3, 4, 5]) {
    for (const rayCount of [6, 7, 12, 15, 20, 21, 24, 30, 46, 48]) {
      for (const spin of [-24, -7, -6, -4, -3, -2, 0, 1, 2, 3, 4, 5, 6, 7, 12, 15, 20, 24]) {
        const input = {colors: PALETTE.slice(0, colorCount), rayCount, spin};
        const parsed = sunburstLoopSchema.safeParse(input);
        // Spin zero always parses; the scene is then driven with the spin under test.
        const closes = picturesMatch({...sunburstLoopSchema.parse({colors: input.colors, rayCount, spin: 0}), spin});
        assert.equal(closesLoop(input), closes, `${colorCount} colours, ${rayCount} rays, spin ${spin}: rule vs picture`);
        assert.equal(parsed.success, closes, `${colorCount} colours, ${rayCount} rays, spin ${spin}: schema vs picture`);
      }
    }
  }
});

test('Sunburst: the schema refuses a spin that does not close the loop and names the nearest valid values', () => {
  // The old default: 3 steps over 2 colours swaps the colours of every ray at the seam.
  const refused = sunburstLoopSchema.safeParse({spin: 3});
  assert.equal(refused.success, false);
  const issue = refused.error!.issues[0]!;
  assert.deepEqual(issue.path, ['spin']);
  assert.match(issue.message, /loop would not close/);
  assert.match(issue.message, /Use spin 2 or 4/);
  assert.deepEqual(getClosingSpins({colors: PALETTE.slice(0, 2), rayCount: 20, spin: 3}), [2, 4]);
  // Three colours: the nearest multiples of three, and the ray count that would keep spin 3.
  const three = sunburstLoopSchema.safeParse({colors: PALETTE.slice(0, 3), rayCount: 20, spin: 3});
  assert.equal(three.success, false);
  assert.match(three.error!.issues[0]!.message, /Use spin 0, or rayCount 21 to keep spin 3/);
  // A ray count off the palette refuses every spin but the whole turns, and says so.
  assert.deepEqual(getClosingSpins({colors: PALETTE.slice(0, 2), rayCount: 21, spin: 3}), [0]);
  // The refusal never rewrites the input.
  const input = {spin: 3};
  sunburstLoopSchema.safeParse(input);
  assert.deepEqual(input, {spin: 3});
});

test('Sunburst: a spin that closes the loop is accepted, whole turns of the ring included', () => {
  for (const input of [
    {spin: 2}, {spin: -4}, {spin: 0}, {spin: 24},
    {colors: PALETTE.slice(0, 3), rayCount: 24, spin: 3},
    {colors: PALETTE.slice(0, 5), rayCount: 30, spin: 5},
    {rayCount: 7, spin: 7},
  ]) {
    assert.equal(sunburstLoopSchema.safeParse(input).success, true, JSON.stringify(input));
  }
});
