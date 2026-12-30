import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {getAsset, getOpenGlRenderer} from '../src/catalog';
import {GRID_SCENES, GRID_SCENES_BAR_COLORS, ONE_LOOK_SCENES, PAPER_BAR_SCENES, SCHEME_SCENES, STREAM_LAYOUT} from '../src/stream-grid';
import {
  LEGACY_MOCK_LAYOUTS, MAX_SHEET_WIDTH, MOCK_LAYOUTS, buildKitJob, mockLayoutsFor, contactSheet, diffImages, mergeStillProps, parseJob, regionProblems, regionReport, resolveOutDir,
  seamVerdict, sequenceVerdict, sheetGeometry, streamMockup, wrapFrame, type Rgba,
} from '../scripts/stills-job';

const solid = (width: number, height: number, rgba: [number, number, number, number]): Rgba => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return {width, height, data};
};

test('stills job: defaults, and every reference must name a still', () => {
  const job = parseJob({stills: [{name: 'a', id: 'ChatLoop'}], sheets: [{out: 'sheet.png', names: ['a']}]});
  assert.equal(job.stills[0]!.frame, 0);
  assert.deepEqual(job.sheets![0], {out: 'sheet.png', names: ['a'], cols: 2, width: 700, bg: 'checker'});
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], sheets: [{out: 's.png', names: ['b']}]}), /sheets\.0 \(s\.png\) refers to "b"/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], mockups: [{out: 'm.png', base: 'bg', layers: [{name: 'a', x: 0, y: 0}]}]}), /base refers to "bg"/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}, {name: 'a', id: 'Y'}]}), /"a" repeats/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], seams: ['z']}), /seams\.0 refers to "z"/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], sequences: [{name: 's', still: 'a', from: 5, to: 2}]}), /"to" comes before "from"/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X', typo: 1}]}), /Invalid stills job/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], sheets: [{out: '../x.png', names: ['a']}]}), /Invalid stills job/);
  assert.throws(() => parseJob({stills: []}), /Invalid stills job/);
  assert.throws(() => parseJob({stills: [{name: 'a', id: 'X'}], title: ''}), /Invalid stills job/);
  assert.deepEqual(parseJob({stills: [{name: 'a', id: 'X'}], baseline: {}}).baseline, {ref: 'HEAD'});
  // Heatmaps are opt-in: 30 full-size PNGs per sequence would eat the disk floor (BGC-24).
  const sequence = {name: 's', still: 'a', from: 0, to: 29};
  assert.equal(parseJob({stills: [{name: 'a', id: 'X'}], sequences: [sequence]}).sequences![0]!.heatmaps, false);
  assert.equal(parseJob({stills: [{name: 'a', id: 'X'}], sequences: [{...sequence, heatmaps: true}]}).sequences![0]!.heatmaps, true);
});

test('stills job: outDir is relative to the job file, else out/review/<date>-<job>', () => {
  const job = parseJob({stills: [{name: 'a', id: 'X'}]});
  assert.equal(resolveOutDir(job, '/tmp/jobs/halloween.json', '/repo', '2026-09-27'), '/repo/out/review/2026-09-27-halloween');
  assert.equal(resolveOutDir({...job, outDir: 'here'}, '/tmp/jobs/halloween.json', '/repo', '2026-09-27'), '/tmp/jobs/here');
});

test('stills job: props merge like a pack, with PNG output and transparent overlays', () => {
  const merged = mergeStillProps({
    preset: {theme: 'midnight', bleed: 24, width: 1}, props: {width: 2, bleed: 72}, sizeProps: {width: 400, bleed: 32}, overlay: true,
  });
  assert.deepEqual(merged, {theme: 'midnight', bleed: 72, width: 400, outputFormat: 'png', transparent: true});
  assert.deepEqual(mergeStillProps({preset: {}, props: undefined, sizeProps: {}, overlay: false}), {outputFormat: 'png'});
  assert.equal(wrapFrame(-1, 720), 719);
  assert.equal(wrapFrame(720, 720), 0);
});

test('stills job: diffs, the loop seam verdict and sheets capped at 1600 px', () => {
  const a = solid(4, 2, [10, 10, 10, 255]);
  const b = solid(4, 2, [20, 10, 10, 255]);
  assert.deepEqual(diffImages(a, a), {sameSize: true, identical: true, mean: 0, max: 0, changedShare: 0});
  assert.deepEqual(diffImages(a, b), {sameSize: true, identical: false, mean: 2.5, max: 10, changedShare: 0.25});
  assert.equal(diffImages(a, solid(2, 2, [0, 0, 0, 0])).sameSize, false);
  assert.equal(seamVerdict(0.4, 0.1).ok, true); // invisible, whatever the ratio
  assert.equal(seamVerdict(3, 1).ok, true);
  assert.deepEqual(seamVerdict(8, 1), {seamMean: 8, stepMean: 1, ratio: 8, ok: false});
  const geometry = sheetGeometry(Array(5).fill({width: 1920, height: 1080}), 5, 700);
  assert.ok(geometry.width <= MAX_SHEET_WIDTH);
  assert.equal(geometry.cells[0]!.h, Math.round((geometry.cellW * 1080) / 1920));
  const sheet = contactSheet([a, b, a], {cols: 2, width: 700, bg: 'dark'});
  assert.equal(sheet.width, 4 + 6 + 4); // never upscaled
  assert.equal(sheet.height, 2 + 6 + 2);
});

test('stills job: regions parse, check their refs, fit each canvas and land in the report', () => {
  const two = [{name: 'a', id: 'X'}, {name: 'b', id: 'Y'}];
  const job = parseJob({stills: two, regions: [
    {name: 'content', box: {x: 1, y: 0, w: 2, h: 2}, lift: 2}, {name: 'corner', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['b'], threshold: 10},
  ]});
  assert.equal(job.regions![0]!.threshold, 128);
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['z']}]}), /regions\.0 \(r\) refers to "z"/);
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 1, h: 1}}, {name: 'r', box: {x: 0, y: 0, w: 2, h: 1}}]}), /region name "r" repeats/);
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 1601, h: 10}, lift: 1.5}]}), /1601×10 is over 1600×900/);
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 10, h: 901}, lift: 1.5}]}), /10×901 is over 1600×900/);
  assert.equal(parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 1920, h: 1080}}]}).regions!.length, 1); // no lift, no limit
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 0, h: 1}}]}), /Invalid stills job/);
  assert.throws(() => parseJob({stills: two, regions: [{name: 'r', box: {x: 0, y: 0, w: 1, h: 1}, lift: 5}]}), /Invalid stills job/);
  const fits = new Map([['a', {width: 4, height: 2}], ['b', {width: 4, height: 2}]]);
  assert.deepEqual(regionProblems(job, fits), []);
  assert.deepEqual(regionProblems(job, new Map([['a', {width: 2, height: 2}], ['b', {width: 2, height: 2}]])), [
    'content: the box 1,0,2,2 leaves the 2×2 image of a', 'content: the box 1,0,2,2 leaves the 2×2 image of b',
  ]);
  // A region restricted to one still is checked only against that still's canvas.
  const wide = parseJob({stills: two, regions: [{name: 'wide', box: {x: 2, y: 0, w: 2, h: 2}, stills: ['b']}]});
  assert.deepEqual(regionProblems(wide, new Map([['a', {width: 1, height: 1}], ['b', {width: 4, height: 2}]])), []);
  // Opaque gray 64 everywhere: luma 64.
  const png = {width: 4, height: 2, data: new Uint8Array(4 * 2 * 4).map((_, i) => (i % 4 === 3 ? 255 : 64))};
  const forA = regionReport(png, 'a', job.regions!);
  assert.deepEqual(Object.keys(forA.stats!), ['content']);
  assert.deepEqual(forA.stats!.content, {meanLuma: 64, stdLuma: 0, p99Luma: 64, meanLstar: 27.09, aboveShare: 0, meanAlpha: 255, alphaNonZeroShare: 1});
  assert.deepEqual(forA.crops.map((crop) => [crop.file, crop.png.width, crop.png.height]), [['regions/a-content.png', 2, 2]]);
  assert.deepEqual([...forA.crops[0]!.png.data.subarray(0, 4)], [128, 128, 128, 255]); // lift 2 turns 64 into 128
  const forB = regionReport(png, 'b', job.regions!);
  assert.deepEqual(Object.keys(forB.stats!), ['content', 'corner']);
  assert.equal(forB.stats!.corner!.aboveShare, 1); // its threshold 10, not the default 128
  assert.deepEqual(forB.crops.map((crop) => crop.file), ['regions/b-content.png']); // corner has no lift, so no crop
  assert.equal(regionReport(png, 'a', []).stats, undefined);
  // Two still/region pairs that name the same lifted crop are refused.
  assert.throws(() => parseJob({stills: [{name: 'a-b', id: 'X'}, {name: 'a', id: 'Y'}], regions: [
    {name: 'c', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['a-b'], lift: 2}, {name: 'b-c', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['a'], lift: 2},
  ]}), /write regions\/a-b-c\.png/);
  assert.equal(parseJob({stills: [{name: 'a-b', id: 'X'}, {name: 'a', id: 'Y'}], regions: [
    {name: 'c', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['a-b'], lift: 2}, {name: 'b-c', box: {x: 0, y: 0, w: 1, h: 1}, stills: ['a']},
  ]}).regions!.length, 2); // without lift there is no crop to collide
});

test('stills job: a mockup places overlays by their box, bleed subtracted', () => {
  const overlay = solid(4, 4, [255, 0, 0, 255]);
  const mock = streamMockup({base: '#000000', width: 8, height: 8, maxWidth: 8, layers: [{image: overlay, x: 2, y: 2, bleed: 1}]});
  const at = (x: number, y: number) => mock.data[(y * 8 + x) * 4];
  assert.equal(at(0, 0), 0);
  assert.equal(at(1, 1), 255); // bleed starts one pixel before the box
  assert.equal(at(4, 4), 255);
  assert.equal(at(5, 5), 0);
});

test('qa:kit: the Halloween night pack becomes one job with sheets and mockups', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs/halloween-midnight.json'), 'utf8')));
  const job = parseJob(buildKitJob(planPack(manifest, realPackDeps), {frames: [0, 309]}));
  // The review page the run writes (index.html) names the pack, like its folder out/review/<date>-qa-<pack>/.
  assert.equal(job.title, 'halloween-midnight · qa:kit');
  const names = job.stills.map((still) => still.name);
  assert.ok(names.includes('bg-HalloweenLoop-0'));
  assert.ok(names.includes('chat-standard-309'));
  assert.ok(names.includes('webcam-16x9-lg-0'));
  // Stems are the buyer name after the pack: the plain twin keeps its variant, the mask never shows up.
  assert.ok(names.includes('chat-standard-plain-0'));
  assert.ok(!names.some((still) => still.includes('mask') || still.includes('halloween-midnight')));
  assert.equal(new Set(names).size, names.length);
  assert.ok(job.stills.every((still) => still.props?.outputFormat === undefined));
  assert.deepEqual(job.sheets!.map((sheet) => sheet.out).filter((out) => out.endsWith('-0.png')),
    ['sheet-chat-0.png', 'sheet-block-0.png', 'sheet-border-0.png', 'sheet-light-0.png']);
  const chatting = job.mockups!.find((mockup) => mockup.out === 'mock-chatting-0.png')!;
  assert.equal(chatting.base, 'bg-HalloweenLoop-0');
  // One focal piece keeps its ornaments; the others are plain, so the scene is not heavy.
  assert.deepEqual(chatting.layers.map((layer) => layer.name), ['webcam-16x9-lg-0', 'chat-standard-plain-0', 'lower-third-plain-0']);
  const gameplay = job.mockups!.find((mockup) => mockup.out === 'mock-gameplay-0.png')!;
  assert.deepEqual(gameplay.layers.map((layer) => layer.name), ['gameplay-plain-0', 'chat-standard-plain-0', 'webcam-round-sm-0', 'label-plain-0']);
  const screen = job.mockups!.find((mockup) => mockup.out === 'mock-screen-0.png')!;
  assert.deepEqual(screen.layers.map((layer) => layer.name), ['fullscreen-plain-0', 'label-sm-0']);
  // Every scene sits on the kit's own background, never on a flat color.
  assert.deepEqual(job.mockups!.filter((mockup) => mockup.out.endsWith('-0.png')).map((mockup) => mockup.base),
    ['bg-HalloweenLoop-0', 'bg-HalloweenLoop-0', 'bg-HalloweenLoop-0']);
  // Three backgrounds in one pack: one still each, told apart by their variant.
  const halloween = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs/halloween.json'), 'utf8')));
  const backgrounds = parseJob(buildKitJob(planPack(halloween, realPackDeps), {frames: [0]})).stills.map((still) => still.name).filter((still) => still.startsWith('bg-'));
  assert.deepEqual(backgrounds, ['bg-HalloweenLoop-midnight-0', 'bg-HauntedMansionLoop-haunted-mansion-0', 'bg-CobwebLoop-cobweb-0']);
});

// Dies with (mutations-stickers-f2.json): F2-7, the sheet-sticker line left out of SHEETS.
test('qa:kit: the sticker-pop stickers get their own sheet, six a row on the checker, and never the kit background', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs/sticker-pop.json'), 'utf8')));
  const job = parseJob(buildKitJob(planPack(manifest, realPackDeps), {frames: [0]}));
  const sheet = job.sheets!.find((entry) => entry.out === 'sheet-sticker-0.png')!;
  assert.ok(sheet, 'sheet-sticker-0.png');
  // One still per sticker in pack order (KIT_STICKERS: v2 adds the five peeled stars after the stars), six a row.
  assert.equal(sheet.names.length, 23);
  assert.deepEqual(sheet.names.slice(0, 2), ['sticker-star-orange-0', 'sticker-star-cream-0']);
  assert.deepEqual([sheet.cols, sheet.width, sheet.bg], [6, 200, 'checker']);
  // The mockups still sit on the first background, not on a sticker.
  assert.ok(job.mockups!.every((mockup) => mockup.base.startsWith('bg-SunburstLoop')), 'mockup base');
});

// Dies with (.cache/twitch-layout/mutations.json): G-10 mockLayoutsFor's every → some, G-11 its legacy fallback dropped;
// (.cache/stream-grid-16x9/mutations.json): S-11 the 4:3 scenes no longer tried, S-12 the default scenes back on the 4:3 cam,
// S-13 the 16:9 scene chosen without its pieces.
test('qa:kit: a pack with the layout grid sizes gets the grid scenes; a pack without them keeps the legacy scenes', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs/sticker-pop.json'), 'utf8')));
  const job = parseJob(buildKitJob(planPack(manifest, realPackDeps), {frames: [0]}));
  const scene = (out: string) => job.mockups!.find((mockup) => mockup.out === out)!.layers;
  const {game, cam, chat, chatTall, bars} = STREAM_LAYOUT;
  const barLayers = bars.map((bar) => ({name: 'layout-bar-plain-0', x: bar.box.x, y: bar.box.y}));
  assert.deepEqual(scene('mock-chatting-0.png'), [
    {name: 'layout-game-0', x: game.box.x, y: game.box.y}, {name: 'layout-chat-tall-plain-0', x: chatTall.box.x, y: chatTall.box.y}, ...barLayers]);
  assert.deepEqual(scene('mock-gameplay-0.png'), [
    {name: 'layout-game-0', x: game.box.x, y: game.box.y}, {name: 'layout-cam-plain-0', x: cam.box.x, y: cam.box.y},
    {name: 'layout-chat-plain-0', x: chat.box.x, y: chat.box.y}, ...barLayers]);
  assert.deepEqual(scene('mock-screen-0.png').map((layer) => layer.name), ['fullscreen-plain-0', 'label-sm-0']);
  // A new kit, the same pack with the 16:9 cam's pair in place of the 4:3 one, gets the 16:9 cam at its slot.
  const newKit = parseJob(buildKitJob(planPack({...manifest, items: manifest.items.map((item) => ({...item,
    ...(item.sizes && {sizes: item.sizes.map((size) => ({'layout-cam': 'layout-cam-16x9', 'layout-chat': 'layout-chat-lg'})[size] ?? size)})}))}, realPackDeps), {frames: [0]}));
  const newScene = (out: string) => newKit.mockups!.find((mockup) => mockup.out === out)!.layers;
  assert.deepEqual(newScene('mock-gameplay-0.png'), [
    {name: 'layout-game-0', x: 52, y: 82}, {name: 'layout-cam-16x9-plain-0', x: 1518, y: 82}, {name: 'layout-chat-lg-plain-0', x: 1506, y: 320}, ...barLayers]);
  assert.deepEqual(newScene('mock-chatting-0.png'), scene('mock-chatting-0.png'));
  // Per scene, the 16:9 cam first, then the 4:3 one, then the legacy scene; a scene counts only with every piece.
  // The kit has every size, with ornaments and plain, in one bar color.
  const oneColor = (variant: string | undefined) => variant === undefined || variant === 'plain';
  const without = (...missing: string[]) => mockLayoutsFor((size, variant) => oneColor(variant) && !missing.includes(size));
  assert.deepEqual(without('layout-cam-16x9')[1], GRID_SCENES[1]);
  assert.deepEqual(without('layout-chat-lg')[1], GRID_SCENES[1]);
  assert.deepEqual(without('layout-cam', 'layout-chat'), MOCK_LAYOUTS);
  assert.deepEqual(without('layout-cam-16x9', 'layout-chat')[1], LEGACY_MOCK_LAYOUTS[1]);
  assert.deepEqual(without(), MOCK_LAYOUTS);
  assert.deepEqual(mockLayoutsFor(() => false), LEGACY_MOCK_LAYOUTS);
  assert.deepEqual(without('layout-cam-16x9', 'layout-cam').map((layout) => layout.layers[0]!.size), ['layout-game', 'gameplay', 'fullscreen']);
});

// Dies with (.cache/overlay-back-page-doodles/kit/mutations.json): bareScene no longer tried in mockLayoutsFor.
test('qa:kit: a kit without ornaments gets the 16:9 scenes with its pieces by their one name', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs/back-page-doodles.json'), 'utf8')));
  const job = parseJob(buildKitJob(planPack(manifest, realPackDeps), {frames: [0]}));
  assert.deepEqual(job.mockups!.map((mockup) => [mockup.out, mockup.layers]), MOCK_LAYOUTS.map(({out, layers}) =>
    [`${out}-0.png`, layers.map(({size, x, y}) => ({name: `${size}-0`, x, y}))]));
  // The scenes sit on the sheet, never on the front towers, a transparent file.
  assert.ok(job.mockups!.every((mockup) => mockup.base === 'bg-DoodleMazeLoop-maze-0'), 'mockup base');
});

// Dies with (mutations-K1.json): the scenes with a bar of each color not tried, or tried in place of the pack's own.
test('qa:kit: only a pack that sells its bar in three colors gets the scene with one of each; every other keeps its own', () => {
  const folder = path.join(import.meta.dirname, '../packs');
  const scenesOf = (file: string) => {
    const plan = planPack(parsePackManifest(JSON.parse(readFileSync(path.join(folder, file), 'utf8'))), realPackDeps);
    return mockLayoutsFor((size, variant) => plan.some((entry) => entry.role !== 'mask' && entry.size === size && entry.variant === variant));
  };
  const screen = LEGACY_MOCK_LAYOUTS[2]!;
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json'))) {
    const expected = file === 'corner-store.json' ? [...GRID_SCENES_BAR_COLORS, screen]
      // The same scenes as a new kit's, with the pieces by their one name.
      : file === 'back-page-doodles.json' ? MOCK_LAYOUTS.map(({out, layers}) => ({out, layers: layers.map(({size, x, y}) => ({size, x, y}))}))
      : file === 'tape-club.json' ? [...ONE_LOOK_SCENES, screen]
      : file === 'pen-pal-post.json' ? [...ONE_LOOK_SCENES, {out: 'mock-screen', layers: [{size: 'fullscreen', x: 0, y: 0}, {size: 'layout-bar', variant: 'gold', x: 80, y: 880}]}]
      : file === 'cut-paste-zine.json' ? [...PAPER_BAR_SCENES, {out: 'mock-screen', layers: [{size: 'fullscreen', x: 0, y: 0}, {size: 'layout-bar', variant: 'blue', x: 80, y: 880}]}]
      : file === 'sunday-groove.json' ? [...SCHEME_SCENES, {out: 'mock-screen', layers: [
        {size: 'fullscreen', variant: 'plain-orange-teal', x: 0, y: 0}, {size: 'label-sm', variant: 'orange-teal', x: 80, y: 960}]}]
      : file === 'paper-dunes.json' ? MOCK_LAYOUTS
      : file === 'late-signal.json' ? MOCK_LAYOUTS
      : file === 'sticker-pop.json' ? [...GRID_SCENES, screen] : LEGACY_MOCK_LAYOUTS;
    assert.deepEqual(scenesOf(file), expected, file);
  }
  // Short of one color, or of the camera with its ornaments, the scenes are the ones of any new kit.
  const missing = (piece: string) => mockLayoutsFor((size, variant) => `${size}:${variant ?? ''}` !== piece);
  assert.deepEqual(missing('layout-bar:cream-plain'), MOCK_LAYOUTS);
  assert.deepEqual(missing('layout-cam-16x9:')[1], MOCK_LAYOUTS[1]);
});

// Dies with (mutations-K1.json): the light sheet back on the pieces without a variant only.
test('qa:kit: the light sheet shows the pieces without a variant or, in a pack whose every file names its color, the first color', () => {
  const folder = path.join(import.meta.dirname, '../packs');
  const lightOf = (file: string) => {
    const plan = planPack(parsePackManifest(JSON.parse(readFileSync(path.join(folder, file), 'utf8'))), realPackDeps);
    return buildKitJob(plan, {frames: [0]}).sheets.find((sheet) => sheet.out === 'sheet-light-0.png')?.names;
  };
  const sizes = ['chat-standard', 'card', 'webcam-16x9', 'webcam-round-sm'];
  assert.deepEqual(lightOf('sunday-groove.json'), sizes.map((size) => `${size}-orange-teal-0`));
  for (const file of ['corner-store.json', 'sticker-pop.json', 'halloween-midnight.json', 'pen-pal-post.json', 'cut-paste-zine.json', 'neon.json']) {
    assert.deepEqual(lightOf(file), sizes.map((size) => `${size}-0`), file);
  }
  assert.equal(lightOf('groove-backgrounds.json'), undefined);
});

test('a sequence passes only while every frame stays within its tolerance', () => {
  const frames = (...maxes: number[]) => maxes.map((max, frame) => ({frame, sameSize: true, max}));
  assert.equal(sequenceVerdict(frames(0, 0, 0), 0).ok, true);
  assert.deepEqual(sequenceVerdict(frames(0, 1, 0), 0), {tolerance: 0, maxDelta: 1, over: [1], ok: false});
  assert.deepEqual(sequenceVerdict(frames(3, 24, 0), 24), {tolerance: 24, maxDelta: 24, over: [], ok: true});
  assert.deepEqual(sequenceVerdict(frames(3, 25, 0), 24).over, [1]);
  assert.equal(sequenceVerdict([{frame: 0, sameSize: false}], 255).ok, false);
});

/**
 * The determinism jobs (`npm run stills -- tests/determinism-<name>.json`), measured on 2026-10-04
 * (BGC-24). Cobweb is byte for byte since its <svg> remounts every frame. Wuthering Waves renders
 * under ANGLE, where its swaying lotus flower drifts up to 24/255 from a fresh still (15 with the
 * flower held still): Chrome's GPU raster, not the drawing. A job shares one browser, so a job held
 * to 0 must not include an ANGLE composition: under ANGLE even the keyed Cobweb drifts. The one
 * exception is a painting drawn whole by one shader, with no SVG to raster: the watercolour flow,
 * 30 frames from one tab, came out byte for byte the same as fresh stills (2026-10-09). The galaxy
 * is drawn the same way and came out byte for byte too (30 frames, 2026-10-14).
 */
test('the determinism jobs keep their measured tolerances, and the exact one stays off ANGLE', () => {
  const jobOf = (name: string) => parseJob(JSON.parse(readFileSync(new URL(`./determinism-${name}.json`, import.meta.url), 'utf8')));
  const toleranceOf = (name: string) => jobOf(name).sequences!.map((sequence) => sequence.tolerance);
  assert.deepEqual(toleranceOf('cobweb'), [0]);
  assert.deepEqual(toleranceOf('wuthering-waves'), [24]);
  assert.deepEqual(toleranceOf('watercolor'), [0]);
  assert.deepEqual(toleranceOf('galaxy'), [0]);
  assert.deepEqual(jobOf('cobweb').stills.map((still) => getOpenGlRenderer(getAsset(still.id))), [null]);
  assert.deepEqual(jobOf('wuthering-waves').stills.map((still) => getOpenGlRenderer(getAsset(still.id))), ['angle']);
  assert.deepEqual(jobOf('watercolor').stills.map((still) => getOpenGlRenderer(getAsset(still.id))), ['angle']);
  assert.deepEqual(jobOf('galaxy').stills.map((still) => getOpenGlRenderer(getAsset(still.id))), ['angle']);
});
