// The wallpaper of the room is the Groove background itself: its shader and its uniforms, in the scheme of the screen.
import {PALETTES} from '../../overlays/sunday-groove/palette';
import {getGrooveFragmentShader, getGrooveScene, getGrooveUniforms, type GrooveLoopProps} from '../GrooveLoop';
import type {SundayGrooveLoopProps} from '../SundayGrooveLoop';
import {STAGE, type SundayGrooveElement} from './screen';

/** The Groove background's props: the same as presets/groove-<pattern>-<scheme>.json, but for the file's format. */
export const wallpaperProps = ({scheme, pattern, seed, durationSeconds, outputFormat}: SundayGrooveLoopProps): GrooveLoopProps => {
  const {ink, colors, shades} = PALETTES[scheme];
  return {
    durationSeconds, seed, transparent: false, backgroundColor: ink, colors: [...colors], shades: [...shades], outputFormat, pattern, speed: 1, halftone: 1, grain: 0.5,
  };
};

export const getWallpaper = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number) => {
  const groove = wallpaperProps(props);
  return {
    fragmentShader: getGrooveFragmentShader(),
    uniforms: getGrooveUniforms(groove, getGrooveScene(groove, frame, durationInFrames), STAGE.width, STAGE.height),
  };
};

/** The wallpaper's own moving values, for the scene. */
export const wallpaperScene = (props: SundayGrooveLoopProps, frame: number, durationInFrames: number): SundayGrooveElement[] =>
  getGrooveScene(wallpaperProps(props), frame, durationInFrames).map(({kind, ...values}) => ({...values, type: `wall-${kind}`}) as SundayGrooveElement);
