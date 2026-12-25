import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {freeBytes} from './disk';
import {exportAsset, projectRoot} from './export';
import {runToEnd} from './process';
import {runRender} from './render-args';
import {acquireRenderSlot, currentCommand} from './render-slot';
import {ownBrowsersFirst} from './render-turn';

runToEnd(() => runRender(process.argv.slice(2), {
  defaultOutDirectory: path.join(projectRoot, 'out'),
  effects: {
    readProps: async (file) => JSON.parse(await readFile(file, 'utf8')) as unknown,
    freeBytes,
    exportAsset,
    // --help and --list never get here; a real export waits for the machine-wide render slot, and its Chrome dies
    // before the slot goes, on an error too.
    withRenderSlot: async (task) => {
      const slot = ownBrowsersFirst(await acquireRenderSlot({command: currentCommand()}));
      try {
        await task();
      } finally {
        slot.release();
      }
    },
    log: (message) => console.log(message),
  },
}));
