import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {DoodleMazeLoop, doodleMazeLoopSchema, doodlePalette} from '../src/backgrounds/DoodleMazeLoop';
import {cellKey} from '../src/backgrounds/doodle-maze/iso';
import {WALK, buildMaze, buildSheet, walkBetween} from '../src/backgrounds/doodle-maze/maze';
import {DOODLE_PALETTE} from '../src/backgrounds/doodle-maze/pen';
import {mazePlate, towersPlate} from '../src/backgrounds/doodle-maze/plates';
import {TOWERS, buildTower} from '../src/backgrounds/doodle-maze/towers';
import {backgroundCatalog} from '../src/catalog';
import {perimeterLength} from '../src/overlays/shared/perimeter';
import {
  TREMBLE_DRAWINGS, TREMBLE_LIMIT, TREMBLE_WIDTH, trembleLine, trembleOffset,
} from '../src/overlays/shared/tremble';

// The Back Page Doodles sheet (src/backgrounds/DoodleMazeLoop.tsx) and its pen line
// (src/overlays/shared/tremble.ts): the sheet is one approved drawing, and no drawing of the line
// touches the window it goes round.

const plates = {maze: mazePlate(DOODLE_PALETTE), towers: towersPlate(DOODLE_PALETTE)};
const count = (svg: string, fill: string) => svg.split(`fill="${fill}"`).length - 1;

test('doodle maze: registered with the colours of the approved sheet', () => {
  assert.equal(backgroundCatalog.DoodleMazeLoop.component, DoodleMazeLoop);
  assert.deepEqual(doodlePalette(doodleMazeLoopSchema.parse({})), DOODLE_PALETTE);
  assert.equal(doodleMazeLoopSchema.safeParse({colors: ['#000000', '#111111']}).success, false);
});

test('doodle maze: the marker covers one unbroken walk and the ball rests on it', () => {
  const cells = buildSheet();
  const marked = [...cells.values()].filter((cell) => cell.marked);
  const walk = walkBetween(buildMaze(), ...WALK.ends);
  assert.equal(walk.length, 50);
  assert.deepEqual(new Set(marked.map(({i, j}) => cellKey(i, j))), new Set(walk.map((spot) => cellKey(...spot))));
  walk.slice(1).forEach(([i, j], index) => assert.equal(Math.abs(i - walk[index]![0]) + Math.abs(j - walk[index]![1]), 1));
  assert.deepEqual([...cells.values()].filter((cell) => cell.ball).map(({i, j, marked: on}) => [i, j, on]), [[...WALK.ball, true]]);
});

test('doodle maze: the towers carry one flag in each colour, on a sheet with no paper', () => {
  assert.deepEqual(TOWERS.map((tower) => [...buildTower(tower).cells.values()].flatMap(({flag}) => flag ?? [])), [['accent'], ['marker'], []]);
  assert.equal(count(plates.towers, DOODLE_PALETTE.marker), 1);
  assert.equal(count(plates.towers, DOODLE_PALETTE.accent), 1);
  assert.doesNotMatch(plates.towers, /<rect/);
  assert.match(plates.maze, /<rect width="1920" height="1080" fill="#FFFFFF"\/>/);
});

test('doodle maze: the drawing is the approved one, stroke by stroke', () => {
  // One approved sheet (D-01): any change of a drawing constant shows here. Look at the stills
  // against the approved ones before writing a new hash.
  const hash = (svg: string) => createHash('sha256').update(svg).digest('hex').slice(0, 16);
  assert.deepEqual({maze: hash(plates.maze), towers: hash(plates.towers)}, {maze: '656a708dc750b46c', towers: '885b73fd627c3864'});
});

test('tremble line: every drawing closes, repeats after six and stays outside the window', () => {
  const windows = [
    {x: 24, y: 24, width: 320, height: 64}, {x: 48, y: 48, width: 280, height: 280, radius: 140},
    {x: 0, y: 0, width: 640, height: 360, radius: 24}, {x: 52, y: 82, width: 1408, height: 792},
  ];
  for (const window of windows) for (let drawing = 0; drawing < TREMBLE_DRAWINGS; drawing++) {
    const {line, second, track} = trembleLine(window, {seed: 3, drawing});
    assert.equal(line, trembleLine(window, {seed: 3, drawing: drawing + TREMBLE_DRAWINGS}).line);
    assert.notEqual(line, trembleLine(window, {seed: 3, drawing: drawing + 1}).line);
    assert.match(line, /Z$/);
    for (const [path, half] of [[line, TREMBLE_WIDTH / 2], [second, 1]] as const) {
      const points = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
      assert.ok(points.length > perimeterLength(track) / 4.5, 'points no farther apart than a wave needs');
      const r = window.radius ?? 0;
      // Signed distance to the window's edge, checked along every chord, not only at its ends.
      points.forEach(([ax, ay], index) => {
        const [bx, by] = points[(index + 1) % points.length]!;
        for (const t of [0, 0.5]) {
          const px = Math.abs(ax + (bx - ax) * t - window.x - window.width / 2) - window.width / 2 + r;
          const py = Math.abs(ay + (by - ay) * t - window.y - window.height / 2) - window.height / 2 + r;
          const away = Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - r;
          assert.ok(away >= half, `drawing ${drawing}: ${away} px from the edge, pen half ${half}`);
        }
      });
    }
  }
});

test('tremble line: the shake between two drawings is small and the run stays', () => {
  const spots = Array.from({length: 400}, (_, n) => ({x: 7.3 * n, y: 91}));
  const drawn = Array.from({length: TREMBLE_DRAWINGS}, (_, drawing) => spots.map((spot) => trembleOffset(spot, 0, drawing)));
  assert.ok(drawn.flat().every(({x, y}) => Math.hypot(x, y) <= TREMBLE_LIMIT));
  // The mean of the six drawings is the run they share; it is not flat, and each drawing leaves it by a little.
  const run = spots.map((_, n) => drawn.reduce((sum, list) => sum + list[n]!.y, 0) / TREMBLE_DRAWINGS);
  assert.ok(Math.max(...run) - Math.min(...run) > 1.5, 'the run is there');
  const shake = drawn.flatMap((list) => list.map(({y}, n) => Math.abs(y - run[n]!)));
  const mean = shake.reduce((sum, value) => sum + value, 0) / shake.length;
  assert.ok(mean > 0.4 && mean < 1.5, `mean shake ${mean}`);
});
