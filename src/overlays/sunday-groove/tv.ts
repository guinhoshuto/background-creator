/** The wooden TV round a game: the cabinet, and on its top band the speaker's cloth, three stripes, three knobs and a lamp. */
import {FRAME_LINE, frameShadow, lightPaths, shellPath, stripePath, tvBody, tvPanel, woodTints, type FrameBox} from './geometry-frame';
import {circle, colorOf, inkOf, mix, outline, path, wood} from './ink';
import {CREAM, WARM, type Scheme, type Tint} from './palette';
import {KNOBS, cloth, runningLight, type RunningLight} from './parts';

/** The light on a painted stroke: the paint, most of the way to white. */
const PAINT_LIGHT = 0.6;
/** On cream it would not show: there it is a warm streak, as on the plastic's cream lip. */
export const stripeLight = (scheme: Scheme, tint: Tint) => (tint === CREAM ? colorOf(scheme, WARM) : mix(colorOf(scheme, tint), '#FFFFFF', PAINT_LIGHT));

/** Three knobs in the colours of the stripes, with the pointers of the kit's own (parts.ts). */
const panelKnobs = (scheme: Scheme, {x, y, radius, gap}: {x: number; y: number; radius: number; gap: number}) => KNOBS.map(({to: [dx, dy]}, i) =>
  circle(x + i * gap, y, radius, colorOf(scheme, woodTints(scheme)[i]!), outline(inkOf(scheme), 4))
    + path(`M${x + i * gap} ${y}l${Number((dx * radius).toFixed(2))} ${Number((dy * radius).toFixed(2))}`, 'none', inkOf(scheme), 4)).join('');

export const tvArt = (scheme: Scheme, frame: FrameBox) => {
  const body = tvBody(frame), d = shellPath(body), ink = inkOf(scheme), {x, y} = frameShadow('tv', false), panel = tvPanel(frame.width), {stripes, lamp} = panel;
  return path(d, ink, ink, FRAME_LINE, `transform="translate(${x} ${y})"`)
    + wood(d, body, scheme, {line: FRAME_LINE})
    + cloth(panel.cloth, panel.clothCorner, scheme)
    + stripes.y.map((at, i) => path(stripePath(stripes, at), colorOf(scheme, woodTints(scheme)[i]!))).join('')
    + panelKnobs(scheme, panel.knobs)
    + circle(lamp.x, lamp.y, lamp.radius, colorOf(scheme, WARM), outline(ink, 3));
};
export const tvLights = (scheme: Scheme, frame: FrameBox): RunningLight[] => {
  const {stripes} = tvPanel(frame.width);
  return lightPaths(frame, false).map((d, i) => runningLight(d, stripes.line, stripeLight(scheme, woodTints(scheme)[i]!)));
};
