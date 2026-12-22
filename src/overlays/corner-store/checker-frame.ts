// The checkered frame round a camera, rectangular or round, in whole cells: no cell is cut at the corners,
// nor where the ring closes.
import {
  BLUE, CREAM, RED, boxPath, circle, circlePath, clipEvenOdd, keepArt, outline, path, ringSlicePath, wholeChecker,
} from './ink';
import {isGrid} from './layout';
import {bodySides, cameraContour, cameraShadow, CORNER_SEAL, GRID_SEAL, linePath} from './layout-frame';
import {roundSeal, UNDER_RING} from './mirror';
import {sealAngle, type Clock} from './motion';
import {SHADOW, cameraSeal, flatShadow, holed, outsideWindow, runningLine, runningLineAt, sealAt} from './parts';
import type {CornerStoreFrameProps} from './schema';

const checkerArt = keepArt('checker', (w: number, h: number, grid: boolean, ornaments: boolean) => {
  const {left, top, right, bottom} = bodySides('checker', grid);
  const contour = cameraContour(grid), half = contour / 2, edge = grid ? 4 : 6;
  const shell = linePath('checker', grid, w, h), window = boxPath(0, 0, w, h);
  const {x, y, radius, dot} = grid ? GRID_SEAL : CORNER_SEAL;
  return {
    under: outsideWindow(w, h, false, flatShadow(shell, cameraShadow(grid)))
      + clipEvenOdd(shell + window, wholeChecker(half - left, half - top, w + left + right - contour, h + top + bottom - contour, grid ? 9 : 12, CREAM, RED))
      + path(shell, 'none', BLUE, contour),
    line: runningLine(shell, contour),
    over: holed(boxPath(-edge, -edge, w + 2 * edge, h + 2 * edge), window, BLUE),
    seal: ornaments ? cameraSeal(w + x, y, radius, dot) : null,
  };
});

const roundCheckerArt = keepArt('round-checker', (size: number, ornaments: boolean) => {
  const c = size / 2, rows = 2, inner = c + 5, cell = 12, rim = linePath('round-checker', false, size, size);
  // An even count, or two cells of one colour would meet where the ring closes.
  const cells = 2 * Math.round((Math.PI * (inner + cell)) / cell);
  let red = '';
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < cells; i++) {
      if ((i + row) % 2) red += ringSlicePath(c, inner + row * cell, inner + (row + 1) * cell, (i / cells) * 2 * Math.PI, ((i + 1) / cells) * 2 * Math.PI);
    }
  }
  return {
    under: outsideWindow(size, size, true, flatShadow(circlePath(c, c, c + 32), SHADOW)) + holed(rim, circlePath(c, c, c + UNDER_RING), CREAM) + path(red, RED)
      + path(rim, 'none', BLUE, 6),
    line: runningLine(rim, 6),
    over: circle(c, c, c + 3, 'none', outline(BLUE, 6)),
    seal: ornaments ? roundSeal(c) : null,
  };
});

export const checkerAt = (props: CornerStoreFrameProps, clock: Clock) => {
  const ornaments = props.ornaments === 'store';
  const {under, line, over, seal} = props.shape === 'circle'
    ? roundCheckerArt(props.width, ornaments) : checkerArt(props.width, props.height, isGrid(props), ornaments);
  return under + runningLineAt(line, clock) + over + (seal ? sealAt(seal, sealAngle(clock)) : '');
};
