import type {OutputFormat} from '../src/settings';

/**
 * The colour every video leaves in: converted to BT.709 and tagged so (BGC-60, owner, 2026-12-25). Without it Remotion
 * 4 writes BT.601 with no tag, and OBS reads an untagged video as BT.709: in three finished Sunday Groove videos a flat
 * colour came out up to 10 of 255 away from the PNG of the same piece. Shared by the two encoders (scripts/export.ts,
 * scripts/pack-master.ts) and by the props hash (scripts/pack-plan.ts), so render:pack --seed never copies a video
 * made in another colour.
 */
export const VIDEO_COLOR_SPACE = 'bt709';

const VIDEO_FORMATS: readonly OutputFormat[] = ['mp4', 'webm', 'mov'];

/** The colour space of a format's files; undefined for PNG and GIF, which hold RGB. */
export const colorSpaceOf = (format: OutputFormat) => (VIDEO_FORMATS.includes(format) ? VIDEO_COLOR_SPACE : undefined);
