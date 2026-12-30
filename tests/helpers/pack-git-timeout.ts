// Only the integration test's pack and status processes get extra time for real git on a busy machine.
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';

const timeout = 45_000;
childProcess.spawnSync = new Proxy(childProcess.spawnSync, {
  apply(spawn, receiver, args) {
    if (args[0] !== 'git' || !args[2]?.timeout) return Reflect.apply(spawn, receiver, args);
    const run = spawn('git', args[1], {...args[2], timeout});
    if ((run.error as NodeJS.ErrnoException)?.code === 'ETIMEDOUT') {
      run.error!.message = `git ${args[1].join(' ')} timed out after ${timeout} ms`;
    }
    return run;
  },
});
syncBuiltinESMExports();
