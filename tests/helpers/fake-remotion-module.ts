// What @remotion/bundler and @remotion/renderer resolve to under tests/helpers/fake-remotion.ts: the functions the
// scripts call, none of which bundles or renders. openBrowser leaves its browser open even after close()
// (tests/helpers/fake-browser.ts), and every still is the same small PNG, with the alpha FAKE_STILL_PNG names (default
// soft: writeFakePng). With FAKE_EXPORT_FAIL set, a still throws that message instead of writing its file.
import {FAKE_SIZE, leaveBrowserOpen, note, writeFakePng} from './fake-browser';

export const bundle = async () => {
  note('bundle');
  return 'fake://bundle';
};

export const openBrowser = async () => {
  leaveBrowserOpen();
  return {close: async () => undefined};
};

export const selectComposition = async ({id, inputProps}: {id: string; inputProps: Record<string, unknown>}) => ({
  id, ...FAKE_SIZE, fps: 30, durationInFrames: 30, props: inputProps, defaultProps: {},
});

export const renderStill = async ({output}: {output: string}) => {
  const failure = process.env.FAKE_EXPORT_FAIL;
  if (failure !== undefined) throw new Error(failure);
  writeFakePng(output, process.env.FAKE_STILL_PNG);
  note(`still ${output}`);
};

const refused = (name: string) => async () => { throw new Error(`The fake renderer has no ${name}.`); };
export const renderFrames = refused('renderFrames');
export const renderMedia = refused('renderMedia');
