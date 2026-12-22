// The `break` screen: the shop with its lights out for a moment. The cooler and the window are what still
// shines, each as far as a hard edge; past it every colour falls to the few of lights-out.ts. A blank card hangs
// in the middle for the streamer's text. Coordinates are px of the 1920×1080 stage.
import {TAU} from '../../loop';
import {
  BLUE, BLUE_DARK, CREAM, CREAM_DARK, RED, YELLOW,
  atScale, checker, circle, clip, cylinderTone, ellipse, group, halftone, keepArt, linearTone, outline, path, rect, roundRectPath,
  seed, silhouette, smooth, starPath, tidy,
} from '../../overlays/corner-store/ink';
import {turnOf, wholeCycles, type Clock} from '../../overlays/corner-store/motion';
import {bolt, burst, placeProduct, shelf, shelfBoard, swirl, type PriceTag, type ProductShadow} from '../../overlays/corner-store/products';
import {DIM_LIGHT, DIM_SHADE, DIM_WALL, dim} from './lights-out';
import {readScene, type CornerStoreElement, type Screen} from './screen';
import {cord, lightBox} from './sign';
import {STAGE, ceilingShade, tiles} from './wall';

/** The shelves' boards, in px from the top. */
export const BREAK_SHELVES = [232, 452, 672, 892] as const;
/** The hanging card, and the part of it that stays blank for the text. */
export const BREAK_CARD = {left: 606, top: 232, right: 1436, bottom: 806} as const;
export const BREAK_TEXT_AREA = {x: 646, y: 266, width: 750, height: 506} as const;

/** The top of the counter, and the bottom edge of the ceiling. */
const COUNTER = 962;
const CEILING = 42;

type Corner = readonly [x: number, y: number];
const polygon = (corners: readonly Corner[]) => `M${corners.map((corner) => corner.join(' ')).join('L')}z`;
/** The hard edges of the light: the wedge the cooler throws to its right, and the window's shaft down to the counter. */
const WEDGE: readonly Corner[] = [[480, 60], [800, 30], [690, 1080], [480, 1080]];
const SHAFT: readonly Corner[] = [[1500, 518], [1874, 518], [1800, 1080], [1400, 1080]];
const LIGHT = polygon(WEDGE) + polygon(SHAFT);
/** Between the two lights, whatever their height: a product here is never lit. */
const DARK_FROM = 830, DARK_TO = 1370;

/** The wall, the shelves and the counter with the lights on. Restarts the random stream: every copy is the same room. */
const room = (seedValue: number, hidden: (left: number, right: number) => boolean) => {
  seed(seedValue);
  let svg = rect(0, 0, STAGE.width, STAGE.height, YELLOW) + tiles(-4) + ceilingShade(0.75, 30, 260);
  const tags: PriceTag[] = [];
  for (const y of BREAK_SHELVES) {
    // On the two middle shelves the card covers a product whole, from its base to its top.
    const covered = (left: number, right: number) => (y === 452 || y === 672) && left > BREAK_CARD.left + 20 && right < BREAK_CARD.right - 20;
    svg += shelf(470, 1980, y, {scale: 1.05, contour: 4.5, hidden: (left, right) => covered(left, right) || hidden(left, right)});
    const board = shelfBoard(440, 1930, y);
    svg += board.plank + board.tags.map((tag) => tag.svg).join('');
    tags.push(...board.tags);
  }
  svg += rect(0, COUNTER, STAGE.width, 120, BLUE) + rect(0, COUNTER, STAGE.width, 10, BLUE_DARK) + checker(0, 1006, STAGE.width, 80, 20, BLUE, CREAM);
  return {svg, tags};
};

/** Off, hanging from the ceiling. */
const sign = () => {
  const x = 1490, y = 72, w = 400, h = 124, cy = y + h / 2;
  const emblem = group(x + w / 2, cy, 0, 1, path(starPath(16, 50, 40), BLUE, DIM_WALL, 5) + bolt(30, 5, DIM_WALL))
    + [58, 106, 294, 342].map((dx) => circle(x + dx, cy, 11, BLUE, outline(DIM_WALL, 5))).join('');
  return [70, 330].map((dx) => path(`M${x + dx} 40v40`, 'none', BLUE_DARK, 12)).join('')
    + path(roundRectPath(x + 26, y + 24, w, h - 4, 20), DIM_SHADE)
    + lightBox(x, y, w, h, {rim: DIM_LIGHT, contour: BLUE_DARK, face: BLUE_DARK}, emblem);
};

// ---- the window

const WINDOW = {x: 1496, y: 256, w: 378, h: 262} as const;
/** From the window's top left corner. They twinkle one after the other, in this order. */
const STARS = [[44, 60, 5], [96, 120, 3.5], [150, 40, 4], [334, 50, 4], [152, 150, 4], [238, 34, 3]] as const;
/** The lit windows of the houses, from the window's bottom left corner. */
const HOMES = [[18, -44], [70, -80], [70, -52], [194, -98], [194, -42], [286, -52]] as const;
/** Someone still up: the two windows whose light goes off for a while, each from and to a share of the loop. */
const LATE_HOMES = [{at: [98, -80], off: [0.15, 0.55]}, {at: [330, -46], off: [0.35, 0.8]}] as const;
/** How long one of them takes to go off or on, in shares of the loop. */
const SWITCH = 0.05;
const homeAt = ([dx, dy]: Corner) => rect(WINDOW.x + dx, WINDOW.y + WINDOW.h + dy, 13, 15, YELLOW);

const nightWindow = () => {
  const {x, y, w, h} = WINDOW, pane = roundRectPath(x, y, w, h, 10), base = y + h;
  const houses = `M${x} ${base}v-62h56v-36h74v52h50v-74h88v90h40v-42h${w}V${base}z`;
  return path(roundRectPath(x + 34, y + 34, w, h, 10), DIM_SHADE) + path(pane, BLUE_DARK, BLUE, 18)
    + clip(pane, halftone(BLUE_DARK, (_, at) => 0.75 * smooth(y + h * 0.2, base - 30, at), x, y, w, h, 9)
      + circle(x + 294, y + 92, 54, CREAM) + circle(x + 318, y + 76, 47, BLUE_DARK)
      + path(houses, BLUE) + HOMES.map(homeAt).join(''))
    + path(pane, 'none', CREAM, 8) + path(`M${x + w * 0.46} ${y}v${h}`, 'none', CREAM, 8)
    + path(roundRectPath(x - 5, y - 5, w + 10, h + 10, 14), 'none', BLUE, 5);
};

// ---- the cooler

const COOLER = {x: -34, y: 64, w: 548, h: 960} as const;
const COOLER_RADIUS = 20;
const GLASS = {x: COOLER.x + 44, y: COOLER.y + 112, w: COOLER.w - 104, h: COOLER.h - 190} as const;
const glassPath = roundRectPath(GLASS.x, GLASS.y, GLASS.w, GLASS.h, 10);
/** What is kept cold; the blue ones would sink into the frame. */
const COLD = ['can', 'bottle', 'carton', 'juice'];

/** A glass door cooler with its light on, cut by the left edge and by the counter. */
const cooler = () => {
  const {x, y, w, h} = COOLER, {x: gx, y: gy, w: gw, h: gh} = GLASS, right = x + w;
  const body = roundRectPath(x, y, w, h, COOLER_RADIUS), header = roundRectPath(x + 24, y + 22, w - 48, 64, 12);
  // The approved stock, whatever the seed.
  seed(12);
  const rows = [1, 2, 3, 4].map((i) => gy + (i * gh) / 4 - 14).map((at) =>
    shelf(gx - 30, gx + gw + 20, at, {skip: ({name, options}) => !COLD.includes(name) || options.fill === BLUE})
    + path(`M${gx - 6} ${at}h${gw + 12}v12h${-gw - 12}z`, CREAM, BLUE, 4.5)).join('');
  const glint = polygon([[gx + gw * 0.5, gy], [gx + gw * 0.86, gy], [gx + gw * 0.36, gy + gh], [gx, gy + gh], [gx, gy + gh * 0.98]]);
  return path(body, CREAM, BLUE, 8) + clip(body, halftone(CREAM, linearTone(right - 90, 0, right, 0), right - 90, y, 90, h)) + path(body, 'none', BLUE, 8)
    + path(header, RED, BLUE, 6)
    + clip(header, halftone(RED, linearTone(x + w * 0.4, 0, right, 0), x + 24, y + 22, w - 48, 64) + checker(x + 24, y + 68, w - 48, 18, 9, CREAM, RED))
    + path(header, 'none', BLUE, 6) + group(x + w / 2, y + 50, 0, 1, burst(46, 6, YELLOW, 16) + swirl(28, 5))
    + path(roundRectPath(gx - 16, gy - 14, gw + 32, gh + 28, 18), BLUE, BLUE_DARK, 5) + path(glassPath, '#E6F2F8')
    + clip(glassPath, path(glint, '#F7FBFD') + rect(gx, gy, gw, 16, CREAM) + path(`M${gx} ${gy + 17}h${gw}`, 'none', BLUE, 4) + rows)
    + path(glassPath, 'none', BLUE_DARK, 6)
    + path(roundRectPath(gx + gw + 4, gy + gh * 0.36, 24, 190, 12), CREAM, BLUE, 6)
    // The counter in front of it.
    + rect(-10, COUNTER, 530, 120, BLUE) + rect(-10, COUNTER, 530, 10, BLUE_DARK) + checker(0, 1006, 520, 80, 20, BLUE, CREAM);
};

// ---- the card, the noodle cup and the rest of the counter

const card = () => {
  const {left, top, right, bottom} = BREAK_CARD, w = right - left, h = bottom - top, d = roundRectPath(left, top, w, h, 30);
  const hook = (x: number) => cord(`M${x} 34V${top + 20}`) + circle(x, top + 20, 8, RED, outline(BLUE, 5));
  return path(d, DIM_SHADE, 'none', 0, 'transform="translate(52 40)"') + path(d, CREAM, BLUE, 9)
    + clip(d, halftone(CREAM, (x, y) => 0.95 * Math.max(smooth(right - 34, right, x), smooth(bottom - 32, bottom, y)), left, top, w, h))
    + path(d, 'none', BLUE, 9) + hook(left + 110) + hook(right - 110);
};

/** A noodle cup standing on (0, 0), its lid held down by the chopsticks. `w` is the contour in local units. */
const cup = (w: number) => {
  const body = 'M-96 -246L-70 -10q2 10 12 10h116q10 0 12 -10L96 -246z', round = cylinderTone(0, 92);
  const teeth = Array.from({length: 10}, (_, i) => path(`M${-110 + i * 24} -74l12 -20l12 20z`, YELLOW)).join('');
  return path(body, CREAM)
    // Printed right on its contour: off it, a pale cup over a dark shadow shows a stray line.
    + clip(body, halftone(CREAM, round, -98, -248, 196, 250) + rect(-120, -178, 240, 104, RED) + halftone(RED, round, -98, -178, 196, 104) + teeth
      + path('M-120 -178h240M-120 -74h240', 'none', BLUE, w * 0.8) + path('M-120 -24h240', 'none', RED, 9) + path('M-78 -226l4 34', 'none', CREAM, 8))
    + path(body, 'none', BLUE, w) + group(0, -126, 0, 1, burst(44, w * 0.8, CREAM, 14) + swirl(27, w * 0.7))
    + path('M-104 -262q0 -10 104 -10t104 10v14q0 14 -104 14t-104 -14z', CREAM_DARK, BLUE, w) + path('M96 -258l34 12l-4 22l-34 -10z', CREAM, BLUE, w)
    + ellipse(0, -264, 104, 25, CREAM, outline(BLUE, w))
    + clip('M-104 -264a104 25 0 1 0 208 0a104 25 0 1 0 -208 0z', halftone(CREAM, linearTone(-20, -280, 104, -250, 0.8), -104, -290, 208, 52))
    + ellipse(0, -264, 104, 25, 'none', outline(BLUE, w))
    + path('M-122 -262L120 -294l2 11L-120 -248z', RED, BLUE, w * 0.8) + path('M-120 -281L126 -276l0 11L-120 -268z', RED, BLUE, w * 0.8);
};
const CUP = {x: 1700, y: 1052, scale: 1.6, angle: 3, contour: 9} as const;
/** Lit from its left; past this hard edge it falls into the dark. */
const CUP_DARK = polygon([[1782, 500], [1930, 500], [1930, 1080], [1722, 1080]]);
const giantCup = () => {
  const {x, y, scale, angle, contour} = CUP, draw = () => atScale(scale, () => cup(contour / scale));
  const lit = () => group(x, y, angle, scale, draw());
  // Drawn again for the dark side: a copied text would repeat its clip ids.
  return group(x + 34, y + 12, angle, scale, silhouette(BLUE_DARK, draw)) + lit() + clip(CUP_DARK, dim(lit()));
};

const COUNTER_SHADOW: ProductShadow = [26, 8, BLUE_DARK];
const counterProducts = () => placeProduct('jar', 1276, 1056, 1.2, 2, 7, {}, COUNTER_SHADOW)
  + placeProduct('onigiri', 622, 1058, 1.15, -4, 7, {}, COUNTER_SHADOW)
  + placeProduct('shortcan', 880, 1058, 1.1, -2, 7, {}, COUNTER_SHADOW);

/** All of it stands still; what moves goes over `back` and under the card and the cup of `front`. */
export type BreakArt = {back: string; tags: PriceTag[]; front: string};
export const breakArt = keepArt('corner-store-break', (seedValue: number): BreakArt => {
  const dark = room(seedValue, () => false);
  const lit = room(seedValue, (left, right) => left > DARK_FROM && right < DARK_TO);
  const back = dim(dark.svg) + clip(LIGHT, lit.svg)
    + rect(0, 0, STAGE.width, 34, BLUE) + rect(0, 34, STAGE.width, CEILING - 34, BLUE_DARK)
    + sign() + nightWindow() + cooler()
    + dim(counterProducts()) + clip(LIGHT, counterProducts());
  return {back, tags: dark.tags, front: card() + giantCup()};
});

// ---- what moves

/** Seconds of one wave of the steam, and of one twinkle of a star. */
const STEAM_SECONDS = 4;
const TWINKLE_SECONDS = 4;
/** A star never fades below this. */
const STAR_LOW = 0.25;

/** The two threads, by their foot and height. The second is `lag` of a wave behind. */
const STEAM = [{x: 1640, y: 640, height: 250, lag: 0}, {x: 1724, y: 640, height: 216, lag: 0.5}] as const;
/** The approved curl: two Béziers from the foot up, sideways in px and upwards in shares of the height. */
const CURL = [[[0, 0], [-34, 0.22], [34, 0.34], [0, 0.56]], [[0, 0.56], [-22, 0.74], [14, 0.82], [4, 1]]] as const;
/** The wave goes to each side by this many px, and repeats every this share of the height: both as in the curl. */
const STEAM_SWAY = 10;
const STEAM_WAVE = 0.55;
/** A thread's foot, behind the lid, is still; the wave has its whole width from this share of the height up. */
const STEAM_FOOT = 0.1, STEAM_FREE = 0.45;
const STEAM_STEPS = 64;
/** The curl bends all at once where its two Béziers meet, and the wave doubles that into a corner: this rounds it off, as a share of the height. */
const STEAM_SOFT = 0.03;

type SteamPoint = {dx: number; up: number; phase: number; reach: number};
const CURL_POINTS = CURL.flatMap((curve) => Array.from({length: STEAM_STEPS + 1}, (_, i) => {
  const s = i / STEAM_STEPS, r = 1 - s;
  return [0, 1].map((axis) => r ** 3 * curve[0][axis]! + 3 * r * r * s * curve[1][axis]! + 3 * r * s * s * curve[2][axis]! + s ** 3 * curve[3][axis]!) as [dx: number, up: number];
}));
const curlAt = (up: number) => {
  const i = Math.max(1, CURL_POINTS.findIndex((point) => point[1] >= up)), [x0, y0] = CURL_POINTS[i - 1]!, [x1, y1] = CURL_POINTS[i]!;
  return x0 + ((x1 - x0) * (up - y0)) / (y1 - y0);
};
const waveAt = (up: number) => ({phase: (TAU * up) / STEAM_WAVE, reach: STEAM_SWAY * smooth(STEAM_FOOT, STEAM_FREE, up)});
/** The curl without the wave drawn into it. It goes on past each end turned half around, so rounding it off moves neither the foot nor the tip. */
const restAt = (up: number): number => {
  if (up < 0) return -restAt(-up);
  if (up > 1) return 2 * restAt(1) - restAt(2 - up);
  const {phase, reach} = waveAt(up);
  return curlAt(up) + reach * Math.sin(phase);
};
/** Weights of a bell, three widths to each side. */
const BELL = Array.from({length: 49}, (_, i) => ({off: ((i - 24) / 8) * STEAM_SOFT, weight: Math.exp(-0.5 * ((i - 24) / 8) ** 2)}));
const BELL_SUM = BELL.reduce((sum, {weight}) => sum + weight, 0);
/** Even steps up, foot first. */
const STEAM_POINTS: readonly SteamPoint[] = Array.from({length: STEAM_STEPS + 1}, (_, i) => {
  const up = i / STEAM_STEPS, {phase, reach} = waveAt(up);
  const rest = BELL.reduce((sum, {off, weight}) => sum + weight * restAt(up + off), 0) / BELL_SUM;
  return {dx: rest - reach * Math.sin(phase), up, phase, reach};
});
/** One thread with its wave at an angle, given by its sine and cosine: at (0, 1) it is the approved curl. */
const steamAt = ({x, y, height}: (typeof STEAM)[number], sin: number, cos: number) => {
  const d = STEAM_POINTS.map(({dx, up, phase, reach}, i) => {
    // The difference between -sin(phase - angle), which climbs as the angle grows, and the curl's own -sin(phase).
    const wave = Math.sin(phase) * (1 - cos) + Math.cos(phase) * sin;
    return `${i ? 'L' : 'M'}${(x + dx + reach * wave).toFixed(2)} ${(y - up * height).toFixed(2)}`;
  }).join('');
  return path(d, 'none', BLUE, 25.2) + path(d, 'none', CREAM, 11.9);
};

/** The cooler's light fails once a loop: where in the loop, for how many seconds, and its dips as shares of that time. */
const FLICKER_AT = 0.66;
const FLICKER_SECONDS = 0.5;
const DIPS = [{from: 0, to: 0.36, depth: 0.7}, {from: 0.48, to: 1, depth: 1}] as const;
/** How far the light is down: 0 on, 1 at the bottom of the deepest dip. It falls faster than it comes back. */
const flickerAt = (clock: Clock) => {
  const at = (turnOf(clock) - FLICKER_AT) / Math.min(0.3, FLICKER_SECONDS / clock.seconds);
  return DIPS.reduce((sum, {from, to, depth}) => {
    const bottom = from + (to - from) * 0.35;
    return sum + depth * (smooth(from, bottom, at) - smooth(bottom, to, at));
  }, 0);
};
/** Everything the cooler's light reaches: its wedge, cut by the ceiling and by the outside of the cooler's contour, and the counter before it. */
const WEDGE_VEIL = (() => {
  const [[x0, y0], [x1, y1], [x2, y2]] = WEDGE as [Corner, Corner, Corner, Corner];
  const side = COOLER.x + COOLER.w + 4, top = COOLER.y - 4, corner = COOLER_RADIUS + 4;
  const ceilingLeft = x0 + ((CEILING - y0) * (x1 - x0)) / (y1 - y0), ceilingRight = x1 + ((CEILING - y1) * (x2 - x1)) / (y2 - y1);
  const line = [[x0, y0], [ceilingLeft, CEILING], [ceilingRight, CEILING], [x2, y2], [0, STAGE.height], [0, COUNTER], [side, COUNTER], [side, top + corner]] as const;
  return `M${line.map((at) => at.join(' ')).join('L')}A${corner} ${corner} 0 0 0 ${side - corner} ${top}z`;
})();
/** How dark the veil gets: at 0.45 the wedge is far darker than the wall that has no light at all, and reads as a shadow. */
const VEIL = 0.3;
/** Flat, over the lit art, which is not drawn again. */
const veilAt = (level: number) => (level > 0 ? path(glassPath + WEDGE_VEIL, BLUE_DARK, 'none', 0, `opacity="${tidy(level * VEIL)}"`) : '');

const breakScene: Screen['scene'] = (props, clock) => {
  const {tags} = breakArt(props.seed), turn = turnOf(clock);
  const wave = turnOf(clock, wholeCycles(clock, STEAM_SECONDS)), twinkle = turnOf(clock, wholeCycles(clock, TWINKLE_SECONDS));
  return [
    ...BREAK_SHELVES.map((y): CornerStoreElement => ({type: 'shelf', x: 440, y, opacity: 1})),
    ...tags.map(({x, y}): CornerStoreElement => ({type: 'tag', x, y, opacity: 1})),
    ...STARS.map(([x, y], i): CornerStoreElement => ({
      type: 'star', x: WINDOW.x + x, y: WINDOW.y + y,
      opacity: STAR_LOW + (1 - STAR_LOW) * (0.5 + 0.5 * Math.cos(TAU * (twinkle - i / STARS.length))),
    })),
    ...LATE_HOMES.map(({at: [x, y], off: [from, to]}): CornerStoreElement => ({
      type: 'home', x: WINDOW.x + x, y: WINDOW.y + WINDOW.h + y,
      opacity: 1 - smooth(from, from + SWITCH, turn) + smooth(to, to + SWITCH, turn),
    })),
    {type: 'veil', opacity: flickerAt(clock)},
    ...STEAM.map(({x, lag}): CornerStoreElement => ({type: 'steam', x, sin: Math.sin(TAU * (wave - lag)), cos: Math.cos(TAU * (wave - lag)), opacity: 1})),
  ];
};

export const breakScreen: Screen = {
  scene: breakScene,
  layers: (props, scene) => {
    const {back, front} = breakArt(props.seed), read = (type: string, key: string) => readScene(scene, type, key);
    const stars = read('star', 'opacity'), homes = read('home', 'opacity'), sines = read('steam', 'sin'), cosines = read('steam', 'cos');
    const moving = STARS.map(([x, y, r], i) => circle(WINDOW.x + x, WINDOW.y + y, r, YELLOW, `opacity="${tidy(stars[i]!)}"`)).join('')
      + LATE_HOMES.map(({at}, i) => `<g opacity="${tidy(homes[i]!)}">${homeAt(at)}</g>`).join('')
      + veilAt(read('veil', 'opacity')[0]!)
      + STEAM.map((thread, i) => steamAt(thread, sines[i]!, cosines[i]!)).join('');
    return {back, moving, front};
  },
};
