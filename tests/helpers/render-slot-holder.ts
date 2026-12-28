// Child process for tests/render-slot.test.ts. Takes the render slot in RENDER_SLOT_DIR, prints
// "held" (or "inherited" under a parent's slot), keeps it for argv[2] ms ("forever" waits for a
// signal, or for the end of the process that started it), then prints "releasing at <Date.now()>",
// releases it and prints "released". argv[3] is how long it may wait for the slot.
import {acquireRenderSlot} from '../../scripts/render-slot';
import {endWithParent} from './end-with-parent';

const main = async () => {
  const [hold = '0', waitLimit = '3000'] = process.argv.slice(2);
  const slot = await acquireRenderSlot({command: 'render-slot test holder', pollMs: 50, waitLimitMs: Number(waitLimit), log: () => {}});
  console.log(slot.inherited ? 'inherited' : 'held');
  if (hold === 'forever') { endWithParent(); setInterval(() => {}, 1000); return; }
  setTimeout(() => { console.log(`releasing at ${Date.now()}`); slot.release(); console.log('released'); }, Number(hold));
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
