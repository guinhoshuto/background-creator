// Loaded with --import before scripts/pack.ts by tests/pack-give-way.test.ts: Date.now runs ahead of the real clock by
// the ms in the file FAKE_CLOCK_FILE names, read at each call, so a test takes a wait of hours to its limit at once.
// To the slot's queue it is a sleep of the Mac, after which no ticket is judged silent for a minute.
// The uptime runs ahead with it, as on a Mac that slept, so the boot (Date.now() - os.uptime(), in the slot) stays
// where it was: with the uptime left behind, a jump longer than it put the boot after the slot's startedAt, and the pack
// took the slot from a live owner; the 4-hour test failed on every Mac up for less than 4 hours (2026-12-28).
import {readFileSync} from 'node:fs';
import os from 'node:os';

const file = process.env.FAKE_CLOCK_FILE;
if (file === undefined) throw new Error('fake-clock needs FAKE_CLOCK_FILE.');
const realNow = Date.now;
const uptime = os.uptime;
let ahead = 0;
const aheadMs = () => {
  // Empty between the truncation and the write of the test's writeFileSync: the clock stays where it was.
  const text = readFileSync(file, 'utf8');
  if (text !== '') ahead = Number(text);
  return ahead;
};
Date.now = () => realNow() + aheadMs();
Object.assign(os, {uptime: () => uptime() + aheadMs() / 1000});
