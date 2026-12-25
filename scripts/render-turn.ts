// Waiting for this machine's turn to render: the machine free (the machine check shared by every repo,
// machine-check.ts, or the process list where it is missing) AND the machine-wide render slot
// (render-slot.ts) in hand. Kept free of the bundler and the renderer, so the
// tests import it as is.
//
// The order matters, in three steps, all within one total time limit:
// 1. Wait, holding nothing (no slot, no ticket in its queue), for what the slot does not cover
//    (outsideSlot: the machine check's --fora-da-trava): renders outside the slot owner's tree, the game,
//    the disk, and memory while the slot is free. A render that does not take the slot yet (a Chrome
//    another stills opened, the se-dev-kit CLI) may itself be waiting in the queue: waiting for it while
//    holding a ticket ahead of it would deadlock. The slot, its queue and the owner's own renders are
//    left to step 2: waiting for them outside the queue lost this run's place to a pack chain taking
//    the slot again between kits (HAR-61).
// 2. Take the slot in its queue, with `since`, the moment this run first asked for it.
// 3. With the slot held, the whole machine check (busy): memory, and a render that started meanwhile.
//    Busy, it waits up to HELD_GRACE_MS with the slot in hand: right after the render before it, memory
//    comes back within seconds, and giving the slot back then handed it to a pack chain's next kit,
//    which arrives in a second or two with no ticket ahead of it. The grace is bounded, so a render
//    outside the slot that waits in the queue (an open Chrome) cannot deadlock it. Still busy: release
//    the slot, sleep one poll (never a hot loop of take and release when step 1 says free and step 3
//    busy), wait as in step 1 and go back to the queue with the same `since`.
import {execFileSync} from 'node:child_process';
import {basename} from 'node:path';
import {machineVerdict} from './machine-check';
import {renderSlotHolder, type SlotHandle} from './render-slot';

/**
 * Heavy renders, the same list as PESADO in the shared machine check (maquina_livre.py; a test fails
 * while they differ), so the fallback sees what the check sees. Each one is searched in the full
 * command line: a headless Chrome, Remotion's own Chrome (chrome-headless-shell, whose path has no
 * capital C) and a Chrome driven over a pipe (Playwright, SE Widget Studio); the Remotion CLI only while
 * it renders (render, still, benchmark), not the studio, a bundle or a command that only names the word,
 * and its compositor; SE Widget Studio's CLI when it renders; Blender in the background (-b), since a
 * render from Blender's window is out of reach of a process list; ffmpeg writing many frames or encoding
 * video, not one frame. render:pack and validate:exports render only while they hold the slot, so a
 * run waiting for the slot never sees them here (busyOutsideSlot leaves the owner's tree out).
 */
export const HEAVY_PATTERNS = [
  String.raw`\bChrom(e|ium)\b.*--headless`,
  String.raw`headless[_-]shell`,
  String.raw`--remote-debugging-pipe`,
  String.raw`(?:node_modules/\.bin/remotion|@remotion/cli/remotion-cli\.js|(?:^|[\s/])(?:npx|npm\s+exec)\s+remotion)\s+(?:render|still|benchmark)(?:\s|$)`,
  String.raw`@remotion/compositor-[^/\s]+/remotion(?:\s|$)`,
  String.raw`dist/cli/index\.js\s+(render|record|capture)\b`,
  String.raw`^(?:\S*/)?[Bb]lender\s(?:.*\s)?(?:-b|--background)(?:\s|$)`,
  String.raw`^(?:\S*/)?ffmpeg\s(?!.*\s-(?:frames:v|vframes)\s+1(?:\s|$))` +
    String.raw`.*(?:\s-f\s+image2(?:\s|$)|%0?\d*d\.\w+|\s(?:libx26[45]|libvpx(?:-vp9)?|libaom-av1|libsvtav1|\w+_videotoolbox|prores\w*)(?:\s|$))`,
];
const HEAVY = HEAVY_PATTERNS.map((pattern) => new RegExp(pattern));

export type ProcessInfo = {pid: number; ppid: number; command: string};

/** `ps -o pid=,ppid=,command=` output as a list; a line without a pid, a ppid and a command is skipped. */
export const parseProcessList = (text: string): ProcessInfo[] => text.split('\n').flatMap((line) => {
  const match = /^\s*(\d+)\s+(\d+)\s+(\S.*)$/.exec(line);
  return match ? [{pid: Number(match[1]), ppid: Number(match[2]), command: match[3]}] : [];
});

// A shell or a search tool whose command line only mentions the pattern (the machine check's own
// `pgrep -fl 'Chrome.*headless|remotion|...'`, the shell that chains it before `npm run stills`, a
// watch loop) renders nothing: the work a shell starts shows up as a process of its own. So does
// caffeinate, which on macOS runs the command in its own pid and keeps a child with the same command
// line: a sibling of this run, not an ancestor. The same names as EMBRULHO in the machine check; Claude
// Code's grep shows up as ugrep. A login shell's leading dash is dropped.
export const WRAPPERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'pgrep', 'pkill', 'grep', 'egrep', 'ugrep', 'rg', 'caffeinate']);
const executable = (command: string) => basename(command.trimStart().split(/\s+/, 1)[0] ?? '').replace(/^-+/, '');

/** `root` and everything it started. Safe against ppid cycles. */
const treeOf = (processes: readonly ProcessInfo[], root: number) => {
  const children = new Map<number, number[]>();
  for (const {pid, ppid} of processes) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  const tree = new Set<number>();
  const pending = [root];
  for (let pid = pending.pop(); pid !== undefined; pid = pending.pop()) {
    if (tree.has(pid)) continue;
    tree.add(pid);
    pending.push(...(children.get(pid) ?? []));
  }
  return tree;
};

/** `selfPid`, the processes above it (below launchd) and everything it started. Safe against ppid cycles. */
const familyOf = (processes: readonly ProcessInfo[], selfPid: number) => {
  const parents = new Map(processes.map(({pid, ppid}) => [pid, ppid]));
  const own = treeOf(processes, selfPid);
  const ancestors = new Set<number>();
  for (let pid = parents.get(selfPid); pid !== undefined && pid > 1 && !ancestors.has(pid); pid = parents.get(pid)) ancestors.add(pid);
  return new Set([...own, ...ancestors]);
};

/**
 * The other heavy renders, as `${pid} ${command}` lines (the shape of `pgrep -fl`): processes whose
 * full command matches one of HEAVY_PATTERNS, except this run's own family and the wrappers above. The shell
 * that runs an agent's command is an ancestor, and its command line often contains the pattern (the
 * machine check chained before `npm run stills`): counting it made stills wait for itself. With
 * `slotOwnerPid`, the tree of the render slot's owner is left out too: its renders are waited for in
 * the slot's queue (busyOutsideSlot).
 */
export const otherRenders = (processes: readonly ProcessInfo[], selfPid: number, slotOwnerPid?: number): string[] => {
  const own = familyOf(processes, selfPid);
  const slotTree = slotOwnerPid === undefined ? new Set<number>() : treeOf(processes, slotOwnerPid);
  return processes
    .filter(({pid, command}) => !own.has(pid) && !slotTree.has(pid) && HEAVY.some((pattern) => pattern.test(command)) && !WRAPPERS.has(executable(command)))
    .map(({pid, command}) => `${pid} ${command}`);
};

/**
 * Why this run should wait now, one line per reason; empty when the machine is free. The machine
 * check shared by every repo (machine-check.ts) answers when it is on this machine: other renders,
 * the render slot, the game, free memory and disk. Elsewhere, the other heavy renders from `ps`
 * (macOS and Linux), as `${pid} ${command}` lines.
 */
export const busyProcesses = (verdict = machineVerdict): string[] => {
  const answer = verdict(process.pid);
  return answer ? answer.reasons : rendersFromPs();
};

/**
 * Why this run should wait before it asks for the render slot (step 1 at the top), one line per reason:
 * busyProcesses without the slot, its queue and the slot owner's tree, and without memory while another
 * process holds the slot. Elsewhere, the other heavy renders from `ps` outside the tree of the slot's
 * live owner.
 */
export const busyOutsideSlot = (verdict = machineVerdict, holder = renderSlotHolder): string[] => {
  const answer = verdict(process.pid, undefined, {outsideSlot: true});
  return answer ? answer.reasons : rendersFromPs(holder()?.owner?.pid);
};

const listProcesses = () => parseProcessList(execFileSync('ps', ['-Aww', '-o', 'pid=,ppid=,command='], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}));

const rendersFromPs = (slotOwnerPid?: number): string[] => {
  let list: ProcessInfo[];
  try {
    list = listProcesses();
  } catch {
    // Fails open: no list, nothing busy. The render slot still serializes the renders that take it.
    return [];
  }
  return otherRenders(list, process.pid, slotOwnerPid);
};

// Remotion's own Chrome (chrome-headless-shell, whose helpers run the same binary) and a Chrome for
// Testing with its helper apps.
const BROWSER = [/headless[_-]shell/, /\bChrom(e|ium)\b/];

/** The browsers below `selfPid`: a Chrome it launched and that Chrome's helpers, never `selfPid` itself. */
export const ownBrowsers = (processes: readonly ProcessInfo[], selfPid: number): ProcessInfo[] => {
  const tree = treeOf(processes, selfPid);
  return processes.filter(({pid, command}) => pid !== selfPid && tree.has(pid) && BROWSER.some((pattern) => pattern.test(command)));
};

export type BrowserKillEffects = {list: () => ProcessInfo[]; kill: (pid: number, signal: NodeJS.Signals) => void};

const pauseSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Kills this run's own browsers with SIGKILL, synchronously (a cleanup on Ctrl-C cannot wait), and
 * returns them (`killed`) and the ones still listed half a second later (`alive`; a killed child of this
 * run shows as `<defunct>` until Node reaps it, which no pattern matches). Remotion launches its Chrome
 * as the leader of its own process group and, when the launch times out (25 s in openBrowser), rejects
 * without killing it: on 2026-10-14 the Chrome of a stills whose launch timed out lived on after the
 * run gave the slot back, and the next render's launch timed out beside it (HAR-32). So the group goes
 * first, then the pid. Fails open: without `ps`, nothing is killed.
 */
export const killOwnBrowsers = (selfPid = process.pid, effects: Partial<BrowserKillEffects> = {}) => {
  const {list = listProcesses, kill = (pid, signal) => process.kill(pid, signal)} = effects;
  try {
    const killed = ownBrowsers(list(), selfPid);
    for (const {pid} of killed) {
      for (const target of [-pid, pid]) {
        try { kill(target, 'SIGKILL'); } catch { /* not a group leader, or already gone */ }
      }
    }
    let alive = killed.length === 0 ? [] : ownBrowsers(list(), selfPid);
    for (let round = 0; alive.length > 0 && round < 10; round++) {
      pauseSync(50);
      alive = ownBrowsers(list(), selfPid);
    }
    return {killed, alive};
  } catch {
    return {killed: [], alive: []};
  }
};

/**
 * The release a run registers for its render slot: its own browsers die first (killOwnBrowsers), then
 * the slot goes, so the next render never starts beside a Chrome this run left (HAR-32). One line
 * names what it killed.
 */
export const releaseAfterOwnBrowsers = (slot: SlotHandle, {kill = () => killOwnBrowsers(), log = (message: string) => console.log(message)} = {}) => () => {
  const {killed, alive} = kill();
  const pids = (processes: readonly ProcessInfo[]) => processes.map(({pid}) => pid).join(', ');
  if (killed.length > 0) log(`Killed the browser this run left open, before releasing the render slot: PID ${pids(killed)}.`);
  if (alive.length > 0) log(`Still alive after SIGKILL: PID ${pids(alive)}.`);
  slot.release();
};

/**
 * `slot` with a release that kills this run's own browsers first (releaseAfterOwnBrowsers), for every script that gives
 * the slot back while Remotion may have left one open (issue #40). Under a parent's slot it stays `inherited`: the
 * browsers die, and the parent keeps the slot.
 */
export const ownBrowsersFirst = (slot: SlotHandle, options: Parameters<typeof releaseAfterOwnBrowsers>[1] = {}): SlotHandle => ({
  inherited: slot.inherited,
  release: releaseAfterOwnBrowsers(slot, options),
});

export type TurnEffects = {
  /** Why to wait right now with the slot held, one line per reason (busyProcesses), never waiting; empty when free. */
  busy: () => string[];
  /** Why to wait before asking for the slot (busyOutsideSlot), never waiting; empty when free. */
  outsideSlot: () => string[];
  /**
   * Takes the render slot in its queue, waiting at most `waitLimitMs` (or failing at once when `wait` is
   * false). `since` is this run's place in the queue, the same on every round (render-slot.ts).
   */
  acquire: (options: {wait: boolean; waitLimitMs: number; since: number}) => Promise<SlotHandle>;
  sleep: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (message: string) => void;
  /** Runs with the slot held and the machine idle, e.g. the disk check; a throw releases the slot. */
  whileHeld?: () => void;
};

export type TurnOptions = {wait: boolean; limitMs?: number; pollMs?: number};

// Long enough to wait out a whole kit of another pack chain, which gives way between kits (render-slot.ts).
const TOTAL_LIMIT_MS = 4 * 60 * 60 * 1000;
const POLL_MS = 10_000;
// How long step 3 waits with the slot held before it gives the slot back (see the top).
export const HELD_GRACE_MS = 60_000;

const sample = (busy: readonly string[]) => busy.slice(0, 3).map((line) => `  ${line.slice(0, 140)}`).join('\n');

/**
 * Waits until no other render runs and the render slot is held, and returns the held slot. With
 * `wait: false` it fails at once instead of waiting, leaving the slot released.
 */
export const takeRenderTurn = async ({wait, limitMs = TOTAL_LIMIT_MS, pollMs = POLL_MS}: TurnOptions, effects: TurnEffects): Promise<SlotHandle> => {
  const now = effects.now ?? Date.now;
  const log = effects.log ?? ((message: string) => console.log(message));
  const deadline = now() + limitMs;
  const giveUp = () => new Error(`Gave up after ${Math.round(limitMs / 60_000)} minutes waiting for the other render to end.`);
  let warnedBusy = false;
  let warnedRetry = false;
  let since: number | undefined;
  for (;;) {
    // Step 1, holding nothing.
    for (let busy = effects.outsideSlot(); busy.length > 0; busy = effects.outsideSlot()) {
      if (!wait) throw new Error(`The machine is busy (one heavy render at a time):\n${sample(busy)}\nRun again when it is free, or drop --no-wait to wait for it.`);
      if (!warnedBusy) { log(`Waiting: the machine is busy (one heavy render at a time):\n${sample(busy)}`); warnedBusy = true; }
      if (now() >= deadline) throw giveUp();
      await effects.sleep(pollMs);
    }
    // Step 2: the place in the queue is fixed by the first round that gets here.
    since ??= now();
    const slot = await effects.acquire({wait, waitLimitMs: Math.max(0, deadline - now()), since});
    // Step 3, with the slot held, for at most HELD_GRACE_MS.
    let busy = effects.busy();
    for (const graceEnd = Math.min(now() + HELD_GRACE_MS, deadline); wait && busy.length > 0 && now() < graceEnd; busy = effects.busy()) {
      await effects.sleep(pollMs);
    }
    if (busy.length === 0) {
      try {
        effects.whileHeld?.();
      } catch (error) {
        slot.release();
        throw error;
      }
      return slot;
    }
    slot.release();
    if (!wait) throw new Error(`The machine got busy while this run took the render slot (one heavy render at a time):\n${sample(busy)}\nThe slot is released. Run again when it is free, or drop --no-wait to wait for it.`);
    if (!warnedRetry) { log(`Released the render slot: the machine got busy while waiting for it:\n${sample(busy)}\nWaiting until it is free, then taking the slot again.`); warnedRetry = true; }
    if (now() >= deadline) throw giveUp();
    await effects.sleep(pollMs);
  }
};
