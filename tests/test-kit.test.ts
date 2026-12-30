import assert from 'node:assert/strict';
import {test} from 'node:test';
import {testKitPlan} from '../scripts/test-kit-plan';
import {ORNAMENT_SET_IDS} from '../src/overlays/shared';
import {harnessScope} from './helpers/ornament-harness';

const FILES = [
  'ornaments-harness-cobweb.test.ts', 'ornaments-harness-cobweb-border.test.ts', 'ornaments-harness-cobweb-border-extremes.test.ts',
  'ornaments-harness-midnight.test.ts', 'ornaments-harness-haunted-mansion.test.ts', 'ornaments-harness-haunted-interior.test.ts',
  'ornaments-cobweb.test.ts', 'kinds.test.ts', 'ornaments-harness-terminal.test.ts',
];
const PACKS = ['corner-store', 'galaxy-backgrounds', 'halloween-cobweb', 'halloween-haunted-mansion', 'halloween-midnight', 'sand-terminal', 'tape-club'];

test('harness scope: unset, the full suite (radii 0/16/200, ornamentSize 48 and the extremes, every frame)', () => {
  const scope = harnessScope({});
  assert.deepEqual(scope.radii, [0, 16, 200]);
  assert.deepEqual(scope.ornamentSizes, [48, 12, 256]);
  assert.equal(scope.dense, true);
});

test('harness scope: the environment narrows radii, sizes and the dense check', () => {
  const scope = harnessScope({ORNAMENT_HARNESS_RADII: '16', ORNAMENT_HARNESS_SIZES: '48, 8', ORNAMENT_HARNESS_DENSE: 'off'});
  assert.deepEqual(scope.radii, [16]);
  assert.deepEqual(scope.ornamentSizes, [48, 8]);
  assert.equal(scope.dense, false);
  assert.equal(harnessScope({ORNAMENT_HARNESS_DENSE: 'on'}).dense, true);
});

test('harness scope: a bad value fails loudly instead of checking less', () => {
  assert.throws(() => harnessScope({ORNAMENT_HARNESS_RADII: ''}), /ORNAMENT_HARNESS_RADII/);
  assert.throws(() => harnessScope({ORNAMENT_HARNESS_SIZES: '48,x'}), /ORNAMENT_HARNESS_SIZES/);
  assert.throws(() => harnessScope({ORNAMENT_HARNESS_RADII: '-1'}), /ORNAMENT_HARNESS_RADII/);
  assert.throws(() => harnessScope({ORNAMENT_HARNESS_DENSE: 'no'}), /ORNAMENT_HARNESS_DENSE/);
});

test('test:kit: a set runs its own harness files, every one of them and no other set\'s', () => {
  const plan = testKitPlan(['cobweb'], FILES, PACKS);
  assert.deepEqual(plan.files, [
    'tests/ornaments-harness-cobweb-border-extremes.test.ts', 'tests/ornaments-harness-cobweb-border.test.ts', 'tests/ornaments-harness-cobweb.test.ts',
  ]);
  assert.deepEqual(plan.env, {});
  assert.deepEqual(plan.narrowed, []);
  assert.deepEqual(plan.nodeArgs, ['--import', 'tsx', '--test', ...plan.files]);
  assert.deepEqual(testKitPlan(['haunted-mansion'], FILES, PACKS).files, ['tests/ornaments-harness-haunted-mansion.test.ts']);
  // The file match leans on this: no set id is another's followed by "-" (a set "haunted" would take haunted-mansion's files).
  for (const set of ORNAMENT_SET_IDS) {
    for (const other of ORNAMENT_SET_IDS) assert.ok(!other.startsWith(`${set}-`), `${other} starts with ${set}-`);
  }
});

test('test:kit: --kind, --radii, --sizes and --sparse narrow the run', () => {
  const plan = testKitPlan(['midnight', '--kind', 'border', '--radii', '0,16', '--sizes', '48', '--sparse'], FILES, PACKS);
  assert.deepEqual(plan.env, {ORNAMENT_HARNESS_RADII: '0,16', ORNAMENT_HARNESS_SIZES: '48', ORNAMENT_HARNESS_DENSE: 'off'});
  assert.deepEqual(plan.nodeArgs, ['--import', 'tsx', '--test', '--test-name-pattern=\\] border:', 'tests/ornaments-harness-midnight.test.ts']);
  assert.deepEqual(plan.narrowed, ['kind border', 'radii 0,16', 'sizes 48', 'sample frames only']);
});

test('test:kit: refuses what it cannot run, naming the way out', () => {
  assert.throws(() => testKitPlan([], FILES, PACKS), /exactly one set/);
  assert.throws(() => testKitPlan(['cobweb', 'midnight'], FILES, PACKS), /exactly one set/);
  assert.throws(() => testKitPlan(['spiders'], FILES, PACKS), /Unknown set "spiders"\. Sets: /);
  assert.throws(() => testKitPlan(['cobweb', '--kind', 'panel'], FILES, PACKS), /--kind takes chat, block, border/);
  assert.throws(() => testKitPlan(['cobweb', '--radii'], FILES, PACKS), /--radii requires a value/);
  assert.throws(() => testKitPlan(['cobweb', '--radii', '0;16'], FILES, PACKS), /--radii takes numbers/);
  assert.throws(() => testKitPlan(['cobweb', '--fast'], FILES, PACKS), /Unknown option --fast/);
  assert.throws(() => testKitPlan(['cobweb'], ['kinds.test.ts'], PACKS), /No harness file for "cobweb"/);
});

test('test:kit: the kit\'s pack is checked for its own name, by the set or by the pack', () => {
  const plan = testKitPlan(['terminal', '--kind', 'chat'], FILES, PACKS);
  assert.deepEqual(plan.files, ['tests/ornaments-harness-terminal.test.ts', 'tests/pack-name-kits.test.ts']);
  assert.deepEqual(plan.env, {PACK_NAME_ONLY: 'sand-terminal'});
  assert.deepEqual(plan.notes, []);
  assert.deepEqual(testKitPlan(['sand-terminal', '--kind', 'chat'], FILES, PACKS), plan);
  // A kit drawn by compositions of its own has no ornament set: the name check runs alone.
  const themed = testKitPlan(['tape-club'], FILES, PACKS);
  assert.deepEqual(themed.files, ['tests/pack-name-kits.test.ts']);
  assert.deepEqual(themed.env, {PACK_NAME_ONLY: 'tape-club'});
  assert.throws(() => testKitPlan(['tape-club', '--sparse'], FILES, PACKS), /tape-club has no ornament set/);
});

test('test:kit: a pack left out of the name check is said, never passed in silence', () => {
  assert.match(testKitPlan(['cobweb'], FILES, PACKS).notes.join(), /name is not checked: halloween-cobweb was on sale before the rule/);
  const early = testKitPlan(['terminal'], FILES, []);
  assert.deepEqual(early.files, ['tests/ornaments-harness-terminal.test.ts']);
  assert.deepEqual(early.notes, ['its name is not checked: packs/sand-terminal.json does not exist yet']);
  assert.throws(() => testKitPlan(['corner-store'], FILES, PACKS), /Nothing to run for corner-store: .*on sale before the rule/);
  assert.throws(() => testKitPlan(['galaxy-backgrounds'], FILES, PACKS), /Nothing to run for galaxy-backgrounds/);
});
