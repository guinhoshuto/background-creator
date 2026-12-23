import {access, readFile} from 'node:fs/promises';
import {freeBytes} from './disk';
import {createBundle, exportAsset, projectRoot} from './export';
import {runProof} from './proof-list';
import {withRenderSlot} from './render-slot';
import {localDate} from './stills-job';

runProof(process.argv.slice(2), {
  projectRoot,
  today: localDate(),
  effects: {
    readJson: async (file) => JSON.parse(await readFile(file, 'utf8')) as unknown,
    exists: (file) => access(file).then(() => true, () => false),
    freeBytes,
    // --help, --dry-run and a refused list never get here: only a list that will render queues, once.
    withRenderSlot: (task) => withRenderSlot(task),
    createBundle,
    exportAsset,
    now: () => Date.now(),
    log: (message) => console.log(message),
  },
}).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
