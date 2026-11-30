import {createReadStream} from 'node:fs';
import {open} from 'node:fs/promises';
import {crc32} from 'node:zlib';

/*
 * Reads a zip on disk without loading it: the end records and the central directory by file
 * offset, and one entry's bytes as a stream. Delivered zips may pass 4 GiB, so ZIP64 records
 * (end of central directory, its locator and the 0x0001 extra field) are read too. Only stored
 * entries (method 0) are copied: the pack zips are stored, and nothing here inflates.
 */

export class ZipReadError extends Error {}

const END_RECORD = 22;
const END_SIGNATURE = 0x06054b50;
const LOCATOR = 20;
const LOCATOR_SIGNATURE = 0x07064b50;
const END64_RECORD = 56;
const END64_SIGNATURE = 0x06064b50;
const CENTRAL_HEADER = 46;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_HEADER = 30;
const LOCAL_SIGNATURE = 0x04034b50;
const ZIP64_EXTRA = 0x0001;
/** The longest comment an end record carries: the tail read from the end covers it. */
const MAX_COMMENT = 0xffff;
const U32_MAX = 0xffffffff;
const U16_MAX = 0xffff;

export type ZipEntry = {name: string; method: number; crc: number; size: number; compressedSize: number; offset: number};
export type CentralDirectory = {count: number; centralOffset: number; centralSize: number};

/** A 64-bit field as a number: zips here stay far below 2^53 bytes. */
const readU64 = (buffer: Buffer, at: number) => {
  const value = buffer.readBigUInt64LE(at);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipReadError('A ZIP64 field is larger than this reader handles.');
  return Number(value);
};

/** Where the end record starts in `tail` (the last bytes of the file), scanning back over a comment; -1 when absent. */
export const findEndRecord = (tail: Buffer) => {
  for (let at = tail.length - END_RECORD; at >= 0 && at >= tail.length - END_RECORD - MAX_COMMENT; at--) {
    if (tail.readUInt32LE(at) === END_SIGNATURE && at + END_RECORD + tail.readUInt16LE(at + 20) === tail.length) return at;
  }
  return -1;
};

/** The central directory an end record points to (32-bit fields; 0xFFFF… means a ZIP64 record holds the value). */
export const parseEndRecord = (tail: Buffer, at: number): CentralDirectory & {zip64: boolean} => {
  const count = tail.readUInt16LE(at + 10);
  const centralSize = tail.readUInt32LE(at + 12);
  const centralOffset = tail.readUInt32LE(at + 16);
  return {count, centralSize, centralOffset, zip64: count === U16_MAX || centralSize === U32_MAX || centralOffset === U32_MAX};
};

/** The ZIP64 locator right before the end record: the file offset of the ZIP64 end record, or null without one. */
export const parseLocator = (tail: Buffer, endAt: number) => {
  const at = endAt - LOCATOR;
  if (at < 0 || tail.readUInt32LE(at) !== LOCATOR_SIGNATURE) return null;
  return readU64(tail, at + 8);
};

/** The ZIP64 end of central directory record (56 bytes from its signature). */
export const parseEnd64Record = (record: Buffer): CentralDirectory => {
  if (record.length < END64_RECORD || record.readUInt32LE(0) !== END64_SIGNATURE) throw new ZipReadError('The ZIP64 end record is missing where its locator points.');
  return {count: readU64(record, 32), centralSize: readU64(record, 40), centralOffset: readU64(record, 48)};
};

/**
 * The entries of a central directory held in `directory`, which starts at file offset `start`
 * (`centralOffset - start` is where the first header sits). Sizes and offsets saturated at
 * 0xFFFFFFFF are read from the entry's ZIP64 extra field, in the order the format sets.
 */
export const parseCentralDirectory = (directory: Buffer, {count, centralOffset}: Pick<CentralDirectory, 'count' | 'centralOffset'>, start = 0): ZipEntry[] => {
  const entries: ZipEntry[] = [];
  let at = centralOffset - start;
  for (let index = 0; index < count; index++) {
    if (at < 0 || at + CENTRAL_HEADER > directory.length || directory.readUInt32LE(at) !== CENTRAL_SIGNATURE) {
      throw new ZipReadError('The zip has a broken central directory.');
    }
    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);
    let size = directory.readUInt32LE(at + 24);
    let compressedSize = directory.readUInt32LE(at + 20);
    let offset = directory.readUInt32LE(at + 42);
    const extraStart = at + CENTRAL_HEADER + nameLength;
    if (size === U32_MAX || compressedSize === U32_MAX || offset === U32_MAX) {
      let field = extraStart;
      let found = false;
      while (field + 4 <= extraStart + extraLength) {
        const id = directory.readUInt16LE(field);
        const length = directory.readUInt16LE(field + 2);
        if (id === ZIP64_EXTRA) {
          let value = field + 4;
          const next = () => {
            if (value + 8 > field + 4 + length) throw new ZipReadError('The zip has a short ZIP64 extra field.');
            const read = readU64(directory, value);
            value += 8;
            return read;
          };
          if (size === U32_MAX) size = next();
          if (compressedSize === U32_MAX) compressedSize = next();
          if (offset === U32_MAX) offset = next();
          found = true;
          break;
        }
        field += 4 + length;
      }
      if (!found) throw new ZipReadError('The zip has an entry marked ZIP64 without its extra field.');
    }
    entries.push({
      name: directory.toString('utf8', at + CENTRAL_HEADER, at + CENTRAL_HEADER + nameLength),
      method: directory.readUInt16LE(at + 10), crc: directory.readUInt32LE(at + 16), size, compressedSize, offset,
    });
    at = extraStart + extraLength + commentLength;
  }
  return entries;
};

/** Every entry of a zip on disk, reading only its tail and its central directory. */
export const readZipEntries = async (file: string): Promise<ZipEntry[]> => {
  const handle = await open(file, 'r');
  try {
    const {size} = await handle.stat();
    const tailLength = Math.min(size, END_RECORD + MAX_COMMENT + LOCATOR);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, size - tailLength);
    const endAt = findEndRecord(tail);
    if (endAt < 0) throw new ZipReadError('The zip has no end record.');
    let directory: CentralDirectory = parseEndRecord(tail, endAt);
    const end64At = parseLocator(tail, endAt);
    if (end64At !== null) {
      const record = Buffer.alloc(END64_RECORD);
      await handle.read(record, 0, END64_RECORD, end64At);
      directory = parseEnd64Record(record);
    } else if (parseEndRecord(tail, endAt).zip64) {
      throw new ZipReadError('The zip marks ZIP64 values without a ZIP64 locator.');
    }
    if (directory.centralOffset + directory.centralSize > size) throw new ZipReadError('The zip\'s central directory points past its end.');
    const region = Buffer.alloc(directory.centralSize);
    await handle.read(region, 0, directory.centralSize, directory.centralOffset);
    return parseCentralDirectory(region, directory, directory.centralOffset);
  } finally {
    await handle.close();
  }
};

/** Where an entry's data starts: after its local header, whose name and extra lengths may differ from the central one. */
const dataOffset = async (file: string, entry: ZipEntry) => {
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(LOCAL_HEADER);
    const {bytesRead} = await handle.read(header, 0, LOCAL_HEADER, entry.offset);
    if (bytesRead < LOCAL_HEADER || header.readUInt32LE(0) !== LOCAL_SIGNATURE) throw new ZipReadError(`${entry.name}: no local header at its offset.`);
    return entry.offset + LOCAL_HEADER + header.readUInt16LE(26) + header.readUInt16LE(28);
  } finally {
    await handle.close();
  }
};

/**
 * Streams a stored entry's bytes to `write`, one chunk at a time, and checks the copy against the
 * central directory: the same size and the same CRC-32, or ZipReadError.
 */
export const streamZipEntry = async (file: string, entry: ZipEntry, write: (chunk: Buffer) => Promise<void>) => {
  if (entry.method !== 0) throw new ZipReadError(`${entry.name}: compressed (method ${entry.method}); only stored entries are read.`);
  const start = await dataOffset(file, entry);
  let size = 0;
  let crc = 0;
  if (entry.size > 0) {
    for await (const chunk of createReadStream(file, {start, end: start + entry.size - 1}) as AsyncIterable<Buffer>) {
      size += chunk.length;
      crc = crc32(chunk, crc);
      await write(chunk);
    }
  }
  if (size !== entry.size) throw new ZipReadError(`${entry.name}: read ${size} B of ${entry.size} B.`);
  if (crc !== entry.crc) throw new ZipReadError(`${entry.name}: CRC-32 does not match the central directory.`);
};
