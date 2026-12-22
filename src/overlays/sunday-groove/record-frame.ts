/** The record round a round camera, which takes the place of its label: the grooves, two wedges of still light and a warm ring. */
import {FRAME_LINE, RECORD_GROOVES, RECORD_RING, bodySides, lightPaths, type FrameBox} from './geometry-frame';
import {circle, colorOf, grooveColor, inkOf, mix, outline, path, recordBlack} from './ink';
import {WARM, type Scheme} from './palette';
import {runningLight, type RunningLight} from './parts';

/** The wedges of light, as on the kit's other records: their middles and half their width, in radians. */
const WEDGES = [-0.7, -0.7 + Math.PI] as const, WEDGE_HALF = 0.2;

/** Turning grooves look still, so nothing on it turns: the light that runs on the ring is what moves. */
export const recordArt = (scheme: Scheme, {width}: FrameBox) => {
  const middle = width / 2, rim = middle + bodySides('record', false).left, lit = rim - FRAME_LINE / 2;
  const at = (angle: number) => `${(middle + Math.cos(angle) * lit).toFixed(2)} ${(middle + Math.sin(angle) * lit).toFixed(2)}`;
  return circle(middle, middle, rim, recordBlack(scheme), outline(inkOf(scheme), FRAME_LINE))
    + RECORD_GROOVES.map((out) => circle(middle, middle, middle + out, 'none', `${outline(grooveColor(scheme), 1.8)} opacity=".8"`)).join('')
    + WEDGES.map((angle) => path(`M${middle} ${middle}L${at(angle - WEDGE_HALF)}A${lit} ${lit} 0 0 1 ${at(angle + WEDGE_HALF)}z`, '#FFFFFF', 'none', 0, 'opacity=".13"')).join('')
    + circle(middle, middle, middle + RECORD_RING.out, 'none', outline(colorOf(scheme, WARM), RECORD_RING.width));
};
export const recordLights = (scheme: Scheme, frame: FrameBox): RunningLight[] =>
  lightPaths(frame, false).map((d) => runningLight(d, 4, mix(colorOf(scheme, WARM), '#FFFFFF', 0.6)));
