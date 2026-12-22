// The shop's light box, off in the break screen and on in the ending one, and the cord things hang from.
import {BLUE, CREAM, clip, halftone, linearTone, path, roundRectPath} from '../../overlays/corner-store/ink';

/** A blue cord with a cream line along it. */
export const cord = (d: string) => path(d, 'none', BLUE, 13) + path(d, 'none', CREAM, 4);

export type SignColors = {
  /** The frame. */
  rim: string;
  /** The frame's contour. */
  contour: string;
  /** The box inside, and the ink of its dots. */
  face: string;
};

/** `x`, `y` is its top left corner; `emblem` is drawn over the face, in the scene's own coordinates. */
export const lightBox = (x: number, y: number, w: number, h: number, {rim, contour, face}: SignColors, emblem: string) => {
  const inside = roundRectPath(x + 16, y + 16, w - 32, h - 32, 10);
  return path(roundRectPath(x, y, w, h, 20), rim, contour, 8) + path(inside, face, face, 5)
    + clip(inside, halftone(face, linearTone(x, y, x + w, y + h, 0.9), x, y, w, h, 8)) + emblem;
};
