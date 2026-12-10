import {lstatSync, readlinkSync, realpathSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Issue #30: on 2026-12-07 a worktree's `.cache` and `out` were links to the external drive, and the drive was not
// mounted. `npm test` ran anyway and failed deep inside tests/pack-give-way.test.ts with an ENOENT under out/packs/…
// (the render:pack it spawns could not mkdir there), and the same way in pack-wait-disk, pack-seed, stills-inspect
// and signal-line; the worker had to find the cause by hand. `npm test` runs this file first (`pretest` in
// package.json) and stops with the way out before any test starts. Plain node runs it: only node: imports.

/** The repo folders the tests and the renders write to, which a disk sweep may turn into links to another drive. */
export const LINKED_FOLDERS = ['.cache', 'out'] as const;

export type BrokenLink = {folder: string; target: string; problem: string};

type Options = {folders?: readonly string[]; volumes?: string};

const whyMissing = (target: string, volumes: string) => {
  const drive = target.startsWith(`${volumes}/`) ? target.slice(volumes.length + 1).split('/')[0] : undefined;
  if (drive && lstatSync(path.join(volumes, drive), {throwIfNoEntry: false}) === undefined) return `the drive ${drive} is not mounted`;
  return 'it does not exist';
};

/** Each folder under `root` that is a link leading to no folder. A missing folder or a real one is fine: the scripts create it. */
export const brokenRepoLinks = (root: string, {folders = LINKED_FOLDERS, volumes = '/Volumes'}: Options = {}): BrokenLink[] => {
  const broken: BrokenLink[] = [];
  for (const folder of folders) {
    const at = path.join(root, folder);
    if (!lstatSync(at, {throwIfNoEntry: false})?.isSymbolicLink()) continue;
    // A relative link is relative to the folder that holds it.
    const target = path.resolve(path.dirname(at), readlinkSync(at));
    let problem: string | undefined;
    try {
      const stats = statSync(at, {throwIfNoEntry: false});
      if (stats === undefined) problem = whyMissing(target, volumes);
      else if (!stats.isDirectory()) problem = 'it is not a folder';
    } catch (error) {
      problem = `it cannot be read (${(error as NodeJS.ErrnoException).code ?? String(error)})`;
    }
    if (problem !== undefined) broken.push({folder, target, problem});
  }
  return broken;
};

export const brokenLinksMessage = (broken: readonly BrokenLink[]) => [
  'Links in the repo that lead to no folder, where the tests and the renders write:',
  ...broken.map(({folder, target, problem}) => `  ${folder} -> ${target}: ${problem}`),
  'Mount the drive (or bring the target back) and run again. To run without it, park each link and put a real folder',
  'in its place, and bring the link back afterwards:',
  ...broken.map(({folder}) => `  mv ${folder} ${folder}.parked && mkdir ${folder}`),
].join('\n');

const isMain = () => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isMain()) {
  // node scripts/repo-links.ts [root]: the root defaults to this checkout.
  const root = process.argv[2] ?? fileURLToPath(new URL('../', import.meta.url));
  const broken = brokenRepoLinks(root);
  if (broken.length > 0) {
    console.error(brokenLinksMessage(broken));
    process.exitCode = 1;
  }
}
