// What every screen of the listening room is: one frame of what moves, as plain numbers, and that frame drawn in four
// layers over the wallpaper. scene.ts picks the screen by the `scene` prop.
import type {Clock} from '../../overlays/sunday-groove/motion';
import type {Box} from '../../overlays/sunday-groove/ink';
import type {SundayGrooveLoopProps} from '../SundayGrooveLoop';

export type SundayGrooveElement = Record<string, string | number> & {type: string; opacity: number};

/**
 * One frame as SVG text, from the wallpaper out. `back` and `front` are the same strings on every frame: what lies flat
 * on the wall, and the furniture with the thing that holds the text. `moving` goes between them, so a petal in it falls
 * behind the furniture; `over` is what moves on the furniture and the petals in front of the room.
 */
export type SundayGrooveLayers = {back: string; moving: string; front: string; over: string};

export type Screen = {
  /** The blank place for the buyer's text: nothing is ever drawn over it. */
  text: Box;
  /** The whole blank face the text is on, contour left out: no petal crosses it in front. */
  face: Box;
  scene: (props: SundayGrooveLoopProps, clock: Clock) => SundayGrooveElement[];
  layers: (props: SundayGrooveLoopProps, scene: readonly SundayGrooveElement[], clock: Clock) => SundayGrooveLayers;
};

export const STAGE = {width: 1920, height: 1080} as const;

/** One number of every element of a type, in drawing order. */
export const readScene = (scene: readonly SundayGrooveElement[], type: string, key: string) =>
  scene.filter((element) => element.type === type).map((element) => Number(element[key]));
