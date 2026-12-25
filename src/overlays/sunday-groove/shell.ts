/** The moulded plastic round a camera: a shell and its lip, one inside the other. */
import {FRAME_LINE, frameShadow, isCoolPlastic, plasticShell, shellPath, type FrameBox} from './geometry-frame';
import {colorOf, inkOf, mix, path} from './ink';
import {COOL, CREAM, MAIN, WARM, type Scheme} from './palette';
import {runningLight, type RunningLight} from './parts';

/** The contour between the shell and its lip. */
export const LIP_LINE = 5;

export const shellArt = (scheme: Scheme, frame: FrameBox, grid: boolean) => {
  const {body, lip} = plasticShell(frame, grid), ink = inkOf(scheme), {x, y} = frameShadow('plastic', grid), cool = isCoolPlastic(frame);
  return path(shellPath(body), ink, ink, FRAME_LINE, `transform="translate(${x} ${y})"`)
    + path(shellPath(body), colorOf(scheme, cool ? COOL : MAIN), ink, FRAME_LINE)
    + path(shellPath(lip), colorOf(scheme, cool ? CREAM : WARM));
};
/** The lip's contour goes over the light: where the lip tapers, the light slips under it. */
export const shellOver = (scheme: Scheme, frame: FrameBox, grid: boolean) => path(shellPath(plasticShell(frame, grid).lip), 'none', inkOf(scheme), LIP_LINE);
/** A light on the cream lip would not show, so there it is a warm streak. The grid's lip is thinner, and so is its light. */
export const shellLights = (scheme: Scheme, frame: FrameBox, grid: boolean): RunningLight[] => {
  const warm = colorOf(scheme, WARM);
  return [runningLight(shellPath(plasticShell(frame, grid).light), grid ? 3 : 4, isCoolPlastic(frame) ? warm : mix(warm, '#FFFFFF', 0.65))];
};
