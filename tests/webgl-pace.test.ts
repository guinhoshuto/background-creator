import assert from 'node:assert/strict';
import {test} from 'node:test';
import {WEBGL_EXPERIMENTS, getWebGLScene, webglLoopSchema} from '../src/backgrounds/WebGLLoop';
import {getCompositionMetadata} from '../src/settings';

/**
 * Every WebGL experiment follows `speed`: the distance each scene value travels in a cycle,
 * divided by the speed, stays within 0.5× and 2× of what it travels at speed 1. A long cycle
 * keeps whole-turn rounding small, so a value outside that band ignores the speed (or applies
 * it twice) instead of rounding it.
 *
 * Values whose travel is not their pace are listed here, by experiment and `kind.field`, with
 * the reason. The list must match what falls outside exactly, so a fixed exception is dropped.
 */
const EXCEPTIONS: Record<string, string> = {
  // The phase turns once per cycle at any speed; the pace rides in `swing.pace`, checked below.
  'contours/swing.angle': 'carrier phase',
  // The slow phase sways: its angle travels with the speed, but the cosine of a small sway near
  // its turning point barely moves, so its travel does not scale with it.
  'mesh/warp.slowCos': 'cosine of a sway',
};

const DURATION_SECONDS = 60;
const SPEEDS = [0.25, 0.5, 2, 3];

/** Total distance each numeric `kind.field` of the scene travels over one cycle, summed over elements. */
const travel = (experiment: string, speed: number) => {
  const props = webglLoopSchema.parse({experiment, speed, durationSeconds: DURATION_SECONDS});
  const {durationInFrames: length} = getCompositionMetadata(props);
  const distances = new Map<string, number>();
  let previous = getWebGLScene(props, 0, length);
  for (let frame = 1; frame <= length; frame++) {
    const scene = getWebGLScene(props, frame, length);
    assert.equal(scene.length, previous.length, `${experiment}: the scene changes size at frame ${frame}`);
    scene.forEach((element, index) => {
      for (const [field, value] of Object.entries(element)) {
        const before = previous[index]![field];
        if (typeof value !== 'number' || typeof before !== 'number') continue;
        const key = `${element.kind}.${field}`;
        distances.set(key, (distances.get(key) ?? 0) + Math.abs(value - before));
      }
    });
    previous = scene;
  }
  return distances;
};

const TRAVEL = new Map(WEBGL_EXPERIMENTS.map((experiment) => [
  experiment, new Map([1, ...SPEEDS].map((speed) => [speed, travel(experiment, speed)])),
]));

test('WebGL pace: each scene value moves in proportion to the speed, between 0.5× and 2× the request', () => {
  const outside = new Set<string>();
  const failures: string[] = [];
  for (const experiment of WEBGL_EXPERIMENTS) {
    const base = TRAVEL.get(experiment)!.get(1)!;
    assert.ok([...base.values()].some((distance) => distance > 0), `${experiment}: nothing moves at speed 1`);
    for (const speed of SPEEDS) {
      const moved = TRAVEL.get(experiment)!.get(speed)!;
      for (const [key, distance] of base) {
        if (distance < 1e-9) continue;
        const ratio = moved.get(key)! / distance / speed;
        if (ratio >= 0.5 && ratio <= 2) continue;
        const id = `${experiment}/${key}`;
        outside.add(id);
        if (!(id in EXCEPTIONS)) failures.push(`${id}: speed ${speed} moves ${ratio.toFixed(2)}× the request`);
      }
    }
  }
  assert.deepEqual(failures, []);
  assert.deepEqual([...outside].sort(), Object.keys(EXCEPTIONS).sort(), 'the exceptions still fall outside the band');
});

test('WebGL pace: summing the whole scene, each experiment moves in proportion to the speed', () => {
  for (const experiment of WEBGL_EXPERIMENTS) {
    const total = (speed: number) => {
      let sum = 0;
      for (const [key, distance] of TRAVEL.get(experiment)!.get(speed)!) {
        if (!(`${experiment}/${key}` in EXCEPTIONS)) sum += distance;
      }
      return sum;
    };
    for (const speed of SPEEDS) {
      const ratio = total(speed) / total(1) / speed;
      assert.ok(ratio >= 0.5 && ratio <= 2, `${experiment}: speed ${speed} moves ${ratio.toFixed(2)}× the request`);
    }
  }
});

test('WebGL pace: in contours, the step of the gradients\' turn follows the speed', () => {
  const pace = (speed: number) => {
    const props = webglLoopSchema.parse({experiment: 'contours', speed, durationSeconds: DURATION_SECONDS});
    return getWebGLScene(props, 0, getCompositionMetadata(props).durationInFrames).find((element) => element.kind === 'swing')!.pace as number;
  };
  for (const speed of SPEEDS) {
    const ratio = pace(speed) / pace(1) / speed;
    assert.ok(ratio >= 0.5 && ratio <= 2, `speed ${speed}: ${ratio.toFixed(2)}× the request`);
  }
});
