// The security monitor round a camera: a cream case with a dark inner edge, a red light that blinks and
// the arm that holds it, from a flange on the wall or, on the grid's ceiling version, from the scene's top.
import {BLUE, BLUE_DARK, CREAM, boxPath, clipEvenOdd, halftone, keepArt, linearTone, path, roundRectPath} from './ink';
import {isGrid} from './layout';
import {ARM_CEILING_TOP, ARM_FLANGE_TOP, bodySides, cameraContour, cameraShadow, CORNER_SEAL, isCeiling, linePath} from './layout-frame';
import {blinkAt, sealAngle, type Clock} from './motion';
import {cameraSeal, ceilingArm, flatShadow, holed, light, lightAt, outsideWindow, runningLine, runningLineAt, sealAt} from './parts';
import type {CornerStoreFrameProps} from './schema';

type ArmEnd = 'none' | 'flange' | 'ceiling';
/** The blink starts three quarters in, so frame 0 shows the light on. */
const LED_DELAY = 0.75;

const monitorArt = keepArt('monitor', (w: number, h: number, grid: boolean, end: ArmEnd) => {
  const {left, top, right, bottom} = bodySides('monitor', grid);
  const contour = cameraContour(grid), bezel = grid ? 6 : 9;
  const shell = linePath('monitor', grid, w, h), window = boxPath(0, 0, w, h);
  const lip = roundRectPath(-bezel, -bezel, w + 2 * bezel, h + 2 * bezel, grid ? 9 : 12);
  // The light and the maker's strokes sit on the wider band: over the window on the grid, under it elsewhere.
  const bandY = grid ? -19 : h + 20, strokeX = grid ? 8 : 4;
  return {
    under: (end === 'none' ? '' : ceilingArm(w / 2, 4 - top, end === 'ceiling' ? ARM_CEILING_TOP : ARM_FLANGE_TOP, end))
      + outsideWindow(w, h, false, flatShadow(shell, cameraShadow(grid))) + holed(shell, window, CREAM)
      + clipEvenOdd(shell + window, halftone(CREAM, linearTone(w * 0.5, h * 0.4, w + right, h + bottom), -left, -top, w + left + right, h + top + bottom))
      + path(shell, 'none', BLUE, contour),
    line: runningLine(shell, contour),
    over: holed(lip, window, BLUE_DARK) + path(lip, 'none', BLUE, grid ? 3 : 4)
      + path(`M${strokeX} ${bandY}h${grid ? 26 : 40}M${grid ? 44 : 56} ${bandY}h${grid ? 10 : 14}`, 'none', BLUE, 4),
    led: light(w - (grid ? 10 : 4), bandY, grid ? 4 : 5, 'red'),
    // On the grid that corner faces the scene's edge, and the monitor goes without the seal.
    seal: end === 'none' || grid ? null : cameraSeal(w + CORNER_SEAL.x, CORNER_SEAL.y, CORNER_SEAL.radius, CORNER_SEAL.dot),
  };
});

export const monitorAt = (props: CornerStoreFrameProps, clock: Clock) => {
  const end = props.ornaments === 'none' ? 'none' : isCeiling(props) ? 'ceiling' : 'flange';
  const {under, line, over, led, seal} = monitorArt(props.width, props.height, isGrid(props), end);
  return under + runningLineAt(line, clock) + over + lightAt(led, blinkAt(clock, LED_DELAY)) + (seal ? sealAt(seal, sealAngle(clock)) : '');
};
