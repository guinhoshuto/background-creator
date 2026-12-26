import {access, readFile} from 'node:fs/promises';
import {freeBytes} from './disk';
import {createBundle, exportAsset, projectRoot} from './export';
import {runToEnd} from './process';
import {runProof} from './proof-list';
import {acquireRenderSlot, currentCommand} from './render-slot';
import {ownBrowsersFirst} from './render-turn';
import {localDate} from './stills-job';

runToEnd(() => runProof(process.argv.slice(2), {
  projectRoot,
  today: localDate(),
  effects: {
    readJson: async (file) => JSON.parse(await readFile(file, 'utf8')) as unknown,
    exists: (file) => access(file).then(() => true, () => false),
    freeBytes,
    // --help, --dry-run and a refused list never get here: only a list that will render queues, once. Its Chrome dies before
    // the slot goes, on an error too.
    withRenderSlot: async (task) => {
      const slot = ownBrowsersFirst(await acquireRenderSlot({command: currentCommand()}));
      try {
        return await task();
      } finally {
        slot.release();
      }
    },
    createBundle,
    exportAsset,
    now: () => Date.now(),
    log: (message) => console.log(message),
  },
}));
