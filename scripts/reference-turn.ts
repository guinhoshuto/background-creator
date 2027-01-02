// What `npm run reference` shares between sessions (#56, BGC-35): one request at a time on this machine, and until when a
// service refuses it. On 2027-01-02 Openverse answered a 429 with a retry-after of 21.5 hours; the session that got it
// kept that to itself, and a minute later another one asked again and got the same answer.
import {closeSync, constants, ftruncateSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync, writeSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import type {Http, Source} from './reference-plan';

/** Between two requests, as the case did by hand; the APIs ask for serial requests. */
export const PAUSE_MS = 1000;
const POLL_MS = 100;

/**
 * open(2)'s O_EXLOCK on macOS, which fs.constants does not list: the kernel holds the lock for the open file and drops it
 * when the process ends, kill -9 included, so there is no pid to check and no stale lock to clear.
 */
const O_EXLOCK = 0x20;

/** REFERENCE_CACHE_DIR is for the tests. */
const cacheDir = () => process.env.REFERENCE_CACHE_DIR || path.join(os.homedir(), '.cache', 'reference');

/** An answer outside 2xx. */
export class HttpError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter: string | null) { super(message); }
}

const NAMES: Record<Source, string> = {commons: 'Commons', openverse: 'Openverse'};

/** The service refuses this machine until `until` (ISO): the request was not sent, or was the one that got the 429. */
export class BlockedError extends Error {
  readonly until: string;
  constructor(service: Source, end: number) {
    // sv-SE writes the date as ISO does, in local time.
    super(`${NAMES[service]} refuses this machine until ${new Date(end).toLocaleString('sv-SE', {timeZoneName: 'short'})}; no search or fetch asks it before that.`);
    this.until = new Date(end).toISOString();
  }
}

/** Whose block a 429 is. An Openverse result downloads from the site that hosts it, which is neither service. */
const SERVICES = new Map<string, Source>([
  ['commons.wikimedia.org', 'commons'],
  ['upload.wikimedia.org', 'commons'],
  ['api.openverse.org', 'openverse'],
]);

/** When a retry-after ends, from its seconds or its HTTP date; null when it says neither. */
const blockEnd = (retryAfter: string | null): number | null => {
  const text = retryAfter?.trim() ?? '';
  const end = new Date(/^\d+$/.test(text) ? Date.now() + Number(text) * 1000 : text).getTime();
  return Number.isNaN(end) ? null : end;
};

const blocksFile = (dir: string) => path.join(dir, 'blocks.json');

/** The end of each service's block, in ISO. A file that is missing or unreadable blocks nothing. */
const readBlocks = (dir: string): Partial<Record<Source, string>> => {
  try {
    return (JSON.parse(readFileSync(blocksFile(dir), 'utf8')) as Partial<Record<Source, string>> | null) ?? {};
  } catch {
    return {};
  }
};

/** Only with the turn in hand, so two processes never write at once. */
const writeBlock = (dir: string, service: Source, end: number) => {
  const draft = `${blocksFile(dir)}.tmp`;
  writeFileSync(draft, `${JSON.stringify({...readBlocks(dir), [service]: new Date(end).toISOString()})}\n`);
  renameSync(draft, blocksFile(dir));
};

/** Waits for the turn and returns its open file; closing it gives the turn back. */
const takeTurn = async (dir: string): Promise<number> => {
  // Elsewhere the bit means nothing, and the file would open without locking.
  if (process.platform !== 'darwin') throw new Error('npm run reference takes its turn with a macOS file lock (O_EXLOCK): run it on macOS.');
  mkdirSync(dir, {recursive: true});
  for (;;) {
    try {
      return openSync(path.join(dir, 'turn.lock'), constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK | O_EXLOCK, 0o644);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
    }
    await sleep(POLL_MS);
  }
};

/** What is left of PAUSE_MS since the last request of any process, which turn.lock holds; a clock set back never waits longer. */
const pauseLeft = (turn: number) => {
  const last = Number(readFileSync(turn, 'utf8')) || 0;
  return Math.min(PAUSE_MS, Math.max(0, last + PAUSE_MS - Date.now()));
};

const recordRequest = (turn: number) => {
  ftruncateSync(turn);
  writeSync(turn, String(Date.now()), 0);
};

/**
 * `http` with each request at its turn among every process of this machine. A 429 with a retry-after from a service is
 * remembered, and until it ends that service gets no request from anyone: both throw BlockedError. The turn is held for one
 * request, never for a whole run, so two sessions alternate.
 */
export const inTurn = (http: Http, dir = cacheDir()): Http => {
  const request = async <T>(url: string, send: () => Promise<T>): Promise<T> => {
    const service = SERVICES.get(new URL(url).hostname);
    const turn = await takeTurn(dir);
    try {
      // Read with the turn in hand: whoever had it may have got the 429.
      const end = service ? Date.parse(readBlocks(dir)[service] ?? '') : NaN;
      if (service && end > Date.now()) throw new BlockedError(service, end);
      await sleep(pauseLeft(turn));
      try {
        return await send();
      } catch (error) {
        const blocked = error instanceof HttpError && error.status === 429 ? blockEnd(error.retryAfter) : null;
        if (!service || blocked === null) throw error;
        writeBlock(dir, service, blocked);
        throw new BlockedError(service, blocked);
      } finally {
        recordRequest(turn);
      }
    } finally {
      closeSync(turn);
    }
  };
  return {
    getJson: (url) => request(url, () => http.getJson(url)),
    getBytes: (url) => request(url, () => http.getBytes(url)),
  };
};
