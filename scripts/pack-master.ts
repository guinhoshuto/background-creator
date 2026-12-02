// A background pack's files made from an approved master video instead of a new render: the
// `master` of a pack item (scripts/pack-plan.ts). render:pack hands such a file here. The encoder
// settings are the render path's own: the profile's preset (getExportPreset, src/settings.ts)
// turned into FFmpeg arguments by the function Remotion's renderMedia uses for the same preset, so
// a transcoded file and a rendered one differ only in where the frames come from. The master is
// checked first (its sha256 against the manifest, then its size, rate and frame count against the
// plan), and the file is written in a scratch folder and published like an export.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {link, mkdir, mkdtemp, rename, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {getExportPreset} from '../src/settings';
import {SCRATCH_PREFIX, guardScratch} from './export';
import type {PlannedFile} from './pack-plan';
import {ffmpegPath, ffprobePath, runProcess} from './process';

/** The planned file fields a transcode reads. */
export type MasterFile = Pick<PlannedFile, 'output' | 'format' | 'exportProps' | 'profile' | 'canvas' | 'fps' | 'frames' | 'frame' | 'master'>;

type RemotionArgs = (string | string[] | null)[];
type GenerateFfmpegArgs = (options: {
  hasPreencoded: boolean; proResProfileName: string | null; pixelFormat: string; x264Preset: string | null;
  gopSize: number | null; codec: string; crf: number | null; videoBitrate: string | null;
  encodingMaxRate: string | null; encodingBufferSize: string | null; colorSpace: string | null;
  hardwareAcceleration: string; indent: boolean; logLevel: string;
}) => RemotionArgs;

/**
 * Remotion's own argument builder (dist/ffmpeg-args.js of @remotion/renderer). The package exports
 * only its entry points, so it is read by file path: a Remotion upgrade that moves it fails here,
 * and in tests/pack-master.test.ts, instead of encoding with other settings.
 */
const remotionFfmpegArgs = (): GenerateFfmpegArgs => {
  const require = createRequire(import.meta.url);
  const dist = path.join(path.dirname(require.resolve('@remotion/renderer/package.json')), 'dist');
  return (require(path.join(dist, 'ffmpeg-args.js')) as {generateFfmpegArgs: GenerateFfmpegArgs}).generateFfmpegArgs;
};

/**
 * The video encoder arguments of a planned MP4 or WebM: its profile's preset, exactly as
 * exportAsset hands it to renderMedia (software encoding, no GOP or color space of its own).
 */
export const masterEncoderArgs = (file: Pick<MasterFile, 'format' | 'exportProps' | 'profile'>): string[] => {
  const preset = getExportPreset({outputFormat: file.format, transparent: file.exportProps.transparent === true}, file.profile);
  if (preset.codec !== 'h264' && preset.codec !== 'vp9') {
    throw new Error(`A master gives mp4, webm and png; ${file.format} is rendered from the composition.`);
  }
  return remotionFfmpegArgs()({
    hasPreencoded: false, proResProfileName: null, pixelFormat: preset.pixelFormat,
    x264Preset: ('x264Preset' in preset ? preset.x264Preset : undefined) ?? null, gopSize: null, codec: preset.codec, crf: preset.crf,
    videoBitrate: null, encodingMaxRate: null, encodingBufferSize: null, colorSpace: null,
    hardwareAcceleration: 'disable', indent: false, logLevel: 'error',
  }).flat(2).filter((arg): arg is string => typeof arg === 'string' && arg.length > 0);
};

/**
 * The whole FFmpeg command for one file. A video takes every frame of the master through the
 * encoder, then what Remotion's stitcher adds to its output: no audio, no metadata carried over and,
 * in MP4, the index at the front (faststart). A still is the planned frame, decoded to RGB.
 */
export const transcodeArgs = (file: Pick<MasterFile, 'format' | 'exportProps' | 'profile' | 'frames' | 'frame'>, master: string, output: string): string[] => {
  const input = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', master];
  if (file.format === 'png') {
    return [...input, '-vf', `select=eq(n\\,${file.frame ?? 0})`, '-fps_mode', 'passthrough', '-frames:v', '1', '-y', output];
  }
  return [
    ...input, ...masterEncoderArgs(file), '-an', '-map_metadata', '-1',
    ...(file.format === 'mp4' ? ['-movflags', 'faststart'] : []),
    '-frames:v', String(file.frames), '-y', output,
  ];
};

/** What ffprobe says about the master's first video stream, every packet counted. */
export type MasterProbe = {width: number; height: number; fps: number; frames: number};

export const probeMaster = async (master: string): Promise<MasterProbe> => {
  const json = JSON.parse((await runProcess(ffprobePath(), [
    '-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=width,height,r_frame_rate,nb_read_packets', '-of', 'json', master,
  ])).toString()) as {streams?: {width?: number; height?: number; r_frame_rate?: string; nb_read_packets?: string}[]};
  const stream = json.streams?.[0];
  if (!stream) throw new Error(`The master ${master} has no video stream.`);
  const [numerator, denominator] = (stream.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: stream.width ?? 0, height: stream.height ?? 0,
    fps: (numerator ?? 0) / (denominator || 1), frames: Number(stream.nb_read_packets ?? 0),
  };
};

/** Where the master differs from the planned file; empty when it can stand for it. */
export const masterIssues = (probe: MasterProbe, file: Pick<MasterFile, 'canvas' | 'fps' | 'frames'>): string[] => [
  ...(probe.width === file.canvas.width && probe.height === file.canvas.height ? []
    : [`it is ${probe.width}×${probe.height}, the plan ${file.canvas.width}×${file.canvas.height}`]),
  ...(probe.fps === file.fps ? [] : [`it runs at ${probe.fps} fps, the plan at ${file.fps}`]),
  ...(probe.frames === file.frames ? [] : [`it has ${probe.frames} frames, the plan ${file.frames}`]),
];

export const fileSha256 = (file: string) => new Promise<string>((resolve, reject) => {
  const hash = createHash('sha256');
  createReadStream(file)
    .on('error', reject)
    .on('data', (chunk) => hash.update(chunk))
    .on('end', () => resolve(hash.digest('hex')));
});

/**
 * Writes one planned file from its master: refuses a master whose bytes are not the approved ones
 * or whose size, rate or length differ from the plan, before writing anything; then encodes into a
 * scratch folder (`scratchDirectory`, swept like an export's) and publishes the result at `output`.
 */
export const transcodeFromMaster = async ({file, masterPath, output, overwrite, scratchDirectory, log}: {
  file: MasterFile; masterPath: string; output: string; overwrite: boolean; scratchDirectory: string;
  log: (message: string) => void;
}) => {
  const master = file.master;
  if (master === undefined) throw new Error(`${file.output} has no master to transcode from.`);
  let sha256: string;
  try {
    sha256 = await fileSha256(masterPath);
  } catch (error) {
    throw new Error(`The master ${masterPath} cannot be read (${error instanceof Error ? error.message : String(error)}): mount the drive that holds it, or point "master.file" at a copy of the same bytes.`);
  }
  if (sha256 !== master.sha256) {
    throw new Error(`The master ${masterPath} has sha256 ${sha256}, not the ${master.sha256} the pack manifest records: it is not the approved video. Point "master.file" at the approved one; record another sha only for a video the owner approved.`);
  }
  const issues = masterIssues(await probeMaster(masterPath), file);
  if (issues.length > 0) throw new Error(`The master ${masterPath} cannot give ${file.output}: ${issues.join('; ')}.`);
  await mkdir(path.dirname(output), {recursive: true});
  await mkdir(scratchDirectory, {recursive: true});
  const scratch = await mkdtemp(path.join(scratchDirectory, SCRATCH_PREFIX));
  const releaseScratch = guardScratch(scratch);
  try {
    const temporary = path.join(scratch, `transcode.${file.format}`);
    log(`Transcoding from the master ${path.basename(masterPath)} (sha256 ${sha256.slice(0, 8)}).`);
    await runProcess(ffmpegPath(), transcodeArgs(file, masterPath, temporary));
    // Without --overwrite a link refuses an existing file, as exportAsset does.
    await (overwrite ? rename : link)(temporary, output);
    log(`Exported: ${output}`);
  } finally {
    releaseScratch();
    await rm(scratch, {recursive: true, force: true});
  }
};
