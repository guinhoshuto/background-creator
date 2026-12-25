// What the three Sunday Groove layouts share, with zod: the refusals and the box in the file, which are the Corner Store's,
// and the speed of the light. The geometry itself is in geometry*.ts, free of zod.
import {reportSpeed, type AssetMotion} from '../shared';
import {lightSpeed} from './parts';

export {farthest, inFile, maxSides, refineArea, refineReach, wholeSides} from '../corner-store/layout';

/** The speed the light shows on a piece's stroke; every stroke of a piece carries it at the same one. */
export const lightMotion = (strokes: readonly string[], seconds: number): AssetMotion =>
  ({strokeSpeed: reportSpeed(lightSpeed(strokes[0]!, seconds)), fillSpeed: 0});
