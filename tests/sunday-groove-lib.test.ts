import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import * as ink from '../src/overlays/sunday-groove/ink';
import * as motion from '../src/overlays/sunday-groove/motion';
import {PALETTES, SCHEMES, TONES, type Scheme, type Tint} from '../src/overlays/sunday-groove/palette';
import * as parts from '../src/overlays/sunday-groove/parts';

/**
 * The Sunday Groove drawing library: rules with the approved numbers written out, and one hash per part in
 * tests/__snapshots__/sunday-groove-lib.json. An intended change of drawing regenerates it, and its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-lib.test.ts
 */

/** 12 s at 60 fps, the pack's loop, at a time in seconds. */
const at = (seconds: number): motion.Clock => ({frame: seconds * 60, frames: 720, seconds: 12});
const LOOPS = [{frames: 720, seconds: 12}, {frames: 24, seconds: 0.4}, {frames: 219, seconds: 7.3}, {frames: 300, seconds: 5}, {frames: 1440, seconds: 24}];
const near = (value: number, expected: number, error = 1e-9, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);
const OT: Scheme = 'orange-teal';

type Dot = {x: number; y: number; width: number; color: string};
/** Every printed dot of a drawing, turned as its group is. */
const dotsOf = (svg: string): Dot[] => [...svg.matchAll(/(?:<g transform="rotate\(([-\d.]+)\)">|)((?:<path d="M[^"]*h\.01" fill="none" stroke="#[0-9A-F]{6}" stroke-linecap="round" stroke-width="[\d.]+"\/>)+)/g)]
  .flatMap(([, turn, paths]) => [...paths!.matchAll(/d="([^"]+)" fill="none" stroke="([^"]+)" stroke-linecap="round" stroke-width="([\d.]+)"/g)]
    .flatMap(([, d, color, width]) => [...d!.matchAll(/M(-?[\d.]+) (-?[\d.]+)h\.01/g)].map(([, x, y]) => {
      const angle = (Number(turn ?? 0) * Math.PI) / 180, a = Number(x), b = Number(y);
      return {x: a * Math.cos(angle) - b * Math.sin(angle), y: a * Math.sin(angle) + b * Math.cos(angle), width: Number(width), color: color!};
    })));
const radii = (svg: string) => [...svg.matchAll(/<circle [^>]* r="([\d.]+)"/g)].map(([, r]) => Number(r));

test('the palette is the one of the Groove backgrounds, role by role', () => {
  assert.deepEqual(SCHEMES, ['orange-teal', 'green-mustard', 'tomato-pink']);
  for (const scheme of SCHEMES) {
    const preset = JSON.parse(readFileSync(new URL(`../presets/groove-flowers-${scheme}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
    assert.deepEqual({ink: preset.backgroundColor, colors: preset.colors, shades: preset.shades}, PALETTES[scheme], scheme);
  }
  assert.deepEqual([0, 1, 2, 3, 4].map((tint) => ink.colorOf('green-mustard', tint as Tint)), ['#8A9A35', '#F7EBCB', '#4A5A2A', '#E3A92B', '#B4552A']);
  assert.deepEqual([0, 1, 2, 3, 4].map((tint) => ink.shadeOf(OT, tint as Tint)), ['#B8430F', '#EFC27A', '#13625F', '#D98514', '#7C2509']);
  assert.equal(ink.inkOf('tomato-pink'), '#34102A');
});

test('colour: mixing, contrast, and the first candidate that reads', () => {
  assert.equal(ink.mix('#000000', '#FFFFFF', 0.5), '#808080');
  assert.equal(ink.mix('#33170C', '#A93A12', 0), '#33170C');
  near(ink.contrast('#000000', '#FFFFFF'), 21, 1e-9);
  near(ink.contrast('#FBE6BE', '#33170C'), ink.contrast('#33170C', '#FBE6BE'));
  assert.equal(ink.readable('#1E8C86', ['#FBE6BE', '#33170C'], 3), '#FBE6BE');
  assert.equal(ink.readable('#F1AE2B', ['#FBE6BE', '#33170C'], 3), '#33170C');
  assert.equal(ink.readable('#808080', ['#818181', '#828282'], 21), '#828282', 'none reads: the last one');
  // The light on a contour is one step off the ink: seen on it, and still darker than every fill.
  for (const scheme of SCHEMES) {
    const step = ink.contrast(ink.inkLight(scheme), ink.inkOf(scheme));
    assert.ok(step > 1.6 && step < 3.2, `${scheme}: ${step}`);
  }
});

test('the print: dots at 45 degrees, 8 px apart, never under 2 px', () => {
  const screen = dotsOf(ink.dots('#B8430F', 4.2, 0, 0, 100, 60));
  near(Math.min(...screen.slice(1).map((dot) => Math.hypot(dot.x - screen[0]!.x, dot.y - screen[0]!.y))), 8, 0.08, 'the nearest neighbour,');
  const row = screen.filter((dot) => dot.y === 0).map((dot) => dot.x);
  near(row[1]! - row[0]!, 11.3, 0.05, 'along a row,');
  assert.equal(dotsOf(ink.dots('#B8430F', 1, 0, 0, 20, 20))[0]!.width, 2);
  assert.equal(dotsOf(ink.dots('#B8430F', 4.2, 0, 0, 20, 20))[0]!.width, 4.2);
  assert.equal(ink.dots('#B8430F', 4.2, 0, 0, 20, 20, () => false), '');
  assert.ok(Math.min(...Object.values(ink.DOT)) >= 2);
});

const BLOOM = parts.flower(OT, {radius: 150, colors: [0, 1, 3, 4]});

test('a flower: eight petals, four rings at 1, 0.73, 0.48 and 0.27, each printed in its own shade', () => {
  const rings = [...BLOOM.body.matchAll(/<path d="(M[^"]*A[^"]*z)" fill="(#[0-9A-F]{6})"/g)].map(([, d, fill]) => {
    const points = ink.samplePath(d!).flat();
    return {fill, lobes: d!.match(/A/g)!.length, tip: Math.max(...points.map(([x, y]) => Math.hypot(x, y)))};
  });
  assert.deepEqual(rings.map(({fill}) => fill), ['#E2611F', '#FBE6BE', '#F1AE2B', '#A93A12']);
  assert.deepEqual(rings.map(({lobes}) => lobes), [8, 8, 8, 8]);
  for (const [i, tip] of [150, 109.5, 72, 40.5].entries()) near(rings[i]!.tip, tip, 0.05, `ring ${i},`);
  assert.deepEqual([...new Set(dotsOf(BLOOM.body).map((dot) => dot.color))].sort(), ['#7C2509', '#B8430F', '#D98514', '#EFC27A']);
  assert.deepEqual(radii(BLOOM.body), [25.5, 10.5], 'the eye and its pupil');
  // A small one is flat colour, but for the rings wide enough to hold a dot.
  assert.equal(dotsOf(parts.flower(OT, {radius: 26, colors: [0, 1, 3]}).body).length, 0);
  assert.ok(dotsOf(parts.flower(OT, {radius: 44, colors: [0, 1, 3]}).body).length > 0);
});

test('a flower lands on itself after one petal: the loop closes on every dot, seam and lobe', () => {
  const turned = (x: number, y: number) => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2] as const;
  for (const spec of [{radius: 150, colors: [0, 1, 3, 4]}, {radius: 84, colors: [2, 1, 0, 3], sticker: 9}, {radius: 44, colors: [3, 1, 0, 2]}] as const) {
    const {body} = parts.flower(OT, spec), printed = dotsOf(body);
    assert.ok(printed.length > 0 && printed.length % 8 === 0, `${printed.length} dots`);
    for (const dot of printed) {
      const [x, y] = turned(dot.x, dot.y);
      assert.ok(printed.some((other) => other.color === dot.color && other.width === dot.width && Math.hypot(other.x - x, other.y - y) < 0.05),
        `radius ${spec.radius}: the dot at ${dot.x.toFixed(1)}, ${dot.y.toFixed(1)} has no twin a petal on`);
    }
    const seams = [...body.matchAll(/<path d="M0 0Q[-\d. ]+? ([-\d.]+) ([-\d.]+)" /g)].map(([, x, y]) => [Number(x), Number(y)] as const);
    assert.equal(seams.length, 8);
    for (const [a, b] of seams) assert.ok(seams.some(([x, y]) => Math.hypot(x - turned(a, b)[0], y - turned(a, b)[1]) < 0.02), 'a seam per petal');
  }
  // No dot sits on a seam, nor under the ring over it.
  for (const {x, y} of dotsOf(BLOOM.body)) {
    const angle = Math.atan2(y, x), off = Math.abs(angle - Math.round(angle / (Math.PI / 4)) * (Math.PI / 4));
    assert.ok(Math.hypot(x, y) * Math.sin(off) > 2.7, 'on a seam');
  }
});

test('the print of a flower: the dots gather along the ring over them and shrink outwards, finer on a small flower', () => {
  // The outer ring's own dots, by how far they are from the ring over it along the middle of a petal (22.5 degrees).
  const outer = dotsOf(BLOOM.body).filter((dot) => dot.color === '#B8430F' && Math.abs(Math.atan2(dot.y, dot.x) - Math.PI / 8) < 0.12)
    .map((dot) => ({out: Math.hypot(dot.x, dot.y) - 109.5, width: dot.width})).sort((a, b) => a.out - b.out);
  // The band is 40.5 px wide: the dots stay within its first 52%, and nothing is printed on the tip of the petal.
  assert.ok(outer.length >= 4 && outer[0]!.out > -2 && outer.at(-1)!.out < 21.1, JSON.stringify(outer));
  assert.deepEqual([...new Set(outer.map((dot) => dot.width))], [4.8, 3.6, 2.4], 'largest by the ring, smallest outside');
  assert.deepEqual([parts.flowerPitch(150), parts.flowerPitch(120), parts.flowerPitch(40)], [8, 7.2, 5.4]);
  assert.ok(Math.min(...dotsOf(parts.flower(OT, {radius: 44, colors: [0, 1, 3]}).body).map((dot) => dot.width)) >= 2);
});

test('a flower turns one petal in 12 s, either way, and its shadow falls right and down whatever the angle', () => {
  near(motion.flowerAngle(at(6)), 22.5);
  near(motion.flowerAngle(at(6), -1), -22.5);
  near(motion.flowerAngle(at(6), 1, 6), 30);
  near(motion.flowerAngle({frame: 720, frames: 1440, seconds: 24}), 0, 1e-9, 'two petals in 24 s,');
  assert.match(parts.flowerAt(BLOOM, 200, 300, 33), /^<g opacity="0\.45"><g transform="translate\(209 315\) rotate\(33\) scale\(1\)">.*<g transform="translate\(200 300\) rotate\(33\) scale\(1\)">/s);
  assert.doesNotMatch(parts.flowerAt(parts.flower(OT, {radius: 50, colors: [0], shadow: false}), 0, 0), /opacity/);
  const reach = parts.flowerReach(100, 8);
  assert.deepEqual([reach.left, reach.top, reach.right, reach.bottom].map((side) => Number(side.toFixed(2))), [109.8, 109.8, 115.8, 119.8]);
});

test('a record turns six times in 12 s under a light that stands still', () => {
  near(motion.recordAngle(at(0.5)), 90);
  near(motion.recordAngle(at(2)), 0);
  const art = parts.record(OT, 100, 0, 3);
  const [first, later] = [parts.recordAt(art, 10, 20, 0), parts.recordAt(art, 10, 20, 90)];
  assert.ok(first.includes('rotate(0)">') && later.includes('rotate(90)">'));
  // Only the label's group carries the angle; the light, the disc and the grooves are the same text.
  assert.equal(first.split('rotate(0)">')[0], later.split('rotate(90)">')[0]);
  assert.equal(art.body.match(/opacity="\.13"/g)!.length, 2);
  assert.doesNotMatch(art.label, /opacity/);
  // The label is two colours: a turn shows.
  assert.ok(art.label.includes('#E2611F') && art.label.includes('#F1AE2B'));
  assert.deepEqual(radii(art.body).slice(0, 3), [100, 90, 83.5]);
  assert.ok(Math.min(...radii(art.body)) > 44);
  assert.deepEqual(radii(art.label), [37, 37, 17, 5.5]);
  assert.equal(parts.recordReach(100), 102.5);
});

test('arcs flow outwards, the outer edge stays, and a whole set of colours closes the loop', () => {
  const spec = {x: 0, y: 0, radius: 100, band: 30, colors: [0, 3, 2] as const};
  const bands = (shift: number) => [...parts.arcsAt(OT, spec, shift).matchAll(/r="([\d.]+)" fill="(#\w+)"/g)].map(([, r, fill]) => [Number(r), fill]);
  assert.deepEqual(bands(0), [[100, '#E2611F'], [70, '#F1AE2B'], [40, '#1E8C86'], [10, '#E2611F']]);
  assert.deepEqual(bands(0.5), [[100, '#E2611F'], [85, '#F1AE2B'], [55, '#1E8C86'], [25, '#E2611F']], 'every inner band is further out');
  assert.deepEqual(bands(1)[0], [100, '#F1AE2B'], 'the band that reached the edge takes it');
  assert.equal(parts.arcsAt(OT, spec, 3), parts.arcsAt(OT, spec, 0));
  // A band is born as a point.
  assert.match(parts.arcsAt(OT, spec, 2 / 3 + 0.04), /r="1\.2" fill="#\w+" stroke="#33170C" stroke-width="2\.4"/);
  near(motion.arcShift(at(6), 3), 1.5);
  assert.equal(motion.arcShift(at(12), 3), 0);
});

test('rays turn two periods in 12 s', () => {
  near(motion.rayAngle(at(3), 18), 10);
  near(motion.rayAngle(at(6), 18), 0);
  const art = parts.rays(OT, 80, 18, 0, 3, 3);
  assert.equal(art.match(/<path /g)!.length, 18);
  assert.equal(parts.raysAt(art, 5, 6, 10), `<g transform="translate(5 6) rotate(10) scale(1)">${art}</g>`);
});

test('the cone beats 22 times in 12 s and rests on the seam; the steam rises with its foot still', () => {
  const beat = 12 / 22;
  assert.equal(motion.beatAt(at(0)), 0);
  near(motion.beatAt(at(beat * 0.12)), 1, 1e-9, 'out early in the beat,');
  near(motion.beatAt(at(beat * 5.5)), motion.beatAt(at(beat * 0.5)), 1e-9);
  near(motion.beatAt(at(beat * 0.56)), 0.25, 1e-9);
  near(motion.beatAt(at(beat)), 0, 1e-9);
  assert.equal(motion.steamAt(at(1.7), 0, 0.5) + 0, 0);
  near(motion.steamAt(at(0), 1), 9 * Math.sin(2.4 * Math.PI), 1e-9);
  near(motion.steamAt(at(4), 0.7), motion.steamAt(at(0), 0.7), 1e-9, 'a wave every 4 s,');
  // It rises: a little later, the same wave is a little higher.
  near(motion.steamAt(at(0.12), 0.7 + 0.03 / 1.2), motion.steamAt(at(0), 0.7), 1e-9);
});

test('the light: 72 px/s in periods of about 240 px, whole on any stroke, within 35% at every length', () => {
  const on = motion.lightOn(at(1), 2400);
  assert.equal(on.lights, 10);
  near(on.speed, 80, 1e-9, '4 whole periods of 240 px in 12 s,');
  near(on.at, 4 / 12);
  assert.equal(motion.lightOn(at(0), 700).lights, 3);
  for (const seconds of [5, 12]) {
    for (let length = 340; length < 6000; length += 7) {
      const {speed, lights} = motion.lightOn({frame: 0, frames: 1, seconds}, length);
      assert.ok(Number.isInteger(lights) && Math.abs(speed - 72) <= 72 * 0.35, `${length} px in ${seconds} s: ${speed} px/s`);
    }
  }
  const light = parts.runningLight('M0 0H480', 4, '#FFFFFF');
  assert.equal(parts.runningLightAt(light, at(3)), '<path d="M0 0H480" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round" pathLength="480" '
    + 'stroke-dasharray="62.4 177.6" stroke-dashoffset="0" opacity="1"/>');
  assert.match(parts.runningLightAt(light, at(1)), /stroke-dashoffset="-80"/, 'forward');
  assert.match(parts.runningLightAt(parts.runningLight('M0 0H480', 4, '#FFFFFF', {reverse: true}), at(1)), /stroke-dashoffset="80"/);
  near(parts.lightSpeed('M0 0H480', 12), 80);
});

test('frame N is frame 0 in every movement, at any duration', () => {
  const petal = motion.fallingPetals(11, 1)[0]!;
  const all = (clock: motion.Clock) => [
    motion.recordAngle(clock), motion.flowerAngle(clock), motion.flowerAngle(clock, -1), motion.arcShift(clock, 4), motion.rayAngle(clock, 14), motion.beatAt(clock),
    motion.steamAt(clock, 0.6, 0.5), motion.lightOn(clock, 1234).at, ...Object.values(motion.petalPose(petal, clock)),
  ];
  for (const loop of LOOPS) {
    assert.deepEqual(all({...loop, frame: loop.frames}), all({...loop, frame: 0}), `${loop.seconds} s`);
    const [first, second] = [all({...loop, frame: 0}), all({...loop, frame: 1})];
    assert.ok(first.every((value, i) => value !== second[i]), `${loop.seconds} s: something stands still`);
  }
  // Whatever a drawing makes of them, the text is the same too.
  const sleeves = (clock: motion.Clock) => TONES.map((tone) => parts.squareSleeveAt(parts.squareSleeve(OT, tone, 200, true), clock)).join('');
  assert.equal(sleeves(at(12)), sleeves(at(0)));
  assert.notEqual(sleeves(at(1)), sleeves(at(0)));
});

test('the petals of the approved waiting screen fall one or two whole times', () => {
  const petals = motion.fallingPetals(11, 22);
  assert.equal(petals.length, 22);
  assert.ok(petals.every(({falls, sways, scale}) => [1, 2].includes(falls) && [2, 3].includes(sways) && scale >= 0.5 && scale < 0.74));
  assert.ok(petals.every(({outer, inner}) => outer !== inner));
  assert.notDeepEqual(motion.fallingPetals(12, 22), petals);
  const one = {...petals[0]!, start: 0, falls: 1};
  near(motion.petalPose(one, at(0)).y, -80);
  near(motion.petalPose(one, at(6)).y, 540, 1e-9, 'halfway down at half the loop,');
  // Where a fall starts over, the whole petal is out of the picture.
  assert.ok(motion.FALL.top + parts.PETAL_REACH * 0.74 < 0 && motion.FALL.top + motion.FALL.height - parts.PETAL_REACH * 0.74 > 1080);
});

test('the alert: empty at both ends, sleeve, record and banner in this order, and back the other way', () => {
  const pose = (seconds: number) => motion.alertAt({frame: seconds * 60, frames: 300, seconds: 5});
  for (const seconds of [0, 0.1, 4.9, 299 / 60]) assert.equal(pose(seconds), null, `${seconds} s`);
  const early = pose(0.125 + 0.4)!, middle = pose(0.125 + 0.9)!, rest = pose(3)!;
  assert.ok(early.sleeve > 1 && early.record > 0 && early.record < 0.3 && early.banner === 0);
  assert.ok(middle.record > 0.99 && middle.banner > 0 && middle.banner < 1);
  assert.deepEqual([rest.sleeve, rest.record, rest.banner, rest.recordAngle], [1, 1, 1, 740]);
  near(rest.tilt, -4, 1.2 + 1e-9);
  const leaving = pose(4.875 - 0.8 * 0.45)!;
  assert.ok(leaving.banner < 0.01 && leaving.record > 0 && leaving.record < 0.4 && leaving.sleeve > 0.9);
  near(motion.ALERT_POP, 1.0706, 1e-4);
  let most = 0;
  for (let frame = 0; frame < 300; frame++) most = Math.max(most, motion.alertAt({frame, frames: 300, seconds: 5})?.sleeve ?? 0);
  assert.ok(most <= motion.ALERT_POP && most > 1.06, `${most}`);
});

test('the wood: a drawn grain that waves 0.4 to 3.6 px, never a filter', () => {
  const art = ink.buildArt('wood', () => ink.wood('M0 0h400v180h-400z', {x: 0, y: 0, width: 400, height: 180}, OT));
  assert.equal(art.match(/stroke="#(?!33170C)\w+" stroke-width="(?:3|1\.8)"/g)!.length, 20, 'a line about every 9 px');
  const waves = [...art.matchAll(/d="M[-\d.]+ [-\d.]+q[-\d.]+ (-[\d.]+) /g)].map(([, wave]) => -Number(wave));
  near(Math.min(...waves), 0.4, 0.05);
  near(Math.max(...waves), 3.6, 0.05);
  // Every bend goes back to its line: up, then down by as much.
  for (const [, up, down] of art.matchAll(/q[\d.]+ (-[\d.]+) [\d.]+ 0q[\d.]+ ([\d.]+) [\d.]+ 0/g)) assert.equal(Number(up), -Number(down));
  assert.doesNotMatch(art, /filter|feTurbulence/);
  assert.match(art, /<clipPath id="cs-sunday-wood-1">/);
});

test('a box is measured to the outside of its contour and its shadow falls 8 and 10 px, or 6 and 7 on a low one', () => {
  const edges = (d: string) => {
    const points = ink.samplePath(d).flat();
    return [Math.min(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y)), Math.max(...points.map(([x]) => x)), Math.max(...points.map(([, y]) => y))];
  };
  for (const [height, line, shadow] of [[160, 7, '8 10'], [100, 7, '8 10'], [98, 5, '6 7'], [64, 5, '6 7']] as const) {
    const art = parts.box({x: 0, y: 0, width: 400, height}, '#E2611F', OT, {radius: 8});
    const [under, over] = [...art.matchAll(/<path d="([^"]+)" fill="(#\w+)" stroke="#33170C" stroke-width="(\d+)"[^>]*>/g)];
    assert.deepEqual([under![2], over![2], Number(over![3])], ['#33170C', '#E2611F', line], `${height} px tall`);
    assert.deepEqual(edges(over![1]!), [line / 2, line / 2, 400 - line / 2, height - line / 2]);
    assert.ok(under![0].includes(`translate(${shadow})`), `${height} px tall: ${under![0]}`);
  }
  assert.doesNotMatch(parts.box({x: 0, y: 0, width: 400, height: 160}, '#E2611F', OT, {radius: 8, shadow: null}), /translate/);
});

test('a frame leaves its window empty: the ring starts on its edge and everything else is cut out of it', () => {
  const window = {x: 0, y: 0, width: 640, height: 360, radius: 30};
  const [outer, inner] = ink.samplePath(/d="([^"]+)"/.exec(parts.windowRing(window, OT))![1]!);
  const least = (line: readonly (readonly [number, number])[]) => Math.min(...line.map(([x]) => x));
  assert.deepEqual([least(outer!), least(inner!)], [-5, 0]);
  assert.match(parts.windowRing(window, OT), /fill="#33170C" stroke="none" .*fill-rule="evenodd"/);
  const cut = ink.buildArt('window', () => parts.aroundWindow(window, '<rect/>'));
  const d = /<clipPath id="cs-sunday-window-1"><path clip-rule="evenodd" d="([^"]+)"\/><\/clipPath><g clip-path="url\(#cs-sunday-window-1\)"><rect\/><\/g>/.exec(cut)![1]!;
  assert.equal(least(ink.samplePath(d)[1]!), -2, 'cut 2 px out of the window, under its ring');
});

test('the knobs: main, warm, cool, each pointing its own way', () => {
  const art = parts.knobs(100, 50, 20, OT, 60);
  assert.deepEqual([...art.matchAll(/cx="(\d+)" cy="50" r="20" fill="(#\w+)"/g)].map(([, x, fill]) => [Number(x), fill]), [[100, '#E2611F'], [160, '#F1AE2B'], [220, '#1E8C86']]);
  assert.deepEqual([...art.matchAll(/d="M(\d+) 50l([-\d. ]+)"/g)].map(([, x, to]) => [Number(x), to]), [[100, '10 -12'], [160, '-11 -10'], [220, '0 -16']]);
});

test('no drawing module reaches React, zod or remotion, whatever it imports', () => {
  const root = new URL('../src/overlays/sunday-groove/', import.meta.url), seen = new Set<string>(), outside = new Set<string>();
  const walk = (file: URL) => {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    const source = readFileSync(file, 'utf8');
    for (const [, from] of source.matchAll(/^(?:import|export) (?!type )[^;]*? from '([^']+)'/gm)) {
      if (!from!.startsWith('.')) { outside.add(`${file.pathname.split('/').at(-1)}: ${from}`); continue; }
      const next = new URL(`${from}.ts`, file);
      assert.ok(existsSync(next), `${file.pathname.split('/').at(-1)} imports ${from}, which is not a plain .ts module`);
      walk(next);
    }
  };
  for (const name of ['palette', 'ink', 'motion', 'parts', 'geometry', 'geometry-chat', 'geometry-block', 'geometry-frame', 'tv', 'shell', 'record-frame', 'screen-frame']) walk(new URL(`${name}.ts`, root));
  assert.deepEqual([...outside], []);
  assert.ok([...seen].some((file) => file.endsWith('corner-store/ink.ts')), 'the walk follows the imports');
});

// ---- one hash per part

const SNAPSHOT = fileURLToPath(new URL('./__snapshots__/sunday-groove-lib.json', import.meta.url));
const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

test('every part draws what the approved board draws, in the three schemes', () => {
  const current: Record<string, string> = {};
  const clock = at(1.7);
  for (const scheme of SCHEMES) {
    const add = (name: string, draw: () => string) => { current[`${scheme} ${name}`] = digest(ink.buildArt('snapshot', draw)); };
    for (const [radius, sticker] of [[150, 10], [84, 9], [44, 0], [28, 0]] as const) {
      add(`flower ${radius}`, () => parts.flowerAt(parts.flower(scheme, {radius, colors: [0, 1, 3, 4], sticker}), 0, 0, motion.flowerAngle(clock)));
    }
    for (const radius of [212, 58]) add(`record ${radius}`, () => parts.recordAt(parts.record(scheme, radius, 0, 3), 0, 0, motion.recordAngle(clock)));
    for (const tone of TONES) {
      for (const size of [280, 96]) add(`square ${tone} ${size}`, () => parts.squareSleeveAt(parts.squareSleeve(scheme, tone, size, true), clock));
    }
    add('petal', () => parts.petalAt(parts.petal(scheme, 0, 3), 0, 0, 0.6, 30));
    add('arcs', () => parts.flowingArcs(scheme, {x: 0, y: 0, radius: 128, band: 24, colors: [0, 3, 2, 1]}, clock));
    add('cloth', () => parts.cloth({x: 0, y: 0, width: 330, height: 27}, 13, scheme));
    add('knobs', () => parts.knobs(0, 0, 15, scheme));
    add('wood', () => ink.wood(ink.roundRectPath(0, 0, 500, 120, 20), {x: 0, y: 0, width: 500, height: 120}, scheme));
  }
  assert.equal(new Set(Object.values(current)).size, Object.keys(current).length, 'two parts draw the same thing');
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(SNAPSHOT, `${JSON.stringify(current, null, 1)}\n`);
    return;
  }
  const baseline = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as Record<string, string> : {};
  const changed = [...new Set([...Object.keys(baseline), ...Object.keys(current)])].filter((name) => baseline[name] !== current[name]);
  assert.deepEqual(changed, [], 'if the change is intended, regenerate: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-lib.test.ts');
});
