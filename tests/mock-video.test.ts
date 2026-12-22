import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {MOCK_NAMES, listingCutArgs, mockVideoArgs, parseMockNames, planMockVideos} from '../scripts/mock-video';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {STREAM_LAYOUT} from '../src/stream-grid';

const plan = (pack: string) => planPack(
  parsePackManifest(JSON.parse(readFileSync(path.join(import.meta.dirname, '../packs', `${pack}.json`), 'utf8'))), realPackDeps,
);

// Dies with (.cache/twitch-layout/mutations.json): G-9 planMockVideos reading MOCK_LAYOUTS instead of the pack's scenes.
test('mock video: a pack with the layout grid sizes gets the grid scene, each file at its slot minus its bleed', () => {
  const [video] = planMockVideos(plan('sticker-pop'), ['mock-chatting']);
  const {game, chatTall, bars} = STREAM_LAYOUT;
  assert.deepEqual(video!.layers, [
    {file: 'out/packs/sticker-pop/borders/sticker-pop-layout-game.webm', x: game.box.x - 48, y: game.box.y - 48},
    {file: 'out/packs/sticker-pop/chat/sticker-pop-layout-chat-tall-plain.webm', x: chatTall.box.x - 32, y: chatTall.box.y - 32},
    ...bars.map((bar) => ({file: 'out/packs/sticker-pop/text-boxes/sticker-pop-layout-bar-plain.webm', x: bar.box.x - 32, y: bar.box.y - 32})),
  ]);
  // A pack sold before the grid keeps its scene.
  assert.equal(planMockVideos(plan('halloween-midnight'), ['mock-chatting'])[0]!.layers[0]!.file,
    'out/packs/halloween-midnight/borders/halloween-midnight-webcam-16x9-lg.webm');
});

test('mock video: names are "all" or known mockups', () => {
  assert.deepEqual(parseMockNames('all'), MOCK_NAMES);
  assert.deepEqual(parseMockNames('mock-chatting, mock-screen'), ['mock-chatting', 'mock-screen']);
  assert.throws(() => parseMockNames('mock-chat'), /--video takes "all" or mockup names.*mock-chatting/);
  assert.throws(() => parseMockNames(' , '), /--video takes/);
});

test('mock video: the chatting scene of a pack, each file at its box minus its own bleed', () => {
  const [video] = planMockVideos(plan('halloween-midnight'), ['mock-chatting']);
  assert.deepEqual(video, {
    name: 'mock-chatting', fps: 60, frames: 720,
    base: 'out/packs/halloween-midnight/backgrounds/halloween-midnight-background.webm',
    layers: [
      // The pack widens this border's bleed to 72; the others keep their size's 32.
      {file: 'out/packs/halloween-midnight/borders/halloween-midnight-webcam-16x9-lg.webm', x: 8, y: 28},
      {file: 'out/packs/halloween-midnight/chat/halloween-midnight-chat-standard-plain.webm', x: 1408, y: 68},
      {file: 'out/packs/halloween-midnight/text-boxes/halloween-midnight-lower-third-plain.webm', x: 48, y: 788},
    ],
  });
  assert.equal(planMockVideos(plan('halloween-haunted-mansion'), ['mock-chatting'])[0]!.frames, 960);
});

test('mock video: a scene the pack cannot fill, or a loop that differs, is refused', () => {
  const full = plan('halloween-midnight');
  assert.throws(() => planMockVideos(full.filter((file) => file.size !== 'chat-standard'), ['mock-chatting']),
    /mock-chatting needs chat-standard \(plain\) as \.webm or \.png, which the pack does not plan/);
  assert.throws(() => planMockVideos(full.filter((file) => file.kind !== 'background'), ['mock-chatting']), /no \.webm background/);
  const shorter = full.map((file) => (file.size === 'lower-third' ? {...file, frames: 480} : file));
  assert.throws(() => planMockVideos(shorter, ['mock-chatting']), /lower-third \(plain\) runs 480 frames.*background 720.*jump/);
});

// Dies with (mutations-K1.json): the .mp4 no longer taken, or taken before the .webm.
test('mock video: the background is the .webm, or the .mp4 of a pack that ships its backgrounds without one', () => {
  const [video] = planMockVideos(plan('sunday-groove'), ['mock-gameplay']);
  assert.deepEqual([video!.base, video!.fps, video!.frames],
    ['out/packs/sunday-groove/backgrounds/sunday-groove-background-flowers-orange-teal.mp4', 60, 720]);
  // With both, whatever comes first, it is the .webm.
  const full = plan('halloween-midnight');
  const webm = full.find((file) => file.kind === 'background' && file.format === 'webm')!;
  const both = [{...webm, format: 'mp4' as const, output: webm.output.replace(/webm$/, 'mp4')}, ...full];
  assert.equal(planMockVideos(both, ['mock-chatting'])[0]!.base, webm.output);
});

test('mock video: a piece the pack ships only as .png stays still; one shipped as both animates', () => {
  const full = plan('halloween-haunted-interior');
  const expected = {
    name: 'mock-chatting', fps: 60, frames: 960,
    base: 'out/packs/halloween-haunted-interior/backgrounds/halloween-haunted-interior-background.webm',
    layers: [
      {file: 'out/packs/halloween-haunted-interior/borders/halloween-haunted-interior-webcam-16x9-lg.png', x: 8, y: 28, still: true},
      {file: 'out/packs/halloween-haunted-interior/chat/halloween-haunted-interior-chat-standard-plain.png', x: 1408, y: 68, still: true},
      {file: 'out/packs/halloween-haunted-interior/text-boxes/halloween-haunted-interior-lower-third-plain.webm', x: 48, y: 788},
    ],
  };
  assert.deepEqual(planMockVideos(full, ['mock-chatting'])[0], expected);
  // The same with every .png planned first (a manifest may list "png" before "webm").
  const pngFirst = [...full.filter((file) => file.format === 'png'), ...full.filter((file) => file.format !== 'png')];
  assert.deepEqual(planMockVideos(pngFirst, ['mock-chatting'])[0], expected);
  // The webcam's OBS mask, planned first, is a .png of the same size and still not the frame.
  const masksFirst = [...full.filter((file) => file.role === 'mask'), ...full.filter((file) => file.role !== 'mask')];
  assert.deepEqual(planMockVideos(masksFirst, ['mock-chatting'])[0]!.layers[0],
    {file: 'out/packs/halloween-haunted-interior/borders/halloween-haunted-interior-webcam-16x9-lg.png', x: 8, y: 28, still: true});
  // A still has no loop to match.
  const shortStill = full.map((file) => (file.size === 'chat-standard' ? {...file, frames: 480} : file));
  assert.equal(planMockVideos(shortStill, ['mock-chatting'])[0]!.layers[1]!.still, true);
});

test('mock video: a still .png loops at the video\'s frame rate, a .webm is decoded with alpha', () => {
  const [video] = planMockVideos(plan('halloween-haunted-interior'), ['mock-chatting']);
  const args = mockVideoArgs(video!, (relative) => `/r/${relative}`, '/o/m.mp4');
  assert.deepEqual(args.slice(args.indexOf('-i'), args.indexOf('-filter_complex')), [
    '-i', '/r/out/packs/halloween-haunted-interior/backgrounds/halloween-haunted-interior-background.webm',
    '-loop', '1', '-framerate', '60', '-i', '/r/out/packs/halloween-haunted-interior/borders/halloween-haunted-interior-webcam-16x9-lg.png',
    '-loop', '1', '-framerate', '60', '-i', '/r/out/packs/halloween-haunted-interior/chat/halloween-haunted-interior-chat-standard-plain.png',
    '-c:v', 'libvpx-vp9', '-i', '/r/out/packs/halloween-haunted-interior/text-boxes/halloween-haunted-interior-lower-third-plain.webm',
  ]);
  assert.equal(args[args.indexOf('-frames:v') + 1], '960');
});

test('mock video: FFmpeg composites one loop, VP9 decoded with alpha', () => {
  const [video] = planMockVideos(plan('halloween-midnight'), ['mock-chatting']);
  const args = mockVideoArgs(video!, (relative) => `/r/${relative}`, '/o/m.mp4');
  assert.equal(args.filter((arg) => arg === 'libvpx-vp9').length, 3);
  assert.equal(args[args.indexOf('-frames:v') + 1], '720');
  assert.equal(args[args.indexOf('-filter_complex') + 1],
    '[0:v]format=rgb24[s0];[s0][1:v]overlay=8:28:format=auto[s1];[s1][2:v]overlay=1408:68:format=auto[s2];'
    + '[s2][3:v]overlay=48:788:format=auto[s3];[s3]format=yuv420p[v]');
  assert.equal(args.at(-1), '/o/m.mp4');
});

test('mock video: a loop over 14.5 s gets a listing cut faded into its own last second', () => {
  assert.equal(listingCutArgs({fps: 60, frames: 720}, 'in.mp4', 'out.mp4'), null);
  assert.equal(listingCutArgs({fps: 60, frames: 870}, 'in.mp4', 'out.mp4'), null);
  const args = listingCutArgs({fps: 60, frames: 960}, 'in.mp4', 'out.mp4')!;
  assert.equal(args[args.indexOf('-filter_complex') + 1],
    '[0:v]trim=end_frame=870,setpts=PTS-STARTPTS[a];[1:v]trim=start_frame=900,setpts=PTS-STARTPTS[b];'
    + '[a][b]xfade=transition=fade:duration=1:offset=13.5,format=yuv420p[v]');
});
