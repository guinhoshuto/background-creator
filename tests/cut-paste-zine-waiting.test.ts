import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {CutPasteZineLoopFrame, cutPasteZineLoopSchema} from '../src/backgrounds/CutPasteZineLoop';
import {PILE_SHEETS, type PileSheet} from '../src/backgrounds/cut-paste-zine/falls';
import {drawPileSheet, poseSheet} from '../src/backgrounds/cut-paste-zine/mat';
import {drawingOf, getCutPasteZineScene, WAITING_SHEETS} from '../src/backgrounds/cut-paste-zine/scene';
import {drawWaiting, WAITING_TEXT} from '../src/backgrounds/cut-paste-zine/waiting';
import {copyAt} from '../src/overlays/cut-paste-zine/motion';
import {PAPER} from '../src/overlays/cut-paste-zine/paper';
import {SHARED_DEFS} from '../src/overlays/cut-paste-zine/print';
import {contrast, corners, holds, runs, spanOf} from './helpers/paper-areas';
import {outlinePoints} from './helpers/paper-reach';

const FRAMES = 480;
const parse = (more: Record<string, unknown> = {}) => cutPasteZineLoopSchema.parse({scene: 'waiting', ...more});
const sceneAt = (step: number, more?: Record<string, unknown>) => getCutPasteZineScene(parse(more), step * 5, FRAMES);
const drawn = (body: {defs: string; body: string}) => `<svg><defs>${body.defs}</defs>${body.body}</svg>`;

test('waiting: the mat, four sheets, the zine and the table\'s three piles, the one at the foot 100 px lower', () => {
  const table = getCutPasteZineScene(cutPasteZineLoopSchema.parse({}), 0, FRAMES), rest = sceneAt(0);
  assert.deepEqual(rest.map(({kind, id}) => (kind === 'loose' ? kind : id)), ['mat', ...Array<string>(4).fill('loose'), 'zine-0', 'top-b', 'top-a', 'bottom-b', 'bottom-a', 'right-b', 'right-a']);
  // The approved seed leaves the loose sheets where they were drawn; another one moves them, and only them.
  assert.deepEqual(rest.filter(({kind}) => kind === 'loose').map(({x, y, turn, height}) => [x, y, turn, height]), [[-60, -70, 8, 5], [1430, -90, -6, 8], [-90, 790, -7, 9], [1500, 800, 6, 6]]);
  sceneAt(0, {seed: 2}).forEach((sheet, i) => assert.equal(sheet.x === rest[i]!.x && sheet.turn === rest[i]!.turn, sheet.kind !== 'loose', sheet.id));
  const piles = (scene: typeof rest) => scene.filter(({kind}) => kind === 'pile');
  assert.deepEqual(piles(rest), piles(table).map((sheet) => (sheet.id.startsWith('bottom') ? {...sheet, y: sheet.y + 100} : sheet)));
  // In the air too: the sheet that falls on the lower pile falls 100 px lower.
  const falling = (scene: typeof rest) => scene.find(({id}) => id === 'bottom-b-falling')!;
  assert.equal(falling(sceneAt(22)).y - falling(getCutPasteZineScene(cutPasteZineLoopSchema.parse({}), 110, FRAMES)).y, 100);
});

test('waiting: the pages change print four times a second, and the loop closes', () => {
  const prints = Array.from({length: 96}, (_, step) => sceneAt(step).find(({kind}) => kind === 'zine')!.id);
  assert.deepEqual(prints, Array.from({length: 96}, (_, step) => `zine-${copyAt(60, step, 4, 8)}`));
  assert.equal(prints.filter((id, i) => id !== prints[(i + 95) % 96]).length, 32);
  assert.equal(new Set(prints).size, 4);
  assert.deepEqual(sceneAt(96), sceneAt(0));
  // At another length the order is that length's.
  for (const [seconds, steps] of [[3.7, 44], [12.25, 147]]) {
    const at = Array.from({length: steps}, (_, step) => getCutPasteZineScene(parse({durationSeconds: seconds}), step, steps).find(({kind}) => kind === 'zine')!.id);
    assert.deepEqual(at, Array.from({length: steps}, (_, step) => `zine-${copyAt(60, step, 4, seconds)}`), `${seconds} s`);
  }
});

test('waiting: its root is new when the zine changes print or a sheet moves, and only then', () => {
  const scenes = Array.from({length: 96}, (_, step) => sceneAt(step)), before = (step: number) => scenes[(step + 95) % 96]!;
  let turns = 0, prints = 0;
  scenes.forEach((scene, step) => {
    const moved = JSON.stringify(scene) !== JSON.stringify(before(step)), piles = (sheets: typeof scene) => JSON.stringify(sheets.filter(({kind}) => kind === 'pile'));
    assert.equal(drawingOf(scene) !== drawingOf(before(step)), moved, `step ${step}`);
    turns += Number(moved);
    prints += Number(moved && piles(scene) === piles(before(step)));
  });
  // 42 drawings of a fall and 32 prints, 13 of them at once.
  assert.deepEqual([turns, prints], [42 + 32 - 13, 32 - 13]);
});

test('waiting: the three other prints are the ones the snapshot of the files looks at', () => {
  assert.deepEqual([0, 15, 45, 60].map((frame) => getCutPasteZineScene(parse(), frame, FRAMES).find(({kind}) => kind === 'zine')!.id).sort(), ['zine-0', 'zine-1', 'zine-2', 'zine-3']);
});

test('waiting: another seed cuts the mat anew and moves the loose sheets where the scene says', () => {
  const loose = (seed: number) => sceneAt(0, {seed}).filter(({kind}) => kind === 'loose'), ground = (seed: number, sheets = loose(seed)) => drawWaiting(seed, sheets).ground.body;
  const marks = (body: string) => body.slice(0, body.indexOf('<g transform='));
  assert.notEqual(marks(ground(2)), marks(ground(1)));
  const body = ground(2);
  for (const {x, y, turn, id} of loose(2)) assert.ok(body.includes(`<g transform="translate(${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}) rotate(${turn})">`), id);
});

test('waiting: the preset is the waiting screen, and its words go where the guide says', () => {
  const preset = JSON.parse(readFileSync(new URL('../presets/cut-paste-zine-waiting.json', import.meta.url), 'utf8')), read = cutPasteZineLoopSchema.safeParse(preset);
  assert.ok(read.success, read.error?.message);
  assert.equal(read.data.scene, 'waiting');
  assert.deepEqual(WAITING_TEXT, {x: 430, y: 440, width: 1070, height: 184});
});

test('waiting: a frame shows the mat, the zine in its print and every pile sheet at its pose, for the seed it is given', () => {
  for (const [seed, step] of [[1, 0], [2, 0], [1, 4], [2, 40]] as const) {
    const scene = sceneAt(step, {seed}), {ground, zine} = drawWaiting(seed, scene.filter(({kind}) => kind === 'loose')), print = zine(copyAt(60, step, 4, 8));
    const element = CutPasteZineLoopFrame({props: parse({seed}), frame: step * 5, durationInFrames: FRAMES}), markup = renderToStaticMarkup(element);
    assert.equal(element.key, drawingOf(scene));
    assert.ok(markup.includes(`${SHARED_DEFS}<defs>${ground.defs}${print.defs}`) && markup.includes(`</defs>${ground.body}${print.body}<filter`), `seed ${seed}, step ${step}`);
    const piles = scene.filter(({kind}) => kind === 'pile').map(({id, turn, ...pose}) => {
      const sheet = id.replace('-falling', '') as PileSheet;
      return poseSheet(sheet, {...pose, turn: turn - PILE_SHEETS[sheet].angle}, drawPileSheet(sheet), `table-${id}-${Math.round(pose.height * 10)}`);
    });
    assert.ok(markup.endsWith(`${piles.join('')}</svg></div>`), `seed ${seed}, step ${step}: the piles`);
  }
});

test('waiting: only the toner of the two pages differs between the prints', () => {
  const {zine} = drawWaiting(1, WAITING_SHEETS), outlines = [0, 1, 2, 3].map((copy) => JSON.stringify(outlinePoints(drawn(zine(copy)))));
  assert.equal(new Set(outlines).size, 1, 'the paper stays');
  assert.equal(new Set([0, 1, 2, 3].map((copy) => zine(copy).body.replaceAll(`zine-${copy}-`, ''))).size, 4);
});

test('waiting: the words lie whole on the strip and read on it', () => {
  const sheets = runs(outlinePoints(drawn(drawWaiting(1, WAITING_SHEETS).zine(0))).filter(({shadow, fill}) => !shadow && fill.startsWith('#')));
  const strip = sheets.filter((sheet) => corners(WAITING_TEXT).every(([x, y]) => holds(sheet, x, y))).pop();
  assert.ok(strip && spanOf(strip) > 1100 && spanOf(strip) < 1180, 'the words are off the strip');
  assert.ok(contrast('#1B191A', strip[0].fill) >= 12);
  assert.ok(WAITING_TEXT.width * WAITING_TEXT.height > 0.7 * 1140 * 226, 'the strip is used');
});

test('waiting: page paper fills every gap between the two pages, so the blue and pink sheets below never show there', () => {
  const turn = (0.6 * Math.PI) / 180, local = ({x, y}: {x: number; y: number}) => ({x: (x - 330) * Math.cos(turn) - (y - 128) * Math.sin(turn), y: (x - 330) * Math.sin(turn) + (y - 128) * Math.cos(turn)});
  for (const copy of [0, 1, 2, 3]) {
    const zine = drawWaiting(1, WAITING_SHEETS).zine(copy), sheets = runs(outlinePoints(drawn(zine)).filter(({shadow, fill}) => !shadow && fill.startsWith('#'))).map((sheet) => ({fill: sheet[0].fill, points: sheet.map(local)}));
    // The two pages, in their own px: 630×824 each, side by side.
    const page = (fill: string, from: number) => sheets.find(({fill: own, points}) => own === fill && points.length === 4 && Math.abs(Math.min(...points.map(({x}) => x)) - from) < 4)!.points;
    const left = page(PAPER.white, 0), right = page(PAPER.grey, 630);
    const edge = (points: typeof left, side: 1 | -1) => {
      const [a, b] = [...points].sort((p, q) => side * (q.x - p.x)).slice(0, 2) as [typeof left[0], typeof left[0]];
      return (y: number) => a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
    };
    const leftEnd = edge(left, 1), rightStart = edge(right, -1);
    // The paper under the fold is the first thing drawn in the group of the pages, over the sheets below and under both pages.
    const match = /<g transform="translate\(330 128\) rotate\(-0\.6\)"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="(#\w+)"/.exec(zine.body);
    assert.ok(match, `print ${copy}`);
    const [x, y, width, height] = match.slice(1, 5).map(Number) as [number, number, number, number];
    assert.equal(match[5], PAPER.grey);
    let gaps = 0;
    for (let at = 1; at <= 823; at++) {
      if (rightStart(at) <= leftEnd(at)) continue;
      gaps++;
      assert.ok(at >= y && at <= y + height && x < leftEnd(at) && x + width > rightStart(at), `print ${copy}: the gap ${at} px down shows what lies below`);
    }
    assert.ok(gaps > 200, `${gaps} px of gap: the test looks at the wrong edges`);
    // And it shows nowhere else: every corner lies under a page.
    for (const [cx, cy] of corners({x, y, width, height})) assert.ok(holds(left, cx, cy) || holds(right, cx, cy), `print ${copy}: the paper sticks out at ${cx}, ${cy}`);
  }
});

test('waiting: no pile sheet touches the zine, at rest or in the air', () => {
  const zine = outlinePoints(drawn(drawWaiting(1, WAITING_SHEETS).zine(0))).filter(({shadow}) => !shadow);
  const zineOutlines = runs(zine);
  for (let step = 0; step < 96; step++) {
    for (const {id, turn, ...pose} of sceneAt(step).filter(({kind}) => kind === 'pile')) {
      const sheet = id.replace('-falling', '') as PileSheet;
      const a = (turn * Math.PI) / 180, {width, height} = PILE_SHEETS[sheet];
      // The sheet's own rectangle with the 13 px its tears may add.
      const points = Array.from({length: 41}, (_, i) => i / 40 - 0.5).flatMap((t) => [[t * (width + 26), -height / 2 - 13], [t * (width + 26), height / 2 + 13], [-width / 2 - 13, t * (height + 26)], [width / 2 + 13, t * (height + 26)]])
        .map(([x, y]) => [pose.x + pose.scale * (x * Math.cos(a) - y * Math.sin(a)), pose.y + pose.scale * (x * Math.sin(a) + y * Math.cos(a))]);
      for (const [x, y] of points) assert.ok(!zineOutlines.some((outline) => holds(outline, x, y)), `step ${step}: ${id} is over the zine at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
});
