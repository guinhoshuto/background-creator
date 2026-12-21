import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {penPalCrowdLoopSchema, penPalMarkup} from '../src/backgrounds/PenPalCrowdLoop';
import {BACK, FRONT, HOLES, LEFT, OVER, SWAY, UNDER, getCrowd, threadDrift} from '../src/backgrounds/pen-pal/crowd';
import manifest from '../src/backgrounds/pen-pal/plates.json';
import {plateKey} from '../src/backgrounds/pen-pal/plates';
import {REST, WAVE_PERIOD, poseAt, type Pose} from '../src/backgrounds/pen-pal/pose';
import {STAMPS, liveGrain, stamp, type StampName} from '../src/backgrounds/pen-pal/stamps';
import {TAU} from '../src/loop';

// The Pen Pal Post crowd (src/backgrounds/PenPalCrowdLoop.tsx), phase 0: the port of the approved drawing,
// the loop and the plates. Mutations are phase 1's.

const N = 720;
const props = (input: object = {}) => penPalCrowdLoopSchema.parse(input);
const names = Object.keys(STAMPS) as StampName[];
const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

test('at rest every stamp is the approved drawing, byte for byte', () => {
  // Hashes of the markup of the approved source (stamps.mjs, PP-01), with its clip id renamed.
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, sha(stamp(name, {grain: liveGrain, id: 'rest'}))])), {
    light: '454a97af7cba4ad0', fruit: 'ba363b63758832eb', yarn: 'a345b7ee26cc46f2', cactus: 'f5ae3f5dcda5d09b',
    peak: '4c218b0c8228f04f', radio: '9dc9a9b12bf965d8', bloom: '9634aa68c2b5d78a', comet: '37c457a368eee515',
  });
});

test('the crowd stands where the approved scene puts it', () => {
  assert.deepEqual([BACK.length, FRONT.length], [21, 23]);
  assert.equal(sha(JSON.stringify([BACK, FRONT, UNDER, OVER, LEFT])), 'ea805efe1639a6d9');
  for (const [i, item] of getCrowd(12, 100, N).entries()) {
    const [name, x, y, width, rotation] = [...BACK, ...FRONT][i]!;
    assert.deepEqual([item.name, item.x, item.y, item.width], [name, x, y, width]);
    assert.ok(Math.abs(item.rotation - rotation) <= (i < BACK.length ? 0 : SWAY));
  }
});

test('frame N draws frame 0, the frame before 0 draws N-1, and a frame draws the same twice', () => {
  for (const grain of ['plates', 'live'] as const) {
    const p = props({grain});
    assert.equal(penPalMarkup(p, N, N), penPalMarkup(p, 0, N));
    assert.equal(penPalMarkup(p, -1, N), penPalMarkup(p, N - 1, N));
    assert.equal(penPalMarkup(p, 333, N), penPalMarkup(p, 333, N));
  }
  assert.notEqual(penPalMarkup(props(), 0, N), penPalMarkup(props(), N / 2, N));
  assert.notEqual(penPalMarkup(props({seed: 13}), 0, N), penPalMarkup(props(), 0, N));
});

/** A pose as plain numbers on a circle where the drawing itself wraps, so a fold of the drift is no jump. */
const numbers = (pose: Pose) => {
  const circle = (value: number, period: number, radius = 1) => [radius * Math.cos(value / period * TAU), radius * Math.sin(value / period * TAU)];
  const {seaBack, seaFront, backPetals, smoke, tail, sparks, ...plain} = pose;
  return [...Object.values(plain), ...sparks, ...circle(seaBack, WAVE_PERIOD, 7), ...circle(seaFront, WAVE_PERIOD, 7),
    ...circle(backPetals, 45, 7), ...circle(smoke ?? 0, 0.5), ...circle(tail ?? 0, TAU)];
};

test('every gesture closes and keeps its speed across the seam', () => {
  const step = TAU / N, tiny = TAU * 1e-6;
  for (const name of names) {
    const at = (t: number) => numbers(poseAt(name, t));
    const [last, first, next] = [at(TAU - tiny), at(0), at(tiny)];
    first.forEach((value, i) => {
      assert.ok(Math.abs(at(TAU)[i]! - value) < 1e-9, `${name} ${i} closes`);
      assert.ok(Math.abs((next[i]! - value) - (value - last[i]!)) / 1e-6 < 0.1, `${name} ${i} keeps its speed`);
    });
    // No frame moves more than the fastest gentle gesture: nothing blinks or jumps in the middle.
    for (let frame = 0; frame < N; frame++) {
      const a = at(frame * step), b = at((frame + 1) * step);
      a.forEach((value, i) => assert.ok(Math.abs(b[i]! - value) < 0.35, `${name} ${i} jumps at frame ${frame}`));
    }
  }
});

test('gestures stay inside their limits', () => {
  for (let i = 0; i < N; i++) {
    const t = i / N * TAU, between = (value: number, low: number, high: number) => assert.ok(value >= low - 1e-9 && value <= high + 1e-9, `${value} not in ${low}..${high}`);
    const [light, fruit, yarn, cactus, bloom, radio, comet] = (['light', 'fruit', 'yarn', 'cactus', 'bloom', 'radio', 'comet'] as const).map((name) => poseAt(name, t)) as [Pose, Pose, Pose, Pose, Pose, Pose, Pose];
    between(light.beamRight, 0.1, 1); between(light.beamLeft, 0.1, 1);
    between(fruit.leafLeft, -9, 9); between(fruit.leafRight, -9, 9); between(fruit.dropNear, -13, 13); between(fruit.dropFar, -11, 11);
    between(yarn.needleLeft, -3, 3); assert.ok(Math.abs(yarn.needleLeft + yarn.needleRight) < 1e-9, 'the needles knit in turns');
    between(cactus.sun, 0.96, 1.04); between(bloom.head, -4, 4); between(bloom.backPetals, 0, 45);
    between(radio.speaker, 1, 1.14); between(radio.dial, -26, 26); between(radio.rock, -2.5, 2.5);
    between(comet.star, -10, 10);
    assert.ok(comet.sparks.filter((scale) => scale < 1).length <= 1, 'one spark at a time');
  }
});

test('the thread never leaves its holes and drifts a few px elsewhere', () => {
  let widest = 0;
  for (let i = 0; i < 48; i++) {
    const drift = threadDrift(i / 48 * TAU);
    for (const [x, y] of HOLES) for (const [px, py] of [[x, y], [x + 66, 1062]]) assert.deepEqual(drift(px!, py!), [px, py]);
    assert.deepEqual(drift(1862, 384), [1862, 384]);
    const [x, y] = drift(18, 650);
    widest = Math.max(widest, Math.hypot(x - 18, y - 650));
  }
  assert.ok(widest > 1 && widest <= 3 * Math.SQRT2 + 0.01, `${widest}`);
});

test('every grained part has its plate in both rows, whatever the pose, and no plate is left over', () => {
  const keys = new Set<string>();
  for (const name of names) for (const pose of [REST, poseAt(name, 1), poseAt(name, 4)]) {
    stamp(name, {id: 'x', pose, grain: (d, shade, gradient) => { keys.add(plateKey(d, shade, gradient)); return ''; }});
  }
  assert.deepEqual(Object.keys(manifest.back).sort(), [...keys].sort());
  assert.deepEqual(Object.keys(manifest.front).sort(), [...keys].sort());
  const live = penPalMarkup(props({grain: 'live'}), 0, N).match(/filter="url\(#grain/g)!.length;
  assert.equal(penPalMarkup(props(), 0, N).match(/<image /g)!.length, live);
  console.log(`# ${live} grained parts per frame, ${keys.size} different`);
});

test('no blend mode, CSS animation or live filter in the plates mode', () => {
  const markup = penPalMarkup(props(), 77, N).replace(/<defs>.*?<\/defs>/, '');
  assert.doesNotMatch(markup, /filter=|mix-blend|animat|style=|NaN|undefined/);
});
