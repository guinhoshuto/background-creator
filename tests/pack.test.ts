import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {gibibytes, type DiskWait} from '../scripts/disk';
import {resolveExport} from '../scripts/export';
import {diskNeed} from '../scripts/pack-estimate';
import {
  deliveryVersion, dryRunReport, dryRunText, existingManifestFile, filterPlan, packFileEntry, packManifestSchema, packPropsHash, parsePackManifest,
  planPack, realPackDeps, recordedFiles, runPack, scratchText, type PackAsset, type PackDeps, type PackManifest, type PlannedFile, type PackRunEffects,
} from '../scripts/pack-plan';
import {openSources} from '../scripts/pack-sources';
import {assetCatalog, getAsset, getMaskCompositionOf, getMotionOf} from '../src/catalog';
import {doodleMazeLoopSchema, doodlePalette} from '../src/backgrounds/DoodleMazeLoop';
import {DOODLE_PALETTE} from '../src/backgrounds/doodle-maze/pen';
import {getBoxCanvas} from '../src/overlays/shared/box';
import type {AssetKind} from '../src/kinds';
import {sizesForKind} from '../src/sizes';
import {maskGroupsOf} from './helpers/masks';
import {BACKGROUND_PACK_KITS, KIT_ALERTS, KIT_BAR_COLOURS, isBareKit, kitSetOf, KIT_BACKGROUND_VARIANTS, KIT_BOX_STYLES, KIT_STICKERS, KIT_THEMES, OVERLAY_THEMES, THEMED_PACKS, VERTICAL_PACKS, backgroundPacksIn, boxStylesOf, droppedWebms, expectedPackFiles, isStaticOnly, layoutSizeCount, packSizesForKind, themePresetNames, type KitTheme} from './helpers/themes';

const root = fileURLToPath(new URL('../', import.meta.url));

/** A strict fake schema: known keys with defaults, unknown keys refused like `.strict()`. */
const fakeParse = (defaults: Record<string, unknown>) => (props: Record<string, unknown>) => {
  for (const key of Object.keys(props)) if (!(key in defaults)) throw new Error(`Unrecognized key: "${key}"`);
  return {...defaults, ...props};
};

const common = {durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#000000', outputFormat: 'webm', guides: false};

const sized = (id: string, kind: 'chat' | 'block' | 'border', box: {width: number; height: number; bleed: number}): PackAsset => ({
  id, kind,
  parse: fakeParse({...common, transparent: true, ...box, fit: 'window', ...(kind === 'chat' ? {} : {shape: 'rectangle'}), halo: 8, glow: 12}),
  layout: (props) => {
    const {canvas, box: rect} = getBoxCanvas(props as {width: number; height: number; bleed: number});
    const content = {x: rect.x + 16, y: rect.y + 16, width: rect.width - 32, height: rect.height - 32};
    return {canvas, box: rect, content, ...(kind === 'border' ? {hole: rect} : {}), outset: 0};
  },
});

const fakeAssets: Record<string, PackAsset> = {
  FakeLoop: {id: 'FakeLoop', kind: 'background', parse: fakeParse({...common, speed: 1}), layout: null},
  ChatLoop: sized('ChatLoop', 'chat', {width: 400, height: 600, bleed: 32}),
  BlockLoop: sized('BlockLoop', 'block', {width: 640, height: 360, bleed: 32}),
  BorderLoop: sized('BorderLoop', 'border', {width: 640, height: 360, bleed: 48}),
};

const fakePresets: Record<string, unknown> = {
  'test-background': {speed: 3, outputFormat: 'mp4', durationSeconds: 4},
  'chat-test': {glow: 20, width: 999, transparent: true},
  'block-test': {halo: 10},
  'border-test': {fit: 'screen'},
  'broken': [1, 2],
};

const fakeDeps: PackDeps = {
  getAsset: (id) => {
    const asset = fakeAssets[id];
    if (!asset) throw new Error(`Unknown composition: ${id}.`);
    return asset;
  },
  readPreset: (name) => {
    if (!(name in fakePresets)) throw new Error(`Preset not found: presets/${name}.json.`);
    return fakePresets[name];
  },
};

const manifest = (items: PackManifest['items'], name = 'test'): PackManifest => ({name, items});

test('pack: the manifest is strict and refuses unknown fields with a message in English', () => {
  const valid = {name: 'neon', items: [{composition: 'ChatLoop', formats: ['webm']}]};
  assert.deepEqual(parsePackManifest(valid), valid);
  // A pack has no title: the name is all it has, so a title is an unknown field.
  assert.throws(() => parsePackManifest({...valid, title: 'Neon'}), /Invalid pack manifest/);
  assert.throws(() => parsePackManifest({...valid, extra: 1}), /Invalid pack manifest/);
  // Keys follow the SPEC (English, like the preset props): the old pt-BR keys are unknown now.
  assert.throws(() => parsePackManifest({...valid, items: [{composition: 'ChatLoop', formats: ['webm'], tamanhos: ['x']}]}), /Invalid pack manifest/);
  assert.throws(() => parsePackManifest({...valid, items: [{composition: 'ChatLoop', formats: []}]}), /Invalid pack manifest/);
  assert.throws(() => parsePackManifest({...valid, items: [{composition: 'ChatLoop', formats: ['avi']}]}), /formats/);
  assert.throws(() => parsePackManifest({...valid, name: 'Neon Pack'}), /lowercase letters/);
  assert.throws(() => parsePackManifest({...valid, items: [{composition: 'ChatLoop', preset: 'presets/x.json', formats: ['png']}]}), /without folder or extension/);
  assert.throws(() => parsePackManifest({...valid, items: []}), /Invalid pack manifest/);
});

test('pack: the plan follows the manifest\'s order and names <pack>-<piece>.<ext> in the kind\'s folder', () => {
  const plan = planPack(manifest([
    {composition: 'FakeLoop', preset: 'test-background', formats: ['webm', 'png']},
    {composition: 'ChatLoop', preset: 'chat-test', sizes: ['chat-compact', 'chat-column'], formats: ['webm', 'png']},
    {composition: 'BorderLoop', sizes: ['fullscreen'], formats: ['mov']},
  ]), fakeDeps);
  assert.deepEqual(plan.map((file) => file.output), [
    'out/packs/test/backgrounds/test-background.webm',
    'out/packs/test/backgrounds/test-background.png',
    'out/packs/test/chat/test-chat-compact.webm',
    'out/packs/test/chat/test-chat-compact.png',
    'out/packs/test/chat/test-chat-column.webm',
    'out/packs/test/chat/test-chat-column.png',
    'out/packs/test/borders/test-fullscreen.mov',
  ]);
  assert.deepEqual(plan.map((file) => file.folder), ['backgrounds', 'backgrounds', 'chat', 'chat', 'chat', 'chat', 'borders']);
  assert.deepEqual(plan[0]!.canvas, {width: 1920, height: 1080}, 'backgrounds use their kind\'s fixed size');
  assert.deepEqual(plan[2]!.canvas, {width: 424, height: 544});
  assert.deepEqual(plan[4]!.canvas, {width: 512, height: 1080});
  assert.deepEqual(plan[6]!.canvas, {width: 1920, height: 1080});
  assert.equal(plan[2]!.size, 'chat-compact');
  assert.equal(plan[0]!.size, undefined);
  // fps and frames come from the shared metadata rule: 60 fps, 4 s from the preset.
  assert.deepEqual([plan[0]!.fps, plan[0]!.frames], [60, 240]);
  assert.equal(plan[1]!.frame, 0, 'PNG uses frame 0 by default');
  assert.equal(plan[0]!.frame, undefined, 'videos take no frame');
});

test('pack: props merge preset < item props < size < format', () => {
  const [file] = planPack(manifest([{
    composition: 'ChatLoop', preset: 'chat-test', props: {glow: 4, width: 800, seed: 7, outputFormat: 'gif'},
    sizes: ['chat-tall'], formats: ['webm'],
  }]), fakeDeps);
  assert.deepEqual(file!.props, {glow: 4, width: 400, height: 800, bleed: 32, transparent: true, seed: 7, outputFormat: 'webm'});
  // A window size fixes the product even over a full-screen preset.
  const [border] = planPack(manifest([{composition: 'BorderLoop', preset: 'border-test', sizes: ['webcam-4x3'], formats: ['png']}]), fakeDeps);
  assert.equal(border!.props.fit, 'window');
  assert.equal(border!.output, 'out/packs/test/borders/test-webcam-4x3.png');
});

test('pack: the item\'s bleed wins over the size\'s (the box stays the size\'s)', () => {
  const [file] = planPack(manifest([{
    composition: 'BorderLoop', props: {bleed: 96, width: 999}, sizes: ['gameplay'], formats: ['webm'],
  }]), fakeDeps);
  assert.deepEqual([file!.props.width, file!.props.height, file!.props.bleed], [1440, 810, 96]);
  assert.deepEqual(file!.canvas, {width: 1440 + 2 * 96, height: 810 + 2 * 96});
  assert.equal(file!.output, 'out/packs/test/borders/test-gameplay.webm', 'the name follows the size');
  // Without an item bleed, the size's.
  const [plain] = planPack(manifest([{composition: 'BorderLoop', sizes: ['gameplay'], formats: ['webm']}]), fakeDeps);
  assert.equal(plain!.props.bleed, 48);
});

test('pack: the variant marks the file names, and the same size can go twice into one pack', () => {
  const plan = planPack(manifest([
    {composition: 'FakeLoop', formats: ['png']},
    {composition: 'FakeLoop', props: {speed: 2}, formats: ['png'], variant: 'slow'},
    {composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm', 'png']},
    {composition: 'ChatLoop', props: {glow: 0}, sizes: ['chat-standard'], formats: ['webm', 'png'], variant: 'plain'},
    {composition: 'BlockLoop', props: {width: 700, height: 100, bleed: 16}, formats: ['webm'], variant: 'v2'},
  ]), fakeDeps);
  assert.deepEqual(plan.map((file) => file.output), [
    'out/packs/test/backgrounds/test-background.png',
    'out/packs/test/backgrounds/test-background-slow.png',
    'out/packs/test/chat/test-chat-standard.webm',
    'out/packs/test/chat/test-chat-standard.png',
    'out/packs/test/chat/test-chat-standard-plain.webm',
    'out/packs/test/chat/test-chat-standard-plain.png',
    'out/packs/test/text-boxes/test-700x100-v2.webm',
  ]);
  assert.equal(plan[4]!.props.glow, 0);
  // Two variants of one window share its OBS mask, planned once.
  const borders = planPack(manifest([
    {composition: 'BorderLoop', sizes: ['webcam-16x9'], formats: ['webm']},
    {composition: 'BorderLoop', sizes: ['webcam-16x9'], formats: ['webm'], variant: 'plain'},
  ]), realPackDeps);
  assert.deepEqual(borders.map((file) => path.posix.basename(file.output)), [
    'test-webcam-16x9.webm', 'test-webcam-16x9-mask.png', 'test-webcam-16x9-plain.webm',
  ]);
  assert.equal(borders[2]!.mask, borders[1]!.output);
  // The variant becomes part of a file name: a slug only.
  const item = {composition: 'ChatLoop', formats: ['webm']};
  for (const variant of ['Plain Look', 'plain_look', '', 'a/b', 'plain--x', '-plain']) {
    assert.throws(() => parsePackManifest({name: 'test', items: [{...item, variant}]}), /Invalid pack manifest/, variant);
  }
  assert.throws(() => parsePackManifest({name: 'test', items: [{...item, variant: 'X'}]}), /lowercase letters/);
  for (const name of ['Test', 'test--pack', 'test-', '-test']) {
    assert.throws(() => parsePackManifest({name, items: [item]}), /single hyphens/, name);
  }
  // Segments that already mean something in a buyer file name.
  for (const variant of ['mask', 'background', 'sm', 'lg', 'sm-plain', 'plain-lg', 'no-mask-x']) {
    assert.throws(() => parsePackManifest({name: 'test', items: [{...item, variant}]}), /cannot hold the segments mask, background, sm, lg/, variant);
  }
  assert.doesNotThrow(() => parsePackManifest({name: 'test', items: [{...item, variant: 'small-mansion'}]}));
  // A variant never makes a file read as another size of its kind.
  for (const variant of ['vertical', 'vertical-plain']) {
    assert.throws(
      () => planPack(manifest([{composition: 'BorderLoop', sizes: ['fullscreen'], formats: ['png'], variant}]), fakeDeps),
      /Item 1 \(BorderLoop\): the variant .* reads as the size fullscreen-vertical: pick another variant\./, variant,
    );
  }
  assert.equal(planPack(manifest([{composition: 'BorderLoop', sizes: ['fullscreen-vertical'], formats: ['png'], variant: 'plain'}]), fakeDeps)[0]!.output,
    'out/packs/test/borders/test-fullscreen-vertical-plain.png');
});

test('pack: without sizes, free-size items use the size from their props in the name', () => {
  const plan = planPack(manifest([
    {composition: 'BlockLoop', preset: 'block-test', formats: ['webm']},
    {composition: 'BlockLoop', props: {width: 700, height: 100, bleed: 16}, formats: ['webm']},
  ]), fakeDeps);
  assert.deepEqual(plan.map((file) => file.output), [
    'out/packs/test/text-boxes/test-card.webm',
    'out/packs/test/text-boxes/test-700x100.webm',
  ]);
  assert.deepEqual(plan[1]!.canvas, {width: 732, height: 132});
});

test('pack: sizes on backgrounds and sizes of another kind are refused in English', () => {
  assert.throws(
    () => planPack(manifest([{composition: 'FakeLoop', sizes: ['card'], formats: ['webm']}]), fakeDeps),
    /Item 1 \(FakeLoop\): .*with a fixed size \(1920×1080\): remove "sizes"/,
  );
  assert.throws(
    () => planPack(manifest([{composition: 'ChatLoop', formats: ['webm']}, {composition: 'ChatLoop', sizes: ['webcam-16x9'], formats: ['webm']}]), fakeDeps),
    /Item 2 \(ChatLoop\): Size webcam-16x9 is for borders, not chat backgrounds/,
  );
  assert.throws(
    () => planPack(manifest([{composition: 'ChatLoop', sizes: ['giant'], formats: ['webm']}]), fakeDeps),
    /Unknown size: giant/,
  );
});

test('pack: an invalid composition, preset or props stop the plan before any render', () => {
  assert.throws(() => planPack(manifest([{composition: 'NoSuchLoop', formats: ['webm']}]), fakeDeps), /Item 1 \(NoSuchLoop\): Unknown composition/);
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', preset: 'gone', formats: ['webm']}]), fakeDeps), /Preset not found/);
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', preset: 'broken', formats: ['webm']}]), fakeDeps), /JSON object/);
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', props: {typo: 1}, formats: ['webm']}]), fakeDeps), /typo/);
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', props: {guides: true}, formats: ['png']}]), fakeDeps), /turn guides off/);
});

test('pack: repeated file names are refused', () => {
  assert.throws(
    () => planPack(manifest([
      {composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm']},
      {composition: 'ChatLoop', preset: 'chat-test', sizes: ['chat-standard'], formats: ['png', 'webm']},
    ]), fakeDeps),
    /Item 2 \(ChatLoop\) repeats the file out\/packs\/test\/chat\/test-chat-standard\.webm, already produced by Item 1/,
  );
  assert.throws(
    () => planPack(manifest([{composition: 'ChatLoop', sizes: ['chat-tall', 'chat-tall'], formats: ['webm']}]), fakeDeps),
    /repeats the file/,
  );
});

test('pack: frame is valid only with PNG and must exist in the loop', () => {
  const plan = planPack(manifest([{composition: 'ChatLoop', formats: ['gif', 'png'], frame: 120}]), fakeDeps);
  assert.deepEqual(plan.map((file) => [file.format, file.frame, file.fps]), [['gif', undefined, 50], ['png', 120, 60]]);
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', formats: ['webm'], frame: 3}]), fakeDeps), /"frame" only applies to PNG/);
  // 8 s at 60 fps: frames 0…479.
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', formats: ['png'], frame: 480}]), fakeDeps), /from 0 to 479/);
});

const samplePlan = () => planPack(manifest([
  {composition: 'FakeLoop', formats: ['webm']},
  {composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm', 'png']},
  {composition: 'BorderLoop', sizes: ['webcam-16x9'], formats: ['png']},
]), fakeDeps);

test('pack: --only filters by path and refuses an empty filter', () => {
  const plan = samplePlan();
  assert.equal(filterPlan(plan, undefined).length, 4);
  assert.deepEqual(filterPlan(plan, 'CHAT-STANDARD').map((file) => file.format), ['webm', 'png']);
  assert.deepEqual(filterPlan(plan, '.png').map((file) => file.composition), ['ChatLoop', 'BorderLoop']);
  assert.throws(() => filterPlan(plan, 'xyz'), /No pack file contains "xyz"/);
});

test('pack: --dry-run lists each file with its file size and the total', () => {
  const plan = samplePlan();
  const text = dryRunText(plan, new Set(['out/packs/test/chat/test-chat-standard.png']));
  assert.deepEqual(text.split('\n'), [
    'out/packs/test/backgrounds/test-background.webm  1920×1080, 60 fps, 480 frames',
    'out/packs/test/chat/test-chat-standard.webm  464×664, 60 fps, 480 frames',
    'out/packs/test/chat/test-chat-standard.png  464×664, frame 0 (already exists)',
    'out/packs/test/borders/test-webcam-16x9.png  736×456, frame 0',
    'Total: 4 files.',
  ]);
  assert.match(dryRunText(plan.slice(0, 1)), /Total: 1 file\.$/);
});

const FAKE_BYTES: Record<string, number> = {webm: 4_321_000, png: 12_345, mp4: 2_000_000, gif: 300_000, mov: 9_000_000};

/** Stands for the hash of a composition's sources. */
const fakeSources = (composition: string) => `sources of ${composition}`;

/** In-memory disk for the run loop: files are paths, JSON files hold parsed data. */
const fakeRun = (initial: Record<string, unknown> = {}, freeBytes = 10 * 1024 ** 3) => {
  const disk = new Map<string, unknown>(Object.entries(initial));
  const exported: string[] = [];
  const logs: string[] = [];
  const effects: PackRunEffects = {
    exists: async (file) => disk.has(file),
    freeBytes: async () => freeBytes,
    exportFile: async (file: PlannedFile, overwrite) => {
      if (disk.has(file.output) && !overwrite) throw new Error('already exists');
      exported.push(file.output);
      // Stands for the file's bytes: fileBytes reads it back as the size on disk.
      disk.set(file.output, FAKE_BYTES[file.format]);
      // exportAsset publishes a sidecar next to sized kinds only.
      if (file.kind !== 'background') {
        const layout = fakeDeps.getAsset(file.composition).layout!(file.props);
        disk.set(`${file.output}.json`, {
          canvas: layout.canvas, box: layout.box, content: layout.content, hole: layout.hole ?? null,
          bleed: file.props.bleed, fps: file.fps, frames: file.format === 'png' ? 1 : file.frames,
          ...(file.frame === undefined ? {} : {frame: file.frame}), format: file.format, alpha: true,
        });
      }
    },
    readJson: async (file) => (disk.has(file) ? disk.get(file) : null),
    fileBytes: async (file) => {
      const size = disk.get(file);
      if (typeof size !== 'number') throw new Error(`no file ${file}`);
      return size;
    },
    remove: async (file) => {disk.delete(file);},
    writeManifest: async (file, data) => {disk.set(file, structuredClone(data));},
    sweepScratch: async () => {
      const leftovers = [...disk.keys()].filter((file) => file.split('/').some((part) => part.startsWith('.asset-render-')));
      for (const file of leftovers) disk.delete(file);
      logs.push('sweep');
      return leftovers;
    },
    sourcesHash: fakeSources,
    log: (message) => logs.push(message),
  };
  return {disk, exported, logs, effects};
};

test('pack: the run exports one at a time, moves the sidecars into the manifest and cleans up the folders', async () => {
  const plan = samplePlan();
  const run = fakeRun();
  const result = await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.deepEqual(run.exported, plan.map((file) => file.output));
  assert.deepEqual([result.rendered, result.skipped], [4, 0]);
  assert.equal([...run.disk.keys()].some((file) => file.endsWith('.png.json') || file.endsWith('.webm.json')), false, 'no stray sidecars');
  const data = run.disk.get('out/packs/test/manifest.json') as {name: string; files: Record<string, unknown>[]};
  assert.deepEqual(Object.keys(data).sort(), ['files', 'name', 'profile'], 'the manifest records the name, the profile and the files, no title');
  assert.equal(data.name, 'test');
  assert.deepEqual(data.files.map((entry) => entry.file), [
    'backgrounds/test-background.webm',
    'borders/test-webcam-16x9.png',
    'chat/test-chat-standard.png',
    'chat/test-chat-standard.webm',
  ]);
  const border = data.files.find((entry) => entry.file === 'borders/test-webcam-16x9.png')!;
  assert.deepEqual(border, {
    file: 'borders/test-webcam-16x9.png', composition: 'BorderLoop', kind: 'border', size: 'webcam-16x9', format: 'png',
    canvas: {width: 736, height: 456}, box: {x: 48, y: 48, width: 640, height: 360},
    content: {x: 64, y: 64, width: 608, height: 328}, hole: {x: 48, y: 48, width: 640, height: 360},
    bleed: 48, fps: 60, frames: 1, frame: 0, alpha: true,
    propsHash: packPropsHash(plan.find((file) => file.composition === 'BorderLoop')!), sourcesHash: fakeSources('BorderLoop'),
    bytes: 12_345,
  });
  const background = data.files.find((entry) => entry.file === 'backgrounds/test-background.webm')!;
  assert.deepEqual(background.canvas, {width: 1920, height: 1080});
  assert.deepEqual(background.box, {x: 0, y: 0, width: 1920, height: 1080});
  assert.equal(background.hole, null);
  assert.equal(background.frames, 480);
  assert.equal(background.alpha, false);
});

const GiB = 1024 ** 3;

/** `--wait-disk` on a fake disk: `readings` are what freeBytes reads in turn, the last one repeated; sleeping only moves the clock. */
const diskWaitRun = (readings: number[], initial: Record<string, unknown> = {}) => {
  const run = fakeRun(initial);
  const left = [...readings];
  const sleeps: number[] = [];
  const slotEvents: string[] = [];
  let clock = 1_000_000;
  const effects: PackRunEffects = {
    ...run.effects,
    freeBytes: async () => (left.length > 1 ? left.shift()! : left[0]!),
  };
  const diskWait: DiskWait = {
    sleep: async (ms) => {
      // A wait that never gives up fails here, instead of spinning without ever yielding to the test timeout.
      if (sleeps.length >= 200) throw new Error('still waiting after 200 sleeps');
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    withoutSlot: async (wait) => {
      slotEvents.push('given back');
      await wait();
      slotEvents.push('taken again');
    },
  };
  const waitLines = () => run.logs.filter((line) => line.startsWith('waiting for disk:'));
  return {...run, effects, diskWait, sleeps, slotEvents, waitLines};
};

const packFor = (plan: PlannedFile[]) => ({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, diskLabel: 'out'});

test('pack --wait-disk: a dip before a file logs one line, waits every 5 min without the slot, then the run completes', async () => {
  const plan = samplePlan();
  // Start, first file, then the second file reads 1 GiB on its check and on two polls; the third poll finds space.
  const run = diskWaitRun([10 * GiB, 10 * GiB, 1 * GiB, 1 * GiB, 1 * GiB, 10 * GiB]);
  const result = await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.deepEqual(run.exported, plan.map((file) => file.output));
  assert.deepEqual([result.rendered, result.skipped], [4, 0]);
  assert.equal(run.waitLines().length, 1, 'one line per wait, not one per retry');
  assert.match(run.waitLines()[0]!, /^waiting for disk: 1\.0 GiB free, next file needs \d+\.\d GiB and 2\.0 GiB must stay free$/);
  assert.deepEqual(run.sleeps, [300_000, 300_000, 300_000], 'a check every 5 min');
  assert.deepEqual(run.slotEvents, ['given back', 'taken again']);
  // The line comes after the first file and before the second, which still renders.
  const at = run.logs.indexOf(run.waitLines()[0]!);
  assert.ok(run.logs.slice(0, at).some((line) => line.startsWith('[1/4]')));
  assert.ok(run.logs[at + 1]!.startsWith('[2/4]'), run.logs[at + 1]);
});

test('pack --wait-disk: above 2 GiB it still waits when the next file would leave less, and goes on at exactly enough', async () => {
  const plan = samplePlan();
  const need = diskNeed(plan[0]!);
  assert.ok(need > 0);
  const free = 2 * GiB + need;
  const run = diskWaitRun([10 * GiB, free - 1, free, 10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.deepEqual(run.waitLines(), [`waiting for disk: ${gibibytes(free - 1)} free, next file needs ${gibibytes(need)} and 2.0 GiB must stay free`]);
  assert.equal(run.sleeps.length, 1);
  assert.deepEqual(run.exported, plan.map((file) => file.output));
});

test('pack: without --wait-disk the same dip fails with the floor\'s message, sleeping nothing', async () => {
  const plan = samplePlan();
  const run = diskWaitRun([10 * GiB, 10 * GiB, 1 * GiB, 10 * GiB]);
  await assert.rejects(
    runPack({...packFor(plan), effects: run.effects}),
    /^Error: Not enough free disk in out: 1\.0 GiB free, below the 2\.0 GiB a running render keeps\. Free space \(npm run clean -- --apply\) and run the same command again; finished files will be skipped\.$/,
  );
  assert.deepEqual(run.exported, [plan[0]!.output]);
  assert.deepEqual(run.waitLines(), []);
  assert.deepEqual(run.sleeps, []);
  assert.deepEqual(run.slotEvents, []);
});

test('pack --wait-disk: with the floor holding it never waits nor touches the slot', async () => {
  const plan = samplePlan();
  const run = diskWaitRun([10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.deepEqual(run.exported, plan.map((file) => file.output));
  assert.deepEqual(run.waitLines(), []);
  assert.deepEqual(run.sleeps, []);
  assert.deepEqual(run.slotEvents, []);
});

test('pack --wait-disk: after 6 h it fails with the floor\'s message, leaving the slot given back', async () => {
  const plan = samplePlan();
  const run = diskWaitRun([10 * GiB, 10 * GiB, 1 * GiB]);
  await assert.rejects(
    runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait}),
    /^Error: Not enough free disk in out: 1\.0 GiB free, below the 2\.0 GiB a running render keeps\./,
  );
  assert.equal(run.sleeps.length, 72, '6 h at one check every 5 min');
  assert.equal(run.waitLines().length, 1);
  assert.deepEqual(run.slotEvents, ['given back'], 'failing never queues for the slot first');
  assert.deepEqual(run.exported, [plan[0]!.output]);
});

test('pack --wait-disk: space back on the very check of the ceiling goes on instead of failing', async () => {
  const plan = samplePlan();
  const low = Array.from({length: 72}, () => 1 * GiB);
  const run = diskWaitRun([10 * GiB, 10 * GiB, ...low, 10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.equal(run.sleeps.length, 72);
  assert.deepEqual(run.exported, plan.map((file) => file.output));
});

test('pack --wait-disk: space gone again once the slot is back stays in the same wait, with no second line', async () => {
  const plan = samplePlan();
  // Second file: below, up during the wait, below again with the slot back, up again, and up with the slot back.
  const run = diskWaitRun([10 * GiB, 10 * GiB, 1 * GiB, 10 * GiB, 1 * GiB, 10 * GiB, 10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.equal(run.waitLines().length, 1);
  assert.deepEqual(run.slotEvents, ['given back', 'taken again', 'given back', 'taken again']);
  assert.deepEqual(run.exported, plan.map((file) => file.output));
});

test('pack --wait-disk: each dip is a wait of its own, with its line and its 6 h', async () => {
  const plan = samplePlan();
  const dip = Array.from({length: 60}, () => 1 * GiB);
  const run = diskWaitRun([10 * GiB, 10 * GiB, ...dip, 10 * GiB, 10 * GiB, 10 * GiB, ...dip, 10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.equal(run.waitLines().length, 2);
  assert.equal(run.sleeps.length, 120, 'two waits of 5 h each, over the 6 h of one');
  assert.deepEqual(run.exported, plan.map((file) => file.output));
});

test('pack --wait-disk: below the start floor it waits before the first file, with the start floor\'s line', async () => {
  const plan = samplePlan();
  const run = diskWaitRun([2.5 * GiB, 2.5 * GiB, 3 * GiB, 10 * GiB]);
  await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.deepEqual(run.waitLines(), ['waiting for disk: 2.5 GiB free, a render needs at least 3.0 GiB to start']);
  assert.ok(run.logs.indexOf(run.waitLines()[0]!) < run.logs.findIndex((line) => line.startsWith('[1/4]')));
  assert.deepEqual(run.exported, plan.map((file) => file.output));
});

test('pack --wait-disk: files already rendered stay skipped, before and after the wait', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({...packFor(plan), plan: plan.slice(0, 2), effects: first.effects});
  // A skipped file reads no floor: the readings are the start, then the third file's.
  const run = diskWaitRun([10 * GiB, 1 * GiB, 10 * GiB], Object.fromEntries(first.disk));
  const result = await runPack({...packFor(plan), effects: run.effects, diskWait: run.diskWait});
  assert.deepEqual(run.exported, plan.slice(2).map((file) => file.output));
  assert.deepEqual([result.rendered, result.skipped], [2, 2]);
  assert.equal(run.waitLines().length, 1);
  assert.ok(run.logs.indexOf(run.waitLines()[0]!) > run.logs.findIndex((line) => line.startsWith('[2/4]')));
});

test('pack: finished files are skipped (resumable) and --overwrite redoes them', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({manifest: manifest([]), plan: plan.slice(0, 2), fullPlan: plan, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  // Resume on the same disk with the whole plan: only the missing files render.
  const resumed = fakeRun(Object.fromEntries(first.disk));
  const result = await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: resumed.effects, diskLabel: 'out'});
  assert.deepEqual(resumed.exported, plan.slice(2).map((file) => file.output));
  assert.deepEqual([result.rendered, result.skipped], [2, 2]);
  assert.ok(resumed.logs.some((line) => line.includes('test-background.webm: already exists, skipping.')));
  const files = (resumed.disk.get('out/packs/test/manifest.json') as {files: {file: string}[]}).files;
  assert.equal(files.length, 4, 'the manifest keeps the files of the previous run');

  const again = fakeRun(Object.fromEntries(resumed.disk));
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: true, deps: fakeDeps, effects: again.effects, diskLabel: 'out'});
  assert.deepEqual(again.exported, plan.map((file) => file.output));
});

test('pack: a run with --only keeps the other runs\' files in the manifest', async () => {
  const plan = samplePlan();
  const run = fakeRun();
  await runPack({manifest: manifest([]), plan: filterPlan(plan, 'backgrounds/'), fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  await runPack({manifest: manifest([]), plan: filterPlan(plan, 'Border'), fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  const files = (run.disk.get('out/packs/test/manifest.json') as {files: {file: string}[]}).files;
  assert.deepEqual(files.map((entry) => entry.file), ['backgrounds/test-background.webm', 'borders/test-webcam-16x9.png']);
});

/** Records every manifest the run writes, so a test can see the first save, not only the last. */
const recordManifests = (run: ReturnType<typeof fakeRun>) => {
  const saved: {file: string}[][] = [];
  const write = run.effects.writeManifest;
  run.effects.writeManifest = async (file, data) => {
    saved.push(structuredClone((data as {files: {file: string}[]}).files));
    await write(file, data);
  };
  return saved;
};

test('pack: a manifest entry the whole plan no longer has is pruned before the first save', async () => {
  const plan = samplePlan();
  const stale = {file: 'borders/test-old-size.png', composition: 'BorderLoop', kind: 'border', format: 'png'};
  // Written before packs lost their title: the next save drops it.
  const run = fakeRun({'out/packs/test/manifest.json': {name: 'test', title: 'Test pack', files: [stale]}});
  const saved = recordManifests(run);
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.ok(saved.length > 0);
  for (const files of saved) assert.equal(files.some((entry) => entry.file === stale.file), false, 'no save keeps the stale entry');
  const written = run.disk.get('out/packs/test/manifest.json') as Record<string, unknown>;
  assert.equal('title' in written, false, 'an old manifest\'s title is not carried over');
  const files = (written as {files: {file: string}[]}).files;
  assert.deepEqual(files.map((entry) => entry.file), [
    'backgrounds/test-background.webm', 'borders/test-webcam-16x9.png', 'chat/test-chat-standard.png', 'chat/test-chat-standard.webm',
  ]);
});

test('pack: an --only run prunes by the whole plan and keeps the entries of the other planned files', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  const before = first.disk.get('out/packs/test/manifest.json') as {name: string; files: {file: string}[]};
  const stale = {file: 'chat/test-old-size.webm', composition: 'ChatLoop', kind: 'chat', format: 'webm'};
  const run = fakeRun({...Object.fromEntries(first.disk), 'out/packs/test/manifest.json': {...before, files: [...before.files, stale]}});
  await runPack({manifest: manifest([]), plan: filterPlan(plan, 'Border'), fullPlan: plan, overwrite: true, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.deepEqual(run.exported, ['out/packs/test/borders/test-webcam-16x9.png']);
  const after = (run.disk.get('out/packs/test/manifest.json') as {files: {file: string}[]}).files;
  assert.deepEqual(after.map((entry) => entry.file), before.files.map((entry) => entry.file));
  // The entries this run did not touch are the ones the earlier run wrote, unchanged.
  for (const entry of before.files.filter((file) => !file.file.startsWith('borders/'))) {
    assert.deepEqual(after.find((file) => file.file === entry.file), entry);
  }
});

const MANIFEST = 'out/packs/test/manifest.json';
const savedFiles = (run: ReturnType<typeof fakeRun>) => (run.disk.get(MANIFEST) as {files: Record<string, unknown>[]}).files;

test('pack: the props hash covers composition, parsed props, format and frame, whatever the key order', () => {
  const png = samplePlan()[2]!;
  assert.equal(png.format, 'png');
  assert.match(packPropsHash(png), /^[0-9a-f]{64}$/);
  const reordered = {...png, exportProps: Object.fromEntries(Object.entries(png.exportProps).reverse())};
  assert.equal(packPropsHash(reordered), packPropsHash(png));
  for (const other of [
    {...png, composition: 'BlockLoop'}, {...png, format: 'webm' as const}, {...png, frame: 1},
    {...png, exportProps: {...png.exportProps, glow: 13}},
  ]) assert.notEqual(packPropsHash(other), packPropsHash(png));
});

test('pack: a finished file whose item props changed since its render is planned again, with a warning', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  // One prop of the background (no sidecar) and of the chat item (sidecars) changes; every file name stays the same.
  const changed = planPack(manifest([
    {composition: 'FakeLoop', formats: ['webm'], props: {speed: 2}},
    {composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm', 'png'], props: {glow: 20}},
    {composition: 'BorderLoop', sizes: ['webcam-16x9'], formats: ['png']},
  ]), fakeDeps);
  assert.deepEqual(changed.map((file) => file.output), plan.map((file) => file.output));
  const touched = changed.filter((file) => file.composition !== 'BorderLoop');
  const run = fakeRun(Object.fromEntries(first.disk));
  const result = await runPack({manifest: manifest([]), plan: changed, fullPlan: changed, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.deepEqual(run.exported, touched.map((file) => file.output));
  assert.deepEqual([result.rendered, result.skipped], [3, 1]);
  for (const file of touched) {
    assert.ok(run.logs.some((line) => line.endsWith(`${file.output}: Warning: its props changed since it was rendered; rendering it again.`)), file.output);
    const entry = savedFiles(run).find((saved) => `out/packs/test/${String(saved.file)}` === file.output)!;
    assert.equal(entry.propsHash, packPropsHash(file));
    assert.notEqual(entry.propsHash, packPropsHash(plan.find((old) => old.output === file.output)!));
  }
  // The new hash is on record: the same plan run again renders nothing.
  const again = fakeRun(Object.fromEntries(run.disk));
  await runPack({manifest: manifest([]), plan: changed, fullPlan: changed, overwrite: false, deps: fakeDeps, effects: again.effects, diskLabel: 'out'});
  assert.deepEqual(again.exported, []);
});

test('pack: a finished file without a recorded props hash is skipped with a warning and gets no hash', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  const before = first.disk.get(MANIFEST) as {files: Record<string, unknown>[]};
  const unhashed = before.files.map((entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'propsHash' && key !== 'sourcesHash')));
  // Two finished files lost their entries: the background has nothing else, the chat PNG left its sidecar behind.
  const lost = ['backgrounds/test-background.webm', 'chat/test-chat-standard.png'];
  const png = unhashed.find((entry) => entry.file === lost[1])!;
  const {canvas, box, content, hole, bleed, fps, frames, frame, format, alpha} = png;
  const run = fakeRun({
    ...Object.fromEntries(first.disk),
    [MANIFEST]: {...before, files: unhashed.filter((entry) => !lost.includes(String(entry.file)))},
    [`out/packs/test/${lost[1]}.json`]: {canvas, box, content, hole, bleed, fps, frames, frame, format, alpha},
  });
  const result = await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.deepEqual(run.exported, []);
  assert.deepEqual([result.rendered, result.skipped], [0, 4]);
  const warnings = run.logs.filter((line) => line.endsWith('already exists, skipping. Warning: no props hash is recorded for it, so it may not match the plan; run with --overwrite to render it again.'));
  assert.equal(warnings.length, 4);
  // Skipping never vouches for a file: the entry stays without a hash, for zip:pack to refuse.
  assert.deepEqual(savedFiles(run), unhashed);
});

/**
 * A pack of real compositions finished on an in-memory disk, over a copy of src/ whose drawings a test may change.
 * MOTIF_TILT draws the loose sticker, and neither the particles nor the Corner Store chat.
 */
const drawnPack = async (t: {after: (fn: () => void) => void}) => {
  const project = mkdtempSync(path.join(tmpdir(), 'pack-sources-'));
  t.after(() => rmSync(project, {recursive: true, force: true}));
  cpSync(path.join(root, 'src'), path.join(project, 'src'), {recursive: true});
  const real = parsePackManifest({name: 'test', items: [
    {composition: 'StickerLoop', formats: ['webm', 'png']},
    {composition: 'ParticleLoop', formats: ['mp4']},
    {composition: 'CornerStoreChat', sizes: ['chat-standard'], formats: ['png']},
  ]});
  const plan = planPack(real, realPackDeps);
  const start = (disk: Record<string, unknown>) => {
    const run = fakeRun(disk);
    run.effects.sourcesHash = openSources(project, plan.map((file) => file.composition));
    run.effects.exportFile = async (file) => {
      run.exported.push(file.output);
      run.disk.set(file.output, FAKE_BYTES[file.format]);
    };
    const go = (options: {overwrite?: boolean; acceptStale?: boolean} = {}) =>
      runPack({manifest: real, plan, fullPlan: plan, overwrite: false, deps: realPackDeps, effects: run.effects, diskLabel: 'out', ...options});
    const dry = (acceptStale = false) => dryRunReport({
      plan, existing: new Set(plan.map((file) => file.output)), recorded: recordedFiles(run.disk.get(MANIFEST), 'out/packs/test'),
      sourcesHash: run.effects.sourcesHash, acceptStale,
    });
    return {...run, go, dry};
  };
  const first = start({});
  await first.go();
  assert.equal(first.exported.length, plan.length);
  const redraw = () => {
    const file = path.join(project, 'src/overlays/shared/ornaments/sets/sticker-motifs.ts');
    const source = readFileSync(file, 'utf8');
    const changed = source.replace('star: -14,', 'star: -13,');
    assert.notEqual(changed, source, 'MOTIF_TILT moved: pick another drawing constant of the sticker');
    writeFileSync(file, changed);
  };
  const stickers = plan.filter((file) => file.composition === 'StickerLoop').map((file) => file.output);
  assert.equal(stickers.length, 2);
  return {plan, start, redraw, stickers, finished: () => Object.fromEntries(structuredClone([...first.disk]))};
};

test('pack: a changed drawing constant alone names the finished files that use it, and stops the run before it touches them', async (t) => {
  const {plan, start, redraw, stickers, finished} = await drawnPack(t);
  const marked = (report: string) => report.split('\n').filter((line) => /\(already exists.*stale\)$/.test(line)).map((line) => line.split('  ')[0]);
  const same = start(finished());
  assert.deepEqual(marked(same.dry()), []);
  assert.doesNotMatch(same.dry(), /Warning/);
  await same.go();
  assert.deepEqual(same.exported, [], 'nothing changed: every file is kept');
  assert.equal(same.logs.some((line) => line.includes('Warning')), false, same.logs.join('\n'));

  redraw();
  const run = start(finished());
  assert.deepEqual(marked(run.dry()), stickers);
  await assert.rejects(run.go(), (error: Error) => {
    const lines = error.message.split('\n');
    assert.equal(lines[0], 'The code that draws 2 finished files changed after the render, with the same props:');
    assert.deepEqual(lines.slice(1, -1).map((line) => line.trim()), stickers);
    assert.match(lines.at(-1)!, /--overwrite .*--accept-stale\.$/);
    return true;
  });
  assert.deepEqual([run.exported, run.logs], [[], []], 'it stops before the scratch sweep and the first file');
  assert.deepEqual(Object.fromEntries(run.disk), finished());

  // Deleted, they render again, and only they do.
  const again = start(Object.fromEntries(Object.entries(finished()).filter(([file]) => !stickers.includes(file))));
  await again.go();
  assert.deepEqual(again.exported, stickers);
  assert.deepEqual(marked(again.dry()), []);
  const over = start(finished());
  await over.go({overwrite: true});
  assert.deepEqual(over.exported, plan.map((file) => file.output));
});

test('pack: --accept-stale keeps the stale files, names them and records them as current', async (t) => {
  const {start, redraw, stickers, finished} = await drawnPack(t);
  redraw();
  const run = start(finished());
  const kept = [`--accept-stale keeps 2 files drawn by other code than the checkout's, and records them as current:`, ...stickers.map((file) => `  ${file}`)].join('\n');
  assert.ok(run.dry(true).endsWith(kept), run.dry(true));
  const result = await run.go({acceptStale: true});
  assert.deepEqual([result.rendered, result.skipped, run.exported], [0, 4, []]);
  assert.ok(run.logs.includes(kept), run.logs.join('\n'));
  const next = start(Object.fromEntries(run.disk));
  await next.go();
  assert.deepEqual(next.exported, [], 'accepted once: the next run has nothing to ask');
});

test('pack: a finished file with no source hash is kept with a warning, and gets none; one from a master has none to miss', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  const pack = {manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, diskLabel: 'out'};
  await runPack({...pack, effects: first.effects});
  const before = savedFiles(first).map((entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'sourcesHash')));
  const run = fakeRun({...Object.fromEntries(first.disk), [MANIFEST]: {name: 'test', files: before}});
  const result = await runPack({...pack, effects: run.effects});
  assert.deepEqual([result.rendered, result.skipped], [0, 4]);
  assert.equal(run.logs.filter((line) => line.endsWith('already exists, skipping. Warning: no source hash is recorded for it, so the code that draws it may have changed since; run with --overwrite to render it again.')).length, 4);
  assert.deepEqual(savedFiles(run), before);
  const report = (files: readonly PlannedFile[]) => dryRunReport({
    plan: files, existing: new Set(files.map((file) => file.output)), recorded: recordedFiles({files: before}, 'out/packs/test'), sourcesHash: fakeSources,
  });
  assert.match(report(plan), /^Warning: no source hash is recorded for 4 finished files, so nothing says whether the code that draws them changed since\.$/m);

  // Transcoded, not drawn: no hash is asked for, recorded or missed.
  const mastered = plan.filter((file) => file.kind === 'background').map((file) => ({...file, master: {file: 'street.mp4', sha256: 'a'.repeat(64)}}));
  assert.equal(mastered.length, 1);
  const transcoded = fakeRun();
  transcoded.effects.sourcesHash = () => assert.fail('a master has no sources');
  const transcode = () => runPack({...pack, plan: mastered, fullPlan: mastered, effects: transcoded.effects});
  await transcode();
  await transcode();
  assert.equal(transcoded.exported.length, 1);
  assert.equal('sourcesHash' in savedFiles(transcoded)[0]!, false);
  assert.equal(transcoded.logs.some((line) => line.includes('Warning')), false, transcoded.logs.join('\n'));
});

test('pack: a rendered file records the code its bundle had, not the one the run started with', async () => {
  const plan = samplePlan().slice(0, 1);
  const run = fakeRun();
  const {exportFile} = run.effects;
  run.effects.exportFile = async (file, overwrite) => {
    run.effects.sourcesHash = () => 'bundled later';
    await exportFile(file, overwrite);
  };
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.equal(savedFiles(run)[0]!.sourcesHash, 'bundled later');
  // The CLI's side of it: every new bundle comes with the sources read again just before.
  const source = readFileSync(path.join(root, 'scripts/pack.ts'), 'utf8');
  assert.match(source, /const bundleNow = \(\) => \{\n\s+\/\/.*\n\s+sourcesHash = openSources\(projectRoot, compositions\);\n\s+return createBundle\(\);/);
  assert.equal(source.match(/createBundle\(\)/g)!.length, 1);
});

test('pack: the scratch folders of an interrupted export are removed before anything else, including those in the sold folder', async () => {
  const leftover = 'out/packs/test/borders/.asset-render-abc123/render.webm';
  const run = fakeRun({[leftover]: 'partial bytes'});
  await runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.equal(run.disk.has(leftover), false);
  // Swept first, so the space it held counts in the free-space check and nothing renders over it.
  assert.deepEqual(run.logs.slice(0, 2), ['sweep', '1 scratch folder of interrupted exports removed.']);
  assert.equal(scratchText(3, 'will-be-removed'), '3 scratch folders of interrupted exports will be removed when the pack is built.');
  // Low disk still refuses, but only after the sweep had its chance to free space.
  const low = fakeRun({[leftover]: 'partial bytes'}, 512 * 1024 ** 2);
  await assert.rejects(runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: low.effects, diskLabel: 'out'}));
  assert.equal(low.disk.has(leftover), false);
});

test('pack: low disk refuses before exporting any file', async () => {
  const run = fakeRun({}, 512 * 1024 ** 2);
  await assert.rejects(
    runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'}),
    /0\.5 GiB free/,
  );
  assert.deepEqual(run.exported, []);
});

test('pack: starts with 3 GiB free, and stops between files below 2 GiB saying how to resume', async () => {
  const GiB = 1024 ** 3;
  const refused = fakeRun({}, 3 * GiB - 1);
  await assert.rejects(
    runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: refused.effects, diskLabel: 'out'}),
    /Not enough free disk in out: .* a render needs at least 3\.0 GiB to start/,
  );
  assert.deepEqual(refused.exported, []);
  // Start, before the first file, before the second: below 2 GiB a running pack stops, whatever the file.
  const run = fakeRun({}, 3 * GiB);
  const free = [3 * GiB, 3 * GiB, 2 * GiB - 1];
  run.effects.freeBytes = async () => free.shift() ?? 0;
  await assert.rejects(
    runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'}),
    /below the 2\.0 GiB a running render keeps\. .*run the same command again; finished files will be skipped\./,
  );
  assert.equal(run.exported.length, 1);
  // The first file is already in the manifest, so the same command resumes after it.
  const saved = run.disk.get('out/packs/test/manifest.json') as {files: unknown[]};
  assert.equal(saved.files.length, 1);
});

test('pack: a 1080p file is refused before it renders when its frames would leave less than 2 GiB', async () => {
  const GiB = 1024 ** 3;
  // The first planned file is a 1920×1080 WebM of 480 frames: about 1 GiB of frames before its encode.
  const run = fakeRun({}, 3 * GiB);
  const free = [3 * GiB, 2.9 * GiB];
  run.effects.freeBytes = async () => free.shift() ?? 0;
  await assert.rejects(
    runPack({manifest: manifest([]), plan: samplePlan(), fullPlan: samplePlan(), overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'}),
    /2\.9 GiB free, the next file needs up to 1\.0 GiB and 2\.0 GiB must stay free\. .*run the same command again/,
  );
  assert.deepEqual(run.exported, []);
});

const PACKS = OVERLAY_THEMES;
/** Every kit, those of compositions of their own included: the rules that hold for any pack sold loop over these. */
const KITS = [...PACKS, ...THEMED_PACKS];
/** packs/*.json, sorted; the background packs among them go by their names (BACKGROUND_PACK_FILE), listed nowhere. */
const PACK_FILES = readdirSync(path.join(root, 'packs')).filter((file) => file.endsWith('.json')).sort();
const BACKGROUND_PACKS = backgroundPacksIn(PACK_FILES);
/**
 * What a twitch-panel item may set on top of its preset: the glass keeps an opaque PNG, which would
 * vanish on Twitch's light theme, and a kit may widen the padding so the panel's pockets hold its
 * motifs. The ornament harness proves the motifs fit; this only bounds what the item touches.
 */
const TWITCH_PANEL_KEYS = new Set(['transparent', 'paddingX', 'paddingY']);
const readPack = (name: string): unknown => JSON.parse(readFileSync(path.join(root, 'packs', `${name}.json`), 'utf8'));

const presetJson = (name: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(root, 'presets', `${name}.json`), 'utf8'));

/** An item is a background by its composition's kind, since a fixed-size sticker has no sizes either. */
const isBackground = (item: {composition: string}) => getAsset(item.composition).kind === 'background';
const isSticker = (item: {composition: string}) => getAsset(item.composition).kind === 'sticker';

// Dies with (.cache/illustration-inspired-overlay/mutations-bg-f3.json): the sticker-pop variant cream-grid
// → cream, its first two backgrounds swapped, its paper-stickers item left out, seed 23 → 24 in
// sticker-pop-cream-grid.json (the last background), and "variant": "night" on halloween-cobweb's background.
// Dies with (mutations-stickers-f2.json): F2-6, durationSeconds 12 → 10 in sticker-pop-sticker.json.
// Dies with (mutations-boxes-f2.json): F2-10, durationSeconds 12 → 10 in chat-sticker-pop-fine-line.json.
test('packs: each kit carries its own background and the presets follow its duration and seed', () => {
  for (const theme of KIT_THEMES) {
    const pack = parsePackManifest(readPack(theme));
    // The kit's backgrounds are its items of the background kind: one without a variant, or exactly the
    // variants its named exception lists, in that order.
    const backgrounds = pack.items.filter(isBackground);
    const variants = KIT_BACKGROUND_VARIANTS[theme];
    assert.deepEqual(backgrounds.map((item) => item.variant), variants ?? [undefined], theme);
    // Every background loops with the overlays (the same duration and seed), so they meet in OBS.
    for (const {composition, preset, variant} of backgrounds) {
      const label = `${theme}/${variant ?? composition}`;
      assert.equal(getAsset(composition).kind, 'background', label);
      assert.ok(preset, label);
      const background = getAsset(composition).schema.parse(presetJson(preset)) as {durationSeconds: number; seed: number};
      // The theme's own presets and its box styles' (KIT_BOX_STYLES), which the buyer lays on the same backgrounds.
      for (const kind of ['chat', 'block', 'border'] as const satisfies readonly AssetKind[]) {
        for (const name of themePresetNames(kind, theme)) {
          const overlay = presetJson(name);
          assert.deepEqual([overlay.durationSeconds, overlay.seed], [background.durationSeconds, background.seed], `${label}: ${name}`);
        }
      }
    }
    // A sticker has no seed (frame 0 is its rest pose), but it loops with the kit's overlays too.
    for (const {composition, preset, variant} of pack.items.filter(isSticker)) {
      const sticker = getAsset(composition).schema.parse(presetJson(preset!)) as {durationSeconds: number};
      assert.equal(sticker.durationSeconds, presetJson(`chat-${theme}`).durationSeconds, `${theme}/${variant}`);
    }
  }
});

// The markup snapshot cannot see this drawing: <Img> sets its src in an effect, so static markup holds none of the
// plate. Here the files must ask for the approved palette and layers; tests/doodle-maze.test.ts pins the plates themselves.
// Dies with (.cache/overlay-back-page-doodles/kit/mutations.json): each colour and the layer of the preset, the towers' layer.
test('packs: the back-page-doodles backgrounds ship the approved sheet and the front towers', () => {
  const sheets = planPack(parsePackManifest(readPack('back-page-doodles')), realPackDeps).filter((file) => file.composition === 'DoodleMazeLoop');
  assert.deepEqual(sheets.map(({variant, exportProps}) => {
    const props = doodleMazeLoopSchema.parse(exportProps);
    return [variant, props.layer, props.transparent, doodlePalette(props)];
  }), [['maze', 'maze', false, DOODLE_PALETTE], ['front-towers', 'towers', true, DOODLE_PALETTE]]);
});

// Dies with (mutations-stickers-f2.json): F2-2, the variant bolt-pink → bolt-rose; F2-3, the star-blue fill
// #9AC7F2 → #9AC7F3; F2-5, the star-orange preset sticker-pop-sticker → sticker-pop.
test('packs: the sticker-pop kit carries the stickers of KIT_STICKERS in stickers/', () => {
  // The stage's palette, by the colour name each file carries: its five stickerColors, then the accent pink.
  const stage = getAsset('StickerStageLoop').schema.parse({}) as {stickerColors: string[]; accentColor: string};
  const palette = Object.fromEntries(['orange', 'cream', 'yellow', 'blue', 'lilac'].map((name, index) => [name, stage.stickerColors[index]!]));
  palette.pink = stage.accentColor;
  for (const theme of KIT_THEMES) {
    const pack = parsePackManifest(readPack(theme));
    const stickers = pack.items.filter(isSticker);
    // A kit outside the named exception ships none; one inside ships exactly its variants, in that order.
    assert.deepEqual(stickers.map((item) => item.variant), KIT_STICKERS[theme] ?? [], theme);
    for (const item of stickers) {
      // <motif>-<colour>, or star-<colour>-peel for v2's peeled star (a star only, never the cream one).
      const [motif, colour, peel] = item.variant!.split('-') as [string, string, string?];
      assert.equal(item.preset, `${theme}-sticker`, item.variant);
      assert.deepEqual(item.formats, ['webm', 'png'], item.variant);
      assert.deepEqual(item.props, {motif, fill: palette[colour], ...(peel === 'peel' ? {peel: true} : {})}, item.variant);
      if (peel !== undefined) assert.ok(peel === 'peel' && motif === 'star' && colour !== 'cream', item.variant);
    }
    // Each lands in the kind's folder, named motif first: stickers/<pack>-sticker-<motif>-<colour>.<ext>.
    const files = planPack(pack, realPackDeps).filter((file) => file.kind === 'sticker').map((file) => file.output);
    assert.deepEqual(files, stickers.flatMap((item) => ['webm', 'png'].map((format) =>
      `out/packs/${theme}/stickers/${theme}-sticker-${item.variant}.${format}`)), theme);
  }
});

test('packs: the manifests follow the schema and cover every size of the theme', () => {
  // Every theme's pack, exactly, and nothing else but background packs.
  assert.deepEqual(PACK_FILES, expectedPackFiles(PACK_FILES));
  const screens = new Set(sizesForKind('border').filter((size) => size.props?.fit === 'screen').map((size) => size.id));
  for (const name of PACKS) {
    const pack = packManifestSchema.parse(readPack(name));
    assert.equal(pack.name, name);
    const kit = (KIT_THEMES as readonly string[]).includes(name);
    // A bare kit (BARE_KITS) has no ornaments, so no twin without them: each size ships once, screens included.
    const dressed = kit && !isBareKit(name);
    // A pack sold before the layout grid keeps its sizes; every other covers the grid's too (PRE_GRID_PACKS).
    const ids = (kind: AssetKind) => packSizesForKind(kind, name).map((size) => size.id);
    // The kit's items with ornaments (no variant) and, in the kits, their twins without.
    const byPreset = (preset: string, variant?: string) => pack.items.filter((item) => item.preset === preset && item.variant === variant);
    assert.deepEqual(byPreset(`chat-${name}`).flatMap((item) => item.sizes), ids('chat'));
    // The kits' screen frames come only without ornaments: large enough ornaments would eat the picture.
    assert.deepEqual(byPreset(`border-${name}`).flatMap((item) => item.sizes).sort(), ids('border').filter((id) => !dressed || !screens.has(id)).sort());
    const blocks = byPreset(`block-${name}`);
    // The kits ship no Twitch panel (owner, 2026-10-06); the classic themes do.
    const blockIds = ids('block').filter((id) => !kit || id !== 'twitch-panel');
    assert.deepEqual(blocks.flatMap((item) => item.sizes).sort(), blockIds.sort());
    if (!kit) {
      const twitch = blocks.find((item) => item.sizes?.includes('twitch-panel'))!;
      assert.deepEqual(twitch.sizes, ['twitch-panel'], 'the Twitch panel is an item of its own');
      assert.deepEqual(twitch.formats, ['gif', 'png'], name);
      // The size itself turns glow and halo off; the panel takes item props only where it needs them.
      for (const key of Object.keys(twitch.props ?? {})) assert.ok(TWITCH_PANEL_KEYS.has(key), `${name}: ${key}`);
      assert.notEqual(twitch.props?.transparent, true, name);
    }
    // The kit's box styles (KIT_BOX_STYLES) ship as `<style>` and `<style>-plain`, copies of the kit's boxes
    // that their own test checks below; this one reads the kit's boxes.
    const styleVariants = new Set(boxStylesOf(name).flatMap((style) => [style, `${style}-plain`]));
    // The alert plays (KIT_ALERTS) are checked apart below: a layout bar played once, WebM only.
    const alertVariants = new Set<string>(KIT_ALERTS[name as KitTheme] ?? []);
    const isAlert = (item: {variant?: string}) => item.variant !== undefined && alertVariants.has(item.variant);
    const colours = KIT_BAR_COLOURS[name as KitTheme] ?? [];
    const isColour = (item: {variant?: string}) => item.variant !== undefined && colours.includes(item.variant);
    const ownItems = pack.items.filter((item) => (item.variant === undefined || !styleVariants.has(item.variant)) && !isAlert(item) && !isColour(item));
    // The kits' large frames scale their ornaments on a wider bleed (webcam-16x9-lg ×1.5, gameplay ×2);
    // the classic themes have no such items.
    const scaled = ownItems.filter((item) => item.props?.ornamentScale !== undefined);
    assert.deepEqual(scaled.map((item) => [item.sizes, item.props]), dressed ? [
      [['webcam-16x9-lg'], {bleed: 72, ornamentScale: 1.5}], [['gameplay'], {bleed: 96, ornamentScale: 2}],
    ] : [], name);
    // Every size of the kit also ships without ornaments: the preset alone, only ornaments off.
    const plain = ownItems.filter((item) => item.sizes !== undefined && item.variant !== undefined);
    assert.ok(plain.every((item) => item.variant === 'plain'), name);
    if (dressed) {
      for (const kind of ['chat', 'block', 'border'] as const) {
        const items = byPreset(`${kind}-${name}`, 'plain');
        assert.deepEqual(items.flatMap((item) => item.sizes).sort(), (kind === 'block' ? blockIds : ids(kind)).sort(), `${name}: ${kind} without ornaments`);
        for (const item of items) assert.deepEqual(item.props, {ornaments: 'none'}, `${name}: ${kind} without ornaments`);
      }
    } else {
      assert.deepEqual(plain, [], name);
    }
    // Sticker Pop v2's AL-A: the Paper Window layout bar, with and without stickers, as a 5 s alert in WebM (its first
    // frame is empty, so a PNG would be blank). Dies with (mutations-pack-v2.json): an alert item given png; its alert off.
    const alerts = pack.items.filter(isAlert);
    assert.deepEqual(alerts.map((item) => item.variant), [...alertVariants], name);
    for (const item of alerts) {
      assert.deepEqual([item.composition, item.preset, item.sizes, item.formats], ['BlockLoop', `block-${name}`, ['layout-bar'], ['webm']], item.variant);
      assert.deepEqual(item.props, {...(item.variant!.endsWith('-plain') ? {ornaments: 'none'} : {ornamentReach: 12}), alert: true, durationSeconds: 5}, item.variant);
    }
    // The layout bar in a kit's extra colours (KIT_BAR_COLOURS): the kit's own block, only its fill and seed changed.
    const coloured = pack.items.filter(isColour);
    assert.deepEqual(coloured.map((item) => item.variant), colours, name);
    for (const item of coloured) {
      assert.deepEqual([item.composition, item.preset, item.sizes], ['BlockLoop', `block-${name}`, ['layout-bar']], item.variant);
      assert.deepEqual(Object.keys(item.props ?? {}).sort(), ['fillColors', 'seed'], item.variant);
    }
    for (const item of pack.items.filter((entry) => !entry.sizes?.includes('twitch-panel') && !isAlert(entry))) {
      const still = isStaticOnly(name, item.composition);
      assert.deepEqual(item.formats, still ? ['png'] : ['webm', 'png'], `${name}/${item.composition}: mov is optional`);
    }
    const backgrounds = pack.items.filter(isBackground);
    assert.ok(backgrounds.length >= 1, `${name}: the pack carries the theme's background`);
    // With two or more backgrounds, each carries its look as its variant, or they would share a name.
    // Dies with (mutations-bg-f3.json): the sticker-pop variant cream-grid → cream, its first two backgrounds swapped.
    assert.deepEqual(backgrounds.map((item) => item.variant),
      name === 'halloween' ? ['midnight', 'haunted-mansion', 'cobweb'] : KIT_BACKGROUND_VARIANTS[name as KitTheme] ?? backgrounds.map(() => undefined), name);
    for (const item of backgrounds) {
      assert.equal(assetCatalog[item.composition as keyof typeof assetCatalog]?.kind, 'background', item.composition);
      assert.ok(existsSync(path.join(root, 'presets', `${item.preset}.json`)), `${item.preset}.json`);
    }
  }
});

// Dies with (mutations-boxes-f2.json): F2-5, radius 12 → 16 in border-sticker-pop-cream-soda.json; F2-6, the
// variant fine-line-plain → plain; F2-9, ornaments sticker → none in block-sticker-pop-cream-soda.json; F2-11,
// the cream-soda chat item's preset → chat-sticker-pop; F2-12, the indigo-pop block's ornamentSize 24 → 36.
test('packs: the sticker-pop kit carries the styles of KIT_BOX_STYLES', () => {
  for (const theme of KIT_THEMES) {
    // The alert plays are not boxes a style repeats (KIT_ALERTS, checked with the manifests above).
    const boxes = (item: {sizes?: readonly string[]; variant?: string}) =>
      item.sizes !== undefined && ![...(KIT_ALERTS[theme] ?? []), ...(KIT_BAR_COLOURS[theme] ?? [])].includes(item.variant ?? '');
    const pack = parsePackManifest(readPack(theme));
    const styles = KIT_BOX_STYLES[theme] ?? [];
    // The kit's own boxes (no variant, and plain) are the mould: each style repeats them, item for item and in
    // the same order, with its preset and its variant, after the kit's boxes; nothing else carries a style's name.
    const main = pack.items.filter((item) => boxes(item) && (item.variant === undefined || item.variant === 'plain'));
    const styled = pack.items.filter((item) => boxes(item) && !main.includes(item));
    assert.deepEqual(styled, styles.flatMap((style) => main.map((item) => ({
      ...item, preset: `${item.preset}-${style}`, variant: item.variant === 'plain' ? `${style}-plain` : style,
    }))), theme);
    assert.ok(pack.items.indexOf(styled[0] ?? main.at(-1)!) >= pack.items.indexOf(main.at(-1)!), `${theme}: the styles come after the kit's boxes`);
    // Each style's presets pass the strict schema and wear the kit's ornament set, as the kit's own do.
    for (const kind of ['chat', 'block', 'border'] as const) {
      for (const name of themePresetNames(kind, theme)) {
        const preset = presetJson(name);
        assert.equal(getAsset(kind === 'chat' ? 'ChatLoop' : kind === 'block' ? 'BlockLoop' : 'BorderLoop').schema.strict().safeParse(preset).success, true, name);
        assert.equal(preset.ornaments, kitSetOf(theme), `${name}: the kit's ornament`);
      }
    }
    // Each style ships the kit's 58 files with ornaments and 62 without (48 and 52 before the layout grid's five sizes,
    // owner 2026-11-25), and shares the kit's masks: with the
    // window radius of the kit's frames, no mask by radius (-mask-radius-) is ever planned.
    const plan = planPack(pack, realPackDeps);
    const count = (variant: string | undefined) => plan.filter((file) => file.role !== 'mask' && file.size !== undefined && file.variant === variant).length;
    for (const style of styles) assert.deepEqual([count(style), count(`${style}-plain`)], [count(undefined), count('plain')], `${theme}/${style}`);
    if (styles.length > 0) assert.deepEqual([count(undefined), count('plain')], [58, 62], theme);
    assert.deepEqual(plan.filter((file) => /-mask-radius-/.test(file.output)).map((file) => file.output), [], theme);
  }
});

// Dies with (mutations-K1.json): "corner-store" → "corner" as the manifest's name.
test('packs: every kit plans with the real catalog, each file once, in its own folder and with even sides', () => {
  for (const name of KITS) {
    const pack = parsePackManifest(readPack(name));
    assert.equal(pack.name, name);
    const plan = planPack(pack, realPackDeps);
    assert.equal(new Set(plan.map((file) => file.output)).size, plan.length, name);
    for (const file of plan) {
      assert.ok(file.output.startsWith(`out/packs/${name}/`), file.output);
      assert.ok(file.canvas.width % 2 === 0 && file.canvas.height % 2 === 0, file.output);
    }
  }
});

test('packs: the real manifests plan with the real catalog and presets', () => {
  for (const name of PACKS) {
    const pack = parsePackManifest(readPack(name));
    const plan = planPack(pack, realPackDeps);
    const backgrounds = pack.items.filter(isBackground).length;
    const stickers = KIT_STICKERS[name as KitTheme]?.length ?? 0;
    const alerts = KIT_ALERTS[name as KitTheme]?.length ?? 0;
    // Each sized item × its sizes × its formats, plus each background and each sticker × its formats, plus the OBS
    // masks of the nine window sizes, one per shape (maskGroupsOf: seven with rounded corners,
    // since the three round webcams share one disc; the two screen frames have none). The kits
    // hold every size twice (with ornaments, screens excepted, and plain), sharing the masks, and
    // no Twitch panel; each box style (KIT_BOX_STYLES) holds them twice again, on the same masks.
    // Dies with (mutations-boxes-f2.json): F2-8, 'indigo-pop' left out of KIT_BOX_STYLES.
    const kit = (KIT_THEMES as readonly string[]).includes(name);
    // A pack after the layout grid adds its five sizes (two chats, a bar and two windows) to each half.
    const layout = layoutSizeCount('chat', name) + layoutSizeCount('block', name) + layoutSizeCount('border', name);
    const dressed = kit && !isBareKit(name);
    const colours = KIT_BAR_COLOURS[name as KitTheme]?.length ?? 0;
    const sizes = (dressed ? (5 + 10 + 9) + (5 + 10 + 11) + 2 * layout : 5 + 10 + 11 + (kit ? 0 : 1) + layout) * (1 + boxStylesOf(name).length) + colours;
    const stills = droppedWebms(name);
    assert.equal(plan.length, 2 * backgrounds + 2 * stickers + alerts + 2 * sizes - stills + maskGroupsOf(name).masks.length, name);
    const twitch = plan.filter((file) => file.size === 'twitch-panel');
    // The kits ship no Twitch panel (owner, 2026-10-06).
    assert.deepEqual(twitch.map((file) => [path.posix.basename(file.output), file.canvas]), kit ? [] : [
      [`${name}-twitch-panel.gif`, {width: 320, height: 160}],
      [`${name}-twitch-panel.png`, {width: 320, height: 160}],
    ]);
    if (kit && !dressed) assert.ok(!plan.some((file) => /-plain\./.test(file.output)), `${name}: a bare kit has no plain twin`);
    if (dressed) {
      // The scaled frames keep their box and widen the file by the item's bleed; the twins keep the size's.
      const ext = isStaticOnly(name, 'BorderLoop') ? 'png' : 'webm';
      const canvasOf = (file: string) => plan.find((entry) => entry.output === `out/packs/${name}/borders/${file}`)!.canvas;
      assert.deepEqual(canvasOf(`${name}-gameplay.${ext}`), {width: 1440 + 2 * 96, height: 810 + 2 * 96});
      assert.deepEqual(canvasOf(`${name}-gameplay-plain.${ext}`), {width: 1440 + 2 * 48, height: 810 + 2 * 48});
      assert.deepEqual(canvasOf(`${name}-webcam-16x9-lg.${ext}`), {width: 960 + 2 * 72, height: 540 + 2 * 72});
      assert.deepEqual(canvasOf(`${name}-fullscreen-plain.${ext}`), {width: 1920, height: 1080});
      assert.ok(!plan.some((file) => file.output.endsWith(`${name}-fullscreen.${ext}`)), `${name}: screens only without ornaments`);
    }
  }
});

test('packs: halloween-backgrounds carries the background of each Halloween kit, as in the kit, in mp4, webm and png', () => {
  const pack = parsePackManifest(readPack('halloween-backgrounds'));
  // The kit's background is its one item without sizes; this pack sells it with the same composition and preset.
  const kitBackground = (theme: string) => parsePackManifest(readPack(theme)).items.find((item) => item.sizes === undefined)!;
  assert.deepEqual(pack.items.map((item) => [item.composition, item.preset, item.variant, item.props]), BACKGROUND_PACK_KITS['halloween-backgrounds']!.map((theme) => {
    const background = kitBackground(theme);
    return [background.composition, background.preset, theme.replace(/^halloween-/, ''), background.props];
  }));
  // Backgrounds only, so no masks: per background the mp4 (it plays anywhere), the webm the kits use and the still.
  const plan = planPack(pack, realPackDeps);
  assert.deepEqual(plan.map((file) => file.output), pack.items.flatMap((item) => ['mp4', 'webm', 'png'].map((format) =>
    `out/packs/halloween-backgrounds/backgrounds/halloween-backgrounds-background-${item.variant}.${format}`)));
  for (const file of plan) assert.deepEqual(file.canvas, {width: 1920, height: 1080}, file.output);
});

test('packs: galaxy-backgrounds carries the galaxy pattern in the three palettes, in mp4, webm and png, on the delivery profile', () => {
  const pack = parsePackManifest(readPack('galaxy-backgrounds'));
  // One background in three palettes: each preset as it is, its variant the preset minus `galaxy-`.
  assert.deepEqual(pack.items.map((item) => [item.composition, item.preset, item.variant, item.props]),
    ['cosmic', 'candy', 'ember'].map((palette) => ['GalaxyLoop', `galaxy-${palette}`, palette, undefined]));
  // New packs compress for delivery (owner, 2026-10-08).
  assert.equal(pack.profile, 'delivery');
  const plan = planPack(pack, realPackDeps);
  assert.deepEqual(plan.map((file) => file.output), pack.items.flatMap((item) => ['mp4', 'webm', 'png'].map((format) =>
    `out/packs/galaxy-backgrounds/backgrounds/galaxy-backgrounds-background-${item.variant}.${format}`)));
  for (const file of plan) assert.deepEqual(file.canvas, {width: 1920, height: 1080}, file.output);
});

test('packs: groove-backgrounds carries the two seventies prints in the same three colour sets, in mp4 and png only, on the delivery profile', () => {
  const pack = parsePackManifest(readPack('groove-backgrounds'));
  // Both prints in every colour set (owner, 2026-12-21): each preset as it is, its variant the preset minus `groove-`.
  assert.deepEqual(pack.items.map((item) => [item.composition, item.preset, item.variant, item.props]),
    ['bands', 'flowers'].flatMap((print) => ['orange-teal', 'green-mustard', 'tomato-pink'].map((colours) =>
      ['GrooveLoop', `groove-${print}-${colours}`, `${print}-${colours}`, undefined])));
  assert.equal(pack.version, 1);
  assert.equal(pack.profile, 'delivery');
  const plan = planPack(pack, realPackDeps);
  assert.deepEqual(plan.map((file) => file.output), pack.items.flatMap((item) => ['mp4', 'png'].map((format) =>
    `out/packs/groove-backgrounds/backgrounds/groove-backgrounds-background-${item.variant}.${format}`)));
  for (const file of plan) assert.deepEqual(file.canvas, {width: 1920, height: 1080}, file.output);
});

/** What every background pack keeps, listed or not: backgrounds only, each at the catalog's 1920×1080, in backgrounds/. */
const checkBackgroundPack = (pack: PackManifest, name: string) => {
  assert.equal(pack.name, name);
  for (const item of pack.items) assert.equal(getAsset(item.composition).kind, 'background', `${name}/${item.composition}`);
  const plan = planPack(pack, realPackDeps);
  assert.deepEqual(plan.map((file) => file.output), pack.items.flatMap((item) => item.formats.map((format) =>
    `out/packs/${name}/backgrounds/${name}-background${item.variant === undefined ? '' : `-${item.variant}`}.${format}`)));
  for (const file of plan) assert.deepEqual(file.canvas, {width: 1920, height: 1080}, file.output);
};

test('packs: every backgrounds-only pack carries only backgrounds, at 1920×1080, in the backgrounds/ folder', () => {
  assert.ok(BACKGROUND_PACKS.length >= 2, BACKGROUND_PACKS.join(', '));
  for (const name of BACKGROUND_PACKS) checkBackgroundPack(packManifestSchema.parse(readPack(name)), name);
});

test('packs: a new backgrounds-only pack (background-*, series-*) passes without being added to any list', () => {
  const files = [...KITS.map((name) => `${name}.json`), ...VERTICAL_PACKS.map((name) => `${name}.json`), 'background-flow.json', 'series-pastel-webgl.json', 'halloween-backgrounds.json'].sort();
  assert.deepEqual(expectedPackFiles(files), files);
  assert.deepEqual(backgroundPacksIn(files), ['background-flow', 'halloween-backgrounds', 'series-pastel-webgl']);
  // Any other name is unexpected, and every theme's pack stays mandatory.
  assert.deepEqual(expectedPackFiles([...files, 'flow.json', 'backgrounds-flow.json', 'serie-pastel.json']), files);
  assert.deepEqual(expectedPackFiles(files.filter((file) => file !== 'neon.json')), files);
  // A standalone background with mp4 keeps what every background pack keeps (BGC-9).
  checkBackgroundPack(parsePackManifest({name: 'background-flow', version: 1, profile: 'delivery', items: [
    {composition: 'WebGLLoop', preset: 'webgl-flow', formats: ['mp4', 'webm', 'png']},
  ]}), 'background-flow');
});

test('packs: every real manifest has a version, and zip and ship refuse one without it', () => {
  // The version names the delivery zip (<pack>-overlay-pack-v<N>.zip), decided 2026-10-07.
  for (const name of [...KITS, ...BACKGROUND_PACKS]) {
    const version = deliveryVersion(parsePackManifest(readPack(name)));
    assert.ok(Number.isInteger(version) && version >= 1, name);
  }
  const unversioned = parsePackManifest({name: 'kit', items: [{composition: 'ChatLoop', formats: ['png']}]});
  assert.throws(() => deliveryVersion(unversioned), /packs\/kit\.json has no "version": add "version": 1/);
  assert.throws(() => parsePackManifest({name: 'kit', version: 0, items: [{composition: 'ChatLoop', formats: ['png']}]}), /version/);
});

test('packs: each file exports every prop of the schema, without inheriting the defaults saved in the Studio', () => {
  for (const name of [...KITS, ...BACKGROUND_PACKS]) {
    for (const file of planPack(parsePackManifest(readPack(name)), realPackDeps)) {
      // Optional props with no default (the checkerboard outline style) are exported when the preset sets them.
      const keys = [...new Set([
        ...Object.keys(getAsset(file.composition).defaultProps),
        ...Object.keys(file.exportProps).filter((key) => (file.props as Record<string, unknown>)[key] !== undefined),
      ])].sort();
      assert.deepEqual(Object.keys(file.exportProps).sort(), keys, file.output);
      assert.deepEqual(file.exportProps, realPackDeps.getAsset(file.composition).parse(file.props), file.output);
      // Every key is requested, so selectComposition has nothing left to take from Root.tsx.
      const {inputProps} = resolveExport({
        compositionId: file.composition, format: file.format, props: file.exportProps,
        ...(file.frame === undefined ? {} : {frame: file.frame}),
      });
      assert.deepEqual(Object.keys(inputProps).sort(), keys, file.output);
    }
  }
});

// Dies with (mutations-K1.json): "transparent": true → false in each overlay preset of the corner-store.
test('packs: in every kit only the backgrounds are opaque', () => {
  // Back Page Doodles' front towers are a background's layer that goes over the frames (owner, 2026-12-21).
  const over = 'out/packs/back-page-doodles/backgrounds/back-page-doodles-background-front-towers.png';
  for (const name of KITS) {
    for (const file of planPack(parsePackManifest(readPack(name)), realPackDeps)) {
      // A Twitch panel sits on the channel page, not over a scene: its GIF has no alpha, and glass ships it opaque.
      if (file.size === 'twitch-panel') continue;
      const {alpha} = packFileEntry(file, `out/packs/${name}`, realPackDeps.getAsset(file.composition), null);
      assert.equal(alpha, file.kind !== 'background' || file.output === over, file.output);
    }
  }
});

test('packs: the plan, the --dry-run and the manifest show the real speed of each size', () => {
  for (const name of ['neon', ...THEMED_PACKS]) {
    for (const file of planPack(parsePackManifest(readPack(name)), realPackDeps)) {
      const motion = getMotionOf(getAsset(file.composition));
      // A mask never moves, so it reports no speeds.
      assert.deepEqual(file.motion, motion && file.role !== 'mask' ? motion(file.exportProps) : undefined, file.output);
      const entry = packFileEntry(file, `out/packs/${name}`, realPackDeps.getAsset(file.composition), null);
      assert.deepEqual(entry.motion, file.motion, file.output);
    }
  }
  const plan = planPack(parsePackManifest(readPack('neon')), realPackDeps);
  // Comets travel whole spacings per cycle: the tall column runs close to the 160 px/s the preset
  // asks for, but not exactly, and the plan says so.
  const column = plan.find((file) => file.output.endsWith('neon-chat-column.webm'))!;
  assert.notEqual(column.motion!.strokeSpeed, 160);
  assert.ok(Math.abs(column.motion!.strokeSpeed / 160 - 1) <= 0.35, String(column.motion!.strokeSpeed));
  assert.match(dryRunText([column]), new RegExp(`, stroke ${column.motion!.strokeSpeed} px/s, fill ${column.motion!.fillSpeed} px/s\n`));
});

test('packs: in every kit a mask is a still of the window alone, right after the last format of the first frame that needs it', () => {
  for (const name of KITS) {
    const plan = planPack(parsePackManifest(readPack(name)), realPackDeps);
    const masks = plan.filter((file) => file.role === 'mask');
    assert.ok(masks.length > 0, name);
    for (const mask of masks) {
      const frames = plan.filter((file) => file.mask === mask.output);
      assert.ok(frames.length > 0, mask.output);
      assert.ok(plan.indexOf(mask) > 0 && frames.every((file) => getAsset(file.composition).kind === 'border' && (getMaskCompositionOf(getAsset(file.composition)) ?? file.composition) === mask.composition), mask.output);
      const before = plan[plan.indexOf(mask) - 1]!;
      assert.equal(before.mask, mask.output);
      assert.equal(before.format, 'png', `${mask.output}: after its frame's last format`);
      assert.deepEqual([mask.format, mask.frame, mask.folder, mask.motion], ['png', 0, 'masks', undefined], mask.output);
      assert.deepEqual([mask.exportProps.mask, mask.exportProps.bleed, mask.exportProps.outputFormat, mask.exportProps.transparent], [true, 0, 'png', true], mask.output);
      const entry = packFileEntry(mask, `out/packs/${name}`, realPackDeps.getAsset(mask.composition), null);
      assert.deepEqual([entry.role, entry.hole, entry.bleed, entry.alpha, entry.frames], ['mask', null, 0, true, 1], mask.output);
    }
  }
});

test('packs: each window border points to the OBS mask of its size, planned once right after it', () => {
  for (const name of PACKS) {
    const plan = planPack(parsePackManifest(readPack(name)), realPackDeps);
    const masks = plan.filter((file) => file.role === 'mask');
    const windows = packSizesForKind('border', name).filter((size) => size.props?.fit !== 'screen');
    // One mask per window shape, shared by the kits' two variants and by the sizes of that shape,
    // drawn at the widest of them (OBS stretches it to the camera).
    const groups = maskGroupsOf(name);
    const maskSizeOf = groups.of;
    assert.deepEqual(masks.map((file) => file.output).sort(), groups.masks
      .map((mask) => `out/packs/${name}/masks/${name}-${mask.name}-mask.png`).sort(), name);
    for (const mask of masks) {
      const size = groups.masks.find((entry) => entry.name === mask.size)!.widest;
      assert.deepEqual(mask.canvas, {width: size.width, height: size.height}, 'at the camera\'s size');
      assert.deepEqual([mask.format, mask.frame, mask.composition, mask.folder], ['png', 0, 'BorderLoop', 'masks']);
      assert.deepEqual(
        [mask.exportProps.mask, mask.exportProps.bleed, mask.exportProps.outputFormat, mask.exportProps.transparent],
        [true, 0, 'png', true],
      );
      // Right after the last format of the first item that needs it.
      const index = plan.indexOf(mask);
      assert.equal(plan[index - 1]!.mask, mask.output);
      const entry = packFileEntry(mask, `out/packs/${name}`, realPackDeps.getAsset('BorderLoop'), null);
      assert.equal(entry.role, 'mask');
      assert.equal(entry.motion, undefined);
      assert.deepEqual([entry.hole, entry.bleed, entry.alpha, entry.frames], [null, 0, true, 1]);
    }
    for (const file of plan.filter((entry) => entry.composition === 'BorderLoop' && entry.role !== 'mask')) {
      // A window with square corners has no mask (it would cut nothing), and neither has a screen.
      const maskName = windows.some((size) => size.id === file.size) ? maskSizeOf(file.size!) : undefined;
      assert.equal(file.mask, maskName ? `out/packs/${name}/masks/${name}-${maskName}-mask.png` : undefined, file.output);
      const entry = packFileEntry(file, `out/packs/${name}`, realPackDeps.getAsset('BorderLoop'), null);
      assert.equal(entry.mask, maskName ? `masks/${name}-${maskName}-mask.png` : undefined, file.output);
      // Even with a sidecar that names another mask file (older exports did), the pack's own mask wins.
      const sidecar = {...entry, mask: `BorderLoop-${file.size}-mask.png`, hole: entry.hole};
      const fromSidecar = packFileEntry(file, `out/packs/${name}`, realPackDeps.getAsset('BorderLoop'), sidecar);
      assert.equal(fromSidecar.mask, entry.mask, file.output);
      assert.deepEqual(fromSidecar.motion, entry.motion, file.output);
    }
    const shown = groups.masks.find((mask) => mask.ids.includes('webcam-16x9')) ?? groups.masks.find((mask) => mask.ids.includes('webcam-round'))!;
    assert.match(dryRunText(plan), new RegExp(
      `out/packs/${name}/masks/${name}-${shown.name}-mask\\.png  ${shown.widest.width}×${shown.widest.height}, frame 0\n`,
    ));
  }
});

test('packs: the mask depends only on the size and the radius; different radii in the same pack carry the radius in the name', () => {
  // One pack holds a size once per format, so the two themes here differ by format.
  const border = (preset: string, format: 'webm' | 'png', props: Record<string, unknown> = {}) => ({
    composition: 'BorderLoop', preset, props, sizes: ['webcam-16x9', 'webcam-square', 'fullscreen'], formats: [format],
  });
  const masksOf = (plan: PlannedFile[]) => plan.filter((file) => file.role === 'mask');
  const names = (plan: PlannedFile[]) => masksOf(plan).map((file) => path.posix.basename(file.output));
  // Two themes with one radius share each mask, and both point at it.
  const shared = planPack(manifest([border('border-neon', 'webm', {radius: 20}), border('border-pastel', 'png', {radius: 20})]), realPackDeps);
  assert.deepEqual(names(shared), ['test-webcam-16x9-mask.png', 'test-webcam-square-mask.png']);
  assert.deepEqual(shared.filter((file) => file.mask === 'out/packs/test/masks/test-webcam-16x9-mask.png').map((file) => file.output), [
    'out/packs/test/borders/test-webcam-16x9.webm', 'out/packs/test/borders/test-webcam-16x9.png',
  ]);
  // A radius beyond the circle is the circle: 200 and 999 on the square webcam give one mask.
  const circle = planPack(manifest([border('border-neon', 'webm', {radius: 200}), border('border-pastel', 'png', {radius: 999})]), realPackDeps);
  assert.deepEqual(masksOf(circle).map((file) => [path.posix.basename(file.output), file.exportProps.radius]), [
    ['test-webcam-16x9-mask.png', 180], ['test-webcam-square-mask.png', 200],
  ]);
  // Different radii for one size: each mask carries its radius, and each file points at its own.
  const mixed = planPack(manifest([border('border-neon', 'webm'), border('border-pastel', 'png')]), realPackDeps);
  assert.deepEqual(names(mixed), [
    'test-webcam-16x9-mask-radius-16.png', 'test-webcam-square-mask-radius-16.png', 'test-webcam-16x9-mask-radius-24.png', 'test-webcam-square-mask-radius-24.png',
  ]);
  const pastel = mixed.find((file) => file.output === 'out/packs/test/borders/test-webcam-16x9.png')!;
  assert.equal(pastel.mask, 'out/packs/test/masks/test-webcam-16x9-mask-radius-24.png');
  assert.equal(filterPlan(mixed, 'webcam-square').filter((file) => file.role === 'mask').length, 2, '--only takes the size\'s masks along');
});

test('packs: OBS stretches the mask, so only the shape in proportion decides who shares it', () => {
  const border = (sizes: string[], format: 'webm' | 'png', radius: number) => ({
    composition: 'BorderLoop', preset: 'border-neon', props: {radius}, sizes, formats: [format],
  });
  const masksOf = (plan: PlannedFile[]) => plan.filter((file) => file.role === 'mask')
    .map((file) => [path.posix.basename(file.output), file.canvas.width, file.exportProps.radius]);
  // Same aspect, same radius in px: 16 px on 640 is not 16 px on 960 once stretched, so two masks.
  const fixed = planPack(manifest([border(['webcam-16x9', 'webcam-16x9-lg'], 'webm', 16)]), realPackDeps);
  assert.deepEqual(masksOf(fixed), [['test-webcam-16x9-mask.png', 640, 16], ['test-webcam-16x9-lg-mask.png', 960, 16]]);
  // The radius in proportion (16 on 640, 24 on 960): one mask, named after the shorter id, drawn at the wider.
  const scaled = planPack(manifest([border(['webcam-16x9'], 'webm', 16), border(['webcam-16x9-lg'], 'png', 24)]), realPackDeps);
  assert.deepEqual(masksOf(scaled), [['test-webcam-16x9-mask.png', 960, 24]]);
  assert.deepEqual(scaled.filter((file) => file.role !== 'mask').map((file) => file.mask), [
    'out/packs/test/masks/test-webcam-16x9-mask.png', 'out/packs/test/masks/test-webcam-16x9-mask.png',
  ]);
  // Round webcams are always one disc, whatever the radius asked.
  const round = planPack(manifest([border(['webcam-round-sm', 'webcam-round', 'webcam-round-lg'], 'webm', 16)]), realPackDeps);
  assert.deepEqual(masksOf(round), [['test-webcam-round-mask.png', 560, 280]]);
  // Another aspect never shares: the 4:3 and the square webcam keep their own.
  const aspects = planPack(manifest([border(['webcam-4x3', 'webcam-square'], 'webm', 8)]), realPackDeps);
  assert.deepEqual(masksOf(aspects).map(([name]) => name), ['test-webcam-4x3-mask.png', 'test-webcam-square-mask.png']);
  // Square corners: the mask would be one opaque rectangle, stretched over the whole camera, so
  // there is none; only the round webcam, whose disc still cuts, keeps one.
  const square = planPack(manifest([border(['webcam-16x9', 'webcam-4x3', 'webcam-square', 'webcam-vertical', 'webcam-round'], 'webm', 0)]), realPackDeps);
  assert.deepEqual(masksOf(square), [['test-webcam-round-mask.png', 400, 200]]);
  assert.deepEqual(square.filter((file) => file.role !== 'mask' && file.mask).map((file) => file.size), ['webcam-round']);
});

test('every real pack plans only buyer-rule names', () => {
  const folders = new Set(['backgrounds', 'chat', 'text-boxes', 'twitch-panels', 'borders', 'stickers', 'masks']);
  let longest = '';
  for (const name of KITS) {
    const plan = planPack(parsePackManifest(readPack(name)), realPackDeps);
    const basenames = new Set<string>();
    for (const file of plan) {
      const relative = path.posix.relative(`out/packs/${name}`, file.output);
      const [folder, base, ...rest] = relative.split('/');
      assert.deepEqual(rest, [], relative);
      assert.ok(folders.has(folder!), relative);
      assert.equal(folder, file.folder, relative);
      assert.match(base!, /^[a-z0-9]+(-[a-z0-9]+)*\.(webm|png|gif|mov|mp4)$/, relative);
      const variant = file.variant === undefined ? '' : `-${file.variant}`;
      const expected = file.role === 'mask' ? `${name}-${file.size}-mask.png`
        : file.kind === 'background' ? `${name}-background${variant}.${file.format}`
        // A sticker takes no --size: its piece is the kind's one named size, sticker.
          : file.kind === 'sticker' ? `${name}-sticker${variant}.${file.format}` : `${name}-${file.size}${variant}.${file.format}`;
      assert.equal(base, expected, relative);
      assert.equal(folder, file.role === 'mask' ? 'masks' : file.size === 'twitch-panel' ? 'twitch-panels' : file.folder, relative);
      assert.ok(!basenames.has(base!), `${name}: ${base} twice`);
      basenames.add(base!);
      if (base!.length > longest.length) longest = base!;
    }
  }
  // The color scheme every Sunday Groove file names takes it past halloween-haunted-mansion-fullscreen-vertical-plain.webm, 56.
  assert.equal(longest, 'sunday-groove-fullscreen-vertical-plain-green-mustard.webm');
  assert.equal(longest.length, 58);
});

// A refusal points the way out: an unknown pack name lists the packs that exist (plan rule 4.1.10).
test('pack: an unknown pack name is refused with the pack ids that exist, in order', () => {
  assert.throws(() => existingManifestFile('halloween-noite'), (error: Error) => {
    const match = /^Unknown pack: halloween-noite\. Options: (.+)\.$/.exec(error.message);
    assert.ok(match, error.message);
    const options = match[1]!.split(', ');
    for (const id of ['neon', 'halloween-midnight']) assert.ok(options.includes(id), `${id} missing from ${match[1]}`);
    assert.deepEqual(options, [...options].sort(), 'options are sorted');
    assert.ok(options.every((id) => !id.endsWith('.json') && id !== ''), match[1]);
    return true;
  });
  assert.ok(existingManifestFile('neon').endsWith(path.join('packs', 'neon.json')));
  // A .json path is a file, not a pack id: it keeps the file message.
  assert.throws(() => existingManifestFile('nope/missing-pack.json'), /^Error: Manifest not found: .*missing-pack\.json\.$/);
});

test('pack: the run ends pointing at the zip, with the pack as the CLI named it', async () => {
  const plan = samplePlan();
  const run = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.equal(run.logs.at(-1), 'Next: npm run zip:pack -- test');
  const named = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: named.effects, diskLabel: 'out', target: 'packs/test.json'});
  assert.equal(named.logs.at(-1), 'Next: npm run zip:pack -- packs/test.json');
});

const cli = (script: string, ...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'scripts', script), ...args], {cwd: root, encoding: 'utf8'});

test('pack: both CLIs refuse an unknown pack with the options, and --dry-run points at nothing', () => {
  for (const script of ['pack.ts', 'zip-pack.ts']) {
    const refused = cli(script, 'halloween-noite');
    assert.equal(refused.status, 1, `${script}: ${refused.stderr}`);
    assert.match(refused.stderr, /Unknown pack: halloween-noite\. Options: .*\bneon\b/, script);
  }
  const dry = cli('pack.ts', 'neon', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /^Pack: neon \(profile master\)$/m);
  assert.doesNotMatch(dry.stdout + dry.stderr, /Next:/);
});

test('render:pack stops at a stale file, dry or not, before it asks for the render slot, and --accept-stale lets it through', (t) => {
  const name = 'bgc-stale-cli';
  const folder = path.join(root, 'out', 'packs', name);
  const scratch = mkdtempSync(path.join(tmpdir(), 'pack-stale-'));
  t.after(() => { for (const dir of [folder, scratch]) rmSync(dir, {recursive: true, force: true}); });
  const target = path.join(scratch, `${name}.json`);
  writeFileSync(target, JSON.stringify({name, items: [{composition: 'ParticleLoop', formats: ['png']}]}));
  const [file] = planPack(parsePackManifest(JSON.parse(readFileSync(target, 'utf8'))), realPackDeps) as [PlannedFile];
  mkdirSync(path.dirname(path.join(root, file.output)), {recursive: true});
  writeFileSync(path.join(root, file.output), 'finished');
  const entry = packFileEntry(file, `out/packs/${name}`, realPackDeps.getAsset(file.composition), null, packPropsHash(file), 'other code');
  writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({name, files: [entry]}));
  const slot = path.join(scratch, 'render-slot');
  const pack = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'scripts/pack.ts'), target, ...args],
    {cwd: root, encoding: 'utf8', env: {...process.env, RENDER_SLOT_DIR: slot}});
  const refusal = `The code that draws 1 finished file changed after the render, with the same props:\n  ${file.output}\n`;
  const dry = pack('--dry-run');
  assert.equal(dry.status, 1, dry.stderr);
  assert.ok(dry.stderr.includes(refusal), dry.stderr);
  assert.ok(dry.stdout.split('\n').some((line) => line.startsWith(`${file.output}  `) && line.endsWith(' (already exists, stale)')), dry.stdout);
  const run = pack();
  assert.equal(run.status, 1, run.stdout);
  assert.ok(run.stderr.includes(refusal), run.stderr);
  // The slot leaves its history beside it even once it is given back.
  assert.deepEqual(readdirSync(scratch), [path.basename(target)], 'it never asked for the slot');
  const accepted = pack('--dry-run', '--accept-stale');
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /^--accept-stale keeps 1 file drawn by other code/m);
  const both = pack('--accept-stale', '--overwrite');
  assert.equal(both.status, 1);
  assert.match(both.stderr, /^--accept-stale keeps the finished files .* Drop one of them\.$/m);
});

test('pack: the plan refuses a buyer file name used twice or over 100 characters, before any render', () => {
  // The same free size in two kinds: two folders, one file name for the buyer.
  assert.throws(() => planPack(manifest([
    {composition: 'ChatLoop', props: {width: 700, height: 100}, formats: ['webm']},
    {composition: 'BlockLoop', props: {width: 700, height: 100}, formats: ['webm']},
  ]), fakeDeps), /Item 2 \(BlockLoop\): the file name test-700x100\.webm repeats chat\/test-700x100\.webm, from Item 1 \(ChatLoop\)/);
  assert.equal(planPack(manifest([{composition: 'ChatLoop', props: {width: 700, height: 100}, formats: ['webm', 'png']}]), fakeDeps).length, 2);
  // A long pack name takes a path over the 100 characters a buyer path may have.
  assert.throws(() => planPack(manifest([{composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm']}], `pack-${'x'.repeat(80)}`), fakeDeps),
    /Item 1 \(ChatLoop\): chat\/pack-x+-chat-standard\.webm: 109 characters, over the 100 a buyer path may have/);
});

test('pack: a delivery profile marks only the WebM and MP4 files; master packs plan exactly as before', () => {
  const items: PackManifest['items'] = [
    {composition: 'FakeLoop', formats: ['webm', 'mp4', 'png']},
    {composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm', 'gif', 'mov', 'png']},
  ];
  const master = planPack(manifest(items), fakeDeps);
  assert.deepEqual(planPack({...manifest(items), profile: 'master'}, fakeDeps), master, 'an explicit master is the default');
  assert.equal(master.some((file) => 'profile' in file), false);
  const delivery = planPack({...manifest(items), profile: 'delivery'}, fakeDeps);
  assert.deepEqual(delivery.map((file) => [file.format, file.profile]), [
    ['webm', 'delivery'], ['mp4', 'delivery'], ['png', undefined],
    ['webm', 'delivery'], ['gif', undefined], ['mov', undefined], ['png', undefined],
  ]);
  assert.deepEqual(delivery.map((file) => file.output), master.map((file) => file.output), 'the profile never renames a file');
});

test('pack: the manifest refuses an unknown profile with the options', () => {
  assert.throws(() => parsePackManifest({name: 'test', version: 1, profile: 'web', items: [{composition: 'FakeLoop', formats: ['webm']}]}),
    /profile.*"master"\|"delivery"/s);
  assert.equal(parsePackManifest({name: 'test', profile: 'delivery', items: [{composition: 'FakeLoop', formats: ['webm']}]}).profile, 'delivery');
});

test('pack: the props hash of a PNG or a GIF is the one from before BT.709; a video from before never matches', () => {
  // The literals are what d39e9e8, before scripts/color-space.ts, gave for these inputs. The webm's goes back to
  // a9711e9, before profiles.
  const file = {composition: 'FakeLoop', exportProps: {speed: 1, seed: 7, colors: ['#112233', '#445566']}};
  assert.equal(packPropsHash({...file, format: 'png'}), '5ddbbb2b415866b60a935bcfdc23d9be796ef19cf40298cdf539b087c1f632f6');
  assert.equal(packPropsHash({...file, format: 'gif'}), 'a9c4439592d2a39f38f27e5a518354ee4821b495e1134be88930463f7f1cc0d1');
  assert.notEqual(packPropsHash({...file, format: 'webm'}), '3c05b457e7816f16528d6e2b9072b84b6db1333a1e9d3ae9e9fc559e3163401c');
  assert.notEqual(packPropsHash({...file, format: 'mp4'}), 'f1a3ee0a391fd3b3ef66adcedeecdf1106a29404f4a8fd420b7cd4be68e44b67');
  assert.notEqual(packPropsHash({...file, format: 'mov'}), '6704d254189b62a50e3631e59c30fec2ac7c3bac7d5f0b38411e7869c4b98edd');
  assert.notEqual(packPropsHash({...file, format: 'webm', profile: 'delivery'}), packPropsHash({...file, format: 'webm'}));
});

test('pack: switching a finished pack to delivery renders its WebM again and skips its PNG', async () => {
  const items: PackManifest['items'] = [{composition: 'ChatLoop', sizes: ['chat-standard'], formats: ['webm', 'png']}];
  const master = planPack(manifest(items), fakeDeps);
  const first = fakeRun();
  await runPack({manifest: manifest(items), plan: master, fullPlan: master, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  const deliveryManifest: PackManifest = {...manifest(items), profile: 'delivery'};
  const delivery = planPack(deliveryManifest, fakeDeps);
  const run = fakeRun(Object.fromEntries(first.disk));
  await runPack({manifest: deliveryManifest, plan: delivery, fullPlan: delivery, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.deepEqual(run.exported, ['out/packs/test/chat/test-chat-standard.webm']);
  assert.equal((run.disk.get(MANIFEST) as {profile: string}).profile, 'delivery');
  assert.equal((first.disk.get(MANIFEST) as {profile: string}).profile, 'master');
});

test('pack: every manifest entry carries the bytes on disk, also for a skipped file whose entry was older', async () => {
  const plan = samplePlan();
  const first = fakeRun();
  await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: first.effects, diskLabel: 'out'});
  assert.deepEqual(savedFiles(first).map((entry) => [entry.file, entry.bytes]), [
    ['backgrounds/test-background.webm', 4_321_000],
    ['borders/test-webcam-16x9.png', 12_345],
    ['chat/test-chat-standard.png', 12_345],
    ['chat/test-chat-standard.webm', 4_321_000],
  ]);
  // A manifest from before bytes existed, except for a file that changed size since: the skipped files are measured again.
  const old = {name: 'test', files: savedFiles(first).map((entry) => (entry.file === 'chat/test-chat-standard.png'
    ? entry : Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'bytes'))))};
  assert.equal(old.files.find((entry) => entry.file === 'chat/test-chat-standard.png')!.bytes, 12_345);
  const run = fakeRun({...Object.fromEntries(first.disk), [MANIFEST]: old, 'out/packs/test/chat/test-chat-standard.png': 777});
  const result = await runPack({manifest: manifest([]), plan, fullPlan: plan, overwrite: false, deps: fakeDeps, effects: run.effects, diskLabel: 'out'});
  assert.equal(result.skipped, 4);
  assert.equal(savedFiles(run).find((entry) => entry.file === 'chat/test-chat-standard.png')!.bytes, 777);
  assert.equal(savedFiles(run).find((entry) => entry.file === 'backgrounds/test-background.webm')!.bytes, 4_321_000);
});

test('render:pack hands each file its own profile', () => {
  const source = readFileSync(path.join(root, 'scripts/pack.ts'), 'utf8');
  assert.match(source, /\.\.\.\(entry\.profile === undefined \? \{\} : \{profile: entry\.profile\}\)/);
});
