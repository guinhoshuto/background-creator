// What scripts/export.ts resolves to under tests/helpers/fake-export.ts: the real module, with a createBundle and an
// exportAsset that render nothing. Each appends one line per step to the file FAKE_EXPORT_LOG names ("bundle <ms>",
// "export start <output>", "export end <output>"). With FAKE_EXPORT_GATE set, an export waits while that file is
// missing, so a test holds the pack inside a file for as long as it needs. The file written is a few bytes, with no
// sidecar: runPack records it from the plan. With FAKE_EXPORT_BROWSER set, the export first launches that program as
// Remotion launches its Chrome (the leader of its own process group), notes "browser <pid>" and never closes it; a timer
// stands for the handles that keep node alive even once that browser is dead. With FAKE_EXPORT_FAIL set, the export
// throws that message instead of writing the file.
import {spawn} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import type {ExportOptions} from '../../scripts/export';

export * from '../../scripts/export';

const note = (line: string) => {
  const file = process.env.FAKE_EXPORT_LOG;
  if (file !== undefined) appendFileSync(file, `${line}\n`);
};

export const createBundle = async () => {
  note(`bundle ${Date.now()}`);
  return 'fake://bundle';
};

export const exportAsset = async (options: ExportOptions) => {
  const output = options.output;
  if (output === undefined) throw new Error('The fake export needs an output.');
  note(`export start ${output}`);
  const browser = process.env.FAKE_EXPORT_BROWSER;
  if (browser !== undefined) {
    note(`browser ${spawn(browser, ['120'], {detached: true, stdio: 'ignore'}).pid}`);
    setInterval(() => undefined, 1000);
  }
  const gate = process.env.FAKE_EXPORT_GATE;
  while (gate !== undefined && !existsSync(gate)) await new Promise((resolve) => setTimeout(resolve, 20));
  const failure = process.env.FAKE_EXPORT_FAIL;
  if (failure !== undefined) throw new Error(failure);
  mkdirSync(path.dirname(output), {recursive: true});
  writeFileSync(output, 'a fake export');
  note(`export end ${output}`);
};
