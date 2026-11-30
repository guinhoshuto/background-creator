import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {copyFile, mkdir, mkdtemp, open, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {measureSources, streamZip} from '../scripts/pack-contents';
import {dryRunReport, packPropsHash, planPack, runPack, type PackDeps, type PackManifest, type PackRunEffects, type PackSeed, type PlannedFile} from '../scripts/pack-plan';
import {checkSeedOptions, openSeed, type OpenSeed} from '../scripts/pack-seed';
import {readZipEntries, streamZipEntry} from '../scripts/zip-read';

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
    log: (message) => logs.push(message),
    ...(seed === undefined ? {} : {seedFile: (file, entry) => seed.copy(entry, at(file.output))}),
  };
  const go = (manifest: PackManifest, plan: readonly PlannedFile[]) =>
    runPack({manifest, plan, fullPlan: plan, overwrite: false, deps, effects, diskLabel: 'out', ...(seed === undefined ? {} : {seed})});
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
  test(`pack --seed (${kind}): v2 renders only the new file, copies the two shipped ones, and the dry run says so`, async () => {
    await withShipped(async (shipped) => {
      const seedPath = kind === 'zip' ? shipped.zip : shipped.folder;
      const seed = await openSeed(seedPath, 'test', 'the-seed');
      const run = fsRun(path.join(shipped.dir, 'v2'), seed);

      const dry = dryRunReport({plan: plan2, existing: new Set(), seed}).split('\n');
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
    const dry = dryRunReport({plan: plan2, existing: new Set(), seed});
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
    assert.match(dryRunReport({plan: plan2, existing: new Set([plan2[0]!.output]), seed: await openSeed(shipped.zip, 'test')}),
      /: 1 file reused, 1 to render, 1 already on disk$/m);
  });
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
