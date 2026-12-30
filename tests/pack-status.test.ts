import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {PACK_CODE_FILES, type MainCode} from '../scripts/pack-code';
import {packFileEntry, packPropsHash, parsePackManifest, planPack, realPackDeps, runPack, type PackRunEffects} from '../scripts/pack-plan';
import {duration, filesPerHour, packCommand, packProcesses, packProgress, packStatusText, parseEtime, parseLsof, parseProcesses, readLog, slotStateOf, slotTimes, type PackStatus} from '../scripts/pack-status';
import type {SlotEvent} from '../scripts/render-slot';
import {scratchFolder} from './helpers/scratch-repo';

// Issue #43: npm run pack:status, what it reads and what it prints. Against a pack that runs: tests/pack-status-run.test.ts.
const [SLOT_FILE, , PACK_FILE] = PACK_CODE_FILES;
const TURN_FILE = 'scripts/render-turn.ts';

test('the running packs in ps: node running scripts/pack.ts, not npm, a shell, tsx\'s launcher or a dry run', () => {
  assert.deepEqual(packCommand('node --import tsx scripts/pack.ts --only a --since 2026-12-23T16:03:00Z groove --wait-disk'), {script: 'scripts/pack.ts', pack: 'groove'});
  assert.deepEqual(packCommand('/opt/homebrew/bin/node --import tsx /w/scripts/pack.ts --seed old --seed-name previous packs/groove.json'), {script: '/w/scripts/pack.ts', pack: 'groove'});
  for (const command of [
    'npm run render:pack groove', 'sh -c node --import tsx scripts/pack.ts groove', 'node scripts/zip-pack.ts groove', 'node --import tsx scripts/pack.ts',
    ...['--dry-run', '--help', '-h'].map((flag) => `node --import tsx scripts/pack.ts groove ${flag}`), 'grep scripts/pack.ts groove', 'node other-scripts/pack.ts groove',
  ]) assert.equal(packCommand(command), undefined, command);
  assert.deepEqual(['05:07', '01:05:07', '2-01:05:07', '?'].map(parseEtime), [307_000, 3_907_000, 176_707_000, NaN]);
  const processes = parseProcesses([
    '    1     0 10-00:00:00 /sbin/launchd',
    '   20    10    01:00 node /w/node_modules/.bin/tsx scripts/pack.ts groove',
    '   21    20    01:00 /opt/homebrew/bin/node --import file:///loader.mjs scripts/pack.ts groove',
    '   30    10    02:00 node --import tsx scripts/pack.ts pen-pal',
    '',
  ].join('\n'), 1_000_000);
  assert.equal(processes.length, 4);
  assert.deepEqual(packProcesses(processes).map(({pid, pack, startedAt}) => [pid, pack, startedAt]), [[21, 'groove', 940_000], [30, 'pen-pal', 880_000]]);
  assert.deepEqual([...parseLsof('p21\nfcwd\ntDIR\nn/w\nf1\ntREG\nn/w/pack.log\np30\nfcwd\ntDIR\nn/v\nf1\ntPIPE\nn->0x1\n')], [[21, {cwd: '/w', log: '/w/pack.log'}], [30, {cwd: '/v'}]]);
});

test('packProgress counts a log written by runPack, at each of its lines', async () => {
  const manifest = {name: 'bgc-status-unit', items: ['ChatLoop', 'BlockLoop', 'BorderLoop'].map((composition) => ({composition, formats: ['png', 'webm']}))};
  const plan = planPack(parsePackManifest(manifest), realPackDeps);
  const files = plan.map((file) => file.output);
  assert.equal(files.length, 6);
  const [onDisk, exported, silent, copied, badCopy, last] = files as [string, string, string, string, string, string];
  const log: string[] = [];
  /** What the status says at a point of the run: the files done, and the ones written, by their place in the plan. */
  const at: [string, number | undefined, number[]][] = [];
  const mark = (what: string) => {
    const now = packProgress(log.join('\n'));
    at.push([what, now?.done, (now?.written ?? []).map((file) => files.indexOf(file) + 1)]);
  };
  let free = 100;
  const effects: PackRunEffects = {
    exists: async (file) => file === onDisk,
    freeBytes: async () => free * 1024 ** 3,
    exportFile: async ({output}) => {
      mark('render');
      if (output === exported) log.push(`  Exported: /w/${output}`);
      if (output === silent) free = 0;
    },
    seedFile: async ({output}) => { if (output === badCopy) { free = 0; throw new Error('bad copy'); } },
    readJson: async () => null,
    fileBytes: async () => 1,
    remove: async () => {},
    writeManifest: async () => {},
    sweepScratch: async () => [],
    betweenFiles: async () => { mark('between'); },
    sourcesHash: (composition) => composition,
    log: (line) => {
      log.push(...line.split('\n'));
      if (line.startsWith('waiting for disk')) { mark('disk'); free = 100; }
    },
  };
  const entries = new Map([copied, badCopy].map((output) => {
    const file = plan.find((planned) => planned.output === output)!;
    return [output, {...packFileEntry(file, 'out/packs/bgc-status-unit', realPackDeps.getAsset(file.composition), null, packPropsHash(file)), bytes: 1}];
  }));
  await runPack({
    manifest: parsePackManifest(manifest), plan, fullPlan: plan, overwrite: false, deps: realPackDeps, diskLabel: '.', effects,
    diskWait: {now: () => 0, sleep: async () => {}, withoutSlot: (wait) => wait()}, seed: {label: 'old', entries},
  });
  assert.deepEqual(at, [
    ['between', 1, []],
    ['render', 1, []],
    ['between', 2, [2]],
    ['render', 2, [2]],
    // Nothing in the log says that file 3 ended until the wait before file 4.
    ['between', 2, [2]],
    ['disk', 3, [2, 3]],
    ['between', 4, [2, 3, 4]],
    // A copy that failed: the wait for disk comes before the render of the same file.
    ['disk', 4, [2, 3, 4]],
    ['render', 4, [2, 3, 4]],
    ['between', 4, [2, 3, 4]],
    ['render', 5, [2, 3, 4, 5]],
  ], log.join('\n'));
  assert.equal(packProgress(log.join('\n')), undefined, 'the run ended: what follows in the same log is another run');
  assert.equal(last, files[5]);
  // Another run after one that was stopped, or killed with no line of its own.
  const cutShort = ['[1/6] out/packs/p/a.png', '[2/6] out/packs/p/b.png'];
  assert.equal(packProgress([...cutShort, 'received SIGTERM at 2026-12-24 00:47:45: pid 1', 'Waiting for the render slot'].join('\n')), undefined);
  for (const next of ['[1/6] out/packs/p/a.png', '[2/6] out/packs/p/c.png', '[3/9] out/packs/p/c.png']) {
    assert.deepEqual(packProgress([...cutShort, next].join('\n')), {done: Number(next[1]) - 1, planned: Number(next[3]), written: []}, next);
  }
  assert.deepEqual(packProgress([...cutShort, '[3/6] out/packs/p/c.png'].join('\n')), {done: 2, planned: 6, written: ['out/packs/p/a.png', 'out/packs/p/b.png']});
});

test('the log of this run: from where it starts in the file, and all of it once the file was cut', (t) => {
  const file = path.join(scratchFolder(t), 'pack.log');
  writeFileSync(file, 'before\nafter\n');
  assert.deepEqual([readLog(file), readLog(file, 7), readLog(file, 13), readLog(file, 14), readLog(`${file}.gone`)], ['before\nafter\n', 'after\n', '', 'before\nafter\n', '']);
});

test('whose the slot is: the pack\'s, its parent\'s, or neither', (t) => {
  const dir = path.join(scratchFolder(t), 'render-slot');
  const processes = [[30, 20], [20, process.pid], [process.pid, 1], [40, 1]].map(([pid, ppid]) => ({pid: pid!, ppid: ppid!, startedAt: 0, command: ''}));
  assert.deepEqual(slotStateOf(30, processes, dir), {state: 'neither'});
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({pid: process.pid, repo: 'r', command: 'c', startedAt: new Date().toISOString()}));
  assert.deepEqual([process.pid, 30, 40].map((pid) => slotStateOf(pid, processes, dir)), [{state: 'holds'}, {state: 'parent', pid: process.pid}, {state: 'neither'}]);
});

test('files per hour: the ones written in the window, over the time the pack has run in it', () => {
  const hour = 3_600_000;
  assert.equal(filesPerHour([0.5 * hour, hour, 2 * hour, undefined], hour, 4 * hour), 2 / 3);
  assert.equal(filesPerHour([], hour, 4 * hour), 0);
  // A pack that has just started divides by a minute, not by zero.
  assert.equal(filesPerHour([hour], hour, hour), 60);
  assert.deepEqual([59_999, 60_000, 45 * 60_000, 60 * 60_000, 125 * 60_000].map(duration), ['0 min', '1 min', '45 min', '1 h 0 min', '2 h 5 min']);
});

test('the time without the slot: to the first take, from each release to the next take, and now', () => {
  const minute = 60_000;
  const start = Date.parse('2026-12-24T12:00:00Z');
  const event = (evento: SlotEvent['evento'], minutes: number, pid = 7): SlotEvent => ({hora: new Date(start + minutes * minute).toISOString(), evento, pid, rotulo: 'pack'});
  const events = [event('toma', -10), event('solta', -5), event('toma', 1, 8), event('toma', 10), event('cede', 12), event('solta', 15), event('solta', 20, 8), event('toma', 45)];
  assert.deepEqual(slotTimes(events, 7, start, start + 60 * minute), {withoutMs: 40 * minute, taken: 2});
  assert.deepEqual(slotTimes([...events, event('solta', 50)], 7, start, start + 60 * minute), {withoutMs: 50 * minute, nowMs: 10 * minute, taken: 2});
  assert.deepEqual(slotTimes([], 7, start, start + 5 * minute), {withoutMs: 5 * minute, nowMs: 5 * minute, taken: 0});
});

test('what pack:status prints', () => {
  const minute = 60_000;
  const now = 1_000 * minute;
  const pack: PackStatus = {
    pack: 'groove', pid: 7, startedAt: now - 300 * minute, checkout: '/w', log: '/w/pack.log',
    progress: {done: 3, planned: 155, written: []}, perHour: 0.64,
    slot: {state: 'waits', place: 2, of: 5}, times: {withoutMs: 280 * minute, nowMs: 45 * minute, taken: 1},
    code: {differs: [SLOT_FILE], unknown: []},
  };
  const main: MainCode = {commit: '0098c6a1234', files: {}};
  assert.equal(packStatusText([pack], main, now), [
    'origin/main 0098c6a, as this checkout has it (nothing is fetched).',
    '',
    'groove (pid 7, running for 5 h 0 min)',
    '  files  3 of 155 done, 0.6 files/h over the last 3 h 0 min',
    '  slot   waiting for 45 min, 2 of 5 in the queue; without it 4 h 40 min of 5 h 0 min, taken 1 time',
    '  code   DIFFERS from origin/main: scripts/pack-slot.ts',
    '  in     /w',
    '  log    /w/pack.log',
  ].join('\n'));
  const text = (change: Partial<PackStatus>) => packStatusText([{...pack, ...change}], main, now);
  assert.match(text({code: {differs: [], unknown: []}}), /code {3}same as origin\/main$/m);
  assert.match(text({code: {differs: [PACK_FILE], unknown: [SLOT_FILE]}}), /code {3}DIFFERS from origin\/main: scripts\/pack\.ts; not known, changed in the checkout after the pack started: scripts\/pack-slot\.ts$/m);
  assert.match(text({code: {differs: [], unknown: [], notRecorded: [TURN_FILE]}}), /code {3}cannot compare, not in the pack's record: scripts\/render-turn\.ts$/m);
  assert.match(text({code: {differs: [SLOT_FILE], unknown: [], notRecorded: [TURN_FILE]}}), /code {3}DIFFERS from origin\/main: scripts\/pack-slot\.ts; cannot compare, not in the pack's record: scripts\/render-turn\.ts$/m);
  assert.match(text({slot: {state: 'holds'}}), /slot {3}holds it; without it 4 h 40 min/);
  assert.match(text({slot: {state: 'neither'}}), /slot {3}neither holds it nor waits in its queue, for 45 min /);
  assert.match(text({slot: {state: 'parent', pid: 5}}), /slot {3}runs under the slot of its parent \(pid 5\)$/m);
  const {pid, startedAt, checkout, slot, times, code} = pack;
  const bare: PackStatus = {pack: 'groove', pid, startedAt, checkout, slot, times, code};
  assert.match(packStatusText([{...bare, log: '/w/pack.log'}], main, now), /files {2}none started yet/);
  assert.match(packStatusText([bare], main, now), /files {2}not known: its output does not go to a file/);
  const reason = new Error('this checkout has no origin/main ref');
  assert.equal(packStatusText([], reason, now), 'origin/main: not compared, this checkout has no origin/main ref.\nNo render:pack is running.');
  assert.match(packStatusText([{...pack, code: {problem: reason.message, differs: [], unknown: []}}], reason, now), /code {3}could not compare with origin\/main: this checkout has no origin\/main ref$/m);
});
