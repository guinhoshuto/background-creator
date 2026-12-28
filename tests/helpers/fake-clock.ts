// Loaded with --import before scripts/pack.ts by tests/pack-give-way.test.ts: Date.now runs ahead of the real clock by
// the ms in the file FAKE_CLOCK_FILE names, read at each call, so a test takes a wait of hours to its limit at once.
// To the slot's queue it is a sleep of the Mac, after which no ticket is judged silent for a minute.
// The uptime runs ahead with it, as on a Mac that slept, so the boot (Date.now() - os.uptime(), in the slot) stays
// where it was: with the uptime left behind, a jump longer than it put the boot after the slot's startedAt, and the pack
// took the slot from a live owner; the 4-hour test failed on every Mac up for less than 4 hours (2026-12-28).
// The boot is a made-up one, FAKE_UPTIME_MINUTES (60) before this process, shorter than that test's jump: whether it
// passes or fails never depends on the Mac's own uptime.
import {readFileSync} from 'node:fs';
import os from 'node:os';

const file = process.env.FAKE_CLOCK_FILE;
if (file === undefined) throw new Error('fake-clock needs FAKE_CLOCK_FILE.');
const realNow = Date.now;
let ahead = 0;
Date.now = () => {
  // Empty between the truncation and the write of the test's writeFileSync: the clock stays where it was.
  const text = readFileSync(file, 'utf8');
  if (text !== '') ahead = Number(text);
  return realNow() + ahead;
};
const boot = realNow() - Number(process.env.FAKE_UPTIME_MINUTES ?? 60) * 60_000;
Object.assign(os, {uptime: () => (Date.now() - boot) / 1000});
