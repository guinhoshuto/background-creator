// For the processes that tests start and that would run for good: a test killed by SIGKILL runs no t.after, and what it
// had started stayed alive until the next boot (issue #46).

/** Ends this process soon after the one that started it is gone. The timer keeps nothing alive by itself. */
export const endWithParent = () => {
  const parent = process.ppid;
  // 1 (launchd) from the start: the parent died before this line.
  setInterval(() => { if (parent === 1 || process.ppid !== parent) process.exit(1); }, 200).unref();
};
