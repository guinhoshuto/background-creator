import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {isValidElement} from 'react';
import {catalogFixtureAssets, planFixtures} from '../scripts/validate-fixtures';
import {
  BANDS_ALPHA_MESSAGE, GROOVE_PATTERNS, getGrooveFlowTurns, getGrooveFragmentShader, getGrooveScene, getGrooveSwayTurns, getGrooveUniforms, grooveLoopSchema,
} from '../src/backgrounds/GrooveLoop';
import {
  GROOVE_BACK_FLOWERS, GROOVE_BANDS, GROOVE_BANDS_PERIOD, GROOVE_FLOWERS, GROOVE_MERGE, GROOVE_SCHEMES, GROOVE_SLOT, GROOVE_WELLS,
} from '../src/backgrounds/groove/layout';
import {GROOVE_GLSL} from '../src/backgrounds/groove/shader';
import {GLSL_MAIN, GLSL_PRELUDE} from '../src/backgrounds/webgl/glsl';
import {backgroundCatalog, getOpenGlRenderer} from '../src/catalog';
import {RemotionRoot} from '../src/Root';
import {getCompositionMetadata} from '../src/settings';
import {findComposition} from './helpers/find-composition';

const COMPONENTS: Record<string, number> = {float: 1, vec2: 2, vec3: 3, vec4: 4, int: 1, uint: 1};

const declaredUniforms = (source: string) => new Map([...source.matchAll(/^\s*uniform\s+(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;/gm)]
  .map((match) => [match[2]!, COMPONENTS[match[1]!]! * Number(match[3] ?? 1)]));

const uniformsAt = (input: object, frame: number, length = 720) => {
  const props = grooveLoopSchema.parse(input);
  return getGrooveUniforms(props, getGrooveScene(props, frame, length), 1920, 1080) as Record<string, number[]>;
};

test('Groove: Studio, catalog and the first preset share the twelve-second full HD print', () => {
  const defaults = grooveLoopSchema.parse({});
  const metadata = getCompositionMetadata(defaults);
  assert.deepEqual(metadata, {width: 1920, height: 1080, fps: 60, durationInFrames: 720});
  assert.deepEqual(backgroundCatalog.GrooveLoop.defaultProps, defaults);
  assert.equal(getOpenGlRenderer(backgroundCatalog.GrooveLoop), 'angle');
  const preset: unknown = JSON.parse(readFileSync(new URL('../presets/groove-bands-orange-teal.json', import.meta.url), 'utf8'));
  assert.deepEqual(grooveLoopSchema.strict().parse(preset), {...defaults, outputFormat: 'mp4'});
  type CompositionProps = typeof metadata & {id: string; defaultProps: typeof defaults; schema: typeof grooveLoopSchema};
  const composition = findComposition<CompositionProps>(RemotionRoot(), 'GrooveLoop');
  assert.ok(isValidElement<CompositionProps>(composition), 'the composition must be registered in Studio');
  assert.equal(composition.props.schema, grooveLoopSchema);
  assert.deepEqual(composition.props.defaultProps, defaults);
});

test('Groove: six presets, the two prints in the same three colour sets, spelling out every control', () => {
  const directory = new URL('../presets/', import.meta.url);
  const names = readdirSync(directory).filter((file) => /^groove-.*\.json$/.test(file)).sort();
  const sets = ['green-mustard', 'orange-teal', 'tomato-pink'];
  assert.deepEqual(names, GROOVE_PATTERNS.flatMap((pattern) => sets.map((set) => `groove-${pattern}-${set}.json`)));
  const read = (name: string) => JSON.parse(readFileSync(new URL(name, directory), 'utf8')) as Record<string, unknown>;
  for (const name of names) {
    const raw = read(name);
    assert.deepEqual(Object.keys(raw).sort(), Object.keys(grooveLoopSchema.strict().parse(raw)).sort(), `${name}: every key`);
    assert.equal(raw.pattern, name.split('-')[1], name);
  }
  for (const set of sets) {
    assert.deepEqual({...read(`groove-flowers-${set}.json`), pattern: 'bands'}, read(`groove-bands-${set}.json`), `${set}: same colours in both prints`);
  }
});

test('Groove: controls accept their boundaries and reject invalid values', () => {
  for (const [key, [min, max]] of Object.entries({speed: [0, 3], halftone: [0, 1], grain: [0, 1]} as Record<string, [number, number]>)) {
    for (const value of [min - 0.01, max + 0.01, Number.NaN, String(min)]) assert.equal(grooveLoopSchema.safeParse({[key]: value}).success, false, `${key}: ${value}`);
    for (const value of [min, max]) assert.equal(grooveLoopSchema.safeParse({[key]: value}).success, true, `${key}: ${value}`);
  }
  // Every colour has its place in the drawing: four or six would shift them.
  for (const key of ['colors', 'shades']) {
    for (const count of [4, 6]) assert.equal(grooveLoopSchema.safeParse({[key]: Array.from({length: count}, () => '#123456')}).success, false, `${key}: ${count}`);
  }
  assert.equal(grooveLoopSchema.safeParse({pattern: 'tracks'}).success, false);
});

test('Groove: only the flowers export alpha; the bands refuse it, and validate:exports samples them opaque', () => {
  const refused = grooveLoopSchema.safeParse({pattern: 'bands', transparent: true});
  assert.deepEqual(refused.error?.issues.map(({path, message}) => [path, message]), [[['transparent'], BANDS_ALPHA_MESSAGE]]);
  assert.equal(grooveLoopSchema.safeParse({pattern: 'bands', transparent: false}).success, true);
  assert.equal(grooveLoopSchema.safeParse({pattern: 'flowers', transparent: true}).success, true);
  const fixtures = (props?: Record<string, unknown>) => planFixtures({
    assets: catalogFixtureAssets(), kinds: ['background'], composition: 'GrooveLoop', presets: false, pairs: [], durationSeconds: 0.4,
    ...(props === undefined ? {} : {props: {label: 'flowers', props}}),
  });
  assert.ok(fixtures().length > 0 && fixtures().every(({profile}) => !profile.transparent));
  assert.ok(fixtures()[0]!.notes.some((note) => note.includes(BANDS_ALPHA_MESSAGE)));
  assert.ok(fixtures({pattern: 'flowers'}).some(({profile}) => profile.transparent && profile.format === 'webm'));
});

test('Groove: the shader declares exactly the uniforms the scene delivers', () => {
  const declared = declaredUniforms(getGrooveFragmentShader());
  for (const input of [{}, {pattern: 'flowers'}, {speed: 0, seed: -99}, {speed: 3, halftone: 0, grain: 1}]) {
    for (const frame of [0, 137, 719]) {
      const uniforms = uniformsAt(input, frame);
      assert.deepEqual(Object.keys(uniforms).sort(), [...declared.keys()].sort());
      for (const [name, value] of Object.entries(uniforms)) {
        const values = [value].flat();
        assert.equal(values.length, declared.get(name), `${name}: number of values`);
        assert.ok(values.every(Number.isFinite), `${name}: finite values`);
      }
    }
  }
});

test('Groove: time reaches the shader only through the scene, and the GLSL stays portable', () => {
  const source = getGrooveFragmentShader();
  const own = source.slice(GLSL_PRELUDE.length, source.length - GLSL_MAIN.length);
  for (const forbidden of [/43758/, /\bfract\s*\(\s*sin\b/, /\biTime\b/, /\buniform\s+\w+\s+\w*time\w*/i, /\bdFd[xy]\b|\bfwidth\b/]) {
    assert.doesNotMatch(own, forbidden, `${forbidden}`);
  }
  for (const match of own.matchAll(/\b(?:float|int|uint|bool|vec[234]|mat[234])\s+(\w+)\s*[=;,[(]/g)) {
    assert.ok(!['half', 'patch', 'sample', 'input', 'output', 'filter', 'common', 'partition', 'active', 'round', 'fixed', 'long', 'short',
      'double', 'flat', 'smooth', 'cross', 'distance', 'length', 'step', 'sign', 'texture'].includes(match[1]!), `"${match[1]}" is reserved or built in`);
  }
  for (const file of ['../src/backgrounds/GrooveLoop.tsx', '../src/backgrounds/groove/shader.ts', '../src/backgrounds/groove/layout.ts']) {
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /Math\.random|Date\.now|new Date|performance\.now|requestAnimationFrame/, file);
  }
});

test('Groove: a set goes by every 6 seconds and a breath takes 12, in whole turns per cycle', () => {
  for (const [speed, durationSeconds, flow, sway] of [[1, 12, 2, 1], [1, 6, 1, 1], [2, 12, 4, 2], [0.5, 12, 1, 1], [1, 60, 10, 5], [0.05, 3.7, 1, 1], [0, 12, 0, 0]] as const) {
    assert.equal(getGrooveFlowTurns({speed, durationSeconds}), flow, `flow at speed ${speed}, ${durationSeconds} s`);
    assert.equal(getGrooveSwayTurns({speed, durationSeconds}), sway, `sway at speed ${speed}, ${durationSeconds} s`);
  }
});

test('Groove: frame 0 of the approved seed is the approved still, and the flow runs outwards', () => {
  const [flow, petals, breathCos, breathSin] = uniformsAt({}, 0).uClock!;
  assert.deepEqual([flow, petals, breathCos, breathSin], [0, 0, 1, 0]);
  assert.deepEqual(uniformsAt({pattern: 'flowers'}, 0).uFlowerLook!.slice(0, 6), [0, 1, 0, 2, -1, 0.3]);
  // 720 frames, two sets: a tenth of a turn is 36 frames for the bands and 72 for the petals.
  const later = uniformsAt({}, 36).uClock!;
  assert.ok(Math.abs(later[0]! - 0.1) < 1e-9, 'the flow advances');
  assert.ok(Math.abs(later[1]! - 0.05) < 1e-9, 'the petals advance');
  assert.ok(Math.abs(later[3]! - Math.sin(Math.PI / 10)) < 1e-9, 'the breath turns the same way');
  assert.match(getGrooveFragmentShader(), /bandField\(px\) \+ 400\.0 - PERIOD \* uClock\.x/, 'minus: a band moves away from its centre');
  assert.match(getGrooveFragmentShader(), /petal\.z - 3\.0 \* width \* \(uClock\.x \+ uFlowerLook\[top\]\.z\)/, 'minus: a ring opens from the eye');
  assert.match(getGrooveFragmentShader(), /- uFlowerLook\[k\]\.y \* petal \* uClock\.y/, 'the turn of each flower follows its own sign');
  // Another seed starts elsewhere, and moves the rings of every flower.
  const other = uniformsAt({seed: 5}, 0);
  assert.notEqual(other.uClock![0], 0);
  const phases = (look: number[]) => look.filter((_, index) => index % 3 === 2);
  const approved = phases(uniformsAt({}, 0).uFlowerLook!);
  assert.ok(phases(other.uFlowerLook!).every((phase, index) => phase !== approved[index]));
});

test('Groove: each colour reaches the shader followed by its own shade, and the ink is the background', () => {
  const tones = uniformsAt({}, 0).uTones!.map((value) => Math.round(value * 255));
  assert.deepEqual(tones.slice(0, 12), [0xE2, 0x61, 0x1F, 0xB8, 0x43, 0x0F, 0xFB, 0xE6, 0xBE, 0xEF, 0xC2, 0x7A]);
  assert.deepEqual(tones.slice(24, 30), [0xA9, 0x3A, 0x12, 0x7C, 0x25, 0x09]);
  assert.ok(uniformsAt({backgroundColor: '#000000'}, 0).uBackground!.every((value) => value === 0));
});

test('Groove: speed 0 holds the picture still', () => {
  assert.deepEqual(uniformsAt({speed: 0}, 239), uniformsAt({speed: 0}, 0));
});

// The bands, drawn again in TypeScript from the same data: what the checks below measure.
const smoothMin = (a: number, b: number) => {
  const h = Math.max(GROOVE_MERGE - Math.abs(a - b), 0) / GROOVE_MERGE;
  return Math.min(a, b) - h * h * GROOVE_MERGE * 0.25;
};
const field = (x: number, y: number, breath: number) => {
  const [c, s] = [Math.cos(breath), Math.sin(breath)];
  const u = x + 46 * Math.sin(y * 0.0085 + 1 + 0.5 * s) + 26 * Math.sin(x * 0.011 + y * 0.004 + 0.6 * c);
  const v = y + 44 * Math.sin(x * 0.0068 + 0.6 + 0.5 * c) + 24 * Math.sin(y * 0.013 - x * 0.003 + 0.6 * s);
  const [a, b] = [Math.abs(u - GROOVE_SLOT.x) - GROOVE_SLOT.spine, Math.abs(v - GROOVE_SLOT.y)];
  let d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - GROOVE_SLOT.radius;
  for (const well of GROOVE_WELLS) d = smoothMin(d, Math.hypot(u - well.x, v - well.y) * well.squeeze - well.radius);
  return d;
};

test('Groove: no single colour of the bands spreads over a wide patch, at any moment', () => {
  const step = 10;
  const [columns, rows] = [192, 108];
  const bandAt = (distance: number) => {
    let left = ((distance % GROOVE_BANDS_PERIOD) + GROOVE_BANDS_PERIOD) % GROOVE_BANDS_PERIOD;
    let band = 0;
    while (left >= GROOVE_BANDS[band]!.width) left -= GROOVE_BANDS[band++]!.width;
    return band;
  };
  let widest = 0;
  for (let moment = 0; moment < 24; moment++) {
    const turn = moment / 24;
    const bands = Array.from({length: rows * columns}, (_, index) =>
      bandAt(field((index % columns) * step + 5, Math.floor(index / columns) * step + 5, turn * Math.PI * 2) + 400 - GROOVE_BANDS_PERIOD * 2 * turn));
    // The largest square of one colour ending at each cell.
    const side = new Array<number>(rows * columns).fill(1);
    for (let index = 0; index < bands.length; index++) {
      const band = bands[index];
      if (index < columns || index % columns === 0 || bands[index - 1] !== band || bands[index - columns] !== band || bands[index - columns - 1] !== band) continue;
      side[index] = 1 + Math.min(side[index - 1]!, side[index - columns]!, side[index - columns - 1]!);
      widest = Math.max(widest, side[index]! * step);
    }
  }
  // 170 today; 180 without the three small centres, 190 and more with a looser merge.
  assert.ok(widest <= 170, `${widest} px square of one colour`);
});

test('Groove: the drawing data is what the owner approved', () => {
  assert.equal(GROOVE_BANDS_PERIOD, 284);
  assert.deepEqual(GROOVE_BANDS.map(({width, color}) => [width, color]), [[58, 0], [34, 1], [70, 2], [44, 3], [52, 4], [26, 1]]);
  assert.deepEqual(GROOVE_SCHEMES, [[0, 1, 2], [3, 1, 4], [2, 1, 3], [1, 0, 4], [4, 3, 1], [1, 2, 0]]);
  assert.equal(GROOVE_FLOWERS.length, 18);
  assert.equal(GROOVE_BACK_FLOWERS.length, 16);
  // Two neighbours of a scheme never share a colour, so every ring reads.
  for (const scheme of GROOVE_SCHEMES) assert.equal(new Set(scheme).size, 3);
  // Depth: big flowers behind, small in front, in both directions of turn, from one end of the scale to the other.
  const radii = GROOVE_FLOWERS.map(({radius}) => radius);
  assert.ok(Math.max(...radii) / Math.min(...radii) > 4, 'varied scale');
  assert.ok(Math.min(...radii.slice(0, 5)) > Math.max(...radii.slice(9)), 'the big ones are drawn first');
  for (const flowers of [GROOVE_FLOWERS, GROOVE_BACK_FLOWERS]) {
    const turned = flowers.reduce((sum, {turn}) => sum + turn, 0);
    assert.ok(Math.abs(turned) <= 4 && flowers.some(({turn}) => turn === -1), 'they turn both ways');
  }
});

test('Groove: the drawing is the one the owner saw; a change to it needs a new look at the stills', () => {
  const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
  // No GPU runs here, so nothing else notices a flipped lean, shadow or halftone. After an intended change, look at
  // both prints (npm run stills -- tests/determinism-groove.json writes them) and only then update the digest.
  assert.equal(digest(JSON.stringify([GROOVE_BANDS, GROOVE_SLOT, GROOVE_WELLS, GROOVE_MERGE, GROOVE_SCHEMES, GROOVE_FLOWERS, GROOVE_BACK_FLOWERS])), 'fb65fb99f8a5db87');
  assert.equal(digest(GROOVE_GLSL.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')), '7f734ccd759e223b');
});
