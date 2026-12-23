// Loaded with --import before scripts/pack.ts by tests/pack-give-way.test.ts: Date.now runs ahead of the real clock by
// the ms in the file FAKE_CLOCK_FILE names, read at each call, so a test takes a wait of hours to its limit at once.
// To the slot's queue it is a sleep of the Mac, after which no ticket is judged silent for a minute.
import {readFileSync} from 'node:fs';

const file = process.env.FAKE_CLOCK_FILE;
if (file === undefined) throw new Error('fake-clock needs FAKE_CLOCK_FILE.');
const realNow = Date.now;
Date.now = () => realNow() + Number(readFileSync(file, 'utf8'));
