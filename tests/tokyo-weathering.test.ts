import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {ageTokyoSign} from '../src/backgrounds/tokyo/details';
import {addTokyoPaperLanterns, paperRadius, ribProfile} from '../src/backgrounds/tokyo/lanterns';
import {createTokyoSignFace, signCanvasSize} from '../src/backgrounds/tokyo/signs';
import {
  tokyoPaintChips,
  TW_PATCH_GLSL,
  TW_TURN,
  twBend,
  twHash,
  twNoise,
  twPatchNoise,
  twTurn,
} from '../src/backgrounds/tokyo/weather-noise';
import {applyTokyoWeathering, TOKYO_WEATHERING_KEY, tokyoWeatheringShader} from '../src/backgrounds/tokyo/weathering';
import {createSeededRandom} from '../src/loop';

const close = (actual: number, expected: number, message: string, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not ${expected}`);
const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};
// Scattered, repeatable sample positions in metres, on both sides of the avenue.
const samples = Array.from({length: 400}, (_, i) => [Math.sin(i * 12.9) * 40 + i * 0.077, Math.cos(i * 3.3) * 20, Math.cos(i * 7.1) * 40 - i * 0.131] as const);

type Field = (x: number, y: number, z: number) => number;
/** Share of a mask's edge length that runs within 15 degrees of the world axes, on a horizontal plane. */
const axisAlignedEdgeShare = (field: Field, x0: number, z0: number, span: number, steps: number, y: number) => {
  const size = steps + 1, step = span / steps;
  const grid = new Float64Array(size * size);
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) grid[i * size + j] = field(x0 + i * step, y, z0 + j * step);
  let aligned = 0, total = 0;
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
    const here = grid[i * size + j]!;
    const dx = grid[(i + 1) * size + j]! - here, dz = grid[i * size + j + 1]! - here;
    const magnitude = Math.hypot(dx, dz);
    if (magnitude < 0.02) continue;
    const angle = (Math.abs(Math.atan2(dz, dx)) * 180 / Math.PI) % 90;
    total += magnitude;
    if (Math.min(angle, 90 - angle) < 15) aligned += magnitude;
  }
  return aligned / total;
};
const coverage = (field: Field, x0: number, x1: number, z0: number, z1: number, step: number, y: number) => {
  let sum = 0, count = 0;
  for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) { sum += field(x, y, z); count++; }
  return sum / count;
};

type Gradient = {kind: string; args: unknown[]; stops: [number, string][]; addColorStop: (offset: number, color: string) => void};
type Recorded = {name: string; args: number[]; fillStyle: unknown; strokeStyle: unknown; lineWidth: unknown};
/** A canvas whose 2D context records every call with the styles in force; nothing is rasterized. */
const recordingCanvas = () => {
  const calls: Recorded[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy({}, {
    get: (_target, key) => {
      const name = String(key);
      if (name in state) return state[name];
      return (...args: number[]) => {
        calls.push({name, args, fillStyle: state.fillStyle, strokeStyle: state.strokeStyle, lineWidth: state.lineWidth});
        if (!name.startsWith('create')) return undefined;
        const stops: [number, string][] = [];
        const gradient: Gradient = {kind: name, args, stops, addColorStop: (offset, color) => { stops.push([offset, color]); }};
        return gradient;
      };
    },
    set: (_target, key, value) => { state[String(key)] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const canvas = {width: 0, height: 0, getContext: () => ctx};
  return {calls, ctx, canvas, named: (name: string) => calls.filter((call) => call.name === name)};
};
const withDocument = <T>(run: (canvases: ReturnType<typeof recordingCanvas>[]) => T): T => {
  const canvases: ReturnType<typeof recordingCanvas>[] = [];
  const scope = globalThis as {document?: unknown};
  const previous = scope.document;
  scope.document = {createElement: () => { const created = recordingCanvas(); canvases.push(created); return created.canvas; }};
  try { return run(canvases); } finally { scope.document = previous; }
};

test('Tokyo weathering hash and value noise match the reference values', () => {
  // From an independent port of the shader's PCG (the axis meter that measured the square chips).
  close(twHash(0, 0, 0), 0.19095563888549805, 'origin cell', 1e-15);
  close(twHash(3, -7, 11), 0.2630927562713623, 'mixed-sign cell', 1e-15);
  close(twHash(-1, -1, -1), 0.8240096569061279, 'negative cell', 1e-15);
  close(twHash(-42, 5, -9), 0.851277232170105, 'far negative cell', 1e-15);
  close(twNoise(0.25, 0.5, 0.75), 0.18655119268669296, 'inside the origin cell', 1e-12);
  close(twNoise(-3.3, 7.1, -0.6), 0.39514640540098944, 'inside a negative cell', 1e-12);
  close(twNoise(12.75, -4.25, 8.5), 0.7084856660549121, 'inside a far cell', 1e-12);
  close(twNoise(3, -7, 11), 0.2630927562713623, 'a lattice node is its own hash', 1e-15);
  for (const [x, y, z] of samples) {
    const value = twNoise(x, y, z);
    assert.ok(value >= 0 && value < 1, `noise stays in [0, 1) at ${x}, ${y}, ${z}`);
    assert.equal(twNoise(x, y, z), value, 'noise has no state');
  }
});

test('Tokyo patch turn is orthonormal, in GLSL column order, and keeps lengths', () => {
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const dot = TW_TURN[a * 3]! * TW_TURN[b * 3]! + TW_TURN[a * 3 + 1]! * TW_TURN[b * 3 + 1]! + TW_TURN[a * 3 + 2]! * TW_TURN[b * 3 + 2]!;
    close(dot, a === b ? 1 : 0, `columns ${a} and ${b}`, 1e-6);
  }
  assert.deepEqual(twTurn(1, 0, 0), [0, 0.8, 0.6]);
  assert.deepEqual(twTurn(0, 1, 0), [-0.8, 0.36, -0.48]);
  assert.deepEqual(twTurn(0, 0, 1), [-0.6, -0.48, 0.64]);
  for (const [x, y, z] of samples) {
    close(Math.hypot(...twTurn(x, y, z)), Math.hypot(x, y, z), 'a turn keeps the footprint the filter measures', 1e-9);
  }
  // No lattice axis may stay on a street axis: that is what drew the squares.
  for (const axis of [twTurn(1, 0, 0), twTurn(0, 1, 0), twTurn(0, 0, 1)]) {
    assert.ok(Math.max(...axis.map(Math.abs)) < 0.85, `a world axis stays on a lattice axis: ${axis}`);
  }
});

test('Tokyo patch bend is centred, bounded, coarse and different on each axis', () => {
  let largest = 0, apart = 0;
  for (const [x, y, z] of samples) {
    const bend = twBend(x, y, z);
    // The bend samples the lattice at 0.45 of the field's frequency and moves it by up to 0.45 cell.
    close(bend[0], (twNoise(x * 0.45 + 31.7, y * 0.45 + 3.1, z * 0.45 + 11.9) - 0.5) * 0.9, 'bend x', 1e-12);
    close(bend[1], (twNoise(x * 0.45 + 71.3, y * 0.45 + 29.4, z * 0.45 + 3.2) - 0.5) * 0.9, 'bend y', 1e-12);
    close(bend[2], (twNoise(x * 0.45 + 7.3, y * 0.45 + 19.4, z * 0.45 + 53.2) - 0.5) * 0.9, 'bend z', 1e-12);
    for (const component of bend) {
      assert.ok(Math.abs(component) <= 0.45, `a border moves by at most 0.45 cell, not ${component}`);
      largest = Math.max(largest, Math.abs(component));
    }
    apart += (Math.abs(bend[0] - bend[1]) + Math.abs(bend[1] - bend[2]) + Math.abs(bend[0] - bend[2])) / 3;
    const [qx, qy, qz] = [0.8 * -y + 0.6 * -z, 0.8 * x + 0.36 * y - 0.48 * z, 0.6 * x - 0.48 * y + 0.64 * z];
    const turned = twBend(qx, qy, qz);
    close(twPatchNoise(x, y, z), twNoise(qx + turned[0], qy + turned[1], qz + turned[2]), 'patch noise is the bent, turned lattice', 1e-9);
  }
  assert.ok(largest > 0.3, `the bend reaches a third of a cell somewhere, not only ${largest}`);
  assert.ok(apart / samples.length > 0.1, `the three axes bend apart, not along one diagonal: ${apart / samples.length}`);
});

test('Tokyo paint chips leave the street axes and keep their coverage', () => {
  // The crossing: paint at y = 0.036 m, x from -6 to 6 m, z from 2.7 to 9.3 m.
  const paintY = 0.036;
  const wash = (x: number, y: number, z: number) => twNoise(x * 0.36 + 13.2, y * 0.23 + 4.8, z * 0.31 + 31.7);
  const squareChips: Field = (x, y, z) =>
    smoothstep(0.58, 0.74, twNoise(x * 11.5 + 5.4, y * 11.5 + 72.6, z * 11.5 + 91.7) * 0.7 + wash(x, y, z) * 0.3);
  const before = axisAlignedEdgeShare(squareChips, -1.5, 4.5, 3, 500, paintY);
  const after = axisAlignedEdgeShare(tokyoPaintChips, -1.5, 4.5, 3, 500, paintY);
  assert.ok(before > 0.55, `the meter sees the old square chips: ${before}`);
  assert.ok(after < 0.45, `chip borders within 15 degrees of the street axes: ${after}`);

  const covered = coverage(tokyoPaintChips, -6, 6, 2.7, 9.3, 0.02, paintY);
  const coveredBefore = coverage(squareChips, -6, 6, 2.7, 9.3, 0.02, paintY);
  assert.ok(covered >= 0.16 && covered <= 0.22, `chips cover 19% of the crossing, give or take 3 points: ${covered}`);
  assert.ok(Math.abs(covered - coveredBefore) <= 0.03, `the wear did not change in amount: ${coveredBefore} to ${covered}`);
  for (const [x, y, z] of samples) {
    const chips = tokyoPaintChips(x, y, z);
    assert.ok(chips >= 0 && chips <= 1, `chips are a share: ${chips}`);
  }
});

const stripComments = (glsl: string) => glsl.replace(/\/\/[^\n]*/g, '');

test('Tokyo weathering shader is assembled from the tested constants', () => {
  const {functions, fragment} = tokyoWeatheringShader;
  assert.ok(functions.includes(TW_PATCH_GLSL), 'the patch noise in the shader is the text built from the twin');
  assert.ok(functions.includes('const mat3 TW_TURN = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);'));
  assert.ok(functions.includes('vec3 low = q * 0.45;'));
  assert.ok(functions.includes('twFilteredNoise(low + vec3(31.7, 3.1, 11.9)),'));
  assert.ok(functions.includes('twFilteredNoise(low + vec3(71.3, 29.4, 3.2)),'));
  assert.ok(functions.includes('twFilteredNoise(low + vec3(7.3, 19.4, 53.2))) - 0.5) * 0.9;'));
  assert.ok(functions.includes('vec3 q = TW_TURN * p;\n  return twFilteredNoise(q + twBend(q));'));
  // GLSL ES 3.00 does not convert an int to a float: every number in the built text has a point.
  assert.deepEqual(stripComments(TW_PATCH_GLSL).match(/(?<![\w.])\d+(?![\w.])/g), null);

  for (const field of ['mottling', 'plaster', 'patches', 'edge', 'chipField', 'haze', 'roomShade']) {
    assert.ok(fragment.includes(`float ${field} = twPatchNoise(p * `), `${field} meets a threshold, so it is patch noise`);
  }
  assert.equal(fragment.match(/twPatchNoise\(/g)?.length, 7);
  // Vertical on purpose, or with no threshold: these keep the world axes.
  assert.ok(fragment.includes('float wash = twFilteredNoise(p * vec3(0.36, 0.23, 0.31) + vec3(13.2, 4.8, 31.7));'));
  assert.ok(fragment.includes('float grain = twFilteredNoise(p * 24.0'));
  assert.ok(fragment.includes('float runoff = smoothstep(0.49, 0.77, twFilteredNoise(streakDomain'));
  assert.ok(fragment.includes('float trails = twFilteredNoise(p * vec3(19.0, 0.85, 19.0)'));
  // The same frequencies, offsets and thresholds as before the turn.
  assert.ok(fragment.includes('float mottling = twPatchNoise(p * 2.7 + vec3(43.1, 19.6, 8.2));'));
  assert.ok(fragment.includes('float chipField = twPatchNoise(p * 11.5 + vec3(5.4, 72.6, 91.7));'));
  assert.ok(fragment.includes('float chips = smoothstep(0.58, 0.74, chipField * 0.7 + wash * 0.3);'));
  assert.equal(TOKYO_WEATHERING_KEY, 'tokyo-weathering-v4');
});

test('Tokyo weathering compiles into a fragment that declares what it calls', () => {
  const material = new THREE.MeshStandardMaterial({name: 'paint'});
  const baseKey = material.customProgramCacheKey();
  const weathering = applyTokyoWeathering(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material), [[1, 0.5, 0.2], [0.9, 0.7, 0.5], [0.5, 0.7, 0.8]]);
  assert.equal(material.customProgramCacheKey(), `${baseKey}|tokyo-weathering-v4`);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  material.onBeforeCompile(shader as never, undefined as never);
  weathering.dispose();
  const glsl = stripComments(shader.fragmentShader);
  for (const leak of ['undefined', 'NaN', '${', '[object']) assert.ok(!glsl.includes(leak), `the template leaked ${leak}`);
  for (const [open, shut] of [['(', ')'], ['{', '}']] as const) {
    assert.equal(glsl.split(open).length, glsl.split(shut).length, `unbalanced ${open}${shut}`);
  }
  // Every identifier of ours is declared, with a type, before its first use.
  const names = new Set(glsl.match(/\b(?:tw[A-Z]|TW_|uTokyoWeather|vTokyoWeather)\w*/g));
  for (const expected of ['twPcg', 'twHash', 'twNoise', 'twFilteredNoise', 'TW_TURN', 'twBend', 'twPatchNoise', 'twHeight', 'twGlassTransmission']) {
    assert.ok(names.has(expected), `${expected} is in the compiled fragment`);
  }
  for (const name of names) {
    const declared = new RegExp(`\\b(?:float|vec2|vec3|uint|mat3)\\s+${name}\\b`).exec(glsl);
    assert.ok(declared, `${name} is never declared`);
    assert.ok(declared.index < glsl.indexOf(name), `${name} is used before its declaration`);
  }
  // Within the functions, a callee comes before its caller.
  const order = ['twPcg', 'twHash', 'twNoise', 'twFilteredNoise', 'twBend', 'twPatchNoise'].map((name) => glsl.search(new RegExp(`\\b\\w+ ${name}\\(`)));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order.every((index) => index >= 0 && index < glsl.indexOf('float twHeight = 0.0;')));
});

test('Tokyo lantern ribs are a soft, periodic band that leaves the paper lit', () => {
  for (let rib = 1; rib <= 15; rib++) {
    close(ribProfile(rib / 16), 0.1, `rib ${rib} peaks at a tenth`, 1e-12);
    // A quarter of the way to the next rib the cosine is at its mean: 0.1 * 0.5 ** 3.
    if (rib < 15) close(ribProfile((rib + 0.25) / 16), 0.0125, `shoulder of rib ${rib}`, 1e-12);
    if (rib < 15) close(ribProfile((rib + 0.5) / 16), 0, `bare paper after rib ${rib}`, 1e-12);
  }
  let sum = 0;
  for (let i = 0; i <= 2000; i++) {
    const v = i / 2000;
    const shade = ribProfile(v);
    assert.ok(shade >= 0 && shade <= 0.1 + 1e-12, `the texture gates emission: no more than a tenth at ${v}`);
    if (v > 1.5 / 16 && v < 13.5 / 16) close(ribProfile(v + 1 / 16), shade, `one rib spacing later at ${v}`, 1e-9);
    if (v > 1 / 16 && v < 2 / 16) sum += shade / 125;
  }
  // The mean of cos^6 over a turn is 5/16: at a distance a rib spacing averages to a 3% tone, not to dots.
  close(sum, 0.1 * 5 / 16, 'mean shade of one spacing', 2e-3);
  // The end ribs are under the collars.
  for (const v of [0, 0.4 / 16, 1 - 0.4 / 16, 1, -0.2, 1.3]) assert.equal(ribProfile(v), 0, `no rib at ${v}`);

  close(paperRadius(0), 0.42, 'open neck', 1e-12);
  close(paperRadius(1), 0.42, 'open foot', 1e-6);
  close(paperRadius(0.5), 1, 'belly', 1e-12);
  close(paperRadius(0.3), paperRadius(0.7), 'symmetric envelope', 1e-12);
});

test('Tokyo lanterns keep collars, cords and brackets, with the ribs in the paper and no rings', () => {
  const scene = new THREE.Scene();
  const canvases = withDocument((created) => { addTokyoPaperLanterns(scene); return created; });
  const meshes: THREE.Mesh[] = [];
  scene.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  const count = (pattern: RegExp) => meshes.filter((mesh) => pattern.test(mesh.name)).length;
  assert.equal(count(/-rib-/), 0, 'no rib meshes');
  assert.equal(meshes.filter((mesh) => mesh.geometry instanceof THREE.TorusGeometry).length, 0, 'no thin rings');
  assert.deepEqual(
    [count(/-paper$/), count(/-collar$/), count(/-cord$/), count(/-bracket$/), count(/-brace$/), count(/-wall-plate$/), count(/-mount-bolt$/)],
    [7, 14, 7, 7, 7, 7, 14]);
  assert.equal(meshes.length, 63);

  // The silhouette: the lathe keeps its belly and the fold between two ribs (7 mm on a 0.29 m lantern).
  const paper = meshes.find((mesh) => /-paper$/.test(mesh.name))!;
  paper.geometry.computeBoundingBox();
  const box = paper.geometry.boundingBox!;
  close(box.max.y - box.min.y, 1, 'envelope height', 1e-6);
  assert.ok(box.max.x > 1.005 && box.max.x < 1.02, `belly with its folds: ${box.max.x}`);
  const material = paper.material as THREE.MeshStandardMaterial;
  assert.equal(material.map, material.emissiveMap);
  assert.equal(material.map?.anisotropy, 8);

  assert.equal(canvases.length, 3);
  for (const {canvas, named} of canvases) {
    assert.deepEqual([canvas.width, canvas.height], [1024, 512]);
    const rects = named('fillRect').slice(1);
    assert.ok(rects.length > 200, 'the ribs are drawn');
    const rows = new Map<number, number>();
    for (const rect of rects) {
      assert.deepEqual([rect.args[0], rect.args[2], rect.args[3]], [0, 1024, 1], 'one full-width texel row at a time: no hard band');
      const colour = /^rgba\(61,42,25,(0\.\d{4})\)$/.exec(String(rect.fillStyle));
      assert.ok(colour, `rib ink: ${String(rect.fillStyle)}`);
      rows.set(rect.args[1]!, Number(colour[1]));
    }
    assert.equal(rows.size, rects.length, 'each row is shaded once');
    // 512 rows and 16 spacings: rib i sits between rows 32 i - 1 and 32 i, half a texel from each centre.
    const beside = 0.1 * (0.5 + 0.5 * Math.cos(Math.PI / 32)) ** 3;
    for (let rib = 1; rib <= 15; rib++) {
      close(rows.get(32 * rib - 1)!, beside, `row above rib ${rib}`, 1e-4);
      close(rows.get(32 * rib)!, beside, `row below rib ${rib}`, 1e-4);
      assert.ok(!rows.has(32 * rib + 16) || rows.get(32 * rib + 16)! < 1e-4, `bare paper after rib ${rib}`);
    }
    assert.ok([...rows.keys()].every((row) => row >= 16 && row < 496), 'no rib under the collars');
  }
});

test('Tokyo sign wear is sized in metres and keeps the seeded order of its marks', () => {
  const width = 256, height = 764, texelsPerMetre = 256 / 1.24, seed = 7;
  const drawn = recordingCanvas();
  ageTokyoSign(drawn.ctx, width, height, seed, texelsPerMetre);
  const random = createSeededRandom(seed + 8053);
  const rects = drawn.named('fillRect');
  assert.equal(rects.length, 150 + 4, '150 trails and the grime of four corners');
  for (let i = 0; i < 150; i++) {
    const x = random() * width, y = random() * height;
    const alpha = 0.07 + random() * 0.19;
    const trailWidth = (0.002 + random() * 0.01) * texelsPerMetre;
    const trailHeight = (0.02 + random() * 0.23) * texelsPerMetre;
    const rect = rects[i]!;
    [x, y, trailWidth, trailHeight].forEach((value, index) => close(rect.args[index]!, value, `trail ${i}, argument ${index}`));
    assert.ok(rect.args[2]! / texelsPerMetre <= 0.012 + 1e-12, 'a trail is at most 12 mm wide');
    assert.ok(rect.args[3]! / texelsPerMetre <= 0.25 + 1e-12, 'a trail is at most 25 cm long');
    const gradient = rect.fillStyle as Gradient;
    assert.equal(gradient.kind, 'createLinearGradient');
    [0, y, 0, y + trailHeight].forEach((value, index) => close(gradient.args[index] as number, value, `trail ${i} runs down its own length`));
    assert.deepEqual(gradient.stops, [[0, 'rgba(2,9,13,0)'], [0.25, `rgba(2,9,13,${alpha})`], [1, 'rgba(2,9,13,0)']]);
  }
  const moves = drawn.named('moveTo'), lines = drawn.named('lineTo'), strokes = drawn.named('stroke');
  assert.deepEqual([moves.length, lines.length, strokes.length], [26, 26, 26], '22 scratches and four fastener slots');
  for (let i = 0; i < 22; i++) {
    const x = random() * width, y = random() * height;
    const lineWidth = (0.004 + random() * 0.004) * texelsPerMetre;
    const endX = x + (random() - 0.5) * width * 0.18;
    const endY = y + random() * 0.03 * texelsPerMetre;
    close(moves[i]!.args[0]!, x, `scratch ${i} start x`); close(moves[i]!.args[1]!, y, `scratch ${i} start y`);
    close(lines[i]!.args[0]!, endX, `scratch ${i} end x`); close(lines[i]!.args[1]!, endY, `scratch ${i} end y`);
    close(strokes[i]!.lineWidth as number, lineWidth, `scratch ${i} width`);
    assert.equal(strokes[i]!.strokeStyle, i % 3 ? '#020a1048' : '#b1c0b22c');
  }
  // Fasteners 6 cm in from each corner, 1.6 cm in radius.
  const inset = 0.06 * texelsPerMetre;
  const arcs = drawn.named('arc');
  assert.equal(arcs.length, 4);
  [[inset, inset], [inset, height - inset], [width - inset, inset], [width - inset, height - inset]].forEach(([x, y], index) => {
    close(arcs[index]!.args[0]!, x!, `fastener ${index} x`); close(arcs[index]!.args[1]!, y!, `fastener ${index} y`);
    close(arcs[index]!.args[2]!, 0.016 * texelsPerMetre, `fastener ${index} radius`);
    // The slot across each head: 0.6 of the radius to either side, 0.3 of it thick.
    close(moves[22 + index]!.args[0]!, x! - 0.6 * 0.016 * texelsPerMetre, `fastener ${index} slot start`);
    close(lines[22 + index]!.args[0]!, x! + 0.6 * 0.016 * texelsPerMetre, `fastener ${index} slot end`);
    close(lines[22 + index]!.args[1]!, y!, `fastener ${index} slot is level`);
    close(strokes[22 + index]!.lineWidth as number, 0.3 * 0.016 * texelsPerMetre, `fastener ${index} slot width`);
  });

  // Twice the texels on the same panel: every mark keeps its size in metres.
  const doubled = recordingCanvas();
  ageTokyoSign(doubled.ctx, width * 2, height * 2, seed, texelsPerMetre * 2);
  for (const name of ['fillRect', 'moveTo', 'lineTo']) {
    doubled.named(name).forEach((call, index) => call.args.forEach((value, argument) =>
      close(value, drawn.named(name)[index]!.args[argument]! * 2, `${name} ${index} scales with the canvas`, 1e-6)));
  }
  doubled.named('arc').forEach((call, index) => close(call.args[2]!, arcs[index]!.args[2]! * 2, 'fastener radius scales'));

  const again = recordingCanvas();
  ageTokyoSign(again.ctx, width, height, seed, texelsPerMetre);
  assert.deepEqual(again.named('fillRect').map((call) => call.args), rects.map((call) => call.args), 'the seed reproduces the wear');
  const other = recordingCanvas();
  ageTokyoSign(other.ctx, width, height, seed + 1, texelsPerMetre);
  assert.notDeepEqual(other.named('fillRect')[0]!.args, rects[0]!.args, 'another sign wears differently');
});

test('Tokyo sign canvases follow the panel: blades 256, boards 1024, boards over 4 m 2048', () => {
  assert.deepEqual(signCanvasSize({vertical: true, width: 1.24, height: 3.7}), {width: 256, height: 764});
  assert.deepEqual(signCanvasSize({vertical: true, width: 5, height: 10}), {width: 256, height: 512});
  assert.deepEqual(signCanvasSize({vertical: false, width: 2, height: 0.5}), {width: 1024, height: 256});
  assert.deepEqual(signCanvasSize({vertical: false, width: 4, height: 1}), {width: 1024, height: 256});
  assert.deepEqual(signCanvasSize({vertical: false, width: 4.01, height: 1}).width, 2048);
  assert.deepEqual(signCanvasSize({vertical: false, width: 8.248, height: 0.85}), {width: 2048, height: 211});
  assert.deepEqual(signCanvasSize({vertical: false, width: 6.968, height: 0.85}), {width: 2048, height: 250});

  // The face uses that canvas, and sizes its wear by the texels in a metre of panel width.
  const faces = withDocument((created) => {
    const board = createTokyoSignFace({text: '食堂', color: '#f0d8a0', vertical: false, width: 2, height: 0.5}, 3);
    const wide = createTokyoSignFace({text: '地下鉄', color: '#9fd8c8', vertical: false, width: 8, height: 1}, 4);
    return {board, wide, created};
  });
  const [board, wide] = faces.created;
  assert.deepEqual([board!.canvas.width, board!.canvas.height], [1024, 256]);
  assert.deepEqual([wide!.canvas.width, wide!.canvas.height], [2048, 256]);
  assert.equal((faces.wide.texture.image as {width: number}).width, 2048);
  // 512 texels per metre on the board, 256 on the wide one: fasteners 6 cm in, 1.6 cm in radius.
  const boardBolt = board!.named('arc').at(-4)!;
  assert.deepEqual(boardBolt.args.slice(0, 3).map((value) => Math.round(value * 1000) / 1000), [30.72, 30.72, 8.192]);
  const wideBolt = wide!.named('arc').at(-4)!;
  assert.deepEqual(wideBolt.args.slice(0, 3).map((value) => Math.round(value * 1000) / 1000), [15.36, 15.36, 4.096]);
});
