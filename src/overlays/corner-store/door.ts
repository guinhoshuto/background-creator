// The fridge door round a game: a blue frame with a cream handle, three still lights and a grille, and
// the shop's awning over it. Only the version that hangs from the ceiling brings the awning into the window.
import {
  BLUE, BLUE_DARK, BLUE_LIGHT, BLUE_LIGHT_NEAR, CREAM, WHITE, YELLOW_DARK, circle, group, keepArt, outline, path, roundRectPath,
} from './ink';
import {awningSides, bodySides, DOOR_SHADOW, isCeiling, linePath, SHORT_AWNING_TOP, WINDOW_CORNER} from './layout-frame';
import type {Clock} from './motion';
import {
  AWNING_REST, awning, awningAt, flatShadow, holed, outsideWindow, panelLights, runningLine, runningLineAt, vents, type Awning,
} from './parts';
import {citrus} from './products';
import type {CornerStoreFrameProps} from './schema';

/** The shop's round sign, over the awning's left end and cut by the scene's corner. Blue, so it recalls no real store. */
const roundSign = (x: number, y: number) => group(x, y, 0, 1,
  circle(7, 8, 67, YELLOW_DARK) + circle(0, 0, 64, CREAM, outline(BLUE, 6)) + circle(0, 0, 50, BLUE) + circle(0, 0, 43, 'none', outline(BLUE_LIGHT, 3)) + citrus(35, 4));

type AwningEnd = 'none' | 'short' | 'ceiling';

const doorAwning = (width: number, end: AwningEnd, left: number, right: number): Awning | null => {
  const span = {x0: -left, x1: width + right};
  switch (end) {
    case 'none': return null;
    // Whole over the window: its lowest point, outline included, stops 1.5 px above the glass.
    case 'short': return awning({...span, top: SHORT_AWNING_TOP, hinge: -29, bottom: -4, scallops: Math.round(width / 98) | 1});
    case 'ceiling': return awning({...span, top: -110, hinge: -40, bottom: AWNING_REST, scallops: 15, closed: false});
  }
};

const doorArt = keepArt('door', (w: number, h: number, end: AwningEnd, awningLeft: number, awningRight: number) => {
  const {left, top, right, bottom} = bodySides('door', false);
  const body = roundRectPath(-left, -top, w + left + right, h + top + bottom, 20), rim = linePath('door', false, w, h);
  const handleY = Math.round(h * 0.366), handleHeight = Math.round(h * 0.316), handle = roundRectPath(w + 5, handleY, 28, handleHeight, 14);
  const cloth = doorAwning(w, end, awningLeft, awningRight);
  return {
    under: outsideWindow(w, h, false, flatShadow(body, DOOR_SHADOW)) + holed(body, roundRectPath(0, 0, w, h, WINDOW_CORNER), BLUE) + path(rim, 'none', BLUE_LIGHT, 3),
    line: runningLine(rim, 3, BLUE_LIGHT_NEAR),
    over: path(roundRectPath(-2, -2, w + 4, h + 4, 9.5), 'none', BLUE_DARK, 4) + vents(w - 210, h + 6) + panelLights(18, h + 11)
      + flatShadow(handle, 7) + path(handle, CREAM, BLUE_DARK, 5) + path(`M${w + 14} ${handleY + 20}v${Math.round(handleHeight * 0.48)}`, 'none', WHITE, 5)
      + (cloth?.roof ?? ''),
    cloth,
    sign: end === 'ceiling' ? roundSign(-32, -80) : '',
  };
});

export const doorAt = (props: CornerStoreFrameProps, clock: Clock) => {
  const end = props.ornaments === 'none' ? 'none' : isCeiling(props) ? 'ceiling' : 'short';
  const {left, right} = awningSides(props);
  const {under, line, over, cloth, sign} = doorArt(props.width, props.height, end, left, right);
  return under + runningLineAt(line, clock) + over + (cloth ? awningAt(cloth, clock) : '') + sign;
};
