import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {after, test} from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {browserOnly, pageOf, runMotionPreview, sampleFrames} from '../scripts/motion-preview-run';
import {ffmpegPath, ffprobePath, runProcess} from '../scripts/process';

// Issue #36 (BGC-53): a preview video of a composition without Chrome and without the render slot.
const root = fileURLToPath(new URL('../', import.meta.url));
const work = mkdtempSync(path.join(tmpdir(), 'motion-preview-'));
after(() => rmSync(work, {recursive: true, force: true}));

const DOODLES = JSON.parse(readFileSync(path.join(root, 'presets', 'border-back-page-doodles.json'), 'utf8')) as Record<string, unknown>;
const GiB = 1024 ** 3;

let runs = 0;
/** The command on a fake Quick Look, whose raster is the page's own text, and a fake encoder, which reads the frames it is given. */
const preview = (args: string[], {props = {}, free = 100 * GiB, drops = () => false}: {
  props?: Record<string, unknown>; free?: number;
  /** Whether this call leaves the page undrawn. */
  drops?: (page: string, call: number) => boolean;
} = {}) => {
  const folder = path.join(work, String(runs++));
  const output = path.join(folder, 'clip.mp4');
  const calls: {pages: string[]; side: number}[] = [];
  const video: string[] = [];
  const logs: string[] = [];
  let encoded: string[] = [];
  const done = runMotionPreview([...args, ...(args.includes('--out') ? [] : ['--out', output])], {
    projectRoot: folder, today: '2026-12-26',
    effects: {
      readProps: async () => props,
      freeBytes: () => free,
      rasterize: async (pages, {side}) => {
        calls.push({pages: pages.map((page) => path.basename(page)), side});
        for (const page of pages) if (!drops(page, calls.length)) writeFileSync(`${page}.png`, readFileSync(page, 'utf8'));
      },
      encode: async (encodeArgs) => {
        encoded = encodeArgs;
        const frames = path.dirname(encodeArgs[encodeArgs.indexOf('-i') + 1]!);
        for (let n = 0; existsSync(path.join(frames, `${n}.png`)); n++) video.push(readFileSync(path.join(frames, `${n}.png`), 'utf8'));
        writeFileSync(encodeArgs.at(-1)!, 'video');
      },
      withScratch: async (task) => {
        const scratch = mkdtempSync(path.join(work, 'scratch-'));
        await task(scratch);
      },
      now: () => 0,
      log: (message) => { logs.push(message); },
    },
  });
  /** Each frame of the video as the number of its drawing, in order of appearance. */
  const drawings = () => { const seen = [...new Set(video)]; return video.map((page) => seen.indexOf(page)); };
  return {done, output, calls, drawings, encoded: () => encoded, text: () => logs.join('\n')};
};

const refused = async (run: ReturnType<typeof preview>, message: RegExp) => {
  await assert.rejects(run.done, message);
  assert.equal(existsSync(run.output), false, 'no video');
};

test('motion preview: the frames are the loop\'s own, a whole loop by default, and past the end they go on from frame 0', () => {
  const whole = sampleFrames({durationInFrames: 480, fps: 15, from: 0, seconds: undefined});
  assert.equal(whole.length, 120);
  assert.deepEqual([...whole.slice(0, 3), whole.at(-1)], [0, 4, 8, 476]);
  assert.deepEqual(sampleFrames({durationInFrames: 480, fps: 15, from: 7.9, seconds: 0.2}), [474, 478, 2]);
  assert.deepEqual(sampleFrames({durationInFrames: 480, fps: 60, from: 1, seconds: 0.05}), [60, 61, 62]);
});

test('motion preview: Quick Look lays a page out 1024 px wide, so the longest side of the canvas fills it', () => {
  assert.match(pageOf('<svg/>', {width: 2048, height: 1080}), /width:2048px;height:1080px;[^"]*transform-origin:0 0;transform:scale\(0\.5\)"><svg\/>/);
  assert.match(pageOf('<svg/>', {width: 256, height: 512}), /transform:scale\(2\)/);
});

test('motion preview: what only a browser paints is named, and inline pictures pass', () => {
  assert.equal(browserOnly('<svg><path d="M0 0"/><image href="data:image/png;base64,AA"/></svg><img src="data:image/svg+xml,x"/>'), null);
  assert.match(browserOnly('<div><canvas width="2"></canvas></div>')!, /<canvas>/);
  assert.match(browserOnly('<video src="a.webm"></video>')!, /<video>/);
  assert.match(browserOnly('<img style="width:100%"/>')!, /<Img>/);
  assert.match(browserOnly('<img src="/static/a.png"/>')!, /<Img>/);
  assert.match(browserOnly('<svg><image href="/static/a.png"/></svg>')!, /<image>/);
});

test('motion preview: a drawing held for several frames is drawn once, and the video keeps the frames in order', async () => {
  // The pen line changes 8 times a second among 6 drawings: at 15 fps, frame n shows drawing floor(4n / 7.5) mod 6.
  const run = preview(['BorderLoop', '--size', 'webcam-16x9', '--props', 'doodles.json', '--seconds', '1'], {props: DOODLES});
  await run.done;
  assert.deepEqual(run.drawings(), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 0, 0, 1]);
  assert.deepEqual(run.calls.map(({pages, side}) => [pages.length, side]), [[6, 736]], 'webcam-16x9 is a 736×456 file');
  assert.match(run.encoded().join(' '), /-framerate 15 .*crop=736:456:0:0/);
  assert.equal(readFileSync(run.output, 'utf8'), 'video');
  assert.match(run.text(), /confirm the lines in Chrome/);
});

test('motion preview: many drawings go to Quick Look eight at a time, and the pages do not pile up on the disk', async () => {
  const run = preview(['HalloweenLoop', '--seconds', '2', '--fps', '10']);
  await run.done;
  assert.deepEqual(run.calls.map(({pages}) => pages.length), [8, 8, 4]);
  const scratch = readdirSync(work).filter((name) => name.startsWith('scratch-')).map((name) => path.join(work, name));
  assert.deepEqual(scratch.flatMap((folder) => readdirSync(folder)).filter((name) => name.endsWith('.html')), []);
});

test('motion preview: a page Quick Look misses is asked for once more, alone; missed twice, the run fails without a video', async () => {
  const args = ['BorderLoop', '--size', 'webcam-16x9', '--props', 'doodles.json', '--seconds', '1'];
  // A page is named after its drawing, so the same page is lost in both runs.
  let lost = '';
  const once = preview(args, {props: DOODLES, drops: (page, call) => { lost ||= path.basename(page); return call === 1 && path.basename(page) === lost; }});
  await once.done;
  assert.deepEqual(once.calls.map(({pages}) => pages.length), [6, 1]);
  assert.deepEqual(once.calls[1]!.pages, [lost]);
  assert.equal(once.drawings().length, 15);
  const twice = preview(args, {props: DOODLES, drops: (page) => path.basename(page) === lost});
  await refused(twice, /did not draw 1 of 6 frames, in two tries/);
  assert.deepEqual(twice.calls.map(({pages}) => pages.length), [6, 1]);
});

test('motion preview: a composition Quick Look would leave blank is refused, with the way out', async () => {
  const webgl = preview(['WebGLLoop']);
  await refused(webgl, /WebGLLoop draws with WebGL.*npm run render:proof/);
  assert.equal(webgl.calls.length, 0);
  // Its frames load from files after the first paint: the markup is the same empty stage at every frame.
  await refused(preview(['WildfireSmokeLoop', '--seconds', '0.2']), /Every frame of WildfireSmokeLoop here is the same drawing.*npm run render:proof/);
});

test('motion preview: a wrong option, an existing file or a full disk stops before any frame', async () => {
  const cases: [ReturnType<typeof preview>, RegExp][] = [
    [preview(['StickerLoop', '--fps', '24']), /--fps 24 is not a divisor.*10, 12, 15, 20, 30, 60/],
    [preview(['StickerLoop', '--seconds', '0']), /--seconds takes a positive number of seconds, not "0"/],
    [preview(['StickerLoop', '--from', 'x']), /--from takes zero or more seconds, not "x"/],
    [preview(['StickerLoop', '--out', path.join(work, 'clip.webm')]), /must end in \.mp4/],
    [preview(['StickerLoop'], {free: 2.5 * GiB}), /Not enough free disk/],
    [preview([]), /Name the composition/],
  ];
  for (const [run, message] of cases) {
    await refused(run, message);
    assert.equal(run.calls.length, 0);
  }
  const taken = path.join(work, 'taken.mp4');
  writeFileSync(taken, 'mine');
  await assert.rejects(preview(['StickerLoop', '--out', taken]).done, /already exists\. Use --overwrite/);
  assert.equal(readFileSync(taken, 'utf8'), 'mine');
  await preview(['StickerLoop', '--seconds', '0.5', '--out', taken, '--overwrite']).done;
  assert.equal(readFileSync(taken, 'utf8'), 'video');
});

test('motion preview: without --out the file is named a preview, in the day\'s review folder', async () => {
  const folder = mkdtempSync(path.join(work, 'project-'));
  await runMotionPreview(['BorderLoop', '--size', 'webcam-16x9', '--props', 'doodles.json', '--seconds', '0.4'], {
    projectRoot: folder, today: '2026-12-26',
    effects: {
      readProps: async () => DOODLES, freeBytes: () => 100 * GiB,
      rasterize: async (pages) => { for (const page of pages) writeFileSync(`${page}.png`, page); },
      encode: async (args) => { writeFileSync(args.at(-1)!, 'video'); },
      withScratch: async (task) => task(mkdtempSync(path.join(work, 'scratch-'))),
      now: () => 0, log: () => undefined,
    },
  });
  assert.deepEqual(readdirSync(path.join(folder, 'out', 'review', '2026-12-26-motion-preview')), ['BorderLoop-webcam-16x9-preview.mp4']);
});

test('motion preview: the script never loads Remotion\'s renderer nor the render slot', async () => {
  const {metafile} = await build({
    absWorkingDir: root, entryPoints: ['scripts/motion-preview.ts'], bundle: true, packages: 'external', platform: 'node', format: 'esm',
    write: false, metafile: true, logLevel: 'silent',
  });
  const inputs = Object.keys(metafile.inputs);
  assert.ok(inputs.includes('scripts/motion-preview-run.ts') && inputs.includes('src/catalog.tsx'), 'the graph was read');
  const packages = new Set(Object.values(metafile.inputs).flatMap(({imports}) => imports.filter(({external}) => external).map(({path: name}) => name)));
  assert.deepEqual([...packages].filter((name) => /^@remotion\/(renderer|bundler|cli)/.test(name)), []);
  assert.deepEqual(inputs.filter((file) => /render-slot|render-turn|scripts\/export\.ts/.test(file)), []);
});

const onlyMac = {skip: process.platform === 'darwin' ? false : 'Quick Look exists only on macOS'};
// The real script on a fake disk: `npm test` runs down to 0.7 GiB free (--light-disk), below the 3 GiB the command asks for.
const freeFile = path.join(work, 'free');
writeFileSync(freeFile, String(100 * GiB));
const realPreview = ['--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'), 'scripts/motion-preview.ts'];
const onFakeDisk: NodeJS.ProcessEnv = {...process.env, FAKE_FREE_FILE: freeFile};

test('motion preview: interrupted, the command takes Quick Look and its pages with it', onlyMac, async (t) => {
  const output = path.join(work, 'stopped.mp4');
  const run = spawn(process.execPath, [...realPreview, 'HalloweenLoop', '--out', output], {cwd: root, env: onFakeDisk, stdio: 'ignore'});
  const closed = new Promise<number | null>((resolve) => { run.once('close', resolve); });
  const ps = (...args: string[]) => spawnSync('ps', args, {encoding: 'utf8'}).stdout;
  // The command line of its qlmanage, which names the scratch folder.
  const quickLook = () => ps('-A', '-o', 'pid=,ppid=,command=').split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(\S*qlmanage .*)$/.exec(line)).find((match) => match?.[2] === String(run.pid));
  let child = quickLook();
  for (const end = Date.now() + 90_000; !child && run.exitCode === null && Date.now() < end; child = quickLook()) await sleep(100);
  if (child) {
    // Frozen, it cannot end by itself: on an idle machine it did in 1 to 2 s, and passed for killed.
    const pid = Number(child[1]);
    process.kill(pid, 'SIGSTOP');
    t.after(() => { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone, as it should be */ } });
  }
  run.kill('SIGTERM');
  assert.equal(await closed, 143);
  assert.ok(child, 'Quick Look was drawing');
  const scratch = /-o (\S*motion-preview-\w+)/.exec(child[3]!)![1]!;
  for (const end = Date.now() + 10_000; ps('-o', 'stat=', '-p', child[1]!).trim() !== '' && Date.now() < end;) await sleep(100);
  assert.equal(ps('-o', 'stat=', '-p', child[1]!).trim(), '', 'its qlmanage is gone');
  assert.equal(existsSync(scratch), false, 'and so is the scratch folder');
  assert.equal(existsSync(output), false);
});

test('motion preview: the real command writes a video of the composition, whole, with no browser to open', onlyMac, async () => {
  const propsFile = path.join(work, 'sticker.json');
  writeFileSync(propsFile, JSON.stringify({backgroundColor: '#204060'}));
  const output = path.join(work, 'sticker.mp4');
  const run = spawnSync(process.execPath, [...realPreview, 'StickerLoop', '--props', propsFile, '--seconds', '0.4', '--out', output], {
    cwd: root, encoding: 'utf8', env: {...onFakeDisk, REMOTION_BROWSER_EXECUTABLE: '/nonexistent/chrome'},
  });
  assert.equal(run.status, 0, run.stderr);
  const {streams: [stream]} = JSON.parse((await runProcess(ffprobePath(), [
    '-v', 'error', '-count_frames', '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_frames', '-of', 'json', output,
  ])).toString()) as {streams: Record<string, string | number>[]};
  assert.deepEqual(stream, {width: 304, height: 304, avg_frame_rate: '15/1', nb_read_frames: '6'});
  const rgb = await runProcess(ffmpegPath(), ['-v', 'error', '-i', output, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv,format=rgb24', '-f', 'rawvideo', 'pipe:1']);
  const pixel = (x: number, y: number) => [...rgb.subarray((y * 304 + x) * 3, (y * 304 + x) * 3 + 3)];
  const near = (seen: number[], wanted: number[]) => seen.every((value, i) => Math.abs(value - wanted[i]!) <= 3);
  // The four corners are the stage: a page drawn at another scale leaves Quick Look's white in the last ones.
  for (const [x, y] of [[2, 2], [301, 2], [2, 301], [301, 301]] as const) assert.ok(near(pixel(x, y), [0x20, 0x40, 0x60]), `corner ${x},${y}: ${pixel(x, y).join(', ')}`);
  assert.ok(!near(pixel(152, 152), [0x20, 0x40, 0x60]), 'the sticker is drawn in the middle');
});
