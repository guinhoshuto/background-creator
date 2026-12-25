import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createElement, type ReactElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SUNDAY_GROOVE_SCENES, SundayGrooveLoopFrame, sundayGrooveLoopSchema, type SundayGrooveLoopProps} from '../src/backgrounds/SundayGrooveLoop';
import {fallsBehind, petalsOf} from '../src/backgrounds/sunday-groove/petals';
import {SCREENS, getSundayGrooveLayers, getSundayGrooveScene} from '../src/backgrounds/sunday-groove/scene';
import {readScene} from '../src/backgrounds/sunday-groove/screen';
import {getWallpaper, wallpaperProps} from '../src/backgrounds/sunday-groove/wallpaper';
import {getGrooveScene, getGrooveUniforms, grooveLoopSchema} from '../src/backgrounds/GrooveLoop';
import {PALETTES, SCHEMES} from '../src/overlays/sunday-groove/palette';
import {samplePath} from '../src/overlays/sunday-groove/ink';
import {paintedOn} from './helpers/text-area';

/**
 * The three screens of the listening room: rules with the approved numbers written out, and one hash per layer in
 * tests/__snapshots__/sunday-groove-screens.json. An intended change of drawing regenerates it, and its diff goes in the
 * same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-screens.test.ts
 */

/** The loop as sold: 12 s at 60 fps. */
const FRAMES = 720;
type Name = SundayGrooveLoopProps['scene'];
const propsOf = (scene: Name, more: object = {}) => sundayGrooveLoopSchema.parse({scene, ...more});
const layers = (scene: Name, frame = 0, more: object = {}) => getSundayGrooveLayers(propsOf(scene, more), frame, FRAMES);
const scene = (name: Name, frame = 0, more: object = {}) => getSundayGrooveScene(propsOf(name, more), frame, FRAMES);
const near = (value: number, expected: number, error = 1e-3, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);
/** Where each part starts in the text, which holds every one of them, in this order. */
const inOrder = (svg: string, parts: readonly string[]) => {
  let from = -1;
  for (const part of parts) {
    const at = svg.indexOf(part, from + 1);
    assert.ok(at > from, `${svg.includes(part) ? 'out of order' : 'missing'}: ${part}`);
    from = at;
  }
};
const count = (svg: string, part: string) => svg.split(part).length - 1;
const at = (x: number, y: number, angle: number) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(1)">`;
const PETAL_BODY = 'M0 6C-12 -10 -46 -34 -38 -64C-30 -92 30 -92 38 -64C46 -34 12 -10 0 6z" fill="#';
/** A petal's body is stroked in 7 px; its shadow is not stroked. */
const petalsIn = (svg: string) => svg.split(PETAL_BODY).slice(1).filter((rest) => /^[0-9A-F]{6}" stroke="#[0-9A-F]{6}" stroke-width="7"/.test(rest)).length;

const TV_BODY = 'M584 326h752a44 44 0 0 1 44 44v398a44 44 0 0 1 -44 44h-752a44 44 0 0 1 -44 -44v-398a44 44 0 0 1 44 -44z';
const GLASS = 'M640 372h492a54 54 0 0 1 54 54v286a54 54 0 0 1 -54 54h-492a54 54 0 0 1 -54 -54v-286a54 54 0 0 1 54 -54z';
const CARD = 'M562 182h636a26 26 0 0 1 26 26v466a26 26 0 0 1 -26 26h-636a26 26 0 0 1 -26 -26v-466a26 26 0 0 1 26 -26z';
/** The warm line of the card, 12 px in from its face. */
const CARD_LINE = 'M564 198h632a12 12 0 0 1 12 12v462a12 12 0 0 1 -12 12h-632a12 12 0 0 1 -12 -12v-462a12 12 0 0 1 12 -12z" fill="none" stroke="#F1AE2B" stroke-width="3"';
const DISC = '<circle cx="960" cy="544" r="292" fill="#FBE6BE" stroke="#33170C" stroke-width="9"/>';
const SPEAKER = 'M88 486h200a18 18 0 0 1 18 18v344a18 18 0 0 1 -18 18h-200a18 18 0 0 1 -18 -18v-344a18 18 0 0 1 18 -18z';
const LAMP = 'M1362 700C1362 560 1590 560 1590 700C1590 722 1362 722 1362 700z';
const VASE = 'M1660 868C1626 800 1672 772 1684 740H1768C1780 772 1826 800 1792 868z';
const SIDEBOARD = 'M-10 864h1940a10 10 0 0 1 10 10v14a10 10 0 0 1 -10 10h-1940a10 10 0 0 1 -10 -10v-14a10 10 0 0 1 10 -10z';
/** The contour every piece stands on, and the doors under it. */
const EDGE = 860.5;

// ---- the text

test('the face that holds the text is the last thing painted under it, in every scheme and through the loop', () => {
  const faces = {waiting: GLASS, break: CARD, ending: '<circle cx="960" cy="544" r="292"'};
  for (const name of SUNDAY_GROOVE_SCENES) {
    const {text, face} = SCREENS[name];
    for (const scheme of SCHEMES) {
      const under = paintedOn(text, layers(name, 0, {scheme}).front);
      assert.ok(under.at(-1)!.includes(faces[name].slice(0, 100)), `${name} ${scheme}: ${under.at(-1)}`);
      assert.deepEqual(paintedOn(face, layers(name, 300, {scheme, pattern: 'bands'}).over), [], `${name} ${scheme}`);
    }
    for (let frame = 0; frame < FRAMES; frame += 36) assert.deepEqual(paintedOn(face, layers(name, frame).over), [], `${name}, frame ${frame}`);
  }
});

test('the text area is on the blank face: 17 px or more from the glass, the card and the disc', () => {
  const inside = (name: Name) => {
    const {text, face} = SCREENS[name];
    return [text.x - face.x, text.y - face.y, face.x + face.width - text.x - text.width, face.y + face.height - text.y - text.height];
  };
  assert.deepEqual(inside('waiting'), [23, 23, 23, 23]);
  assert.deepEqual(SCREENS.waiting.text, {x: 612, y: 398, width: 548, height: 342});
  assert.deepEqual(inside('break'), [20, 20, 20, 20]);
  // A box in a disc: its far corner, against the inner edge of the contour.
  const {x, y, width, height} = SCREENS.ending.text;
  near(Math.hypot(Math.max(960 - x, x + width - 960), Math.max(544 - y, y + height - 544)), 266.7, 0.1);
  assert.deepEqual(SCREENS.ending.face, {x: 672.5, y: 256.5, width: 575, height: 575});
});

test('no petal in front of the room comes within its own reach of the face, on any frame, whatever the seed', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const {face} = SCREENS[name];
    for (const seed of [1, 2, 3, 41]) {
      const ahead = petalsOf(seed).map((one) => !fallsBehind(one, face));
      for (let frame = 0; frame < FRAMES; frame += 5) {
        const all = scene(name, frame, {seed}), xs = readScene(all, 'petal', 'x'), scales = readScene(all, 'petal', 'scale');
        xs.forEach((x, i) => {
          if (ahead[i]) assert.ok(x + 90 * scales[i]! + 3 <= face.x || x - 90 * scales[i]! >= face.x + face.width, `${name} ${seed}, petal ${i}, frame ${frame}: ${x}`);
        });
      }
    }
  }
});

test('22 petals fall: those that would cross the text go behind the furniture, over what hangs on the wall', () => {
  const behind = {waiting: 9, break: 9, ending: 8};
  // What stands right behind the furniture, over those petals.
  const next = {waiting: undefined, break: at(1236, 520, 0), ending: '<circle cx="972" cy="558" r="520"'};
  const hung = {waiting: at(1712, 259, -6), break: at(89, 232, 6), ending: at(1637, 66, 6)};
  for (const name of SUNDAY_GROOVE_SCENES) {
    for (const frame of [0, 100, 555]) {
      const {back, moving, front, over} = layers(name, frame);
      assert.deepEqual([back, moving, front, over].map(petalsIn), [0, behind[name], 0, 22 - behind[name]], `${name}, frame ${frame}`);
      assert.ok(moving.indexOf(hung[name]) < moving.indexOf(PETAL_BODY));
    }
    if (next[name]) assert.ok(layers(name).moving.lastIndexOf(PETAL_BODY) < layers(name).moving.indexOf(next[name]), name);
    // In front of everything else.
    const {over} = layers(name);
    assert.equal(petalsIn(over.slice(over.lastIndexOf('</clipPath>'))), 22 - behind[name]);
  }
  assert.equal(fallsBehind({x: 400, sway: 50, scale: 0.5}, {x: 498, y: 0, width: 100, height: 1}), false);
  assert.equal(fallsBehind({x: 400, sway: 50, scale: 0.5}, {x: 497, y: 0, width: 100, height: 1}), true);
  assert.equal(fallsBehind({x: 695, sway: 50, scale: 0.5}, {x: 500, y: 0, width: 100, height: 1}), false);
  assert.equal(fallsBehind({x: 694, sway: 50, scale: 0.5}, {x: 500, y: 0, width: 100, height: 1}), true);
});

test('the seed changes the petals and nothing else of the furniture', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const one = layers(name), two = layers(name, 0, {seed: 2});
    assert.notEqual(two.over, one.over);
    assert.deepEqual([two.back, two.front], [one.back, one.front]);
    assert.notDeepEqual(readScene(scene(name, 0, {seed: 2}), 'petal', 'x'), readScene(scene(name), 'petal', 'x'));
  }
  // Each petal is drawn in its own size and colour, the ones behind first.
  const {moving, over} = layers('ending', 0, {seed: 2}), {face} = SCREENS.ending, drawn = [...(moving + over).matchAll(/scale\((0\.\d+)\)"><path d="M0 6C[^"]+" fill="(#\w+)" stroke="#33170C" stroke-width="7"/g)];
  const petals = petalsOf(2), behind = petals.filter((one) => fallsBehind(one, face)), ahead = petals.filter((one) => !fallsBehind(one, face));
  assert.deepEqual(drawn.map(([, scale, fill]) => [Number(scale), fill]), [...behind, ...ahead].map(({scale, outer}) => [Number(scale.toFixed(2)), PALETTES['orange-teal'].colors[outer]]));
});

// ---- the furniture

test('waiting: every piece stands where it was approved, the TV behind the speaker, the sideboard in front', () => {
  const {back, moving, front, over} = layers('waiting');
  inOrder(back, [at(214, 236, 0), 'r="128"', at(452, 150, 0), 'r="84"']);
  inOrder(moving, [at(214, 236, 0), 'rotate(10)', at(452, 150, 0), 'rotate(60)', at(1517, 92, 5), at(1712, 259, -6)]);
  inOrder(front, [
    'M960 330L820 122M960 330L1096 96', '<circle cx="820" cy="122" r="13"', '<circle cx="1096" cy="96" r="13"', 'M900 338a60 44',
    'M640 790L612 872M1280 790L1308 872', 'M596 340h752', TV_BODY, 'M606 352h560', 'M1248 360h84', '<circle cx="1290" cy="422" r="38"',
    'M1290 422l18 -24', '<circle cx="1290" cy="526" r="38"', 'M1290 526l-22 -20', 'M1256 590h68', GLASS, 'M594.5 536V426a45.5 45.5 0 0 1 45.5 -45.5H728',
    SPEAKER, LAMP, VASE, SIDEBOARD,
  ]);
  inOrder(over, [`v${EDGE}h-1920z`, at(466, 742, 0), 'r="96"', at(327, 646, 6), at(394, 700, -7), at(1806, 566, 0), at(1660, 516, 14), at(1736, 646, 4)]);
});

test('waiting: the sleeves lean by the TV without a corner on its glass', () => {
  // The right edge of the near one, shadow and all: from its top right corner to its bottom right one.
  const turn = (-7 * Math.PI) / 180, corner = (x: number, y: number) => [394 + x * Math.cos(turn) - y * Math.sin(turn), 700 + x * Math.sin(turn) + y * Math.cos(turn)] as const;
  const [x0, y0] = corner(174, 7), [x1, y1] = corner(174, 175), edge = (y: number) => x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  // The glass is 54 px round: it leaves its left edge at 712 and is 34 px in at 760.
  assert.ok(edge(712) < 583 - 5, `${edge(712)}`);
  assert.ok(edge(766) < 583, `${edge(766)}`);
  // Each one stands on a corner, at the sideboard's edge or behind it.
  assert.ok(corner(0, 168)[1] >= EDGE, `${corner(0, 168)[1]}`);
  assert.ok(646 + 215 * (Math.sin((6 * Math.PI) / 180) + Math.cos((6 * Math.PI) / 180)) >= EDGE);
});

test('break: the sleeve holds the card over its rainbow, with the record coming out behind it', () => {
  const {back, moving, front, over} = layers('break');
  inOrder(back, [at(1700, 170, 0), 'r="104"']);
  inOrder(moving, [
    at(1700, 170, 0), at(246, 71, -5), at(89, 232, 6), 'M1713 756L', 'M1755 756L', at(1236, 520, 0), 'r="330"',
    'M518 146h724a18 18 0 0 1 18 18v688a18 18 0 0 1 -18 18h-724', 'transform="translate(12 0)"', 'fill="#1E8C86"', '<circle cx="880" cy="930" r="470" fill="#E2611F"',
    '<circle cx="880" cy="930" r="412" fill="#F1AE2B"', '<circle cx="880" cy="930" r="354" fill="#FBE6BE"', '<circle cx="880" cy="930" r="296" fill="#1E8C86"',
  ]);
  inOrder(front, [
    `<path d="${CARD}" fill="#FBE6BE" stroke="#33170C" stroke-width="8"`, 'h.01', CARD_LINE, SPEAKER, 'M322 810C318 660 510 660 506 810', 'M318 768h8a26 26', 'M502 768h8a26 26',
    'M1793 782c54 -12 54 62 0 52', 'M1691 758h88', '<ellipse cx="1735" cy="760" rx="62" ry="12"', SIDEBOARD,
  ]);
  inOrder(over, [`v${EDGE}h-1920z`, at(1530, 789, 0)]);
  // The flower on the label turns with it.
  assert.equal(count(layers('break', 60).moving, 'translate(1236 520) rotate(180)'), 1);
});

test('waiting: the light on the glass is one curve round its corner, clear of the edge and of the text', () => {
  const [line] = [...layers('waiting').front.matchAll(/<path d="([^"]+)" fill="none" stroke="#FFFFFF" stroke-width="8"[^>]*opacity="\.16"/g)];
  const points = samplePath(line![1]!), {text} = SCREENS.waiting;
  assert.equal(points.length, 1, 'one stroke');
  for (const [x, y] of points[0]!) {
    // The glass: 51 px round its corner's middle at 640, 426, inside the contour.
    const edge = x < 640 && y < 426 ? 51 - Math.hypot(640 - x, 426 - y) : Math.min(x - 589, y - 375);
    const words = Math.hypot(Math.max(text.x - x, 0), Math.max(text.y - y, 0));
    assert.ok(edge - 4 >= 1.4 && words - 4 >= 1, `${x}, ${y}: ${edge - 4} px off the edge, ${words - 4} off the text`);
  }
});

test('break: the card is printed with a warm line and dots in its lower corners, all of it round the text', () => {
  const {front} = layers('break'), card = front.slice(front.indexOf(CARD), front.indexOf(SPEAKER)), {text, face} = SCREENS.break;
  assert.ok(card.includes(CARD_LINE));
  const sizes = [...card.matchAll(/<path d="((?:M[-\d.]+ [-\d.]+h\.01)+)" fill="none" stroke="(#\w+)" stroke-linecap="round" stroke-width="([\d.]+)"/g)]
    .map(([, d, color, size]) => ({color, size: Number(size), points: [...d!.matchAll(/M([-\d.]+) ([-\d.]+)/g)].map(([, x, y]) => [880 + Number(x), Number(y)] as const)}));
  assert.deepEqual(sizes.map(({size, color}) => [size, color]), [4.2, 3.2, 2.2].map((size) => [size, PALETTES['orange-teal'].shades[1]]));
  sizes.forEach(({size, points}, i) => {
    assert.ok(points.length >= 8, `${points.length} dots of ${size} px`);
    for (const [x, y] of points) {
      const out = Math.hypot(Math.min(x - face.x, face.x + face.width - x), face.y + face.height - y);
      assert.ok(out >= 32 * i - 0.1 && out < 32 * (i + 1) + 0.1, `a ${size} px dot ${out} px from its corner`);
      assert.ok(x < text.x - 2 || x > text.x + text.width + 2 || y > text.y + text.height + 2, `a dot in the text at ${x}, ${y}`);
      assert.ok(x > face.x + 2.5 && x < face.x + face.width - 2.5 && y < face.y + face.height - 2.5, `a dot on the contour at ${x}, ${y}`);
      assert.ok(points.some(([a, b]) => Math.abs(a - (1760 - x)) < 0.11 && b === y), `the other corner has no dot for ${x}, ${y}`);
    }
  });
});

test('break: the loose flower lands whole on the sideboard, with air between it and the mug', () => {
  // 62 px to the petals, 8 of cream edge and half a contour of 2.4.
  const bottom = 789 + 62 + 8 + 1.2;
  assert.ok(layers('break').over.includes(at(1530, 789, 0)));
  assert.ok(bottom <= EDGE && bottom > EDGE - 1, `${bottom}`);
  assert.ok(1735 - 64 - 3.5 - (1530 + 71.2) > 50);
});

test('ending: the sun is clear of the top of the screen, and its disc of the sideboard', () => {
  const {moving, front} = layers('ending');
  const [, top, sun] = /<circle cx="960" cy="(\d+)" r="(512)"/.exec(moving)!.map(Number), [, middle, disc] = /<circle cx="960" cy="(\d+)" r="(292)"/.exec(front)!.map(Number);
  assert.equal(top! - sun! - 4, 28);
  assert.equal(EDGE - (middle! + disc! + 4.5), 20);
});

test('ending: the sun stands behind the sideboard, its bands round the blank disc, a stack of sleeves by it', () => {
  const {back, moving, front, over} = layers('ending');
  inOrder(back, [at(188, 168, 0), 'r="104"']);
  inOrder(moving, [
    at(188, 168, 0), at(1637, 66, 6), '<circle cx="972" cy="558" r="520" fill="#33170C"', '<circle cx="960" cy="544" r="512" fill="#E2611F"', '<circle cx="960" cy="544" r="456" fill="#F1AE2B"',
    '<circle cx="960" cy="544" r="400" fill="#1E8C86"', '<circle cx="960" cy="544" r="344" fill="#A93A12"',
  ]);
  inOrder(front, [
    DISC, SPEAKER, 'M361 846h260', 'M377 822h240', 'M355 798h252', 'M385 774h226', 'M367 750h246', LAMP, VASE, SIDEBOARD,
  ]);
  inOrder(over, [at(486, 706, 0), at(1806, 566, 0), at(1660, 516, 14), at(1736, 646, 4)]);
});

test('the sideboard goes from side to side, with six doors 316 px apart and their handles by the outer edge', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const {front, over} = layers(name);
    assert.deepEqual([...front.matchAll(/<circle cx="(\d+)" cy="944" r="9"/g)].map(([, x]) => Number(x)), [48, 608, 680, 1240, 1312, 1872]);
    assert.deepEqual([...front.matchAll(/<path d="M(\d+) 916h272/g)].map(([, x]) => Number(x) - 10), [24, 340, 656, 972, 1288, 1604]);
    // One rainbow for each pair of doors, its middle on the gap between them.
    assert.deepEqual([...over.matchAll(/<circle cx="(\d+)" cy="1106" r="200" fill="(#\w+)"/g)].map(([, x, color]) => [Number(x), color]), [
      [316, '#E2611F'], [340, '#1E8C86'], [948, '#E2611F'], [972, '#1E8C86'], [1580, '#E2611F'], [1604, '#1E8C86'],
    ]);
    assert.equal(count(over, 'M34 916h272a10 10'), 2, 'the clip of a door and its contour');
    assert.equal(count(over, 'fill="none" stroke="#33170C" stroke-width="6"'), 6, 'each contour is over its rainbow');
  }
});

test('the loose flowers have a cream edge, 8 or 9 px wide, and one flat shadow down to the right', () => {
  for (const [name, radii] of [['waiting', [84, 98, 58]], ['break', [62]], ['ending', [60, 84, 98, 58]]] as const) {
    const {over} = layers(name);
    // The edge comes first in the body: a scallop in cream under the ring of the flower's own radius.
    const shadows = [...over.matchAll(/<g opacity="0\.45"><g transform="translate\(([\d.]+) ([\d.]+)\) rotate\(([\d.-]+)\) scale\(1\)"><path [^>]+><\/g><\/g><g transform="translate\(([\d.]+) ([\d.]+)\) rotate\(([\d.-]+)\) scale\(1\)"><path d="[^"]+" fill="#FBE6BE"/g)];
    assert.equal(shadows.length, radii.length, name);
    shadows.forEach((found, i) => {
      const [sx, sy, turn, x, y, angle] = found.slice(1).map(Number);
      near(sx! - x!, 0.06 * radii[i]!, 0.011);
      near(sy! - y!, 0.1 * radii[i]!, 0.011);
      assert.equal(turn, angle);
    });
  }
});

// ---- what moves

test('the cones rest where the loop starts and come out by 7% and 5% of their radius, 22 times', () => {
  const PEAK = (FRAMES / 22) * 0.12, radii = (frame: number) => [...layers('ending', frame).over.matchAll(/<circle cx="188" cy="(\d+)" r="([\d.]+)"/g)].map(([, y, r]) => [Number(y), Number(r)]);
  assert.deepEqual(radii(0), [[584, 25], [584, 9], [732, 40], [732, 14.4]]);
  assert.deepEqual(radii(PEAK), [[584, 28.5], [584, 11.5], [732, 45.6], [732, 18.4]]);
  assert.deepEqual(radii(PEAK + (21 * FRAMES) / 22), radii(PEAK));
  const out = Array.from({length: 7200}, (_, i) => readScene(SCREENS.waiting.scene(propsOf('waiting'), {frame: i / 10, frames: FRAMES, seconds: 12}), 'cone', 'dome')[0]!);
  assert.equal(out.filter((now, i) => now > out[(i || 7200) - 1]! && now >= out[(i + 1) % 7200]!).length, 22);
});

test('records make 6 turns, flowers one petal, rainbows one set of 4 colours, and start over on the same drawing', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const read = (frame: number) => [['record', 'angle'], ['flower', 'angle'], ['arcs', 'shift']].map(([type, key]) => readScene(scene(name, frame), type!, key!)[0]!);
    assert.deepEqual([0, 180, 360].map(read), [[0, 0, 0], [180, 11.25, 1], [0, 22.5, 2]]);
    assert.deepEqual([20, 100, 120].map((frame) => Math.round(read(frame)[0]!)), [60, 300, 0]);
    assert.deepEqual(layers(name, FRAMES), layers(name, 0));
    // Whole cycles at any length, down to the 0.4 s of the export checks.
    for (const [seconds, frames] of [[0.4, 24], [7, 420], [24, 1440]] as const) {
      const props = propsOf(name, {durationSeconds: seconds});
      assert.deepEqual(getSundayGrooveLayers(props, frames, frames), getSundayGrooveLayers(props, 0, frames), `${name}, ${seconds} s`);
    }
  }
  // The flowers of the bouquet turn in turns: right, left, right.
  inOrder(layers('waiting', 360).over, [at(1806, 566, 22.5), at(1660, 516, -8.5), at(1736, 646, 26.5)]);
  inOrder(layers('ending', 360).over, [at(486, 706, -22.5)]);
  inOrder(layers('break', 360).over, [at(1530, 789, 22.5)]);
  inOrder(layers('waiting', 60).moving, [at(214, 236, 0), 'rotate(190)', at(452, 150, 0), 'rotate(240)']);
});

test('the bands flow outwards while the outer edge stays', () => {
  const bands = (name: Name, layer: 'moving' | 'over', center: string, frame: number) =>
    [...layers(name, frame)[layer].matchAll(new RegExp(`<circle ${center} r="([\\d.]+)" fill="(#\\w+)"`, 'g'))].map(([, r, color]) => [Number(r), color]);
  for (const [name, layer, center, edge, band] of [
    ['ending', 'moving', 'cx="960" cy="544"', 512, 56], ['break', 'moving', 'cx="880" cy="930"', 470, 58], ['waiting', 'over', 'cx="340" cy="1106"', 200, 42],
  ] as const) {
    const start = bands(name, layer, center, 0), later = bands(name, layer, center, 45);
    assert.equal(start[0]![0], edge);
    assert.equal(later[0]![0], edge);
    // A quarter of a band later, the second one is a quarter of a band wider.
    assert.deepEqual(later[1], [edge - 0.75 * band, start[1]![1]], name);
    // A whole band later the second one has taken the edge.
    assert.equal(bands(name, layer, center, 180)[0]![1], start[1]![1]);
  }
});

test('the steam rises 3 waves in 12 s from a foot that stays in the coffee, behind the rim', () => {
  const threads = (frame: number) => [...layers('break', frame).moving.matchAll(/<path d="M([\d. L]+)" fill="none" stroke="#33170C" stroke-width="15"/g)]
    .map(([, d]) => d!.split('L').map((point) => point.split(' ').map(Number)));
  for (let frame = 0; frame < FRAMES; frame += 40) {
    const both = threads(frame);
    assert.deepEqual(both.map((points) => points[0]), [[1713, 756], [1755, 756]], `frame ${frame}`);
    assert.deepEqual(both.map((points) => [points.length, points.at(-1)![1]]), [[25, 628], [25, 628]]);
    for (const [i, middle] of [1713, 1755].entries()) assert.ok(both[i]!.every(([x]) => Math.abs(x! - middle) <= 9));
  }
  assert.deepEqual(threads(240), threads(0));
  assert.notDeepEqual(threads(120), threads(0));
  // The bend at 3/8 of the height is higher up a moment later.
  const top = (frame: number) => { const xs = threads(frame)[0]!.map(([x]) => x!); return xs.indexOf(Math.max(...xs)); };
  assert.ok(top(100) > top(60), `${top(60)} then ${top(100)}`);
});

// ---- the props

/** Tones of the bare wood, the same in every scheme, and the light on glass and records. */
const SAME = ['#FFFFFF', '#8C4A22', '#7E431F', '#A35D2E'];
test('every colour of every screen comes from the scheme', () => {
  const colors = (name: Name, scheme: string) => Object.values(layers(name, 100, {scheme})).map((svg) => svg.match(/#[0-9A-F]{6}\b/gi)!);
  const flat = (scheme: (typeof SCHEMES)[number]) => [PALETTES[scheme].ink, ...PALETTES[scheme].colors, ...PALETTES[scheme].shades];
  for (const name of SUNDAY_GROOVE_SCENES) {
    const first = colors(name, 'orange-teal');
    for (const scheme of ['green-mustard', 'tomato-pink'] as const) {
      const other = colors(name, scheme);
      first.forEach((layer, i) => {
        assert.equal(other[i]!.length, layer.length);
        layer.forEach((color, k) => {
          const role = flat('orange-teal').indexOf(color);
          if (role >= 0) assert.equal(other[i]![k], flat(scheme)[role], `${name} ${scheme}, layer ${i}, colour ${k}`);
          else assert.equal(other[i]![k] === color, SAME.includes(color), `${name} ${scheme}, layer ${i}, colour ${k}: ${color}`);
        });
      });
    }
  }
});

test('the wallpaper takes the pattern, and the furniture does not change with it', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    for (const scheme of SCHEMES) {
      const files = ['flowers', 'bands'].map((pattern) => JSON.parse(readFileSync(new URL(`../presets/groove-${pattern}-${scheme}.json`, import.meta.url), 'utf8')) as Record<string, unknown>);
      const walls = files.map(({pattern}) => wallpaperProps(propsOf(name, {scheme, pattern})));
      assert.deepEqual(walls.map(({pattern, colors, shades, backgroundColor}) => ({pattern, colors, shades, backgroundColor})),
        files.map(({pattern, colors, shades, backgroundColor}) => ({pattern, colors, shades, backgroundColor})), `${name} ${scheme}`);
      const [flowers, bands] = files.map(({pattern}) => getWallpaper(propsOf(name, {scheme, pattern}), 0, FRAMES).uniforms);
      assert.notDeepEqual(bands, flowers);
    }
    assert.deepEqual(layers(name, 0, {pattern: 'bands'}), layers(name, 0, {pattern: 'flowers'}));
  }
});

test('the presets are the three screens as approved: flowers, bands, flowers', () => {
  for (const [name, pattern] of [['waiting', 'flowers'], ['break', 'bands'], ['ending', 'flowers']] as const) {
    assert.deepEqual(JSON.parse(readFileSync(new URL(`../presets/sunday-groove-${name}.json`, import.meta.url), 'utf8')), {
      durationSeconds: 12, seed: 1, backgroundColor: '#33170C', scene: name, scheme: 'orange-teal', pattern,
    });
  }
});

// ---- the layers

test('the still layers are the same text on every frame, and what moves is under 150 KB', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const first = layers(name);
    for (const frame of [1, 37, 360, 719]) {
      const {back, moving, front, over} = layers(name, frame);
      assert.ok(back === first.back && front === first.front, `${name}, frame ${frame}`);
      assert.ok(moving !== first.moving && over !== first.over, `${name}, frame ${frame}`);
      assert.ok(Buffer.byteLength(moving + over) < 150_000, `${name}, frame ${frame}: ${Buffer.byteLength(moving + over)}`);
    }
  }
});

test('from the wall out: wallpaper, back, moving, front, over', () => {
  for (const name of SUNDAY_GROOVE_SCENES) {
    const props = propsOf(name), {back, moving, front, over} = layers(name, 7);
    const markup = renderToStaticMarkup(createElement(SundayGrooveLoopFrame, {props, frame: 7, durationInFrames: FRAMES}));
    inOrder(markup, ['<canvas', `>${back}</svg>`, `>${moving}</svg>`, `>${front}</svg>`, `>${over}</svg>`]);
    assert.equal(count(markup, '<svg '), 4);
    assert.equal(count(markup, 'will-change:transform'), 2, 'only the still layers keep a compositor layer');
    // One id, one clip: a repeated id takes the first outline of the page.
    const ids = [...markup.matchAll(/<clipPath id="([^"]+)"><path [^>]*d="([^"]+)"/g)];
    assert.equal(new Set(ids.map(([, id]) => id)).size, new Set(ids.map(([, id, d]) => id! + d)).size);
    assert.doesNotMatch(markup, /mix-blend-mode|<filter|<text|NaN|undefined/);
  }
});

test('the still layers are mounted once and the moving ones on every frame', () => {
  type Layer = ReactElement<{svg?: string}> & {type: {$$typeof?: symbol} | string};
  for (const scene of SUNDAY_GROOVE_SCENES) {
    const parts = (frame: number) =>       (SundayGrooveLoopFrame({props: propsOf(scene), frame, durationInFrames: FRAMES}) as ReactElement<{children: Layer[]}>).props.children;
    const a = parts(3), b = parts(4);
    assert.deepEqual(a.map(({key}) => key), ['wallpaper', 'back', 'moving 3', 'front', 'over 3']);
    assert.deepEqual(b.map(({key}) => key), ['wallpaper', 'back', 'moving 4', 'front', 'over 4']);
    // `back` and `front`: the same component on every frame, and one that skips a render with the same drawing.
    for (const i of [1, 3]) {
      assert.equal(a[i]!.type, b[i]!.type);
      assert.equal((a[i]!.type as {$$typeof?: symbol}).$$typeof, Symbol.for('react.memo'));
    }
  }
});

test('the wallpaper takes the seed of the screen', () => {
  const groove = grooveLoopSchema.parse({pattern: 'flowers', seed: 2});
  assert.deepEqual(getWallpaper(sundayGrooveLoopSchema.parse({seed: 2}), 137, 720).uniforms, getGrooveUniforms(groove, getGrooveScene(groove, 137, 720), 1920, 1080));
});

test('a longer loop runs more cycles at the same speed', () => {
  // One second in, a record has made half a turn, in 12 s and in 24 s.
  for (const [durationSeconds, frames] of [[12, 720], [24, 1440]] as const) {
    assert.deepEqual(readScene(getSundayGrooveScene(sundayGrooveLoopSchema.parse({durationSeconds}), 60, frames), 'record', 'angle'), [180]);
  }
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/sunday-groove-screens.json', import.meta.url));

test('the drawings are the approved ones', () => {
  const current: Record<string, string> = {};
  for (const name of SUNDAY_GROOVE_SCENES) {
    for (const scheme of SCHEMES) {
      for (const frame of scheme === 'orange-teal' ? [0, 100] : [0]) {
        for (const [layer, svg] of Object.entries(layers(name, frame, {scheme}))) {
          if (frame === 0 || layer === 'moving' || layer === 'over') current[`${name} ${scheme} ${layer} ${frame}`] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
        }
      }
    }
  }
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'tests/__snapshots__/sunday-groove-screens.json is missing');
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string>;
  assert.deepEqual(Object.keys(baseline), Object.keys(current));
  assert.deepEqual(Object.keys(current).filter((key) => baseline[key] !== current[key]), [], 'drawings that differ from tests/__snapshots__/sunday-groove-screens.json. '
    + 'If the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/sunday-groove-screens.test.ts');
});
