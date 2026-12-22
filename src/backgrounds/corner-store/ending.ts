// The `ending` scene: the shop from the street, its shutter two thirds down and its light still on behind it.
// The notice taped to the shutter is left blank for the streamer's text. Coordinates are px of the 1920×1080 stage.
import {TAU} from '../../loop';
import {
  BLUE, CREAM, GREEN, RED, YELLOW, YELLOW_LIGHT,
  boxPath, clip, group, halftone, keepArt, newId, path, rect, roundRectPath, seed, smooth, starPath, tidy,
} from '../../overlays/corner-store/ink';
import {turnOf, wholeCycles, type Clock} from '../../overlays/corner-store/motion';
import {awning, awningAt, type Awning} from '../../overlays/corner-store/parts';
import {burst, citrus, placeProduct, shelf, shelfBoard, type PriceTag, type Stock} from '../../overlays/corner-store/products';
import {mixColor} from '../../overlays/shared/ornaments/draw';
import {readScene, type CornerStoreElement, type Screen} from './screen';
import {cord, lightBox} from './sign';
import {STREET_SHADE, broom, bucket, crate, pullRing, shadowOf, shutter, shutterRail, slotRow, stand, tape, type SlotRow} from './street';
import {STAGE, tiles} from './wall';

/** The blank part of the notice: nothing is ever drawn on it. */
export const ENDING_TEXT = {x: 542, y: 184, width: 836, height: 408} as const;

/** The street's wall by night, and the dots on it. */
const WALL = '#EFAC1E', WALL_INK = '#D98608';
/** The glass doors of the cooler, and the light that crosses them. */
const GLASS = '#E6F2F8', GLASS_LIGHT = '#F7FBFD';
/** The pavement starts here. */
const FLOOR = 940;

const SHUTTER = {x0: 256, x1: 1664, top: 110, bottom: 676} as const;
/** The slats with slots, counted up from the bar: every other one. */
const SLOTTED = [13, 11, 9, 7, 5, 3, 1] as const;
const NOTICE = {x: 508, y: 152, width: 904, height: 466} as const;
/** The notice's flat shadow, on the shutter only. */
const NOTICE_SHADOW = [18, 14] as const;

const SIGN = {x: 1732, y: 226, width: 180, height: 200} as const;
/** The rays stay on the wall: the rail's shade ends where they start. */
const RAYS = {x: 1822, y: 330, wall: 1732} as const;

const AWNING = {x0: -20, x1: 1940, scallops: 15, contour: 6} as const;

/** The ring hangs from the shutter's bar, under the handle. */
const RING = {x: 960, y: 668, swing: 5, seconds: 4} as const;
/** A shade goes down the slots, slat by slat: each takes `span` of a cycle, `lag` after the one above. */
const WAVE = {seconds: 4, span: 0.4, lag: 0.09, shade: WALL_INK} as const;
/** The rays grow for one second and are back for the next, in a step, half a second away from the loop's ends. */
const PULSE = {seconds: 2, size: 1.06} as const;

/** The tiles of the shop's own wall, one tone down. */
const wall = () => rect(0, 0, STAGE.width, STAGE.height, WALL) + tiles(-4).replaceAll(YELLOW_LIGHT, YELLOW)
  + halftone(WALL_INK, (_, y) => Math.max(0.7 * (1 - smooth(90, 330, y)), 0.6 * smooth(700, 950, y)), 0, 0, STAGE.width, 960, 9);

/** What shows under the shutter: shelves on the left, the cooler on the right. */
const inside = () => {
  const {x0, x1} = SHUTTER, top = 560, tags: PriceTag[] = [];
  const board = (y: number, height: number) => {
    const {plank, tags: hanging} = shelfBoard(x0 - 10, 1240, y, height);
    tags.push(...hanging);
    return plank + hanging.map(({svg}) => svg).join('');
  };
  const drinks = {contour: 4.5, skip: ({name}: Stock) => !['can', 'bottle', 'juice'].includes(name)};
  const svg = rect(x0, top, x1 - x0, FLOOR - top, YELLOW_LIGHT) + clip(boxPath(x0, top, x1 - x0, FLOOR - top),
    shelf(x0 - 30, 1240, 752, {contour: 4.5}) + board(752, 20)
    + shelf(x0 - 30, 1240, 914, {scale: 0.78, contour: 4.5}) + board(914, 22)
    + rect(1236, top, 440, 400, GLASS) + path('M1420 560L1560 560L1400 960L1260 960z', GLASS_LIGHT)
    + shelf(1240, 1690, 770, drinks) + path('M1230 770h440v14h-440z', CREAM, BLUE, 5)
    + shelf(1240, 1690, 918, {...drinks, scale: 0.74}) + path('M1230 918h440v30h-440z', CREAM, BLUE, 5)
    + path('M1236 550v420', 'none', BLUE, 26) + path('M1236 550v420', 'none', CREAM, 8));
  return {svg, tags};
};

/** Cream paper, dots along its right and bottom edges only, and four strips of tape. */
const notice = () => {
  const {x, y, width, height} = NOTICE, right = x + width, bottom = y + height, sheet = roundRectPath(x, y, width, height, 8);
  return clip(boxPath(SHUTTER.x0, 0, SHUTTER.x1 - SHUTTER.x0, 627), path(sheet, '#8FB6D9', 'none', 0, `transform="translate(${NOTICE_SHADOW.join(' ')})"`))
    + path(sheet, CREAM, BLUE, 8)
    + clip(sheet, halftone(CREAM, (a, b) => Math.max(0.95 * smooth(right - 32, right, a), 0.9 * smooth(bottom - 26, bottom, b)), x, y, width, height))
    + path(sheet, 'none', BLUE, 8)
    + tape(522, 166, -42, 120) + tape(1398, 166, 42, 120) + tape(492, 554, -6, 84) + tape(1428, 554, 6, 84);
};

/** The dark pavement, and the light that leaves under the shutter. */
const street = () => {
  const spill = 'M486 964L1434 964L1514 1080L406 1080z';
  return rect(0, FLOOR, STAGE.width, 140, BLUE) + halftone(BLUE, (_, y) => 0.8 * smooth(FLOOR + 10, 1090, y), 0, FLOOR, STAGE.width, 140, 9)
    + path(spill, YELLOW) + clip(spill, halftone(YELLOW, (_, y) => 0.8 * smooth(FLOOR + 40, 1090, y), 0, FLOOR, STAGE.width, 140, 9))
    + path(`M-10 ${FLOOR}H1930v24H-10z`, CREAM, BLUE, 6);
};

/** The sign's cords come down from behind the awning, whatever its sway. */
const signCords = () => [1782, 1862].map((x) => cord(`M${x} 60v168`)).join('');
const sign = () => {
  const {x, y, width, height} = SIGN;
  return path(roundRectPath(x + 14, y + 14, width, height, 20), STREET_SHADE)
    + lightBox(x, y, width, height, {rim: CREAM, contour: BLUE, face: BLUE}, group(1822, 326, 0, 1, burst(66, 7, YELLOW, 16) + citrus(42, 6)));
};

const putAway = () => {
  const oranges = () => [-104, -36, 34, 104].map((x) => placeProduct('orange', x, -138, 1, 0, 5, {radius: 42})).join('');
  const lower = [190, 1056, 1.12, 0, 7] as const, upper = [196, 876, 1.12, -1.5, 7] as const;
  const sweep = [1846, 1058, 1.02, -7, 7] as const, pail = [1664, 1064, 1.12, 0, 8] as const;
  return shadowOf(crate(RED), ...lower, [18, 12]) + stand(crate(RED), ...lower)
    // The upper one's shadow stops at the top of the crate below.
    + clip(boxPath(0, 0, STAGE.width, 874), shadowOf(crate(GREEN), ...upper, [18, 12])) + stand(crate(GREEN, oranges), ...upper)
    + shadowOf(broom, ...sweep, [16, 12]) + stand(broom, ...sweep) + shadowOf(bucket, ...pail, [18, 12]) + stand(bucket, ...pail);
};

/** `back` and `front` stand still, and so do the tags, which are in `back`; the rest moves between the two. */
type EndingArt = {
  back: string; tags: PriceTag[]; rays: {svg: string; clipId: string}; slots: SlotRow[];
  /** Still too, but between what moves: over the slots and under the awning. */
  notice: string;
  ring: string; handle: string; cords: string; awning: Awning; front: string;
};
const endingArt = keepArt('corner-store-ending', (seedValue: number): EndingArt => {
  seed(seedValue);
  const shop = inside();
  const roof = awning({
    ...AWNING, top: -20, hinge: 46, bottom: 126,
    lean: ((AWNING.x1 - AWNING.x0) / AWNING.scallops) * 0.25, bar: AWNING.contour * 1.4, closed: false,
  });
  return {
    back: wall() + shop.svg + shutter(SHUTTER) + shutterRail(204, 90, 946, 40) + shutterRail(1664, 90, 946, 12) + roof.roof + street(),
    tags: shop.tags,
    rays: {svg: path(starPath(18, 196, 136), YELLOW), clipId: newId()},
    slots: SLOTTED.map((slat) => slotRow(SHUTTER, slat, NOTICE.x - 4, NOTICE.x + NOTICE.width + NOTICE_SHADOW[0])),
    notice: notice(), ring: pullRing(), handle: path(roundRectPath(900, 640, 120, 26, 12), CREAM, BLUE, 6),
    cords: signCords(), awning: roof, front: sign() + putAway(),
  };
});

/** How lit the slots of a slat are, `row` counted from the top: 1 is full yellow, 0 the flat shade. */
const slotLight = (clock: Clock, row: number) => {
  const at = (turnOf(clock, wholeCycles(clock, WAVE.seconds)) - row * WAVE.lag) / WAVE.span;
  return at > 0 && at < 1 ? 1 - Math.sin(Math.PI * at) ** 2 : 1;
};
const raysSize = (clock: Clock) => {
  const at = turnOf(clock, wholeCycles(clock, PULSE.seconds));
  return at >= 0.25 && at < 0.75 ? PULSE.size : 1;
};

export const endingScreen: Screen = {
  scene: ({seed: seedValue}, clock): CornerStoreElement[] => {
    const {tags, slots} = endingArt(seedValue);
    return [
      ...tags.map(({x, y}) => ({type: 'tag', x, y, opacity: 1})),
      {type: 'rays', scale: raysSize(clock), opacity: 1},
      ...slots.map(({y}, row) => ({type: 'slots', y, light: slotLight(clock, row), opacity: 1})),
      {type: 'ring', angle: RING.swing * Math.sin(TAU * turnOf(clock, wholeCycles(clock, RING.seconds))), opacity: 1},
    ];
  },
  layers: ({seed: seedValue}, scene, clock) => {
    const {back, rays, slots, notice: paper, ring, handle, cords, awning: roof, front} = endingArt(seedValue);
    const light = readScene(scene, 'slots', 'light');
    return {
      back, front,
      moving: `<clipPath id="${rays.clipId}"><path d="${boxPath(RAYS.wall, 0, STAGE.width - RAYS.wall, STAGE.height)}"/></clipPath>`
        + `<g clip-path="url(#${rays.clipId})">${group(RAYS.x, RAYS.y, 0, readScene(scene, 'rays', 'scale')[0]!, rays.svg)}</g>`
        + slots.map(({d}, row) => path(d, mixColor(WAVE.shade, YELLOW, light[row]!), BLUE, 4)).join('')
        + paper + group(RING.x, RING.y, tidy(readScene(scene, 'ring', 'angle')[0]!), 1, ring) + handle + cords + awningAt(roof, clock),
    };
  },
};
