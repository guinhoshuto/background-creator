// What the fakes of the exit tests share (tests/helpers/fake-export-module.ts, fake-remotion-module.ts and
// early-browser.ts): the log FAKE_EXPORT_LOG names, a browser that nobody closes and a small PNG with soft alpha.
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

/** FAKE_SIZE pixels of one colour, with the alpha going from 0 to 255 across: what validate:exports calls soft alpha. */
export const writeSoftPng = (file: string) => {
  const png = new PNG(FAKE_SIZE);
  for (let i = 0; i < png.width * png.height; i += 1) {
    png.data.set([120, 60, 200, Math.round(((i % png.width) / (png.width - 1)) * 255)], i * 4);
  }
  mkdirSync(path.dirname(file), {recursive: true});
  writeFileSync(file, PNG.sync.write(png));
};
