import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {renderSlotHolder, renderSlotQueue} from '../scripts/render-slot';
import {EXIT_LIMIT_MS, aliveAmong, childEnv, root, startScript, type ScriptCase, type TestContext} from './helpers/script-exit';

// Issue #37 (BGC-54): on 2026-12-21 a render that had exported its file and given the slot back stayed alive with its
// Chrome for 14 minutes, and the machine check held every other render back for it. Issue #40 (BGC-57): the same end for
// every script that renders. Each one runs for real, with fakes that leave a browser and a timer open.
const FAILURE = 'The export broke halfway.';
const KILLED = (pids: readonly number[]) => new RegExp(`^Killed the browser this run left open, before releasing the render slot: PID ${pids.join(', ')}\\.$`, 'm');

const writeJson = (file: string, data: unknown) => { writeFileSync(file, JSON.stringify(data)); return file; };

/** A pack of `formats` of one ChatLoop, under a name of the test's own, whose folders in out/ `clean` removes. */
const testPack = (name: string, formats: string[]) => {
  const manifest = {name, items: [{composition: 'ChatLoop', formats}]};
  const clean = () => {
    for (const folder of [['packs', name], ['.scratch', 'packs', name]]) rmSync(path.join(root, 'out', ...folder), {recursive: true, force: true});
  };
  clean();
  return {manifest, clean, outputs: planPack(parsePackManifest(manifest), realPackDeps).map((file) => path.join(root, file.output))};
};

/** out/review/<date>-qa-<name>, on either side of midnight. */
const reviewFolders = (name: string) => [0, 1].map((days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return path.join(root, 'out', 'review', `${day}-qa-${name}`);
});

type Case = ScriptCase & {
  /** One of these exists once the run is done, and none after a failure. */
  written: (scratch: string) => string[];
  /** What it says of the export that broke, when it is not the export's own message. */
  failure?: string;
};

const CASES: Record<string, (name: string) => Case> = {
  'render': () => ({
    script: 'render.ts', fakes: ['fake-export.ts'], args: (scratch) => ['ParticleLoop', '--out', path.join(scratch, 'clip.webm')],
    written: (scratch) => [path.join(scratch, 'clip.webm')],
  }),
  'render:proof': () => ({
    script: 'proof.ts', fakes: ['fake-export.ts'],
    args: (scratch) => [writeJson(path.join(scratch, 'list.json'), {outDir: 'proof', videos: [{name: 'chat', id: 'ChatLoop'}]})],
    written: (scratch) => [path.join(scratch, 'proof', 'chat.webm')],
    failure: 'Failed: chat (the errors are above). Run again with only that video in the list.',
  }),
  'render:pack': (name) => {
    const {manifest, clean, outputs} = testPack(name, ['webm']);
    return {
      clean,
      script: 'pack.ts', fakes: ['fake-export.ts'], args: (scratch) => [writeJson(path.join(scratch, 'pack.json'), manifest)],
      written: () => outputs,
    };
  },
  'validate:exports': () => ({
    script: 'validate-exports.ts', fakes: ['fake-export.ts', 'fake-remotion.ts'], env: () => ({FAKE_EXPORT_PNG: 'soft'}),
    args: (scratch) => ['--composition', 'ChatLoop', '--only', 'png', '--out', path.join(scratch, 'validation')],
    // The report is there from the start: the decoded image is what a checked file leaves.
    written: (scratch) => [path.join(scratch, 'validation', 'ChatLoop-chat-compact-alpha-png-decoded.png')],
  }),
  'stills': () => ({
    script: 'stills.ts', fakes: ['fake-remotion.ts'],
    args: (scratch) => [writeJson(path.join(scratch, 'job.json'), {outDir: 'stills', stills: [{name: 'chat', id: 'ChatLoop', frame: 0}]})],
    written: (scratch) => [path.join(scratch, 'stills', 'report.json')],
  }),
  'qa:kit': (name) => {
    const {manifest, clean: cleanPack} = testPack(name, ['webm']);
    const clean = () => { cleanPack(); for (const folder of reviewFolders(name)) rmSync(folder, {recursive: true, force: true}); };
    clean();
    return {
      clean,
      script: 'qa-kit.ts', fakes: ['fake-remotion.ts'], args: (scratch) => [writeJson(path.join(scratch, 'pack.json'), manifest), '--frames', '0'],
      written: () => reviewFolders(name).map((folder) => path.join(folder, 'report.json')),
    };
  },
};

// Each case is a process of its own, most of it start-up: side by side, three at a time (this Mac has 8 GB).
describe('each script that renders ends by itself', {concurrency: 3}, () => {
  for (const [label, make] of Object.entries(CASES)) {
    const id = label.replace(':', '-');
    test(`${label} exits 0 once its files are out, though its browser never closes, and leaves no browser and no slot behind`, async (t) => {
      const {written, ...script} = make(`bgc-exit-${id}`);
      const run = await startScript(t, script);
      const end = await run.ended();
      assert.equal(end.code, 0, end.said);
      assert.equal(written(run.scratch).some((file) => existsSync(file)), true, `nothing written:\n${end.said}`);
      assert.deepEqual(end.browsersAlive, [], 'its browser is still alive');
      assert.equal(end.slotHeld, false, 'the slot is still held');
      assert.equal(end.stderr, '');
      assert.match(end.stdout, KILLED(end.browsers));
    });

    test(`${label} that fails exits 1 with its message, and leaves no browser and no slot behind either`, async (t) => {
      const {written, failure = FAILURE, ...script} = make(`bgc-exit-${id}-fail`);
      const run = await startScript(t, {...script, env: (scratch) => ({...script.env?.(scratch), FAKE_EXPORT_FAIL: FAILURE})});
      const end = await run.ended();
      assert.equal(end.code, 1, end.said);
      assert.equal(end.stderr, `${failure}\n`);
      assert.equal(written(run.scratch).some((file) => existsSync(file)), false);
      assert.deepEqual(end.browsersAlive, [], 'its browser is still alive');
      assert.equal(end.slotHeld, false, 'the slot is still held');
      assert.match(end.stdout, KILLED(end.browsers));
    });
  }
});

describe('the browser dies before the slot goes in the middle of a run too', () => {
  test('render:pack that gives way: file 1\'s browser is dead when the product job runs, and the pack lives on to write file 2', async (t) => {
    const {manifest, clean, outputs} = testPack('bgc-exit-give-way', ['png', 'webm']);
    assert.equal(outputs.length, 2);
    const gate = (scratch: string) => path.join(scratch, 'gate');
    const run = await startScript(t, {
      script: 'pack.ts', fakes: ['fake-export.ts'], clean,
      args: (scratch) => [writeJson(path.join(scratch, 'pack.json'), manifest)],
      // File 1 stays in the renderer until the product job is in the queue.
      env: (scratch) => ({FAKE_EXPORT_GATE: gate(scratch)}),
    });
    const [first] = run.browsers();
    // The product job looks at the browser itself, with the slot in its hands.
    const look = `const {stdout} = require('node:child_process').spawnSync('ps', ['-o', 'stat=', '-p', '${first}'], {encoding: 'utf8'});
      const state = stdout.trim();
      require('node:fs').appendFileSync(process.env.FAKE_EXPORT_LOG, 'product saw ' + (state === '' || state.startsWith('Z') ? 'dead' : 'alive') + '\\n');`;
    const product = spawn(process.execPath, ['scripts/render-slot.ts', 'run', '--', process.execPath, '-e', look], {cwd: root, env: run.env, stdio: 'ignore'});
    t.after(() => { product.kill('SIGKILL'); });
    await run.until('the product job in the queue', () => renderSlotQueue(run.slotDir).some((ticket) => ticket.pid === product.pid));
    writeFileSync(gate(run.scratch), '');
    // The pack leaves the free slot alone for a few seconds after a product job: longer than an exit takes.
    const end = await run.ended(2 * EXIT_LIMIT_MS);
    const steps = run.logged().split('\n').filter((line) => /^(export end|product)/.test(line));
    assert.deepEqual(steps, [`export end ${outputs[0]}`, 'product saw dead', `export end ${outputs[1]}`], end.said);
    assert.equal(end.code, 0, end.said);
    assert.equal(end.browsers.length, 2);
    assert.deepEqual(end.browsersAlive, []);
    assert.equal(end.slotHeld, false);
    for (const pid of end.browsers) assert.match(end.stdout, KILLED([pid]));
  });

  test('validate:exports --wait-disk: the browser is dead once the slot is lent out, and the run waits on', async (t) => {
    const run = await startScript(t, {
      ...CASES['validate:exports']!(''), fakes: ['early-browser.ts', 'fake-export.ts', 'fake-remotion.ts'], freeBytes: 1024 ** 3,
      args: (scratch) => ['--composition', 'ChatLoop', '--only', 'png', '--out', path.join(scratch, 'validation'), '--wait-disk'],
    });
    await run.until('the waiting line', () => /^waiting for disk/m.test(run.stdout()));
    await run.until('the slot given back', () => renderSlotHolder(run.slotDir) === undefined);
    assert.deepEqual(aliveAmong(run.browsers()), [], 'the slot went with the browser alive');
    assert.equal(run.running(), true, 'it ended instead of waiting');
    run.setFree(100 * 1024 ** 3);
    const end = await run.ended();
    assert.equal(end.code, 0, end.said);
    assert.deepEqual(end.browsersAlive, []);
    assert.equal(end.slotHeld, false);
  });
});

describe('endProcess', {concurrency: 3}, () => {
  const BYTES = 500_001;
  /**
   * `code` in a process of its own that has something open, its output through the shell's `pipeline`, where `run` is
   * that process. Without tsx: the esbuild it starts for a file it has not cached shares stderr and makes its writes
   * block, and then no output is ever left behind, flushed or not.
   */
  const ending = async (t: TestContext, code: string, pipeline: string) => {
    const scratch = mkdtempSync(path.join(os.tmpdir(), 'end-process-'));
    const file = path.join(scratch, 'child.mjs');
    writeFileSync(file, `import {writeFileSync} from 'node:fs';
      import {endProcess} from ${JSON.stringify(path.join(root, 'scripts', 'process.ts'))};
      setInterval(() => undefined, 1000);
      ${code}`);
    const shell = spawn('/bin/bash', ['-c', `run() { '${process.execPath}' '${file}'; }; ${pipeline}; echo "code \${PIPESTATUS[0]}"`], {
      cwd: root, env: childEnv({WRITING: path.join(scratch, 'writing')}), stdio: ['ignore', 'pipe', 'pipe'], detached: true,
    });
    // The whole pipeline: a process that never ends would outlive the shell.
    const stop = () => { try { process.kill(-shell.pid!, 'SIGKILL'); } catch { /* already gone */ } };
    t.after(() => { stop(); rmSync(scratch, {recursive: true, force: true}); });
    let stdout = '';
    let stderr = '';
    shell.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    shell.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    const limit = setTimeout(stop, EXIT_LIMIT_MS);
    await new Promise((resolve) => { shell.on('close', resolve); });
    clearTimeout(limit);
    return {stdout, stderr};
  };
  // Nobody reads until the pipe has been full for a while, however long the start took.
  const slow = (reader: string) => `(while [ ! -e "$WRITING" ]; do sleep 0.05; done; sleep 0.5; ${reader})`;

  // One stream at a time: beside a slow one, the other has time to drain on its own.
  for (const [stream, pipeline] of [['stdout', `run | ${slow('wc -c')}`], ['stderr', `run 2>&1 >/dev/null | ${slow('wc -c')}`]] as const) {
    test(`the whole ${stream} reaches a slow pipe, though something is still open, and the code is the one asked for`, async (t) => {
      const run = await ending(t, `writeFileSync(process.env.WRITING, '');
        process.${stream}.write('o'.repeat(${BYTES}));
        await endProcess(3);`, pipeline);
      assert.deepEqual(run.stdout.trim().split(/\s*\n\s*/), [String(BYTES), 'code 3'], run.stderr);
    });
  }

  test('a reader that went away (| head -1) neither holds the process nor turns into an error', async (t) => {
    // It goes with a write still pending: that EPIPE comes while endProcess waits.
    const run = await ending(t, `writeFileSync(process.env.WRITING, '');
      console.log('first');
      console.log('o'.repeat(${BYTES}));
      await endProcess(0);`, `run | ${slow('head -1')}`);
    assert.equal(run.stdout, 'first\ncode 0\n', run.stderr);
    assert.equal(run.stderr, '');
  });

  test('a reader already gone when the end comes is no error either', async (t) => {
    // Straight from node, whose child pipes are sockets: there even the empty write of endProcess gets the EPIPE.
    const child = spawn(process.execPath, ['--input-type=module', '-e', `import {endProcess} from './scripts/process.ts';
      setInterval(() => undefined, 1000);
      console.log('first');
      process.stdin.once('end', () => { void endProcess(3); }).resume();`], {cwd: root, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe']});
    t.after(() => { child.kill('SIGKILL'); });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.stdout.once('data', () => { child.stdout.destroy(); });
    child.stdout.once('close', () => { child.stdin.end(); });
    const limit = setTimeout(() => { child.kill('SIGKILL'); }, EXIT_LIMIT_MS);
    const code = await new Promise((resolve) => { child.on('close', resolve); });
    clearTimeout(limit);
    assert.equal(code, 3, stderr);
    assert.equal(stderr, '');
  });
});
