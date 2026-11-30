import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {getTokyoPalette, TOKYO_WINDOW_TONES, tokyoWindowTone} from '../src/backgrounds/tokyo/palette';
import {applyTokyoWeathering, tokyoWeatheringShader} from '../src/backgrounds/tokyo/weathering';
import {
  tokyoPaneAttribute, tokyoPaneCell, tokyoPaneEmission, tokyoPaneLight, tokyoPaneProfile, tokyoPaneRoom, TW_PANE, TW_PANE_GLSL,
} from '../src/backgrounds/tokyo/windows';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const close = (actual: number, expected: number, message: string, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not ${expected}`);
const stripComments = (glsl: string) => glsl.replace(/\/\/[^\n]*/g, '');

// Six pane centres in metres with their hash cell (4 cells per metre) and three hashes: lit, lamp and
// brightness. The hashes were printed from the weathering `twHash` (tests/tokyo-weathering.test.ts
// pins it) with the offsets (1047, 1489, 1991), (57, 113, 29) and (131, 71, 211), and again by a Python
// port of the PCG, not from the module under test.
const PANES = [
  {centre: [9.85, 10.35, -12.5], cell: [39, 41, -50], lit: 0.118332, tone: 0.079933, level: 0.69699},
  {centre: [-9.85, 7.8, -30.25], cell: [-39, 31, -121], lit: 0.690924, tone: 0.665974, level: 0.762387},
  {centre: [3.2, 12.9, -20.11], cell: [13, 52, -80], lit: 0.036391, tone: 0.444849, level: 0.427754},
  {centre: [9.85, 5.25, -3], cell: [39, 21, -12], lit: 0.072544, tone: 0.01098, level: 0.881047},
  {centre: [-9.85, 23.1, -44], cell: [-39, 92, -176], lit: 0.992994, tone: 0.702047, level: 0.147744},
  {centre: [9.85, 15.45, -8.75], cell: [39, 62, -35], lit: 0.644472, tone: 0.107936, level: 0.824268},
] as const;
// The side walls of the street as the generator lays them out: a pane every 2.55 m up and about 1.9 m along.
const FACADE = [-1, 1].flatMap((side) => Array.from({length: 20}, (_, row) => Array.from({length: 50}, (_, col) =>
  ({row: side * (row + 1), centre: [side * 9.85, 5.25 + row * 2.55, -1 - col * 1.9] as const}))).flat());

test('Tokyo window constants stay in their physical ranges', () => {
  // Physical ranges: a pane is never brighter than its lamp, and the cap sits under the bloom threshold of 1.
  assert.ok(TW_PANE.level[0] > 0 && TW_PANE.level[0] < TW_PANE.level[1] && TW_PANE.level[1] <= TW_PANE.ceiling);
  assert.ok(TW_PANE.ceiling < 1);
  assert.ok(TW_PANE.tones[0] > 0.5 && TW_PANE.tones[0] < TW_PANE.tones[1] && TW_PANE.tones[1] < 1, 'tungsten is the common lamp');
});

test('Tokyo panes carry the centre and half-height of the box around each face', () => {
  // A side-wall pane (0.91 x 1.39 m at x = 9.85) and the tower's curtain wall (3.8 x 27 m), as indexed quads.
  const quad = (x: number, y: number, z: number, w: number, h: number) => [x, y - h, z + w, x, y - h, z - w, x, y + h, z - w, x, y + h, z + w];
  const positions = [...quad(9.85, 10.35, -12.5, 0.455, 0.695), ...quad(-2, 53, -110, 1.9, 13.5)];
  const panes = tokyoPaneAttribute(positions, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  assert.equal(panes.length, 8 * 4);
  for (let vertex = 0; vertex < 4; vertex++) {
    const [x, y, z, half] = panes.slice(vertex * 4, vertex * 4 + 4);
    close(x!, 9.85, 'pane centre x'); close(y!, 10.35, 'pane centre y'); close(z!, -12.5, 'pane centre z');
    close(half!, 0.695, 'pane half-height');
  }
  for (let vertex = 4; vertex < 8; vertex++) {
    close(panes[vertex * 4 + 1]!, 53, 'curtain wall centre y');
    assert.equal(panes[vertex * 4 + 3], 0, 'a 27 m face is not the window of a room');
  }
  // The same without an index, a face exactly at the limit, one just over it, and a flat face (no height, no room).
  const loose = tokyoPaneAttribute([0, 4, 0, 2, 4, 0, 2, 6, 0, 0, 4, 0, 2.01, 4, 0, 2.01, 5, 0, 0, 9, 0, 1, 9, 0, 1, 9, 1], null);
  assert.deepEqual([...loose.slice(0, 4)], [1, 5, 0, 1]);
  assert.deepEqual([...loose.slice(8, 12)], [1, 5, 0, 1]);
  close(loose[12]!, 1.005, 'centre of the wide face'); assert.equal(loose[15], 0);
  assert.deepEqual([...loose.slice(24, 28)], [0.5, 9, 0.5, 0]);
  assert.throws(() => tokyoPaneAttribute([0, 0, 0, 1, 0, 0], null), /whole triangles/);
  assert.throws(() => tokyoPaneAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0], [0, 1]), /whole triangles/);
});

test('Tokyo rooms take their hash cell, lamp and brightness from the pane centre', () => {
  for (const pane of PANES) {
    assert.deepEqual(tokyoPaneCell(pane.centre[0], pane.centre[1], pane.centre[2]), pane.cell);
    const tone = pane.tone < 0.62 ? 0 : pane.tone < 0.86 ? 1 : 2;
    for (const litWindows of [0.1, 0.3, 0.6, 0.9]) {
      const room = tokyoPaneRoom(pane.centre, litWindows);
      assert.equal(room.lit, pane.lit < litWindows, `pane ${pane.centre} at litWindows ${litWindows}`);
      assert.equal(room.tone, tone);
      close(room.level, 0.3 + 0.5 * pane.level, 'room level');
    }
  }
  assert.deepEqual(PANES.map((pane) => tokyoPaneRoom(pane.centre, 1).tone), [0, 1, 0, 0, 1, 0]);
  close(tokyoPaneRoom(PANES[0].centre, 1).level, 0.648495, 'level of the first pane');
  // Neighbours along a wall and across a floor sit in different cells.
  assert.notDeepEqual(tokyoPaneCell(9.85, 10.35, -12.5), tokyoPaneCell(9.85, 10.35, -13.41));
  assert.notDeepEqual(tokyoPaneCell(9.85, 10.35, -12.5), tokyoPaneCell(9.85, 12.9, -12.5));
  // Shop fronts stay out, at any setting: the cut is on the centre of the pane, 4 m up.
  assert.equal(tokyoPaneRoom([9.2, 1.8, -6], 1).lit, false);
  assert.equal(tokyoPaneRoom([9.2, 4, -6], 1).lit, false);
  assert.equal(tokyoPaneRoom([9.2, 4.01, -6], 1).lit, true);
});

test('Tokyo litWindows lights that share of the rooms, scattered, with three lamps and many levels', () => {
  const rooms = (litWindows: number) => FACADE.map((pane) => ({...pane, ...tokyoPaneRoom(pane.centre, litWindows)}));
  assert.equal(rooms(0).filter((room) => room.lit).length, 0, 'zero leaves every room dark');
  assert.equal(rooms(1).filter((room) => room.lit).length, FACADE.length);
  for (const share of [0.15, 0.3, 0.6]) {
    close(rooms(share).filter((room) => room.lit).length / FACADE.length, share, `lit share at ${share}`, 0.04);
  }
  // Raising the prop only adds rooms.
  const few = rooms(0.3), more = rooms(0.6);
  few.forEach((room, i) => assert.ok(!room.lit || more[i]!.lit));
  const lit = few.filter((room) => room.lit);
  // Tungsten, pale warm and cold fluorescent, in that order of frequency: 62%, 24% and 14%.
  const tones = [0, 1, 2].map((tone) => lit.filter((room) => room.tone === tone).length / lit.length);
  close(tones[0]!, 0.62, 'tungsten share', 0.05); close(tones[1]!, 0.24, 'pale warm share', 0.05); close(tones[2]!, 0.14, 'fluorescent share', 0.05);
  // Brightness is independent of the hash that lit the room: the lit rooms cover the whole range.
  const levels = lit.map((room) => room.level);
  assert.ok(Math.min(...levels) >= 0.3 && Math.min(...levels) < 0.32, `dimmest room ${Math.min(...levels)}`);
  assert.ok(Math.max(...levels) <= 0.8 && Math.max(...levels) > 0.78, `brightest room ${Math.max(...levels)}`);
  // Not a grid: every floor has lit and dark rooms, and no floor repeats the one below.
  const floors = new Map<number, string>();
  for (const room of few) floors.set(room.row, (floors.get(room.row) ?? '') + (room.lit ? '1' : '0'));
  for (const [row, pattern] of floors) {
    const count = pattern.split('1').length - 1;
    assert.ok(count >= 3 && count <= 30, `floor ${row} has ${count} lit rooms of 50`);
  }
  assert.equal(new Set(floors.values()).size, floors.size);
});

test('Tokyo room light is brighter under the ceiling, shaded at the sill and capped', () => {
  // By hand: (1 + 0.35 v) times 0.6 below v = -0.8, 1 above -0.45 and a smoothstep between.
  close(tokyoPaneProfile(1), 1.35, 'head'); close(tokyoPaneProfile(0.5), 1.175, 'upper half'); close(tokyoPaneProfile(0), 1, 'middle');
  close(tokyoPaneProfile(-0.45), 0.8425, 'top of the sill band'); close(tokyoPaneProfile(-0.625), 0.625, 'middle of the sill band');
  close(tokyoPaneProfile(-0.8), 0.432, 'foot of the sill band'); close(tokyoPaneProfile(-1), 0.39, 'sill');
  close(tokyoPaneProfile(3), 1.35, 'above the pane'); close(tokyoPaneProfile(-3), 0.39, 'below the pane');
  for (let v = -1; v < 1; v += 0.05) assert.ok(tokyoPaneProfile(v + 0.05) > tokyoPaneProfile(v), `the light rises with height at ${v}`);

  // The third pane: tungsten, level 0.3 + 0.5 * 0.427754 = 0.513877; half-height 0.7 m.
  const pane = [3.2, 12.9, -20.11, 0.7] as const;
  assert.equal(tokyoPaneLight(pane, 12.9, 1).tone, 0);
  close(tokyoPaneLight(pane, 12.9, 1).value, 0.513877, 'middle of the pane');
  close(tokyoPaneLight(pane, 13.6, 1).value, 0.693734, 'head of the pane');
  close(tokyoPaneLight(pane, 12.2, 1).value, 0.200412, 'sill of the pane');
  assert.equal(tokyoPaneLight(pane, 12.9, PANES[2].lit - 0.001).value, 0, 'dark below its hash');
  close(tokyoPaneLight(pane, 12.9, PANES[2].lit + 0.001).value, 0.513877, 'lit above its hash');
  assert.equal(tokyoPaneLight(pane, 12.9, 0).value, 0, 'litWindows 0 is no light at all');
  assert.equal(tokyoPaneLight([3.2, 12.9, -20.11, 0], 12.9, 1).value, 0, 'a face that is not a room stays dark');
  // The fourth pane is bright (level 0.740524): 0.99971 at the head without the cap.
  const bright = [9.85, 5.25, -3, 0.695] as const;
  close(tokyoPaneLight(bright, 5.25, 1).value, 0.740524, 'middle of the bright pane');
  close(tokyoPaneLight(bright, 5.945, 1).value, 0.9, 'head of the bright pane');
  for (const room of FACADE) {
    for (const v of [-1, 0, 0.6, 1]) {
      const {value} = tokyoPaneLight([...room.centre, 0.695], room.centre[1] + v * 0.695, 1);
      assert.ok(value > 0.1 && value <= 0.9, `light ${value} of a lit room`);
    }
  }
  // A pane smaller than the pixel fades out: all of it at half a metre per pixel, half at 0.75 m, none from 1 m.
  close(tokyoPaneLight(pane, 12.9, 1, 0.5).value, 0.513877, 'resolved pane');
  close(tokyoPaneLight(pane, 12.9, 1, 0.75).value, 0.2569385, 'half-resolved pane');
  assert.equal(tokyoPaneLight(pane, 12.9, 1, 1).value, 0);
  assert.equal(tokyoPaneLight(pane, 12.9, 1, 4).value, 0);

  // A pane shows its own emission or the room, whichever is brighter (Rec. 709), and never a blend of the two.
  const amber = [0.9, 0.486, 0.153] as const;
  const dimTube = [0.2, 0.27, 0.28] as const;
  const brightTube = [0.5, 0.65, 0.7] as const;
  assert.equal(tokyoPaneEmission(amber, dimTube), amber, 'luma 0.55 over 0.26: the amber pane keeps its light');
  assert.equal(tokyoPaneEmission(amber, brightTube), brightTube, 'luma 0.62 over 0.55: the room shows');
  assert.equal(tokyoPaneEmission(amber, [0, 0, 0]), amber, 'no room light, no change');
  const dark = [0, 0, 0] as const;
  assert.equal(tokyoPaneEmission(dark, dark), dark);
  // Green weighs most: a green room beats a red pane of the same value.
  assert.deepEqual(tokyoPaneEmission([0.5, 0, 0], [0, 0.5, 0]), [0, 0.5, 0]);
  assert.deepEqual(tokyoPaneEmission([0, 0.5, 0], [0, 0, 0.9]), [0, 0.5, 0]);
});

test('Tokyo window shader is assembled from the tested constants and stays out of the weathering branch', () => {
  const {functions, fragment, pane, emission} = tokyoWeatheringShader;
  assert.equal(pane, TW_PANE_GLSL);
  for (const line of [
    'vec3 twPaneLight = vec3(0.0);',
    'float paneFootprint = max(length(dFdx(vTokyoWeatherPosition)), length(dFdy(vTokyoWeatherPosition)));',
    'if (uTokyoWeatherProfile.x > 2.5 && vTokyoPane.w > 0.0 && vTokyoPane.y > 4.0) {',
    'ivec3 paneCell = ivec3(floor(vTokyoPane.xyz * 4.0 + 0.5));',
    'if (twHash(paneCell + ivec3(1047, 1489, 1991)) < uTokyoPaneLit) {',
    'float paneTone = twHash(paneCell + ivec3(57, 113, 29));',
    'float paneLevel = mix(0.3, 0.8, twHash(paneCell + ivec3(131, 71, 211)));',
    'float paneHeight = clamp((vTokyoWeatherPosition.y - vTokyoPane.y) / vTokyoPane.w, -1.0, 1.0);',
    'float paneProfile = (1.0 + 0.35 * paneHeight)\n      * mix(0.6, 1.0, smoothstep(-0.8, -0.45, paneHeight));',
    'float paneResolved = 1.0 - smoothstep(0.5, 1.0, paneFootprint);',
    'vec3 paneLamp = paneTone < 0.62 ? uTokyoPaneTones[0]\n      : (paneTone < 0.86 ? uTokyoPaneTones[1] : uTokyoPaneTones[2]);',
    'twPaneLight = paneLamp * min(paneLevel * paneProfile, 0.9) * paneResolved;',
  ]) assert.ok(pane.includes(line), `the pane shader lacks: ${line}`);
  // GLSL ES 3.00 does not convert an int to a float: outside ivec3 offsets and array indices, every number has a point.
  assert.deepEqual(stripComments(pane).replace(/ivec3\([^)]*\)|\[\d\]/g, '').match(/(?<![\w.])\d+(?![\w.])/g), null);
  // Room light is not ageing and does not move: no weathering amount, no clock.
  for (const word of ['uTokyoWeatherAmount', 'amount', 'phase', 'time', 'frame']) assert.ok(!pane.includes(word), `the pane shader reads ${word}`);
  for (const word of ['twPaneLight', 'vTokyoPane', 'uTokyoPaneLit']) assert.ok(!fragment.includes(word), `the weathering branch holds ${word}`);
  // The brighter of the old emission and the room shows, behind the dirt of the glass: at litWindows 0 it is the old emission.
  assert.equal(emission, 'totalEmissiveRadiance = (dot(twPaneLight - totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722)) > 0.0 ? twPaneLight : totalEmissiveRadiance) * twGlassTransmission;');
  assert.ok(functions.includes('uniform float uTokyoPaneLit;\nuniform vec3 uTokyoPaneTones[3];'));
  assert.ok(functions.includes('\nflat varying vec4 vTokyoPane;\n'), 'one pane, one hash cell: the varying is not interpolated');
});

test('Tokyo glass meshes get their panes, the lamps and the litWindows uniform', () => {
  const glass = new THREE.MeshStandardMaterial({name: 'glass_lit'});
  const paint = new THREE.MeshStandardMaterial({name: 'paint'});
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([9.85, 9.655, -12.045, 9.85, 9.655, -12.955, 9.85, 11.045, -12.955, 9.85, 11.045, -12.045]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const root = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint);
  root.add(new THREE.Mesh(geometry, glass), wall);
  const tones = [[1, 0.5, 0.2], [0.9, 0.7, 0.5], [0.5, 0.7, 0.8]] as const;
  assert.throws(() => applyTokyoWeathering(new THREE.Group(), tones.slice(0, 2)), /exactly three lamp tones/);
  const weathering = applyTokyoWeathering(root, tones);

  const panes = geometry.getAttribute('tokyoPane');
  assert.equal(panes.itemSize, 4); assert.equal(panes.count, 4);
  for (let vertex = 0; vertex < 4; vertex++) {
    close(panes.getX(vertex), 9.85, 'x'); close(panes.getY(vertex), 10.35, 'y'); close(panes.getZ(vertex), -12.5, 'z'); close(panes.getW(vertex), 0.695, 'half-height');
  }
  assert.equal(wall.geometry.getAttribute('tokyoPane'), undefined, 'only glass carries panes');

  const shader = {
    uniforms: {} as Record<string, {value: unknown}>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  glass.onBeforeCompile(shader as never, undefined as never);
  assert.deepEqual((shader.uniforms.uTokyoPaneTones!.value as THREE.Vector3[]).map((tone) => tone.toArray()), tones.map((tone) => [...tone]));
  const lit = shader.uniforms.uTokyoPaneLit!;
  assert.equal(lit.value, 0, 'dark until the scene sets the prop');
  for (const [input, expected] of [[0.3, 0.3], [1, 1], [7, 1], [-1, 0], [Number.NaN, 0], [0.45, 0.45]] as const) {
    weathering.setLitWindows(input);
    assert.equal(lit.value, expected, `setLitWindows(${input})`);
  }
  assert.ok(shader.vertexShader.includes('#include <common>\nattribute vec4 tokyoPane;\n'));
  assert.ok(shader.vertexShader.includes('flat varying vec4 vTokyoPane;'));
  assert.ok(shader.vertexShader.includes('vTokyoPane = vec4((modelMatrix * vec4(tokyoPane.xyz, 1.0)).xyz, tokyoPane.w);'));
  // The room light is computed after the weathering branch has closed, and joins the emission once.
  const glsl = shader.fragmentShader;
  const branchEnd = glsl.indexOf('twHeight = (trails - 0.5) * 0.0005 * amount;\n  }\n}\n');
  assert.ok(branchEnd > 0 && glsl.indexOf('vec3 twPaneLight = vec3(0.0);') > branchEnd, 'the pane light sits after the weathering branch');
  assert.ok(glsl.includes('#include <emissivemap_fragment>\n          totalEmissiveRadiance = (dot(twPaneLight - totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722)) > 0.0 ? twPaneLight : totalEmissiveRadiance) * twGlassTransmission;'));
  assert.equal(glsl.split('twGlassTransmission;').length, 2, 'the transmission is applied once');
  for (const leak of ['undefined', 'NaN', '${', '[object']) assert.ok(!stripComments(glsl).includes(leak), `the template leaked ${leak}`);

  weathering.dispose();
  assert.equal(geometry.getAttribute('tokyoPane'), undefined, 'dispose takes the panes off the model');
  weathering.setLitWindows(0.9);
  assert.equal(lit.value, 0.45, 'a disposed weathering no longer follows the prop');
});

test('Tokyo window lamps come from the palette roles: tungsten, pale warm and cold fluorescent', () => {
  assert.deepEqual(TOKYO_WINDOW_TONES, [{role: 2, desaturate: 0, lighten: 0}, {role: 2, desaturate: 0.35, lighten: 0.4}, {role: 0, desaturate: 0.6, lighten: 0.55}]);
  // Worked out apart with Python's colorsys: saturation times (1 - desaturate), lightness moved `lighten` of the way to white.
  assert.deepEqual(getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274']).windows, ['#ffc274', '#f0d9ba', '#c2dce0']);
  assert.equal(tokyoWindowTone('#ff0000', {desaturate: 0.35, lighten: 0.4}), '#e48181');
  assert.equal(tokyoWindowTone('#808080', {desaturate: 0.6, lighten: 0.55}), '#c6c6c6');
  assert.equal(tokyoWindowTone('#FFC274', {desaturate: 0, lighten: 0}), '#ffc274');
  // The lamps follow their roles when the palette moves: the warm role drives two, the cool role one, the hot role none.
  assert.deepEqual(getTokyoPalette(['#46D9EB', '#FF6956', '#74B1FF']).windows, ['#74b1ff', '#bad2f0', '#c2dce0']);
  assert.deepEqual(getTokyoPalette(['#46D9EB', '#56FF69', '#FFC274']).windows, ['#ffc274', '#f0d9ba', '#c2dce0']);
  assert.notEqual(getTokyoPalette(['#EB46D9', '#FF6956', '#FFC274']).windows[2], '#c2dce0');
  // Warm lamps are warm and the tube is cold: red over blue, and the reverse.
  const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const [tungsten, pale, tube] = getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274']).windows.map(channels);
  assert.ok(tungsten![0]! > tungsten![2]! && pale![0]! > pale![2]! && tube![2]! > tube![0]!);
  assert.ok(pale![0]! - pale![2]! < tungsten![0]! - tungsten![2]!, 'the pale lamp is closer to white');
});

test('Tokyo litWindows is a prop of the schema, of the preset and of the scene', () => {
  assert.equal(tokyoFutureLoopSchema.parse({}).litWindows, 0.3);
  assert.equal(tokyoFutureLoopSchema.safeParse({litWindows: 1.01}).success, false);
  assert.equal(tokyoFutureLoopSchema.safeParse({litWindows: -0.01}).success, false);
  assert.equal(tokyoFutureLoopSchema.parse({litWindows: 0}).litWindows, 0);
  assert.equal(tokyoFutureLoopSchema.parse({litWindows: 1}).litWindows, 1);
  const preset = JSON.parse(source('presets/tokyo-after-rain.json')) as Record<string, unknown>;
  assert.equal(preset.litWindows, 0.3);
  assert.equal(tokyoFutureLoopSchema.strict().parse(preset).litWindows, 0.3);
  const scene = source('src/backgrounds/tokyo/scene.ts');
  for (const text of [
    "| 'wind' | 'litWindows'>) => void;",
    'const weathering = applyTokyoWeathering(gltf.scene, palette.windows.map(linearRole));',
    'weathering.setLitWindows(props.litWindows);',
  ]) assert.ok(scene.includes(text), `scene.ts lacks: ${text}`);
  // The offline preview hands the raw preset to draw, so the prop reaches it through the preset.
  assert.ok(source('scripts/tokyo-preview.ts').includes('scene.draw(frame, duration, props);'));
  assert.ok(source('docs/themes/tokyo-future.md').includes('`litWindows` (0 to 1, default 0.3)'));
});
