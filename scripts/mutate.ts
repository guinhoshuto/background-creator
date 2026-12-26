// npm run mutate -- <file> --from <old> --to <new> --test <test-file>, or -- --plan <mutations.json>: proves a test catches a change.
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {CopyError, inLightTurn, isLight} from './light-queue';
import {BaselineError, MUTATE_HELP, checkPlan, failure, mutate, parseArgs, readPlan, restoreNow} from './mutate-run';
import {CEDE_LIMIT_MS, HELD_ENV, withRenderSlot} from './render-slot';

const main = async () => {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log(MUTATE_HELP);
      return;
    }
    const mutations = options.planPath ? await readPlan(options.planPath) : options.mutations!;
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
      process.once(signal, () => {
        restoreNow();
        // The file is back; the slot, its queue and the copy of a light plan go in their 'exit' handlers.
        process.exit(128 + os.constants.signals[signal]);
      });
    }
    const root = fileURLToPath(new URL('../', import.meta.url));
    const run = {root, allowLiveCheckout: options.allowLiveCheckout, timeoutMs: options.timeoutMs};
    // A plan that fails its checks answers at once, without a turn in the queue.
    const {checked} = await checkPlan(mutations, run);
    // A plan whose tests open no Chrome, render nothing and call no ffmpeg is judged in a copy, out of the render slot's
    // queue (scripts/light-queue.ts). With the slot already in hand it has nothing to wait for.
    const tests = checked.map(({test}) => test);
    const light = process.env[HELD_ENV] === undefined && isLight(tests, root);
    const inCheckoutCopy = () => inLightTurn(root, tests, (copy) => mutate(checked, {...run, root: copy, allowLiveCheckout: true, allowSkips: false})).catch((error: unknown) => {
      if (!(error instanceof BaselineError || error instanceof CopyError)) throw error;
      console.log(`${error.message}\nThe copy cannot judge this plan: it goes to the checkout, in the render slot's queue.`);
      return undefined;
    });
    // Every other plan waits in the render slot's queue, where a product render goes ahead of it for up to 90 min (the
    // owner's decision of 2026-12-26). mutate checks again and reads the files with the slot in hand: the wait can last
    // hours, and restoring bytes read before it would drop an edit made during it, the loss this tool exists to prevent
    // (BGC-27).
    const {code, results} = (light ? await inCheckoutCopy() : undefined)
      ?? await withRenderSlot(() => mutate(mutations, run), {cede: true, cedeLimitMs: CEDE_LIMIT_MS});
    console.log(`${results.filter((result) => result.killed).length} of ${results.length} mutation(s) killed.`);
    process.exitCode = code;
  } catch (error) {
    const {code, message} = failure(error);
    console.error(message);
    process.exitCode = code;
  }
};

void main();
