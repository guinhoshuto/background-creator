// The shop with its lights out: every colour of a drawing falls to two ambers and two blues, so a product
// keeps its shape and its label but not its colours.
import {
  BLUE, BLUE_DARK, CREAM, CREAM_DARK, GREEN, GREEN_DARK, ICE, ORANGE, ORANGE_DARK, RED, RED_DARK, RED_LIGHT, YELLOW, YELLOW_DARK, YELLOW_LIGHT,
  DOT_INK,
} from '../../overlays/corner-store/ink';

/** The wall, what is cream or ice, and the flat shadows. */
export const DIM_WALL = '#DB930D', DIM_LIGHT = '#EFB02C', DIM_SHADE = '#BF7806';
/** The dots on what falls to BLUE. */
const DIM_DOTS = '#1A2F92';

const DIM: Readonly<Record<string, string>> = {
  [YELLOW]: DIM_WALL, [YELLOW_LIGHT]: '#E4A21F', [YELLOW_DARK]: DIM_SHADE,
  [CREAM]: DIM_LIGHT, [CREAM_DARK]: DIM_WALL, [ICE]: DIM_LIGHT,
  [RED]: BLUE, [GREEN]: BLUE, [ORANGE]: BLUE, [RED_LIGHT]: BLUE,
  [BLUE]: BLUE_DARK, [RED_DARK]: BLUE_DARK, [GREEN_DARK]: BLUE_DARK, [ORANGE_DARK]: BLUE_DARK, [BLUE_DARK]: BLUE_DARK,
  [DOT_INK[RED]!]: DIM_DOTS, [DOT_INK[GREEN]!]: DIM_DOTS, [DOT_INK[ORANGE]!]: DIM_DOTS,
  [DOT_INK[YELLOW]!]: DIM_SHADE, [DOT_INK[CREAM]!]: DIM_WALL, [DOT_INK[ICE]!]: DIM_WALL, [DOT_INK[CREAM_DARK]!]: DIM_SHADE,
  [DOT_INK[RED_DARK]!]: BLUE_DARK, [DOT_INK[BLUE_DARK]!]: BLUE_DARK,
};

/** A drawing with the lights out. A colour the shop does not have would stay lit, so it is refused. */
export const dim = (svg: string) => svg.replace(/#[0-9A-F]{6}/gi, (color) => {
  const dark = DIM[color.toUpperCase()];
  if (!dark) throw new Error(`Corner Store has no lights-out colour for ${color}: add it to DIM.`);
  return dark;
});
