import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {planMockVideos} from '../scripts/mock-video';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {sizesForKind} from '../src/sizes';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';

// The Pen Pal Post pack (packs/pen-pal-post.json): one look, so no presets and no matrix of plain twins; what
// each piece ships in is the owner's choice of 2026-12-21, checked here file by file.

const NAME = 'pen-pal-post';
const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, `../packs/${NAME}.json`), 'utf8')));
const plan = planPack(manifest, realPackDeps);
const fileOf = (file: PlannedFile) => path.posix.relative(`out/packs/${NAME}`, file.output);
const files = plan.map(fileOf);
const find = (name: string) => plan.find((file) => fileOf(file) === name) ?? assert.fail(`${name} is not in the pack`);
const inFolder = (folder: string) => files.filter((file) => file.startsWith(`${folder}/`)).sort();
/** Every size of a kind but the ones the pack leaves out: the 4:3 cam's pair and the Twitch panel. */
const idsOf = (kind: 'chat' | 'block' | 'border') =>
  sizesForKind(kind).map((size) => size.id).filter((id) => !['layout-cam', 'layout-chat', 'twitch-panel'].includes(id));

test('pen-pal-post: every size of the letter, the tag and the frame, as stills', () => {
  assert.deepEqual(inFolder('chat'), idsOf('chat').flatMap((id) => [`chat/${NAME}-${id}.png`, `chat/${NAME}-${id}-plain.png`]).sort());
  assert.deepEqual(inFolder('borders'), idsOf('border').map((id) => `borders/${NAME}-${id}.png`).sort());
  assert.deepEqual(inFolder('text-boxes'), [
    ...idsOf('block').map((id) => `text-boxes/${NAME}-${id}.png`),
    ...['gold', 'sky'].map((tone) => `text-boxes/${NAME}-layout-bar-${tone}.png`),
    ...['alert', 'alert-gold', 'alert-sky'].map((variant) => `text-boxes/${NAME}-layout-bar-${variant}.webm`),
  ].sort());
  assert.deepEqual(plan.filter((file) => file.size !== undefined && file.format !== 'png').map((file) => file.variant), ['alert', 'alert-gold', 'alert-sky']);
});

test('pen-pal-post: the bars and their alerts share a paper and a postmark, and an alert lasts 5 s', () => {
  const looks = {'': ['paper', 'heart'], '-gold': ['gold', 'star'], '-sky': ['sky', 'drop']} as const;
  for (const [suffix, look] of Object.entries(looks)) {
    const still = find(`text-boxes/${NAME}-layout-bar${suffix}.png`).exportProps, alert = find(`text-boxes/${NAME}-layout-bar-alert${suffix}.webm`);
    assert.deepEqual([still.tone, still.postmark, still.alert], [...look, false], suffix);
    assert.deepEqual([alert.exportProps.tone, alert.exportProps.postmark, alert.exportProps.alert], [...look, true], suffix);
    assert.deepEqual([alert.frames, alert.fps], [300, 60], suffix);
    assert.equal(alert.exportProps.transparent, true, suffix);
  }
});

test('pen-pal-post: the letter keeps its seal hanging where the screen has room, and the full column stays as tall as the screen', () => {
  for (const id of idsOf('chat')) {
    const dressed = find(`chat/${NAME}-${id}.png`), plain = find(`chat/${NAME}-${id}-plain.png`);
    assert.deepEqual([dressed.exportProps.extras, plain.exportProps.extras], [true, false], id);
    assert.equal(dressed.exportProps.bleed, id === 'chat-column' ? 32 : 48, id);
  }
  assert.equal(find(`chat/${NAME}-chat-column.png`).canvas.height, 1080);
});

test('pen-pal-post: the cameras take the gold line, the game and the screen the coral one', () => {
  const line = (id: string) => find(`borders/${NAME}-${id}.png`).exportProps.accentColor;
  for (const id of ['webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-vertical', 'layout-cam-16x9']) assert.equal(line(id), '#F6AE2D', id);
  for (const id of ['gameplay', 'layout-game', 'fullscreen', 'fullscreen-vertical']) assert.equal(line(id), '#F2674A', id);
});

test('pen-pal-post: the round cameras share one OBS mask, a white disc drawn by BorderLoop, and no other frame has one', () => {
  assert.deepEqual(inFolder('masks'), [`masks/${NAME}-webcam-round-mask.png`]);
  const mask = plan.find((file) => file.role === 'mask')!;
  assert.deepEqual([mask.composition, mask.canvas, mask.exportProps.mask, mask.exportProps.shape, mask.exportProps.radius], ['BorderLoop', {width: 560, height: 560}, true, 'circle', 280]);
  assert.deepEqual(plan.filter((file) => file.mask !== undefined).map((file) => [file.size, file.mask]),
    ['webcam-round-sm', 'webcam-round', 'webcam-round-lg'].map((id) => [id, mask.output]));
});

test('pen-pal-post: the scene ships with the thread and without it, the first one under the previews', () => {
  const scenes = plan.filter((file) => file.composition === 'PenPalCrowdLoop');
  assert.deepEqual(scenes.map((file) => [fileOf(file), file.exportProps.thread]), [
    [`backgrounds/${NAME}-background-scene.png`, true], [`backgrounds/${NAME}-background-scene-no-thread.png`, false],
  ]);
  assert.equal(plan[0], scenes[0]);
});

test('pen-pal-post: the three waiting screens, 12 s loops with a still each', () => {
  const screens = plan.filter((file) => file.composition === 'PenPalMapLoop');
  assert.deepEqual(screens.map((file) => [fileOf(file), file.exportProps.screen, file.frames]), [
    ['starting-soon', 'starting'], ['be-right-back', 'brb'], ['stream-ending', 'ending'],
  ].flatMap(([variant, screen]) => ['webm', 'png'].map((format) => [`backgrounds/${NAME}-background-${variant}.${format}`, screen, 720])));
  assert.deepEqual(plan.filter((file) => file.format === 'webm').length, 6, 'the only videos are the screens and the alerts');
});

test('pen-pal-post: the eight loose stamps, each under a name a buyer reads', () => {
  const names = {light: 'lighthouse', fruit: 'fruit', yarn: 'yarn', cactus: 'cactus', peak: 'mountain', radio: 'radio', bloom: 'flower', comet: 'comet'};
  assert.deepEqual(plan.filter((file) => file.kind === 'sticker').map((file) => [file.exportProps.stamp, fileOf(file)]),
    Object.entries(names).map(([stamp, name]) => [stamp, `stickers/${NAME}-sticker-${name}.png`]));
});

// Before the one-look scenes, qa:kit looked for plain twins this pack has not, and drew the game window alone.
test('pen-pal-post: qa:kit lays every piece of the scene on the grid, one bar of each paper', () => {
  const job = parseJob(buildKitJob(plan, {frames: [0]}));
  const {game, cam, chat, chatTall, bars} = STREAM_LAYOUT_16X9;
  const at = (name: string, {box}: {box: {x: number; y: number}}) => ({name: `${name}-0`, x: box.x, y: box.y});
  const barLayers = ['layout-bar', 'layout-bar-gold', 'layout-bar-sky'].map((name, i) => at(name, bars[i]!));
  const mock = (out: string) => job.mockups!.find((mockup) => mockup.out === out)!;
  assert.deepEqual(mock('mock-gameplay-0.png').layers, [at('layout-game', game), at('layout-cam-16x9', cam), at('layout-chat-lg', chat), ...barLayers]);
  assert.deepEqual(mock('mock-chatting-0.png').layers, [at('layout-game', game), at('layout-chat-tall', chatTall), ...barLayers]);
  assert.deepEqual(mock('mock-screen-0.png').layers.map((layer) => layer.name), ['fullscreen-0', 'layout-bar-gold-0']);
  assert.equal(mock('mock-gameplay-0.png').base, 'bg-PenPalCrowdLoop-scene-0');
});

test('pen-pal-post: no mockup video, whose first moving background would be a waiting screen behind the game', () => {
  assert.throws(() => planMockVideos(plan, ['mock-gameplay']), /pen-pal-post-background-scene\.png, ships only as a still, so a mockup over it would not move/);
});
