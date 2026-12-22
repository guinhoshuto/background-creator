/**
 * What the geometry of the three sized kinds shares, without zod: the drawing modules read it, and so may
 * a widget. Boxes are in px from the piece's own corner. The refusals live in the layout-*.ts files.
 */
import {flowerLine, flowerReach} from './parts';

export type Sides = {readonly left: number; readonly top: number; readonly right: number; readonly bottom: number};
export type Side = keyof Sides;
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** What the reach of an ornament depends on. */
export type Room = {bleed: number; ornaments: 'groove' | 'none'; ornamentOpenSides: readonly Side[]};
/** A version of the piece on the stream layout grid: its size says which sides face the scene's margin. */
export const onGrid = ({ornamentOpenSides}: Pick<Room, 'ornamentOpenSides'>) => ornamentOpenSides.length > 0;
/** A file without bleed holds the flat piece: no shadow and nothing loose on it. */
export const isFlat = ({bleed}: Pick<Room, 'bleed'>) => bleed === 0;
export const hasOrnaments = (room: Room) => room.ornaments === 'groove' && !isFlat(room);

/** How far an ornament may pass the piece's edge towards a neighbour of the grid, in px: half the gutter. */
export const NEIGHBOUR_REACH = 12;
/** How far past the box an ornament may go on a side: the whole bleed, or on the grid's inner sides 12 px past the piece's `edge`. */
export const roomOn = (room: Room, side: Side, edge = 0) =>
  (onGrid(room) && !room.ornamentOpenSides.includes(side) ? Math.min(room.bleed, edge + NEIGHBOUR_REACH) : room.bleed);

/** The smallest flower worth drawing. */
export const MIN_FLOWER = 16;
export type FlowerSpot = {x: number; y: number; radius: number};

/**
 * The biggest flower, up to `max`, that sits on a corner of a window without a pixel in it nor past `room`: it leans on the
 * outside of the window's round corner, `gap` px off, as close to the corner as it can. Null when not even the smallest fits.
 */
export const flowerOnCorner = (
  window: {x: number; y: number; width: number; height: number; radius: number}, corner: Corner, room: (side: Side) => number, max: number, gap: number,
): FlowerSpot | null => {
  const [vertical, horizontal] = corner.split('-') as ['top' | 'bottom', 'left' | 'right'];
  for (let radius = max; radius >= MIN_FLOWER; radius--) {
    const reach = flowerReach(radius), clear = window.radius + radius + flowerLine(radius) / 2 + gap;
    // Offsets out of the window's corner, from the middle of its arc: first along the diagonal, then along the side with room.
    const most = {x: window.radius + room(horizontal) - reach[horizontal], y: window.radius + room(vertical) - reach[vertical]};
    if (most.x < 0 || most.y < 0 || Math.hypot(most.x, most.y) < clear) continue;
    let x = Math.min(most.x, clear * Math.SQRT1_2), y = Math.min(most.y, clear * Math.SQRT1_2);
    if (x === most.x) y = Math.sqrt(clear * clear - x * x);
    else if (y === most.y) x = Math.sqrt(clear * clear - y * y);
    // Rounded back towards the window, never past the room: that takes a tenth of a px from the gap.
    const outX = Math.floor((x - window.radius) * 10) / 10, outY = Math.floor((y - window.radius) * 10) / 10;
    return {
      radius,
      x: Number((horizontal === 'left' ? window.x - outX : window.x + window.width + outX).toFixed(1)),
      y: Number((vertical === 'top' ? window.y - outY : window.y + window.height + outY).toFixed(1)),
    };
  }
  return null;
};

/** How far a flower goes past the box (0, 0, width, height), per side; negative when it stays inside. */
export const spotReach = ({x, y, radius}: FlowerSpot, {width, height}: {width: number; height: number}): Sides => {
  const reach = flowerReach(radius);
  return {left: reach.left - x, top: reach.top - y, right: x + reach.right - width, bottom: y + reach.bottom - height};
};
