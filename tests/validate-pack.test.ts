import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test, type TestContext} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';
import {packPropsHash, parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {openSources} from '../scripts/pack-sources';
import {TWITCH_PANEL_MAX_BYTES, mediaIssues, probeMedia, validatePackFile, type MediaProbe} from '../scripts/pack-validate';
import {assertFullFfmpeg, ffmpegPath, missingCodecs, runProcess} from '../scripts/process';

// The pure check against literal probes, then tiny real files made by ffmpeg (no render).

const planned = (extra: Partial<PlannedFile> = {}): PlannedFile => ({
  composition: 'BlockLoop', kind: 'block', folder: 'text-boxes', size: 'card', format: 'webm',
  props: {}, exportProps: {transparent: true}, output: 'out/packs/test/text-boxes/test-card.webm',
  canvas: {width: 16, height: 16}, fps: 30, frames: 3, ...extra,
});

const GOOD: MediaProbe = {
  bytes: 1000, codec: 'vp9', width: 16, height: 16, fps: 30, frames: 3, duration: 0.1,
  audio: false, alphaTag: true, minAlpha: 0, loopsForever: null,
};

test('a file that is what the plan says has no issue', () => {
  assert.deepEqual(mediaIssues(planned(), GOOD), []);
});

test('each difference from the plan is named', () => {
  const cases: [Partial<MediaProbe>, RegExp][] = [
    [{codec: 'h264'}, /codec h264, expected vp9/],
    [{width: 18}, /18×16, expected 16×16/],
    [{frames: 2}, /2 frames, expected 3/],
    [{fps: 25}, /25 fps, expected 30/],
    [{duration: 0.2}, /lasts 0\.200 s/],
    [{audio: true}, /audio/],
    [{alphaTag: false}, /ALPHA_MODE/],
    [{minAlpha: 255}, /fully opaque/],
  ];
  for (const [patch, pattern] of cases) {
    const issues = mediaIssues(planned(), {...GOOD, ...patch});
    assert.equal(issues.length, 1, `${JSON.stringify(patch)} → ${issues.join('; ')}`);
    assert.match(issues[0]!, pattern);
  }
});

test('an opaque file must have no transparent pixel', () => {
  const file = planned({exportProps: {transparent: false}});
  assert.deepEqual(mediaIssues(file, {...GOOD, alphaTag: false, minAlpha: 255}), []);
  assert.match(mediaIssues(file, {...GOOD, alphaTag: false, minAlpha: 254}).join(), /has transparency \(alpha 254\)/);
});

test('a GIF never keeps alpha, must loop forever and the Twitch panel stays under 2.9 MB', () => {
  const panel = planned({format: 'gif', size: 'twitch-panel', folder: 'twitch-panels', exportProps: {transparent: true}});
  const gif = {...GOOD, codec: 'gif', alphaTag: false, minAlpha: 255, loopsForever: true};
  assert.equal(TWITCH_PANEL_MAX_BYTES, 2_900_000);
  assert.deepEqual(mediaIssues(panel, {...gif, bytes: 2_900_000}), []);
  // The ornamented panel measured on 2026-09-30: 2,972,501 B, over the limit.
  assert.match(mediaIssues(panel, {...gif, bytes: 2_972_501}).join(), /2972501 B, over the 2900000 B/);
  assert.match(mediaIssues(panel, {...gif, loopsForever: false}).join(), /does not loop forever/);
  // A WebM panel cannot be uploaded to Twitch (an OBS overlay): no ceiling.
  assert.deepEqual(mediaIssues({...panel, format: 'webm'}, {...GOOD, bytes: 3_535_617}), []);
  // The ceiling is the panel's: another GIF may be larger.
  assert.deepEqual(mediaIssues({...panel, size: 'card'}, {...gif, bytes: 5_000_000}), []);
});

test('a still is not held to a rate, frame count or duration', () => {
  const still = planned({format: 'png', frames: 3, frame: 0});
  assert.deepEqual(mediaIssues(still, {...GOOD, codec: 'png', fps: null, frames: 1, duration: null, alphaTag: false}), []);
});

const withDirectory = async (body: (directory: string) => Promise<void>) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'validate-pack-'));
  try {await body(directory);} finally {await rm(directory, {recursive: true, force: true});}
};

const ffmpeg = (args: string[]) => runProcess(ffmpegPath(), ['-v', 'error', '-y', ...args]);
// A half-transparent 16×16 square, 3 frames at 30 fps.
const SOURCE = ['-f', 'lavfi', '-i', 'color=c=red@0.5:s=16x16:r=30:d=0.1,format=rgba'];
// GIF delays are in hundredths of a second: the exporter renders GIF at 50 fps, which they hold exactly.
const GIF_SOURCE = ['-f', 'lavfi', '-i', 'color=c=red:s=16x16:r=50:d=0.06'];

test('real files read back: VP9 alpha, opaque VP9, a looping GIF and a PNG', async () => {
  await withDirectory(async (directory) => {
    const alpha = path.join(directory, 'alpha.webm');
    await ffmpeg([...SOURCE, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', alpha]);
    const alphaProbe = await probeMedia(alpha, 'webm');
    assert.deepEqual(mediaIssues(planned(), alphaProbe), []);
    assert.equal(alphaProbe.frames, 3);
    const short = await validatePackFile(alpha, planned(), directory);
    assert.ok('seams' in short && short.seams);
    assert.deepEqual(short.seams.internal.map(({to}) => [to.index, to.keyframe]), [[1, false], [2, false]]);

    const opaque = path.join(directory, 'opaque.webm');
    await ffmpeg([...SOURCE, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', opaque]);
    const issues = mediaIssues(planned(), await probeMedia(opaque, 'webm'));
    assert.ok(issues.some((issue) => /ALPHA_MODE/.test(issue)) && issues.some((issue) => /fully opaque/.test(issue)), issues.join('; '));

    const gifFile = planned({format: 'gif', fps: 50, exportProps: {transparent: false}});
    const looping = path.join(directory, 'loop.gif');
    await ffmpeg([...GIF_SOURCE, '-loop', '0', looping]);
    assert.deepEqual(mediaIssues(gifFile, await probeMedia(looping, 'gif')), []);
    const once = path.join(directory, 'once.gif');
    await ffmpeg([...GIF_SOURCE, '-loop', '-1', once]);
    assert.match(mediaIssues(gifFile, await probeMedia(once, 'gif')).join(), /does not loop forever/);

    const png = new PNG({width: 16, height: 16});
    png.data.fill(255);
    png.data[3] = 0;
    const still = path.join(directory, 'still.png');
    await writeFile(still, PNG.sync.write(png));
    const stillFile = planned({format: 'png', frame: 0});
    assert.deepEqual(mediaIssues(stillFile, await probeMedia(still, 'png')), []);
    assert.match(mediaIssues({...stillFile, canvas: {width: 32, height: 16}}, await probeMedia(still, 'png')).join(), /16×16, expected 32×16/);
  });
});

test('the validators refuse an FFmpeg that cannot read every shipped format back', async () => {
  const encoders = ' V....D libvpx-vp9           libvpx VP9 (codec vp9)\n V..... prores_ks            Apple ProRes (iCodec Pro) (codec prores)\n V....D gif                  GIF (Graphics Interchange Format)\n';
  const decoders = ' V....D libvpx-vp9           libvpx VP9 (codec vp9)\n VFS..D prores               Apple ProRes (iCodec Pro)\n V....D gif                  GIF (Graphics Interchange Format)\n VFS..D png                  PNG (Portable Network Graphics) image\n';
  assert.deepEqual(missingCodecs(encoders, decoders), []);
  assert.deepEqual(missingCodecs(encoders, decoders.replace('libvpx-vp9', 'vp9')), ['decoder libvpx-vp9']);
  assert.deepEqual(missingCodecs(encoders.replace('prores_ks', 'prores_aw'), decoders), ['encoder prores_ks']);
  // The FFmpeg this machine runs the validators with has them all.
  await assertFullFfmpeg();
});

test('encoded seams compare a continuous MP4 and a broken WebM with their own internal steps only on request', async () => {
  await withDirectory(async (directory) => {
    for (const format of ['mp4', 'webm'] as const) {
      const target = path.join(directory, `loop.${format}`);
      // Eight gray frames. The triangle returns by one step, the ramp jumps back by seven.
      const level = format === 'mp4' ? 'min(N,8-N)' : 'N';
      const source = `nullsrc=s=16x16:r=8:d=1,format=yuva420p,geq=lum='32+24*${level}':cb=128:cr=128:a=128`;
      const encoder = format === 'mp4'
        ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-sc_threshold', '0']
        : ['-c:v', 'libvpx-vp9', '-lossless', '1', '-auto-alt-ref', '0'];
      await ffmpeg(['-f', 'lavfi', '-i', source, ...encoder, '-g', '4', target]);
      const file = planned({format, fps: 8, frames: 8, exportProps: {transparent: format === 'webm'}});
      const basic = await validatePackFile(target, file);
      assert.deepEqual(basic.issues, []);
      assert.equal('seams' in basic, false);
      const result = await validatePackFile(target, file, directory);
      assert.deepEqual(result.issues, []);
      assert.ok('seams' in result && result.seams);
      const {boundary, internal} = result.seams;
      assert.deepEqual([boundary.from.index, boundary.to.index], [7, 0]);
      assert.deepEqual(internal.map(({from, to}) => [from.index, to.index, to.keyframe]), [[0, 1, false], [6, 7, false], [3, 4, true]]);
      for (const pair of [boundary, ...internal]) {
        for (const frame of [pair.from, pair.to]) {
          const image = PNG.sync.read(await readFile(path.join(directory, frame.png)));
          assert.equal(image.data[3], format === 'webm' ? 128 : 255);
          const step = format === 'mp4' ? Math.min(frame.index, 8 - frame.index) : frame.index;
          assert.ok(Math.abs(image.data[0] - (16 + 24 * step) * 255 / 219) < 4);
        }
        assert.ok(pair.diff.sameSize);
        const broken = pair === boundary && format === 'webm';
        assert.ok(Math.abs(pair.diff.mean - (broken ? 147 : 21)) < 3);
        assert.ok(Math.abs(pair.diff.max - (broken ? 196 : 28)) < 4);
        assert.equal(pair.diff.changedShare, 0.75);
      }
    }
  });
});

const root = fileURLToPath(new URL('../', import.meta.url));
const validation = path.join(root, 'out', '.scratch', 'validation');

/** A repo script run for real on a pack manifest: its exit code and what it printed. */
const runScript = (script: string, ...args: string[]) => new Promise<{status: number; stdout: string; stderr: string}>((resolve) => {
  execFile(process.execPath, ['--import', 'tsx', `scripts/${script}`, ...args], {cwd: root, encoding: 'utf8'}, (error, stdout, stderr) => {
    resolve({status: error === null ? 0 : Number(error.code), stdout, stderr});
  });
});

/** A finished pack of one short video made by ffmpeg, in out/packs/<name>/; `record` writes its manifest.json. */
const finishedPack = async (t: TestContext, name: string) => {
  const packFolder = path.join(root, 'out', 'packs', name);
  const reportFile = path.join(validation, `${name}-pack.json`);
  const scratch = await mkdtemp(path.join(tmpdir(), 'validate-pack-cli-'));
  const leftovers = [scratch, packFolder, reportFile];
  t.after(async () => {
    for (const target of leftovers) await rm(target, {recursive: true, force: true});
  });
  const manifest = {name, version: 1, items: [{composition: 'ParticleLoop', formats: ['mp4'], props: {durationSeconds: 0.2}}]};
  const manifestFile = path.join(scratch, `${name}.json`);
  await writeFile(manifestFile, JSON.stringify(manifest));
  const [file, ...others] = planPack(parsePackManifest(manifest), realPackDeps);
  assert.ok(file);
  assert.equal(others.length, 0);
  const relative = path.posix.relative(`out/packs/${name}`, file.output);
  const {width, height} = file.canvas;
  await mkdir(path.dirname(path.join(root, file.output)), {recursive: true});
  await ffmpeg(['-f', 'lavfi', '-i', `color=gray:s=${width}x${height}:r=${file.fps}`, '-frames:v', String(file.frames),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(root, file.output)]);
  const record = (sourcesHash?: string) => writeFile(path.join(packFolder, 'manifest.json'), JSON.stringify({
    name, files: [{file: relative, composition: file.composition, kind: file.kind, size: file.size ?? null, format: file.format, propsHash: packPropsHash(file), sourcesHash}],
  }));
  return {manifestFile, reportFile, leftovers, file, relative, width, record};
};

// The real command on a finished pack: only the script has the flag and its line.
test('validate:pack saves the seams and says so only with --seams', async (t) => {
  const {manifestFile, reportFile, leftovers, file, relative, width, record} = await finishedPack(t, 'bgc-validate-seams');
  await record();
  const validate = async (...args: string[]) => {
    const run = await runScript('validate-pack.ts', manifestFile, ...args);
    assert.equal(run.status, 0, run.stderr);
    const report = JSON.parse(await readFile(reportFile, 'utf8')) as {files: {file: string; seams?: {boundary: {from: {index: number; png: string}}}}[]};
    assert.deepEqual(report.files.map((row) => row.file), [relative]);
    return {stdout: run.stdout, seams: report.files[0]!.seams};
  };
  const basic = await validate();
  assert.equal(basic.seams, undefined);
  assert.doesNotMatch(basic.stdout, /Loop seams/);

  const {stdout, seams} = await validate('--seams');
  assert.ok(seams);
  leftovers.push(path.join(validation, path.dirname(seams.boundary.from.png)));
  assert.equal(seams.boundary.from.index, file.frames - 1);
  assert.equal(PNG.sync.read(await readFile(path.join(validation, seams.boundary.from.png))).width, width);
  assert.match(stdout, /^Loop seams: 1 video\(s\) with frame pairs to review; compare boundary with internal in files\[\]\.seams of the report\.$/m);
});

// The two commands read the checkout's own sources: the hash of ParticleLoop's module, and of no other.
test('validate:pack and zip:pack refuse a file drawn by other code than the checkout\'s, and pass it once recorded as current (BGC-69)', async (t) => {
  const {manifestFile, relative, record} = await finishedPack(t, 'bgc-stale-delivery');
  const both = () => Promise.all([runScript('validate-pack.ts', manifestFile), runScript('zip-pack.ts', manifestFile, '--check')]);

  await record('the code of another day');
  const stale = new RegExp(`The code that draws 1 finished file changed after the render, with the same props:\\n\\s+${relative.replace(/\./g, '\\.')}\\n`);
  for (const {status, stderr} of await both()) {
    assert.equal(status, 1, stderr);
    assert.match(stderr, stale);
  }

  await record(openSources(root, ['ParticleLoop'])('ParticleLoop'));
  const [validated, zipped] = await both();
  assert.equal(validated!.status, 0, validated!.stderr);
  // 2: every check passed, and there is no zip yet.
  assert.equal(zipped!.status, 2, zipped!.stderr);
  for (const {stdout} of [validated!, zipped!]) assert.doesNotMatch(stdout, /source hash/);
});
