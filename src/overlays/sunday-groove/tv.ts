/** The wooden TV round a game: the cabinet, and on its top band the speaker's cloth, three stripes, three knobs and a lamp. */
import {FRAME_LINE, frameShadow, lightPaths, shellPath, stripePath, tvBody, tvPanel, type FrameBox} from './geometry-frame';
import {circle, colorOf, inkOf, mix, outline, path, wood} from './ink';
import {WARM, type Scheme} from './palette';
import {cloth, knobs, runningLight, type RunningLight} from './parts';

/** The light on a painted stroke: the paint, most of the way to white. */
export const PAINT_LIGHT = 0.6;

export const tvArt = (scheme: Scheme, frame: FrameBox) => {
  const body = tvBody(frame), d = shellPath(body), ink = inkOf(scheme), {x, y} = frameShadow('tv', false), panel = tvPanel(frame.width), {stripes, lamp} = panel;
  return path(d, ink, ink, FRAME_LINE, `transform="translate(${x} ${y})"`)
    + wood(d, body, scheme, {line: FRAME_LINE})
    + cloth(panel.cloth, panel.clothCorner, scheme)
    + stripes.y.map((at, i) => path(stripePath(stripes, at), colorOf(scheme, stripes.tints[i]!))).join('')
    + knobs(panel.knobs.x, panel.knobs.y, panel.knobs.radius, scheme, panel.knobs.gap)
    + circle(lamp.x, lamp.y, lamp.radius, colorOf(scheme, WARM), outline(ink, 3));
};
export const tvLights = (scheme: Scheme, frame: FrameBox): RunningLight[] => {
  const {stripes} = tvPanel(frame.width);
  return lightPaths(frame, false).map((d, i) => runningLight(d, stripes.line, mix(colorOf(scheme, stripes.tints[i]!), '#FFFFFF', PAINT_LIGHT)));
};
