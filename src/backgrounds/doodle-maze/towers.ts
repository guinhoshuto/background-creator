// The three towers that stand in front of the frames: stacked blocks of shrinking height, with
// doors and a flag. The same drawing as the approved sheet, on a clear 1920×1080 sheet of its own.
import {createSeededRandom} from '../../loop';
import {cellKey, drawCells, type Cell, type Cells, type View} from './iso';
import type {Palette} from './pen';

type Tower = {x: number; y: number; a: number; n: number; h: number; seed: number; flag?: Cell['flag']};

export const TOWERS: readonly Tower[] = [
  // 3 px right of the approved sheet, where its edge drew up to 1 px over the game window.
  {x: 1499, y: 1092, a: 17, n: 2, h: 52, seed: 3, flag: 'accent'},
  {x: 1893, y: 1100, a: 14, n: 2, h: 92, seed: 8, flag: 'marker'},
  {x: 17, y: 1096, a: 17, n: 2, h: 26, seed: 5},
];

export const buildTower = ({x, y, a, n, h, seed, flag}: Tower): {cells: Cells; view: View} => {
  const random = createSeededRandom(seed);
  const cells: Cells = new Map();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const back = i + j === 0;
    const front = i + j === 2 * (n - 1);
    const drop = back ? 0 : front ? Math.round(h * (0.42 + random() * 0.1)) : Math.round(h * (0.14 + random() * 0.16));
    cells.set(cellKey(i, j), {
      i, j, h: h - drop, base: -6, tone: back ? 2 : front ? 1 : 2, gap: 0.3,
      door: i === n - 1 ? (front ? 'door' : 'win') : undefined, flag: back ? flag : undefined,
    });
  }
  return {cells, view: {x0: x, y0: y - n * a, a, u: a / 2, line: 2.4}};
};

export const drawTowers = (palette: Palette) => TOWERS.map((tower) => {
  const {cells, view} = buildTower(tower);
  return drawCells(cells, view, palette);
}).join('');
