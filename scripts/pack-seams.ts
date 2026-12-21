import {mkdir, mkdtemp, readFile} from 'node:fs/promises';
import path from 'node:path';
import {PNG} from 'pngjs';
import {ffmpegPath, ffprobePath, runProcess} from './process';
import {diffImages} from './stills-job';

/** Compare decoded transitions in presentation order, independent of the source stills verdict. */
export const measurePackSeams = async (file: string, format: 'mp4' | 'webm', frameCount: number, reportDir: string) => {
  const {frames} = JSON.parse((await runProcess(ffprobePath(), [
    '-v', 'error', '-select_streams', 'v:0', '-show_frames', '-show_entries', 'frame=key_frame', '-of', 'json', file,
  ])).toString()) as {frames: {key_frame: number}[]};
  if (frames.length !== frameCount || frames.length < 2) {
    throw new Error(`Decoded ${frames.length} frames for ${frameCount} packets. Expected one per packet and at least two frames.`);
  }
  const last = frames.length - 1;
  const internal = new Set([1, last]);
  const keyframe = frames.findIndex((frame, index) => index > 0 && frame.key_frame === 1);
  if (keyframe > 0) internal.add(keyframe);
  const indices = [...new Set([...internal].flatMap((to) => [to - 1, to]))].sort((a, b) => a - b);

  // A fresh directory keeps a short decode from picking up an earlier run's PNGs.
  await mkdir(reportDir, {recursive: true});
  const dir = await mkdtemp(path.join(reportDir, `${path.basename(file)}-seams-`));
  const decoder = format === 'webm' ? ['-c:v', 'libvpx-vp9'] : []; // Keep VP9 alpha.
  const select = indices.map((index) => `eq(n,${index})`).join('+');
  await runProcess(ffmpegPath(), [
    '-v', 'error', '-xerror', ...decoder, '-i', file, '-map', '0:v:0',
    '-vf', `select='${select}'`, '-fps_mode', 'passthrough', '-pix_fmt', 'rgba', path.join(dir, '%d.png'),
  ]);
  const sample = (index: number) => ({
    index, keyframe: frames[index].key_frame === 1,
    png: path.relative(reportDir, path.join(dir, `${indices.indexOf(index) + 1}.png`)),
  });
  const pair = async (start: number, end: number) => {
    const from = sample(start);
    const to = sample(end);
    const read = async (png: string) => PNG.sync.read(await readFile(path.join(reportDir, png)));
    return {from, to, diff: diffImages(await read(from.png), await read(to.png))};
  };
  const boundary = await pair(last, 0);
  const comparisons = [];
  for (const to of internal) comparisons.push(await pair(to - 1, to));
  return {boundary, internal: comparisons};
};
