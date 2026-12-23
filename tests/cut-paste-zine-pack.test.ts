// What the cut-paste-zine pack ships: the kit's own pieces, sizes and variants, and its qa:kit scene.
// The rules every kit follows are in tests/pack.test.ts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {planMockVideos} from '../scripts/mock-video';
import {deliveryVersion, parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {getAsset, getLayoutOf} from '../src/catalog';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

const root = path.join(import.meta.dirname, '..');
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const pack = parsePackManifest(readJson('packs/cut-paste-zine.json'));
const plan = planPack(pack, realPackDeps);
const pieces = plan.filter((file) => file.role !== 'mask');

const NAME = /^out\/packs\/cut-paste-zine\/([a-z-]+)\/cut-paste-zine-(.+)\.([a-z0-9]+)$/;
/** The buyer name of a file after the pack's, without its extension: layout-bar-alert-pink. */
const stem = (file: PlannedFile) => NAME.exec(file.output)![2]!;
/** Each piece once, whatever its formats, in pack order. */
const stems = (kind: string) => [...new Set(pieces.filter((file) => file.kind === kind).map(stem))];
const piece = (name: string) => pieces.find((file) => stem(file) === name)!;

const CHATS = ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'layout-chat-lg', 'layout-chat-tall'];
const BLOCKS = ['label-sm', 'label', 'lower-third', 'title', 'card', 'square', 'list', 'circle-sm', 'circle', 'circle-lg', 'layout-bar'];
const FRAMES = ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg', 'webcam-vertical',
  'gameplay', 'fullscreen', 'fullscreen-vertical'];
const GRID_FRAMES = ['layout-game', 'layout-cam-16x9'];
const ALERTS = ['pink', 'blue', 'black'] as const;
const isAlert = (file: PlannedFile) => file.variant?.startsWith('alert-') ?? false;

test('the pack ships every piece of the kit once, in order: 73 files and the round mask', () => {
  assert.deepEqual(stems('background'), ['background-table', 'background-waiting']);
  assert.deepEqual(stems('chat'), CHATS);
  assert.deepEqual(stems('block'), [...BLOCKS, 'layout-bar-blue', 'layout-bar-xerox', ...ALERTS.map((name) => `layout-bar-alert-${name}`)]);
  assert.deepEqual(stems('border'), [...FRAMES, ...GRID_FRAMES]);
  assert.deepEqual([pieces.length, plan.length], [73, 74]);
  assert.deepEqual([...new Set(pieces.map((file) => file.kind))], ['background', 'chat', 'block', 'border']);
});

test('the opaque backgrounds ship as .mp4 and .png, an alert as .webm alone and everything else as .webm and .png', () => {
  const formats = new Map<string, string[]>();
  for (const file of pieces) formats.set(stem(file), [...(formats.get(stem(file)) ?? []), file.format]);
  for (const file of pieces) {
    // No .webm of a background (owner, 2026-12-22, as in groove-backgrounds and sunday-groove): it has no alpha to carry.
    // No .png of an alert: its first frame is empty.
    assert.deepEqual(formats.get(stem(file)), file.kind === 'background' ? ['mp4', 'png'] : isAlert(file) ? ['webm'] : ['webm', 'png'], file.output);
  }
});

test('the manifest: version 1, compressed for delivery, archived in the kit\'s folder', () => {
  assert.equal(pack.version, 1);
  assert.equal(deliveryVersion(pack), 1);
  assert.deepEqual([pack.profile, pack.archiveFolder], ['delivery', 'Cut and Paste Zine']);
  assert.ok(plan.filter((file) => file.format !== 'png').every((file) => file.profile === 'delivery'));
});

test('each background is the scene its name says, in the approved drawing, and the table comes first for qa:kit', () => {
  for (const scene of ['table', 'waiting']) {
    const {composition, exportProps} = piece(`background-${scene}`);
    assert.deepEqual([composition, exportProps.scene, exportProps.seed, exportProps.transparent], ['CutPasteZineLoop', scene, 1, false]);
  }
  assert.equal(stem(plan[0]!), 'background-table');
});

test('the bar comes in newspaper, blue paper and photocopy; every other block picks its own papers', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'block')) {
    const build = file.variant === 'blue' || file.variant === 'xerox' ? file.variant : 'auto';
    assert.equal(file.exportProps.build, build, file.output);
    if (file.variant !== undefined) assert.equal(file.size, 'layout-bar', file.output);
    assert.equal(file.exportProps.alert, isAlert(file) ? file.variant!.slice('alert-'.length) : 'none', file.output);
  }
});

test('an alert plays once in 5 s, and every other file loops in the same 8 s at 60 fps, its print changing 4 times a second', () => {
  for (const file of pieces) {
    assert.deepEqual([file.frames, file.fps], [isAlert(file) ? 300 : 480, 60], file.output);
    if (file.kind !== 'background') assert.equal(file.exportProps.copies, 4, file.output);
  }
});

test('the grid\'s two frames carry bleed 64 and the alerts 48; every other piece keeps its size\'s', () => {
  for (const file of pieces.filter((entry) => entry.kind !== 'background')) {
    const bleed = GRID_FRAMES.includes(file.size!) ? 64 : isAlert(file) ? 48 : getSize(file.size!).bleed;
    assert.equal(file.exportProps.bleed, bleed, file.output);
  }
  const canvas = (name: string) => piece(name).canvas;
  assert.deepEqual([canvas('layout-game'), canvas('layout-cam-16x9'), canvas('layout-bar-alert-pink'), canvas('layout-bar')],
    [{width: 1536, height: 920}, {width: 468, height: 320}, {width: 552, height: 208}, {width: 520, height: 176}]);
});

test('the window of every frame is the whole camera or game, at the bleed the pack uses', () => {
  for (const file of pieces.filter((entry) => entry.kind === 'border' && !entry.size!.startsWith('fullscreen'))) {
    const {content} = getLayoutOf(getAsset(file.composition))!(file.exportProps), bleed = Number(file.exportProps.bleed), size = getSize(file.size!);
    assert.deepEqual(content, {x: bleed, y: bleed, width: size.width, height: size.height}, file.output);
  }
});

test('only the round cameras need a mask, and the three share one disc', () => {
  const masks = plan.filter((file) => file.role === 'mask');
  assert.deepEqual(masks.map((file) => [stem(file), file.canvas.width, file.exportProps.radius]), [['webcam-round-mask', 560, 280]]);
  for (const file of pieces.filter((entry) => entry.kind === 'border')) {
    assert.equal(file.mask, file.size!.startsWith('webcam-round') ? masks[0]!.output : undefined, file.output);
  }
});

test('the presets say nothing a size decides, and pass the strict schema in every size, alone and with each item\'s props', () => {
  for (const [name, composition] of [
    ['table', 'CutPasteZineLoop'], ['waiting', 'CutPasteZineLoop'], ['chat', 'CutPasteZineChat'], ['block', 'CutPasteZineBlock'], ['frame', 'CutPasteZineFrame'],
  ] as const) {
    const id = `cut-paste-zine-${name}`, preset = readJson(`presets/${id}.json`);
    assert.deepEqual(['width', 'height', 'bleed', 'fit', 'shape', 'guides', 'mask', 'alert'].filter((key) => key in preset), [], id);
    assert.deepEqual([preset.durationSeconds, preset.backgroundColor], [8, '#1F4F43'], id);
    const {kind, schema} = getAsset(composition), strict = schema.strict();
    const accepts = (extra: Record<string, unknown>, label: string) => {
      const result = strict.safeParse({...preset, ...extra});
      assert.ok(result.success, `${label}: ${result.error?.message}`);
    };
    accepts({}, id);
    if (kind !== 'background') for (const size of sizesForKind(kind)) accepts(sizeProps(size), `${id} at ${size.id}`);
    const items = pack.items.filter((item) => item.preset === id);
    assert.ok(items.length > 0, id);
    for (const item of items) {
      assert.equal(item.composition, composition, id);
      for (const size of item.sizes ?? [undefined]) accepts({...(size && sizeProps(getSize(size))), ...item.props}, `${id} ${item.variant} at ${size}`);
    }
  }
});

test('qa:kit and the mockup video show the approved scene: the grid on the table, its bars in newspaper, blue paper and photocopy', () => {
  const job = parseJob(buildKitJob(plan, {frames: [0]}));
  const scene = (out: string) => job.mockups!.find((mockup) => mockup.out === `${out}-0.png`)!;
  const bars = [{name: 'layout-bar-0', x: 40, y: 920}, {name: 'layout-bar-blue-0', x: 529, y: 920}, {name: 'layout-bar-xerox-0', x: 1018, y: 920}];
  assert.deepEqual(scene('mock-gameplay').layers, [
    {name: 'layout-game-0', x: 52, y: 82}, {name: 'layout-cam-16x9-0', x: 1518, y: 82}, {name: 'layout-chat-lg-0', x: 1506, y: 320}, ...bars]);
  assert.deepEqual(scene('mock-chatting').layers, [{name: 'layout-game-0', x: 52, y: 82}, {name: 'layout-chat-tall-0', x: 1506, y: 40}, ...bars]);
  assert.deepEqual(scene('mock-screen').layers, [{name: 'fullscreen-0', x: 0, y: 0}, {name: 'layout-bar-blue-0', x: 80, y: 880}]);
  assert.ok(job.mockups!.every((mockup) => mockup.base === 'bg-CutPasteZineLoop-table-0'));
  const [video] = planMockVideos(plan, ['mock-gameplay']);
  assert.equal(video!.base, 'out/packs/cut-paste-zine/backgrounds/cut-paste-zine-background-table.mp4');
  assert.deepEqual(video!.layers.map((layer) => [path.posix.basename(layer.file), layer.x, layer.y]), [
    ['cut-paste-zine-layout-game.webm', -12, 18], ['cut-paste-zine-layout-cam-16x9.webm', 1454, 18], ['cut-paste-zine-layout-chat-lg.webm', 1474, 288],
    ['cut-paste-zine-layout-bar.webm', 8, 888], ['cut-paste-zine-layout-bar-blue.webm', 497, 888], ['cut-paste-zine-layout-bar-xerox.webm', 986, 888]]);
});
