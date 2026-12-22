// The Sunday Groove screens: the wallpaper's clocks, the petals and what each screen moves, as pure functions of the frame.
// Frame N gives frame 0 again: every motion runs whole cycles.
import {boxPath, colorOf, inkOf, keepArt, wood, type Box} from '../../overlays/sunday-groove/ink';
import {fallingPetals, petalPose, type Clock} from '../../overlays/sunday-groove/motion';
import {CREAM, type Scheme} from '../../overlays/sunday-groove/palette';
import {box, petal, petalAt} from '../../overlays/sunday-groove/parts';
import type {SundayGrooveLoopProps} from '../SundayGrooveLoop';
import {type Screen, type SundayGrooveElement, type SundayGrooveLayers} from './screen';
import {wallpaperScene} from './wallpaper';

export type {SundayGrooveElement, SundayGrooveLayers} from './screen';

/** The petals of a seed: 10 past it, so the default seed 1 falls as in the approved motion test. */
export const petalsOf = (seed: number) => fallingPetals(seed + 10, 22);
export const petalScene = (props: SundayGrooveLoopProps, clock: Clock): SundayGrooveElement[] =>
  petalsOf(props.seed).map((one) => ({type: 'petal', ...petalPose(one, clock), scale: one.scale, opacity: 1}));

/** The sideboard and the thing that holds the text, as silhouettes: waiting.ts, break.ts and ending.ts bring the furniture. */
const silhouette = keepArt('screen', (scheme: Scheme, x: number, y: number, width: number, height: number) => ({
  back: wood(boxPath(-10, 878, 1940, 212), {x: -10, y: 878, width: 1940, height: 212}, scheme, {warmth: 0.2}),
  front: box({x: x - 40, y: y - 40, width: width + 80, height: height + 80}, inkOf(scheme), scheme, {radius: 40})
    + box({x: x - 12, y: y - 12, width: width + 24, height: height + 24}, colorOf(scheme, CREAM), scheme, {radius: 24, shadow: null}),
}));
const provisional = (text: Box): Screen => ({
  text,
  scene: petalScene,
  layers: ({scheme, seed}, scene): SundayGrooveLayers => {
    const falling = scene.filter(({type}) => type === 'petal'), petals = petalsOf(seed);
    return {
      ...silhouette(scheme, text.x, text.y, text.width, text.height),
      moving: petals.map(({outer, inner}, i) => {
        const {x, y, scale, angle} = falling[i]!;
        return petalAt(petal(scheme, outer, inner), Number(x), Number(y), Number(scale), Number(angle));
      }).join(''),
    };
  },
});

export const SCREENS: Readonly<Record<SundayGrooveLoopProps['scene'], Screen>> = {
  waiting: provisional({x: 606, y: 392, width: 560, height: 354}),
  break: provisional({x: 560, y: 206, width: 640, height: 470}),
  ending: provisional({x: 730, y: 385, width: 460, height: 270}),
};

const clockOf = (props: SundayGrooveLoopProps, frame: number, frames: number): Clock => ({frame, frames, seconds: props.durationSeconds});

/** One frame of the scene, in drawing order. A petal's `angle` starts over once per loop, a whole turn later. */
export const getSundayGrooveScene = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number): SundayGrooveElement[] =>
  [...wallpaperScene(props, frame, durationInFrames), ...SCREENS[props.scene].scene(props, clockOf(props, frame, durationInFrames))];

export const getSundayGrooveLayers = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number): SundayGrooveLayers => {
  const clock = clockOf(props, frame, durationInFrames);
  return SCREENS[props.scene].layers(props, SCREENS[props.scene].scene(props, clock), clock);
};
