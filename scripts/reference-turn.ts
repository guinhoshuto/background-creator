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
/** A request lasts up to 120 s, and others may be ahead: past this, whoever has the turn is stuck, as a suspended process is. */
const TURN_LIMITS = {noticeMs: 5_000, limitMs: 10 * 60_000};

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

/** Every part is asked for: with only the time zone, sv-SE drops the zero of 09:05. */
const LOCAL_TIME: Intl.DateTimeFormatOptions = {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
};

/** The service refuses this machine until `until` (ISO): the request was not sent, or was the one that got the 429. */
export class BlockedError extends Error {
  readonly until: string;
  constructor(service: Source, end: number) {
    // sv-SE writes the date as ISO does, in local time.
    super(`${NAMES[service]} refuses this machine until ${new Date(end).toLocaleString('sv-SE', LOCAL_TIME)}; no search or fetch asks it before that.`);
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
  // An HTTP date starts with the day of the week; Date also reads "3600.5", as the year 3600.
  const end = /^\d+$/.test(text) ? Date.now() + Number(text) * 1000 : /^[A-Z][a-z]+, /.test(text) ? Date.parse(text) : NaN;
  return Number.isNaN(new Date(end).getTime()) ? null : end;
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

/** A full disk must not take the place of the service's answer: what could not be kept is said, and the run goes on. */
const keep = (what: string, write: () => void) => {
  try {
    write();
  } catch (error) {
    console.error(`Could not keep ${what} for the other sessions: ${(error as Error).message}`);
  }
};

/** Waits for the turn and returns its open file; closing it gives the turn back. */
const takeTurn = async (dir: string, {noticeMs, limitMs}: typeof TURN_LIMITS): Promise<number> => {
  // Elsewhere the bit means nothing, and the file would open without locking.
  if (process.platform !== 'darwin') throw new Error('npm run reference takes its turn with a macOS file lock (O_EXLOCK): run it on macOS.');
  mkdirSync(dir, {recursive: true});
  const file = path.join(dir, 'turn.lock');
  let noticed = false;
  for (const started = Date.now(); ; await sleep(POLL_MS)) {
    try {
      return openSync(file, constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK | O_EXLOCK, 0o644);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
    }
    const waited = Date.now() - started;
    if (waited >= limitMs) throw new Error(`No turn to ask in ${Math.round(limitMs / 60_000)} min: another npm run reference is stuck. lsof ${file} names it.`);
    if (waited >= noticeMs && !noticed) {
      noticed = true;
      console.error('Waiting for the request of another session to end.');
    }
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
export const inTurn = (http: Http, dir = cacheDir(), limits = TURN_LIMITS): Http => {
  const request = async <T>(url: string, send: () => Promise<T>): Promise<T> => {
    const service = SERVICES.get(new URL(url).hostname);
    const turn = await takeTurn(dir, limits);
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
        keep('the block', () => writeBlock(dir, service, blocked));
        throw new BlockedError(service, blocked);
      } finally {
        keep('the time of this request', () => recordRequest(turn));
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
