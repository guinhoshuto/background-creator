// Which code a running pack has (issue #43). A pack renders for hours from its own worktree with the scripts it loaded
// when it started, so a fix pushed to origin/main does not reach it: on 2026-12-24 a pack went on for 13 hours without
// the limit on giving the slot back (#41), and nothing said so. `render:pack` takes the git blob hash of PACK_CODE_FILES
// as it starts and compares them with the local origin/main at the start and each time it takes the slot again, by
// content: a worktree that copied only the fix has the right file without the commit in its history. It never fetches
// and never stops the pack. `npm run pack:status` (pack-status.ts) reads the same hashes from the record kept here.
// No side effects on import.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';

/**
 * The scripts that decide how a pack takes and gives back the render slot: a pack with other versions behaves differently.
 * render-turn.ts kills the browsers the pack left open before each release (ownBrowsersFirst, issue #44).
 */
export const PACK_CODE_FILES = ['scripts/pack-slot.ts', 'scripts/render-slot.ts', 'scripts/pack.ts', 'scripts/render-turn.ts'] as const;
export const MAIN_REF = 'refs/remotes/origin/main';
const GIT_TIMEOUT_MS = 10_000;

/** Blob hashes by repo path. */
export type CodeHashes = Record<string, string>;
export type MainCode = {commit: string; files: CodeHashes};

/** The hash git gives this content: `git hash-object`, without git. */
export const blobHash = (content: Buffer) => createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');

export const codeHashes = (root: string): CodeHashes =>
  Object.fromEntries(PACK_CODE_FILES.map((file) => [file, blobHash(readFileSync(path.join(root, file)))]));

/** The files as the local origin/main has them, never fetched; throws the reason when they cannot be read. */
export const mainCode = (root: string): MainCode => {
  const git = (...args: string[]) => {
    const run = spawnSync('git', args, {cwd: root, encoding: 'utf8', timeout: GIT_TIMEOUT_MS});
    if (run.error) throw new Error(`git failed (${run.error.message})`);
    return run;
  };
  const ref = git('rev-parse', '--verify', '--quiet', `${MAIN_REF}^{commit}`);
  if (ref.status !== 0) throw new Error(ref.stderr.trim().split('\n')[0] || 'this checkout has no origin/main ref');
  const commit = ref.stdout.trim();
  const tree = git('ls-tree', '--full-tree', commit, '--', ...PACK_CODE_FILES);
  if (tree.status !== 0) throw new Error(tree.stderr.trim().split('\n')[0] || `git ls-tree exited ${tree.status}`);
  const files: CodeHashes = {};
  for (const line of tree.stdout.split('\n')) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (match) files[match[2]!] = match[1]!;
  }
  return {commit, files};
};

/** The files whose content differs from origin/main's, one that origin/main does not have included. */
export const differingFiles = (code: CodeHashes, main: MainCode) => PACK_CODE_FILES.filter((file) => code[file] !== main.files[file]);

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The log line of one comparison; undefined when every file is equal. It never throws: the pack goes on either way. */
export const packCodeLine = (root: string, code: CodeHashes): string | undefined => {
  let main: MainCode;
  try {
    main = mainCode(root);
  } catch (error) {
    return `pack code: could not compare with origin/main: ${reasonOf(error)}.`;
  }
  const files = differingFiles(code, main);
  if (files.length === 0) return undefined;
  return `pack code: ${files.join(', ')} ${files.length === 1 ? 'differs' : 'differ'} from origin/main (${main.commit.slice(0, 7)}); this pack goes on with the code it started with. To change it, update the checkout and run the pack again.`;
};

/** What a running pack leaves for pack:status, in its own checkout. `logOffset`: where this run starts in the file its output goes to. */
export type PackRecord = {pid: number; startedAt: string; pack: string; code: CodeHashes; logOffset?: number};

const recordDirectory = (root: string) => path.join(root, '.cache', 'pack-status');
const recordFile = (root: string, pid: number) => path.join(recordDirectory(root), `${pid}.json`);

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};

/** The size of the file stdout goes to; undefined for a pipe or a terminal. */
const stdoutSize = () => {
  try {
    const stats = fstatSync(1);
    return stats.isFile() ? stats.size : undefined;
  } catch {
    return undefined;
  }
};

/** Writes this run's record, drops the ones dead runs left, and returns the function that removes it. It never throws. */
export const recordPack = (root: string, pack: string, code: CodeHashes, logOffset = stdoutSize()) => {
  const file = recordFile(root, process.pid);
  try {
    mkdirSync(recordDirectory(root), {recursive: true});
    for (const name of readdirSync(recordDirectory(root))) {
      const pid = /^(\d+)\.json$/.exec(name)?.[1];
      if (pid !== undefined && !alive(Number(pid))) rmSync(path.join(recordDirectory(root), name), {force: true});
    }
    const record: PackRecord = {pid: process.pid, startedAt: new Date().toISOString(), pack, code, ...(logOffset === undefined ? {} : {logOffset})};
    writeFileSync(file, `${JSON.stringify(record)}\n`);
  } catch {
    // Without a record pack:status falls back to the checkout's files.
  }
  return () => {
    try { rmSync(file, {force: true}); } catch { /* the next pack of this checkout drops it */ }
  };
};

/**
 * The code of the pack this process is: its hashes, taken now, for the comparisons and the record of its whole run.
 * Nothing here stops the pack.
 */
export const watchPackCode = (root: string, log: (message: string) => void) => {
  let code: CodeHashes | Error;
  try { code = codeHashes(root); } catch (error) { code = error instanceof Error ? error : new Error(String(error)); }
  return {
    /** One line in the log for the files that differ from origin/main now, or for why they cannot be compared. */
    compare: () => {
      const line = code instanceof Error ? `pack code: could not compare with origin/main: ${code.message}.` : packCodeLine(root, code);
      if (line !== undefined) log(line);
    },
    /** Leaves the record pack:status reads, until this process ends. */
    record: (pack: string) => { if (!(code instanceof Error)) process.once('exit', recordPack(root, pack, code)); },
  };
};

/** The record of the pack `pid`, started at `startedAtMs`; one older than the process is another run's with the same pid. */
export const readPackRecord = (root: string, pid: number, startedAtMs: number): PackRecord | undefined => {
  try {
    const record = JSON.parse(readFileSync(recordFile(root, pid), 'utf8')) as PackRecord;
    // ps gives the start to the second.
    return Date.parse(record.startedAt) >= startedAtMs - 1_000 ? record : undefined;
  } catch {
    return undefined;
  }
};

export type PackCode = {
  /** Set to why nothing could be compared. */
  problem?: string;
  differs: string[];
  /** Files changed in the checkout after a pack with no record started: which version it runs cannot be known. */
  unknown: string[];
  /** Files the pack's record does not have: it started before they joined PACK_CODE_FILES. Set only when there are any. */
  notRecorded?: string[];
};

/** What pack:status says of a pack's code: from its record, or, for a pack started before records existed, from its checkout. */
export const comparePackCode = ({main, record, checkout}: {
  main: MainCode | Error; record?: PackRecord;
  /** Each file in the pack's checkout, and whether it changed after the pack started. */
  checkout: () => {code: CodeHashes; changedSince: string[]};
}): PackCode => {
  if (main instanceof Error) return {problem: main.message, differs: [], unknown: []};
  if (record !== undefined) {
    const notRecorded = PACK_CODE_FILES.filter((file) => record.code[file] === undefined);
    const differs = differingFiles(record.code, main).filter((file) => !notRecorded.includes(file));
    return {differs, unknown: [], ...(notRecorded.length === 0 ? {} : {notRecorded})};
  }
  try {
    const {code, changedSince} = checkout();
    return {differs: differingFiles(code, main).filter((file) => !changedSince.includes(file)), unknown: changedSince};
  } catch (error) {
    return {problem: reasonOf(error), differs: [], unknown: []};
  }
};
