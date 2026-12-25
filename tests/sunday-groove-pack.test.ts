// What the sunday-groove pack ships: the kit's own pieces, sizes, variants and color schemes, and its qa:kit scene.
// The rules every kit follows are in tests/pack.test.ts.
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {planMockVideos} from '../scripts/mock-video';
import {deliveryVersion, parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {getAsset, getLayoutOf} from '../src/catalog';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

const root = path.join(import.meta.dirname, '..');
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const pack = parsePackManifest(readJson('packs/sunday-groove.json'));
const plan = planPack(pack, realPackDeps);
const pieces = plan.filter((file) => file.role !== 'mask');

const NAME = /^out\/packs\/sunday-groove\/[a-z-]+\/sunday-groove-(.+)\.[a-z0-9]+$/;
/** The buyer name of a file after the pack's, without its extension: layout-game-plain-green-mustard. */
const stem = (file: PlannedFile) => NAME.exec(file.output)![1]!;
/** Each piece once, whatever its formats, in pack order. */
const stems = (kind: string) => [...new Set(pieces.filter((file) => file.kind === kind).map(stem))];
const piece = (name: string) => pieces.find((file) => stem(file) === name)!;

const SCHEMES = ['orange-teal', 'green-mustard', 'tomato-pink'] as const;
const SCREENS = [['waiting', 'flowers'], ['break', 'bands'], ['ending', 'flowers']] as const;
const CHATS = ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'layout-chat-lg', 'layout-chat-tall'];
const BLOCKS = ['label-sm', 'label', 'lower-third', 'title', 'card', 'square', 'list', 'circle-sm', 'circle', 'circle-lg', 'layout-bar'];
/** With ornaments, the frames whose flowers grow into a wider file, and the two whose flower is as big without it. */
const WIDE = ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-round-sm', 'webcam-vertical', 'gameplay', 'layout-game', 'layout-cam-16x9'];
const ROUND = ['webcam-round', 'webcam-round-lg'];
const PLAIN_FRAMES = ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg', 'webcam-vertical',
  'gameplay', 'fullscreen', 'fullscreen-vertical', 'layout-game', 'layout-cam-16x9'];
const ALERTS = ['lower-third-alert', 'layout-bar-alert', 'layout-bar-alert-cool', 'layout-bar-alert-warm'];
const STICKERS = ['flower', 'flower-cool', 'record', 'sleeve'];
const perScheme = (names: readonly string[]) => SCHEMES.flatMap((scheme) => names.map((name) => `${name}-${scheme}`));
const plain = (names: readonly string[]) => names.map((name) => `${name}-plain`);
const isAlert = (file: PlannedFile) => file.variant!.startsWith('alert');

test('the pack ships every piece of the kit in the three schemes, in order: 450 files and nine masks', () => {
  assert.deepEqual(stems('background'), perScheme(['background-flowers', 'background-bands', ...SCREENS.map(([scene]) => `background-${scene}`)]));
  assert.deepEqual(stems('chat'), perScheme([...CHATS, ...plain(CHATS)]));
  assert.deepEqual(stems('block'), perScheme([
    ...BLOCKS, ...plain(BLOCKS), 'layout-bar-cool', 'layout-bar-cool-plain', 'layout-bar-warm', 'layout-bar-warm-plain', ...ALERTS]));
  assert.deepEqual(stems('border'), perScheme([...WIDE, ...ROUND, ...plain(PLAIN_FRAMES)]));
  assert.deepEqual(stems('sticker'), perScheme(STICKERS.map((item) => `sticker-${item}`)));
  assert.deepEqual([pieces.length, plan.length], [450, 459]);
  // The groups come in this order.
  assert.deepEqual([...new Set(pieces.map((file) => file.kind))], ['background', 'chat', 'block', 'border', 'sticker']);
});

test('the opaque backgrounds ship as .mp4 and .png, an alert as .webm alone and everything else as .webm and .png', () => {
  const formats = new Map<string, string[]>();
  for (const file of pieces) formats.set(stem(file), [...(formats.get(stem(file)) ?? []), file.format]);
  for (const file of pieces) {
    // No .webm of a background (owner, 2026-12-22, as in groove-backgrounds): it weighs twice the .mp4 and has no alpha to carry.
    // No .png of an alert: its first frame is empty.
    assert.deepEqual(formats.get(stem(file)), file.kind === 'background' ? ['mp4', 'png'] : isAlert(file) ? ['webm'] : ['webm', 'png'], file.output);
  }
});

test('the manifest: version 1, compressed for delivery, archived in the kit\'s folder', () => {
  assert.equal(pack.version, 1);
  assert.equal(deliveryVersion(pack), 1);
  assert.deepEqual([pack.profile, pack.archiveFolder], ['delivery', 'Sunday Groove']);
  assert.ok(plan.filter((file) => file.format !== 'png').every((file) => file.profile === 'delivery'));
});

test('every file is drawn in the scheme its name ends with', () => {
  for (const file of pieces) {
    const scheme = SCHEMES.find((name) => file.variant!.endsWith(name))!;
    if (file.composition === 'GrooveLoop') {
      const preset = readJson(`presets/groove-${file.variant}.json`);
      for (const key of ['pattern', 'colors', 'shades', 'backgroundColor']) assert.deepEqual(file.exportProps[key], preset[key], `${file.output}: ${key}`);
    } else {
      assert.equal(file.exportProps.scheme, scheme, file.output);
    }
  }
});

test('each screen is the scene its name says, on the wallpaper it was drawn with, and the flowers come first for qa:kit', () => {
  for (const scheme of SCHEMES) {
    for (const [scene, pattern] of SCREENS) {
      const {composition, exportProps} = piece(`background-${scene}-${scheme}`);
      assert.deepEqual([composition, exportProps.scene, exportProps.pattern, exportProps.seed], ['SundayGrooveLoop', scene, pattern, 1]);
    }
    assert.equal(piece(`background-flowers-${scheme}`).composition, 'GrooveLoop');
  }
  assert.equal(stem(plan[0]!), 'background-flowers-orange-teal');
});

test('a plain file has no ornaments and every other one has them', () => {
  for (const file of pieces.filter((entry) => ['chat', 'block', 'border'].includes(entry.kind))) {
    assert.equal(file.exportProps.ornaments, file.variant!.split('-').includes('plain') ? 'none' : 'groove', file.output);
  }
  // Nothing hangs on a whole screen, and an alert is the same with or without: one version of each.
  for (const file of pieces.filter((entry) => entry.size?.startsWith('fullscreen'))) assert.match(file.variant!, /^plain-/, file.output);
  for (const file of pieces.filter(isAlert)) assert.doesNotMatch(file.variant!, /plain/, file.output);
});

test('a bar or an alert of another tone wears it, and every other block keeps its size\'s own', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'block')) {
    const tone = /(?:^|-)(cool|warm)-/.exec(file.variant!)?.[1];
    assert.equal(file.exportProps.tone, tone ?? 'auto', file.output);
    if (tone) assert.equal(file.size, 'layout-bar', file.output);
  }
});

test('an alert plays once in 5 s, and every other file loops in the same 12 s at 60 fps', () => {
  for (const file of pieces) {
    if (file.kind === 'block') assert.equal(file.exportProps.alert, isAlert(file), file.output);
    assert.deepEqual([file.frames, file.fps], [isAlert(file) ? 300 : 720, 60], file.output);
  }
});

test('the frames whose flowers grow carry bleed 84; every other piece keeps its size\'s', () => {
  for (const file of pieces.filter((entry) => ['chat', 'block', 'border'].includes(entry.kind))) {
    const wide = file.kind === 'border' && file.exportProps.ornaments === 'groove' && WIDE.includes(file.size!);
    assert.equal(file.exportProps.bleed, wide ? 84 : getSize(file.size!).bleed, file.output);
  }
  const canvas = (name: string) => piece(`${name}-orange-teal`).canvas;
  assert.deepEqual([canvas('layout-game'), canvas('layout-game-plain')], [{width: 1576, height: 960}, {width: 1504, height: 888}]);
  assert.deepEqual([canvas('layout-cam-16x9'), canvas('webcam-round-sm'), canvas('webcam-round')],
    [{width: 508, height: 360}, {width: 448, height: 448}, {width: 496, height: 496}]);
});

test('the window of every frame is the whole camera, at any bleed the pack uses', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'border' && !entry.size!.startsWith('fullscreen'))) {
    const {content} = getLayoutOf(getAsset(file.composition))!(file.exportProps), bleed = Number(file.exportProps.bleed), size = getSize(file.size!);
    assert.deepEqual(content, {x: bleed, y: bleed, width: size.width, height: size.height}, file.output);
  }
});

test('each sticker file is the drawing its name says', () => {
  for (const scheme of SCHEMES) {
    for (const item of STICKERS) assert.equal(piece(`sticker-${item}-${scheme}`).exportProps.item, item);
  }
});

test('the three schemes share one mask per window, and the three round cameras one disc', () => {
  const masks = plan.filter((file) => file.role === 'mask');
  assert.deepEqual(masks.map((file) => [stem(file), file.canvas.width, file.exportProps.radius]), [
    ['webcam-16x9-mask', 640, 30], ['webcam-16x9-lg-mask', 960, 30], ['webcam-4x3-mask', 480, 30], ['webcam-square-mask', 400, 30],
    ['webcam-round-mask', 560, 280], ['webcam-vertical-mask', 360, 30], ['gameplay-mask', 1440, 22], ['layout-game-mask', 1408, 22],
    ['layout-cam-16x9-mask', 340, 30],
  ]);
  for (const file of pieces.filter((entry) => entry.kind === 'border')) {
    const name = file.size!.startsWith('webcam-round') ? 'webcam-round' : file.size!;
    assert.equal(file.mask, name.startsWith('fullscreen') ? undefined : `out/packs/sunday-groove/masks/sunday-groove-${name}-mask.png`, file.output);
  }
});

test('the presets say nothing a size decides, and pass the strict schema in every size, alone and with each item\'s props', () => {
  for (const [name, composition] of [
    ['chat', 'SundayGrooveChat'], ['block', 'SundayGrooveBlock'], ['frame', 'SundayGrooveFrame'], ['sticker', 'SundayGrooveSticker'],
    ['waiting', 'SundayGrooveLoop'], ['break', 'SundayGrooveLoop'], ['ending', 'SundayGrooveLoop'],
  ] as const) {
    const id = `sunday-groove-${name}`;
    assert.ok(existsSync(path.join(root, 'presets', `${id}.json`)), id);
    const preset = readJson(`presets/${id}.json`);
    assert.deepEqual(['width', 'height', 'bleed', 'fit', 'shape', 'guides'].filter((key) => key in preset), [], id);
    assert.deepEqual([preset.durationSeconds, preset.scheme], [12, 'orange-teal'], id);
    const {kind, schema} = getAsset(composition);
    const strict = schema.strict();
    const accepts = (extra: Record<string, unknown>, label: string) => {
      const result = strict.safeParse({...preset, ...extra});
      assert.ok(result.success, `${label}: ${result.error?.message}`);
    };
    accepts({}, id);
    for (const size of sizesForKind(kind)) accepts(sizeProps(size), `${id} at ${size.id}`);
    const items = pack.items.filter((item) => item.preset === id);
    assert.ok(items.length > 0, id);
    for (const item of items) {
      assert.equal(item.composition, composition, id);
      for (const size of item.sizes ?? [undefined]) accepts({...(size && sizeProps(getSize(size))), ...item.props}, `${id} ${item.variant} at ${size}`);
    }
  }
});

test('qa:kit and the mockup video show the approved scene: game, camera and chat ornamented and a bar in each tone, on the flowers', () => {
  const job = parseJob(buildKitJob(plan, {frames: [0]}));
  const scene = (out: string) => job.mockups!.find((mockup) => mockup.out === `${out}-0.png`)!;
  const bars = [
    {name: 'layout-bar-cool-orange-teal-0', x: 40, y: 920}, {name: 'layout-bar-orange-teal-0', x: 529, y: 920}, {name: 'layout-bar-warm-orange-teal-0', x: 1018, y: 920}];
  assert.deepEqual(scene('mock-gameplay').layers, [
    {name: 'layout-game-orange-teal-0', x: 52, y: 82}, {name: 'layout-cam-16x9-orange-teal-0', x: 1518, y: 82},
    {name: 'layout-chat-lg-orange-teal-0', x: 1506, y: 320}, ...bars]);
  assert.deepEqual(scene('mock-chatting').layers, [
    {name: 'layout-game-orange-teal-0', x: 52, y: 82}, {name: 'layout-chat-tall-orange-teal-0', x: 1506, y: 40}, ...bars]);
  assert.deepEqual(scene('mock-screen').layers.map((layer) => layer.name), ['fullscreen-plain-orange-teal-0', 'label-sm-orange-teal-0']);
  assert.ok(job.mockups!.every((mockup) => mockup.base === 'bg-GrooveLoop-flowers-orange-teal-0'));
  const [video] = planMockVideos(plan, ['mock-gameplay']);
  assert.equal(video!.base, 'out/packs/sunday-groove/backgrounds/sunday-groove-background-flowers-orange-teal.mp4');
  assert.deepEqual(video!.layers.map((layer) => [path.posix.basename(layer.file), layer.x, layer.y]), [
    ['sunday-groove-layout-game-orange-teal.webm', -32, -2], ['sunday-groove-layout-cam-16x9-orange-teal.webm', 1434, -2],
    ['sunday-groove-layout-chat-lg-orange-teal.webm', 1474, 288], ['sunday-groove-layout-bar-cool-orange-teal.webm', 8, 888],
    ['sunday-groove-layout-bar-orange-teal.webm', 497, 888], ['sunday-groove-layout-bar-warm-orange-teal.webm', 986, 888]]);
});
