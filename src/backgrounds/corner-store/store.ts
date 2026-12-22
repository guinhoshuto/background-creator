// The `store` scene, the background of a game: shelves on a tiled wall, a conveyor for a counter, and
// two giants cut by the edges of the screen. Coordinates are px of the 1920×1080 stage.
import {
  BLUE, BLUE_DARK, CREAM, GREEN, ORANGE, RED, YELLOW,
  group, halftone, keepArt, path, rect, seed, smooth, tidy, wholeChecker,
} from '../../overlays/corner-store/ink';
import {placeProduct, shelf, shelfBoard, type PriceTag, type ProductName, type ProductOptions, type Stock} from '../../overlays/corner-store/products';
import {STAGE, ceilingShade, tiles} from './wall';

/** The shelves' boards, in px from the top. */
export const STORE_SHELVES = [262, 542, 822] as const;

/** The colour of a product that is stocked without one. */
const OWN_COLOR: Partial<Record<ProductName, string>> = {bottle: GREEN, carton: GREEN, bag: GREEN, shortcan: GREEN, jar: ORANGE, juice: ORANGE};
type Facing = {stock: Stock; left: number; right: number};
/** How far past the last product a group of three can reach, gaps included. */
const GROUP_REACH = 500;
/**
 * One shelf of products, varied whatever the seed: two groups side by side are never the same product nor
 * the same colour, and a group does not stand under the same one of the shelf `above`.
 */
const variedShelf = (y: number, above: readonly Facing[]) => {
  const row: Facing[] = [], from = -60;
  let picked: Stock | null = null, refused = 0;
  const colorOf = ({name, options}: Stock) => options.fill ?? OWN_COLOR[name];
  const svg = shelf(from, STAGE.width + 40, y, {
    scale: 1.28, contour: 5,
    skip: (stock) => {
      const {name, options} = stock, left = row.at(-1)?.right ?? from;
      // Blue packs would sink into the blue of the frames and the counter; the boxes are too plain at this scale.
      if (options.fill === BLUE || name === 'box' || (picked && (picked.name === name || colorOf(picked) === colorOf(stock)))) return true;
      // Six products always pass the rules before this one; it gives in rather than leave none.
      if (refused < 60 && above.some((it) => it.stock === stock && it.right > left && it.left < left + GROUP_REACH)) { refused += 1; return true; }
      picked = stock;
      refused = 0;
      return false;
    },
    // Where the shelf tells the place of each product. One right behind the giant can would only peep over its lid.
    hidden: (left, right) => { row.push({stock: picked!, left, right}); return y === STORE_SHELVES[2] && right < 350; },
  });
  return {svg, row};
};

/** The belt repeats every this many px: one 12 s loop at BELT_SPEED. A whole number of the checks' 44 px. */
export const BELT_PERIOD = 528;
/** px/s, to the right. */
export const BELT_SPEED = 44;
const BELT_CHECK = 22;
/** The counter: its far edge, and where its top ends and the checkered front begins. */
const BELT_TOP = 974;
export const BELT_FRONT = 1036;

type BeltProduct = readonly ['can' | 'candy' | 'shortcan' | 'onigiri' | 'orange', x: number, y: number, scale: number, angle: number, contour: number, options: ProductOptions];
/** The products on the belt, one of each per period, so that no two alike stand together. */
const BELT_PRODUCTS: readonly BeltProduct[] = [
  ['onigiri', 98, 1026, 0.95, -3, 6, {}],
  ['can', 234, 1026, 0.8, 2, 6, {fill: ORANGE, accent: BLUE, emblem: 'bolt'}],
  ['orange', 370, 1028, 0.92, 0, 6, {}],
  ['shortcan', 492, 1026, 0.74, 0, 6, {fill: RED, accent: YELLOW, emblem: 'fish'}],
];
/** In front of all the others: a neighbour drawn later would cut its wrapper. */
const BELT_CANDY: BeltProduct = ['candy', 28, 1034, 0.8, -8, 5, {fill: YELLOW, accent: RED}];

/** The checkered front and what stands behind it, from one period before the screen to past its end. */
const beltArt = () => {
  const from = -BELT_PERIOD, width = Math.ceil((STAGE.width + BELT_PERIOD) / (2 * BELT_CHECK)) * 2 * BELT_CHECK;
  let s = wholeChecker(from, BELT_FRONT, width, 2 * BELT_CHECK, BELT_CHECK, BLUE, CREAM);
  for (const products of [BELT_PRODUCTS, [BELT_CANDY]]) {
    // Two periods before the screen: a product wider than the start of its period would come in cut.
    for (let start = from - BELT_PERIOD; start < STAGE.width; start += BELT_PERIOD) {
      for (const [name, x, y, scale, angle, contour, options] of products) {
        if (start + x > from - 100 && start + x < STAGE.width + 100) {
          s += placeProduct(name, start + x, y, scale, angle, contour, options, [9, 6, BLUE_DARK]);
        }
      }
    }
  }
  return s;
};

const giants = () => {
  const x = 74, y = 1150, scale = 2.75, angle = 7, contour = 9;
  const can = placeProduct('can', x, y, scale, angle, contour, {fill: RED, accent: BLUE}, [20, 14, BLUE])
    // The off-register red would show as a thread between the contour and the shadow.
    + group(x, y, angle, scale, path('M55 -194q10 6 8 16v158q0 12 -10 18', 'none', BLUE, (contour * 1.2) / scale));
  // The approved noodles.
  seed(8);
  const bowl = placeProduct('bowl', 1716, 1292, 1.85, -4, 9, {lid: false}, [20, 14, BLUE]);
  // The chopsticks stand in the broth, behind one more wave of noodles.
  const chopsticks = path('M1838 900L1932 612l17 6L1856 902z', RED, BLUE, 6) + path('M1882 906L1978 640l17 6L1900 908z', RED, BLUE, 6)
    + path('M1812 906q30 -28 62 -12t60 0v18q-30 16 -60 0t-62 -6z', YELLOW, BLUE, 6);
  return can + bowl + chopsticks;
};

/** `back` and `front` stand still; the tags swing and the belt runs, between the two. */
export type StoreArt = {back: string; tags: PriceTag[]; belt: string; front: string};
export const storeArt = keepArt('corner-store-shop', (seedValue: number): StoreArt => {
  let back = tiles(44) + ceilingShade(0.42, 20, 190), above: readonly Facing[] = [];
  const tags: PriceTag[] = [];
  seed(seedValue);
  for (const y of STORE_SHELVES) {
    const {svg, row} = variedShelf(y, above), board = shelfBoard(-10, 1930, y, 18);
    // The board's shade on the wall, from under its flat shadow.
    back += svg + halftone(YELLOW, (_, at) => 0.5 * (1 - smooth(y + 34, y + 110, at)), 0, y + 34, STAGE.width, 80, 9) + board.plank;
    tags.push(...board.tags);
    above = row;
  }
  back += rect(0, BELT_TOP, STAGE.width, STAGE.height - BELT_TOP, BLUE) + rect(0, BELT_TOP, STAGE.width, 6, BLUE_DARK);
  return {back, tags, belt: beltArt(), front: giants()};
});

/** What moves: each tag turned by its angle, in degrees, about the point it hangs from, and the belt `beltX` px along. */
export const storeAt = ({tags, belt}: StoreArt, angles: readonly number[], beltX: number) =>
  tags.map(({x, y, svg}, i) => `<g transform="rotate(${tidy(angles[i]!)} ${tidy(x)} ${tidy(y)})">${svg}</g>`).join('')
  + `<g transform="translate(${tidy(beltX)} 0)">${belt}</g>`;
