// Corner Store draft: the still art of each piece, built once per piece and kept (artOf), plus the
// geometry the moving parts need. Nothing here reads the frame. Coordinates are the approved board's:
// game window 52,82 1408x792, camera 1518,82 340x192, first text bar 40,920 464x120.
import {
  BLUE, BLUE_DARK, BLUE_LIGHT, CREAM, CREAM_DARK, GREEN, ICE, RED, RED_DARK, RED_LIGHT, YELLOW, YELLOW_DARK, YELLOW_LIGHT, ORANGE, BLUE_NEAR,
  barcode, beginArt, checker, circle, clip, group, halftone, linear, misprint, outline, path, rect, roundRect, roundRectLength,
  screenPeriod, seed, smooth, star, takeDots,
} from './ink';
import {board, bolt, citrus, put, shelf} from './products';

export const PIECES = ['receipt', 'coupon', 'game', 'waiting'] as const;
export type Piece = (typeof PIECES)[number];

export const GAME_WINDOW = {x: 52, y: 82, w: 1408, h: 792, radius: 8};
export const CAMERA_WINDOW = {x: 1518, y: 82, w: 340, h: 192};
/** How far the awning may come into the game window, contour included. */
export const AWNING_LIMIT = 32;

/** Dots drawn, split by what happens to them each frame. */
export type DotCount = {still: number; moving: number};
/** A closed contour with a second blue running along it: its length in px, and whether the parts above `back` cover it. */
export type Runner = {d: string; width: number; length: number; color: string; under: boolean};

export type Awning = {hinge: number; bottom: number; contour: number; x0: number; x1: number; scallops: string[]; roof: string};
/** Cloth awning, cut by the top of the screen: the still roof, and one drawing per scallop of the valance. */
const awning = (x0: number, x1: number, hinge: number, bottom: number, count: number, contour = 5): Awning => {
  const w = (x1 - x0) / count, drop = Math.min(w * 0.42, (bottom - hinge) * 0.5);
  let roof = '';
  const scallops: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = x0 + i * w, fill = i % 2 ? CREAM : RED, s0 = w * 0.25 * (1 - (2 * i) / count), s1 = w * 0.25 * (1 - (2 * (i + 1)) / count);
    const d = `M${x} ${hinge}h${w}V${bottom - drop}a${w / 2} ${drop} 0 0 1 ${-w} 0z`;
    roof += path(`M${x + s0} -20L${x} ${hinge}h${w}L${x + w + s1} -20z`, i % 2 ? CREAM_DARK : RED_DARK, BLUE, contour * 0.8);
    scallops.push(path(d, fill) + clip(d, halftone(fill, (_, y) => 0.95 * (1 - smooth(hinge - 4, hinge + (bottom - hinge) * 0.62, y)), x, hinge, w, bottom - hinge)) + path(d, 'none', BLUE, contour));
  }
  return {hinge, bottom, contour, x0, x1, scallops, roof};
};

export type Seal = {x: number; y: number; tilt: number; teeth: number; shadow: string; burst: string; icon: string};

/**
 * The receipt, as the layers its three movements need. `sign` is the way out of the slot (1 down, -1 up);
 * `hidden` is how far back the paper goes to be all inside. The slot's shade stays still on the paper.
 */
export type Receipt = {
  sign: 1 | -1; hidden: number;
  /** What the slot lets show, for the paper and for its flat shadow. */
  slot: string; shadowSlot: string; shadow: string;
  paper: string; body: string; contour: string; contourWidth: number;
  /** The shaded edge, one screen period longer at both ends; it repeats every `printPeriod`. */
  edge: string; slotShade: string;
  /** The printed footer: at rest, and as the column that rolls through `printWindow` every `printPeriod`. */
  print: string; printColumn: string; printWindow: string; printPeriod: number;
  /** Perforation lines, dashed; they run only where there is no other contour to carry the constant movement. */
  rules: string; ruleWidth: number; ruleDash: readonly [number, number]; rulesRun: boolean;
  /** Drawn over the paper: the lip of the slot. */
  lip: string;
};

export type Art = {
  /** Bottom to top: back, the runners under, middle, the valance, front, the runners over, the receipt, the seal, the lights. */
  back: string; middle: string; front: string;
  runners: Runner[]; awning: Awning | null; seal: Seal | null; receipt: Receipt | null;
  lights: {x: number; y: number; size: number; shape: 'round' | 'square'; on: string; off: string; delay: number}[];
  dots: DotCount;
};

/** Paper edge screen whose vertical repeat fits a whole number of times in the print's period. */
const edgePitch = (printPeriod: number) => printPeriod / Math.round(printPeriod / screenPeriod(6.4)) / Math.SQRT2;
const teeth = (count: number, width: number, depth: number) => {
  let d = '';
  for (let i = 0; i < count; i++) d += `l${width / count / 2} ${depth}l${width / count / 2} ${-depth}`;
  return d;
};
const marks = (x0: number, x1: number, y: number) => {
  let s = '';
  for (let x = x0; x <= x1; x += 24) s += path(`M${x} ${y - 6}l6 6l-6 6l-6 -6z`, BLUE_DARK);
  return s;
};

const receiptArt = (): Omit<Art, 'dots'> => {
  const face = roundRect(1496, 304, 394, 58, 12), slot = roundRect(1508, 323, 370, 24, 12);
  const back = path(face, YELLOW_DARK, 'none', 0, 'transform="translate(9 9)"') + path(face, RED) + clip(face, halftone(RED, linear(1690, 320, 1900, 372), 1496, 304, 394, 60)) + path(face, 'none', BLUE, 6);
  const front = path('M1512 314h120', 'none', RED_LIGHT, 5) + circle(1868, 315, 4, GREEN, outline(BLUE, 2.5)) + path(slot, BLUE_DARK, BLUE, 5);
  const foot = Array.from({length: 20}, (_, i) => `l-8.65 ${i % 2 ? -14 : 14}l-8.65 ${i % 2 ? 14 : -14}`).join('');
  const top = 335 - 24, printPeriod = 96, pitch = edgePitch(printPeriod);
  seed(4);
  const bars = barcode(1566, 884, 270, 50, BLUE_DARK);
  return {
    back, middle: '', front, awning: null, seal: null,
    runners: [{d: face, width: 6, length: roundRectLength(394, 58, 12), color: BLUE_NEAR, under: true}],
    lights: [{x: 1853, y: 315, size: 4, shape: 'round', on: YELLOW, off: YELLOW_DARK, delay: 0}],
    receipt: {
      sign: 1, hidden: 660, slot: 'M1400 335H1920V1080H1400z', shadowSlot: 'M1400 341H1920V1080H1400z', shadow: 'translate(9 6)',
      paper: `M1520 ${top}h346V962${foot}z`, body: '', contour: `M1866 ${top}V962${foot}V${top}`, contourWidth: 5,
      edge: halftone(CREAM, (x) => 0.85 * smooth(1838, 1868, x), 1826, top - printPeriod, 40, 700 + 2 * printPeriod, pitch),
      slotShade: halftone(CREAM, (_, y) => 1 - smooth(334, 378, y), 1520, 330, 346, 50),
      print: bars, printColumn: bars + marks(1587, 1815, 957), printWindow: 'M1522 872H1864V990H1522z', printPeriod,
      rules: 'M1534 866h318', ruleWidth: 3, ruleDash: [3, 9], rulesRun: false,
      lip: path('M1517 335H1869', 'none', BLUE_DARK, 5),
    },
  };
};

const heart = (q: number) => `M0 ${q * 0.8}C${-q * 1.5} ${-q * 0.2} ${-q * 0.7} ${-q * 1.1} 0 ${-q * 0.35}C${q * 0.7} ${-q * 1.1} ${q * 1.5} ${-q * 0.2} 0 ${q * 0.8}z`;

const couponArt = (): Omit<Art, 'dots'> => {
  const d = 'M40 920h464v38a22 22 0 0 0 0 44v38h-464v-38a22 22 0 0 0 0 -44z', q = 9;
  const rule = `M${40 + q} ${920 + q}h${464 - 2 * q}v24a28 28 0 0 0 0 54v24h${2 * q - 464}v-24a28 28 0 0 0 0 -54z`;
  return {
    back: path(d, YELLOW_DARK, 'none', 0, 'transform="translate(9 9)"') + misprint(d, RED, 6, halftone(RED, linear(340, 930, 520, 1050, 0.8), 40, 918, 466, 124)),
    middle: '', front: path(rule, 'none', CREAM, 2.5, 'opacity=".75"') + path('M178 934v94', 'none', CREAM, 5, 'stroke-dasharray="2 11"'),
    awning: null, receipt: null, lights: [],
    runners: [{d, width: 6, length: 2 * 464 + 4 * 38 + 2 * Math.PI * 22, color: BLUE_NEAR, under: false}],
    seal: {x: 120, y: 980, tilt: -8, teeth: 16, shadow: '', burst: path(star(16, 47, 37), YELLOW, BLUE, 5), icon: path(heart(22), RED, BLUE, 5)},
  };
};

const gameArt = (): Omit<Art, 'dots'> => {
  const w = GAME_WINDOW, hole = roundRect(w.x, w.y, w.w, w.h, w.radius);
  const cam = CAMERA_WINDOW, camHole = `M${cam.x} ${cam.y}h${cam.w}v${cam.h}h${-cam.w}z`, cut = 'fill-rule="evenodd"';
  const rim = roundRect(46, 60, 1428, 828, 14), contour = 5;
  const back = path(roundRect(52, 52, 1442, 858, 20) + hole, YELLOW_DARK, 'none', 0, cut) + path(roundRect(40, 40, 1442, 856, 20) + hole, BLUE, 'none', 0, cut)
    + path(rim, 'none', BLUE_LIGHT, 3) + Array.from({length: 14}, (_, i) => path(`M${1250 + i * 13} 880v9`, 'none', ICE, 4)).join('')
    + path(roundRect(50, 80, 1412, 796, 9), 'none', BLUE_DARK, 4);
  const handle = path(roundRect(1465, 372, 28, 250, 14), YELLOW_DARK, 'none', 0, 'transform="translate(7 7)"') + path(roundRect(1465, 372, 28, 250, 14), CREAM, BLUE_DARK, 5) + path('M1474 392v120', 'none', '#FFFFFF', 5);
  // The lowest point of the hem, contour included, is exactly AWNING_LIMIT px inside the window; the sway only lifts it.
  const top = awning(2, 1494, 42, w.y + AWNING_LIMIT - contour / 2, 15, contour);
  // The plan's change 3: blue where the board had green, so the round sign recalls no real store.
  const sign = group(20, 2, 0, 1, circle(7, 8, 64, YELLOW_DARK) + circle(0, 0, 64, CREAM, outline(BLUE, 6)) + circle(0, 0, 50, BLUE_LIGHT, outline(BLUE, 4)) + citrus(37, 4));
  const shell = roundRect(1492, 54, 392, 250, 26), bezel = roundRect(1507, 71, 362, 214, 12);
  const inside = (x: number, y: number) => x > 1507 && x < 1869 && y > 71 && y < 285;
  const edge = linear(1690, 170, 1900, 300);
  const monitor = path('M1672 -10h34v66h-34z', ICE, BLUE, 5) + path(roundRect(1636, 36, 106, 20, 8), CREAM, BLUE, 5)
    + path(`${roundRect(1492 + 9, 54 + 9, 392, 250, 26)}${camHole}`, YELLOW_DARK, 'none', 0, cut)
    + path(shell + camHole, CREAM, 'none', 0, cut) + clip(shell, halftone(CREAM, (x, y) => (inside(x, y) ? 0 : edge(x, y)), 1490, 30, 410, 290)) + path(shell, 'none', BLUE, 6)
    + path(bezel + camHole, BLUE_DARK, 'none', 0, cut) + path(bezel, 'none', BLUE, 5) + path('M1520 294h40M1572 294h14', 'none', BLUE, 4);
  return {
    back, middle: handle + top.roof, front: sign + monitor, awning: top, seal: null, receipt: null,
    runners: [{d: rim, width: 3, length: roundRectLength(1428, 828, 14), color: '#7C93E6', under: true}, {d: shell, width: 6, length: roundRectLength(392, 250, 26), color: BLUE_NEAR, under: false}],
    lights: [{x: 1856, y: 294.5, size: 5, shape: 'round', on: RED, off: '#5E1A2E', delay: 0}],
  };
};

const waitingArt = (seedValue: number): Omit<Art, 'dots'> => {
  seed(seedValue);
  let back = rect(0, 0, 1920, 1080, YELLOW);
  for (let i = 0; i < 21; i++) back += rect(i * 96 - 4, 0, 5, 1080, YELLOW_LIGHT);
  for (let i = 0; i < 13; i++) back += rect(0, i * 96 - 4, 1920, 5, YELLOW_LIGHT);
  back += halftone(YELLOW, (_, y) => 0.5 * (1 - smooth(60, 300, y)), 0, 0, 1920, 300, 9);
  // A nudge lowers the paper by 14 px, so a tall product right behind it would show over the torn edge: it stays out.
  const behindPaper = (left: number, right: number, top: number) => left > 632 && right < 1296 && top < 172;
  for (const y of [366, 618, 870]) back += shelf(-60, 1960, y, 1.2, 4.5, behindPaper) + board(-10, 1930, y, 22);
  // The night outside, over the top right shelf.
  const nx = 1420, ny = 118, nw = 440, nh = 236, night = roundRect(nx, ny, nw, nh, 10);
  back += path(roundRect(nx + 12, ny + 12, nw, nh, 10), YELLOW_DARK) + path(night, BLUE_DARK, BLUE, 16)
    + clip(night, halftone(BLUE_DARK, (_, y) => 0.75 * smooth(ny + 40, ny + 200, y), nx, ny, nw, nh, 9) + circle(nx + 318, ny + 78, 46, CREAM) + circle(nx + 338, ny + 64, 40, BLUE_DARK)
      + ([[60, 40, 5], [120, 92, 3.5], [186, 44, 4], [236, 110, 3.5], [90, 140, 3.5], [398, 140, 4], [270, 34, 3]] as const).map(([a, b, q]) => circle(nx + a, ny + b, q, YELLOW)).join('')
      + path(`M${nx} ${ny + nh}v-58h54v-34h70v50h46v-66h84v84h60v-46h72v30h60v44z`, BLUE)
      + ([[70, 170], [92, 170], [186, 140], [208, 140], [186, 164], [330, 176]] as const).map(([a, b]) => rect(nx + a, ny + b, 11, 13, YELLOW)).join(''))
    + path(night, 'none', CREAM, 7) + path(`M${nx + nw / 2} ${ny}v${nh}`, 'none', CREAM, 7) + path(roundRect(nx - 4, ny - 4, nw + 8, nh + 8, 13), 'none', BLUE, 5);
  const top = awning(-20, 1940, 44, 116, 19, 6);
  back += top.roof;
  let front = put('bottle', 588, 1010, 1.75, -4, 7, {a: GREEN, b: YELLOW, c: RED, em: 'fish'}, [14, 12, YELLOW_DARK]) + put('carton', 1392, 1010, 1.8, 4, 7, {a: RED, b: BLUE, em: 'leaf'}, [14, 12, YELLOW_DARK]);
  front += rect(0, 962, 1920, 120, BLUE) + rect(0, 962, 1920, 10, BLUE_DARK) + checker(0, 1006, 1920, 80, 20, BLUE, CREAM);
  // The register: a front face and a top face with the slot in it; the paper stands inside the slot.
  const px0 = 632, px1 = 1296, rise = 150, bottom = 916, face = roundRect(540, 912, 836, 240, 26), lid = 'M584 868H1332L1376 930V938H540V930z', hole = roundRect(600, 892, 728, 26, 13);
  front += path(face, YELLOW_DARK, 'none', 0, 'transform="translate(14 0)"') + path(face, RED) + clip(face, halftone(RED, linear(950, 960, 1400, 1100), 540, 912, 836, 170)) + path(face, 'none', BLUE, 8)
    + path(lid, RED_LIGHT, BLUE, 8) + clip(lid, halftone('#D23A1F', linear(1000, 870, 1380, 940, 0.8), 540, 868, 836, 70)) + path(hole, BLUE_DARK, BLUE, 6);
  const keys = [[CREAM, YELLOW, CREAM, CREAM, GREEN, CREAM, CREAM, YELLOW, CREAM], [CREAM, CREAM, YELLOW, CREAM, CREAM, CREAM, ORANGE, CREAM, CREAM]];
  keys.forEach((row, j) => row.forEach((fill, i) => { front += path(roundRect(640 + i * 56, 966 + j * 50, 42, 34, 8), fill, BLUE, 5); }));
  front += path(roundRect(1160, 964, 168, 58, 8), BLUE_DARK, BLUE, 5);
  // The receipt's random draws come here, as on the board, so the noodles after them stay the approved ones.
  seed(9);
  const bars = group(px0 + 118, 796, 0, 1, barcode(0, 0, 430, 56, BLUE_DARK));
  front += put('bowl', 250, 1130, 1.86, -3, 11, {}, [20, 14, BLUE]) + put('can', 1690, 1216, 4.35, 9, 13, {a: ORANGE, b: BLUE, em: 'citrus'}, [20, 14, BLUE]);
  front += put('orange', 1420, 1066, 1.15, 0, 7, {}, [10, 8, BLUE_DARK]) + put('onigiri', 548, 1072, 1.1, -5, 7, {}, [10, 8, BLUE_DARK]) + put('candy', 1330, 1078, 0.95, -8, 6, {a: GREEN}, [8, 6, BLUE_DARK]);
  const paper = `M${px0} ${bottom}V${rise}${teeth(24, px1 - px0, -20)}V${bottom}`, printPeriod = 112, pitch = edgePitch(printPeriod);
  const burst = star(18, 86, 70);
  return {
    back, middle: '', front, awning: top, runners: [],
    receipt: {
      sign: -1, hidden: 804, slot: `M0 0H1920V${bottom}H0z`, shadowSlot: `M0 0H1920V${bottom - 12}H0z`, shadow: 'translate(18 10)',
      paper: `${paper}z`, body: halftone(CREAM, (_, y) => 0.55 * (1 - smooth(rise, rise + 64, y)), px0, rise - 24, px1 - px0, 90), contour: paper, contourWidth: 8,
      edge: halftone(CREAM, (x) => 0.9 * smooth(px1 - 52, px1, x), px1 - 60, rise - 24 - printPeriod, 60, 790 + 2 * printPeriod, pitch),
      slotShade: halftone(CREAM, (_, y) => 0.95 * smooth(866, 900, y), px0, 860, px1 - px0, 56) + halftone(BLUE_DARK_SHADE, (_, y) => 0.3 + 0.75 * smooth(890, 916, y), px0, 893, px1 - px0, 24, 7),
      print: bars, printColumn: bars + marks(px0 + 124, px0 + 544, 880), printWindow: `M${px0 + 6} 784H${px1 - 6}V${bottom}H${px0 + 6}z`, printPeriod,
      rules: `M${px0 + 44} 452H${px1 - 44}M${px0 + 44} 776H${px1 - 44}`, ruleWidth: 5, ruleDash: [5, 14], rulesRun: true,
      lip: path('M613 918H1315', 'none', BLUE, 6),
    },
    seal: {x: 1338, y: 166, tilt: 10, teeth: 18, shadow: path(burst, YELLOW_DARK), burst: path(burst, RED, BLUE, 8), icon: bolt(46, 6)},
    lights: [0, 1, 2, 3].map((i) => ({x: 1193 + i * 34, y: 993, size: 9, shape: 'square' as const, on: '#6FE07E', off: GREEN, delay: i / 4})),
  };
};
/** The slot's own shade on the paper prints in the plain dark blue, not in its screen ink. */
const BLUE_DARK_SHADE = '#122476';

/** Every still scene is drawn again only when the seed changes, never per frame. */
const kept = new Map<string, Art>();
export const artOf = (piece: Piece, seedValue: number): Art => {
  const key = piece === 'waiting' ? `${piece}-${seedValue}` : piece;
  const found = kept.get(key);
  if (found) return found;
  beginArt(piece, seedValue);
  const art = {receipt: receiptArt, coupon: couponArt, game: gameArt, waiting: () => waitingArt(seedValue)}[piece]();
  const total = takeDots();
  const count = (markup: string) => markup.match(/h\.01/g)?.length ?? 0;
  const still = count(art.back) + count(art.middle) + count(art.front);
  const built: Art = {...art, dots: {still, moving: total - still}};
  kept.set(key, built);
  return built;
};
