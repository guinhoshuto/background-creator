import assert from 'node:assert/strict';
import {spawn, type ChildProcess} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {planMockVideos} from '../scripts/mock-video';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {HELD_ENV, acquireRenderSlot, renderSlotHolder} from '../scripts/render-slot';

// The real scripts/qa-kit.ts --video on a fake disk (tests/helpers/fake-disk.ts), with a slot of its own and an FFmpeg
// that only writes its output file: nothing renders (BGC-41). A piece left missing goes to the real scripts/pack.ts,
// which inherits the fake disk through the --import flags; the test writes that piece while pack.ts waits, so pack.ts
// skips it. The waits themselves are in tests/pack-wait-disk.test.ts and tests/disk.test.ts.
const root = fileURLToPath(new URL('../', import.meta.url));
const GiB = 1024 ** 3;
const WAIT_LINE = /^waiting for disk: 1\.0 GiB free, a render needs at least 3\.0 GiB to start$/m;

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const qaRun = (t: {after: (fn: () => void) => void}, name: string, {missing, args, video = true, seconds, free = 1 * GiB}: {
  missing: boolean; args: string[]; video?: boolean;
  /** Every piece's loop, in place of the presets' own. */
  seconds?: number;
  /** The free disk the run starts on. */
  free?: number;
}) => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'qa-kit-wait-disk-'));
  const reviewDir = () => path.join(root, 'out', 'review', `${today()}-qa-${name}`);
  const reviewAtStart = reviewDir();
  const spawned: {child?: ChildProcess} = {};
  t.after(() => {
    // The whole group: a pack.ts that qa:kit spawned would otherwise outlive a failed test.
    const pid = spawned.child?.pid;
    if (pid !== undefined) try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ }
    rmSync(scratch, {recursive: true, force: true});
    rmSync(path.join(root, 'out', 'packs', name), {recursive: true, force: true});
    rmSync(path.join(root, 'out', '.scratch', 'packs', name), {recursive: true, force: true});
    for (const dir of new Set([reviewAtStart, reviewDir()])) rmSync(dir, {recursive: true, force: true});
  });
  // The legacy chatting scene of a sold pack, its four pieces as .webm.
  const loop = seconds === undefined ? {} : {durationSeconds: seconds};
  const manifest = {name, items: [
    {composition: 'HalloweenLoop', preset: 'halloween-midnight', formats: ['webm'], props: loop},
    {composition: 'BorderLoop', preset: 'border-halloween-midnight', sizes: ['webcam-16x9-lg'], formats: ['webm'], props: loop},
    {composition: 'ChatLoop', preset: 'chat-halloween-midnight', sizes: ['chat-standard'], formats: ['webm'], props: {ornaments: 'none', ...loop}, variant: 'plain'},
    {composition: 'BlockLoop', preset: 'block-halloween-midnight', sizes: ['lower-third'], formats: ['webm'], props: {ornaments: 'none', ...loop}, variant: 'plain'},
  ]};
  const manifestFile = path.join(scratch, `${name}.json`);
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const [scene] = planMockVideos(planPack(parsePackManifest(manifest), realPackDeps), ['mock-chatting']);
  const pieces = [scene!.base, ...scene!.layers.map((layer) => layer.file)];
  const writePiece = (relative: string) => {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), {recursive: true});
    writeFileSync(file, 'a piece a finished run left');
  };
  const missingPiece = missing ? pieces.at(-1)! : undefined;
  for (const piece of pieces) if (piece !== missingPiece) writePiece(piece);
  const freeFile = path.join(scratch, 'free');
  const setFree = (bytes: number) => writeFileSync(freeFile, String(bytes));
  setFree(free);
  const ffmpeg = path.join(scratch, 'ffmpeg');
  writeFileSync(ffmpeg, '#!/bin/sh\nfor last; do :; done\nprintf "a mockup" > "$last"\n');
  chmodSync(ffmpeg, 0o755);
  const slotDir = path.join(scratch, 'render-slot');
  const env: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: slotDir, FAKE_FREE_FILE: freeFile, FFMPEG_PATH: ffmpeg};
  // A slot this process held would be inherited: the child could not give it back.
  delete env[HELD_ENV];
  const running = spawn(process.execPath, [
    '--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'),
    'scripts/qa-kit.ts', manifestFile, ...(video ? ['--video', 'mock-chatting'] : []), ...args,
  ], {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true});
  spawned.child = running;
  let stdout = '';
  let stderr = '';
  running.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
  running.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const exited = new Promise<number | null>((resolve) => { running.on('exit', (code) => resolve(code)); });
  // Up to a minute: before its first line each script loads the catalog, slow under the full npm test.
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 1200 && !done(); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  };
  const lineSeen = async (pattern: RegExp) => {
    await until(() => pattern.test(stdout) || running.exitCode !== null);
    if (!pattern.test(stdout)) assert.fail(`no ${pattern} in the output.\nstdout: ${stdout}\nstderr: ${stderr}`);
  };
  /** How a run below the floor without the flag ends: its exit code, or 'waiting' if it waits instead. */
  const outcome = async () => {
    await until(() => running.exitCode !== null || /waiting for disk/.test(stdout));
    return /waiting for disk/.test(stdout) ? 'waiting' : await exited;
  };
  const mockup = () => path.join(reviewDir(), 'mock-chatting.mp4');
  return {setFree, slotDir, missingPiece, writePiece, lineSeen, outcome, exited, mockup, output: () => ({stdout, stderr})};
};

test('qa:kit --video without --wait-disk: render:pack stops on a missing piece below the floor, and so does qa:kit, with exit 1', async (t) => {
  const run = qaRun(t, 'bgc-qa-wait-disk-off-piece', {missing: true, args: []});
  assert.equal(await run.outcome(), 1, run.output().stdout);
  const {stdout, stderr} = run.output();
  // render:pack's own message, as on 2026-11-27 (`Not enough free disk in out/packs: 2.4 GiB free …`).
  assert.match(stderr, /Not enough free disk in .*: 1\.0 GiB free, and a render needs at least 3\.0 GiB to start\./);
  assert.match(stderr, /render:pack stopped on out\/packs\/bgc-qa-wait-disk-off-piece\/text-boxes\/bgc-qa-wait-disk-off-piece-lower-third-plain\.webm; nothing was composited\./);
  assert.doesNotMatch(stdout, /waiting for disk/);
  assert.equal(existsSync(run.mockup()), false);
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

test('qa:kit --video without --wait-disk: every piece there, below the mockups\' floor it exits 1 with the floor\'s message', async (t) => {
  const run = qaRun(t, 'bgc-qa-wait-disk-off-mock', {missing: false, args: []});
  assert.equal(await run.outcome(), 1, run.output().stdout);
  const {stdout, stderr} = run.output();
  assert.match(stderr, /^Not enough free disk in out\/review\/\d{4}-\d{2}-\d{2}-qa-bgc-qa-wait-disk-off-mock: 1\.0 GiB free, and a render needs at least 3\.0 GiB to start\. Free space \(npm run clean -- --apply\) and run again\.$/m);
  assert.doesNotMatch(stdout, /waiting for disk|✓/);
  assert.equal(existsSync(run.mockup()), false);
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

test('qa:kit --video --wait-disk: render:pack waits for space for a missing piece, then the mockups go on', async (t) => {
  const run = qaRun(t, 'bgc-qa-wait-disk-on-piece', {missing: true, args: ['--wait-disk']});
  await run.lineSeen(WAIT_LINE);
  // The piece a render would have written, so render:pack skips it once the disk is back.
  run.writePiece(run.missingPiece!);
  run.setFree(10 * GiB);
  assert.equal(await run.exited, 0, run.output().stderr);
  const {stdout} = run.output();
  assert.equal(stdout.split('\n').filter((line) => WAIT_LINE.test(line)).length, 1);
  assert.match(stdout, /\[1\/1\] out\/packs\/bgc-qa-wait-disk-on-piece\/text-boxes\/bgc-qa-wait-disk-on-piece-lower-third-plain\.webm: already exists, skipping\./);
  assert.match(stdout, /^✓ out\/review\/\d{4}-\d{2}-\d{2}-qa-bgc-qa-wait-disk-on-piece\/mock-chatting\.mp4$/m);
  assert.ok(existsSync(run.mockup()));
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

// A 70 s loop: the mockup and its listing cut take up to 1.1 GiB (8 MiB a second, twice), which 3.04 GiB free cannot
// spare while keeping 2 GiB, though it clears the 3 GiB start floor. The line names the estimate, not the start floor.
const ESTIMATE_WAIT_LINE = /^waiting for disk: 3\.0 GiB free, this job needs up to 1\.1 GiB and 2\.0 GiB must stay free$/m;

test('qa:kit --video --wait-disk: below the mockups\' floor it logs the wait once, leaves the slot free for it, and composites when space returns', async (t) => {
  const run = qaRun(t, 'bgc-qa-wait-disk-on-mock', {missing: false, args: ['--wait-disk'], seconds: 70, free: 3.04 * GiB});
  await run.lineSeen(ESTIMATE_WAIT_LINE);
  // What `npm run clean -- --apply` does, the way out of a full disk: it takes the slot, at once since the wait left it free.
  const slot = await acquireRenderSlot({dir: run.slotDir, command: 'npm run clean -- --apply', wait: false, repo: 'test', log: () => undefined});
  // Several polls go by: still one line.
  await new Promise((resolve) => setTimeout(resolve, 300));
  // The slot held here is what qa:kit asks for next: it queues, and composites once this one lets go.
  run.setFree(10 * GiB);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.doesNotMatch(run.output().stdout, /✓/, 'it composited without the slot');
  slot.release();
  assert.equal(await run.exited, 0, run.output().stderr);
  const {stdout} = run.output();
  assert.equal(stdout.split('\n').filter((line) => /waiting for disk/.test(line)).length, 1);
  assert.match(stdout, /^✓ out\/review\/\d{4}-\d{2}-\d{2}-qa-bgc-qa-wait-disk-on-mock\/mock-chatting\.mp4$/m);
  assert.match(stdout, /^✓ out\/review\/\d{4}-\d{2}-\d{2}-qa-bgc-qa-wait-disk-on-mock\/mock-chatting-listing\.mp4$/m);
  assert.ok(existsSync(run.mockup()));
  assert.equal(renderSlotHolder(run.slotDir), undefined);
});

test('qa:kit --wait-disk without --video is refused, pointing at --video', async (t) => {
  // --dry-run: were the flag let through, the stills would only write their job.json, never render.
  const run = qaRun(t, 'bgc-qa-wait-disk-stills', {missing: false, args: ['--wait-disk', '--dry-run'], video: false});
  assert.equal(await run.exited, 1, run.output().stdout);
  assert.match(run.output().stderr, /^--wait-disk waits for the disk floor before the --video mockups; the stills do not take it\. Pass --video, or drop --wait-disk\.$/m);
});
