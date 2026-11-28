import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  TOKYO_BASE, getTokyoPalette, getTokyoSignColor, retint, retintLinear, retintOffset, retintTokyoMaterial,
  TOKYO_STEAM_BODY, tokyoSteamBody, tokyoVec3, type Rgb, type TokyoPalette,
} from '../src/backgrounds/tokyo/palette';
import {createTokyoFilmPass, createTokyoFog, tokyoFilmGrade, tokyoFogTint} from '../src/backgrounds/tokyo/effects';
import {createTokyoRainField, tokyoRainLight} from '../src/backgrounds/tokyo/rain';
import {tokyoFutureLoopSchema} from '../src/backgrounds/TokyoFutureLoop';

// Written by hand from the scene as it was before the palette existed (86d24ec), never derived
// from the module under test: scene.ts, effects.ts and rain.ts literals, one by one.
const TODAY = {
  colors: ['#46D9EB', '#FF6956', '#FFC274'],
  signs: {'#46d9eb': '#46d9eb', '#ff6956': '#ff6956', '#ffc274': '#ffc274'},
  emissives: {emit_cyan: '#46D9EB', emit_coral: '#FF6956', emit_amber: '#FFC274'},
  lights: ['#27B9DD', '#FF6451', '#EFAD62', '#28B5C2'],
  fog: '#233B49',
  fogCool: [0.13, 0.29, 0.34],
  fogWarm: [0.38, 0.24, 0.21],
  steam: ['#53A4AF', '#C39A88'],
  // Derived, not a literal of the old scene: each steam role with 80% of its HSL saturation gone and 35% of the way to white.
  steamBody: ['#a7b2b3', '#c9c3c1'],
  rainTints: [[0.08, 0.38, 0.48], [0.44, 0.17, 0.10], [0.32, 0.23, 0.12]],
  gradeShadow: [-0.009, 0.008, 0.019],
  gradeHighlight: [0.026, 0.008, -0.014],
  // Derived, not literals of the old scene: the warm role as it is, the warm role with 35% of its HSL saturation gone and 40% of
  // the way to white, and the cool role with 60% gone and 55% of the way (worked out apart, with Python's colorsys).
  windows: ['#ffc274', '#f0d9ba', '#c2dce0'],
};

/** Every colour the palette hands out, by path; an RGB triple is one leaf. */
const leaves = (value: unknown, path = ''): Record<string, string> => {
  if (typeof value === 'string' || (Array.isArray(value) && value.every((item) => typeof item === 'number'))) {
    return {[path]: JSON.stringify(value)};
  }
  return Object.assign({}, ...Object.entries(value as object).map(([key, item]) => leaves(item, path ? `${path}.${key}` : key)));
};
const changedLeaves = (palette: TokyoPalette) => {
  const before = leaves({...TODAY, colors: []});
  const after = leaves({...palette, colors: []});
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  return Object.keys(after).filter((key) => after[key] !== before[key]).sort();
};
const close = (actual: Rgb, expected: Rgb, tolerance: number, message: string) => {
  actual.forEach((channel, i) => assert.ok(Math.abs(channel - expected[i]!) <= tolerance, `${message}: channel ${i} is ${channel}`));
};

test('Tokyo base palette is the asset and returns the scene literals one by one', () => {
  assert.deepEqual([...TOKYO_BASE], ['#46D9EB', '#FF6956', '#FFC274']);
  const generator = readFileSync(new URL('../scripts/create-tokyo-city.py', import.meta.url), 'utf8');
  for (const [material, hex] of [['emit_cyan', '#46d9eb'], ['emit_coral', '#ff6956'], ['emit_amber', '#ffc274']] as const) {
    assert.ok(generator.includes(`"${material}": ("${hex}"`), `${material} is ${hex} in the generator`);
    assert.equal(TOKYO_BASE[['emit_cyan', 'emit_coral', 'emit_amber'].indexOf(material)]!.toLowerCase(), hex);
  }
  assert.deepEqual(getTokyoPalette(TOKYO_BASE), TODAY);
  // Case and array identity do not matter: the same three colours are the same palette.
  assert.deepEqual({...getTokyoPalette(['#46d9eb', '#ff6956', '#ffc274']), colors: TODAY.colors}, TODAY);
});

test('Tokyo retint moves a site by the hue, saturation and lightness of its role', () => {
  // Base green to target blue is a third of a turn forward: red lands on green, not on blue.
  assert.equal(retint('#ff0000', '#00ff00', '#0000ff'), '#00ff00');
  assert.equal(retint('#00ff00', '#0000ff', '#ff0000'), '#0000ff');
  // The target has half the saturation of the base at the same lightness: the site loses half of its own.
  assert.equal(retint('#bf4040', '#ff0000', '#bf4040'), '#9f6060');
  // The target has half the lightness of the base: a 0.4 site lands on 0.2.
  assert.equal(retint('#cc0000', '#666666', '#333333'), '#660000');
  assert.equal(retint('#cc0000', '#333333', '#666666'), '#ff9999');
  // A black base has no lightness ratio and a grey one no saturation ratio to give: the site stays.
  assert.equal(retint('#cc0000', '#000000', '#333333'), '#cc0000');
  // A role's own base lands exactly on the colour asked for.
  for (const target of ['#eb46d9', '#7cff4a', '#ffd9a0', '#3050ff', '#101820']) {
    TOKYO_BASE.forEach((base) => assert.equal(retint(base, base, target), target));
  }
  // The exact shortcut for an unmoved role hides no jump: one step off the base stays next to the site.
  assert.equal(retint('#27B9DD', '#46D9EB', '#46D9EB'), '#27B9DD');
  const nudged = retint('#27B9DD', '#46D9EB', '#46D9EC');
  [0x27, 0xb9, 0xdd].forEach((channel, i) => assert.ok(Math.abs(Number.parseInt(nudged.slice(1 + i * 2, 3 + i * 2), 16) - channel) <= 2, nudged));
  close(retintLinear([0.13, 0.29, 0.34], '#46D9EB', '#46D9EC'), [0.13, 0.29, 0.34], 0.004, 'linear site near the base');
  close(retintOffset([-0.009, 0.008, 0.019], '#46D9EB', '#46D9EC'), [-0.009, 0.008, 0.019], 0.0005, 'offset near the base');
});

test('Tokyo retint works in sRGB for linear sites and around grey for grade offsets', () => {
  // Linear 0.5 is sRGB 0.7354; half of that lightness, 0.3677, is linear 0.1113.
  close(retintLinear([0.5, 0.5, 0.5], '#666666', '#333333'), [0.1113, 0.1113, 0.1113], 0.0005, 'linear grey at half lightness');
  const site: Rgb = [0.5, 0.25, 0];
  assert.equal(retintLinear(site, '#46D9EB', '#46D9EB'), site);
  // Half a turn mirrors each channel of the offset around the middle of its extremes (0.005 here).
  close(retintOffset([-0.009, 0.008, 0.019], '#ff0000', '#00ffff'), [0.019, 0.002, -0.009], 1e-9, 'complementary offset');
  // A darker or brighter target at the same hue and saturation leaves the offset alone.
  close(retintOffset([0.026, 0.008, -0.014], '#ff0000', '#800000'), [0.026, 0.008, -0.014], 1e-9, 'offset keeps its level');
  // Half the saturation halves the spread of the offset around that middle.
  close(retintOffset([0.026, 0.008, -0.014], '#ff0000', '#bf4040'), [0.006 + 0.02 * 0.498039, 0.006 + 0.002 * 0.498039, 0.006 - 0.02 * 0.498039], 1e-6, 'offset at half saturation');
  const offset: Rgb = [0.026, 0.008, -0.014];
  assert.equal(retintOffset(offset, '#ff0000', '#ff0000'), offset);
});

test('each Tokyo color moves its own role and nothing else', () => {
  const cool = ['fog', 'fogCool', 'gradeShadow', 'emissives.emit_cyan', 'lights.0', 'lights.3', 'rainTints.0', 'signs.#46d9eb', 'steam.0', 'steamBody.0', 'windows.2'].sort();
  const hot = ['emissives.emit_coral', 'fogWarm', 'lights.1', 'rainTints.1', 'signs.#ff6956', 'steam.1', 'steamBody.1'].sort();
  const warm = ['emissives.emit_amber', 'gradeHighlight', 'lights.2', 'rainTints.2', 'signs.#ffc274', 'windows.0', 'windows.1'].sort();
  assert.deepEqual(changedLeaves(getTokyoPalette(['#EB46D9', '#FF6956', '#FFC274'])), cool);
  assert.deepEqual(changedLeaves(getTokyoPalette(['#46D9EB', '#56FF69', '#FFC274'])), hot);
  assert.deepEqual(changedLeaves(getTokyoPalette(['#46D9EB', '#FF6956', '#74B1FF'])), warm);

  const moved = getTokyoPalette(['#EB46D9', '#56FF69', '#74B1FF']);
  assert.deepEqual(changedLeaves(moved), [...cool, ...hot, ...warm].sort());
  assert.deepEqual(moved.emissives, {emit_cyan: '#eb46d9', emit_coral: '#56ff69', emit_amber: '#74b1ff'});
  assert.deepEqual(moved.signs, {'#46d9eb': '#eb46d9', '#ff6956': '#56ff69', '#ffc274': '#74b1ff'});
  for (const value of Object.values(leaves({...moved, colors: []}))) {
    const leaf: unknown = JSON.parse(value);
    if (typeof leaf === 'string') assert.match(leaf, /^#[0-9a-f]{6}$/);
    else (leaf as number[]).forEach((channel) => assert.ok(Number.isFinite(channel) && Math.abs(channel) <= 1, value));
  }
  // The cool street light keeps its distance from the neon: darker and bluer than the role, as today.
  assert.equal(moved.lights[0], retint('#27B9DD', '#46D9EB', '#EB46D9'));
  assert.notEqual(moved.lights[0], moved.emissives.emit_cyan);
});

test('Tokyo signs and neon materials take their role or are refused', () => {
  const base = getTokyoPalette(TOKYO_BASE);
  const moved = getTokyoPalette(['#EB46D9', '#FF6956', '#FFC274']);
  assert.equal(getTokyoSignColor(base, '#46d9eb'), '#46d9eb');
  assert.equal(getTokyoSignColor(moved, '#46D9EB'), '#eb46d9');
  assert.equal(getTokyoSignColor(moved, '#ff6956'), '#ff6956');
  assert.throws(() => getTokyoSignColor(base, '#123456'), /#123456 has no palette role\. Run npm run build:tokyo/);

  const baked: Rgb = [0.0612, 0.6939, 0.8308];
  assert.equal(retintTokyoMaterial(base, 'emit_cyan', baked), baked);
  assert.equal(retintTokyoMaterial(moved, 'emit_coral', baked), baked);
  assert.equal(retintTokyoMaterial(moved, 'emit_amber', baked), baked);
  assert.equal(retintTokyoMaterial(moved, 'concrete', baked), null);
  assert.equal(retintTokyoMaterial(moved, 'glass_warm', baked), null);
  // Cyan (sRGB 70, 217, 235) baked as linear lands on the magenta asked for (235, 70, 217).
  close(retintTokyoMaterial(moved, 'emit_cyan', baked)!, [0.8308, 0.0612, 0.6939], 0.002, 'emit_cyan moved');
  const hotMoved = getTokyoPalette(['#46D9EB', '#EB46D9', '#FFC274']);
  assert.equal(retintTokyoMaterial(hotMoved, 'emit_cyan', baked), baked);
  assert.notEqual(retintTokyoMaterial(hotMoved, 'emit_coral', baked), baked);
  const warmMoved = getTokyoPalette(['#46D9EB', '#FF6956', '#EB46D9']);
  assert.equal(retintTokyoMaterial(warmMoved, 'emit_coral', baked), baked);
  assert.notEqual(retintTokyoMaterial(warmMoved, 'emit_amber', baked), baked);

  assert.throws(() => getTokyoPalette(['#46D9EB', '#FF6956']), /exactly three colors.*got 2/);
  assert.throws(() => getTokyoPalette(['#46D9EB', '#FF6956', '#FFC274', '#FFFFFF']), /exactly three colors.*got 4/);
  assert.throws(() => getTokyoPalette(['#46D9EB', 'coral', '#FFC274']), /#RRGGBB format; got "coral"/);
});

test('Tokyo shaders are assembled from the palette, in the order the scene draws them', () => {
  assert.equal(tokyoVec3([1, 0, 0.5]), 'vec3(1.0, 0.0, 0.5)');
  assert.equal(tokyoVec3([-0.009, 0.008, 0.019]), 'vec3(-0.009, 0.008, 0.019)');
  const base = getTokyoPalette(TOKYO_BASE);
  // The base palette writes the shader lines that were literal before.
  assert.equal(tokyoFogTint(base), 'mix(vec3(0.13, 0.29, 0.34), vec3(0.38, 0.24, 0.21), fogUv.x * 0.55)');
  const grade = tokyoFilmGrade(base);
  assert.ok(grade.includes('graded += vec3(-0.009, 0.008, 0.019) * (1.0 - smoothstep(0.05, 0.65, luma));'));
  assert.ok(grade.includes('graded += vec3(0.026, 0.008, -0.014) * smoothstep(0.35, 0.9, luma);'));
  // A street light hands the rain the tints of its roles, by share, times its power: here half hot and half warm, at half power.
  const street = {position: [7, 6, 4], weight: 2, power: 0.5, intensity: 50, range: 9, shares: [0, 0.5, 0.5], members: []} as const;
  const light = tokyoRainLight(base.rainTints, [street]);
  assert.ok(light.includes('uniform float uTokyoStreetLevel[1];'));
  assert.ok(light.includes('d = distance(p, vec3(7.0, 6.0, 4.0)); sum += vec3(0.19, 0.1, 0.055) * (uTokyoStreetLevel[0] * (0.8 * exp(-d * 0.12)));'));
  assert.ok(light.includes('return vec3(0.16, 0.22, 0.28) + tokyoStreetRain(p);'));
  // Without street lights the rain keeps its base and the shader declares no level.
  assert.ok(!tokyoRainLight(base.rainTints).includes('uTokyoStreetLevel'));

  // Marker colours prove that the shaders the scene compiles carry the palette it was given.
  const marked = {
    fogCool: [0.5, 0.25, 0.125], fogWarm: [0.75, 0.375, 0.0625],
    gradeShadow: [-0.5, 0.25, 0.125], gradeHighlight: [0.75, -0.375, 0.0625],
    rainTints: [[0.5, 0.25, 0.75], [0.125, 0.625, 0.375], [0.875, 0.0625, 0.4375]],
  } as const;
  const scene = new THREE.Scene();
  createTokyoFog(scene, marked);
  const sheets = scene.children.filter((child): child is THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => child instanceof THREE.Mesh);
  assert.equal(sheets.length, 4);
  for (const sheet of sheets) {
    assert.ok(sheet.material.fragmentShader.includes('vec3 tint = mix(vec3(0.5, 0.25, 0.125), vec3(0.75, 0.375, 0.0625), fogUv.x * 0.55);'));
  }
  const film = createTokyoFilmPass(1920, 1080, marked);
  const fragment = (film.material as THREE.ShaderMaterial).fragmentShader;
  assert.ok(fragment.includes('graded += vec3(-0.5, 0.25, 0.125) * (1.0 - smoothstep(0.05, 0.65, luma));'));
  assert.ok(fragment.includes('graded += vec3(0.75, -0.375, 0.0625) * smoothstep(0.35, 0.9, luma);'));
  assert.ok(fragment.indexOf('graded = (graded - 0.18) * 1.14 + 0.18;') < fragment.indexOf('graded += vec3(-0.5'));
  assert.ok(fragment.indexOf('graded += vec3(0.75') < fragment.indexOf('color = mix(color, graded, amount);'));
  film.dispose();

  const rainScene = new THREE.Scene();
  const levels = {value: [1]};
  createTokyoRainField(rainScene, 2089, 1080, marked.rainTints, 12, {lights: [{...street, power: 1, shares: [1, 0, 0]}], levels});
  const shaders: string[] = [];
  rainScene.traverse((child) => {
    if (child instanceof THREE.Mesh && child.material instanceof THREE.ShaderMaterial) shaders.push(child.material.vertexShader);
  });
  const lit = shaders.filter((shader) => shader.includes('rainLight(vec3 p)'));
  assert.ok(lit.length >= 1);
  for (const shader of lit) {
    assert.ok(shader.includes('sum += vec3(0.5, 0.25, 0.75) * (uTokyoStreetLevel[0] * (0.8 * exp(-d * 0.12)));'));
  }
});

test('Tokyo steam body is its steam role near neutral and lighter', () => {
  assert.deepEqual(TOKYO_STEAM_BODY, {desaturate: 0.8, lighten: 0.35});
  // HSL by hand: saturation (max - min) / (1 - |max + min - 1|), lightness (max + min) / 2.
  const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const saturation = (hex: string) => {
    const [high, low] = [Math.max(...channels(hex)), Math.min(...channels(hex))];
    return (high - low) / (1 - Math.abs(high + low - 1));
  };
  const lightness = (hex: string) => (Math.max(...channels(hex)) + Math.min(...channels(hex))) / 2;
  const order = (hex: string) => channels(hex).map((value, index) => [value, index] as const).sort((a, b) => a[0] - b[0]).map(([, index]) => index);
  for (const [role, body] of [['#53A4AF', '#a7b2b3'], ['#C39A88', '#c9c3c1']] as const) {
    assert.equal(tokyoSteamBody(role), body);
    assert.ok(saturation(body) <= 0.3 * saturation(role), `${body} keeps at most 30% of the saturation of ${role}`);
    assert.ok(saturation(body) >= 0.1 * saturation(role), `${body} still leans to its side of the street`);
    assert.ok(lightness(body) > lightness(role) + 0.1, `${body} is lighter than ${role}`);
    assert.deepEqual(order(body), order(role), 'the hue stays on its side');
  }
  // Pure red and mid grey, by hand: s 1 -> 0.2 and l 0.5 -> 0.675; grey has no hue to keep.
  assert.equal(tokyoSteamBody('#ff0000'), '#bd9c9c');
  assert.equal(tokyoSteamBody('#808080'), '#acacac');
  // The body follows its role when the palette moves.
  const moved = getTokyoPalette(['#EB46D9', '#56FF69', '#74B1FF']);
  assert.deepEqual(moved.steamBody, [tokyoSteamBody(moved.steam[0]), tokyoSteamBody(moved.steam[1])]);
  assert.notDeepEqual(moved.steamBody, ['#a7b2b3', '#c9c3c1']);
});

test('Tokyo schema and preset carry the asset colors and refuse what the palette cannot take', () => {
  assert.deepEqual(tokyoFutureLoopSchema.parse({}).colors, ['#46D9EB', '#FF6956', '#FFC274']);
  const preset = JSON.parse(readFileSync(new URL('../presets/tokyo-after-rain.json', import.meta.url), 'utf8')) as {colors: string[]};
  assert.deepEqual(preset.colors, ['#46D9EB', '#FF6956', '#FFC274']);
  assert.deepEqual(tokyoFutureLoopSchema.strict().parse(preset).colors, ['#46D9EB', '#FF6956', '#FFC274']);
  assert.deepEqual(tokyoFutureLoopSchema.parse({colors: ['#eb46d9', '#56ff69', '#74b1ff']}).colors, ['#eb46d9', '#56ff69', '#74b1ff']);
  assert.throws(() => tokyoFutureLoopSchema.parse({colors: ['#46D9EB', '#FF6956']}), /exactly three colors/);
  assert.throws(() => tokyoFutureLoopSchema.parse({colors: ['#46D9EB', '#FF6956', '#FFC274', '#FFFFFF']}), /exactly three colors/);
  assert.throws(() => tokyoFutureLoopSchema.parse({colors: ['#46D9EB', 'rgba(255, 105, 86, 0.5)', '#FFC274']}), /#RRGGBB/);
  assert.throws(() => tokyoFutureLoopSchema.parse({colors: ['#46D9EB', 'coral', '#FFC274']}), /#RRGGBB/);
});

test('Tokyo scene takes every light colour from the palette', () => {
  const read = (file: string) => readFileSync(new URL(`../src/backgrounds/tokyo/${file}`, import.meta.url), 'utf8');
  const scene = read('scene.ts');
  for (const line of [
    'const palette = getTokyoPalette(colors);',
    '.map((sign) => ({...sign, color: getTokyoSignColor(palette, sign.color)}));',
    'scene.fog = new THREE.FogExp2(palette.fog, 0.011);',
    'createTokyoFog(scene, palette, streetSpill);',
    'retintTokyoMaterial(palette, material.name, [material.emissive.r, material.emissive.g, material.emissive.b]);',
    'retintTokyoMaterial(palette, material.name, [material.color.r, material.color.g, material.color.b]);',
    'material.emissive.setRGB(emissive[0], emissive[1], emissive[2], THREE.LinearSRGBColorSpace);',
    'material.color.setRGB(body[0], body[1], body[2], THREE.LinearSRGBColorSpace);',
    // A model without one of the three neon materials is refused, by name, with the way out.
    'neonMaterials.add(material.name);',
    'for (const name of Object.keys(palette.emissives)) {',
    'if (!neonMaterials.has(name)) throw new Error(`The city model has no ${name} material. Run npm run build:tokyo.`);',
    // The sign lights take the role colours by share, the fill lights the four palette lights; the rain takes the tints of the same roles.
    'const roleColors = [linearRole(palette.colors[0]), linearRole(palette.colors[1]), linearRole(palette.colors[2])] as const;',
    'const fillColors = palette.lights.map(linearRole);',
    'const streetColors = tokyoStreetLightColors(streetLights, roleColors, fillColors);',
    'const streetSpill = {lights: tokyoShaderLights(streetLights, streetColors), levels: streetLevels};',
    'createTokyoRainField(scene, seed, height, palette.rainTints, loopSeconds, {lights: streetLights, levels: streetLevels});',
    // Each steam source names its role: the manholes and the left vent are cool, the right vent warm. A puff draws with the body of its role.
    'color: new THREE.Color(palette.steamBody[puff.tint]).multiplyScalar(TOKYO_STEAM.gain),',
    // A halo takes the colour its sign draws with.
    'map: steamMap, color: new THREE.Color(signs[halo.index]!.color).multiplyScalar(TOKYO_SIGN_HALO.gain), transparent: true, depthWrite: false,',
    'createTokyoFilmPass(width, height, palette);',
  ]) assert.ok(scene.includes(line), line);
  // The literals the palette replaced are gone from the scene and its shaders.
  const sources = scene + read('effects.ts') + read('rain.ts');
  for (const retired of [
    '#27B9DD', '#FF6451', '#EFAD62', '#28B5C2', '#233B49', '#53A4AF', '#C39A88', 'palette.lights[', 'palette.steam[', 'vec3(-7.8, 4.8',
    'vec3(0.13, 0.29, 0.34)', 'vec3(0.38, 0.24, 0.21)', 'vec3(0.08, 0.38, 0.48)', 'vec3(0.44, 0.17, 0.10)',
    'vec3(0.32, 0.23, 0.12)', 'vec3(-0.009, 0.008, 0.019)', 'vec3(0.026, 0.008, -0.014)',
  ]) assert.ok(!sources.toLowerCase().includes(retired.toLowerCase()), retired);
});

test('Tokyo composition and offline preview both hand the scene their colors', () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  // The scene has two callers, and createTokyoScene has no default to fall back on.
  const scene = read('src/backgrounds/tokyo/scene.ts');
  assert.ok(scene.includes('async ({canvas, width, height, modelUrl, signsUrl, detailsUrl, seed, colors, loopSeconds = TOKYO_LOOP_SECONDS}: {'));
  assert.ok(scene.includes('seed: number; colors: readonly string[];'));
  const loop = read('src/backgrounds/TokyoFutureLoop.tsx');
  for (const line of [
    // The key and the split use the same separator, which no #RRGGBB colour contains.
    "const colorKey = props.colors.join('|');",
    "seed: props.seed, colors: colorKey.split('|'),",
    // The shaders carry the palette as text: another colour rebuilds the city.
    '}, [width, height, durationInFrames, fps, props.seed, colorKey, handle]);',
  ]) assert.ok(loop.includes(line), line);
  const preview = read('scripts/tokyo-preview.ts');
  for (const line of [
    // The preview embeds the raw preset as its props, so its colors are the preset's.
    "readFile(path.join(root, 'presets/tokyo-after-rain.json'), 'utf8'),",
    'const [model, signs, details, preset] = await Promise.all([',
    'const props = ${preset};',
    'createTokyoScene({canvas,width:1920,height:1080,modelUrl,signsUrl,detailsUrl,seed:props.seed,colors:props.colors,loopSeconds:duration/60}).then(',
  ]) assert.ok(preview.includes(line), line);
});
