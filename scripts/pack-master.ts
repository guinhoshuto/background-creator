// A background pack's files made from an approved master video instead of a new render: the
// `master` of a pack item (scripts/pack-plan.ts). render:pack hands such a file here. The encoder
// settings are the render path's own: the profile's preset (getExportPreset, src/settings.ts)
// turned into FFmpeg arguments by the function Remotion's renderMedia uses for the same preset, so
// a transcoded file and a rendered one differ only in where the frames come from. Both leave in
// BT.709 (scripts/color-space.ts): a master in BT.601 is converted, one already in BT.709 is not.
// The master is checked first (its sha256 against the manifest, then its size, rate, frame count and
// color against the plan), and the file is written in a scratch folder and published like an export.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {link, mkdir, mkdtemp, rename, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {getExportPreset} from '../src/settings';
import {VIDEO_COLOR_SPACE} from './color-space';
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

/** The YUV matrices a master can be in, as FFmpeg names them; the last two are both BT.601. */
const MASTER_MATRICES = ['bt709', 'smpte170m', 'bt470bg'] as const;
export type MasterMatrix = (typeof MASTER_MATRICES)[number];

/**
 * The matrix of a master, from its color_space tag. One without a tag is BT.601: what Remotion 4 and FFmpeg write from
 * RGB frames unless told otherwise, the four Tokyo masters among them. Undefined for any other tag.
 */
export const masterMatrix = (colorSpace: string | null): MasterMatrix | undefined =>
  (colorSpace === null ? 'smpte170m' : MASTER_MATRICES.find((matrix) => matrix === colorSpace));

/**
 * The master's frames into BT.709. Only the matrix changes: primaries and transfer count as BT.709 already, as in the
 * filter Remotion gives a render. That filter is zscale, which reads RGB frames there and which Homebrew's FFmpeg does
 * not have; colorspace is in every FFmpeg, takes the master's matrix and keeps a flat color within 1 of 255.
 */
const toVideoColor = (matrix: MasterMatrix) =>
  `colorspace=all=${VIDEO_COLOR_SPACE}:range=tv:ispace=${matrix}:iprimaries=bt709:itrc=bt709`;

/**
 * The video encoder arguments of a planned MP4 or WebM: its profile's preset and color space, exactly
 * as exportAsset hands them to renderMedia (software encoding, no GOP of its own), with the color
 * conversion from the master's matrix in place of Remotion's.
 */
export const masterEncoderArgs = (file: Pick<MasterFile, 'format' | 'exportProps' | 'profile'>, matrix: MasterMatrix): string[] => {
  const preset = getExportPreset({outputFormat: file.format, transparent: file.exportProps.transparent === true}, file.profile);
  if (preset.codec !== 'h264' && preset.codec !== 'vp9') {
    throw new Error(`A master gives mp4, webm and png; ${file.format} is rendered from the composition.`);
  }
  return remotionFfmpegArgs()({
    hasPreencoded: false, proResProfileName: null, pixelFormat: preset.pixelFormat,
    x264Preset: ('x264Preset' in preset ? preset.x264Preset : undefined) ?? null, gopSize: null, codec: preset.codec, crf: preset.crf,
    videoBitrate: null, encodingMaxRate: null, encodingBufferSize: null, colorSpace: VIDEO_COLOR_SPACE,
    hardwareAcceleration: 'disable', indent: false, logLevel: 'error',
  }).flat(2).filter((arg): arg is string => typeof arg === 'string' && arg.length > 0)
    .map((arg) => (arg.startsWith('zscale=') ? toVideoColor(matrix) : arg));
};

/**
 * The whole FFmpeg command for one file. A video takes every frame of the master through the
 * encoder, then what Remotion's stitcher adds to its output: no audio, no metadata carried over and,
 * in MP4, the index at the front (faststart). A still is the planned frame, decoded to RGB (FFmpeg
 * reads the master's tag, and BT.601 without one, as masterMatrix does).
 */
export const transcodeArgs = (
  file: Pick<MasterFile, 'format' | 'exportProps' | 'profile' | 'frames' | 'frame'>, master: string, output: string, matrix: MasterMatrix,
): string[] => {
  const input = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', master];
  if (file.format === 'png') {
    return [...input, '-vf', `select=eq(n\\,${file.frame ?? 0})`, '-fps_mode', 'passthrough', '-frames:v', '1', '-y', output];
  }
  return [
    ...input, ...masterEncoderArgs(file, matrix), '-an', '-map_metadata', '-1',
    ...(file.format === 'mp4' ? ['-movflags', 'faststart'] : []),
    '-frames:v', String(file.frames), '-y', output,
  ];
};

/** What ffprobe says about the master's first video stream, every packet counted. */
export type MasterProbe = {
  width: number; height: number; fps: number; frames: number;
  /** Its color_space tag; null without one. */
  colorSpace: string | null;
};

export const probeMaster = async (master: string): Promise<MasterProbe> => {
  const json = JSON.parse((await runProcess(ffprobePath(), [
    '-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=width,height,r_frame_rate,nb_read_packets,color_space', '-of', 'json', master,
  ])).toString()) as {streams?: {width?: number; height?: number; r_frame_rate?: string; nb_read_packets?: string; color_space?: string}[]};
  const stream = json.streams?.[0];
  if (!stream) throw new Error(`The master ${master} has no video stream.`);
  const [numerator, denominator] = (stream.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: stream.width ?? 0, height: stream.height ?? 0,
    fps: (numerator ?? 0) / (denominator || 1), frames: Number(stream.nb_read_packets ?? 0),
    colorSpace: stream.color_space === undefined || stream.color_space === 'unknown' ? null : stream.color_space,
  };
};

/** Where the master differs from the planned file; empty when it can stand for it. */
export const masterIssues = (probe: MasterProbe, file: Pick<MasterFile, 'canvas' | 'fps' | 'frames'>): string[] => [
  ...(probe.width === file.canvas.width && probe.height === file.canvas.height ? []
    : [`it is ${probe.width}×${probe.height}, the plan ${file.canvas.width}×${file.canvas.height}`]),
  ...(probe.fps === file.fps ? [] : [`it runs at ${probe.fps} fps, the plan at ${file.fps}`]),
  ...(probe.frames === file.frames ? [] : [`it has ${probe.frames} frames, the plan ${file.frames}`]),
  ...(masterMatrix(probe.colorSpace) !== undefined ? []
    : [`its color space is ${probe.colorSpace}, and only ${MASTER_MATRICES.join(', ')} or none (read as BT.601) can be converted`]),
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
 * or whose size, rate, length or color differ from the plan, before writing anything; then encodes into a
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
  const probe = await probeMaster(masterPath);
  const issues = masterIssues(probe, file);
  if (issues.length > 0) throw new Error(`The master ${masterPath} cannot give ${file.output}: ${issues.join('; ')}.`);
  await mkdir(path.dirname(output), {recursive: true});
  await mkdir(scratchDirectory, {recursive: true});
  const scratch = await mkdtemp(path.join(scratchDirectory, SCRATCH_PREFIX));
  const releaseScratch = guardScratch(scratch);
  try {
    const temporary = path.join(scratch, `transcode.${file.format}`);
    log(`Transcoding from the master ${path.basename(masterPath)} (sha256 ${sha256.slice(0, 8)}).`);
    await runProcess(ffmpegPath(), transcodeArgs(file, masterPath, temporary, masterMatrix(probe.colorSpace)!));
    // Without --overwrite a link refuses an existing file, as exportAsset does.
    await (overwrite ? rename : link)(temporary, output);
    log(`Exported: ${output}`);
  } finally {
    releaseScratch();
    await rm(scratch, {recursive: true, force: true});
  }
};
