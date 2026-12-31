// The machine check every repo on this Mac shares: ~/obsidian/AI/scripts/maquina_livre.py, in the
// owner's vault. It looks at other renders, the render slot, the game, free memory, swap and disk,
// with the machine's limits in one place, and exits 0 when the machine is free and 3 when a render
// should wait, with the reasons in English under `reasons` of its --json. Where the vault is not
// (another machine), `machineVerdict` answers null and the caller falls back to its own check.
// MACHINE_CHECK overrides the script's path (the tests use a fake one). With `outsideSlot`, it asks
// --fora-da-trava: the answer for a run about to wait for the render slot in its queue, which leaves out
// the slot, its queue and the renders of the slot owner's tree (all waited for in the queue).
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MACHINE_CHECK_ENV = 'MACHINE_CHECK';

export const machineCheckScript = () => process.env[MACHINE_CHECK_ENV] || path.join(os.homedir(), 'obsidian', 'AI', 'scripts', 'maquina_livre.py');

export type MachineVerdict = {free: boolean; reasons: string[]};

/** The check's --json answer, or null when `text` is not one. A busy answer always carries a reason. */
export const parseVerdict = (text: string): MachineVerdict | null => {
  let answer: {livre?: unknown; reasons?: unknown};
  try {
    answer = JSON.parse(text) as typeof answer;
  } catch {
    return null;
  }
  if (typeof answer.livre !== 'boolean' || !Array.isArray(answer.reasons)) return null;
  const reasons = answer.reasons.filter((reason): reason is string => typeof reason === 'string');
  if (answer.livre) return {free: true, reasons: []};
  return {free: false, reasons: reasons.length > 0 ? reasons : ['the machine check says to wait, without a reason']};
};

/** How long the check has to answer before its caller goes on without it. */
export const CHECK_TIMEOUT_MS = 60_000;

export type VerdictOptions = {
  /** Only what the render slot does not cover (--fora-da-trava), for a run that waits for the slot in its queue. */
  outsideSlot?: boolean;
  timeoutMs?: number;
};

/** `timedOut` tells a check that ran out of time from one that gave no answer: the verdict is null for both. */
export type CheckRun = {verdict: MachineVerdict | null; timedOut: boolean};

/** Runs the machine check, with `familyPid` and everything it started counted as this run's own work, never as another render. */
export const runMachineCheck = (familyPid = process.pid, script = machineCheckScript(), {outsideSlot = false, timeoutMs = CHECK_TIMEOUT_MS}: VerdictOptions = {}): CheckRun => {
  if (!existsSync(script)) return {verdict: null, timedOut: false};
  const args = [script, '--json', '--familia', String(familyPid), ...(outsideSlot ? ['--fora-da-trava'] : [])];
  let output: string;
  let timedOut = false;
  try {
    output = execFileSync('python3', args, {encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'ignore']});
  } catch (error) {
    // Exit 3 is the busy answer, with the JSON on stdout.
    output = String((error as {stdout?: unknown}).stdout ?? '');
    timedOut = (error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  }
  return {verdict: parseVerdict(output), timedOut};
};

/** The machine check's verdict. Null when the check is not on this machine or gave no answer in time. */
export const machineVerdict = (familyPid = process.pid, script = machineCheckScript(), options: VerdictOptions = {}): MachineVerdict | null =>
  runMachineCheck(familyPid, script, options).verdict;
