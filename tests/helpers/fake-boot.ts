// Imported by tests/pack-give-way.test.ts: a Mac that booted an hour before the test file, for its process and, through
// NODE_OPTIONS, for every node process it starts. The slot drops an owner, a ticket or a --since from before the boot
// (Date.now() - os.uptime()), so with the Mac's own boot a test that says it queued 31 minutes ago failed on a Mac up for
// less than that (2026-12-28). An hour is longer than any wait those tests claim, and shorter than the jump to 241
// minutes, which has to take the uptime along (fake-clock.ts). FAKE_BOOT_MS is that boot, in ms since the epoch.
import os from 'node:os';

const now = Date.now;
process.env.FAKE_BOOT_MS ??= String(now() - 60 * 60_000);
const boot = Number(process.env.FAKE_BOOT_MS);
const load = `--import=${import.meta.url}`;
const options = process.env.NODE_OPTIONS ?? '';
if (!options.includes(load)) process.env.NODE_OPTIONS = `${options} ${load}`.trim();
Object.assign(os, {uptime: () => (now() - boot) / 1000});
