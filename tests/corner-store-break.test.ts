import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {cornerStoreLoopSchema} from '../src/backgrounds/CornerStoreLoop';
import {BREAK_CARD, BREAK_TEXT_AREA} from '../src/backgrounds/corner-store/break';
import {dim} from '../src/backgrounds/corner-store/lights-out';
import {getCornerStoreLayers, getCornerStoreScene} from '../src/backgrounds/corner-store/scene';
import {paintedOn} from './helpers/text-area';

/**
 * The break screen of the Corner Store background: rules with the approved numbers written out, and one hash
 * per layer in tests/__snapshots__/corner-store-break.json. An intended change of drawing regenerates it, and
 * its diff goes in the same commit:
 *   UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-break.test.ts
 */

/** The loop as sold: 12 s at 60 fps. */
const FRAMES = 720;
const propsOf = (seed = 41, durationSeconds = 12) => cornerStoreLoopSchema.parse({scene: 'break', seed, durationSeconds});
const layers = (frame = 0, seed?: number) => getCornerStoreLayers(propsOf(seed), frame, FRAMES);
const elements = (type: string, frame = 0, seed?: number) =>
  getCornerStoreScene(propsOf(seed), frame, FRAMES).filter((element) => element.type === type);
const levels = (type: string, frame: number) => elements(type, frame).map(({opacity}) => Number(opacity.toFixed(4)));
const near = (value: number, expected: number, error = 1e-3, message = '') =>
  assert.ok(Math.abs(value - expected) <= error, `${message} ${value} is not ${expected} ± ${error}`);
const count = (svg: string, part: string) => svg.split(part).length - 1;
const at = (svg: string, part: string) => {
  const index = svg.indexOf(part);
  assert.ok(index >= 0, `${part} is not drawn`);
  return index;
};
const ascending = (values: number[], message: string) => values.forEach((value, i) => assert.ok(i === 0 || value > values[i - 1]!, `${message}: ${values}`));

const STAGE_CLIP = 'M480 60L800 30L690 1080L480 1080zM1500 518L1874 518L1800 1080L1400 1080z';
const PANE = 'd="M1506 256h358', COOLER = 'd="M-14 64h508', SIGN = 'd="M1510 72h360', CARD = 'd="M636 232h770', CEILING = '<rect x="0" y="0" width="1920" height="34" fill="#1D37A6"/>';
const place = (x: number, y: number, angle: number, scale: number) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">`;
const CUP = place(1700, 1052, 3, 1.6), CUP_SHADOW = place(1734, 1064, 3, 1.6);
/** The room in the dark, and what the light shows of it. */
const rooms = (seed?: number) => {
  const {back} = layers(0, seed), cut = at(back, STAGE_CLIP);
  return {dark: back.slice(0, cut), lit: back.slice(cut, at(back, CEILING))};
};
const colors = (svg: string) => [...new Set(svg.match(/#[0-9A-F]{6}/gi))].sort();

test('the light has the approved hard edges: the cooler throws a wedge, the window a shaft', () => {
  const {back} = layers();
  // The room and the products on the counter are cut by the same two.
  assert.equal(count(back, `<path d="${STAGE_CLIP}"/></clipPath>`), 2);
  const {dark, lit} = rooms();
  assert.ok(colors(lit).includes('#FFC631') && colors(lit).includes('#E4391B'));
  assert.ok(dark.startsWith('<rect x="0" y="0" width="1920" height="1080" fill="#DB930D"/>'));
  assert.ok(lit.includes('<rect x="0" y="0" width="1920" height="1080" fill="#FFC631"/>'));
});

test('with the lights out a drawing has two ambers and two blues, and their dots', () => {
  assert.deepEqual(colors(rooms().dark), ['#122475', '#1A2F92', '#1D37A6', '#BF7806', '#DB930D', '#E4A21F', '#EFB02C']);
  for (const [lit, dark] of [
    ['#FFC631', '#DB930D'], ['#FFDC78', '#E4A21F'], ['#E09E12', '#BF7806'], ['#FFF4D9', '#EFB02C'], ['#F1DDAE', '#DB930D'], ['#CFE3F2', '#EFB02C'],
    ['#E4391B', '#1D37A6'], ['#3E9B4A', '#1D37A6'], ['#FF8A1E', '#1D37A6'], ['#F0634A', '#1D37A6'], ['#1D37A6', '#122475'], ['#122475', '#122475'],
    ['#B5260D', '#1A2F92'], ['#EE9A0C', '#BF7806'], ['#F1CB88', '#DB930D'], ['#2338A0', '#122475'],
  ]) assert.equal(dim(`fill="${lit}"`), `fill="${dark}"`);
  assert.throws(() => dim('fill="#ABCDEF"'), /no lights-out colour for #ABCDEF/);
});

test('the pieces are where they were approved, each over what it covers', () => {
  const {back, front} = layers();
  // Ceiling, sign, window, cooler, the counter before it, the products on the counter.
  const onigiri = place(622, 1058, -4, 1.15);
  ascending([CEILING, SIGN, PANE, COOLER, '<rect x="-10" y="962" width="530" height="120" fill="#1D37A6"/>', onigiri].map((part) => at(back, part)), 'the back');
  // Off: a dark face, with an amber rim.
  assert.ok(back.includes(`<path ${SIGN}a20 20 0 0 1 20 20v84a20 20 0 0 1 -20 20h-360a20 20 0 0 1 -20 -20v-84a20 20 0 0 1 20 -20z" fill="#EFB02C" stroke="#122475" stroke-width="8"`));
  assert.ok(back.includes('<path d="M1536 96h360'), 'the shadow of the sign, 26 px right and 24 down');
  assert.ok(back.includes('<path d="M1560 40v40"') && back.includes('<path d="M1820 40v40"'), 'the two arms of the sign');
  assert.ok(back.includes('<path d="M1540 290h358'), 'the shadow of the window, 34 px right and down');
  assert.ok(back.includes('<circle cx="1790" cy="348" r="54" fill="#FFF4D9"') && back.includes('<circle cx="1814" cy="332" r="47" fill="#122475"'), 'the moon');
  // The cooler goes on behind the counter; its glass, its handle and its highlight.
  assert.ok(back.includes(`<path ${COOLER}a20 20 0 0 1 20 20v920`));
  assert.ok(back.includes('<path d="M20 176h424a10 10 0 0 1 10 10v750') && back.includes('<path d="M470 453.2h0') && back.includes('M232 176L391.84 176'));
  for (const placed of [place(1276, 1056, 2, 1.2), onigiri, place(880, 1058, -2, 1.1), place(1302, 1064, 2, 1.2), place(648, 1066, -4, 1.15), place(906, 1066, -2, 1.1)]) {
    assert.equal(count(back, placed), 2, `${placed}: once in the dark and once in the light`);
  }
  // The card, its shadow, its two cords; then the cup, in front of all.
  const shadow = at(front, 'fill="#BF7806" stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round" transform="translate(52 40)"');
  ascending([shadow, at(front, 'fill="#FFF4D9" stroke="#1D37A6" stroke-width="9"'), at(front, '<path d="M716 34V252"'), at(front, '<path d="M1326 34V252"'), at(front, CUP_SHADOW), at(front, CUP)], 'the front');
  assert.equal(count(front, CARD), 4);
  assert.deepEqual(BREAK_CARD, {left: 606, top: 232, right: 1436, bottom: 806});
});

test('the cup falls into the dark past one hard edge', () => {
  const {front} = layers(), edge = at(front, '<path d="M1782 500L1930 500L1930 1080L1722 1080z"/></clipPath>');
  assert.equal(count(front, CUP), 2);
  assert.ok(front.indexOf(CUP) < edge && front.lastIndexOf(CUP) > edge);
  assert.deepEqual(colors(front.slice(front.indexOf(CUP_SHADOW), front.indexOf(CUP))), ['#122475']);
  assert.ok(colors(front.slice(front.indexOf(CUP), edge)).includes('#E4391B'));
  assert.deepEqual(colors(front.slice(edge)), ['#122475', '#1A2F92', '#1D37A6', '#DB930D', '#EFB02C']);
});

type Point = [x: number, y: number];
/** The two threads of steam, foot first. */
const steam = (frame: number): Point[][] => [...layers(frame).moving.matchAll(/<path d="([^"]+)" fill="none" stroke="#1D37A6" stroke-width="25.2"/g)]
  .map(([, d]) => [...d!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]): Point => [Number(x), Number(y)]));
const tips = (frame: number) => steam(frame).map((thread) => thread.at(-1)![0]);

test('at frame 0 the first thread of steam is the approved curl', () => {
  const [thread] = steam(0);
  assert.equal(thread!.length, 65);
  // The approved line, which the code rounds off a little where its two halves meet.
  for (const [i, x, y] of [[8, 1630.19, 608.75], [16, 1637.05, 577.5], [24, 1648.11, 546.25], [32, 1647.09, 515], [40, 1634.16, 483.75], [48, 1635.35, 452.5], [56, 1644.23, 421.25]] as const) {
    near(thread![i]![0], x, 1, `point ${i}, x`);
    near(thread![i]![1], y, 0.01, `point ${i}, y`);
  }
  assert.deepEqual([thread![0], thread!.at(-1)], [[1640, 640], [1644, 390]], 'its two ends are exact');
  near(steam(0)[1]!.at(-1)![1], 640 - 216, 0.01, 'the second is lower,');
  // Blue contour under a cream core, the same line.
  const drawn = [...layers(0).moving.matchAll(/<path d="(M[^"]+)" fill="none" stroke="(#\w+)" stroke-width="([\d.]+)"/g)].map(([, d, color, width]) => [d, color, width]);
  assert.deepEqual(drawn.map(([, color, width]) => [color, width]), [['#1D37A6', '25.2'], ['#FFF4D9', '11.9'], ['#1D37A6', '25.2'], ['#FFF4D9', '11.9']]);
  assert.equal(drawn[0]![0], drawn[1]![0]);
});

test('the steam bends without a corner all the way through its wave', () => {
  for (let frame = 0; frame < 240; frame += 3) {
    steam(frame).forEach((thread, k) => thread.slice(1, -1).forEach(([x, y], i) => {
      const [x0, y0] = thread[i]!, [x1, y1] = thread[i + 2]!, message = `frame ${frame}, thread ${k}, point ${i + 1}`;
      const turn = Math.abs(Math.atan2(x1 - x, y - y1) - Math.atan2(x - x0, y0 - y)), step = (Math.hypot(x - x0, y - y0) + Math.hypot(x1 - x, y1 - y)) / 2;
      assert.ok(turn < Math.PI / 18, `${message}: turns ${(turn * 180) / Math.PI} degrees in one step`);
      // Half the contour is 12.6 px: a bend tighter than that is a corner.
      assert.ok(step > 20 * turn, `${message}: a bend of ${step / turn} px`);
    }));
  }
});

test('the steam and the stars keep their 4 s in a longer loop', () => {
  // Before the first window of the town goes off, 1.8 s into the short loop, nothing else moves.
  for (const frame of [40, 60, 100]) {
    assert.equal(getCornerStoreLayers(propsOf(41, 24), frame, 1440).moving, getCornerStoreLayers(propsOf(41, 12), frame, 720).moving, `frame ${frame}`);
  }
});

test('the steam rises in waves of 4 s, the second thread half a wave behind the first', () => {
  // The tips, second by second: a wave that went down would put the first at 1630.75 after one second.
  for (const [frame, first, second] of [[0, 1644, 1709.81], [60, 1639.06, 1714.75], [120, 1625.81, 1728], [180, 1630.75, 1723.06], [240, 1644, 1709.81]] as const) {
    near(tips(frame)[0]!, first, 0.02, `frame ${frame}, first`);
    near(tips(frame)[1]!, second, 0.02, `frame ${frame}, second`);
  }
  // Half way up, where one thread bends left the other bends right.
  const bend = (frame: number) => steam(frame).map((thread) => thread[32]![0]);
  const [one, other] = [bend(60), bend(180)];
  near(one[0]! - other[0]!, other[1]! - one[1]!, 0.02, 'the two move against each other,');
  assert.ok(Math.abs(one[0]! - other[0]!) > 15);
});

test('the foot of each thread stays on the lid', () => {
  const feet = [1640, 1724], still = steam(0);
  for (let frame = 0; frame < FRAMES; frame += 30) {
    steam(frame).forEach((thread, k) => {
      assert.deepEqual(thread[0], [feet[k], 640]);
      thread.forEach(([x, y], i) => {
        // The lid hides a thread up to about y 596.
        if (y > 596) assert.ok(Math.abs(x - still[k]![i]![0]) < 4, `frame ${frame}: the thread slides ${x - still[k]![i]![0]} px on the lid`);
        assert.equal(y, still[k]![i]![1]);
      });
    });
  }
});

test('the stars twinkle one after the other and never go out', () => {
  assert.deepEqual(levels('star', 0), [1, 0.8125, 0.4375, 0.25, 0.4375, 0.8125]);
  // A sixth of 4 s later it is the next one's turn.
  assert.deepEqual(levels('star', 40), [0.8125, 1, 0.8125, 0.4375, 0.25, 0.4375]);
  assert.deepEqual(levels('star', 240), levels('star', 0));
  for (let frame = 0; frame < 240; frame += 5) levels('star', frame).forEach((level) => assert.ok(level >= 0.25 && level <= 1));
  const drawn = [...layers(40).moving.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="([\d.]+)" fill="#FFC631" opacity="([\d.]+)"/g)].map((match) => match.slice(1).map(Number));
  assert.deepEqual(drawn, [
    [1540, 316, 5, 0.8125], [1592, 376, 3.5, 1], [1646, 296, 4, 0.8125], [1830, 306, 4, 0.4375], [1648, 406, 4, 0.25], [1734, 290, 3, 0.4375],
  ]);
});

test('two windows of the town go off and on again, at different times', () => {
  for (const [frame, expected] of [
    [0, [1, 1]], [108, [1, 1]], [126, [0.5, 1]], [144, [0, 1]], [252, [0, 1]], [270, [0, 0.5]], [288, [0, 0]], [396, [0, 0]], [414, [0.5, 0]], [432, [1, 0]],
    [576, [1, 0]], [594, [1, 0.5]], [612, [1, 1]], [719, [1, 1]],
  ] as const) assert.deepEqual(levels('home', frame), expected, `frame ${frame}`);
  const rects = ['<rect x="1594" y="438" width="13" height="15" fill="#FFC631"/>', '<rect x="1826" y="472" width="13" height="15" fill="#FFC631"/>'];
  const {back, moving} = layers(270);
  rects.forEach((home, i) => {
    assert.ok(moving.includes(`<g opacity="${[0, 0.5][i]}">${home}</g>`));
    assert.ok(!back.includes(home), 'it would never go off');
  });
  // The other six never move.
  assert.equal(count(back, 'width="13" height="15" fill="#FFC631"/>'), 6);
});

test('no window of the town is lit where the steam always covers part of it', () => {
  const homes = [...layers().back.matchAll(/<rect x="(\d+)" y="(\d+)" width="13" height="15" fill="#FFC631"\/>/g)].map(([, x, y]) => ({x: Number(x), y: Number(y), width: 13, height: 15}));
  assert.equal(homes.length, 6);
  const threads = Array.from({length: 24}, (_, i) => layers(i * 10).moving).map((moving) => moving.slice(at(moving, '<path d="M1640.00 640.00')));
  for (const home of homes) assert.ok(threads.some((svg) => paintedOn(home, svg).length === 0), `the window at ${home.x} ${home.y} is always cut`);
});

/** The veil over the cooler's light: its opacity, 0 where it is not drawn. */
const VEIL = /<path d="(M20 176[^"]+)" fill="#122475" stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round" opacity="([\d.]+)"\/>/;
const veil = (frame: number, seconds = 12, frames = FRAMES) => Number(VEIL.exec(getCornerStoreLayers(propsOf(41, seconds), frame, frames).moving)?.[2] ?? 0);

test('the light of the cooler fails once a loop, for half a second, in two dips', () => {
  const run = Array.from({length: FRAMES}, (_, frame) => veil(frame)), on = run.flatMap((level, frame) => (level ? [frame] : []));
  assert.equal(on[0], 476);
  assert.ok(on.at(-1)! >= 503 && on.at(-1)! <= 505, `ends at ${on.at(-1)}`);
  assert.ok(on.length < 36, `${on.length} frames: 0.6 s or more`);
  const dips = run.flatMap((level, frame) => (level > 0 && level > run[frame - 1]! && level >= run[frame + 1]! ? [frame] : []));
  assert.deepEqual(dips, [479, 495]);
  near(run[479]!, 0.21, 0.01, 'the first dip,');
  near(run[495]!, 0.3, 0.01, 'the second, the deepest,');
  // Between the two the light is back.
  assert.ok(run.slice(485, 491).includes(0));
  assert.ok(!layers(0).moving.includes('#122475') && elements('veil', 0)[0]!.opacity === 0, 'no veil at frame 0');
  // As short in a loop twice as long.
  assert.ok(Array.from({length: 1440}, (_, frame) => veil(frame, 24, 1440)).filter(Boolean).length <= 30);
  // In a loop shorter than itself it still ends before the seam, instead of jumping back on frame 0.
  assert.ok(Array.from({length: 24}, (_, frame) => veil(frame, 0.4, 24)).some((level) => level > 0.1));
  assert.ok(veil(23, 0.4, 24) < 0.01, `${veil(23, 0.4, 24)} on the last frame of 0.4 s`);
});

/** Lightness (CIE L*) of a colour, under a veil of another. */
const lightness = (color: string, over = color, opacity = 0) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = (parseInt(color.slice(i, i + 2), 16) * (1 - opacity) + parseInt(over.slice(i, i + 2), 16) * opacity) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 116 * Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b) - 16;
};

test('at its darkest the light of the cooler is about as dark as the room, not darker', () => {
  const darkest = Math.max(...Array.from({length: 40}, (_, i) => veil(470 + i)));
  // The wall, then what is cream: lit under the veil, against the same with the lights out.
  for (const [lit, dark] of [['#FFC631', '#DB930D'], ['#FFF4D9', '#EFB02C']] as const) {
    const under = lightness(lit, '#122475', darkest), room = lightness(dark);
    assert.ok(under > room - 5, `${lit} falls to L* ${under}, and the dark room is at ${room}`);
  }
});

test('the veil covers the glass, the wedge of light and the counter in front of the cooler, and nothing else', () => {
  const [, d] = VEIL.exec(layers(494).moving)!;
  const glass = 'M20 176h424a10 10 0 0 1 10 10v750a10 10 0 0 1 -10 10h-424a10 10 0 0 1 -10 -10v-750a10 10 0 0 1 10 -10z';
  assert.ok(d!.startsWith(glass));
  const wedge = d!.slice(glass.length);
  const corners = [...wedge.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(Number(x).toFixed(1)), Number(Number(y).toFixed(1))]);
  // From where the wedge begins, along the ceiling, down its far edge, and back up the cooler's side.
  assert.deepEqual(corners, [[480, 60], [672, 42], [798.7, 42], [690, 1080], [0, 1080], [0, 962], [518, 962], [518, 84]]);
  // Around the outside of the cooler's round corner: cut straight, the wall beside it would stay lit.
  assert.ok(wedge.endsWith('L518 84A24 24 0 0 0 494 60z'), wedge);
});

test('the steam is over the window and the veil, behind the cup; the card is over all that moves but the cup', () => {
  const {back, moving, front} = layers(494);
  ascending([at(moving, '<circle'), at(moving, '<g opacity'), at(moving, 'fill="#122475"'), at(moving, 'stroke-width="25.2"')], 'what moves');
  assert.ok(back.includes(PANE) && !moving.includes(PANE) && front.includes(CUP) && !back.includes(CUP) && front.includes(CARD));
  // Light enough to be drawn again on each frame: no dots, no clip, nothing from the shelves.
  assert.doesNotMatch(moving, /h\.01|clip|<g transform/);
  assert.ok(moving.length < 6000, `${moving.length} characters`);
});

test('nothing is drawn on the text area, on any frame', () => {
  assert.deepEqual(BREAK_TEXT_AREA, {x: 646, y: 266, width: 750, height: 506});
  const read = (svg: string) => paintedOn(BREAK_TEXT_AREA, svg);
  // The reader sees what does paint there: the card, a line across it, a dot at its edge, a rect turned into it.
  assert.equal(read('<path d="M0 500H1920" fill="none" stroke="#000000" stroke-width="1"/>').length, 1);
  assert.equal(read('<path d="M1397 300h.01" fill="none" stroke="#000000" stroke-width="3"/>').length, 1);
  assert.equal(read('<g transform="translate(640 200) rotate(45)"><rect x="0" y="0" width="200" height="10" fill="#000000"/></g>').length, 1);
  assert.equal(read('<path d="M0 262H1920" fill="none" stroke="#000000" stroke-width="7"/>').length, 0);
  // The card is opaque and over the back and what moves: only what is drawn after its paper, the cup too, can reach the area.
  const {front} = layers(), paper = /<path d="M636 232h770[^"]+" fill="#FFF4D9" stroke="#1D37A6" stroke-width="9"[^>]*\/>/.exec(front)!, end = paper.index + paper[0].length;
  assert.equal(read(front.slice(paper.index, end)).length, 1);
  const over = front.slice(end);
  assert.ok(over.includes(CUP) && over.includes(CUP_SHADOW) && count(over, 'h.01') > 1000);
  assert.deepEqual(read(over), []);
  for (let i = 0; i < 24; i++) assert.ok(layers(i * 30 + 7).front === front, `frame ${i * 30 + 7} has another front`);
});

/** Middles of the products that stand on a shelf at `y`, left to right. */
const standing = (svg: string, y: number) => [...svg.matchAll(/<g transform="translate\((-?[\d.]+) (\d+)\) rotate\(-?[\d.]+\) scale\((?:0\.[5-9]\d*|1\.0\d*)\)">/g)]
  .filter(([, , at]) => Number(at) === y).map(([, x]) => Number(x)).sort((a, b) => a - b);

test('a product is left out only where the card hides it, or where no light reaches', () => {
  for (const seed of [41, ...Array.from({length: 24}, (_, i) => i)]) {
    const {dark, lit} = rooms(seed);
    const gap = (svg: string, y: number, from: number, to: number) => {
      const row = standing(svg, y), before = row.filter((x) => x < 1021).at(-1)!, after = row.find((x) => x > 1021)!;
      // Half the widest product and the widest gap past the edge.
      assert.ok(before >= from - 76 && after <= to + 76, `seed ${seed}, shelf ${y}: nothing from x ${before} to ${after}`);
    };
    for (const y of [452, 672]) {
      gap(dark, y, 626, 1416);
      assert.ok(standing(dark, y).every((x) => x < 700 || x > 1340), 'a hidden product is drawn');
    }
    for (const y of [232, 892]) {
      gap(lit, y, 830, 1370);
      standing(dark, y).forEach((x, i, row) => assert.ok(i === 0 || x - row[i - 1]! < 150, `seed ${seed}, shelf ${y}: a hole before x ${x}`));
    }
  }
});

test('the seed shuffles the shelves and their tags, and nothing else', () => {
  const a = layers(0, 5), b = layers(0, 6), names = (svg: string) => svg.replaceAll(/cs-corner-store-\w+-\d+-\d+/g, 'id');
  assert.notEqual(a.back, b.back);
  assert.notDeepEqual(elements('tag', 0, 5).map(({x}) => x), elements('tag', 0, 6).map(({x}) => x));
  assert.equal(names(a.front), names(b.front));
  // The sign, the window, the cooler and its stock.
  const pieces = (svg: string) => names(svg.slice(at(svg, CEILING)));
  assert.equal(pieces(a.back), pieces(b.back));
  assert.equal(layers(0, 5).back, a.back, 'the same seed gives the same shop');
  // Every tag of the scene is on the drawing, in the dark and in the light.
  const {dark, lit} = rooms(5);
  assert.deepEqual([...new Set(elements('tag', 0, 5).map(({y}) => y))], [235, 455, 675, 895]);
  for (const {x, y} of elements('tag', 0, 5)) for (const room of [dark, lit]) assert.ok(room.includes(`<path d="M${Number(x) - 28} ${y}h56v28h-56z"`), `tag at ${x} ${y}`);
});

test('the still layers are the same text on every frame', () => {
  const first = layers(0);
  for (const frame of [1, 200, 494, 719]) {
    const now = layers(frame);
    assert.ok(now.back === first.back && now.front === first.front, `frame ${frame}`);
    assert.notEqual(now.moving, first.moving);
  }
});

test('no text, blend, filter or image; clip ids are unique and all of them exist', () => {
  const {back, moving, front} = layers(494), svg = back + moving + front;
  assert.doesNotMatch(svg, /<text|mix-blend|filter|<image|NaN|undefined|Infinity/);
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id!), known = new Set(ids);
  assert.equal(known.size, ids.length);
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(known.has(id!), id);
});

test('frame N is frame 0 again, drawn the same', () => {
  for (const seconds of [0.4, 7.3, 12]) {
    const props = propsOf(41, seconds), frames = Math.round(seconds * 60);
    assert.equal(getCornerStoreLayers(props, frames, frames).moving, getCornerStoreLayers(props, 0, frames).moving, `${seconds} s`);
    assert.notEqual(getCornerStoreLayers(props, frames - 1, frames).moving, getCornerStoreLayers(props, 0, frames).moving);
  }
});

const BASELINE_FILE = fileURLToPath(new URL('__snapshots__/corner-store-break.json', import.meta.url));

test('the drawings are the approved ones', () => {
  const current: Record<string, string> = {};
  for (const frame of [0, 100, 494]) {
    for (const [layer, svg] of Object.entries(layers(frame))) {
      if (frame === 0 || layer === 'moving') current[`${layer} ${frame}`] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
    }
  }
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
    return;
  }
  assert.ok(existsSync(BASELINE_FILE), 'tests/__snapshots__/corner-store-break.json is missing');
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, string>;
  assert.deepEqual(Object.keys(baseline), Object.keys(current));
  assert.deepEqual(Object.keys(current).filter((name) => baseline[name] !== current[name]), [], 'drawings that differ from tests/__snapshots__/corner-store-break.json. '
    + 'If the change is intended: UPDATE_SNAPSHOTS=1 npx tsx --test tests/corner-store-break.test.ts');
});
