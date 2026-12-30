// npm run pack:status (issue #43): the packs rendering now on this machine, whatever checkout they run from: files done
// and planned, files per hour, the time without the render slot, and whether the slot code they started with is still
// origin/main's. It only reads: ps and lsof for the processes, each pack's own log, the slot's queue and history, and
// the record each pack leaves (pack-code.ts). No side effects on import.
import {spawnSync} from 'node:child_process';
import {closeSync, fstatSync, openSync, readFileSync, readSync, realpathSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {PACK_CODE_FILES, codeHashes, comparePackCode, mainCode, readPackRecord, type MainCode, type PackCode} from './pack-code';
import {renderSlotHolder, renderSlotQueue, slotDir, slotHistory, type SlotEvent} from './render-slot';

const PACK_STATUS_HELP = `usage: npm run pack:status

Lists each render:pack running on this machine, from any checkout of this repo:
  files  done and planned in this run (skipped and copied files count as done), from its log, and the files
         it wrote per hour over the last 3 hours, or since it started
  slot   whether it holds the render slot or waits for it, and how long it has been without it since it
         started (the waits of --wait-disk count too)
  code   whether the scripts/pack-slot.ts, scripts/render-slot.ts, scripts/pack.ts and
         scripts/render-turn.ts it started with differ from the local origin/main, by content; a file
         that the pack did not record as it started cannot be compared, and the line says so

It fetches nothing: run it after the push, or after git fetch. A pack that differs keeps its code until
somebody updates its checkout and runs it again (finished files are skipped).`;

export const RATE_WINDOW_MS = 3 * 60 * 60_000;

export type Process = {pid: number; ppid: number; startedAt: number; command: string};

/** ps's etime, [[dd-]hh:]mm:ss, in ms. */
export const parseEtime = (text: string) => {
  const match = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text.trim());
  if (!match) return NaN;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0)) as [number, number, number, number];
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
};

/** `ps -axo pid=,ppid=,etime=,command=`. */
export const parseProcesses = (text: string, now: number): Process[] => text.split('\n').flatMap((line) => {
  const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
  return match ? [{pid: Number(match[1]), ppid: Number(match[2]), startedAt: now - parseEtime(match[3]!), command: match[4]!.trim()}] : [];
});

const PACK_SCRIPT = /^(?:.*\/)?scripts\/pack\.ts$/;

/** The pack.ts of a node command and the pack it names; undefined for any other command, and for --help and --dry-run. */
export const packCommand = (command: string): {script: string; pack: string} | undefined => {
  const [program = '', ...args] = command.split(/\s+/);
  if (path.basename(program) !== 'node') return undefined;
  const at = args.findIndex((arg) => PACK_SCRIPT.test(arg));
  if (at < 0) return undefined;
  const rest = args.slice(at + 1);
  if (rest.some((arg) => ['--dry-run', '--help', '-h'].includes(arg))) return undefined;
  const target = rest.find((arg, index) => !arg.startsWith('-') && !['--only', '--seed', '--seed-name', '--since'].includes(rest[index - 1] ?? ''));
  return target === undefined ? undefined : {script: args[at]!, pack: path.basename(target, '.json')};
};

/** The running packs: under `npx tsx`, only the process that runs the script, not the one that launched it. */
export const packProcesses = (processes: readonly Process[]) => {
  const packs = processes.flatMap((process) => {
    const found = packCommand(process.command);
    return found === undefined ? [] : [{...process, ...found}];
  });
  return packs.filter((pack) => !packs.some((other) => other.ppid === pack.pid));
};

/** `lsof -a -d cwd,1 -Fftn`: each process's folder, and the file its output goes to when it is one. */
export const parseLsof = (text: string) => {
  const found = new Map<number, {cwd?: string; log?: string}>();
  let entry: {cwd?: string; log?: string} = {};
  let fd = '';
  let type = '';
  for (const line of text.split('\n')) {
    const value = line.slice(1);
    if (line.startsWith('p')) found.set(Number(value), entry = {});
    else if (line.startsWith('f')) fd = value;
    else if (line.startsWith('t')) type = value;
    else if (line.startsWith('n') && fd === 'cwd') entry.cwd = value;
    else if (line.startsWith('n') && fd === '1' && type === 'REG') entry.log = value;
  }
  return found;
};

export type PackProgress = {done: number; planned: number; written: string[]};

const COUNTER_LINE = /^\[(\d+)\/(\d+)\] (out\/packs\/.+?)(?:: (.*))?$/;
/** What runPack, its export and pack-slot.ts log once the file of the last counter line is on disk. */
const FILE_ENDED = /^(?: {2}Exported: |render slot: a product job waits for it |waiting for disk: )/;

/**
 * The files of the last run in a log of render:pack (runPack, pack-plan.ts); undefined before its first file. A log can
 * hold several runs, one after the other: the line that ends a run, or the signal that stopped it, clears the count.
 */
export const packProgress = (log: string): PackProgress | undefined => {
  let progress: PackProgress | undefined;
  let last = {index: 0, file: ''};
  /** The file being rendered; `retry`: its copy from the seed failed, and a wait for disk comes before the render. */
  let current: {file: string; retry: boolean} | undefined;
  for (const line of log.split('\n')) {
    if (/^Pack \S+: \d+ exported, /.test(line) || /^received SIG[A-Z]+ at /.test(line)) {
      progress = undefined;
      current = undefined;
      continue;
    }
    const counter = COUNTER_LINE.exec(line);
    if (counter === null) {
      if (progress === undefined || current === undefined || !FILE_ENDED.test(line)) continue;
      if (current.retry && line.startsWith('waiting for disk: ')) continue;
      progress.done = last.index;
      progress.written.push(current.file);
      current = undefined;
      continue;
    }
    const [index, planned, file, note = ''] = [Number(counter[1]), Number(counter[2]), counter[3]!, counter[4]];
    // A run only counts up, and repeats a line only for the same file: anything else is another run, after a killed one.
    const goesOn = progress?.planned === planned && (index > last.index || (index === last.index && file === last.file));
    if (progress === undefined || !goesOn) progress = {done: 0, planned, written: []};
    else if (current !== undefined && current.file !== file) progress.written.push(current.file);
    last = {index, file};
    current = undefined;
    if (note.startsWith('already exists, skipping.')) progress.done = index;
    else if (note === 'copied from the seed.') {
      progress.done = index;
      progress.written.push(file);
    } else {
      progress.done = index - 1;
      current = {file, retry: note.endsWith('rendering it instead.')};
    }
  }
  return progress;
};

/** The files written per hour since `from`: `written` with their time on disk, undefined for one that is gone. */
export const filesPerHour = (times: readonly (number | undefined)[], from: number, now: number) =>
  times.filter((time) => time !== undefined && time >= from).length / Math.max((now - from) / 3_600_000, 1 / 60);

export type SlotTimes = {
  /** How long the pack has been without the slot since it started, the wait of now included. */
  withoutMs: number;
  /** How long it has been without it now; undefined while it holds it. */
  nowMs?: number;
  taken: number;
};

/** The pack's time without the slot, from the slot's own history: from its start to the first take, and from each release to the next take. */
export const slotTimes = (events: readonly SlotEvent[], pid: number, startedAt: number, now: number): SlotTimes => {
  let without: number | undefined = startedAt;
  let withoutMs = 0;
  let taken = 0;
  for (const event of events) {
    const at = Date.parse(event.hora);
    // ps gives the start to the second; an older event is another process's with the same pid.
    if (event.pid !== pid || at < startedAt - 1_000) continue;
    if (event.evento === 'toma') {
      if (without !== undefined) withoutMs += Math.max(0, at - without);
      without = undefined;
      taken += 1;
    } else if (event.evento === 'solta') without = at;
  }
  if (without === undefined) return {withoutMs, taken};
  return {withoutMs: withoutMs + now - without, nowMs: now - without, taken};
};

/** "45 min", "2 h 5 min". */
export const duration = (ms: number) => {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export type SlotState = {state: 'holds'} | {state: 'waits'; place: number; of: number} | {state: 'parent'; pid: number} | {state: 'neither'};

export type PackStatus = {
  pack: string; pid: number; startedAt: number; checkout: string; log?: string;
  progress?: PackProgress; perHour?: number; slot: SlotState; times: SlotTimes; code: PackCode;
};

const slotText = ({slot, times, startedAt}: PackStatus, now: number) => {
  // `render-slot run` holds it for the whole run.
  if (slot.state === 'parent') return `runs under the slot of its parent (pid ${slot.pid})`;
  const total = `without it ${duration(times.withoutMs)} of ${duration(now - startedAt)}, taken ${times.taken} ${times.taken === 1 ? 'time' : 'times'}`;
  if (slot.state === 'holds') return `holds it; ${total}`;
  const wait = duration(times.nowMs ?? 0);
  if (slot.state === 'waits') return `waiting for ${wait}, ${slot.place} of ${slot.of} in the queue; ${total}`;
  return `neither holds it nor waits in its queue, for ${wait} (starting, or a wait for disk); ${total}`;
};

const codeText = ({problem, differs, unknown, notRecorded = []}: PackCode) => {
  if (problem !== undefined) return `could not compare with origin/main: ${problem}`;
  const parts = [
    ...(differs.length === 0 ? [] : [`DIFFERS from origin/main: ${differs.join(', ')}`]),
    ...(unknown.length === 0 ? [] : [`not known, changed in the checkout after the pack started: ${unknown.join(', ')}`]),
    ...(notRecorded.length === 0 ? [] : [`cannot compare, not in the pack's record: ${notRecorded.join(', ')}`]),
  ];
  return parts.length === 0 ? 'same as origin/main' : parts.join('; ');
};

const filesText = ({progress, perHour, log, startedAt}: PackStatus, now: number) => {
  if (log === undefined) return 'not known: its output does not go to a file';
  if (progress === undefined) return 'none started yet';
  return `${progress.done} of ${progress.planned} done, ${(perHour ?? 0).toFixed(1)} files/h over the last ${duration(Math.min(RATE_WINDOW_MS, now - startedAt))}`;
};

export const packStatusText = (packs: readonly PackStatus[], main: MainCode | Error, now: number) => [
  main instanceof Error ? `origin/main: not compared, ${main.message}.` : `origin/main ${main.commit.slice(0, 7)}, as this checkout has it (nothing is fetched).`,
  ...(packs.length === 0 ? ['No render:pack is running.'] : packs.flatMap((pack) => [
    '',
    `${pack.pack} (pid ${pack.pid}, running for ${duration(now - pack.startedAt)})`,
    `  files  ${filesText(pack, now)}`,
    `  slot   ${slotText(pack, now)}`,
    `  code   ${codeText(pack.code)}`,
    `  in     ${pack.checkout}`,
    ...(pack.log === undefined ? [] : [`  log    ${pack.log}`]),
  ])),
].join('\n');

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

const run = (command: string, args: string[]) => {
  const result = spawnSync(command, args, {encoding: 'utf8', timeout: 20_000, maxBuffer: 64 * 1024 * 1024, env: {...process.env, LC_ALL: 'C'}});
  if (result.error) throw new Error(`${command} failed: ${result.error.message}`);
  return result.stdout;
};

const packageName = (root: string) => {
  try { return (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {name?: unknown}).name; } catch { return undefined; }
};

/** The log from `offset` on, where this run starts in it; all of it when the file was cut since. */
export const readLog = (file: string, offset = 0) => {
  let fd: number | undefined;
  try {
    fd = openSync(file, 'r');
    const size = fstatSync(fd).size;
    const from = offset <= size ? offset : 0;
    const buffer = Buffer.alloc(size - from);
    return buffer.toString('utf8', 0, readSync(fd, buffer, 0, buffer.length, from));
  } catch {
    return '';
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
};

const mtime = (file: string) => {
  try { return statSync(file).mtimeMs; } catch { return undefined; }
};

export const slotStateOf = (pid: number, processes: readonly Process[], dir: string): SlotState => {
  const holder = renderSlotHolder(dir)?.owner?.pid;
  if (holder === pid) return {state: 'holds'};
  const queue = renderSlotQueue(dir);
  const at = queue.findIndex((ticket) => ticket.pid === pid);
  if (at >= 0) return {state: 'waits', place: at + 1, of: queue.length};
  const parents = new Map(processes.map((process) => [process.pid, process.ppid]));
  for (let above = parents.get(pid); above !== undefined && above > 1; above = parents.get(above)) {
    if (above === holder) return {state: 'parent', pid: above};
  }
  return {state: 'neither'};
};

/** The packs running now, oldest first. */
export const runningPacks = (main: MainCode | Error, now: number, dir = slotDir()): PackStatus[] => {
  const processes = parseProcesses(run('ps', ['-axo', 'pid=,ppid=,etime=,command=']), now);
  const packs = packProcesses(processes);
  if (packs.length === 0) return [];
  const open = parseLsof(run('lsof', ['-nP', '-a', '-p', packs.map((pack) => pack.pid).join(','), '-d', 'cwd,1', '-Fftn']));
  const events = slotHistory(dir, Math.min(...packs.map((pack) => pack.startedAt)) - 1_000);
  const name = packageName(projectRoot);
  return packs.flatMap(({pid, startedAt, script, pack}): PackStatus[] => {
    const {cwd, log} = open.get(pid) ?? {};
    // Ended since ps, or another repo's scripts/pack.ts.
    if (cwd === undefined) return [];
    const checkout = path.dirname(path.dirname(path.resolve(cwd, script)));
    if (packageName(checkout) !== name) return [];
    const record = readPackRecord(checkout, pid, startedAt);
    const progress = log === undefined ? undefined : packProgress(readLog(log, record?.logOffset));
    const from = Math.max(startedAt, now - RATE_WINDOW_MS);
    return [{
      pack: record?.pack ?? pack, pid, startedAt, checkout,
      ...(log === undefined ? {} : {log}),
      ...(progress === undefined ? {} : {progress, perHour: filesPerHour(progress.written.map((file) => mtime(path.join(checkout, file))), from, now)}),
      slot: slotStateOf(pid, processes, dir),
      times: slotTimes(events, pid, startedAt, now),
      code: comparePackCode({
        main, ...(record === undefined ? {} : {record}),
        checkout: () => ({
          code: codeHashes(checkout),
          // The time of the last change of the inode, which a copy that keeps the mtime does not hide.
          changedSince: PACK_CODE_FILES.filter((file) => statSync(path.join(checkout, file)).ctimeMs > startedAt),
        }),
      }),
    }];
  }).sort((a, b) => a.startedAt - b.startedAt);
};

const main = () => {
  const {values} = parseArgs({args: process.argv.slice(2), options: {help: {type: 'boolean', short: 'h'}}});
  if (values.help) { console.log(PACK_STATUS_HELP); return; }
  let code: MainCode | Error;
  try { code = mainCode(projectRoot); } catch (error) { code = error instanceof Error ? error : new Error(String(error)); }
  // Before ps: a slow ps then puts a pack's start too early, never after its record.
  const now = Date.now();
  console.log(packStatusText(runningPacks(code, now), code, now));
};

const isMain = () => {
  try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};

if (isMain()) {
  try { main(); } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
