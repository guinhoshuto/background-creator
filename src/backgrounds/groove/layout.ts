/**
 * What the two groove prints draw, as data: the shader (./shader.ts) gets every number here through
 * uniforms, so the tests can read the drawing. Lengths are pixels of the 1920x1080 frame. Colours are
 * indexes into the print's five colours: 0 main, 1 light, 2 cool, 3 warm, 4 deep.
 */

/** The bands print, from the inside out: width and colour. One set of them is the period of the flow. */
export const GROOVE_BANDS = [
  {width: 58, color: 0}, {width: 34, color: 1}, {width: 70, color: 2},
  {width: 44, color: 3}, {width: 52, color: 4}, {width: 26, color: 1},
] as const;
export const GROOVE_BANDS_PERIOD = GROOVE_BANDS.reduce((total, {width}) => total + width, 0);

/** The slot the bands are born in: a rounded bar where the game window sits (centre, half length of its spine). */
export const GROOVE_SLOT = {x: 740, y: 460, spine: 250, radius: 170} as const;
/**
 * The other centres the bands open from. The three small ones stand where the big ones meet: without
 * them the flat ground between two centres grew to 314 px of one colour, which changed all at once.
 */
export const GROOVE_WELLS = [
  {x: 1700, y: 300, radius: 40, squeeze: 1.05}, {x: 1720, y: 860, radius: 60, squeeze: 1}, {x: 60, y: 1010, radius: 20, squeeze: 1.1},
  {x: 1330, y: 1130, radius: 10, squeeze: 1}, {x: 1390, y: -60, radius: 10, squeeze: 1}, {x: 1480, y: 590, radius: -20, squeeze: 1},
] as const;
/** Radius of the bend where the bands of two centres meet, in px. */
export const GROOVE_MERGE = 110;

/** Colours of a flower's rings, from the centre of the cycle outwards. */
export const GROOVE_SCHEMES = [[0, 1, 2], [3, 1, 4], [2, 1, 3], [1, 0, 4], [4, 3, 1], [1, 2, 0]] as const;

export type GrooveFlower = {x: number; y: number; radius: number; petals: number; turn: 1 | -1; scheme: number; phase: number};

const flower = ([x, y, radius, petals, scheme, turn, phase]: readonly [number, number, number, number, number, 1 | -1, number]): GrooveFlower =>
  ({x, y, radius, petals, scheme, turn, phase});

/** The flowers print, from the back to the front: big ones first, small ones on top of their seams. */
export const GROOVE_FLOWERS: readonly GrooveFlower[] = ([
  [430, 380, 350, 8, 0, 1, 0], [1650, 720, 380, 8, 2, -1, 0.3], [1180, 210, 270, 7, 1, -1, 0.6], [860, 860, 310, 7, 4, 1, 0.15],
  [90, 960, 280, 7, 2, -1, 0.5], [1880, 130, 250, 8, 3, 1, 0.8], [1310, 1040, 220, 6, 0, 1, 0.4], [770, 60, 180, 6, 2, 1, 0.2],
  [30, 120, 190, 6, 1, 1, 0.7], [1190, 610, 165, 7, 5, 1, 0.1], [500, 800, 130, 6, 1, -1, 0.9], [1500, 390, 120, 6, 4, 1, 0.35],
  [1010, 480, 92, 6, 3, -1, 0.55], [1960, 480, 130, 6, 0, -1, 0.25], [690, 620, 84, 6, 5, 1, 0.45], [300, 1050, 100, 6, 4, 1, 0.65],
  [1560, 60, 88, 6, 0, -1, 0.05], [1090, 1000, 78, 6, 2, 1, 0.75],
] as const).map(flower);

/** Flat flowers one tone over the ground, behind the others, so the wall has depth in the gaps. */
export const GROOVE_BACK_FLOWERS: readonly GrooveFlower[] = ([
  [815, 325, 125, 6], [640, 250, 150, 6], [880, 560, 120, 6], [330, 790, 170, 7], [1420, 560, 150, 7], [1000, 330, 95, 6],
  [1500, 210, 130, 6], [1700, 330, 110, 6], [620, 960, 120, 6], [250, 60, 110, 6], [1440, 890, 120, 6], [60, 620, 130, 7],
  [1090, 760, 95, 6], [1000, 30, 100, 6], [700, 760, 80, 6], [1880, 950, 140, 6],
] as const).map(([x, y, radius, petals], index) => flower([x, y, radius, petals, 4, index % 2 === 0 ? -1 : 1, 0]));
