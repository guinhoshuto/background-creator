// The crowd of stamps behind the Pen Pal Post frames, and the thread that ties the kit together: the
// approved layout (PP-01), as tables. Back row darkened for depth; front row in full colour, on the strips
// the frames leave visible.
import {C, STAMPS, at, line, liveGrain, num, path, perforated, shadow, stamp, type StampName} from './stamps';

/** Stamp, centre x and y, width, rotation in degrees. */
export type CrowdEntry = readonly [StampName, number, number, number, number];

export const BACK: readonly CrowdEntry[] = [
  ['radio', 230, 10, 230, 8], ['bloom', 690, 0, 170, -10], ['peak', 1010, 8, 230, 6], ['cactus', 1270, 10, 170, -8],
  ['comet', 1500, 60, 220, 12], ['light', 1760, 10, 170, -6], ['yarn', 10, 250, 220, -14], ['comet', 14, 540, 220, 10],
  ['fruit', 16, 800, 220, -8], ['radio', 1910, 440, 220, 10], ['cactus', 1912, 700, 170, -6], ['peak', 1908, 1000, 220, 8],
  ['bloom', 330, 1066, 170, 10], ['light', 760, 1070, 170, -12], ['yarn', 1110, 1066, 220, 8], ['cactus', 1420, 1060, 170, 12],
  ['radio', 1494, 420, 200, -78], ['bloom', 1494, 760, 160, 8], ['peak', 270, 906, 220, -6], ['comet', 740, 908, 220, 6],
  ['fruit', 1230, 908, 220, -6],
];
export const FRONT: readonly CrowdEntry[] = [
  ['light', 92, 66, 220, -9], ['peak', 440, 30, 320, 5], ['fruit', 860, 34, 320, -6], ['yarn', 1156, 22, 330, 4],
  ['cactus', 1400, 70, 210, 9], ['comet', 1664, 22, 320, -5], ['bloom', 1888, 120, 210, 10], ['radio', 1890, 270, 300, -9],
  ['light', 1900, 560, 220, 7], ['fruit', 1894, 850, 310, -8], ['cactus', 24, 410, 210, 8], ['radio', 10, 660, 300, -84],
  ['bloom', 20, 930, 210, 9], ['yarn', 170, 1056, 320, -5], ['comet', 560, 1058, 320, 6], ['radio', 900, 1060, 310, -7],
  ['peak', 1250, 1054, 320, 4], ['light', 1494, 210, 200, 5], ['yarn', 1492, 590, 300, 82], ['fruit', 1496, 960, 300, -12],
  ['bloom', 1700, 1066, 200, -84], ['peak', 500, 898, 260, -3], ['radio', 1000, 900, 260, 4],
];

/**
 * The middle of the crowd, on top of both rows: the approved scene hides it behind the game, the camera and
 * the letter, and any other layout shows it. Every stamp stays inside those three pieces, shadow included,
 * so the scene's visible strips are the approved ones.
 */
export const MIDDLE: readonly CrowdEntry[] = [
  ['yarn', 290, 774, 270, 4], ['bloom', 505, 750, 190, -5], ['fruit', 735, 772, 270, -5], ['comet', 960, 772, 270, 5],
  ['light', 1190, 740, 190, 6], ['peak', 1343, 776, 250, -4], ['light', 1765, 470, 180, 6], ['yarn', 1735, 930, 230, -6],
  ['bloom', 250, 250, 210, -7], ['comet', 420, 215, 300, 6], ['cactus', 690, 235, 210, -5], ['radio', 880, 240, 300, 5],
  ['light', 1110, 245, 210, 8], ['peak', 1290, 215, 300, -6],
  ['yarn', 215, 440, 300, -8], ['light', 440, 425, 210, 6], ['peak', 620, 455, 310, -4], ['fruit', 850, 440, 300, 7],
  ['bloom', 1065, 450, 210, -6], ['comet', 1270, 425, 300, 5],
  ['cactus', 185, 660, 210, 5], ['fruit', 375, 640, 300, -5], ['radio', 600, 665, 290, 8], ['light', 800, 655, 210, -8],
  ['yarn', 985, 655, 300, 4], ['cactus', 1190, 650, 210, -4], ['radio', 1325, 640, 270, 6],
  ['cactus', 1640, 470, 200, -7], ['comet', 1690, 640, 280, 6], ['bloom', 1650, 790, 200, 5], ['peak', 1690, 165, 290, -4],
];

/** Where the thread is tied, at the hole of each label. */
export const HOLES = [40, 529, 1018].map((x) => [x + 32, 980] as const);

/** One stamp in its place. The back row is darkened for depth, its perforation included. */
const placed = ([name, x, y, width, rotation]: CrowdEntry, id: string, dimmed: boolean) => {
  const {w, h} = STAMPS[name];
  const dim = dimmed ? path(perforated(w, h, 17, 28), C.bgDark, 'none', 0, 'opacity=".5"') : '';
  return at(x, y, num(rotation), width / w, `<g transform="translate(${-w / 2} ${-h / 2})">${shadow(name)}${stamp(name, {grain: liveGrain, id})}${dim}</g>`);
};

/** The back row, the front row and the middle, in that order. */
export const CROWD_MARKUP = [...BACK, ...FRONT, ...MIDDLE].map((entry, i) => placed(entry, `pen-pal-${i}`, i < BACK.length)).join('');

const cord = (d: string) => line(d, 13) + line(d, 6, C.paper);
const [first, second, third] = HOLES as [readonly [number, number], readonly [number, number], readonly [number, number]];
/** The length that runs under the frames: out of the letter's stamp, down the right margin, along the bottom. */
export const UNDER = `M1862 402C1902 410 1912 440 1902 480C1890 540 1912 590 1904 660C1896 730 1908 790 1900 860C1894 930 1914 980 1900 1030C1890 1066 1840 1062 1780 1060C1660 1056 1560 1068 1440 1060C1330 1054 1230 1062 ${third[0] + 66} 1062`;
/** The lengths over the labels: a loop into each hole, then up the left margin and out over the top. */
export const OVER = [
  ...HOLES.flatMap(([x, y], i) => {
    const up = `M${x + 66} 1062C${x - 6} 1062 ${x - 44} 1052 ${x - 43} 1012C${x - 43} 984 ${x - 22} 972 ${x} ${y}`;
    if (i === 0) return [up];
    const end = (i === 1 ? first : second)[0] + 66;
    return [up, `M${x} ${y}C${x - 18} ${y + 14} ${x - 34} ${y + 22} ${x - 38} ${y + 46}C${x - 42} 1060 ${x - 90} 1066 ${x - 150} 1060C${x - 250} 1052 ${end + 90} 1062 ${end} 1062`];
  }),
];
export const LEFT = `M${first[0]} ${first[1]}C46 990 24 960 20 910C14 820 30 740 18 650C10 560 30 480 20 390C12 300 28 220 20 150C14 90 16 30 70 20C180 6 300 30 420 20C520 12 600 26 660 16C720 6 716 -20 690 -30`;

/** The whole thread. Over a stream the frames and the labels cover its middle; a label draws its own loop. */
export const THREAD_MARKUP = [UNDER, ...OVER].map(cord).join('')
  // Covers the round ink caps where two lengths meet.
  + HOLES.map(([x]) => line(`M${x + 54} 1062h24`, 6, C.paper)).join('')
  + cord(LEFT);
