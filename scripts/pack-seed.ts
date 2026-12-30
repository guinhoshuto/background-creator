import {createReadStream} from 'node:fs';
import {mkdir, open, readFile, rename, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {SEED_PARTIAL_SUFFIX} from './export';
import {buyerPathPattern, packManifestSchema, SEED_WITH_OVERWRITE, type PackFileEntry, type PackSeed} from './pack-plan';
import {readZipEntries, streamZipEntry, type ZipEntry} from './zip-read';

/*
 * render:pack --seed <folder|zip> [--seed-name <old>]: an earlier build to copy unchanged files from.
 * - folder: an old out/packs/<name>/, with manifest.json and the files at their relative paths;
 * - zip: a delivery zip (stored entries at the zip root), with its manifest as
 *   <zip minus .zip>.manifest.json beside it (what ship:pack archives) or a manifest.json entry.
 * The zip is never read whole: its central directory and one entry at a time, by file offset.
 */

export class SeedError extends Error {}

/** A seed opened for a run: its entries for the planner, and the copy the run's seedFile effect calls. */
export type OpenSeed = PackSeed & {
  /** Copies the seed's file for `entry` to `destination` (absolute) through a temporary name, checked, then renamed. */
  copy: (entry: PackFileEntry, destination: string) => Promise<void>;
};

const SEED_WAY_OUT = 'Give the folder of an earlier build (out/packs/<pack>/) or a delivery zip with its <zip name>.manifest.json beside it.';

/** Refused before anything is read: one seed per run, and never with --overwrite. */
export const checkSeedOptions = (seed: string | undefined, overwrite: boolean, seedName?: string) => {
  if (seed !== undefined && overwrite) throw new SeedError(SEED_WITH_OVERWRITE);
  if (seedName !== undefined && seed === undefined) throw new SeedError('--seed-name needs --seed <folder|zip>.');
  if (seedName !== undefined && !packManifestSchema.shape.name.safeParse(seedName).success) {
    throw new SeedError('--seed-name takes the old pack name, using lowercase letters, digits and single hyphens.');
  }
};

const exists = async (file: string) => {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
};

/**
 * Writes what `fill` streams to `<destination>.seed-partial`, checks its size on disk (against what
 * was written and, when known, `expected`), then renames it into place; on any failure the partial goes.
 */
const writeChecked = async (destination: string, fill: (write: (chunk: Buffer) => Promise<void>) => Promise<number>, expected: number | undefined) => {
  await mkdir(path.dirname(destination), {recursive: true});
  const temporary = `${destination}${SEED_PARTIAL_SUFFIX}`;
  const handle = await open(temporary, 'w');
  try {
    let written = 0;
    try {
      written = await fill(async (chunk) => {
        await handle.write(chunk);
      });
    } finally {
      await handle.close();
    }
    const {size} = await stat(temporary);
    if (size !== written) throw new SeedError(`${path.basename(destination)}: wrote ${size} B of ${written} B.`);
    if (expected !== undefined && size !== expected) throw new SeedError(`${path.basename(destination)}: ${size} B, the seed's manifest says ${expected} B.`);
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, {force: true});
    throw error;
  }
};

const parseSeedManifest = (raw: unknown, where: string, pack: string) => {
  const data = raw as {name?: unknown; files?: unknown} | null;
  if (data === null || typeof data !== 'object' || !Array.isArray(data.files)) throw new SeedError(`${where} is not a pack manifest (no "files" list). ${SEED_WAY_OUT}`);
  if (data.name !== pack) throw new SeedError(`${where} is the manifest of pack "${String(data.name)}", not "${pack}". For a rename, pass --seed-name <old-name>. ${SEED_WAY_OUT}`);
  return data.files as PackFileEntry[];
};

const readJsonFile = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as unknown;

/**
 * Index by destination, retaining the original entry for folder reads and zip lookups.
 * Only the prefix of the buyer file changes, never its folder, size or variant.
 */
export const openSeed = async (seedPath: string, pack: string, label = seedPath, seedName = pack): Promise<OpenSeed> => {
  if (!await exists(seedPath)) throw new SeedError(`Seed not found: ${label}. ${SEED_WAY_OUT}`);
  const packRoot = path.posix.join('out', 'packs', pack);
  const keyed = (raw: unknown, where: string) => {
    const entries = new Map<string, PackFileEntry>();
    const pattern = buyerPathPattern(seedName);
    for (const entry of parseSeedManifest(raw, where, seedName)) {
      if (!pattern.test(entry.file)) continue;
      const {dir, base} = path.posix.parse(entry.file);
      entries.set(path.posix.join(packRoot, dir, pack + base.slice(seedName.length)), entry);
    }
    return entries;
  };

  if ((await stat(seedPath)).isDirectory()) {
    const manifestPath = path.join(seedPath, 'manifest.json');
    if (!await exists(manifestPath)) throw new SeedError(`The seed folder ${label} has no manifest.json. ${SEED_WAY_OUT}`);
    return {
      label, entries: keyed(await readJsonFile(manifestPath), `${label}/manifest.json`),
      copy: async (entry, destination) => {
        const source = path.join(seedPath, entry.file);
        const {size} = await stat(source);
        await writeChecked(destination, async (write) => {
          let read = 0;
          for await (const chunk of createReadStream(source) as AsyncIterable<Buffer>) {
            read += chunk.length;
            await write(chunk);
          }
          if (read !== size) throw new SeedError(`${entry.file}: read ${read} B of ${size} B.`);
          return read;
        }, entry.bytes ?? size);
      },
    };
  }

  if (!seedPath.endsWith('.zip')) throw new SeedError(`The seed ${label} is neither a folder nor a .zip. ${SEED_WAY_OUT}`);
  const zipEntries = new Map<string, ZipEntry>((await readZipEntries(seedPath)).map((entry) => [entry.name, entry]));
  const beside = `${seedPath.slice(0, -'.zip'.length)}.manifest.json`;
  let raw: unknown;
  let where: string;
  if (await exists(beside)) {
    raw = await readJsonFile(beside);
    where = path.basename(beside);
  } else {
    const inside = zipEntries.get('manifest.json');
    if (inside === undefined) throw new SeedError(`The seed zip ${label} has no ${path.basename(beside)} beside it and no manifest.json inside. ${SEED_WAY_OUT}`);
    // The manifest is small: the one entry read into memory.
    const chunks: Buffer[] = [];
    await streamZipEntry(seedPath, inside, async (chunk) => {chunks.push(chunk);});
    raw = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    where = `${label}:manifest.json`;
  }
  return {
    label, entries: keyed(raw, where),
    copy: async (entry, destination) => {
      const zipEntry = zipEntries.get(entry.file);
      if (zipEntry === undefined) throw new SeedError(`${entry.file} is not in the seed zip.`);
      if (entry.bytes !== undefined && entry.bytes !== zipEntry.size) {
        throw new SeedError(`${entry.file}: ${zipEntry.size} B in the zip, the seed's manifest says ${entry.bytes} B.`);
      }
      await writeChecked(destination, async (write) => {
        await streamZipEntry(seedPath, zipEntry, write);
        return zipEntry.size;
      }, zipEntry.size);
    },
  };
};
