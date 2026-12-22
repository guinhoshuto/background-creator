// What every screen of the Corner Store background is: one frame of what moves, as plain numbers, and that
// frame drawn in three layers. scene.ts picks the screen by the `scene` prop.
import type {Clock} from '../../overlays/corner-store/motion';
import type {CornerStoreLoopProps} from '../CornerStoreLoop';

export type CornerStoreElement = Record<string, string | number> & {type: string; opacity: number};

/** One frame as SVG text: `back` and `front` are the same strings on every frame, `moving` goes between them. */
export type CornerStoreLayers = {back: string; moving: string; front: string};

export type Screen = {
  scene: (props: CornerStoreLoopProps, clock: Clock) => CornerStoreElement[];
  layers: (props: CornerStoreLoopProps, scene: readonly CornerStoreElement[], clock: Clock) => CornerStoreLayers;
};

/** One number of every element of a type, in drawing order. */
export const readScene = (scene: readonly CornerStoreElement[], type: string, key: string) =>
  scene.filter((element) => element.type === type).map((element) => Number(element[key]));
