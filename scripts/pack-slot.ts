// The render slot of `render:pack` (BGC-47). The pack waits and holds as a waiter that cedes (render-slot.ts,
// "Turns"): between two files it gives the slot back when a product job waits for it, and takes it again in its
// first place, ahead of the chains that cede and came later. The file being rendered is never cut short. On
// 2026-11-29 a pack that held the slot for its whole run kept it from 13:37 until after 22:00, and four product jobs
// of other sessions gave up after 240 minutes in its queue. No side effects on import.
//
// Ceding has a limit (issue #41): on 2026-12-22 and 2026-12-23 product jobs kept coming, six packs gave way 1,053
// times and took the slot 28 times, and three never took it. A pack that has waited PACK_CEDE_LIMIT_MS for the slot
// stops ceding: its ticket, in the same place, goes ahead of the product jobs that came after it, for one window of
// PACK_WINDOW_MS and at least one file. Then it cedes again, and the next wait counts from zero.
import type {parseArgs} from 'node:util';
import {RenderSlotError, acquireRenderSlot, currentCommand, renderSlotQueue, slotDir, slotHistory, type QueueTicket, type SlotHandle} from './render-slot';
import {ownBrowsersFirst} from './render-turn';

/** How long a pack waits for the slot, ceding to every product job, before its ticket stops ceding. */
export const PACK_CEDE_LIMIT_MS = 30 * 60_000;
/** How long the hold of a ticket that stopped ceding keeps the slot from a waiting product job; no file starts after it. */
export const PACK_WINDOW_MS = 5 * 60_000;
/** How long one wait for the slot lasts, ceding or not, before the queue gives up: render-slot.ts's own limit. */
export const PACK_WAIT_LIMIT_MS = 4 * 60 * 60_000;
/** The exit code of a run whose queue gave up, as in `render-slot run` and `npm run mutate`; a render error exits 1. */
export const EXIT_QUEUE_GAVE_UP = 75 as const;

export type PackSlotOptions = {
  command?: string;
  dir?: string;
  log?: (message: string) => void;
  pollMs?: number;
  /** `--since`: when the pack's first attempt came, in ms since the epoch. Its place in the queue, and where its wait counts from. */
  since?: number;
  cedeLimitMs?: number;
  windowMs?: number;
  waitLimitMs?: number;
};

export type PackSlot = {
  /**
   * Between two files: when a product job waits in the queue, gives the slot back and takes it again in the pack's
   * place. Resolves true only when it really gave the slot back (the bundle may have changed meanwhile). In the window
   * of a ticket that stopped ceding it keeps the slot. Under a parent's slot (`render-slot run`) it can give nothing
   * back, and does nothing. `wrote`: the file just handled was rendered or copied, not skipped.
   */
  giveWay: (wrote: boolean) => Promise<boolean>;
  /** DiskWait.withoutSlot: runs `wait` holding nothing, then takes the slot again; a `wait` that throws leaves it given back. */
  withoutSlot: (wait: () => Promise<void>) => Promise<void>;
  release: () => void;
};

/** The first product ticket in the queue: one of this protocol (`fila` set) that does not cede. */
export const productWaiting = (tickets: readonly QueueTicket[]) => tickets.find((ticket) => !ticket.cede && ticket.fila !== null);

/** The wait for the slot reached its limit: nothing failed, and the same command can run again. */
export const queueGaveUp = (error: unknown): error is RenderSlotError => error instanceof RenderSlotError && error.code === 'RENDER_SLOT_TIMEOUT';

export const packExitCode = (error: unknown) => (queueGaveUp(error) ? EXIT_QUEUE_GAVE_UP : 1);

/** `--since`: an ISO date and time, not in the future, in ms since the epoch. */
export const parseSince = (text: string, now = Date.now()) => {
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) ? Date.parse(text) : NaN;
  if (Number.isNaN(at)) throw new Error(`--since takes the ISO date and time of the first attempt, like ${new Date(now).toISOString()}, not "${text}".`);
  if (at > now) throw new Error(`--since ${text} is in the future; it takes when the first attempt started.`);
  return at;
};

const shellWord = (word: string) => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

type PackTokens = ReturnType<typeof parseArgs<{tokens: true; strict: false}>>['tokens'];

/** Keep the full argv (currentCommand truncates it), with one --since before any option terminator. */
export const packResumeCommand = (args: readonly string[], tokens: Readonly<PackTokens>, since: number) => {
  const words = [...args];
  const end = tokens.find((token) => token.kind === 'option-terminator')?.index ?? args.length;
  words.splice(end, 0, '--since', new Date(since).toISOString());
  // Work backwards so removing --since or --since=... never shifts the next index.
  for (const token of [...tokens].reverse()) {
    if (token.kind === 'option' && token.name === 'since') words.splice(token.index, token.inlineValue ? 1 : 2);
  }
  return `npm run render:pack -- ${words.map(shellWord).join(' ')}`;
};

const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;

export const takePackSlot = async (options: PackSlotOptions = {}): Promise<PackSlot> => {
  const dir = options.dir ?? slotDir();
  const log = options.log ?? ((message: string) => console.log(message));
  const cedeLimitMs = options.cedeLimitMs ?? PACK_CEDE_LIMIT_MS;
  const windowMs = options.windowMs ?? PACK_WINDOW_MS;
  const waitLimitMs = options.waitLimitMs ?? PACK_WAIT_LIMIT_MS;
  const started = Date.now();
  // The pack's place in the queue, kept for the whole run: each take after giving way comes back to it.
  const since = options.since ?? started;
  // The wait for the slot since the pack last wrote a file: a hold that wrote none (a disk wait, files already on
  // disk) does not start the count again.
  let waitedMs = started - since;
  let wrote = false;
  /** Until when this hold keeps the slot from a product job; null in a hold that cedes. */
  let windowEnd: number | null = null;

  // The product jobs this run gave way to: the ones seen between two files, and the ones its ticket let pass in the
  // queue, which only the slot's history tells.
  const products = new Set<number>();
  const gaveWayTo = () => {
    for (const event of slotHistory(dir, started)) {
      if (event.evento === 'cede' && event.pid === process.pid && event.a !== undefined) products.add(event.a.pid);
    }
    return `gave way to ${products.size} product ${products.size === 1 ? 'job' : 'jobs'}`;
  };

  const take = async (): Promise<SlotHandle> => {
    const from = Date.now();
    const before = wrote ? 0 : waitedMs;
    const waited = () => before + Date.now() - from;
    const acquire = (cede: boolean, limitMs: number) => acquireRenderSlot({
      command: options.command ?? currentCommand(), dir, log, cede, since, waitLimitMs: limitMs,
      ...(options.pollMs === undefined ? {} : {pollMs: options.pollMs}),
    });
    let handle: SlotHandle | null = null;
    // A ticket cedes or not for its whole wait, so the wait has two parts: one that cedes, up to the limit, and one
    // that does not, in the same place, for what is left of the wait.
    if (before < cedeLimitMs) {
      try {
        handle = await acquire(true, cedeLimitMs - before);
      } catch (error) {
        if (!queueGaveUp(error)) throw error;
      }
    }
    const ceded = handle !== null;
    if (handle === null) {
      log(`render slot: this pack has waited ${minutes(waited())} for it and ${gaveWayTo()}; its ticket stops ceding for one window (${minutes(windowMs)}, at least one file).`);
      try {
        handle = await acquire(false, Math.max(0, waitLimitMs - (Date.now() - from)));
      } catch (error) {
        if (!queueGaveUp(error)) throw error;
        throw new RenderSlotError(error.code, error.detail, `${error.hint} This pack waited ${minutes(waited())} for the slot and ${gaveWayTo()}; run it again with --since ${new Date(since).toISOString()} to keep its place.`);
      }
    }
    waitedMs = waited();
    wrote = false;
    windowEnd = ceded ? null : Date.now() + windowMs;
    if (!ceded || products.size > 0 || waitedMs >= 60_000) {
      log(`render slot: taken after ${minutes(waitedMs)} of waiting; this pack ${gaveWayTo()}.`);
    }
    // Every release of the pack goes through this handle: no Chrome a file left open outlives the hold it was opened in,
    // beside the next job's (issue #40).
    return ownBrowsersFirst(handle, {log});
  };

  let slot = await take();
  return {
    giveWay: async (wroteFile) => {
      if (slot.inherited) return false;
      wrote ||= wroteFile;
      if (windowEnd !== null && (!wrote || Date.now() < windowEnd)) return false;
      const product = productWaiting(renderSlotQueue(dir));
      if (product === undefined) return false;
      products.add(product.pid);
      log(`render slot: a product job waits for it (pid ${product.pid}, ${product.repo}: ${product.command}); giving it back between files, then taking it again in this pack's place. This pack ${gaveWayTo()}.`);
      slot.release();
      slot = await take();
      return true;
    },
    withoutSlot: async (wait) => {
      slot.release();
      await wait();
      slot = await take();
    },
    release: () => { slot.release(); },
  };
};
