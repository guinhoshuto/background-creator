import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';
import {SCRATCH_PREFIX} from '../scripts/export';
import {diskNeed} from '../scripts/pack-estimate';
import {masterEncoderArgs, masterIssues, transcodeArgs, transcodeFromMaster, type MasterFile} from '../scripts/pack-master';
import {packManifestSchema, packPropsHash, parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {PROFILE_CRF} from '../src/settings';

const root = fileURLToPath(new URL('../', import.meta.url));
const SHA = 'a'.repeat(64);
const master = {file: '/approved/street.mp4', sha256: SHA};

const withoutMaster = (file: PlannedFile): PlannedFile => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'master')) as PlannedFile;
const plan = (items: unknown[]) => planPack(parsePackManifest({name: 'background-street', version: 1, profile: 'delivery', items}), realPackDeps);

test('pack master: only a background, in mp4, webm or png and without alpha, comes from a master', () => {
  assert.throws(() => plan([{composition: 'ChatLoop', preset: 'chat-neon', sizes: ['chat-standard'], formats: ['webm'], master}]),
    /"master" is for backgrounds only \(ChatLoop is a chat\)/);
  assert.throws(() => plan([{composition: 'TokyoFutureLoop', preset: 'tokyo-after-rain', formats: ['mp4', 'gif', 'mov'], master}]),
    /a master gives only mp4, webm, png; move gif, mov to an item without "master"/);
  assert.throws(() => plan([{composition: 'ParticleLoop', preset: 'particles-alpha', formats: ['webm'], master}]),
    /a master video carries no alpha, and this webm keeps transparency/);
  // The same transparent background composited over its colour is opaque: it may come from a master.
  assert.equal(plan([{composition: 'ParticleLoop', preset: 'particles-alpha', formats: ['mp4'], master}]).length, 1);
  assert.throws(() => packManifestSchema.parse({name: 'x', items: [{composition: 'TokyoFutureLoop', formats: ['mp4'], master: {file: 'm.mp4', sha256: 'ABC'}}]}),
    /64 lowercase hex digits/);
  assert.throws(() => packManifestSchema.parse({name: 'x', items: [{composition: 'TokyoFutureLoop', formats: ['mp4'], master: {...master, frames: 720}}]}));
});

test('pack master: the plan carries the master to every file, and only its sha enters the props hash', () => {
  const files = plan([{composition: 'TokyoFutureLoop', preset: 'tokyo-after-rain', formats: ['mp4', 'webm', 'png'], variant: 'original', master}]);
  assert.deepEqual(files.map((file) => file.master), [master, master, master]);
  for (const file of files) {
    assert.notEqual(packPropsHash(file), packPropsHash(withoutMaster(file)), file.output);
    assert.notEqual(packPropsHash(file), packPropsHash({...file, master: {...master, sha256: 'b'.repeat(64)}}), file.output);
    // Moving the master to another drive keeps the files the pack already made from it.
    assert.equal(packPropsHash(file), packPropsHash({...file, master: {...master, file: '/elsewhere/street.mp4'}}), file.output);
  }
  // A master transcode keeps no frames on disk: only the file it writes counts against the floor.
  const [mp4] = files as [PlannedFile];
  assert.equal(diskNeed(withoutMaster(mp4)) - diskNeed(mp4), 1920 * 1080 * 720);
  assert.match(readFileSync(path.join(root, 'scripts/pack-plan.ts'), 'utf8'), /, transcoded from \$\{path\.basename\(file\.master\.file\)\}/);
});

test('pack master: the encoder is the render\'s, with the profile\'s numbers', () => {
  const opaque = {exportProps: {transparent: false}};
  const at = (args: string[], flag: string) => args[args.indexOf(flag) + 1];
  for (const profile of ['delivery', undefined] as const) {
    const crf = PROFILE_CRF[profile ?? 'master'];
    const mp4 = masterEncoderArgs({...opaque, format: 'mp4', ...(profile ? {profile} : {})}, 'smpte170m');
    assert.equal(at(mp4, '-c:v'), 'libx264');
    assert.equal(at(mp4, '-crf'), String(crf.h264));
    assert.equal(at(mp4, '-preset'), 'veryslow');
    assert.equal(at(mp4, '-pix_fmt'), 'yuv420p');
    const webm = masterEncoderArgs({...opaque, format: 'webm', ...(profile ? {profile} : {})}, 'smpte170m');
    assert.equal(at(webm, '-c:v'), 'libvpx-vp9');
    assert.equal(at(webm, '-crf'), String(crf.vp9));
    assert.equal(at(webm, '-pix_fmt'), 'yuv420p');
    assert.ok(!webm.includes('-preset'), webm.join(' '));
  }
  assert.throws(() => masterEncoderArgs({...opaque, format: 'gif'}, 'smpte170m'), /gif is rendered from the composition/);
  const mp4 = transcodeArgs({...opaque, format: 'mp4', profile: 'delivery', frames: 720}, 'm.mp4', 'o.mp4', 'smpte170m');
  assert.deepEqual(mp4.slice(-9), ['-an', '-map_metadata', '-1', '-movflags', 'faststart', '-frames:v', '720', '-y', 'o.mp4']);
  const webm = transcodeArgs({...opaque, format: 'webm', profile: 'delivery', frames: 720}, 'm.mp4', 'o.webm', 'smpte170m');
  assert.ok(!webm.includes('-movflags'), webm.join(' '));
  assert.deepEqual(transcodeArgs({...opaque, format: 'png', frames: 720, frame: 42}, 'm.mp4', 'o.png', 'smpte170m').slice(6),
    ['-vf', 'select=eq(n\\,42)', '-fps_mode', 'passthrough', '-frames:v', '1', '-y', 'o.png']);
});

test('pack master: a master that does not match the plan says where', () => {
  const file = {canvas: {width: 1920, height: 1080}, fps: 60, frames: 720};
  assert.deepEqual(masterIssues({width: 1920, height: 1080, fps: 60, frames: 720, colorSpace: null}, file), []);
  assert.deepEqual(masterIssues({width: 1280, height: 720, fps: 30, frames: 719, colorSpace: 'bt709'}, file), [
    'it is 1280×720, the plan 1920×1080', 'it runs at 30 fps, the plan at 60', 'it has 719 frames, the plan 720',
  ]);
  assert.deepEqual(masterIssues({width: 1920, height: 1081, fps: 60, frames: 720, colorSpace: 'smpte170m'}, file), ['it is 1920×1081, the plan 1920×1080']);
  assert.deepEqual(masterIssues({width: 1920, height: 1080, fps: 60, frames: 720, colorSpace: 'bt2020nc'}, file),
    ['its color space is bt2020nc, and only bt709, smpte170m, bt470bg or none (read as BT.601) can be converted']);
});

test('render:pack sends a file with a master to the transcoder, without a bundle', () => {
  const source = readFileSync(path.join(root, 'scripts/pack.ts'), 'utf8');
  assert.match(source, /if \(entry\.master !== undefined\) \{\n\s+\/\/[^\n]*\n\s+await transcodeFromMaster\(\{\n\s+file: entry, masterPath: path\.resolve\(projectRoot, entry\.master\.file\)/);
  assert.match(source, /\n\s+return;\n\s+\}\n\s+serveUrl \?\?= await createBundle\(\);/);
});

const ffmpeg = (args: string[]) => {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args]);
  assert.equal(result.status, 0, result.stderr?.toString());
  return result.stdout;
};
const probe = (file: string) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries',
  'stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_packets:format_tags=title', '-of', 'json', file]).stdout.toString()) as {
  streams: {codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate: string; nb_read_packets: string}[];
  format: {tags?: {title?: string}};
};
const frameRgba = (file: string, frame: number) =>
  ffmpeg(['-i', file, '-vf', `select=eq(n\\,${frame})`, '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);

test('pack master: transcodes a small master for real, checked first', async () => {
  const work = mkdtempSync(path.join(tmpdir(), 'pack-master-'));
  try {
    // 64×36, 12 frames at 60 fps that differ from each other, with a sound track and a title the delivery must not carry.
    const source = path.join(work, 'master.mp4');
    ffmpeg(['-f', 'lavfi', '-i', "nullsrc=size=64x36:rate=60,geq=r='mod(4*X+20*N,256)':g='mod(6*Y+10*N,256)':b=128", '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
      '-frames:v', '12', '-shortest', '-c:v', 'libx264', '-crf', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata', 'title=master', '-y', source]);
    const sha256 = spawnSync('shasum', ['-a', '256', source]).stdout.toString().split(' ')[0]!;
    const scratchDirectory = path.join(work, 'scratch');
    const logs: string[] = [];
    const file = (format: 'mp4' | 'webm' | 'png', extra: Partial<MasterFile> = {}): MasterFile => ({
      output: `out/packs/background-street/backgrounds/background-street-background.${format}`, format,
      exportProps: {transparent: false, outputFormat: format}, canvas: {width: 64, height: 36}, fps: 60, frames: 12,
      ...(format === 'png' ? {frame: 5} : {profile: 'delivery' as const}), master: {file: source, sha256}, ...extra,
    });
    const run = (planned: MasterFile, output: string, overwrite = false) =>
      transcodeFromMaster({file: planned, masterPath: source, output, overwrite, scratchDirectory, log: (line) => logs.push(line)});

    const mp4 = path.join(work, 'out.mp4');
    await run(file('mp4'), mp4);
    const mp4Probe = probe(mp4);
    assert.deepEqual(mp4Probe.streams.map((s) => [s.codec_type, s.codec_name, s.width, s.height, s.r_frame_rate, s.nb_read_packets]),
      [['video', 'h264', 64, 36, '60/1', '12']]);
    assert.equal(mp4Probe.format.tags?.title, undefined);
    const bytes = readFileSync(mp4);
    assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), 'faststart: the index comes before the media');
    // x264 writes its settings into the stream: the profile's crf and preset reached the encoder.
    const settings = /x264 - core [^\0]* options: ([^\0]+)/.exec(bytes.toString('latin1'))?.[1] ?? '';
    assert.match(settings, new RegExp(` crf=${PROFILE_CRF.delivery.h264}\\.0 `));
    // veryslow's own: 16 references, 8 B-frames, subme 10 (medium has 3, 3 and 7).
    assert.match(settings, /^cabac=1 ref=16 .* subme=10 .* bframes=8 /);

    const webm = path.join(work, 'out.webm');
    await run(file('webm'), webm);
    assert.deepEqual(probe(webm).streams.map((s) => [s.codec_type, s.codec_name, s.width, s.height, s.nb_read_packets]),
      [['video', 'vp9', 64, 36, '12']]);

    const png = path.join(work, 'out.png');
    await run(file('png'), png);
    const still = PNG.sync.read(readFileSync(png));
    assert.deepEqual([still.width, still.height], [64, 36]);
    assert.deepEqual(Buffer.from(still.data), frameRgba(source, 5));
    assert.notDeepEqual(Buffer.from(still.data), frameRgba(source, 0));

    // Without --overwrite an existing file is refused; with it, replaced.
    await assert.rejects(run(file('png'), png), /EEXIST/);
    writeFileSync(png, 'old');
    await run(file('png'), png, true);
    assert.deepEqual([PNG.sync.read(readFileSync(png)).width], [64]);
    assert.deepEqual(readdirSync(scratchDirectory).filter((name) => name.startsWith(SCRATCH_PREFIX)), []);
    assert.ok(logs.some((line) => line.includes(`(sha256 ${sha256.slice(0, 8)})`)), logs.join('\n'));

    // Other bytes, or another length, are refused before anything is written.
    const refused = path.join(work, 'refused.mp4');
    await assert.rejects(run(file('mp4', {master: {file: source, sha256: 'b'.repeat(64)}}), refused),
      new RegExp(`has sha256 ${sha256}, not the ${'b'.repeat(64)} the pack manifest records`));
    await assert.rejects(run(file('mp4', {frames: 13}), refused), /cannot give .*: it has 12 frames, the plan 13\./);
    await assert.rejects(transcodeFromMaster({file: file('mp4'), masterPath: path.join(work, 'gone.mp4'), output: refused, overwrite: false, scratchDirectory, log: () => undefined}),
      /cannot be read .*mount the drive that holds it/);
    assert.equal(existsSync(refused), false);
  } finally {
    rmSync(work, {recursive: true, force: true});
  }
});

test('pack master: the Tokyo After Rain pack comes from the four approved masters, each with its own sha', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync(path.join(root, 'packs/background-tokyo-after-rain.json'), 'utf8')));
  assert.deepEqual(manifest.items.map((item) => [item.variant, item.props?.direction ?? 'none', item.formats]), [
    ['original', 'none', ['mp4', 'webm', 'png']], ['neon-district', 'district', ['mp4', 'webm', 'png']],
    ['megacity', 'megacity', ['mp4', 'webm', 'png']], ['hologram', 'hologram', ['mp4', 'webm', 'png']],
  ]);
  const shas = manifest.items.map((item) => item.master?.sha256);
  assert.equal(new Set(shas).size, 4, shas.join(', '));
  for (const file of planPack(manifest, realPackDeps)) assert.ok(file.master, file.output);
});
