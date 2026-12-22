// The maze of the approved sheet: districts at different levels, each a maze, a grand stair, a
// plaza with a tower, a pit or a field of cubes, joined by flights of steps. All from one seed.
import {createSeededRandom} from '../../loop';
import {RISE, cellKey, type Cell, type Cells, type StairAxis, type View} from './iso';

export const MAZE_SEED = 11;
export const MAZE_VIEW: View = {x0: 960, y0: -120, a: 40, u: 20};

type Stair = {x: number; y: number; axis: StairAxis};
type District = {x: number; y: number; w: number; h: number; level: number; kind: string; stairs: Stair[]};

const KINDS = ['maze', 'maze', 'maze', 'grand', 'plaza', 'pit', 'cubes'];
const inside = (i: number, j: number) => Math.abs(i - j) <= 27 && i + j >= -4 && i + j <= 78;

export const buildMaze = (seed = MAZE_SEED): Cells => {
  const random = createSeededRandom(seed);
  const cells: Cells = new Map();
  const districts: District[] = [];
  const cut = (x: number, y: number, w: number, h: number) => {
    const big = 9;
    if ((w > big || h > big) && (w > big + 3 || h > big + 3 || random() < 0.7)) {
      if (w >= h) {
        const k = Math.round(w * (0.35 + random() * 0.3));
        cut(x, y, k, h);
        cut(x + k, y, w - k, h);
      } else {
        const k = Math.round(h * (0.35 + random() * 0.3));
        cut(x, y, w, k);
        cut(x, y + k, w, h - k);
      }
    } else districts.push({x, y, w, h, level: 0, kind: 'maze', stairs: []});
  };
  cut(-16, -16, 72, 72);
  for (const d of districts) {
    d.level = 2 * Math.floor(random() * 5);
    d.kind = KINDS[Math.floor(random() * KINDS.length)]!;
    if (Math.min(d.w, d.h) < 5) d.kind = 'maze';
  }
  const set = (i: number, j: number, cell: Partial<Cell> & {h: number}) => {
    if (inside(i, j)) cells.set(cellKey(i, j), {i, j, base: 0, ...cell});
  };
  for (const d of districts) {
    const {x, y, w, h, level} = d;
    const wall = new Set<string>();
    if (d.kind === 'maze') {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) wall.add(cellKey(i, j));
      const stack: [number, number][] = [[1, 1]];
      wall.delete('1,1');
      while (stack.length) {
        const [a, b] = stack[stack.length - 1]!;
        const open = ([[2, 0], [-2, 0], [0, 2], [0, -2]] as const).filter(([p, q]) =>
          a + p > 0 && b + q > 0 && a + p < w - (w % 2 ? 1 : 0) && b + q < h - (h % 2 ? 1 : 0) && wall.has(cellKey(a + p, b + q)));
        if (!open.length) {
          stack.pop();
          continue;
        }
        const [p, q] = open[Math.floor(random() * open.length)]!;
        wall.delete(cellKey(a + p / 2, b + q / 2));
        wall.delete(cellKey(a + p, b + q));
        stack.push([a + p, b + q]);
      }
    }
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
      const cell: Partial<Cell> & {h: number} = {h: level, tone: 1};
      if (d.kind === 'maze') cell.h = level + (wall.has(cellKey(i, j)) ? 1 : 0);
      if (d.kind === 'grand') cell.h = level + Math.max(0, w > h ? w - 1 - i : h - 1 - j);
      if (d.kind === 'pit') cell.h = level + Math.trunc(Math.max(0, 5 - Math.min(i, j, w - 1 - i, h - 1 - j) * 1.5));
      if (d.kind === 'plaza') {
        const ci = w >> 1;
        const cj = h >> 1;
        const m = Math.max(Math.abs(i - ci), Math.abs(j - cj));
        cell.h = level + (m <= 1 ? 9 : 0);
        cell.tone = m <= 1 ? 2 : 1;
        if (m <= 1 && i === ci + 1 && j === cj) cell.door = 'door';
        if (m === 0) cell.flag = 'accent';
      }
      if (d.kind === 'cubes') {
        const p = i % 3;
        const q = j % 3;
        const I = Math.floor(i / 3);
        const J = Math.floor(j / 3);
        if (p < 2 && q < 2 && (I + J) % 2 === 0) {
          cell.h = level + 3 + (I * 2 + J * 3) % 4;
          cell.tone = 2;
          if (p === 1 && q === 0 && cell.h - level > 3) cell.door = 'win';
        }
      }
      set(x + i, y + j, cell);
    }
    for (const axis of ['x', 'y'] as const) { // stairs up to the higher neighbour behind
      const t = 1 + Math.floor(random() * 3);
      for (let k = 1; k < (axis === 'x' ? h : w) - 1; k += t + 2) {
        d.stairs.push({x: axis === 'x' ? x : x + k, y: axis === 'x' ? y + k : y, axis});
      }
    }
  }
  for (const d of districts) for (const {x, y, axis} of d.stairs) {
    const [di, dj] = axis === 'x' ? [-1, 0] : [0, -1];
    const me = cells.get(cellKey(x, y));
    const up = cells.get(cellKey(x + di, y + dj));
    if (!me || !up || up.stair) continue;
    const climb = up.h - d.level;
    if (climb < 2 || climb > 12) continue;
    // A flight as long as the climb: one cell for each RISE.
    const flight = Array.from({length: Math.ceil(climb / RISE)}, (_, k) => [x - di * k, y - dj * k] as const);
    if (!flight.every(([i, j]) => cells.has(cellKey(i, j)) && !cells.get(cellKey(i, j))!.stair)) continue;
    flight.forEach(([i, j], k) => set(i, j, {h: up.h - RISE * (k + 1), stair: axis, base: d.level}));
  }
  return cells;
};

export type Spot = readonly [number, number];

/** The walk under the marker on the approved sheet and the cell its ball rests on. The ends keep their order: searched the other way, a tie gives another walk. */
export const WALK: {ends: readonly [Spot, Spot]; ball: Spot} = {ends: [[26, 32], [27, 2]], ball: [35, 17]};

/** The shortest walk between two cells that only takes stairs or flat floor, listed from `to` back to `from`; empty when there is none. */
export const walkBetween = (cells: Cells, from: Spot, to: Spot): Spot[] => {
  const previous = new Map<string, Spot | null>([[cellKey(...from), null]]);
  const queue: Spot[] = [from];
  while (queue.length) {
    const spot = queue.shift()!;
    if (spot[0] === to[0] && spot[1] === to[1]) break;
    const here = cells.get(cellKey(...spot))!;
    const levels = (cell: Cell) => (cell.stair ? [cell.h, cell.h + RISE] : [cell.h]);
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const next: Spot = [spot[0] + p, spot[1] + q];
      const cell = cells.get(cellKey(...next));
      if (!cell || previous.has(cellKey(...next))) continue;
      if (levels(here).some((z) => levels(cell).some((y) => Math.abs(z - y) <= 1))) {
        previous.set(cellKey(...next), spot);
        queue.push(next);
      }
    }
  }
  const out: Spot[] = [];
  let spot: Spot | null = previous.has(cellKey(...to)) ? to : null;
  while (spot) {
    out.push(spot);
    spot = previous.get(cellKey(...spot)) ?? null;
  }
  return out;
};

/** The approved sheet's maze: the walk marked, the ball on it. */
export const buildSheet = (): Cells => {
  const cells = buildMaze();
  for (const spot of walkBetween(cells, ...WALK.ends)) cells.get(cellKey(...spot))!.marked = true;
  cells.get(cellKey(...WALK.ball))!.ball = true;
  return cells;
};
