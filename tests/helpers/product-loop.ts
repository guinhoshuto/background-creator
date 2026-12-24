// Child process for tests/pack-give-way.test.ts, which runs two of them: product jobs that come back each time the slot
// is free. Each takes the render slot in RENDER_SLOT_DIR, appends "product" to the file argv[2] names, holds it until
// the other one waits in the queue, gives it back and joins the queue again, until it is killed. So the slot is never
// free without a product job waiting for it, however slow the machine: with one process alone, the pack could take the
// slot in the instant between its release and its next ticket.
import {appendFileSync} from 'node:fs';
import {acquireRenderSlot, renderSlotQueue} from '../../scripts/render-slot';

const COMMAND = 'product loop';

const main = async () => {
  const log = process.argv[2]!;
  for (;;) {
    const slot = await acquireRenderSlot({command: COMMAND, pollMs: 20, log: () => {}});
    appendFileSync(log, 'product\n');
    while (!renderSlotQueue().some((ticket) => ticket.command === COMMAND)) await new Promise((resolve) => setTimeout(resolve, 10));
    slot.release();
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
