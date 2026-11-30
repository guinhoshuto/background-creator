import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSeededRandom, TAU} from '../src/loop';
import {
  createTokyoSignLife, createTokyoSteam, getTokyoCableSway, getTokyoLanternSway, getTokyoSignLevel, getTokyoSteamState,
  TOKYO_CABLE_VERTEX, TOKYO_SIGN_LIFE, TOKYO_STEAM, tokyoCableBundle, tokyoCableWeight, tokyoLanternTurns, tokyoSignFrameIndex, type TokyoSignFinish,
} from '../src/backgrounds/tokyo/motion';
import {tokyoSignFinish} from '../src/backgrounds/tokyo/signs';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
/** The loop seam: the value returns, and position and speed are continuous from the last instant to the first. */
const seam = (value: (phase: number) => number, label: string) => {
  const step = 0.000001;
  const before = value(TAU - step);
  const start = value(0);
  const after = value(step);
  near(value(TAU), start, 1e-9);
  assert.ok(Math.abs(before - start) < 0.0001, `${label}: position seam`);
  assert.ok(Math.abs((start - before) - (after - start)) < 1e-9, `${label}: speed seam`);
};

// Depth and finish of real street signs (the four nearby tubes, a lightbox beside one, far tubes, lit boards),
// plus two tubes on either side of the 30 m limit.
const SIGNS: {z: number; finish: TokyoSignFinish}[] = [
  {z: 4.648, finish: 'neon'}, {z: 1.398, finish: 'neon'}, {z: 1.398, finish: 'lightbox'}, {z: -22.932, finish: 'neon'},
  {z: -25.902, finish: 'neon'}, {z: -29, finish: 'neon'}, {z: -31, finish: 'neon'}, {z: -39.082, finish: 'neon'},
  {z: 4.648, finish: 'paint'}, {z: -22.652, finish: 'tiles'}, {z: -9.782, finish: 'wayfinding'}, {z: -22.932, finish: 'lightbox'},
];
const NEAR_TUBES = [0, 1, 3, 4, 5];
// Tube 0 is the nearest to the camera, the largest on screen: it only breathes.
const FAILING_TUBES = [1, 3, 4, 5];
const LIT = [0, 1, 2, 3, 4, 5, 6, 7, 11];
const SEEDS = Array.from({length: 40}, (_, index) => 2089 + index * 17);

test('Tokyo sign life is seeded: lit signs breathe and two or three nearby tubes fail away from the seam', () => {
  assert.deepEqual(createTokyoSignLife(SIGNS, 2089), createTokyoSignLife(SIGNS, 2089));
  assert.notDeepEqual(createTokyoSignLife(SIGNS, 2089), createTokyoSignLife(SIGNS, 2090));
  const depths: number[] = [];
  const seconds: number[] = [];
  const lows: number[] = [];
  const turns = new Set<number>();
  const counts = new Set<number>();
  const failed = new Set<number>();
  const failingCounts = new Set<number>();
  const phases: number[] = [];
  // Where a burst starts inside its own share of the window: 0 at its start, 1 at its end.
  const slotShares: number[] = [];
  // Steps after the first of every burst, and the bursts that stutter: lit steps among the failed ones.
  const later: boolean[] = [];
  let bursts = 0;
  let stuttering = 0;
  for (const seed of SEEDS) {
    const life = createTokyoSignLife(SIGNS, seed);
    assert.equal(life.length, SIGNS.length);
    const failing = life.flatMap((item, index) => item.bursts.length > 0 ? [index] : []);
    // Three nearby tubes are drawn; a draw that lands on the nearest one is spent, and no other sign takes its place.
    assert.ok(failing.length === 2 || failing.length === 3, 'two or three signs fail');
    failingCounts.add(failing.length);
    assert.equal(life[0]!.bursts.length, 0, 'the nearest tube never fails');
    for (const index of failing) {
      assert.ok(NEAR_TUBES.includes(index), `sign ${index} is not a nearby tube`);
      failed.add(index);
    }
    life.forEach((item, index) => {
      if (LIT.includes(index)) {
        assert.ok(item.depth >= 0.08 && item.depth <= 0.2, 'breathing depth');
        depths.push(item.depth);
        phases.push(item.phase);
      } else assert.equal(item.depth, 0, 'a board that gives off no light holds its level');
      assert.ok(Number.isInteger(item.turns) && item.turns >= 2 && item.turns <= 5, 'whole turns');
      turns.add(item.turns);
      counts.add(item.bursts.length);
      item.bursts.forEach((burst, order) => {
        const share = (burst.start - 0.08) / (0.8 / item.bursts.length) - order;
        assert.ok(share >= -1e-9 && share < 1, 'a burst starts inside its own share of the window');
        slotShares.push(share);
      });
      for (const burst of item.bursts) {
        assert.ok(burst.start >= 0.08 && burst.start < 0.88, 'burst start');
        assert.ok(burst.start + burst.length <= 0.93 + 1e-9, 'a burst ends before the seam');
        assert.ok(Math.abs(burst.steps.length - burst.length * 12 * 24) <= 0.5, '24 steps a second');
        assert.equal(burst.steps[0], true, 'the first step fails');
        later.push(...burst.steps.slice(1));
        bursts++;
        if (burst.steps.includes(false)) stuttering++;
        seconds.push(burst.length * 12);
        lows.push(burst.low);
      }
    });
  }
  assert.deepEqual([...turns].sort(), [2, 3, 4, 5]);
  assert.deepEqual([...counts].sort(), [0, 1, 2]);
  assert.deepEqual([...failed].sort((a, b) => a - b), FAILING_TUBES);
  assert.deepEqual([...failingCounts].sort(), [2, 3]);
  assert.equal(TOKYO_SIGN_LIFE.steadyNearest, 1, 'one tube, the nearest, is held steady');
  // Every lit sign breathes from its own seeded phase, anywhere in the turn.
  assert.ok(Math.min(...phases) >= 0 && Math.min(...phases) < 0.3 && Math.max(...phases) > TAU - 0.3 && Math.max(...phases) < TAU, 'breathing phase spread');
  // The lightbox never fails, so only its breathing can tell two seeds apart.
  assert.notDeepEqual(createTokyoSignLife(SIGNS, 2089)[2], createTokyoSignLife(SIGNS, 2090)[2]);
  // Bursts start anywhere in their share of the window, so two signs rarely fail in the same instant.
  assert.ok(Math.min(...slotShares) < 0.1 && Math.max(...slotShares) > 0.9, 'burst starts are scattered inside their share');
  const failShare = later.filter(Boolean).length / later.length;
  assert.ok(later.length > 1000 && failShare > 0.44 && failShare < 0.56, `half of the later steps fail, got ${failShare}`);
  assert.ok(stuttering / bursts > 0.9, 'a burst stutters, it does not hold the sign dark');
  assert.ok(Math.min(...depths) < 0.09 && Math.max(...depths) > 0.19, 'breathing depth spread');
  assert.ok(Math.min(...seconds) >= 0.3 - 1e-9 && Math.min(...seconds) < 0.35, 'shortest burst');
  assert.ok(Math.max(...seconds) > 0.55 && Math.max(...seconds) <= 0.6 + 1e-9, 'longest burst');
  assert.ok(Math.min(...lows) >= 0.15 && Math.min(...lows) < 0.18, 'deepest failure');
  assert.ok(Math.max(...lows) > 0.37 && Math.max(...lows) <= 0.4, 'shallowest failure');
  // A 3 s loop: a burst still takes at most a twentieth of it and stays clear of the seam.
  for (const seed of SEEDS) {
    for (const item of createTokyoSignLife(SIGNS, seed, 3)) {
      for (const burst of item.bursts) {
        assert.ok(burst.length <= 0.05 + 1e-12, 'burst share of a short loop');
        assert.ok(burst.start + burst.length <= 0.93 + 1e-9, 'short loop seam');
      }
    }
  }
});

// The four nearby tubes of the street at their place in the sign list (public/tokyo/organic/tokyo-signs.json):
// 23 the blade nearest to the camera, 25 a blade high beside it, 32 a wide board and 33 a blade further down.
const STREET: {z: number; finish: TokyoSignFinish}[] = Array.from({length: 46}, () => ({z: -60, finish: 'paint'}));
// The painted board at the depth of the nearest tube comes before it in the list: the steady sign is picked among
// the nearby tubes, never among every sign.
STREET[0] = {z: 4.648, finish: 'paint'};
STREET[23] = {z: 4.648, finish: 'neon'};
STREET[25] = {z: 1.398, finish: 'neon'};
STREET[32] = {z: -22.932, finish: 'neon'};
STREET[33] = {z: -25.902, finish: 'neon'};

test('Tokyo nearest tube sign only breathes on the preset seed, and the two further down the street keep their bursts', () => {
  const life = createTokyoSignLife(STREET, 2089);
  // The draw of this seed is 23, 32 and 33, as it was while the nearest still failed: no other sign takes its turn.
  assert.deepEqual(life.flatMap((item, index) => item.bursts.length > 0 ? [index] : []), [32, 33]);
  // The frames of a 720-frame loop where each sign is in a burst, as measured before the nearest was held steady.
  const frames = (index: number) => life[index]!.bursts.map(({start, length}) => [Math.ceil(start * 720), Math.ceil((start + length) * 720) - 1]);
  assert.deepEqual(frames(32), [[426, 444]]);
  assert.deepEqual(frames(33), [[419, 449]]);
  // Through the frames where it used to stutter (215 to 242), the nearest sign is on its slow breath alone.
  const steady = life[23]!;
  assert.ok(steady.depth >= 0.08 && steady.depth <= 0.2);
  for (let frame = 210; frame <= 246; frame++) {
    const phase = TAU * frame / 720;
    near(getTokyoSignLevel(steady, phase, 0.5), 1 + steady.depth * 0.5 * Math.sin(steady.turns * phase + steady.phase));
    near(getTokyoSignLevel(steady, phase, 1), 1 + steady.depth * Math.sin(steady.turns * phase + steady.phase));
    const step = Math.abs(getTokyoSignLevel(steady, TAU * (frame + 2) / 720, 0.5) - getTokyoSignLevel(steady, phase, 0.5));
    assert.ok(step < 0.01, `frame ${frame}: the level moves ${step} in two frames`);
  }
  // The two further down still fail: inside a burst the level drops well under the breath.
  assert.ok(getTokyoSignLevel(life[32]!, TAU * 426.5 / 720, 0.5) < 0.5);
  assert.ok(getTokyoSignLevel(life[33]!, TAU * 419.5 / 720, 0.5) < 0.5);
  // Nearest means depth, not order: with the two blades swapped in depth, sign 25 is the steady one.
  const swapped = STREET.map((sign, index) => index === 23 ? {...sign, z: 1.398} : index === 25 ? {...sign, z: 4.648} : sign);
  for (const seed of SEEDS) assert.equal(createTokyoSignLife(swapped, seed)[25]!.bursts.length, 0, 'the nearest tube never fails');
  assert.ok(SEEDS.some((seed) => createTokyoSignLife(swapped, seed)[23]!.bursts.length > 0), 'the blade behind it may fail');
  // Finding the nearest leaves the draw alone: the list is not in depth order here, the seed still draws 23, 32 and 33,
  // and none of them is the steady one.
  assert.deepEqual(createTokyoSignLife(swapped, 2089).flatMap((item, index) => item.bursts.length > 0 ? [index] : []), [23, 32, 33]);
  // Two tubes at one depth: the first in the list is the steady one, and the other may fail.
  const tied = STREET.map((sign, index) => index === 25 ? {...sign, z: 4.648} : sign);
  for (const seed of SEEDS) assert.equal(createTokyoSignLife(tied, seed)[23]!.bursts.length, 0, 'the first of two tubes at one depth never fails');
  assert.ok(SEEDS.some((seed) => createTokyoSignLife(tied, seed)[25]!.bursts.length > 0), 'the second of them may fail');
  // A lone nearby tube is the nearest one: nothing fails.
  const lone = STREET.map((sign, index) => index === 23 ? sign : {...sign, finish: 'paint' as const});
  for (const seed of SEEDS) assert.ok(createTokyoSignLife(lone, seed).every((item) => item.bursts.length === 0));
});

test('Tokyo sign levels repeat, hold the seam and never go dark', () => {
  for (const seed of SEEDS.slice(0, 12)) {
    createTokyoSignLife(SIGNS, seed).forEach((item, index) => {
      seam((phase) => getTokyoSignLevel(item, phase), `sign ${index}`);
      let lowest = Infinity;
      let highest = 0;
      for (let frame = 0; frame < 720; frame++) {
        const unit = (frame + 0.3) / 720;
        const value = getTokyoSignLevel(item, TAU * unit);
        near(getTokyoSignLevel(item, TAU * unit + TAU), value);
        assert.equal(getTokyoSignLevel(item, TAU * unit, 0), 1, 'signFlicker 0 leaves the sign as it was');
        assert.ok(getTokyoSignLevel(item, TAU * unit, 1) > 0.015, 'a failed sign dims, it never goes dark');
        if (unit < 0.08 || unit > 0.93) assert.ok(value >= 0.9 - 1e-9, 'no failure next to the seam');
        lowest = Math.min(lowest, value);
        highest = Math.max(highest, value);
      }
      assert.ok(highest <= 1.1 + 1e-9, 'breathing ceiling');
      if (item.bursts.length > 0) assert.ok(lowest < 0.45 && lowest >= 0.135 - 1e-9, 'a failing sign dips in every loop');
      else if (item.depth > 0) assert.ok(lowest >= 0.9 - 1e-9 && lowest < 0.965 && highest > 1.035, 'a lit sign breathes');
      else assert.ok(lowest === 1 && highest === 1, 'a painted board is steady');
    });
  }
});

test('Tokyo sign breathing and failure follow signFlicker', () => {
  const life = createTokyoSignLife(SIGNS, 2089);
  const quiet = life.find((item) => item.depth > 0 && item.bursts.length === 0)!;
  const samples = 7200;
  let crossings = 0;
  let peakHalf = 0;
  let peakFull = 0;
  for (let index = 0; index < samples; index++) {
    const here = getTokyoSignLevel(quiet, TAU * index / samples);
    if (here < 1 && getTokyoSignLevel(quiet, TAU * (index + 1) / samples) >= 1) crossings++;
    peakHalf = Math.max(peakHalf, here);
    peakFull = Math.max(peakFull, getTokyoSignLevel(quiet, TAU * index / samples, 1));
  }
  assert.equal(crossings, quiet.turns, 'whole breaths per loop');
  near(peakHalf, 1 + quiet.depth * 0.5, 1e-4);
  near(peakFull, 1 + quiet.depth, 1e-4);
  assert.equal(Math.sign(getTokyoSignLevel(quiet, 0) - 1), Math.sign(Math.sin(quiet.phase)), 'breathing starts on the side of its phase');

  const failing = life.find((item) => item.bursts.length > 0)!;
  const burst = failing.bursts[0]!;
  const at = (step: number) => TAU * (burst.start + burst.length * (step + 0.5) / burst.steps.length);
  const breath = (phase: number, amount: number) => 1 + failing.depth * amount * Math.sin(failing.turns * phase + failing.phase);
  near(getTokyoSignLevel(failing, at(0)) / breath(at(0), 0.5), burst.low);
  near(getTokyoSignLevel(failing, at(0), 1) / breath(at(0), 1), burst.low ** 2);
  burst.steps.forEach((fails, step) => {
    near(getTokyoSignLevel(failing, at(step)) / breath(at(step), 0.5), fails ? burst.low : 1);
  });
});

test('Tokyo sign frames in the city model are found by the box around each panel', () => {
  const signs = [
    {position: [-9.43, 6, 1.398], width: 1.2, height: 3},
    {position: [9.08, 8, 4.648], width: 2, height: 0.9},
  ] as const;
  // The frame is 10 cm wider than the panel on every side, 5.5 cm deep and centred 1.3 cm behind the face.
  assert.equal(tokyoSignFrameIndex([-9.43 - 0.703, 6 + 1.603, 1.398 - 0.013], signs), 0);
  assert.equal(tokyoSignFrameIndex([-9.43 + 0.703, 6 - 1.603, 1.398 - 0.013 - 0.0275 - 0.003], signs), 0);
  assert.equal(tokyoSignFrameIndex([-9.43, 6, 1.398 - 0.013 + 0.0275 + 0.003], signs), 0);
  assert.equal(tokyoSignFrameIndex([9.08 + 1.1, 8 + 0.55, 4.648 - 0.0405], signs), 1);
  assert.equal(tokyoSignFrameIndex([-9.43 - 0.72, 6, 1.398 - 0.013], signs), -1);
  assert.equal(tokyoSignFrameIndex([-9.43, 6 + 1.62, 1.398 - 0.013], signs), -1);
  assert.equal(tokyoSignFrameIndex([-9.43, 6, 1.398 + 0.022], signs), -1);
  assert.equal(tokyoSignFrameIndex([-9.43, 6, 1.398 - 0.05], signs), -1);
  assert.equal(tokyoSignFrameIndex([0, 6, 1.398], signs), -1);
});

test('Tokyo signs are told apart by how they are made', () => {
  assert.deepEqual(['電子', '修理', '光', 'カラオケ', '電波'].map(tokyoSignFinish), ['neon', 'neon', 'neon', 'neon', 'neon']);
  assert.deepEqual(['ラーメン', 'ホテル', '東京', '未来', '地下鉄'].map(tokyoSignFinish), ['lightbox', 'lightbox', 'paint', 'tiles', 'wayfinding']);
});

test('Tokyo lanterns swing in whole swings per loop, neighbours out of step', () => {
  assert.deepEqual([0, 1, 2, 3].map((index) => tokyoLanternTurns(index)), [5, 6, 5, 6]);
  assert.deepEqual([0, 1].map((index) => tokyoLanternTurns(index, 10)), [4, 5]);
  for (const loopSeconds of [12, 10, 3.1]) {
    for (let index = 0; index < 7; index++) {
      for (const key of ['roll', 'pitch'] as const) {
        seam((phase) => getTokyoLanternSway(index, phase, 1, loopSeconds)[key], `lantern ${index} ${key} in ${loopSeconds} s`);
      }
    }
  }
  // Lantern 0 starts both of its phases at zero: five swings, the gust at its peak a quarter into the loop.
  near(getTokyoLanternSway(0, Math.PI / 2, 1).roll, 0.17);
  near(getTokyoLanternSway(0, Math.PI / 2).roll, 0.085);
  near(getTokyoLanternSway(0, 3 * Math.PI / 2, 1).roll, -0.034);
  near(getTokyoLanternSway(0, 0, 1).pitch, 0.085 * Math.sin(1.3));
  assert.ok(getTokyoLanternSway(0, 0.01, 1).roll > 0, 'the first swing goes toward +roll');
  // Lantern 3: six swings, 3 * 2.4 rad into its swing and 3 * 1.7 rad into its gust.
  near(getTokyoLanternSway(3, 1, 1).roll, 0.17 * Math.sin(6 + 7.2) * (0.6 + 0.4 * Math.sin(1 + 5.1)));
  near(getTokyoLanternSway(3, 1, 1).pitch, 0.085 * Math.sin(6 + 7.2 + 1.3));
  const samples = 2000;
  const rolls = Array.from({length: 7}, (_, index) =>
    Array.from({length: samples}, (__, sample) => getTokyoLanternSway(index, TAU * sample / samples, 1).roll));
  for (let index = 0; index < 7; index++) {
    let pitchPeak = 0;
    for (let sample = 0; sample < samples; sample++) {
      const sway = getTokyoLanternSway(index, TAU * sample / samples, 1);
      assert.ok(Math.abs(sway.roll) <= 0.17 + 1e-9 && Math.abs(sway.pitch) <= 0.085 + 1e-9, 'swing bound');
      pitchPeak = Math.max(pitchPeak, Math.abs(sway.pitch));
      const still = getTokyoLanternSway(index, TAU * sample / samples, 0);
      assert.ok(Math.abs(still.roll) === 0 && Math.abs(still.pitch) === 0, 'wind 0 leaves the lantern hanging straight');
    }
    assert.ok(pitchPeak > 0.084, 'the swing along the street reaches half the amplitude');
  }
  const correlation = (a: number[], b: number[]) => {
    const dot = (p: number[], q: number[]) => p.reduce((sum, value, index) => sum + value * q[index]!, 0);
    return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
  };
  for (let index = 0; index < 6; index++) assert.ok(correlation(rolls[index]!, rolls[index + 1]!) < 0.4, `lanterns ${index} and ${index + 1} swing together`);
  assert.ok(correlation(rolls[0]!, rolls[2]!) < 0.4, 'lanterns with the same period start apart');
});

test('Tokyo cables sway in whole turns, each bundle on its own', () => {
  for (const bundle of [0, 1]) {
    for (const key of ['z', 'y'] as const) seam((phase) => getTokyoCableSway(bundle, phase, 1)[key], `bundle ${bundle} ${key}`);
  }
  // Bundle 1 is 1.9 rad into its sway and 0.8 rad into its gust.
  near(getTokyoCableSway(1, 1, 1).z, 0.28 * Math.sin(2 + 1.9) * (0.6 + 0.4 * Math.sin(1 + 0.8)));
  near(getTokyoCableSway(1, 1, 1).y, 0.16 * Math.sin(4 + 3.8));
  near(getTokyoCableSway(1, 1).z, 0.14 * Math.sin(2 + 1.9) * (0.6 + 0.4 * Math.sin(1 + 0.8)));
  near(getTokyoCableSway(1, 1).y, 0.08 * Math.sin(4 + 3.8));
  near(getTokyoCableSway(0, Math.PI / 4, 1).z, 0.28 * (0.6 + 0.4 * Math.SQRT1_2));
  near(getTokyoCableSway(0, Math.PI / 8, 1).y, 0.16);
  assert.ok(getTokyoCableSway(0, 0.01, 1).z > 0 && getTokyoCableSway(0, 0.01, 1).y > 0, 'first sway goes toward +z and up');
  for (let sample = 0; sample < 720; sample++) {
    const phase = TAU * sample / 720;
    const still = getTokyoCableSway(0, phase, 0);
    assert.ok(Math.abs(still.z) === 0 && Math.abs(still.y) === 0, 'wind 0 leaves the cables where they hang');
    assert.ok(Math.abs(getTokyoCableSway(1, phase, 1).z) <= 0.28 + 1e-9, 'sway bound');
  }
});

test('Tokyo cable boxes hold the two bundles and the sway weight closes where they end', () => {
  assert.equal(tokyoCableBundle(0, 9, -11.6), 0);
  assert.equal(tokyoCableBundle(0, 12, -32.6), 1);
  for (const [x, y, z] of [[-7.39, 8.05, -12.05], [7.39, 10.55, -11.25]] as const) assert.equal(tokyoCableBundle(x, y, z), 0);
  for (const [x, y, z] of [[-7.39, 11.05, -33.05], [7.39, 13.55, -32.25]] as const) assert.equal(tokyoCableBundle(x, y, z), 1);
  const outside = [
    [7.45, 9, -11.6], [-7.45, 12, -32.6], [0, 7.9, -11.6], [0, 10.7, -11.6], [0, 9, -12.2], [0, 9, -11.1],
    [0, 10.9, -32.6], [0, 13.7, -32.6], [0, 12, -33.2], [0, 12, -32.1], [0, 9, -32.6], [0, 12, -11.6],
  ] as const;
  for (const [x, y, z] of outside) assert.equal(tokyoCableBundle(x, y, z), -1, `${x}, ${y}, ${z} is not a cable`);
  near(tokyoCableWeight(0), 1);
  near(tokyoCableWeight(3.7), Math.SQRT1_2);
  near(tokyoCableWeight(-3.7), Math.SQRT1_2);
  near(tokyoCableWeight(7.4), 0);
  near(tokyoCableWeight(9), 0);
});

test('Tokyo cable vertex chunk is built from the tested boxes', () => {
  for (const text of [
    'uniform vec2 uTokyoCableSway[2];',
    'if (abs(p.x) >= 7.400) return vec3(0.0);',
    'float weight = cos(1.5707963 * abs(p.x) / 7.400);',
    'if (p.y > 8.000 && p.y < 10.600 && p.z > -12.100 && p.z < -11.200)\n    return vec3(0.0, uTokyoCableSway[0].y, uTokyoCableSway[0].x) * weight;',
    'if (p.y > 11.000 && p.y < 13.600 && p.z > -33.100 && p.z < -32.200)\n    return vec3(0.0, uTokyoCableSway[1].y, uTokyoCableSway[1].x) * weight;',
  ]) assert.ok(TOKYO_CABLE_VERTEX.includes(text), `the chunk lacks: ${text}`);
});

// x, y, z, steam role and strength: the three manholes in the middle of the road stay discreet.
const SOURCES = [[2.8, 0.05, 0, 0, 0.35], [2.8, 0.05, -21, 0, 0.35], [2.8, 0.05, -58, 0, 0.35], [-6.7, 0.65, -8, 0, 1], [6.7, 0.65, -31, 1, 1]] as const;

test('Tokyo steam is seeded and leaves the manholes and the shop vents', () => {
  assert.deepEqual(createTokyoSteam(2089), createTokyoSteam(2089));
  assert.notDeepEqual(createTokyoSteam(2089), createTokyoSteam(2090));
  const turns = new Set<number>();
  const rises: number[] = [];
  const drifts: number[] = [];
  const peaks: number[] = [];
  const manholePeaks: number[] = [];
  const ventPeaks: number[] = [];
  const slotShares: number[] = [];
  const scatterX: number[] = [];
  const scatterZ: number[] = [];
  const swayPhases: number[] = [];
  for (const seed of SEEDS) {
    const puffs = createTokyoSteam(seed);
    assert.equal(puffs.length, 40);
    puffs.forEach((puff, index) => {
      const [x, y, z, tint, strength] = SOURCES[Math.floor(index / 8)]!;
      assert.ok(Math.abs(puff.x - x) <= 0.15 && Math.abs(puff.z - z) <= 0.15, 'a puff starts at its source');
      assert.equal(puff.y, y);
      assert.equal(puff.tint, tint);
      assert.ok(Number.isInteger(puff.turns) && puff.turns >= 2 && puff.turns <= 4, 'whole rises per loop');
      assert.ok(puff.offset >= 0 && puff.offset < 1);
      // The eight puffs of a source never rise together: each starts inside its own eighth of the rise.
      assert.equal(Math.floor(puff.offset * 8), index % 8, 'a puff starts in its own eighth of the rise');
      slotShares.push(puff.offset * 8 - index % 8);
      turns.add(puff.turns);
      rises.push(puff.rise);
      drifts.push(puff.drift);
      peaks.push(puff.peak / strength);
      (y < 0.1 ? manholePeaks : ventPeaks).push(puff.peak);
      scatterX.push(puff.x - x);
      scatterZ.push(puff.z - z);
      assert.ok(puff.swayPhase >= 0 && puff.swayPhase < TAU, 'sway phase');
      swayPhases.push(puff.swayPhase);
    });
  }
  assert.deepEqual([...turns].sort(), [2, 3, 4]);
  assert.ok(Math.min(...rises) >= 3 && Math.min(...rises) < 3.1 && Math.max(...rises) > 4.4 && Math.max(...rises) <= 4.5, 'rise');
  assert.ok(Math.min(...drifts) >= -0.5 && Math.min(...drifts) < -0.45 && Math.max(...drifts) > 0.45 && Math.max(...drifts) <= 0.5, 'drift');
  assert.ok(Math.min(...peaks) >= 0.5 - 1e-9 && Math.min(...peaks) < 0.51 && Math.max(...peaks) > 0.69 && Math.max(...peaks) <= 0.7 + 1e-9, 'peak');
  // The middle of the frame is where the streamer is: no manhole puff reaches half the peak of any shop vent puff.
  assert.equal(manholePeaks.length, 3 * 8 * SEEDS.length);
  assert.ok(Math.max(...manholePeaks) <= 0.5 * Math.min(...ventPeaks), 'manhole steam is discreet');
  assert.ok(Math.max(...manholePeaks) > 0.2, 'manhole steam is still there');
  assert.ok(Math.min(...slotShares) < 0.05 && Math.max(...slotShares) > 0.95, 'puffs are scattered inside their eighth');
  assert.equal(TOKYO_STEAM.gain, 1.1, 'steam brightness over its body colour');
  // The puffs of a source are scattered 0.3 m around it, to both sides, and waver out of step.
  assert.ok(Math.min(...scatterX) < -0.14 && Math.max(...scatterX) > 0.14, 'scatter across the street');
  assert.ok(Math.min(...scatterZ) < -0.14 && Math.max(...scatterZ) > 0.14, 'scatter along the street');
  assert.ok(Math.min(...swayPhases) < 0.3 && Math.max(...swayPhases) > TAU - 0.3, 'sway phase spread');
  // The first puff by hand: the generator of seed + 7919 gives x, z, turns, share of the rise, rise, lean and sway phase, in that order.
  const random = createSeededRandom(2089 + 7919);
  const first = createTokyoSteam(2089)[0]!;
  near(first.x, 2.8 + (random() - 0.5) * 0.3);
  near(first.z, 0 + (random() - 0.5) * 0.3);
  random(); random(); random(); random();
  near(first.swayPhase, random() * TAU);
});

test('Tokyo steam rises, widens, fades and starts again from nothing', () => {
  let widest = 0;
  for (const puff of createTokyoSteam(2089)) {
    const at = (progress: number) => getTokyoSteamState(puff, TAU * (1 + progress - puff.offset) / puff.turns);
    for (const progress of [0.075, 0.25, 0.5, 0.75]) {
      const state = at(progress);
      // The waver: a quarter of a metre by the top, one turn per loop, each puff from its own phase.
      const phase = TAU * (1 + progress - puff.offset) / puff.turns;
      const waver = 0.25 * Math.sin(phase + puff.swayPhase);
      near(state.x, puff.x + progress * (puff.drift + waver));
      widest = Math.max(widest, Math.abs(waver));
      near(state.progress, progress);
      near(state.y, puff.y + puff.rise * progress);
      near(state.scale, 1 + 2.4 * progress);
      assert.equal(state.z, puff.z);
      assert.ok(Math.abs(state.x - puff.x - puff.drift * progress) <= 0.25 * progress + 1e-9, 'sideways waver');
      const again = getTokyoSteamState(puff, TAU * (1 + progress - puff.offset) / puff.turns + TAU);
      near(again.y, state.y); near(again.x, state.x); near(again.opacity, state.opacity);
    }
    const climbed = at(0.75).y - at(0.25).y;
    assert.ok(climbed >= 1.5 - 1e-9 && climbed <= 2.25 + 1e-9, 'a puff climbs 3 to 4.5 m');
    near(at(0.5).opacity, puff.peak * 0.25);
    // Half way through the attack of 0.3 the smoothstep is at a half.
    near(at(0.15).opacity, puff.peak * 0.5 * 0.85 ** 2);
    // The reset: gone before it, not yet there after it, with no jump in opacity.
    const reset = TAU * (2 - puff.offset) / puff.turns;
    const before = getTokyoSteamState(puff, reset - 0.0001);
    const after = getTokyoSteamState(puff, reset + 0.0001);
    assert.ok(before.progress > 0.99 && after.progress < 0.01, 'the reset is where the test looks');
    assert.ok(before.opacity < 1e-6 && after.opacity < 1e-6, 'a puff restarts at zero opacity and zero opacity speed');
    let strongest = 0;
    for (let sample = 0; sample < 4000; sample++) strongest = Math.max(strongest, getTokyoSteamState(puff, TAU * sample / 4000).opacity);
    assert.ok(strongest > 0.50 * puff.peak && strongest < 0.54 * puff.peak, 'opacity envelope');
  }
  assert.ok(widest > 0.24, 'the waver is there');
});

test('Tokyo street motion is wired to the scene, the props and the loop length', () => {
  const scene = source('src/backgrounds/tokyo/scene.ts');
  for (const text of [
    'createTokyoRainField(scene, seed, height, palette.rainTints, loopSeconds, {lights: streetLights, levels: streetLevels})',
    'addTokyoPaperLanterns(scene, loopSeconds)',
    "signs.map((sign) => ({z: sign.position[2], finish: tokyoSignFinish(sign.text)})), seed, loopSeconds,",
    'getTokyoSignLevel(life, motion.phase, props.signFlicker)',
    'signLevels.value[i] = level;',
    'panels[i]!.material.color.setScalar(panels[i]!.brightness * level);',
    // A vertex outside every sign frame carries -1 and keeps its emissive level.
    'if (vTokyoSign > -0.5) totalEmissiveRadiance *= uTokyoSignLevel[int(vTokyoSign + 0.5)];',
    'tags[vertex] = tokyoSignFrameIndex([position.getX(vertex), position.getY(vertex), position.getZ(vertex)], signs);',
    "object.geometry.setAttribute('tokyoSign', new THREE.BufferAttribute(tags, 1));",
    'shader.uniforms.uTokyoSignLevel = signLevels;',
    "'#include <begin_vertex>\\nvTokyoSign = tokyoSign;'",
    // The motion patches run after the hook a material already has (the weathering), under their own program key.
    'previousCompile.call(material, shader, renderer);\n    patch(shader);',
    'material.customProgramCacheKey = () => `${baseKey}|${key}`;',
    'shader.uniforms.uTokyoCableSway = cableSway;',
    '`#include <common>\\n${TOKYO_CABLE_VERTEX}`',
    'lanterns.draw(motion.phase, props.wind);',
    'getTokyoCableSway(bundle, motion.phase, props.wind)',
    'uniform.set(sway.z, sway.y);',
    'transformed += tokyoCableOffset(position);',
    'sprite.material.opacity = state.opacity * props.atmosphere;',
    'sprite.position.set(state.x, state.y, state.z);',
    'sprite.scale.set(state.scale, state.scale, 1);',
    'createTokyoSteam(seed).map((puff) => {',
    'color: new THREE.Color(palette.steamBody[puff.tint]).multiplyScalar(TOKYO_STEAM.gain),',
  ]) assert.ok(scene.includes(text), `scene.ts lacks: ${text}`);
  const lanterns = source('src/backgrounds/tokyo/lanterns.ts');
  assert.ok(lanterns.includes('getTokyoLanternSway(index, phase, wind, loopSeconds)'));
  assert.ok(lanterns.includes('pivot.rotation.set(sway.pitch, 0, sway.roll);'));
  // The pivot sits where the cord meets the bracket, and the lantern hangs below it.
  assert.ok(lanterns.includes('pivot.position.set(x, BRACKET_Y, z);'));
  assert.ok(lanterns.includes('const drop = y - BRACKET_Y;'));
  // Paper, collars, cord and light are children of the pivot, placed from it: a piece left on the group would not swing.
  for (const text of [
    'pivot.add(paper);', 'pivot.add(collar);', 'pivot.add(light);',
    'paper.position.set(0, drop, 0);', 'light.position.set(0, drop, 0);',
    // One collar at each end of the paper, and the pivot itself in the scene.
    'collar.position.set(0, drop + end * collarOffset, 0);', '    group.add(pivot);\n',
    'new THREE.Vector3(0, drop + collarOffset, 0), new THREE.Vector3(0, 0, 0), 0.009, cord, pivot);',
  ]) assert.ok(lanterns.includes(text), `lanterns.ts lacks: ${text}`);
  // Both callers of the scene pass the loop length in seconds: frames divided by fps.
  const loop = source('src/backgrounds/TokyoFutureLoop.tsx');
  assert.ok(loop.includes('loopSeconds: durationInFrames / fps,'));
  // The scene is built again when the loop length changes, since it is built with it.
  assert.ok(loop.includes('}, [width, height, durationInFrames, fps, props.seed, colorKey, handle]);'));
  assert.ok(source('scripts/tokyo-preview.ts').includes('colors:props.colors,loopSeconds:duration/60}'));
});

test('Tokyo signFlicker and wind are props of the schema and of the preset', () => {
  const defaults = tokyoFutureLoopSchema.parse({});
  assert.equal(defaults.signFlicker, 0.5);
  assert.equal(defaults.wind, 0.5);
  for (const key of ['signFlicker', 'wind'] as const) {
    assert.equal(tokyoFutureLoopSchema.safeParse({[key]: 1.01}).success, false);
    assert.equal(tokyoFutureLoopSchema.safeParse({[key]: -0.01}).success, false);
    assert.equal(tokyoFutureLoopSchema.parse({[key]: 0})[key], 0);
    assert.equal(tokyoFutureLoopSchema.parse({[key]: 1})[key], 1);
  }
  const preset = JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>;
  assert.equal(preset.signFlicker, 0.5);
  assert.equal(preset.wind, 0.5);
  assert.equal(tokyoFutureLoopSchema.parse(preset).wind, 0.5);
});
