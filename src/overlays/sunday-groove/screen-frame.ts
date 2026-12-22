/** The wood round a whole screen, drawn inwards from its edge, with the TV's three stripes on the top band. */
import {lightPaths, screenStripes, stripePath, type FrameBox} from './geometry-frame';
import {boxPath, colorOf, mix, path, wood} from './ink';
import type {Scheme} from './palette';
import {runningLight, type RunningLight} from './parts';
import {PAINT_LIGHT} from './tv';

export const screenArt = (scheme: Scheme, {width, height}: FrameBox) => {
  const stripes = screenStripes(width);
  return wood(boxPath(0, 0, width, height), {x: 0, y: 0, width, height}, scheme, {line: 0})
    + stripes.y.map((at, i) => path(stripePath(stripes, at), colorOf(scheme, stripes.tints[i]!))).join('');
};
export const screenLights = (scheme: Scheme, frame: FrameBox): RunningLight[] => {
  const {tints, line} = screenStripes(frame.width);
  return lightPaths(frame, false).map((d, i) => runningLight(d, line, mix(colorOf(scheme, tints[i]!), '#FFFFFF', PAINT_LIGHT)));
};
