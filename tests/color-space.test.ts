// Every video this repo writes is in BT.709 (scripts/color-space.ts, BGC-60). These tests send flat colours through the
// real encoders, the render's and the master's, and read them back the way OBS does: as BT.709, whatever the tag says.
// Without colorSpace the wine of Sunday Groove, (126, 43, 89), comes back as (132, 53, 90).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {after, before, test} from 'node:test';
import {RenderInternals, stitchFramesToVideo} from '@remotion/renderer';
import {PNG} from 'pngjs';
import {videoEncoding} from '../scripts/export';
import {previewVideoArgs} from '../scripts/motion-preview-run';
import {transcodeFromMaster, type MasterFile} from '../scripts/pack-master';
import {ffmpegPath, ffprobePath, runProcess} from '../scripts/process';
import {getExportPreset} from '../src/settings';

type Rgba = readonly [number, number, number, number];
/** Sunday Groove's wine, orange, cream and brown, the primaries, the two ends, and two soft alphas. */
const PATCHES: readonly Rgba[] = [
  [126, 43, 89, 255], [246, 168, 78, 255], [252, 228, 212, 255], [143, 72, 32, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255],
  [255, 255, 255, 255], [0, 0, 0, 255], [126, 43, 89, 160], [246, 168, 78, 64],
];
const SIDE = 32;
const WIDTH = SIDE * PATCHES.length;
const FRAMES = 3;
/** 8-bit 4:2:0 rounds a flat colour by 1; the drift this file refuses is 10. */
const TOLERANCE = 2;

let work = '';
before(() => {
  work = mkdtempSync(path.join(tmpdir(), 'color-space-'));
  for (const opaque of [false, true]) {
    const png = new PNG({width: WIDTH, height: SIDE});
    for (let i = 0; i < WIDTH * SIDE; i++) {
      const [r, g, b, a] = PATCHES[Math.floor((i % WIDTH) / SIDE)]!;
      png.data.set([r, g, b, opaque ? 255 : a], i * 4);
    }
    mkdirSync(path.join(work, opaque ? 'opaque' : 'alpha'));
    for (let frame = 0; frame < FRAMES; frame++) writeFileSync(path.join(work, opaque ? 'opaque' : 'alpha', `${frame}.png`), PNG.sync.write(png));
  }
});
after(() => rmSync(work, {recursive: true, force: true}));

/** The flat frames through Remotion's stitcher, where renderMedia sends the browser's frames. */
const stitch = async (options: Record<string, unknown>, transparent: boolean, output: string) => {
  const downloadMap = RenderInternals.makeDownloadMap(48000);
  try {
    await stitchFramesToVideo({
      ...options, fps: 60, width: WIDTH, height: SIDE, force: true, outputLocation: output,
      assetsInfo: {
        assets: [], imageSequenceName: path.join(work, transparent ? 'alpha' : 'opaque', '%d.png'), firstFrameIndex: 0, downloadMap,
        chunkLengthInSeconds: 0, trimLeftOffset: 0, trimRightOffset: 0, forSeamlessAacConcatenation: false,
      },
    } as unknown as Parameters<typeof stitchFramesToVideo>[0]);
  } finally {
    rmSync(downloadMap.assetDir, {recursive: true, force: true});
  }
  return output;
};

const decode = async (file: string, filter: string) => runProcess(ffmpegPath(), [
  '-v', 'error', ...(file.endsWith('.webm') ? ['-c:v', 'libvpx-vp9'] : []), '-i', file,
  '-vf', filter, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1',
]);

const assertPatches = (rgba: Buffer, transparent: boolean, file: string) => {
  for (const [i, [r, g, b, a]] of PATCHES.entries()) {
    const at = ((SIDE / 2) * WIDTH + i * SIDE + SIDE / 2) * 4;
    const seen = [...rgba.subarray(at, at + 4)];
    const wanted = [r, g, b, transparent ? a : 255];
    assert.ok(seen.every((value, channel) => Math.abs(value - wanted[channel]!) <= TOLERANCE),
      `${path.basename(file)}: (${wanted.join(', ')}) reads (${seen.join(', ')}) as BT.709`);
  }
};

const assertVideoColor = async (file: string, transparent: boolean) => {
  assertPatches(await decode(file, 'scale=in_color_matrix=bt709:in_range=tv,format=rgba'), transparent, file);
  const {streams: [tags]} = JSON.parse((await runProcess(ffprobePath(), [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space,color_primaries,color_transfer', '-of', 'json', file,
  ])).toString()) as {streams: Record<string, string>[]};
  assert.deepEqual(tags, {color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709'}, path.basename(file));
};

for (const [format, transparent] of [['webm', true], ['webm', false], ['mp4', false], ['mov', true]] as const) {
  test(`color space: a flat color in a rendered ${transparent ? 'transparent' : 'opaque'} ${format} reads as BT.709`, async () => {
    const preset = getExportPreset({outputFormat: format, transparent});
    if (preset.codec === null || preset.codec === 'gif') throw new Error(`${format} is not a video`);
    await assertVideoColor(await stitch(videoEncoding(preset), transparent, path.join(work, `render-${transparent}.${format}`)), transparent);
  });
}

test('color space: a flat color in a motion preview reads as BT.709', async () => {
  const output = path.join(work, 'preview.mp4');
  await runProcess(ffmpegPath(), previewVideoArgs({pattern: path.join(work, 'opaque', '%d.png'), fps: 15, canvas: {width: WIDTH, height: SIDE}, output}));
  await assertVideoColor(output, false);
});

test('color space: the exporter\'s one renderMedia call takes the options measured here', () => {
  const source = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'export.ts'), 'utf8');
  const calls = [...source.matchAll(/await renderMedia\(\{([\s\S]*?)\n {6}\}\)/g)];
  assert.equal(calls.length, 1);
  assert.match(calls[0]![1]!, /\n\s+\.\.\.videoEncoding\(preset\),/);
  assert.doesNotMatch(calls[0]![1]!, /colorSpace|pixelFormat|ffmpegOverride/, 'nothing overrides them');
});

// The Tokyo masters are the first case: Remotion wrote them in BT.601 with no tag. A master rendered from now on is the second.
for (const [name, colorSpace] of [['BT.601 without a tag', 'bt601'], ['BT.709', 'bt709']] as const) {
  test(`color space: a flat color transcoded from a master in ${name} reads as BT.709`, async () => {
    const preset = getExportPreset({outputFormat: 'mp4', transparent: false});
    const source = await stitch({...preset, hardwareAcceleration: 'disable', muted: true, colorSpace}, false, path.join(work, `master-${colorSpace}.mp4`));
    const sha256 = createHash('sha256').update(readFileSync(source)).digest('hex');
    const transcode = async (format: 'mp4' | 'webm' | 'png') => {
      const file: MasterFile = {
        output: `out/packs/flat/backgrounds/flat-background.${format}`, format, exportProps: {transparent: false, outputFormat: format},
        canvas: {width: WIDTH, height: SIDE}, fps: 60, frames: FRAMES, master: {file: source, sha256}, ...(format === 'png' ? {frame: 1} : {}),
      };
      const output = path.join(work, `from-${colorSpace}.${format}`);
      await transcodeFromMaster({file, masterPath: source, output, overwrite: false, scratchDirectory: path.join(work, 'scratch'), log: () => undefined});
      return output;
    };
    await assertVideoColor(await transcode('mp4'), false);
    await assertVideoColor(await transcode('webm'), false);
    const still = await transcode('png');
    assertPatches(Buffer.from(PNG.sync.read(readFileSync(still)).data), false, still);
  });
}
