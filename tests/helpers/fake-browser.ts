// What the fakes of the exit tests share (tests/helpers/fake-export-module.ts, fake-remotion-module.ts and
// early-browser.ts): the log FAKE_EXPORT_LOG names, a browser that nobody closes and a small PNG.
import {spawn} from 'node:child_process';
import {appendFileSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {PNG} from 'pngjs';

export const note = (line: string) => {
  const file = process.env.FAKE_EXPORT_LOG;
  if (file !== undefined) appendFileSync(file, `${line}\n`);
};

/**
 * With FAKE_EXPORT_BROWSER set, launches that program as Remotion launches its Chrome (the leader of its own process
 * group), notes "browser <pid>" and never closes it; a timer stands for the handles that keep node alive even once that
 * browser is dead.
 */
export const leaveBrowserOpen = () => {
  const browser = process.env.FAKE_EXPORT_BROWSER;
  if (browser === undefined) return;
  note(`browser ${spawn(browser, ['120'], {detached: true, stdio: 'ignore'}).pid}`);
  setInterval(() => undefined, 1000);
};

/** What the fake selectComposition and exportAsset answer: the size of the fake PNG. */
export const FAKE_SIZE = {width: 64, height: 36};

/** The alpha of a fake PNG at `x`, from 0 to 1 across it: a ramp, a bar of opaque ink, or the ramp cut to 0 and 255. */
const FAKE_ALPHA = {
  soft: (x: number) => Math.round(x * 255),
  hard: (x: number) => (x > 0.25 && x < 0.75 ? 255 : 0),
  cut: (x: number) => (x < 0.5 ? 0 : 255),
};

/** FAKE_SIZE pixels of one colour, with the alpha FAKE_ALPHA calls `look`. */
export const writeFakePng = (file: string, look = 'soft') => {
  if (!Object.hasOwn(FAKE_ALPHA, look)) throw new Error(`No fake PNG looks like ${look}. Options: ${Object.keys(FAKE_ALPHA).join(', ')}.`);
  const alphaAt = FAKE_ALPHA[look as keyof typeof FAKE_ALPHA];
  const png = new PNG(FAKE_SIZE);
  for (let i = 0; i < png.width * png.height; i += 1) {
    png.data.set([120, 60, 200, alphaAt((i % png.width) / (png.width - 1))], i * 4);
  }
  mkdirSync(path.dirname(file), {recursive: true});
  writeFileSync(file, PNG.sync.write(png));
};
