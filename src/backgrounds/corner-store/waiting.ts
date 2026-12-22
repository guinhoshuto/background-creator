// The `waiting` scene, a starting or break screen: the same shop seen from the counter, with a blank receipt
// for the streamer's text and two giants cut by the edges. Coordinates are px of the 1920×1080 stage.
import {
  BLUE, BLUE_DARK, CREAM, GREEN, ORANGE, RED, RED_LIGHT, YELLOW, YELLOW_DARK,
  boxPath, checker, circle, clip, halftone, keepArt, linearTone, path, rect, roundRectPath, seed, smooth, starPath, tidy,
} from '../../overlays/corner-store/ink';
import {NUDGE_PX, travel, type Clock} from '../../overlays/corner-store/motion';
import {
  BARCODE_SEED, awning, awningAt, barcode, flatShadow, light, lightAt, sealAt, slottedPaper, slottedPaperAt, tornEdge,
  type Awning, type Light, type Seal, type SlottedPaper,
} from '../../overlays/corner-store/parts';
import {bolt, placeProduct, shelf, shelfBoard, type PriceTag} from '../../overlays/corner-store/products';
import {STAGE, ceilingShade, tiles} from './wall';

/** The shelves' boards, in px from the top. */
export const WAITING_SHELVES = [366, 618, 870] as const;

/** The receipt at its highest: its sides, the valleys of its torn edge and the slot it comes out of. */
export const RECEIPT = {left: 632, right: 1296, top: 150, slot: 916} as const;
const TEETH_DEPTH = 20;
/** A product behind the receipt is left out when it is taller than this: it would show over the torn edge. */
const BEHIND_TOP = RECEIPT.top + NUDGE_PX + 8;

/** The receipt's perforations: a dash and its gap, in px, running at about RULE_SPEED px/s. */
const RULE_DASH = [5, 14] as const;
export const RULE_PERIOD = RULE_DASH[0] + RULE_DASH[1];
export const RULE_SPEED = 48;

const AWNING = {x0: -20, x1: 1940, scallops: 19, contour: 6} as const;

/** The night outside, over the top right shelf. */
const night = () => {
  const x = 1420, y = 118, w = 440, h = 236, pane = roundRectPath(x, y, w, h, 10);
  const stars = [[60, 40, 5], [120, 92, 3.5], [186, 44, 4], [236, 110, 3.5], [90, 140, 3.5], [398, 140, 4], [270, 34, 3]] as const;
  const lit = [[70, 170], [92, 170], [186, 140], [208, 140], [186, 164], [330, 176]] as const;
  return flatShadow(pane, 12) + path(pane, BLUE_DARK, BLUE, 16)
    + clip(pane, halftone(BLUE_DARK, (_, at) => 0.75 * smooth(y + 40, y + 200, at), x, y, w, h, 9)
      + circle(x + 318, y + 78, 46, CREAM) + circle(x + 338, y + 64, 40, BLUE_DARK)
      + stars.map(([a, b, r]) => circle(x + a, y + b, r, YELLOW)).join('')
      + path(`M${x} ${y + h}v-58h54v-34h70v50h46v-66h84v84h60v-46h72v30h60v44z`, BLUE)
      + lit.map(([a, b]) => rect(x + a, y + b, 11, 13, YELLOW)).join(''))
    + path(pane, 'none', CREAM, 7) + path(`M${x + w / 2} ${y}v${h}`, 'none', CREAM, 7)
    + path(roundRectPath(x - 4, y - 4, w + 8, h + 8, 13), 'none', BLUE, 5);
};

const KEYS = [
  [CREAM, YELLOW, CREAM, CREAM, GREEN, CREAM, CREAM, YELLOW, CREAM],
  [CREAM, CREAM, YELLOW, CREAM, CREAM, CREAM, ORANGE, CREAM, CREAM],
] as const;
/** The register: a front face, and a top face with the slot in it. */
const register = () => {
  const face = roundRectPath(540, 912, 836, 240, 26), lid = 'M584 868H1332L1376 930V938H540V930z';
  return flatShadow(face, 14, 0) + path(face, RED) + clip(face, halftone(RED, linearTone(950, 960, 1400, 1100), 540, 912, 836, 170)) + path(face, 'none', BLUE, 8)
    + path(lid, RED_LIGHT, BLUE, 8) + clip(lid, halftone('#D23A1F', linearTone(1000, 870, 1380, 940, 0.8), 540, 868, 836, 70)) + path(lid, 'none', BLUE, 8)
    + path(roundRectPath(600, 892, 728, 26, 13), BLUE_DARK, BLUE, 6)
    + KEYS.map((row, j) => row.map((fill, i) => path(roundRectPath(640 + i * 56, 966 + j * 50, 42, 34, 8), fill, BLUE, 5)).join('')).join('')
    + path(roundRectPath(1160, 964, 168, 58, 8), BLUE_DARK, BLUE, 5);
};

/** Printed upwards: the sheet goes on inside the slot, below it, as far as a nudge moves it. */
const receipt = (): SlottedPaper => {
  const {left, right, top, slot} = RECEIPT, width = right - left, end = slot + NUDGE_PX;
  const contour = `M${left} ${end}V${top}${tornEdge(24, width, -TEETH_DEPTH)}V${end}`;
  const edge = (x: number) => 0.9 * smooth(right - 52, right, x), shadeTop = 868;
  const screen = (tone: (x: number, y: number) => number) => halftone(CREAM, tone, left, top - 24, width, slot - top + 24);
  return slottedPaper({
    paper: `${contour}z`, contour, contourWidth: 8,
    slot: boxPath(0, 0, STAGE.width, slot), shadowSlot: boxPath(0, 0, STAGE.width, slot - 12), shadow: [18, 10],
    print: screen((x, y) => Math.max(edge(x), 0.55 * (1 - smooth(top, top + 64, y))))
      + barcode(left + 118, 796, 430, 56, BLUE_DARK, BARCODE_SEED.coupon),
    // The shade has a ground of its own: over the sheet's dots, which move, the two screens would clot.
    shade: rect(left, shadeTop, width, slot - shadeTop, CREAM) + screen((x, y) => (y < shadeTop ? 0 : Math.max(edge(x), 0.95 * smooth(866, 900, y))))
      + halftone('#122476', (_, y) => 0.3 + 0.75 * smooth(890, 916, y), left, 893, width, 24, 7),
  });
};

const RULES = `M${RECEIPT.left + 44} 452H${RECEIPT.right - 44}M${RECEIPT.left + 44} 776H${RECEIPT.right - 44}`;
const rulesAt = (clock: Clock) => path(RULES, 'none', BLUE, 5,
  `stroke-dasharray="${RULE_DASH.join(' ')}" stroke-dashoffset="${tidy(-travel(clock, RULE_SPEED, RULE_PERIOD).offset)}"`);

/** Bigger than the coupons' seals, with more teeth and shallower valleys. */
const boltSeal = (): Seal => {
  const star = starPath(18, 86, 70);
  return {x: 1338, y: 166, tilt: 10, shadowOffset: [10, 10], shadow: path(star, YELLOW_DARK), star: path(star, RED, BLUE, 8), icon: bolt(46, 6)};
};

/** `back` and `front` stand still, and so do the tags, which are in `back`; the rest moves between the two. */
export type WaitingArt = {back: string; tags: PriceTag[]; awning: Awning; receipt: SlottedPaper; lights: Light[]; seal: Seal; front: string};
export const waitingArt = keepArt('corner-store-waiting', (seedValue: number): WaitingArt => {
  let back = tiles(-4) + ceilingShade(0.5, 60, 300);
  const tags: PriceTag[] = [];
  seed(seedValue);
  for (const y of WAITING_SHELVES) {
    back += shelf(-60, 1960, y, {
      scale: 1.2, contour: 4.5,
      hidden: (left, right, top) => right > RECEIPT.left && left < RECEIPT.right && top < BEHIND_TOP,
    });
    const board = shelfBoard(-10, 1930, y);
    back += board.plank + board.tags.map(({svg}) => svg).join('');
    tags.push(...board.tags);
  }
  const roof = awning({
    ...AWNING, top: -20, hinge: 44, bottom: 116,
    lean: ((AWNING.x1 - AWNING.x0) / AWNING.scallops) * 0.25, bar: AWNING.contour * 1.4, closed: false,
  });
  back += night() + roof.roof
    + placeProduct('bottle', 588, 1010, 1.75, -4, 7, {fill: GREEN, accent: YELLOW, detail: RED, emblem: 'fish'}, [14, 12])
    + placeProduct('carton', 1392, 1010, 1.8, 4, 7, {fill: RED, accent: BLUE, emblem: 'leaf'}, [14, 12])
    + rect(0, 962, STAGE.width, 120, BLUE) + rect(0, 962, STAGE.width, 10, BLUE_DARK) + checker(0, 1006, STAGE.width, 80, 20, BLUE, CREAM)
    + register();
  // The barcode leaves the random stream where the approved noodles start.
  const paper = receipt();
  const front = placeProduct('bowl', 250, 1130, 1.86, -3, 11, {}, [20, 14, BLUE])
    + placeProduct('can', 1690, 1216, 4.35, 9, 13, {fill: ORANGE, accent: BLUE, emblem: 'citrus'}, [20, 14, BLUE])
    + placeProduct('orange', 1420, 1066, 1.15, 0, 7, {}, [10, 8, BLUE_DARK])
    + placeProduct('onigiri', 548, 1072, 1.1, -5, 7, {}, [10, 8, BLUE_DARK])
    + placeProduct('candy', 1330, 1078, 0.95, -8, 6, {fill: GREEN}, [8, 6, BLUE_DARK]);
  const lights = [0, 1, 2, 3].map((i) => light(1193 + i * 34, 993, 9, 'green', 5, 'square'));
  return {back, tags, awning: roof, receipt: paper, lights, seal: boltSeal(), front};
});

export type WaitingPose = {
  /** The receipt, in px below its highest. */
  paper: number;
  /** Degrees. */
  seal: number;
  /** 0 off, 1 on. */
  lights: readonly number[];
};
/** What moves, in drawing order. */
export const waitingAt = (art: WaitingArt, pose: WaitingPose, clock: Clock) => {
  const paper = slottedPaperAt(art.receipt, pose.paper, rulesAt(clock));
  return awningAt(art.awning, clock) + paper.under + paper.over + path(`M613 ${RECEIPT.slot + 2}H1315`, 'none', BLUE, 6)
    + art.lights.map((one, i) => lightAt(one, pose.lights[i]!)).join('') + sealAt(art.seal, pose.seal);
};
