// Child process for tests/pack-give-way.test.ts: a product job that comes back each time the slot is free. It takes the
// render slot in RENDER_SLOT_DIR, appends "product" to the file argv[2] names, holds it for 30 ms, gives it back and
// joins the queue again at once, until it is killed.
import {appendFileSync} from 'node:fs';
import {acquireRenderSlot} from '../../scripts/render-slot';

const main = async () => {
  const log = process.argv[2]!;
  for (;;) {
    const slot = await acquireRenderSlot({command: 'product loop', pollMs: 20, log: () => {}});
    appendFileSync(log, 'product\n');
    await new Promise((resolve) => setTimeout(resolve, 30));
    slot.release();
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
