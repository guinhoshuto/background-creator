// The grain as plates: one PNG per grained part, baked from the same drawing and the same filter by
// scripts/pen-pal-plates.ts, near the size each row of the crowd uses. The plate sits inside the part's own
// group, so the grain travels with the drawing. The PNGs are public/pen-pal/<row>/<key>.png.
import {staticFile} from 'remotion';
import type {Grain} from './stamps';
import manifest from './plates.json';

export type PlateRow = 'back' | 'front';
/** A plate's file name and its box in the part's own units. */
export type Plate = {x: number; y: number; w: number; h: number};
export type PlateManifest = Record<PlateRow, Record<string, Plate>>;

/** FNV-1a of what the grain depends on: the path, its darker tone and its gradient. */
export const plateKey = (d: string, shade: string, gradient: string) => {
  let hash = 0x811c9dc5;
  for (const char of `${gradient}|${shade}|${d}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const plateFile = (row: PlateRow, key: string) => `pen-pal/${row}/${key}.png`;

export const plateGrain = (row: PlateRow, plates: PlateManifest = manifest): Grain => (d, shade, gradient) => {
  const key = plateKey(d, shade, gradient);
  const plate = plates[row][key];
  if (!plate) throw new Error(`No ${row} grain plate for ${key}: run node --import tsx scripts/pen-pal-plates.ts.`);
  return `<image href="${staticFile(plateFile(row, key))}" x="${plate.x}" y="${plate.y}" width="${plate.w}" height="${plate.h}" preserveAspectRatio="none"/>`;
};
