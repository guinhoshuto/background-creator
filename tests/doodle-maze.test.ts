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

// The Back Page Doodles sheet (src/backgrounds/DoodleMazeLoop.tsx): one approved drawing. Its pen line
// is tested in tests/tremble.test.ts.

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
