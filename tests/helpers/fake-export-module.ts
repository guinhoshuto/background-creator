// What scripts/export.ts resolves to under tests/helpers/fake-export.ts: the real module, with a createBundle and an
// exportAsset that render nothing. Each appends one line per step to the file FAKE_EXPORT_LOG names ("bundle <ms>",
// "export start <output>", "export end <output>"). With FAKE_EXPORT_GATE set, an export waits while that file is
// missing, so a test holds the pack inside a file for as long as it needs. The file written is a few bytes, with no
// sidecar: runPack records it from the plan. With FAKE_EXPORT_BROWSER set, the export first opens a browser that nobody
// closes (leaveBrowserOpen, tests/helpers/fake-browser.ts). With FAKE_EXPORT_FAIL set, the export throws that message
// instead of writing the file. With FAKE_EXPORT_PNG set, the file is a small PNG with the alpha it names (soft, hard or
// cut: writeFakePng) and the export answers its composition and props, which validate:exports reads. The script ends once
// the test that started it is gone: the gate would then never open.
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {resolveExport, type ExportOptions} from '../../scripts/export';
import {endWithParent} from './end-with-parent';
import {FAKE_SIZE, leaveBrowserOpen, note, writeFakePng} from './fake-browser';

export * from '../../scripts/export';

endWithParent();

export const createBundle = async () => {
  note(`bundle ${Date.now()}`);
  return 'fake://bundle';
};

export const exportAsset = async (options: ExportOptions) => {
  const output = options.output;
  if (output === undefined) throw new Error('The fake export needs an output.');
  note(`export start ${output}`);
  leaveBrowserOpen();
  const gate = process.env.FAKE_EXPORT_GATE;
  while (gate !== undefined && !existsSync(gate)) await new Promise((resolve) => setTimeout(resolve, 20));
  const failure = process.env.FAKE_EXPORT_FAIL;
  if (failure !== undefined) throw new Error(failure);
  mkdirSync(path.dirname(output), {recursive: true});
  if (process.env.FAKE_EXPORT_PNG === undefined) writeFileSync(output, 'a fake export');
  else writeFakePng(output, process.env.FAKE_EXPORT_PNG);
  note(`export end ${output}`);
  if (process.env.FAKE_EXPORT_PNG === undefined) return undefined;
  const {asset, inputProps} = resolveExport(options);
  return {composition: {id: asset.id, ...FAKE_SIZE, fps: 30, durationInFrames: 30}, output, props: asset.schema.parse(inputProps)};
};
