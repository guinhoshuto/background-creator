import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {freeBytes} from './disk';
import {exportAsset, projectRoot} from './export';
import {runRender} from './render-args';
import {acquireRenderSlot, currentCommand} from './render-slot';
import {releaseAfterOwnBrowsers} from './render-turn';

runRender(process.argv.slice(2), {
  defaultOutDirectory: path.join(projectRoot, 'out'),
  effects: {
    readProps: async (file) => JSON.parse(await readFile(file, 'utf8')) as unknown,
    freeBytes,
    exportAsset,
    // --help and --list never get here; a real export waits for the machine-wide render slot, and its Chrome dies
    // before the slot goes, on an error too.
    withRenderSlot: async (task) => {
      const release = releaseAfterOwnBrowsers(await acquireRenderSlot({command: currentCommand()}));
      try {
        await task();
      } finally {
        release();
      }
    },
    log: (message) => console.log(message),
  },
}).then(() => 0, (error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  return 1;
}).then((code) => {
  // Ends here whatever Remotion left open: on 2026-12-21 a finished render stayed alive for 14 minutes with its Chrome,
  // and the machine check held every other render back for it (issue #37).
  process.exit(code);
});
