// The render slot of `render:pack` (BGC-47). The pack waits and holds as a waiter that cedes (render-slot.ts,
// "Turns"): between two files it gives the slot back when a product job waits for it, and takes it again in its
// first place, ahead of the chains that cede and came later. The file being rendered is never cut short. On
// 2026-11-29 a pack that held the slot for its whole run kept it from 13:37 until after 22:00, and four product jobs
// of other sessions gave up after 240 minutes in its queue. No side effects on import.
import {acquireRenderSlot, currentCommand, renderSlotQueue, slotDir, type QueueTicket, type SlotHandle} from './render-slot';

export type PackSlotOptions = {
  command?: string;
  dir?: string;
  log?: (message: string) => void;
  pollMs?: number;
};

export type PackSlot = {
  /**
   * Between two files: when a product job waits in the queue, gives the slot back and takes it again in the pack's
   * place. Resolves true only when it really gave the slot back (the bundle may have changed meanwhile). Under a
   * parent's slot (`render-slot run`) it can give nothing back, and does nothing.
   */
  giveWay: () => Promise<boolean>;
  /** DiskWait.withoutSlot: runs `wait` holding nothing, then takes the slot again; a `wait` that throws leaves it given back. */
  withoutSlot: (wait: () => Promise<void>) => Promise<void>;
  release: () => void;
};

/** The first product ticket in the queue: one of this protocol (`fila` set) that does not cede. */
export const productWaiting = (tickets: readonly QueueTicket[]) => tickets.find((ticket) => !ticket.cede && ticket.fila !== null);

export const takePackSlot = async (options: PackSlotOptions = {}): Promise<PackSlot> => {
  const dir = options.dir ?? slotDir();
  const log = options.log ?? ((message: string) => console.log(message));
  // The pack's place in the queue, kept for the whole run: each take after giving way comes back to it.
  const since = Date.now();
  const take = () => acquireRenderSlot({
    command: options.command ?? currentCommand(), dir, log, cede: true, since,
    ...(options.pollMs === undefined ? {} : {pollMs: options.pollMs}),
  });
  let slot: SlotHandle = await take();
  return {
    giveWay: async () => {
      if (slot.inherited) return false;
      const product = productWaiting(renderSlotQueue(dir));
      if (product === undefined) return false;
      log(`render slot: a product job waits for it (pid ${product.pid}, ${product.repo}: ${product.command}); giving it back between files, then taking it again in this pack's place.`);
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
