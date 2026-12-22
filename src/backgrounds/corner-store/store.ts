// The `store` scene, the background of a game: shelves on a tiled wall, a conveyor for a counter, and
// two giants cut by the edges of the screen. Coordinates are px of the 1920×1080 stage.
import {
  BLUE, BLUE_DARK, CREAM, ORANGE, RED, YELLOW,
  keepArt, path, rect, seed, tidy, wholeChecker,
} from '../../overlays/corner-store/ink';
import {placeProduct, shelf, shelfBoard, type PriceTag, type ProductOptions} from '../../overlays/corner-store/products';
import {STAGE, ceilingShade, tiles} from './wall';

/** The shelves' boards, in px from the top. */
export const STORE_SHELVES = [232, 452, 672, 892] as const;

/** The belt repeats every this many px: one 12 s loop at BELT_SPEED. A whole number of the checks' 22 px. */
export const BELT_PERIOD = 528;
/** px/s, to the right. */
export const BELT_SPEED = 44;
const BELT_CHECK = 11;
const BELT_TOP = 1046;

type BeltProduct = readonly ['can' | 'candy' | 'shortcan' | 'onigiri' | 'orange', x: number, y: number, scale: number, angle: number, contour: number, options: ProductOptions];
/** The small products on the belt, one of each per period, so that no two alike stand together. */
const BELT_PRODUCTS: readonly BeltProduct[] = [
  ['onigiri', 122, 1080, 0.36, -3, 4.5, {}],
  ['candy', 250, 1077, 0.56, 0, 4.5, {fill: YELLOW, accent: RED}],
  ['shortcan', 338, 1078, 0.34, 0, 4, {fill: RED, accent: YELLOW, emblem: 'chili'}],
  ['orange', 420, 1080, 0.4, 0, 4.5, {}],
  ['can', 516, 1074, 0.84, -2, 5, {fill: ORANGE, accent: BLUE, emblem: 'bolt'}],
];

/** The checkered band and what stands on it, from one period before the screen to past its end. */
const beltArt = () => {
  const from = -BELT_PERIOD, width = Math.ceil((STAGE.width + BELT_PERIOD) / (2 * BELT_CHECK)) * 2 * BELT_CHECK;
  let s = wholeChecker(from, BELT_TOP + 14, width, 2 * BELT_CHECK, BELT_CHECK, BLUE, CREAM);
  // Two periods before the screen: a product wider than the start of its period would come in cut.
  for (let start = from - BELT_PERIOD; start < STAGE.width; start += BELT_PERIOD) {
    for (const [name, x, y, scale, angle, contour, options] of BELT_PRODUCTS) {
      if (start + x > from - 100 && start + x < STAGE.width + 100) {
        s += placeProduct(name, start + x, y, scale, angle, contour, options, name === 'can' ? [8, 6] : null);
      }
    }
  }
  return s;
};

const giants = () => {
  const can = placeProduct('can', -122, 1016, 2.45, 0, 9, {fill: RED, accent: BLUE});
  const chopsticks = path('M1838 1114L1948 782l14 6L1858 1120z', RED, BLUE, 5) + path('M1872 1114L1976 816l14 6L1892 1120z', RED, BLUE, 5);
  // The approved noodles.
  seed(8);
  return can + chopsticks + placeProduct('bowl', 1908, 1488, 1.9, 0, 9, {lid: false});
};

/** `back` and `front` stand still; the tags swing and the belt runs, between the two. */
export type StoreArt = {back: string; tags: PriceTag[]; belt: string; front: string};
export const storeArt = keepArt('corner-store-shop', (seedValue: number): StoreArt => {
  let back = tiles(44) + ceilingShade(0.42, 20, 190);
  const tags: PriceTag[] = [];
  seed(seedValue);
  for (const y of STORE_SHELVES) {
    // Blue packs would sink into the blue of the frames and the counter; the boxes are too plain at this scale.
    back += shelf(-60, 1960, y, {scale: 1.06, skip: ({name, options}) => options.fill === BLUE || name === 'box'});
    const board = shelfBoard(-10, 1930, y, 18);
    back += board.plank;
    tags.push(...board.tags);
  }
  back += rect(0, BELT_TOP, STAGE.width, 40, BLUE) + rect(0, BELT_TOP, STAGE.width, 6, BLUE_DARK);
  return {back, tags, belt: beltArt(), front: giants()};
});

/** What moves: each tag turned by its angle, in degrees, about the point it hangs from, and the belt `beltX` px along. */
export const storeAt = ({tags, belt}: StoreArt, angles: readonly number[], beltX: number) =>
  tags.map(({x, y, svg}, i) => `<g transform="rotate(${tidy(angles[i]!)} ${tidy(x)} ${tidy(y)})">${svg}</g>`).join('')
  + `<g transform="translate(${tidy(beltX)} 0)">${belt}</g>`;
