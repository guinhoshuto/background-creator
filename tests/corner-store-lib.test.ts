import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import * as ink from '../src/overlays/corner-store/ink';
import {
  blinkAt, lineOffset, nudgeAt, sealAngle, swayAt, travel, turnOf, type Clock,
} from '../src/overlays/corner-store/motion';
import * as parts from '../src/overlays/corner-store/parts';
import * as products from '../src/overlays/corner-store/products';

/**
 * The Corner Store drawing library: rules with the approved numbers written out, and one hash per
 * product and part in tests/__snapshots__/corner-store-lib.json. An intended change of drawing
 * regenerates it, and its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-lib.test.ts
 */

/** 12 s at 60 fps, the pack's loop, at a time in seconds. */
const at = (seconds: number): Clock => ({frame: seconds * 60, frames: 720, seconds: 12});
const LOOPS = [{frames: 720, seconds: 12}, {frames: 24, seconds: 0.4}, {frames: 219, seconds: 7.3}, {frames: 300, seconds: 5}];
const near = (value: number, expected: number, error = 1e-9, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);

type Dot = {x: number; y: number; width: number; color: string};
const dotsOf = (svg: string): Dot[] => [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-linecap="round" stroke-width="([\d.]+)"\/>/g)]
  .flatMap(([, d, color, width]) => [...d!.matchAll(/M(-?[\d.]+) (-?[\d.]+)h\.01/g)].map(([, x, y]) => ({x: Number(x), y: Number(y), width: Number(width), color: color!})));
const solid = (scale: number, tone: ink.Tone = () => 1, pitch = 0) =>
  dotsOf(ink.atScale(scale, () => ink.halftone(ink.RED, tone, 0, 0, 200, 100, pitch)));

test('the screen keeps its pitch in screen px, per band of scale', () => {
  for (const [scale, pitch] of [[0.4, 6.4], [1, 6.4], [1.24, 6.4], [1.25, 7.6], [2.19, 7.6], [2.2, 9], [4.35, 9]] as const) {
    const row = solid(scale).filter((dot) => dot.y === 0).map((dot) => dot.x).sort((a, b) => a - b);
    near((row.at(-1)! - row[0]!) / (row.length - 1) * scale, pitch * Math.SQRT2, 0.02, `scale ${scale}: dots along a row,`);
  }
  near(solid(1, () => 1, 9)[1]!.x, 9 * Math.SQRT2, 0.06, 'an asked pitch,');
});

test('the screen runs at 45 degrees: every other row moves half a step', () => {
  const dots = solid(1), step = 6.4 * Math.SQRT2;
  const rows = [...new Set(dots.map((dot) => dot.y))].sort((a, b) => a - b);
  near(rows[1]!, step / 2, 0.06, 'rows are half a step apart,');
  const first = (y: number) => Math.min(...dots.filter((dot) => dot.y === y).map((dot) => dot.x));
  near(first(rows[0]!), 0, 1e-9);
  near(first(rows[1]!), step / 2, 0.06, 'the second row,');
  near(first(rows[2]!), 0, 1e-9);
});

test('a screen has twelve dot sizes, the smallest 2 px on screen, and leaves paper clean', () => {
  const ramp: ink.Tone = (x) => x / 200;
  for (const scale of [0.5, 1, 1.86, 4.35]) {
    const widths = [...new Set(solid(scale, ramp).map((dot) => dot.width))];
    assert.ok(Math.min(...widths) * scale >= 1.98, `scale ${scale}: a dot of ${Math.min(...widths) * scale} px`);
  }
  assert.equal(new Set(solid(4.35, ramp).map((dot) => dot.width)).size, 12);
  assert.equal(Math.min(...solid(1, ramp).map((dot) => dot.width)), 2);
  assert.equal(Math.max(...solid(1, ramp).map((dot) => dot.width)), 8.58);
  assert.equal(solid(1, () => 0.04).length, 0);
  assert.equal(solid(1, () => 0.05).length > 0, true);
});

test('every fill prints its dots in its own darker ink', () => {
  const pairs = {
    '#E4391B': '#B5260D', '#3E9B4A': '#2A7639', '#FF8A1E': '#DB5A06', '#FFC631': '#EE9A0C', '#FFF4D9': '#F1CB88',
    '#1D37A6': '#122475', '#CFE3F2': '#8FB6D9', '#F1DDAE': '#DDB573', '#B3250E': '#861A07', '#122475': '#2338A0',
  };
  assert.deepEqual(ink.DOT_INK, pairs);
  for (const [fill, dot] of Object.entries(pairs)) assert.equal(dotsOf(ink.halftone(fill, () => 1, 0, 0, 10, 10))[0]!.color, dot);
});

test('a drawing depends on nothing built before it, and is built once per measure', () => {
  const draw = () => products.placeProduct('bowl', 0, 0, 1) + products.shelf(0, 400, 0);
  const alone = ink.buildArt('order', draw);
  ink.buildArt('order', () => { ink.seed(77); ink.rand(0, 1); ink.clip('M0 0', ''); });
  assert.equal(ink.buildArt('order', draw), alone);
  // A piece built in the middle of another, and one that fails, leave the outer one as it was.
  assert.equal(ink.buildArt('order', () => {
    ink.buildArt('inner', () => ink.atScale(3, () => ink.clip('M0 0', `${ink.rand(0, 1)}`)));
    assert.throws(() => ink.buildArt('broken', () => ink.atScale(3, () => ink.silhouette('#000000', () => { throw new Error('no'); }))), /no/);
    return draw();
  }), alone);
  let builds = 0;
  const kept = ink.keepArt('kept', (w: number, tone: string) => { builds += 1; return ink.clip(`M0 0h${w}`, tone); });
  assert.equal(kept(10, 'red'), kept(10, 'red'));
  assert.equal(builds, 1);
  const ids = [kept(10, 'red'), kept(20, 'red'), kept(10, 'green')].map((svg) => /id="([^"]+)"/.exec(svg)![1]);
  assert.equal(new Set(ids).size, 3, `ids collide across measures: ${ids.join(', ')}`);
  assert.throws(() => ink.clip('M0 0', ''), /inside keepArt or buildArt/);
  assert.throws(() => ink.rand(0, 1), /inside keepArt or buildArt/);
});

test('a contour keeps its width on screen, and an ornament turns about its middle', () => {
  for (const scale of [0.5, 2]) {
    const svg = ink.buildArt('contour', () => products.placeProduct('onigiri', 0, 0, scale, 0, 6));
    assert.ok(svg.includes(`stroke="#1D37A6" stroke-width="${6 / scale}"`), `scale ${scale}`);
  }
  const straight = ink.buildArt('m', () => products.placeCentred('orange', 100, 200, 0.5, 0, 5, {}, null));
  assert.match(straight, /^<g transform="translate\(100 228\) rotate\(0\) scale\(0\.5\)">/);
  const [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(90\)/.exec(ink.buildArt('m', () => products.placeCentred('orange', 100, 200, 0.5, 90, 5, {}, null)))!;
  near(Number(x), 72);
  near(Number(y), 200);
  // Half the drawn height of each product a piece wears.
  for (const [name, middle] of [['candy', 22], ['orange', 56], ['can', 104], ['onigiri', 62], ['cake', 54]] as const) {
    assert.ok(ink.buildArt('m', () => products.placeCentred(name, 0, 0, 1, 0, 5, {}, null)).startsWith(`<g transform="translate(0 ${middle})`), name);
  }
  const shadowed = ink.buildArt('m', () => products.placeCentred('candy', 0, 0, 1));
  assert.match(shadowed, /^<g transform="translate\(5 27\)/);
  assert.deepEqual([...new Set(shadowed.split('<g transform="translate(0 22)')[0]!.match(/#[0-9A-F]{6}/g))], ['#E09E12'], 'the shadow is one flat colour');
});

test('path length: any outline, sampled', () => {
  for (const [d, length] of [
    [ink.roundRectPath(-3, 3, 370, 46, 12), 2 * (370 + 46) - 8 * 12 + 2 * Math.PI * 12],
    [ink.circlePath(200, 200, 230), 2 * Math.PI * 230],
    [ink.boxPath(5, 5, 30, 40), 140],
    // The coupon: a 464x120 box with a half-round notch of radius 22 on each side.
    ['M40 920h464v38a22 22 0 0 0 0 44v38h-464v-38a22 22 0 0 0 0 -44z', 2 * 464 + 4 * 38 + 2 * Math.PI * 22],
    // A parabola and a straight cubic, whose lengths are known; H, V and absolute commands.
    ['M0 0Q50 50 100 0', 50 * (Math.SQRT2 + Math.asinh(1))],
    ['M0 0c10 0 20 0 30 0', 30],
    ['M0 0H30V40L0 0', 120],
  ] as const) near(parts.pathLength(d), length, 0.05, d);
  near(parts.pathLength('M0 0l3 4zm10 0l3 4z'), 20);
  assert.throws(() => parts.pathLength('M0 0T5 5'), /does not read "T"/);
  assert.throws(() => parts.pathLength('M0 0L5'), /short of numbers/);
});

const dash = (svg: string) => {
  const value = (name: string) => new RegExp(`${name}="([^"]+)"`).exec(svg)![1]!;
  return {length: Number(value('pathLength')), array: value('stroke-dasharray'), offset: Number(value('stroke-dashoffset'))};
};
test('the line that runs: 48 px dashes at 48 px/s, whole on any contour, forward, closed at N', () => {
  const coupon = 'M3 3H453v40a22 22 0 0 0 0 44v22H3v-22a22 22 0 0 0 0 -44z';
  for (const d of [ink.roundRectPath(-3, 3, 370, 46, 12), ink.circlePath(80, 80, 77), coupon, ink.starPath(21, 200, 190), ink.boxPath(0, 0, 9, 9)]) {
    const line = parts.runningLine(d, 6), first = dash(parts.runningLineAt(line, at(0)));
    assert.equal(first.length % 48, 0, `${d}: ${first.length} is not whole dashes`);
    assert.ok(first.length >= 48);
    if (first.length > 48) assert.ok(Math.abs(first.length - parts.pathLength(d)) <= 24);
    assert.equal(first.array, '24 24');
    assert.equal(first.offset, 0);
    // A negative dash offset carries the dashes along the outline, clockwise.
    assert.equal(dash(parts.runningLineAt(line, at(0.5))).offset, -24);
    assert.equal(parts.runningLineAt(line, at(12)), parts.runningLineAt(line, at(0)));
  }
  assert.equal(travel(at(0), 48, 48).speed, 48);
  assert.match(parts.runningLineAt(parts.runningLine(coupon, 6), at(0)), /stroke="#3350C0" stroke-width="6"/);
  assert.match(parts.runningLineAt(parts.runningLine(coupon, 3, ink.BLUE_LIGHT_NEAR), at(0)), /stroke="#7C93E6" stroke-width="3"/);
  assert.throws(() => parts.runningLine(ink.boxPath(0, 0, 50, 50) + ink.boxPath(5, 5, 9, 9), 6), /one closed outline/);
});

test('the nudge: three feeds of a third of 14 px, a rest, and the way back, every 4 s', () => {
  assert.equal(nudgeAt(at(0)), 0);
  near(nudgeAt(at(0.66)), 14 / 3);
  near(nudgeAt(at(1.18)), 28 / 3);
  near(nudgeAt(at(2)), 14, 1e-9, 'mid cycle,');
  near(nudgeAt(at(3)), 7, 1e-9, 'half way back,');
  near(nudgeAt(at(3.9)), 0);
  near(nudgeAt(at(6)), 14, 1e-9, 'the second cycle,');
  for (let frame = 0; frame < 720; frame++) {
    const y = nudgeAt({frame, frames: 720, seconds: 12});
    assert.ok(y >= -1e-9 && y <= 14 + 1e-9, `frame ${frame}: ${y}`);
  }
});

test('the paper moves out of a slot whose shade stays still on it', () => {
  const paper = ink.buildArt('paper', () => parts.slottedPaper({
    paper: 'M0 -20h40v100h-40z', contour: 'M40 0V80H0V0', contourWidth: 5, slot: 'M-9 0h99v99h-99z', shadow: [9, 7], print: '<print/>', shade: '<shade/>',
  }));
  const rest = parts.slottedPaperAt(paper, 0), out = parts.slottedPaperAt(paper, 14, '<running/>');
  /** The vertical travel of whatever encloses `mark`. */
  const travelOf = (svg: string, mark: string) => {
    const open: number[] = [];
    for (const [tag, dy] of svg.slice(0, svg.indexOf(mark)).matchAll(/<g(?: transform="translate\(0 (-?[\d.]+)\)")?[^>]*>|<\/g>/g)) {
      if (tag === '</g>') open.pop(); else open.push(Number(dy ?? 0));
    }
    return open.reduce((sum, dy) => sum + dy, 0);
  };
  for (const mark of ['<print/>', '<running/>', 'd="M40 0V80H0V0"']) assert.equal(travelOf(out.over, mark), 14, mark);
  assert.equal(travelOf(out.over, '<shade/>'), 0);
  assert.equal(travelOf(rest.over, '<print/>'), 0);
  assert.equal(travelOf(out.under, 'fill="#FFF4D9"'), 14);
  assert.equal(travelOf(out.under, 'fill="#E09E12"'), 14);
  assert.match(out.under, /fill="#E09E12"[^>]*translate\(9 7\)/);
  // The shadow may start lower than the sheet: it then has its own clip.
  const lower = ink.buildArt('paper', () => parts.slottedPaper({...paper, shadowSlot: 'M-9 7h99v99h-99z'}));
  assert.match(parts.slottedPaperAt(lower, 0).under, new RegExp(`<clipPath id="${lower.shadowSlotId}"><path d="M-9 7h99v99h-99z"/>`));
  // The sheet and its print never show outside the slot: both groups sit inside the still clip.
  for (const svg of [out.under, out.over]) assert.match(svg, new RegExp(`<g clip-path="url\\(#${paper.slotId}\\)"><g transform="translate\\(0 14\\)">`));
});

test('a seal turns once per loop and its icon stays upright', () => {
  const mark = parts.seal({x: 80, y: 56, radius: 43, icon: '<icon/>'});
  const angles = (svg: string) => [...svg.matchAll(/translate\((\d+) (\d+)\) rotate\((-?[\d.]+)\)/g)].map(([, x, y, angle]) => [Number(x), Number(y), Number(angle)]);
  assert.deepEqual(angles(parts.sealAt(mark, sealAngle(at(0)))), [[85, 61, -8], [80, 56, -8], [80, 56, -8]]);
  assert.deepEqual(angles(parts.sealAt(mark, sealAngle(at(3)))), [[85, 61, 82], [80, 56, 82], [80, 56, -8]]);
  assert.equal(sealAngle(at(6)), 180);
  assert.equal(sealAngle(at(12)), 0);
  assert.ok(parts.sealAt(mark, 90).endsWith('rotate(-8) scale(1)"><icon/></g>'), 'the icon is drawn last');
  assert.equal(angles(parts.sealAt(parts.seal({x: 1, y: 1, radius: 43, shadow: null}), 0)).length, 1);
});

test('a seal has sixteen teeth, their tips at its radius and their valleys at 0.79 of it', () => {
  const radii = (svg: string) => parts.samplePath(/d="([^"]+)"/.exec(svg)![1]!)[0]!.slice(0, -1).map(([x, y]) => Math.hypot(x, y));
  const mark = radii(parts.seal({x: 0, y: 0, radius: 43}).star);
  assert.equal(mark.length, 32);
  mark.forEach((r, i) => near(r, i % 2 ? 43 * 0.79 : 43 - 2.5, 0.08));
  assert.equal(radii(parts.cameraSeal(0, 0, 22.5, 6).star).length, 24);
});

test('the awning only rises from its rest: 32 px into the window at the most', () => {
  const cloth = ink.buildArt('awning', () => parts.awning({x0: -50, x1: 1442, top: -110, hinge: -40, bottom: parts.AWNING_REST, scallops: 15, closed: false}));
  const lowest = Math.max(...parts.samplePath(/d="([^"]+)"/.exec(cloth.scallops[0]!)![1]!)[0]!.map(([, y]) => y));
  near(lowest + 2.5, 32, 1e-6, 'at rest, contour included,');
  const reached = Array<number>(15).fill(-Infinity), risen = Array<number>(15).fill(Infinity);
  for (let frame = 0; frame < 240; frame++) {
    const matrices = [...parts.awningAt(cloth, {frame, frames: 720, seconds: 12}).matchAll(/matrix\(1 0 (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)\)/g)];
    assert.equal(matrices.length, 15);
    matrices.forEach(([, shear, height, dx, dy], i) => {
      const y = Number(height) * lowest + Number(dy) + 2.5 * Number(height);
      reached[i] = Math.max(reached[i]!, y);
      risen[i] = Math.min(risen[i]!, y);
      near(Number(height) * -40 + Number(dy), -40, 1e-3, 'the hinge,');
      near(Number(shear) * -40 + Number(dx), 0, 1e-3, 'the hinge,');
    });
  }
  for (const y of reached) near(y, 32, 0.01, 'a scallop comes back to its rest,');
  for (const y of risen) assert.ok(y < 27, `a scallop rises to ${y}`);
});

test('the sway: 3 px to each side, 9% up, every 4 s, each scallop after its neighbour', () => {
  near(swayAt(at(0), 0).shift, 0);
  assert.equal(swayAt(at(0), 0).height, 1);
  near(swayAt(at(1), 0).shift, 3, 1e-9, 'first to the right,');
  near(swayAt(at(3), 0).shift, -3);
  near(swayAt(at(2), 0).height, 0.91);
  near(swayAt(at(4), 0).height, 1);
  near(swayAt(at(1 + 0.06 * 4), 1).shift, 3, 1e-9, 'the second scallop, 0.24 s later,');
  const cloth = ink.buildArt('awning', () => parts.awning({x0: 0, x1: 100, top: 0, hinge: 10, bottom: 30, scallops: 1}));
  const [, shear, height, dx] = /matrix\(1 0 (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(parts.awningAt(cloth, at(1)))!;
  near(Number(shear) * 30 + Number(dx), 3, 1e-3, 'the hem on screen,');
  near(Number(height), 0.955, 1e-6);
});

test('the awning is striped red and cream, red first', () => {
  const cloth = ink.buildArt('awning', () => parts.awning({x0: -44, x1: 1484, top: -45, hinge: -29, bottom: -4, scallops: 15}));
  assert.deepEqual(cloth.scallops.map((svg) => /fill="(#\w+)"/.exec(svg)![1]), Array.from({length: 15}, (_, i) => (i % 2 ? '#FFF4D9' : '#E4391B')));
  assert.deepEqual([...cloth.roof.matchAll(/fill="(#\w+)"/g)].map(([, fill]) => fill), Array.from({length: 15}, (_, i) => (i % 2 ? '#F1DDAE' : '#B3250E')));
  assert.match(cloth.roof, /d="M-37\.6 -45H1477\.6"/, 'its top edge leans in by 0.4 of its height');
});

test('a light blinks softly once a second, on in the first half', () => {
  assert.equal(blinkAt(at(0.25)), 1);
  assert.equal(blinkAt(at(0.75)), 0);
  assert.equal(blinkAt(at(1.25)), 1);
  near(blinkAt(at(0)), 0.5);
  assert.equal(blinkAt(at(0.5), 0.25), 1, 'a quarter late');
  const levels = Array.from({length: 60}, (_, frame) => blinkAt({frame, frames: 720, seconds: 12}));
  assert.ok(levels.some((level) => level > 0.1 && level < 0.9), 'soft');
  assert.match(parts.lightAt(parts.light(9, 9, 5, 'red'), 0.5), /r="5" fill="#5E1A2E" stroke="#1D37A6" stroke-width="3"\/><circle cx="9" cy="9" r="3\.5" fill="#E4391B" opacity="0\.5"/);
});

test('frame N is frame 0 in every movement, at the same speed across the seam, in any duration', () => {
  const movements: Record<string, [motion: (clock: Clock) => number, wrap: number]> = {
    line: [lineOffset, 48], seal: [sealAngle, 360], nudge: [nudgeAt, 0], blink: [blinkAt, 0],
    shift: [(clock) => swayAt(clock, 3).shift, 0], height: [(clock) => swayAt(clock, 3).height, 0],
  };
  for (const loop of LOOPS) {
    assert.equal(turnOf({...loop, frame: loop.frames}, 7), 0);
    for (const [name, [motion, wrap]] of Object.entries(movements)) {
      const value = (frame: number) => motion({...loop, frame}), label = `${name}, ${loop.seconds} s:`;
      assert.equal(value(loop.frames), value(0), label);
      assert.ok(Array.from({length: loop.frames}, (_, frame) => value(frame)).some((v) => Math.abs(v - value(0)) > 0.01), `${label} it moves`);
      const step = (from: number, to: number) => { const by = value(to) - value(from); return wrap && by < 0 ? by + wrap : by; };
      near(step(loop.frames - 1, loop.frames), step(-1, 0), 1e-9, label);
      if (wrap) near(step(loop.frames - 1, loop.frames), step(0, 1), 1e-9, `${label} the speed is even,`);
    }
  }
});

test('the flat shadow falls 9 px right and down, and never shows through the window', () => {
  assert.equal(parts.flatShadow('M0 0h9v9z').replace(/ +/g, ' '), '<path d="M0 0h9v9z" fill="#E09E12" stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round" transform="translate(9 9)" />');
  for (const round of [false, true]) {
    const svg = ink.buildArt('window', () => parts.outsideWindow(280, 280, round, '<shadow/>'));
    const [, d] = /<clipPath id="[^"]+"><path clip-rule="evenodd" d="([^"]+)"\/><\/clipPath>/.exec(svg)!;
    const [outside, hole, ...more] = parts.samplePath(d!);
    assert.equal(more.length, 0);
    const span = (line: readonly parts.Point[]) => [0, 1].flatMap((k) => [Math.min(...line.map((p) => p[k]!)), Math.max(...line.map((p) => p[k]!))]);
    assert.deepEqual(span(outside!), [-300, 580, -300, 580]);
    // The round window is cut 2 px wider, under the frame's dark ring.
    const reach = round ? 2 : 0;
    span(hole!).forEach((v, i) => near(v, i % 2 ? 280 + reach : -reach, 1e-6));
    assert.equal(hole!.length > 10, round);
  }
});

test('the barcodes are the approved ones, whatever was drawn before', () => {
  const bars = (seedValue: number) => ink.buildArt('bars', () => { ink.rand(0, 1); return parts.barcode(0, 0, 60, 10, '#122475', seedValue); });
  assert.match(bars(parts.BARCODE_SEED.receipt), / d="M0\.0 0h5\.7v10h-5\.7zM8\.7 0h2\.5v10h-2\.5z/);
  assert.match(bars(parts.BARCODE_SEED.coupon), / d="M0\.0 0h2\.4v10h-2\.4zM6\.9 0h2\.1v10h-2\.1z/);
  const widths = [...bars(4).matchAll(/h(\d[\d.]*)v10/g)].map(([, w]) => Number(w));
  assert.ok(widths.every((w) => w >= 1.5 && w <= 6));
});

test('a torn edge comes back to its line, and a checkerboard of whole cells fills its box', () => {
  assert.deepEqual(parts.samplePath(`M100 0${parts.tornEdge(2, -100, 14)}`)[0], [[100, 0], [75, 14], [50, 0], [25, 14], [0, 0]]);
  assert.equal(parts.samplePath(`M0 0${parts.tornEdge(24, 664, -20)}`)[0]![1]![1], -20);
  const board = ink.wholeChecker(0, 0, 100, 50, 12, '#FFF4D9', '#E4391B');
  // 8 columns of 12.5 px and 4 rows; the top left cell is of the first colour.
  assert.equal(board.match(/M[^z]+z/g)!.length, 1 + 16);
  assert.match(board, /d="M12\.50 0\.00h12\.50v12\.50h-12\.50z/);
});

// ---- one hash per product and part

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-lib.json', import.meta.url));
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

const drawings = (): Record<string, () => string> => {
  const {RED, GREEN, BLUE, CREAM, YELLOW} = ink;
  const place = (name: products.ProductName, options: products.ProductOptions) =>
    [0.4, 1.3, 2.45].map((scale) => products.placeProduct(name, 30, 40, scale, -7, 5, options, [8, 6])).join('');
  const box = {x: 80, y: 60, radius: 43};
  const monitorArm = (end: 'ceiling' | 'flange', top: number) => () => parts.ceilingArm(170, -28, top, end);
  const awning = (spec: Partial<parts.AwningSpec>) => () => {
    const cloth = parts.awning({x0: -50, x1: 1442, top: -110, hinge: -40, bottom: 29.5, scallops: 15, ...spec});
    return cloth.roof + parts.awningAt(cloth, at(0.7));
  };
  return {
    ...Object.fromEntries(products.PRODUCT_NAMES.map((name) => [`product ${name}`, () => (ink.seed(9), place(name, {}))])),
    'product options': () => place('can', {fill: GREEN, accent: RED, band: YELLOW, emblem: 'leaf'}) + place('box', {fill: RED, accent: CREAM, height: 150, emblem: 'chili'})
      + place('bottle', {fill: BLUE, accent: YELLOW, detail: CREAM, emblem: 'fish'}) + place('orange', {radius: 40}) + place('bowl', {lid: false}),
    ...Object.fromEntries(Object.entries(products.EMBLEMS).map(([name, draw]) => [`emblem ${name}`, () => draw(34, 4)])),
    'shelf': () => (ink.seed(33), products.shelf(-60, 1960, 366, {scale: 1.2, contour: 4.5})),
    'shelf, some left out': () => (ink.seed(21), products.shelf(-60, 1960, 232, {skip: (stock) => stock.name === 'box', hidden: (left, right, top) => left > 632 && right < 1296 && top < 90})),
    'shelf, stacked short cans': () => (ink.seed(3), products.shelf(0, 400, 200, {skip: (stock) => stock.name !== 'shortcan'})),
    'shelf board': () => { ink.seed(21); return JSON.stringify(products.shelfBoard(-10, 1930, 232, 18)); },
    'seal': () => parts.sealAt(parts.seal(box), 12),
    'seal, spec written out': () => parts.sealAt(parts.seal({...box, fill: RED, icon: 'i', tilt: 10, contour: 8, teeth: 18, shadow: [10, 10]}), 12),
    'camera seal': () => parts.sealAt(parts.cameraSeal(660, -19, 22.5, 6), 12),
    'icon heart': () => parts.sealIcons.heart(43) + parts.sealIcons.heart(82),
    'icon star': () => parts.sealIcons.star(43) + parts.sealIcons.star(82),
    'icon coin': () => parts.sealIcons.coin(43) + parts.sealIcons.coin(82),
    'lights': () => (['red', 'yellow', 'green'] as const).map((color) => parts.lightAt(parts.light(9, 9, 5, color), 0.4) + parts.lightAt(parts.light(9, 9, 9, color, 5, 'square'), 0.4)).join(''),
    'panel lights and vents': () => parts.panelLights(18, 803) + parts.vents(1198, 798),
    'barcode, receipt': () => parts.barcode(40, 520, 268, 42, ink.BLUE_DARK, parts.BARCODE_SEED.receipt),
    'barcode, coupon': () => parts.barcode(0, 0, 96, 64, CREAM, parts.BARCODE_SEED.coupon),
    'running line': () => parts.runningLineAt(parts.runningLine(ink.roundRectPath(-3, 3, 370, 46, 12), 6), at(0.1)),
    'awning, from the ceiling': awning({closed: false}),
    'awning, short': awning({x0: -44, x1: 1484, top: -45, hinge: -29, bottom: -4}),
    'awning, waiting screen': awning({x0: -20, x1: 1940, top: -20, hinge: 44, bottom: 116, scallops: 19, contour: 6, lean: 1960 / 19 / 4, bar: 8.4, closed: false}),
    'arm, to the ceiling': monitorArm('ceiling', -82),
    'arm, with its flange': monitorArm('flange', -46),
    'checkerboards': () => ink.checker(46, 46, 540, 22, 11, CREAM, RED, ink.cylinderTone(316, 270)) + ink.wholeChecker(-27, -27, 694, 414, 12, CREAM, RED),
    'ring slices': () => ink.ringSlicePath(200, 207, 227, 0.4, 1.2) + ink.ringSlicePath(200, 207, 227, 0.4, 4.2),
    'holed plate': () => parts.holed(ink.boxPath(0, 0, 50, 50), ink.boxPath(9, 9, 9, 9), CREAM),
    'tones': () => ink.halftone(CREAM, ink.linearTone(10, 10, 90, 60, 0.8), 0, 0, 90, 60) + ink.halftone(YELLOW, ink.ballTone(45, 45, 45), 0, 0, 90, 90, 9),
  };
};

test('every product and part draws what the approved board draws', () => {
  const baseline: Record<string, string> = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string> : {};
  const current = Object.fromEntries(Object.entries(drawings()).map(([name, draw]) => {
    const svg = ink.buildArt('snapshot', draw);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|<text|<image|<filter|filter=|blend/, name);
    return [name, hash(svg)];
  }));
  if (UPDATE) {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  const names = [...new Set([...Object.keys(baseline), ...Object.keys(current)])];
  assert.deepEqual(names.filter((name) => baseline[name] !== current[name]), [], 'drawings that differ from tests/__snapshots__/corner-store-lib.json. '
    + 'If the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-lib.test.ts');
});
