import assert from 'node:assert/strict';
import path from 'node:path';
import {describe, test} from 'node:test';
import {startScript, type TestContext} from './helpers/script-exit';

// Issue #47 (BGC-63): on 2026-12-28 the art of three packs was changed to pass a check that asked every transparent
// export for partial alpha, even when the reference PNG has none. The real scripts/validate-exports.ts on one PNG sample,
// with fakes that write the export and its reference; the rule itself is in tests/image-comparison.test.ts.
const validate = async (t: TestContext, {reference, exported}: {reference: string; exported: string}) => {
  const run = await startScript(t, {
    script: 'validate-exports.ts', fakes: ['fake-export.ts', 'fake-remotion.ts'],
    args: (scratch) => ['--composition', 'ChatLoop', '--only', 'compact-alpha.png', '--out', path.join(scratch, 'validation')],
    env: () => ({FAKE_EXPORT_PNG: exported, FAKE_STILL_PNG: reference}),
  });
  return run.ended();
};

describe('validate:exports reads the alpha of a transparent export next to its reference PNG', {concurrency: 2}, () => {
  test('a piece with straight edges and opaque ink passes', async (t) => {
    const end = await validate(t, {reference: 'hard', exported: 'hard'});
    assert.equal(end.stderr, '');
    assert.equal(end.code, 0, end.said);
    assert.match(end.stdout, /^Validation done: 1 exports\./m);
  });

  test('a soft edge exported as 0 and 255 is refused, with the partial pixels of each side', async (t) => {
    const end = await validate(t, {reference: 'soft', exported: 'cut'});
    assert.equal(end.code, 1, end.said);
    assert.equal(end.stderr, 'Alpha was not preserved: 2232 partial pixels in the reference PNG, 0 in the export, whose alpha goes from 0 to 255.\n');
  });
});
