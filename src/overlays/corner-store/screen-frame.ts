// The full screen: the fridge's frame drawn inwards from the edge of the file, with its handle on the
// band. It has no ornament to leave out.
import {BLUE, BLUE_DARK, BLUE_LIGHT, BLUE_LIGHT_NEAR, CREAM, WHITE, boxPath, keepArt, path, roundRectPath} from './ink';
import {linePath, SCREEN_BAND, WINDOW_CORNER} from './layout-frame';
import type {Clock} from './motion';
import {holed, panelLights, runningLine, runningLineAt, vents} from './parts';
import type {CornerStoreFrameProps} from './schema';

const screenArt = keepArt('screen', (w: number, h: number) => {
  const band = SCREEN_BAND, rim = linePath('screen', false, w, h), handleY = Math.round(h / 2 - 130);
  return {
    under: holed(boxPath(0, 0, w, h), roundRectPath(band, band, w - 2 * band, h - 2 * band, WINDOW_CORNER), BLUE) + path(rim, 'none', BLUE_LIGHT, 3),
    line: runningLine(rim, 3, BLUE_LIGHT_NEAR),
    over: path(roundRectPath(band - 2, band - 2, w - 2 * band + 4, h - 2 * band + 4, 9.5), 'none', BLUE_DARK, 4)
      + vents(w - 240, h - 20) + panelLights(46, h - 15.5)
      + path(roundRectPath(w - 22, handleY, 16, 260, 8), CREAM, BLUE_DARK, 4) + path(`M${w - 16} ${handleY + 18}v110`, 'none', WHITE, 3),
  };
});

export const screenAt = (props: CornerStoreFrameProps, clock: Clock) => {
  const {under, line, over} = screenArt(props.width, props.height);
  return under + runningLineAt(line, clock) + over;
};
