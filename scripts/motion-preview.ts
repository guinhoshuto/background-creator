import {execFile} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {freeBytes} from './disk';
import {runMotionPreview} from './motion-preview-run';
import {ffmpegPath, runProcess, runToEnd} from './process';
import {localDate} from './stills-job';

// Nothing here imports Remotion's renderer: the preview must never start Chrome nor wait for the render slot.
const projectRoot = fileURLToPath(new URL('../', import.meta.url));

/** Quick Look's thumbnails, one process. It may exit 0 without drawing a page, so the caller looks for each file. */
const quickLook = (pages: readonly string[], {side, timeoutMs}: {side: number; timeoutMs: number}) => new Promise<void>((resolve, reject) => {
  const child = execFile('/usr/bin/qlmanage', ['-t', '-s', String(side), '-o', path.dirname(pages[0]!), ...pages],
    {timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024},
    (error) => {
      process.off('exit', stop);
      if (error?.code === 'ENOENT') reject(new Error('qlmanage is missing: the preview needs macOS. Use npm run render:proof.'));
      else resolve();
    });
  // An interrupted preview takes its pages away, and qlmanage hangs for good on a page that is gone.
  const stop = () => child.kill('SIGKILL');
  process.once('exit', stop);
});

runToEnd(() => runMotionPreview(process.argv.slice(2), {
  projectRoot,
  today: localDate(),
  effects: {
    readProps: async (file) => JSON.parse(await readFile(file, 'utf8')) as unknown,
    freeBytes,
    rasterize: quickLook,
    encode: (args) => runProcess(ffmpegPath(), args),
    withScratch: async (task) => {
      const parent = path.join(projectRoot, 'out', '.scratch');
      mkdirSync(parent, {recursive: true});
      const directory = mkdtempSync(path.join(parent, 'motion-preview-'));
      // On exit too: Ctrl+C skips the finally.
      const clean = () => rmSync(directory, {recursive: true, force: true});
      process.once('exit', clean);
      for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]] as const) process.once(signal, () => process.exit(code));
      try {
        await task(directory);
      } finally {
        clean();
      }
    },
    now: () => Date.now(),
    log: (message) => console.log(message),
  },
}));
