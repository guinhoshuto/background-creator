import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, rmSync} from 'node:fs';
import {copyFile, mkdir, mkdtemp, open, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {measureSources, streamZip} from '../scripts/pack-contents';
import {RUN_MIN_FREE_BYTES, START_MIN_FREE_BYTES} from '../scripts/disk';
import {dryRunReport, packPropsHash, parsePackManifest, planPack, realPackDeps, runPack, type PackDeps, type PackFileEntry, type PackManifest, type PackRunEffects, type PackSeed, type PlannedFile} from '../scripts/pack-plan';
import {checkSeedOptions, openSeed, type OpenSeed} from '../scripts/pack-seed';
import {readZipEntries, streamZipEntry} from '../scripts/zip-read';
import {HELD_ENV} from '../scripts/render-slot';

const root = fileURLToPath(new URL('../', import.meta.url));

/** One background composition with a strict fake schema: enough to plan files with different props. */
const deps: PackDeps = {
  getAsset: (id) => {
    if (id !== 'FakeLoop') throw new Error(`Unknown composition: ${id}.`);
    const defaults = {durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#000000', outputFormat: 'webm', guides: false, speed: 1};
    return {
      id, kind: 'background', layout: null,
      parse: (props) => {
        for (const key of Object.keys(props)) if (!(key in defaults)) throw new Error(`Unrecognized key: "${key}"`);
        return {...defaults, ...props};
      },
    };
  },
  readPreset: (name) => {
    throw new Error(`Preset not found: presets/${name}.json.`);
  },
};

const item = (variant: string, speed: number): PackManifest['items'][number] => ({composition: 'FakeLoop', formats: ['webm'], variant, props: {speed}});
/** v1 shipped two files; v2 keeps them and adds a third. */
const V1: PackManifest = {name: 'test', items: [item('aa', 1), item('bb', 2)]};
const V2: PackManifest = {name: 'test', items: [item('aa', 1), item('bb', 2), item('cc', 3)]};
const plan1 = planPack(V1, deps);
const plan2 = planPack(V2, deps);
const relative = (file: PlannedFile) => path.posix.relative('out/packs/test', file.output);

const sourcesHash = (composition: string) => `sources of ${composition}`;

/** A run loop over a real temporary project folder: "rendering" writes bytes that name the file. */
const fsRun = (projectRoot: string, seed?: OpenSeed) => {
  const at = (file: string) => path.join(projectRoot, file);
  const exported: string[] = [];
  const logs: string[] = [];
  const effects: PackRunEffects = {
    exists: async (file) => existsSync(at(file)),
    freeBytes: async () => 100 * 1024 ** 3,
    exportFile: async (file) => {
      exported.push(file.output);
      await mkdir(path.dirname(at(file.output)), {recursive: true});
      await writeFile(at(file.output), `rendered ${file.output} `.repeat(500));
    },
    readJson: async (file) => (existsSync(at(file)) ? JSON.parse(await readFile(at(file), 'utf8')) as unknown : null),
    fileBytes: async (file) => (await stat(at(file))).size,
    remove: async (file) => rm(at(file), {force: true}),
    writeManifest: async (file, data) => {
      await mkdir(path.dirname(at(file)), {recursive: true});
      await writeFile(at(file), `${JSON.stringify(data, null, 2)}\n`);
    },
    sweepScratch: async () => [],
    sourcesHash,
    log: (message) => logs.push(message),
    ...(seed === undefined ? {} : {seedFile: (file, entry) => seed.copy(entry, at(file.output))}),
  };
  const go = (manifest: PackManifest, plan: readonly PlannedFile[], acceptStale = false) =>
    runPack({manifest, plan, fullPlan: plan, overwrite: false, acceptStale, deps, effects, diskLabel: 'out', ...(seed === undefined ? {} : {seed})});
  return {exported, logs, effects, go, at};
};

type Shipped = {dir: string; folder: string; zip: string; manifest: string};

/** v1 built and zipped like zip:pack (stored, entries at the root), the manifest archived beside the zip. */
const shipV1 = async (): Promise<Shipped> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pack-seed-'));
  const build = fsRun(path.join(dir, 'v1'));
  await build.go(V1, plan1);
  const folder = path.join(dir, 'v1', 'out', 'packs', 'test');
  const zip = path.join(dir, 'test-overlay-pack-v1.zip');
  const sources = plan1.map((file) => ({name: relative(file), file: path.join(folder, relative(file))}));
  const handle = await open(zip, 'w');
  try {
    await streamZip(await measureSources(sources), async (chunk) => {await handle.write(chunk);});
  } finally {
    await handle.close();
  }
  const manifest = path.join(dir, 'test-overlay-pack-v1.manifest.json');
  await copyFile(path.join(folder, 'manifest.json'), manifest);
  return {dir, folder, zip, manifest};
};

const withShipped = async (body: (shipped: Shipped) => Promise<void>) => {
  const shipped = await shipV1();
  try {
    await body(shipped);
  } finally {
    await rm(shipped.dir, {recursive: true, force: true});
  }
};

/** Rewrites the seed's archived manifest (folder or beside the zip) through `change`. */
const editManifest = async (file: string, change: (files: Record<string, unknown>[]) => void) => {
  const data = JSON.parse(await readFile(file, 'utf8')) as {files: Record<string, unknown>[]};
  change(data.files);
  await writeFile(file, JSON.stringify(data));
};

for (const kind of ['zip', 'folder'] as const) {
  test(`pack --seed (${kind}): a rename copies only matching props and identifies each remaining render`, async () => {
    await withShipped(async (shipped) => {
      const source = kind === 'zip' ? shipped.zip : shipped.folder;
      const manifest = {name: 'new-test', items: [item('aa', 1), item('bb', 9), item('cc', 3)]};
      const plan = planPack(manifest, deps);
      await assert.rejects(openSeed(source, manifest.name, kind, 'wrong'), /manifest of pack "test", not "wrong"/);
      const seed = await openSeed(source, manifest.name, kind, V1.name);
      const run = fsRun(path.join(shipped.dir, 'renamed'), seed);
      const dry = dryRunReport({plan, existing: new Set(), seed, sourcesHash}).split('\n');
      const remaining = plan.slice(1).map((file) => file.output);
      assert.deepEqual(dry.filter((line) => line.endsWith(' (to render)')).map((line) => line.split('  ')[0]), remaining);
      const result = await run.go(manifest, plan);
      assert.equal(result.copied, 1);
      assert.deepEqual(run.exported, remaining);
      for (const file of remaining) assert.ok(run.logs.some((line) => line.endsWith(` ${file}`)));
      assert.deepEqual(await readFile(run.at(plan[0]!.output)), await readFile(path.join(shipped.folder, relative(plan1[0]!))));
    });
  });

  test(`pack --seed (${kind}): v2 renders only the new file, copies the two shipped ones, and the dry run says so`, async () => {
    await withShipped(async (shipped) => {
      const seedPath = kind === 'zip' ? shipped.zip : shipped.folder;
      const seed = await openSeed(seedPath, 'test', 'the-seed');
      const run = fsRun(path.join(shipped.dir, 'v2'), seed);

      const dry = dryRunReport({plan: plan2, existing: new Set(), seed, sourcesHash}).split('\n');
      assert.ok(dry.includes('seed the-seed: 2 files reused, 1 to render'), dry.join('\n'));
      assert.deepEqual(dry.filter((line) => line.endsWith(' (from seed)')).map((line) => line.split('  ')[0]), plan1.map((file) => file.output));
      assert.ok(dry.some((line) => /^ {2}left to render: 1 file, .*\(2 copied from the seed\)$/.test(line)), dry.join('\n'));

      const result = await run.go(V2, plan2);
      assert.deepEqual(run.exported, [plan2[2]!.output], 'only the new file renders');
      assert.deepEqual([result.rendered, result.skipped, result.copied], [1, 0, 2]);
      for (const file of plan1) {
        assert.deepEqual(await readFile(run.at(file.output)), await readFile(path.join(shipped.folder, relative(file))), `${relative(file)} is the shipped file`);
      }
      assert.ok(run.logs.some((line) => line.endsWith('1 exported, 0 skipped, 2 copied from the seed the-seed. Manifest: out/packs/test/manifest.json')));
      const written = JSON.parse(await readFile(run.at('out/packs/test/manifest.json'), 'utf8')) as {files: {file: string; propsHash?: string; bytes?: number}[]};
      assert.deepEqual(written.files.map((entry) => [entry.file, entry.propsHash]), plan2.map((file) => [relative(file), packPropsHash(file)]));
      for (const entry of written.files) assert.equal(entry.bytes, (await stat(run.at(path.posix.join('out/packs/test', entry.file)))).size);
      const left = await readdir(path.dirname(run.at(plan2[0]!.output)));
      assert.deepEqual(left.filter((name) => name.endsWith('.seed-partial')), [], 'no partial copy left');
    });
  });
}

test('pack --seed: an entry with another hash or without one renders; a file already on disk stays untouched', async () => {
  await withShipped(async (shipped) => {
    const [first, second] = plan1.map(relative);
    await editManifest(path.join(shipped.folder, 'manifest.json'), (files) => {
      files.find((entry) => entry.file === first)!.propsHash = '0'.repeat(64);
      delete files.find((entry) => entry.file === second)!.propsHash;
    });
    const seed = await openSeed(shipped.folder, 'test');
    const run = fsRun(path.join(shipped.dir, 'v2'), seed);
    const dry = dryRunReport({plan: plan2, existing: new Set(), seed, sourcesHash});
    assert.match(dry, /: 0 files reused, 3 to render$/m);
    const result = await run.go(V2, plan2);
    assert.deepEqual(run.exported, plan2.map((file) => file.output));
    assert.equal(result.copied, 0);

    // A file on disk keeps today's logic: never replaced by the seed's.
    const onDisk = fsRun(path.join(shipped.dir, 'v3'), await openSeed(shipped.zip, 'test'));
    await mkdir(path.dirname(onDisk.at(plan2[0]!.output)), {recursive: true});
    await writeFile(onDisk.at(plan2[0]!.output), 'mine');
    const again = await onDisk.go(V2, plan2);
    assert.equal(await readFile(onDisk.at(plan2[0]!.output), 'utf8'), 'mine');
    assert.deepEqual([again.rendered, again.skipped, again.copied], [1, 1, 1]);
    assert.match(dryRunReport({plan: plan2, existing: new Set([plan2[0]!.output]), seed: await openSeed(shipped.zip, 'test'), sourcesHash}),
      /: 1 file reused, 1 to render, 1 already on disk$/m);
  });
});

test('pack --seed: a file drawn by other code is rendered, not copied, and --accept-stale copies it as current', async () => {
  await withShipped(async (shipped) => {
    const [first, second] = plan1 as [PlannedFile, PlannedFile];
    await editManifest(shipped.manifest, (files) => {files.find((entry) => entry.file === relative(first))!.sourcesHash = 'other code';});
    const seed = await openSeed(shipped.zip, 'test', 'v1');
    const dry = dryRunReport({plan: plan2, existing: new Set(), seed, sourcesHash});
    assert.match(dry, /^seed v1: 1 file reused, 2 to render, 1 not reused because the code that draws it changed$/m);
    assert.deepEqual(dry.split('\n').filter((line) => line.endsWith(' (to render, stale in the seed)')).map((line) => line.split('  ')[0]), [first.output]);
    const run = fsRun(path.join(shipped.dir, 'v2'), seed);
    const result = await run.go(V2, plan2);
    assert.deepEqual(run.exported, [first.output, plan2[2]!.output]);
    assert.deepEqual([result.rendered, result.copied], [2, 1]);
    assert.ok(run.logs.includes(`[1/3] ${first.output}: Warning: the code that draws it changed since the seed's was rendered; rendering it again.`), run.logs.join('\n'));

    const kept = `--accept-stale keeps 1 file drawn by other code than the checkout's, and records it as current:\n  ${first.output}`;
    const accepted = dryRunReport({plan: plan2, existing: new Set(), seed, sourcesHash, acceptStale: true});
    assert.match(accepted, /^seed v1: 2 files reused, 1 to render$/m);
    assert.ok(accepted.endsWith(kept), accepted);
    const taken = fsRun(path.join(shipped.dir, 'accepted'), seed);
    assert.equal((await taken.go(V2, plan2, true)).copied, 2);
    assert.deepEqual(taken.exported, [plan2[2]!.output]);
    assert.ok(taken.logs.includes(kept), taken.logs.join('\n'));
    const written = JSON.parse(await readFile(taken.at('out/packs/test/manifest.json'), 'utf8')) as {files: PackFileEntry[]};
    assert.deepEqual(written.files.map((entry) => entry.sourcesHash), plan2.map((file) => sourcesHash(file.composition)));
    assert.equal(relative(second), written.files[1]!.file);
  });
});

test('pack --seed: a seed with no source hash is copied with one warning, and its files stay without a hash', async () => {
  await withShipped(async (shipped) => {
    await editManifest(shipped.manifest, (files) => {for (const entry of files) delete entry.sourcesHash;});
    const seed = await openSeed(shipped.zip, 'test', 'v1');
    const warning = 'Warning: no source hash is recorded for 2 seed files, so nothing says whether the code that draws them changed since.';
    assert.ok(dryRunReport({plan: plan2, existing: new Set(), seed, sourcesHash}).split('\n').includes(warning));
    const run = fsRun(path.join(shipped.dir, 'v2'), seed);
    assert.equal((await run.go(V2, plan2)).copied, 2);
    assert.equal(run.logs.filter((line) => line === warning).length, 1, run.logs.join('\n'));
    const written = JSON.parse(await readFile(run.at('out/packs/test/manifest.json'), 'utf8')) as {files: PackFileEntry[]};
    assert.deepEqual(written.files.map((entry) => entry.sourcesHash), [undefined, undefined, sourcesHash('FakeLoop')]);
  });
});

test('pack --seed: a video from before BT.709 is rendered, not copied, on disk or in the seed; its PNG is reused', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pack-seed-color-'));
  try {
    const manifest: PackManifest = {name: 'test', items: [{composition: 'FakeLoop', formats: ['webm', 'mp4', 'png']}]};
    const plan = planPack(manifest, deps);
    const [webm, mp4, png] = plan.map((file) => file.output) as [string, string, string];
    await fsRun(path.join(dir, 'before')).go(manifest, plan);
    const folder = path.join(dir, 'before', 'out', 'packs', 'test');
    // The literals are what d39e9e8, the last commit whose videos came out in BT.601, recorded for these three files.
    const before: Record<string, string> = {
      webm: '865f80bffba5387816aa0798bf80d80e632222c8de7d3f4b4a36a3ec2660e3e3',
      mp4: 'cf055446e2d8af1864e0318877dfb6529adcabd60d0890ec39cf1bca697efb61',
      png: '8dd58e85b4563f6bdb404ebaec0219f12a29982d5605a79bf34e617b9abcab93',
    };
    await editManifest(path.join(folder, 'manifest.json'), (files) => {
      for (const entry of files) entry.propsHash = before[String(entry.format)];
    });

    const seed = await openSeed(folder, 'test', 'before');
    assert.match(dryRunReport({plan, existing: new Set(), seed, sourcesHash}), /^seed before: 1 file reused, 2 to render$/m);
    const next = fsRun(path.join(dir, 'next'), seed);
    const result = await next.go(manifest, plan);
    assert.deepEqual(next.exported, [webm, mp4]);
    assert.deepEqual([result.rendered, result.skipped, result.copied], [2, 0, 1]);

    // The same build resumed where it is: no pack ends with videos in two colors.
    const resumed = fsRun(path.join(dir, 'before'));
    const again = await resumed.go(manifest, plan);
    assert.deepEqual(resumed.exported, [webm, mp4]);
    assert.deepEqual([again.rendered, again.skipped], [2, 1]);
    assert.ok(resumed.logs.some((line) => line.endsWith(`${png}: already exists, skipping.`)), resumed.logs.join('\n'));
    // From here on they match: a third run renders nothing.
    const third = fsRun(path.join(dir, 'before'));
    assert.equal((await third.go(manifest, plan)).rendered, 0);
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('pack --seed: a zip entry whose bytes no longer match its CRC-32 is rendered, not reused', async () => {
  await withShipped(async (shipped) => {
    const target = relative(plan1[1]!);
    const entry = (await readZipEntries(shipped.zip)).find((zipEntry) => zipEntry.name === target)!;
    const handle = await open(shipped.zip, 'r+');
    try {
      // The data starts after the 30-byte local header and the name; one byte flipped, same size.
      const at = entry.offset + 30 + Buffer.byteLength(target) + 10;
      const byte = Buffer.alloc(1);
      await handle.read(byte, 0, 1, at);
      await handle.write(Buffer.from([byte[0]! ^ 0xff]), 0, 1, at);
    } finally {
      await handle.close();
    }
    const run = fsRun(path.join(shipped.dir, 'v2'), await openSeed(shipped.zip, 'test'));
    const result = await run.go(V2, plan2);
    assert.deepEqual(run.exported, [plan2[1]!.output, plan2[2]!.output]);
    assert.equal(result.copied, 1);
    assert.ok(run.logs.some((line) => line.includes(`${plan2[1]!.output}: Warning: the seed's copy failed`) && line.includes('CRC-32')), run.logs.join('\n'));
    assert.match(await readFile(run.at(plan2[1]!.output), 'utf8'), /^rendered /);
    assert.equal(existsSync(`${run.at(plan2[1]!.output)}.seed-partial`), false);
  });
});

test('pack --seed: a folder file whose size differs from its manifest entry is rendered', async () => {
  await withShipped(async (shipped) => {
    await editManifest(path.join(shipped.folder, 'manifest.json'), (files) => {
      (files[0]!.bytes as number) += 1;
    });
    const run = fsRun(path.join(shipped.dir, 'v2'), await openSeed(shipped.folder, 'test'));
    await run.go(V2, plan2);
    assert.deepEqual(run.exported, [plan2[0]!.output, plan2[2]!.output]);
  });
});

test('pack --seed: a zip with manifest.json inside seeds without the archived manifest beside it', async () => {
  await withShipped(async (shipped) => {
    const zip = path.join(shipped.dir, 'inside.zip');
    const sources = [...plan1.map((file) => ({name: relative(file), file: path.join(shipped.folder, relative(file))})),
      {name: 'manifest.json', file: path.join(shipped.folder, 'manifest.json')}];
    const handle = await open(zip, 'w');
    try {
      await streamZip(await measureSources(sources), async (chunk) => {await handle.write(chunk);});
    } finally {
      await handle.close();
    }
    const seed = await openSeed(zip, 'test');
    assert.deepEqual([...seed.entries.keys()], plan1.map((file) => file.output));
  });
});

test('pack --seed: refusals at start (missing path, no manifest, another pack, with --overwrite)', async () => {
  await withShipped(async (shipped) => {
    await assert.rejects(openSeed(path.join(shipped.dir, 'nothing.zip'), 'test', 'nothing.zip'), /Seed not found: nothing\.zip\. Give the folder/);
    const bare = path.join(shipped.dir, 'bare.zip');
    await copyFile(shipped.zip, bare);
    await assert.rejects(openSeed(bare, 'test'), /has no bare\.manifest\.json beside it and no manifest\.json inside/);
    await rm(path.join(shipped.folder, 'manifest.json'));
    await assert.rejects(openSeed(shipped.folder, 'test'), /has no manifest\.json/);
    const other = JSON.parse(await readFile(shipped.manifest, 'utf8')) as {name: string};
    other.name = 'other';
    await writeFile(shipped.manifest, JSON.stringify(other));
    await assert.rejects(openSeed(shipped.zip, 'test'), /manifest of pack "other", not "test"/);
  });
  assert.throws(() => checkSeedOptions('x.zip', true), /--seed copies .* Drop one of them/);
  assert.throws(() => checkSeedOptions(undefined, false, 'old'), /--seed-name needs --seed/);
  assert.throws(() => checkSeedOptions('x.zip', false, '../old'), /--seed-name takes the old pack name/);
  assert.doesNotThrow(() => checkSeedOptions('x.zip', false));
  assert.doesNotThrow(() => checkSeedOptions(undefined, true));
  const seed: PackSeed = {label: 'x', entries: new Map()};
  await assert.rejects(runPack({manifest: V2, plan: plan2, fullPlan: plan2, overwrite: true, deps, effects: fsRun('/nonexistent').effects, diskLabel: 'out', seed}),
    /Drop one of them/);
});

test('render:pack refuses --seed with --overwrite before reading the pack', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/pack.ts', 'no-such-pack', '--seed', 'x.zip', '--overwrite'], {cwd: root, encoding: 'utf8'});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^--seed copies the files that are missing/);
});

test('pack --seed: a seeded file keeps the disk floor against the seed entry\'s size, refused before the copy', async () => {
  const GiB = 1024 ** 3;
  // Above the start floor, and enough for the fake file's own render estimate, but not for the 3 GiB the seed's entry says.
  const free = START_MIN_FREE_BYTES + GiB / 2;
  const copies: string[] = [];
  const seed: PackSeed = {label: 'big', entries: new Map([[plan1[0]!.output, {file: relative(plan1[0]!), propsHash: packPropsHash(plan1[0]!), bytes: 3 * GiB} as PackFileEntry]])};
  const run = fsRun('/nonexistent');
  const effects: PackRunEffects = {
    ...run.effects, freeBytes: async () => free, exists: async () => false,
    seedFile: async (file) => {copies.push(file.output);},
    exportFile: async (file) => {copies.push(`render ${file.output}`);},
    writeManifest: async () => undefined, fileBytes: async () => 1, readJson: async () => null,
  };
  assert.ok(free - 3 * GiB < RUN_MIN_FREE_BYTES);
  await assert.rejects(runPack({manifest: V1, plan: plan1, fullPlan: plan1, overwrite: false, deps, effects, diskLabel: 'out', seed}),
    /Not enough free disk in out: 3\.5 GiB free, the next file needs up to 3\.0 GiB and 2\.0 GiB must stay free\./);
  assert.deepEqual(copies, [], 'nothing copied or rendered below the floor');
  // With room for it, the same seed is copied.
  const roomy = {...effects, freeBytes: async () => free + 3 * GiB};
  const result = await runPack({manifest: V1, plan: plan1, fullPlan: plan1, overwrite: false, deps, effects: roomy, diskLabel: 'out', seed});
  assert.equal(result.copied, 1);
  assert.equal(copies[0], plan1[0]!.output);
});

// The real scripts/pack.ts with --seed: the CLI reads the flag, opens the seed and hands it to the dry run and the run.
// The pack uses real compositions, its name is the test's own, and every planned file comes from a seed folder built
// here, so the run renders nothing; a render line ends the test at once, before the bundle.
const RENDER_LINE = /^\[\d+\/\d+\] out\/packs\/\S+$/m;

const cliSeed = async (t: {after: (fn: () => void) => void}, name: string, seeded: number, sourceName = name) => {
  // A new worktree has no .cache yet.
  await mkdir(path.join(root, '.cache'), {recursive: true});
  const scratch = await mkdtemp(path.join(root, '.cache', 'pack-seed-cli-'));
  t.after(() => {
    for (const dir of [scratch, path.join(root, 'out', 'packs', name), path.join(root, 'out', '.scratch', 'packs', name)]) rmSync(dir, {recursive: true, force: true});
  });
  const manifest = {name, items: sourceName === name
    ? [{composition: 'ChatLoop', formats: ['png', 'webm']}]
    : [{composition: 'BorderLoop', sizes: ['webcam-16x9'], formats: ['webm'], variant: 'old-kit'}]};
  const manifestFile = path.join(scratch, `${name}.json`);
  await writeFile(manifestFile, JSON.stringify(manifest));
  const plan = planPack(parsePackManifest(manifest), realPackDeps);
  assert.equal(plan.length, 2);
  const seedDir = path.join(scratch, 'seed');
  const files = [];
  const original = planPack(parsePackManifest({...manifest, name: sourceName}), realPackDeps);
  for (const file of original.slice(0, seeded)) {
    const relativeFile = path.posix.relative(`out/packs/${sourceName}`, file.output);
    const bytes = Buffer.from(`seeded ${relativeFile} `.repeat(200));
    await mkdir(path.dirname(path.join(seedDir, relativeFile)), {recursive: true});
    await writeFile(path.join(seedDir, relativeFile), bytes);
    const mask = file.mask && path.posix.relative(`out/packs/${sourceName}`, file.mask);
    files.push({file: relativeFile, propsHash: packPropsHash(file), bytes: bytes.length, mask});
  }
  await writeFile(path.join(seedDir, 'manifest.json'), JSON.stringify({name: sourceName, profile: 'master', files}));
  const freeFile = path.join(scratch, 'free');
  await writeFile(freeFile, String(100 * 1024 ** 3));
  const env: NodeJS.ProcessEnv = {...process.env, RENDER_SLOT_DIR: path.join(scratch, 'render-slot'), FAKE_FREE_FILE: freeFile};
  delete env[HELD_ENV];
  // Relative to the repo, as typed: the label the output repeats.
  const label = path.relative(root, seedDir);
  const run = async (args: string[], useSeed = true) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', path.join(root, 'tests/helpers/fake-disk.ts'), 'scripts/pack.ts', manifestFile, ...(useSeed ? ['--seed', label] : []), ...args],
      {cwd: root, env, stdio: ['ignore', 'pipe', 'pipe']});
    t.after(() => {child.kill('SIGKILL');});
    let stdout = '';
    let stderr = '';
    let rendering = false;
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      if (!rendering && RENDER_LINE.test(stdout)) {
        rendering = true;
        child.kill('SIGKILL');
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {stderr += chunk.toString();});
    const code = await new Promise<number | null>((resolve) => {child.on('exit', (exitCode) => resolve(exitCode));});
    assert.equal(rendering, false, `it started a render:\n${stdout}`);
    return {code, stdout, stderr};
  };
  return {plan, label, seedDir, files, run};
};

test('render:pack --seed-name preserves every SHA, rewrites the mask link and leaves nothing to render without the seed', async (t) => {
  const name = 'bgc-seed-cli-rename';
  const cli = await cliSeed(t, name, 2, 'old-kit');
  const result = await cli.run(['--seed-name', 'old-kit']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /0 exported, 0 skipped, 2 copied/);
  const folder = path.join(root, 'out', 'packs', name);
  const written = JSON.parse(await readFile(path.join(folder, 'manifest.json'), 'utf8')) as {name: string; files: PackFileEntry[]};
  assert.equal(written.name, name);
  assert.equal(written.files[0]!.mask, `masks/${name}-webcam-16x9-mask.png`);
  const sha = async (file: string) => createHash('sha256').update(await readFile(file)).digest('hex');
  for (const [index, file] of cli.plan.entries()) {
    const entry = written.files[index]!;
    assert.equal(entry.file, path.posix.relative(`out/packs/${name}`, file.output));
    assert.equal(entry.propsHash, packPropsHash(file));
    assert.equal(await sha(path.join(folder, entry.file)), await sha(path.join(cli.seedDir, cli.files[index]!.file)));
  }
  const dry = await cli.run(['--dry-run'], false);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /left to render: 0 files/);
});

test('render:pack --dry-run --seed: the CLI hands the seed to the dry run, which says what is reused', async (t) => {
  const cli = await cliSeed(t, 'bgc-seed-cli-dry', 1);
  const {code, stdout, stderr} = await cli.run(['--dry-run']);
  assert.equal(code, 0, stderr);
  assert.ok(stdout.split('\n').includes(`seed ${cli.label}: 1 file reused, 1 to render`), stdout);
  assert.ok(stdout.split('\n').some((line) => line.startsWith(`${cli.plan[0]!.output}  `) && line.endsWith(' (from seed)')), stdout);
  assert.equal(existsSync(path.join(root, 'out', 'packs', 'bgc-seed-cli-dry')), false, 'a dry run writes nothing');
});

test('render:pack --seed: the CLI hands the seed to the run, which copies every file and renders none', async (t) => {
  const cli = await cliSeed(t, 'bgc-seed-cli-run', 2);
  const {code, stdout, stderr} = await cli.run([]);
  assert.equal(code, 0, `${stdout}\n${stderr}`);
  assert.match(stdout, new RegExp(`^Pack bgc-seed-cli-run: 0 exported, 0 skipped, 2 copied from the seed ${cli.label.replaceAll('.', '\\.')}\\. Manifest: out/packs/bgc-seed-cli-run/manifest\\.json$`, 'm'));
  for (const file of cli.plan) {
    const relativeFile = path.posix.relative('out/packs/bgc-seed-cli-run', file.output);
    assert.deepEqual(await readFile(path.join(root, file.output)), await readFile(path.join(cli.seedDir, relativeFile)), relativeFile);
  }
  const written = JSON.parse(await readFile(path.join(root, 'out/packs/bgc-seed-cli-run/manifest.json'), 'utf8')) as {files: {propsHash?: string}[]};
  assert.deepEqual(written.files.map((entry) => entry.propsHash).sort(), cli.plan.map(packPropsHash).sort());
});

test('zip reader: ZIP64 end records and extra field give the real sizes and offset', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'zip64-'));
  try {
    const name = Buffer.from('a.webm');
    const data = Buffer.from('hello');
    const prefix = Buffer.from('padding');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(0x3610a686, 14);
    local.writeUInt32LE(5, 18);
    local.writeUInt32LE(5, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(0x3610a686, 16);
    central.writeUInt32LE(0xffffffff, 20);
    central.writeUInt32LE(0xffffffff, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(28, 30);
    central.writeUInt32LE(0xffffffff, 42);
    const extra = Buffer.alloc(28);
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(24, 2);
    extra.writeBigUInt64LE(5n, 4);
    extra.writeBigUInt64LE(5n, 12);
    extra.writeBigUInt64LE(BigInt(prefix.length), 20);
    const centralOffset = prefix.length + local.length + name.length + data.length;
    const centralSize = central.length + name.length + extra.length;
    const end64 = Buffer.alloc(56);
    end64.writeUInt32LE(0x06064b50, 0);
    end64.writeBigUInt64LE(44n, 4);
    end64.writeBigUInt64LE(1n, 24);
    end64.writeBigUInt64LE(1n, 32);
    end64.writeBigUInt64LE(BigInt(centralSize), 40);
    end64.writeBigUInt64LE(BigInt(centralOffset), 48);
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    locator.writeBigUInt64LE(BigInt(centralOffset + centralSize), 8);
    locator.writeUInt32LE(1, 16);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0xffff, 8);
    end.writeUInt16LE(0xffff, 10);
    end.writeUInt32LE(0xffffffff, 12);
    end.writeUInt32LE(0xffffffff, 16);
    const file = path.join(dir, 'z64.zip');
    await writeFile(file, Buffer.concat([prefix, local, name, data, central, name, extra, end64, locator, end]));
    const entries = await readZipEntries(file);
    assert.deepEqual(entries, [{name: 'a.webm', method: 0, crc: 0x3610a686, size: 5, compressedSize: 5, offset: prefix.length}]);
    const chunks: Buffer[] = [];
    await streamZipEntry(file, entries[0]!, async (chunk) => {chunks.push(chunk);});
    assert.equal(Buffer.concat(chunks).toString(), 'hello');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});
