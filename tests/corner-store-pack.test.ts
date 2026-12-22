// What the corner-store pack ships: the kit's own pieces, sizes, variants and colors, and its qa:kit scene.
// The rules every kit follows are in tests/pack.test.ts.
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {planMockVideos} from '../scripts/mock-video';
import {deliveryVersion, parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {getAsset} from '../src/catalog';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

const root = path.join(import.meta.dirname, '..');
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const pack = parsePackManifest(readJson('packs/corner-store.json'));
const plan = planPack(pack, realPackDeps);
const pieces = plan.filter((file) => file.role !== 'mask');
const webms = pieces.filter((file) => file.format === 'webm');

const NAME = /^out\/packs\/corner-store\/[a-z-]+\/corner-store-(.+)\.[a-z]+$/;
/** The buyer name of a file after the pack's, without its extension: webcam-round-checker-plain. */
const stem = (file: PlannedFile) => NAME.exec(file.output)![1]!;
const stems = (files: readonly PlannedFile[], kind: string) => files.filter((file) => file.kind === kind).map(stem);
const props = (name: string): Record<string, unknown> => webms.find((file) => stem(file) === name)!.exportProps;

const CHATS = ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'layout-chat-lg', 'layout-chat-tall'];
const BLOCKS = ['label-sm', 'label', 'lower-third', 'title', 'card', 'square', 'list', 'circle-sm', 'circle', 'circle-lg', 'layout-bar'];
const WEBCAMS = ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg', 'webcam-vertical'];
const LAYOUT_FRAMES = ['layout-game', 'layout-cam-16x9'];
const SCREENS = ['fullscreen', 'fullscreen-vertical'];
const TONES = ['green', 'cream'];
const PRODUCTS = ['can', 'onigiri', 'candy', 'orange'];
const ALERTS = ['alert', 'alert-plain', 'alert-green', 'alert-green-plain', 'alert-cream', 'alert-cream-plain'];
const as = (sizes: readonly string[], variant: string) => sizes.map((size) => `${size}-${variant}`);

test('the pack ships every piece of the kit, in order: 186 files and three masks', () => {
  assert.deepEqual(stems(webms, 'background'), ['background-store', 'background-waiting', 'background-break', 'background-ending']);
  assert.deepEqual(stems(webms, 'chat'), [...CHATS, ...as(CHATS, 'plain')]);
  assert.deepEqual(stems(webms, 'block'), [
    ...BLOCKS, ...as(BLOCKS, 'plain'), ...TONES.flatMap((tone) => [`layout-bar-${tone}`, `layout-bar-${tone}-plain`]),
    ...ALERTS.map((variant) => `layout-bar-${variant}`),
  ]);
  const checkered = [...WEBCAMS, 'layout-cam-16x9'];
  assert.deepEqual(stems(webms, 'border'), [
    ...WEBCAMS, 'gameplay', ...LAYOUT_FRAMES, ...as([...WEBCAMS, 'gameplay', ...SCREENS, ...LAYOUT_FRAMES], 'plain'),
    ...as(checkered, 'checker'), ...as(checkered, 'checker-plain'),
  ]);
  assert.deepEqual(stems(webms, 'sticker'), PRODUCTS.map((product) => `sticker-${product}`));
  assert.deepEqual([pieces.length, plan.length], [186, 189]);
  // The groups come in this order, and each file's WebM right before its PNG.
  assert.deepEqual([...new Set(pieces.map((file) => file.kind))], ['background', 'chat', 'block', 'border', 'sticker']);
  // WebM and PNG only: no Twitch panel, no GIF, no MP4, and an alert has no PNG, since its first frame is empty.
  assert.deepEqual([...new Set(plan.map((file) => file.format))].sort(), ['png', 'webm']);
  assert.deepEqual(webms.map(stem).filter((name) => !pieces.some((file) => file.format === 'png' && stem(file) === name)),
    ALERTS.map((variant) => `layout-bar-${variant}`));
});

test('the manifest: version 1, compressed for delivery, archived in the kit\'s folder', () => {
  assert.equal(deliveryVersion(pack), 1);
  assert.deepEqual([pack.profile, pack.archiveFolder], ['delivery', 'Corner Store']);
  assert.ok(plan.filter((file) => file.format === 'webm').every((file) => file.profile === 'delivery'));
});

test('each background is the scene its name says, on the seed whose shelves the owner approved', () => {
  for (const [scene, seed] of [['store', 21], ['waiting', 33], ['break', 41], ['ending', 17]] as const) {
    const shipped = props(`background-${scene}`);
    assert.deepEqual([shipped.scene, shipped.seed], [scene, seed]);
  }
});

test('a plain file has no ornaments and every other one has them', () => {
  for (const file of pieces.filter((entry) => ['chat', 'block', 'border'].includes(entry.kind))) {
    assert.equal(file.exportProps.ornaments, stem(file).endsWith('-plain') ? 'none' : 'store', file.output);
  }
  // The whole-screen frame draws inwards, over the picture: it comes only in the lighter version.
  for (const size of SCREENS) assert.ok(!pieces.some((file) => file.size === size && file.variant !== 'plain'), size);
});

test('the bars of another color wear it, alerts included, and every other block keeps its size\'s own', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'block')) {
    const tone = TONES.find((name) => file.variant?.split('-').includes(name));
    assert.equal(file.exportProps.tone, tone ?? 'auto', file.output);
    if (tone) assert.equal(file.size, 'layout-bar', file.output);
  }
});

test('an alert plays once in 5 s, and every other file loops in the same 12 s at 60 fps', () => {
  for (const file of plan.filter((entry) => entry.role !== 'mask')) {
    const alert = file.variant?.startsWith('alert') ?? false;
    if (file.kind === 'block') assert.equal(file.exportProps.alert, alert, file.output);
    assert.deepEqual([file.frames, file.fps], [alert ? 300 : 720, 60], file.output);
  }
});

test('a checker file is a camera in the checkered look, and every other frame is the shop\'s own', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'border')) {
    assert.equal(file.exportProps.look, file.variant?.startsWith('checker') ? 'checker' : 'store', file.output);
  }
});

test('on the layout grid the ornamented game and camera reach the top of the scene, 82 px up; nothing else leaves its size\'s bleed', () => {
  const canvas = (name: string) => webms.find((file) => stem(file) === name)!.canvas;
  assert.deepEqual([props('layout-game').bleed, canvas('layout-game')], [84, {width: 1576, height: 960}]);
  assert.deepEqual([props('layout-cam-16x9').bleed, canvas('layout-cam-16x9')], [84, {width: 508, height: 360}]);
  for (const file of pieces.filter((entry) => ['chat', 'block', 'border'].includes(entry.kind))) {
    if (LAYOUT_FRAMES.includes(stem(file))) continue;
    assert.equal(file.exportProps.bleed, getSize(file.size!).bleed, file.output);
  }
});

test('each sticker file is the product its name says', () => {
  for (const product of PRODUCTS) assert.equal(props(`sticker-${product}`).product, product);
});

test('a camera with square corners has no mask; the round ones share a disc and each game window has its own', () => {
  const masks = plan.filter((file) => file.role === 'mask');
  assert.deepEqual(masks.map((file) => [stem(file), file.canvas.width, file.exportProps.radius]),
    [['webcam-round-mask', 560, 280], ['gameplay-mask', 1440, 8], ['layout-game-mask', 1408, 8]]);
  const maskOf = (size: string) => (size.startsWith('webcam-round') ? 'webcam-round-mask' : ['gameplay', 'layout-game'].includes(size) ? `${size}-mask` : undefined);
  for (const file of pieces.filter((entry) => entry.kind === 'border')) {
    const mask = maskOf(file.size!);
    assert.equal(file.mask, mask && `out/packs/corner-store/masks/corner-store-${mask}.png`, file.output);
  }
});

test('the presets say nothing a size decides, and pass the strict schema in every size, alone and with each item\'s props', () => {
  for (const [name, composition] of [
    ['chat', 'CornerStoreChat'], ['block', 'CornerStoreBlock'], ['frame', 'CornerStoreFrame'], ['frame-checker', 'CornerStoreFrame'],
    ['sticker', 'CornerStoreSticker'], ['background', 'CornerStoreLoop'], ['waiting', 'CornerStoreLoop'], ['break', 'CornerStoreLoop'],
    ['ending', 'CornerStoreLoop'],
  ] as const) {
    const id = `corner-store-${name}`;
    assert.ok(existsSync(path.join(root, 'presets', `${id}.json`)), id);
    const preset = readJson(`presets/${id}.json`);
    assert.deepEqual(['width', 'height', 'bleed', 'fit', 'shape', 'guides'].filter((key) => key in preset), [], id);
    assert.equal(preset.durationSeconds, 12, id);
    const {kind, schema} = getAsset(composition);
    const strict = schema.strict();
    const accepts = (extra: Record<string, unknown>, label: string) => {
      const result = strict.safeParse({...preset, ...extra});
      assert.ok(result.success, `${label}: ${result.error?.message}`);
    };
    accepts({}, id);
    // The checkered look is for cameras: the game and the whole screen refuse it, with the way out.
    const sizes = sizesForKind(kind).filter(({id: size}) => name !== 'frame-checker' || ![...SCREENS, 'gameplay', 'layout-game'].includes(size));
    for (const size of sizes) accepts(sizeProps(size), `${id} at ${size.id}`);
    const items = pack.items.filter((item) => item.preset === id);
    assert.ok(items.length > 0, id);
    for (const item of items) {
      assert.equal(item.composition, composition, id);
      for (const size of item.sizes ?? [undefined]) accepts({...(size && sizeProps(getSize(size))), ...item.props}, `${id} ${item.variant ?? ''} at ${size}`);
    }
  }
});

test('qa:kit and the mockup video show the approved scene: game and camera ornamented, a plain receipt and a bar of each color', () => {
  const job = parseJob(buildKitJob(plan, {frames: [0]}));
  const scene = (out: string) => job.mockups!.find((mockup) => mockup.out === `${out}-0.png`)!;
  const bars = [{name: 'layout-bar-plain-0', x: 40, y: 920}, {name: 'layout-bar-green-plain-0', x: 529, y: 920}, {name: 'layout-bar-cream-plain-0', x: 1018, y: 920}];
  assert.deepEqual(scene('mock-gameplay').layers, [
    {name: 'layout-game-0', x: 52, y: 82}, {name: 'layout-cam-16x9-0', x: 1518, y: 82}, {name: 'layout-chat-lg-plain-0', x: 1506, y: 320}, ...bars]);
  assert.deepEqual(scene('mock-chatting').layers, [
    {name: 'layout-game-0', x: 52, y: 82}, {name: 'layout-chat-tall-plain-0', x: 1506, y: 40}, ...bars]);
  assert.deepEqual(scene('mock-screen').layers.map((layer) => layer.name), ['fullscreen-plain-0', 'label-sm-0']);
  // Every scene sits on the store, the first background.
  assert.ok(job.mockups!.every((mockup) => mockup.base === 'bg-CornerStoreLoop-store-0'));
  const [video] = planMockVideos(plan, ['mock-gameplay']);
  assert.deepEqual(video!.layers.map((layer) => path.posix.basename(layer.file)), [
    'corner-store-layout-game.webm', 'corner-store-layout-cam-16x9.webm', 'corner-store-layout-chat-lg-plain.webm',
    'corner-store-layout-bar-plain.webm', 'corner-store-layout-bar-green-plain.webm', 'corner-store-layout-bar-cream-plain.webm']);
});
