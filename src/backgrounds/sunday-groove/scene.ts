// The Sunday Groove screens: the wallpaper's clocks, the petals and what each screen moves, as pure functions of the frame.
// Frame N gives frame 0 again: every motion runs whole cycles.
import type {Clock} from '../../overlays/sunday-groove/motion';
import type {SundayGrooveLoopProps} from '../SundayGrooveLoop';
import {breakScreen} from './break';
import {ending} from './ending';
import type {Screen, SundayGrooveElement, SundayGrooveLayers} from './screen';
import {waiting} from './waiting';
import {wallpaperScene} from './wallpaper';

export type {SundayGrooveElement, SundayGrooveLayers} from './screen';

export const SCREENS: Readonly<Record<SundayGrooveLoopProps['scene'], Screen>> = {waiting, break: breakScreen, ending};

const clockOf = (props: SundayGrooveLoopProps, frame: number, frames: number): Clock => ({frame, frames, seconds: props.durationSeconds});

/** One frame of the scene, in drawing order. An angle and the rainbows' shift start over once per loop, on the same drawing. */
export const getSundayGrooveScene = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number): SundayGrooveElement[] =>
  [...wallpaperScene(props, frame, durationInFrames), ...SCREENS[props.scene].scene(props, clockOf(props, frame, durationInFrames))];

export const getSundayGrooveLayers = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number): SundayGrooveLayers => {
  const clock = clockOf(props, frame, durationInFrames);
  return SCREENS[props.scene].layers(props, SCREENS[props.scene].scene(props, clock), clock);
};
