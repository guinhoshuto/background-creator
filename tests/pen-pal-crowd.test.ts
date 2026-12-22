import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {penPalCrowdLoopSchema, penPalMarkup} from '../src/backgrounds/PenPalCrowdLoop';
import {BACK, CROWD_MARKUP, FRONT, HOLES, LEFT, MIDDLE, OVER, THREAD_MARKUP, UNDER} from '../src/backgrounds/pen-pal/crowd';
import {WAVE_PERIOD, poseAt, type Pose} from '../src/backgrounds/pen-pal/pose';
import {STAMPS, liveGrain, shadow, stamp, type StampName} from '../src/backgrounds/pen-pal/stamps';
import {TAU} from '../src/loop';

// The Pen Pal Post crowd (src/backgrounds/PenPalCrowdLoop.tsx), a still, and the stamps' gestures
// (src/backgrounds/pen-pal/pose.ts), which the waiting screens use: N is the length of their loop.

const N = 720;
const names = Object.keys(STAMPS) as StampName[];
const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

test('at rest every stamp is the approved drawing, byte for byte', () => {
  // Hashes of the markup of the approved source (stamps.mjs, PP-01), with its clip id renamed.
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, sha(stamp(name, {grain: liveGrain, id: 'rest'}))])), {
    light: '454a97af7cba4ad0', fruit: 'ba363b63758832eb', yarn: 'a345b7ee26cc46f2', cactus: 'f5ae3f5dcda5d09b',
    peak: '4c218b0c8228f04f', radio: '9dc9a9b12bf965d8', bloom: '9634aa68c2b5d78a', comet: '37c457a368eee515',
  });
});

/** The numbers of a `translate(x y) rotate(r) scale(s)`, in order, for every stamp of the crowd. */
const placed = [...CROWD_MARKUP.matchAll(/<g transform="translate\((\S+) (\S+)\) rotate\((\S+)\) scale\((\S+)\)"><g transform="translate\((\S+) (\S+)\)">/g)];
const placements = placed.map((match) => match.slice(1).map(Number));

test('the crowd stands where the approved scene puts it, the back row first and darkened', () => {
  assert.deepEqual([BACK.length, FRONT.length, MIDDLE.length], [21, 23, 31]);
  // The approved tables, but for the thread's first point, 18 px lower: it follows the letter's corner stamp.
  assert.equal(sha(JSON.stringify([BACK, FRONT, UNDER, OVER, LEFT])), '4aae5873f6e0319a');
  assert.deepEqual(placements, [...BACK, ...FRONT, ...MIDDLE].map(([name, x, y, width, rotation]) =>
    [x, y, rotation, width / STAMPS[name].w, -STAMPS[name].w / 2, -STAMPS[name].h / 2]));
  [...BACK, ...FRONT, ...MIDDLE].forEach(([name], i) =>
    assert.ok(CROWD_MARKUP.startsWith(shadow(name), placed[i]!.index + placed[i]![0].length), `${name} ${i} lies on its shadow`));
  const dims = [...CROWD_MARKUP.matchAll(/fill="#092C2E" stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round" opacity="\.5"/g)];
  assert.equal(dims.length, BACK.length);
  assert.ok(dims.at(-1)!.index < CROWD_MARKUP.indexOf(`id="pen-pal-${BACK.length + 1}"`), 'only the back row');
});

/** The game's, the camera's and the letter's paper in the approved scene: x, y, width, height. */
const PIECES = [[40, 40, 1442, 856], [1506, 40, 374, 256], [1506, 320, 374, 720]] as const;

test('the middle stays behind the game, the camera and the letter, so the visible strips are the approved ones', () => {
  for (const [name, x, y, width, rotation] of MIDDLE) {
    const {w, h} = STAMPS[name], scale = width / w, angle = rotation / 360 * TAU;
    const points = [[0, 0], [12, 16]].flatMap(([dx, dy]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      // Half of the 7 px ink line falls outside the paper; the shadow is the same shape, 12 and 16 px away.
      const px = (sx! * (w / 2 + 3.5) + dx!) * scale, py = (sy! * (h / 2 + 3.5) + dy!) * scale;
      return [x + px * Math.cos(angle) - py * Math.sin(angle), y + px * Math.sin(angle) + py * Math.cos(angle)] as const;
    }));
    assert.ok(PIECES.some(([left, top, wide, tall]) => points.every(([px, py]) => px >= left && px <= left + wide && py >= top && py <= top + tall)),
      `${name} at ${x},${y} shows outside the pieces`);
  }
});

test('the thread lies over the crowd, tied at the three holes, and the switch takes it out whole', () => {
  const tied = penPalMarkup(penPalCrowdLoopSchema.parse({})), plain = penPalMarkup(penPalCrowdLoopSchema.parse({thread: false}));
  assert.equal(tied, plain + THREAD_MARKUP);
  assert.ok(plain.endsWith(CROWD_MARKUP));
  for (const [x, y] of HOLES) assert.ok(OVER.some((d) => d.endsWith(` ${x} ${y}`)), `a length ends at the hole ${x},${y}`);
  assert.ok(LEFT.startsWith(`M${HOLES[0]!.join(' ')}C`));
  // Each length is a 13 px ink line under a 6 px paper one, and three short strokes cover the caps.
  const strokes = [...THREAD_MARKUP.matchAll(/stroke="(#\w+)" stroke-width="(\d+)"/g)].map((match) => `${match[1]} ${match[2]}`);
  const cord = ['#123B52 13', '#FBF7EE 6'];
  assert.deepEqual(strokes, [...Array(1 + OVER.length).fill(cord).flat(), ...HOLES.map(() => cord[1]), ...cord]);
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

test('the still uses no blend mode, animation or randomness, and every grain has its filter', () => {
  const markup = penPalMarkup({thread: true});
  assert.doesNotMatch(markup, /mix-blend|animat|style=|NaN|undefined/);
  const used = new Set([...markup.matchAll(/filter="url\(#(grain-\w+)\)"/g)].map((match) => match[1]));
  for (const id of used) assert.ok(markup.includes(`<filter id="${id}"`), id);
  assert.equal(markup.match(/filter="url\(#grain/g)!.length, 696);
});
