import assert from 'node:assert/strict';
import {spawn, type ChildProcess} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import type {ExportOptions} from '../scripts/export';
import {PROOF_LIMIT_SECONDS, runProof} from '../scripts/proof-list';
import {buildExportOptions, parseRenderArgs} from '../scripts/render-args';
import {CEDE_ENV, HELD_ENV, renderSlotHolder, renderSlotQueue, slotHistory} from '../scripts/render-slot';

// BGC-56: a list of short videos renders in one process and one render slot, and a list too long for one slot is
// refused before it queues.
const root = fileURLToPath(new URL('../', import.meta.url));
const GiB = 1024 ** 3;

type Video = Record<string, unknown>;
/** A full-screen background of `seconds`, the size of the proofs the limit was fixed on. */
const screen = (name: string, seconds: number, extra: Video = {}): Video => ({name, id: 'HalloweenLoop', props: {durationSeconds: seconds}, ...extra});

/** The command on fake effects: `events` has every step in order, with the slot's take and release. */
const proof = (videos: Video[], {args = [], outDir, files = [], free = () => 100 * GiB, fail = []}: {
  args?: string[]; outDir?: string; files?: string[]; free?: () => number; fail?: string[];
} = {}) => {
  const events: string[] = [];
  const logs: string[] = [];
  const exported: ExportOptions[] = [];
  const presets = path.join(root, 'presets');
  const done = runProof(['/lists/night.json', ...args], {
    projectRoot: root, today: '2026-12-22',
    effects: {
      readJson: async (file) => (file === '/lists/night.json' ? {...(outDir === undefined ? {} : {outDir}), videos} : JSON.parse(readFileSync(file, 'utf8')) as unknown),
      exists: async (file) => (path.dirname(file) === presets ? existsSync(file) : files.includes(file)),
      freeBytes: () => free(),
      withRenderSlot: async (task) => {
        events.push('take');
        try { await task(); } finally { events.push('release'); }
      },
      createBundle: async () => { events.push('bundle'); return 'fake://bundle'; },
      exportAsset: async (options) => {
        const name = path.basename(options.output!);
        events.push(name);
        exported.push(options);
        if (fail.includes(name)) throw new Error(`no frame for ${name}`);
      },
      now: () => 0,
      log: (message) => { logs.push(message); },
    },
  });
  return {done, events, exported, text: () => logs.join('\n')};
};

const reject = async (run: ReturnType<typeof proof>) => {
  let message = '';
  await run.done.then(() => assert.fail('the list was not refused'), (error: Error) => { message = error.message; });
  return message;
};

test('proof: four short videos take the slot once, on one bundle, in the list\'s order', async () => {
  const run = proof([screen('a', 4), screen('b', 4), screen('c', 4), screen('d', 4, {format: 'mp4'})]);
  await run.done;
  assert.deepEqual(run.events, ['take', 'bundle', 'a.webm', 'b.webm', 'c.webm', 'd.mp4', 'release']);
  assert.deepEqual(run.exported.map(({serveUrl}) => serveUrl), Array(4).fill('fake://bundle'));
  assert.match(run.text(), /4 of 4 videos in .* → .*2026-12-22-night\/$/m);
});

test('proof: the proof of the issue fits the limit, and one a little longer is refused with its estimate before the queue', async () => {
  assert.equal(PROOF_LIMIT_SECONDS, 15 * 60);
  // 5, 8, 8 and 8 s of full-screen WebM, the proof that queued four times on 2026-12-22.
  await proof([screen('alert', 5), screen('b0', 8), screen('b4', 8), screen('b6', 8)]).done;
  const long = proof([screen('alert', 8), screen('b0', 8), screen('b4', 8), screen('b6', 8)]);
  const message = await reject(long);
  assert.match(message, /^This list needs about 15\.6 min of rendering, above the 15 min /);
  assert.match(message, /^ {2}alert: HalloweenLoop, webm, 1920×1080, 480 frames, ~4 min$/m);
  assert.match(message, /^ {2}total: 4 videos, ~16 min/m);
  assert.match(message, /durationSeconds.*split the list/);
  assert.deepEqual(long.events, [], 'it never asked for the slot');
  // A dry run gives the same answer.
  assert.equal(await reject(proof([screen('alert', 8), screen('b0', 8), screen('b4', 8), screen('b6', 8)], {args: ['--dry-run']})), message);
});

test('proof: each video is the file render:<format> would make from the same parameters', async () => {
  const run = proof([
    {name: 'chat', id: 'ChatLoop', preset: 'chat-neon', size: 'chat-standard', props: {durationSeconds: 4, seed: 7, bleed: 48}, profile: 'delivery'},
    {name: 'bar', id: 'BlockLoop', format: 'gif', props: {width: 800, height: 120, durationSeconds: 4}},
  ], {outDir: 'videos', args: ['--overwrite']});
  await run.done;
  const preset = JSON.parse(readFileSync(path.join(root, 'presets/chat-neon.json'), 'utf8')) as Record<string, unknown>;
  const asked = run.exported.map((options) => ({...options, serveUrl: undefined, onProgress: undefined}));
  const command = (args: string[], props: unknown) => ({...buildExportOptions(parseRenderArgs([...args, '--overwrite']), props), serveUrl: undefined, onProgress: undefined});
  assert.deepEqual(asked, [
    command(['ChatLoop', '--format', 'webm', '--profile', 'delivery', '--size', 'chat-standard', '--duration', '4', '--seed', '7', '--bleed', '48', '--out', '/lists/videos/chat.webm'], preset),
    command(['BlockLoop', '--format', 'gif', '--width', '800', '--height', '120', '--duration', '4', '--out', '/lists/videos/bar.gif'], {}),
  ]);
  assert.equal(asked[0]!.props!.bleed, 48, 'the size keeps the bleed the video asked for');
  assert.equal(asked[1]!.profile, 'master', 'quality is lowered only when asked');
});

test('proof: everything wrong with a list comes in one refusal, before the queue', async () => {
  const run = proof([
    screen('mov', 2, {format: 'mov'}), screen('still', 2, {format: 'png'}),
    {name: 'preset', id: 'ChatLoop', preset: 'nope'}, {name: 'size', id: 'ChatLoop', size: 'card'},
    {name: 'typo', id: 'ChatLoop', props: {typo: 1}}, {name: 'guides', id: 'ChatLoop', props: {guides: true}},
    screen('twice', 2), screen('Twice', 2), screen('twice', 2, {format: 'mp4'}),
  ]);
  const message = await reject(run);
  for (const line of [
    /^- mov .*no measured render time.*render:mov/m, /^- still .*npm run stills/m, /^- preset .*presets\/nope\.json/m, /^- size .*Size card is for text boxes/m,
    /^- typo /m, /^- guides .*Turn guides off/m, /^- Twice .*already writes Twice\.webm/m,
  ]) assert.match(message, line);
  assert.equal(message.match(/^- /gm)!.length, 7, `the two sound videos are not named:\n${message}`);
  assert.deepEqual(run.events, []);
  assert.match(await reject(proof([])), /Invalid list/);
  assert.match(await reject(proof([screen('a/b', 2)])), /Invalid list/);
});

test('proof: an existing video or position JSON is refused before the queue; --overwrite replaces it', async () => {
  const videos = [screen('a', 2), {name: 'chat', id: 'ChatLoop', props: {durationSeconds: 2}}];
  for (const file of ['/lists/videos/a.webm', '/lists/videos/chat.webm.json']) {
    const run = proof(videos, {outDir: 'videos', files: [file]});
    const message = await reject(run);
    assert.ok(message.includes(`- ${file}\n`), message);
    assert.match(message, /--overwrite/);
    assert.deepEqual(run.events, []);
  }
  const over = proof(videos, {outDir: 'videos', files: ['/lists/videos/a.webm'], args: ['--overwrite']});
  await over.done;
  assert.deepEqual(over.exported.map(({overwrite}) => overwrite), [true, true]);
});

test('proof: --dry-run prints the estimate and the disk, and takes no slot', async () => {
  const run = proof([screen('a', 4)], {args: ['--dry-run']});
  await run.done;
  assert.match(run.text(), /a: HalloweenLoop, webm, 1920×1080, 240 frames, ~3 min\n {2}total: 1 video, ~3 min/);
  assert.match(run.text(), /disk while rendering: up to 0\.5 GiB; 100\.0 GiB free/);
  assert.deepEqual(run.events, []);
  assert.match(await reject(proof([screen('a', 4)], {args: ['--dry-run'], free: () => 1 * GiB})), /Dry run: this list would be refused\. Not enough free disk/);
});

test('proof: a video that fails does not cost the others their turn, and the run ends in error naming it', async () => {
  const run = proof([screen('a', 2), screen('b', 2), screen('c', 2)], {fail: ['b.webm']});
  assert.match(await reject(run), /^Failed: b \(/);
  assert.deepEqual(run.events, ['take', 'bundle', 'a.webm', 'b.webm', 'c.webm', 'release']);
  assert.match(run.text(), /b failed: no frame for b\.webm/);
  assert.match(run.text(), /2 of 3 videos in /);
});

test('proof: the disk is measured with the slot in hand for the largest video, and again before each next one', async () => {
  // The 8 s video keeps 0.93 GiB of frames: with 3 GiB free it would leave 2.07, and 2.9 is below the start floor.
  const start = proof([screen('a', 2), screen('b', 8)], {free: () => 2.9 * GiB});
  assert.match(await reject(start), /Not enough free disk/);
  assert.deepEqual(start.events, ['take', 'release'], 'refused before the bundle, and the slot goes back');
  // 11 s keep 1.27 GiB: 3.2 GiB start a short video, not this one, wherever it is in the list.
  const largest = proof([screen('a', 2), screen('b', 11)], {free: () => 3.2 * GiB});
  assert.match(await reject(largest), /this job needs up to 1\.\d GiB/);
  assert.deepEqual(largest.events, ['take', 'release']);
  // The disk another job filled during the first video.
  const reads = [100 * GiB, 1.9 * GiB];
  const midway = proof([screen('a', 2), screen('b', 2), screen('c', 2)], {free: () => reads.shift()!});
  assert.match(await reject(midway), /below the 2\.0 GiB .*videos left: b, c\./);
  assert.deepEqual(midway.events, ['take', 'bundle', 'a.webm', 'release']);
});

const exitOf = (child: ChildProcess) => new Promise<number | null>((resolve) => {
  if (child.exitCode !== null) resolve(child.exitCode);
  else child.on('exit', (code) => resolve(code));
});

const waitFor = async (condition: () => boolean, what: () => string) => {
  for (let i = 0; i < 1200; i += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`timed out waiting for ${what()}`);
};

test('render:proof, the real script: behind another render, a list of four videos enters the queue once and takes the slot once', async (t) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'proof-list-'));
  const slotDir = path.join(scratch, 'render-slot');
  const log = path.join(scratch, 'export.log');
  const gate = path.join(scratch, 'gate');
  writeFileSync(log, '');
  writeFileSync(path.join(scratch, 'free'), String(100 * GiB));
  writeFileSync(path.join(scratch, 'list.json'), JSON.stringify({outDir: 'videos', videos: ['a', 'b', 'c', 'd'].map((name) => screen(name, 2))}));
  const env: NodeJS.ProcessEnv = {
    ...process.env, RENDER_SLOT_DIR: slotDir, RENDER_SLOT_CHECK: 'off',
    FAKE_FREE_FILE: path.join(scratch, 'free'), FAKE_EXPORT_LOG: log, FAKE_EXPORT_GATE: gate,
  };
  // A slot this process held would be inherited: the child would skip the queue.
  delete env[HELD_ENV];
  delete env[CEDE_ENV];
  const children: ChildProcess[] = [];
  const born = (args: string[]) => {
    const child = spawn(process.execPath, args, {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe']});
    children.push(child);
    return child;
  };
  t.after(() => {
    for (const child of children) child.kill('SIGKILL');
    rmSync(scratch, {recursive: true, force: true});
  });
  const lines = () => readFileSync(log, 'utf8').split('\n').filter((line) => line !== '');
  const queued = (child: ChildProcess) => waitFor(() => renderSlotQueue(slotDir).some(({pid}) => pid === child.pid), () => `the ticket of pid ${child.pid}`);

  const holder = born(['--import', 'tsx', 'tests/helpers/render-slot-holder.ts', 'forever', '20000']);
  await waitFor(() => renderSlotHolder(slotDir)?.owner?.pid === holder.pid, () => 'the first render to hold the slot');
  const list = born([
    '--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'), '--import', path.join(root, 'tests/helpers/fake-export.ts'),
    'scripts/proof.ts', path.join(scratch, 'list.json'),
  ]);
  let errors = '';
  list.stderr!.on('data', (chunk: Buffer) => { errors += chunk.toString(); });
  await queued(list);
  // Another session's render, in the queue behind the list: with one queue per video it would run after the first.
  const other = born(['scripts/render-slot.ts', 'run', '--', process.execPath, '-e', "require('node:fs').appendFileSync(process.env.FAKE_EXPORT_LOG, 'other\\n')"]);
  await queued(other);
  assert.deepEqual(lines(), [], 'nothing is bundled while the list waits');
  holder.kill('SIGTERM');
  await waitFor(() => lines().some((line) => line.startsWith('export start')), () => `the first video.\n${errors}`);
  writeFileSync(gate, '');
  assert.equal(await exitOf(list), 0, errors);
  assert.equal(await exitOf(other), 0);

  const steps = lines().map((line) => line.replace(/^bundle .*/, 'bundle').replace(/^(export \w+) .*\//, '$1 '));
  assert.deepEqual(steps, ['bundle', ...['a', 'b', 'c', 'd'].flatMap((name) => [`export start ${name}.webm`, `export end ${name}.webm`]), 'other']);
  const takes = slotHistory(slotDir).filter(({pid, evento}) => pid === list.pid && evento === 'toma');
  assert.equal(takes.length, 1);
  assert.ok(takes[0]!.bilhete, 'it waited with a ticket in the queue');
});
