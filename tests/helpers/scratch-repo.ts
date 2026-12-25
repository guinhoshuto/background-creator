// Throwaway folders and git repos for the tests of issue #43 (tests/pack-code.test.ts, tests/pack-status-run.test.ts).
import {execFileSync} from 'node:child_process';
import {mkdtempSync, realpathSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type TestContext = {after: (fn: () => void) => void};

/** A new folder, by its real path, removed after the test. */
export const scratchFolder = (t: TestContext) => {
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'scratch-repo-')));
  t.after(() => { rmSync(folder, {recursive: true, force: true}); });
  return folder;
};

/** git in `repo`, with an identity of its own; returns the trimmed output. */
export const gitIn = (repo: string) => (...args: string[]) =>
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], {cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
