// The one disk floor every render shares (stills, render:*, render:pack, validate:exports, zip:pack). This Mac has
// little disk to spare and a full disk once took it down mid-render, so every job checks here.
import {existsSync, statfsSync} from 'node:fs';
import path from 'node:path';

/** No job starts with less free disk than this. */
export const START_MIN_FREE_BYTES = 3 * 1024 ** 3;
/** A job never leaves less than this: once its estimated output is written, and between the files of a long render. */
export const RUN_MIN_FREE_BYTES = 2 * 1024 ** 3;

/**
 * What a render keeps on disk per pixel of every frame before it encodes. Video formats render all
 * their frames as PNG first: renderMedia with disallowParallelEncoding (scripts/export.ts) keeps
 * them in $TMPDIR/react-motion-render*, and a GIF keeps them in its scratch folder; both are gone
 * once the file is written. Measured on 2026-10-05 on 1920×1080, 720 frames: an opaque mp4
 * (HalloweenLoop, midnight) kept 1.31 GiB, 0.94 B per pixel-frame; a WebM with alpha (BorderLoop,
 * fullscreen, mostly transparent) kept 154 MiB, 0.11 B. Content sets the weight, so the floor
 * takes the opaque case, rounded up.
 */
export const FRAME_BYTES_PER_PIXEL = 1;

/** The frames a render keeps before encoding: width × height × frames × bytes per pixel (a still keeps one). */
export const frameScratchBytes = ({format, canvas, frames}: {format: string; canvas: {width: number; height: number}; frames: number}) =>
  canvas.width * canvas.height * (format === 'png' ? 1 : frames) * FRAME_BYTES_PER_PIXEL;

/** The way out for a render refused for disk: `npm run clean` lists the space that comes back by itself. */
export const FREE_SPACE_HINT = 'Free space (npm run clean -- --apply) and run again.';

/** Sizes as people read them in messages; the math is in binary units, so the label says GiB. */
export const gibibytes = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;

/** The nearest existing directory: statfs needs a real path, and out/ folders may not exist yet. */
export const existingAncestor = (directory: string): string =>
  (existsSync(directory) || path.dirname(directory) === directory ? directory : existingAncestor(path.dirname(directory)));

/** Free bytes on the disk that holds `directory` (or would hold it, once created). */
export const freeBytes = (directory: string) => {
  const stats = statfsSync(existingAncestor(directory));
  return Number(stats.bavail) * Number(stats.bsize);
};

/** `--wait-disk` (render:pack, validate:exports, qa:kit --video): how often a wait reads the disk again. */
export const DISK_WAIT_POLL_MS = 5 * 60 * 1000;
/** `--wait-disk` (render:pack, validate:exports, qa:kit --video): how long one wait lasts before the run fails as it does without the flag. */
export const DISK_WAIT_LIMIT_MS = 6 * 60 * 60 * 1000;

/**
 * Before a job starts: at least START free and, when the job knows how much it writes, at least RUN
 * left after that. `then` tells how to get out (free space, resume).
 */
export const assertCanStart = ({free, estimate = 0, where, then}: {free: number; estimate?: number; where: string; then: string}) => {
  if (free < START_MIN_FREE_BYTES) {
    throw new Error(`Not enough free disk in ${where}: ${gibibytes(free)} free, and a render needs at least ${gibibytes(START_MIN_FREE_BYTES)} to start. ${then}`);
  }
  if (free - estimate < RUN_MIN_FREE_BYTES) {
    throw new Error(`Not enough free disk in ${where}: ${gibibytes(free)} free, this job needs up to ${gibibytes(estimate)} and ${gibibytes(RUN_MIN_FREE_BYTES)} must stay free. ${then}`);
  }
};

/**
 * Between the files of a long render: stop below RUN, or when the next file's estimate would leave
 * less than RUN, with `then` saying how to resume.
 */
export const assertCanGoOn = ({free, estimate = 0, where, then}: {free: number; estimate?: number; where: string; then: string}) => {
  if (free < RUN_MIN_FREE_BYTES) {
    throw new Error(`Not enough free disk in ${where}: ${gibibytes(free)} free, below the ${gibibytes(RUN_MIN_FREE_BYTES)} a running render keeps. ${then}`);
  }
  if (free - estimate < RUN_MIN_FREE_BYTES) {
    throw new Error(`Not enough free disk in ${where}: ${gibibytes(free)} free, the next file needs up to ${gibibytes(estimate)} and ${gibibytes(RUN_MIN_FREE_BYTES)} must stay free. ${then}`);
  }
};

/** What a wait for the disk floor needs from its run; injected, so the tests never sleep. */
export type DiskWait = {
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /**
   * Runs `wait` holding nothing: gives the render slot back, and takes it again in its queue once `wait` has
   * returned. A `wait` that throws leaves the slot given back.
   */
  withoutSlot: (wait: () => Promise<void>) => Promise<void>;
};

/** The clock of a real wait, read at each call: tests/helpers/fake-disk.ts shortens it under the real scripts. */
export const realWaitClock: Pick<DiskWait, 'sleep' | 'now'> = {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

/**
 * What a wait for assertCanStart's floor logs, once per wait. With the job's estimate (qa:kit --video), the part of
 * the floor that holds it back: the start floor, or the estimate that would leave less than RUN_MIN_FREE_BYTES.
 */
export const startWaitingLine = (free: number, estimate = 0) => (free >= START_MIN_FREE_BYTES && free - estimate < RUN_MIN_FREE_BYTES
  ? `waiting for disk: ${gibibytes(free)} free, this job needs up to ${gibibytes(estimate)} and ${gibibytes(RUN_MIN_FREE_BYTES)} must stay free`
  : `waiting for disk: ${gibibytes(free)} free, a render needs at least ${gibibytes(START_MIN_FREE_BYTES)} to start`);

/**
 * Returns once `assertFloor` (assertCanStart or assertCanGoOn, with its estimate) passes. Below the floor it says
 * so once, however long this wait lasts, and reads the disk again every DISK_WAIT_POLL_MS without the render slot:
 * `npm run clean -- --apply`, the way out of a full disk, waits for the slot, and would wait behind a render that
 * cannot go on, as every other render would. With the slot back the floor is read again, in the same wait,
 * because another render may have written while this one queued. Past DISK_WAIT_LIMIT_MS, `assertFloor` throws what
 * a run without the wait throws.
 */
export const waitForFloor = async ({assertFloor, waitingLine, freeBytes: readFree, log, diskWait}: {
  assertFloor: (free: number) => void;
  waitingLine: (free: number) => string;
  freeBytes: () => Promise<number>;
  log: (message: string) => void;
  diskWait: DiskWait;
}) => {
  const holds = (free: number) => {
    try {
      assertFloor(free);
      return true;
    } catch {
      return false;
    }
  };
  let free = await readFree();
  if (holds(free)) return;
  log(waitingLine(free));
  const deadline = diskWait.now() + DISK_WAIT_LIMIT_MS;
  do {
    await diskWait.withoutSlot(async () => {
      do {
        await diskWait.sleep(DISK_WAIT_POLL_MS);
        free = await readFree();
        if (diskWait.now() >= deadline) assertFloor(free);
      } while (!holds(free));
    });
    free = await readFree();
  } while (!holds(free));
};
