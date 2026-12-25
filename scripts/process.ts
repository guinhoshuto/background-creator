import {spawn} from 'node:child_process';

export const ffmpegPath = () => process.env.FFMPEG_PATH || 'ffmpeg';
export const ffprobePath = () => process.env.FFPROBE_PATH || 'ffprobe';

export const runProcess = (executable: string, args: string[]): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const child = spawn(executable, args, {windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    const chunks: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-12000);
    });
    child.on('error', (error) => reject(new Error(`Could not run ${executable}. Check the installation and the PATH. ${error.message}`)));
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`${executable} exited with code ${code}.\n${stderr}`));
      else resolve(Buffer.concat(chunks));
    });
  });

/** Resolves once everything written to `stream` so far has left the process, or its reader has gone (EPIPE). */
const drained = (stream: NodeJS.WriteStream) => new Promise<void>((resolve) => {
  stream.on('error', () => resolve());
  stream.write('', () => resolve());
});

/**
 * Ends the process with `code`, whatever is still open in it, once its output is out: process.exit alone drops what a
 * slow pipe has not read yet (65,536 of 500,001 bytes arrived, Node 26 on macOS).
 */
export const endProcess = async (code: number): Promise<never> => {
  await Promise.all([drained(process.stdout), drained(process.stderr)]);
  process.exit(code);
};

export type RunEnd = {
  /** The exit code of a run that failed (default 1). */
  exitCodeOf?: (error: unknown) => number;
  /** Runs last, on success and on failure, after the error's message. */
  finish?: () => void;
};

/**
 * Runs a script's `main` and ends the process: 0, or the error's message on stderr and `exitCodeOf(error)`. Setting
 * process.exitCode instead waits for whatever Remotion left open: on 2026-12-21 a finished render stayed alive for 14
 * minutes with its Chrome, and the machine check held every other render back for it (issues #37 and #40).
 */
export const runToEnd = async (main: () => Promise<unknown>, {exitCodeOf = () => 1, finish}: RunEnd = {}): Promise<never> => {
  let code = 0;
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    code = exitCodeOf(error);
  }
  finish?.();
  return endProcess(code);
};

/** Encoders and decoders the validators read alpha back with; the FFmpeg bundled with Remotion lacks them. */
export const missingCodecs = (encoders: string, decoders: string) => [
  ...['libvpx-vp9', 'prores_ks', 'gif'].filter((name) => !new RegExp(`\\b${name}\\b`).test(encoders)).map((name) => `encoder ${name}`),
  ...['libvpx-vp9', 'prores', 'gif', 'png'].filter((name) => !new RegExp(`\\b${name}\\b`).test(decoders)).map((name) => `decoder ${name}`),
];

/** Fails before any work when ffprobe is missing or ffmpeg cannot read every shipped format back. */
export const assertFullFfmpeg = async () => {
  await runProcess(ffprobePath(), ['-version']);
  const list = async (what: string) => (await runProcess(ffmpegPath(), ['-hide_banner', `-${what}`])).toString();
  const missing = missingCodecs(await list('encoders'), await list('decoders'));
  if (missing.length > 0) {
    throw new Error(`${ffmpegPath()} has no ${missing.join(', ')}. Use the full FFmpeg in /opt/homebrew/bin (set FFMPEG_PATH and FFPROBE_PATH).`);
  }
};
