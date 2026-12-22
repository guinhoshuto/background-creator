// The shop's convex mirror round a round camera: a cream ring with four red segments, held from above.
import {
  BLUE, BLUE_DARK, CREAM, RED, WHITE, ballTone, circle, circlePath, clip, clipEvenOdd, halftone, keepArt, outline, path, ringSlicePath,
} from './ink';
import {ARM_FLANGE_TOP, linePath, ROUND_SEAL} from './layout-frame';
import {sealAngle, type Clock} from './motion';
import {SHADOW, cameraSeal, ceilingArm, flatShadow, holed, outsideWindow, runningLine, runningLineAt, sealAt} from './parts';
import type {CornerStoreFrameProps} from './schema';

/** Four red segments on the diagonals, this many radians to each side of them. */
const SEGMENTS = 4, SEGMENT_PHASE = Math.PI / 4, SEGMENT_HALF = 0.36;
/** The glint on the ring's upper left, between these angles above the horizontal, in radians. */
const GLINT = [0.28, 0.02] as const;

/**
 * A round frame's body stops this far outside the window, under the dark ring that starts at the window:
 * two edges on one circle would let the light body show through the ring's soft edge as a pale thread.
 */
export const UNDER_RING = 2;

/** The seal on a round camera. */
export const roundSeal = (c: number) => {
  const {out, radius, dot} = ROUND_SEAL;
  return cameraSeal(c + (c + out) * Math.SQRT1_2, c - (c + out) * Math.SQRT1_2, radius, dot);
};

const mirrorArt = keepArt('mirror', (size: number, ornaments: boolean) => {
  const c = size / 2, rim = linePath('mirror', false, size, size), hole = circlePath(c, c, c + UNDER_RING);
  const shade = (ink: string) => halftone(ink, ballTone(c, c, c + 27, 0.8), -40, -40, size + 80, size + 80);
  let red = '';
  for (let i = 0; i < SEGMENTS; i++) {
    const middle = (i * 2 * Math.PI) / SEGMENTS + SEGMENT_PHASE;
    red += ringSlicePath(c, c + 7, c + 27, middle - SEGMENT_HALF, middle + SEGMENT_HALF);
  }
  const [from, to] = GLINT.map((angle) => `${c - (c + 17) * Math.cos(angle)} ${c - (c + 17) * Math.sin(angle)}`);
  return {
    under: (ornaments ? ceilingArm(c, -22, ARM_FLANGE_TOP, 'flange') : '')
      + outsideWindow(size, size, true, flatShadow(circlePath(c, c, c + 30), SHADOW)) + holed(rim, hole, CREAM) + clipEvenOdd(rim + hole, shade(CREAM))
      + path(red, RED, BLUE, 4) + clip(red, shade(RED)) + path(red, 'none', BLUE, 4) + path(rim, 'none', BLUE, 6),
    line: runningLine(rim, 6),
    over: circle(c, c, c + 3.5, 'none', outline(BLUE_DARK, 7)) + path(`M${from}A${c + 17} ${c + 17} 0 0 0 ${to}`, 'none', WHITE, 6),
    seal: ornaments ? roundSeal(c) : null,
  };
});

export const mirrorAt = (props: CornerStoreFrameProps, clock: Clock) => {
  const {under, line, over, seal} = mirrorArt(props.width, props.ornaments === 'store');
  return under + runningLineAt(line, clock) + over + (seal ? sealAt(seal, sealAngle(clock)) : '');
};
