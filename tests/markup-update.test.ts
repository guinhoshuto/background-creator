import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test, type TestContext} from 'node:test';

const suite = 'tests/markup-snapshot.test.ts';
const original = '{"obsolete":"0123456789abcdef"}\n';

const regenerate = (t: TestContext, ...flags: string[]) => {
  const root = mkdtempSync(path.join(tmpdir(), 'markup-update-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  // Copy the suite so its import.meta.url points at a private baseline. The built-in cases suffice.
  const file = path.join(root, 'tests/__snapshots__/markup.json');
  mkdirSync(path.dirname(file), {recursive: true});
  writeFileSync(file, original);
  mkdirSync(path.join(root, 'packs'));
  copyFileSync(suite, path.join(root, suite));
  for (const name of ['src', 'scripts', 'presets', 'node_modules', 'package.json']) {
    symlinkSync(path.resolve(name), path.join(root, name));
  }
  const env: NodeJS.ProcessEnv = {...process.env, UPDATE_SNAPSHOTS: '1'};
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...flags, path.join(root, suite)], {env, encoding: 'utf8'});
  if (result.error) throw result.error;
  return {status: result.status, output: result.stdout + result.stderr, contents: readFileSync(file, 'utf8')};
};

test('a filtered markup update refuses to replace the baseline and prints the full command', (t) => {
  const {status, output, contents} = regenerate(t, '--test-name-pattern', 'loose Pen Pal');
  assert.equal(status, 1, output);
  assert.ok(output.includes('UPDATE_SNAPSHOTS=1 npx tsx --test tests/markup-snapshot.test.ts'), output);
  assert.equal(contents, original);
});

test('a full markup update writes new hashes and removes obsolete entries', (t) => {
  const {status, output, contents} = regenerate(t);
  assert.equal(status, 0, output);
  const hashes = JSON.parse(contents) as Record<string, string>;
  assert.match(hashes['HalloweenLoop defaults scene f0'], /^[0-9a-f]{16}$/);
  assert.equal(hashes.obsolete, undefined);
});
