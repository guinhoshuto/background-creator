import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {penPalMapLoopSchema, penPalMapMarkup} from '../src/backgrounds/PenPalMapLoop';
import {PLACES, PLANE_SPOTS, ROUTE, SEA, mapMarkup, planeAt, type Place} from '../src/backgrounds/pen-pal/map';
import {SCREENS, TITLE_AREAS} from '../src/backgrounds/pen-pal/map-mail';
import {SEA_GROUPS, STAMP_PHASES, STILL, mapMotionAt} from '../src/backgrounds/pen-pal/map-motion';
import {poseAt} from '../src/backgrounds/pen-pal/pose';
import {C, STAMPS, defs, liveGrain, stamp, type StampName} from '../src/backgrounds/pen-pal/stamps';
import {TAU} from '../src/loop';

// The Pen Pal Post waiting screens (src/backgrounds/PenPalMapLoop.tsx): the approved maps, with a light motion.

const N = 720;
const names = Object.keys(STAMPS) as StampName[];
const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** The drawing without what the approved source writes differently: its <defs>, clip names and long decimals. */
const normal = (markup: string) => {
  const clips = new Map<string, string>();
  const body = markup.replace(/<defs>.*?<\/defs>/gs, '').replace(/\s+>/g, '>')
    .replace(/-?\d*\.\d{4,}/g, (value) => String(Number(Number(value).toFixed(3)) + 0))
    // Half a wave of the cancellation is 15.3333 px, which wavePath rounds up from an already rounded wave.
    .replaceAll('q15.334 ', 'q15.333 ');
  for (const [, id] of body.matchAll(/<clipPath id="([^"]+)"/g)) clips.set(id!, `clip-${clips.size}`);
  return body.replace(/(id="|clip-path="url\(#)([^")]+)/g, (_, lead: string, id: string) => lead + clips.get(id)!);
};

test('at rest every screen is the approved drawing without its text', () => {
  // Hashes of the approved source (screens.mjs, TE-01 to TE-03), minus its text and the flat sea the canvas paints.
  assert.deepEqual(Object.fromEntries(SCREENS.map((screen) => [screen, sha(normal(mapMarkup(screen, STILL)))])), {
    starting: 'c1ef2834a6be62f4', brb: '468347841ce8e985', ending: '5b61b8a61377d45f',
  });
  assert.equal(penPalMapLoopSchema.parse({}).backgroundColor, C.bg);
  assert.equal(penPalMapLoopSchema.parse({}).durationSeconds, 12);
  assert.equal(penPalMapLoopSchema.parse({}).screen, 'starting');
});

test('every filter, gradient and clip path a screen uses is there, once', () => {
  for (const screen of SCREENS) {
    const markup = mapMarkup(screen, STILL), ids = [...markup.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
    assert.equal(new Set(ids).size, ids.length, `${screen} repeats an id`);
    for (const [, id] of markup.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id!), `${screen} uses ${id}`);
    assert.ok(markup.startsWith(`<defs>${defs}</defs>`));
    assert.equal(markup.includes('id="ink"'), screen === 'starting', 'only the postmark needs the worn ink');
    // One live filter per grained part: what a frame costs.
    assert.ok(markup.match(/filter="url\(#grain/g)!.length <= 100, `${screen} has ${markup.match(/filter="url\(#grain/g)!.length} grains`);
    assert.doesNotMatch(markup, /mix-blend|animat|style=|<text|<image|NaN|undefined|Infinity/);
  }
  const clips = SCREENS.flatMap((screen) => [...mapMarkup(screen, STILL).matchAll(/<clipPath id="([^"]+)"/g)].map((match) => match[1]!));
  assert.equal(clips.length, 9 * 3 + 1, 'eight stamps and an envelope a screen, and the glued stamp');
  assert.equal(new Set(clips).size, clips.length, 'the three screens share a page');
});

test('the ink filter of the postmark is the approved one', () => {
  const filter = /<filter id="ink".*?<\/filter>/s.exec(mapMarkup('starting', STILL))![0];
  assert.equal(sha(filter), '0d1212119eec9107');
});

/** Everything that moves, as numbers. */
const moving = (t: number) => {
  const {plane, needle, sea} = mapMotionAt(t);
  return [needle, ...sea, ...SCREENS.flatMap((screen) => { const {x, y, heading} = planeAt(screen, plane); return [x, y, heading]; })];
};

test('the loop closes and keeps its speed across the seam', () => {
  for (const screen of SCREENS) {
    const props = {screen};
    assert.equal(penPalMapMarkup(props, N, N), penPalMapMarkup(props, 0, N));
    assert.notEqual(penPalMapMarkup(props, 1, N), penPalMapMarkup(props, 0, N));
  }
  const step = TAU / N, first = moving(0);
  moving(TAU).forEach((value, i) => assert.ok(Math.abs(value - first[i]!) < 2e-3, `${i} closes`));
  // The step into the seam and the one out of it, against how much two neighbouring steps differ anywhere.
  const [last, next] = [moving(TAU - step), moving(step)];
  first.forEach((value, i) => assert.ok(Math.abs((next[i]! - value) - (value - last[i]!)) < 0.012, `${i} keeps its speed`));
  for (let frame = 0; frame < N; frame++) {
    const a = moving(frame * step), b = moving((frame + 1) * step);
    a.forEach((value, i) => assert.ok(Math.abs(b[i]! - value) < 0.35, `${i} jumps at frame ${frame}`));
  }
});

const track = <T>(read: (t: number) => T) => Array.from({length: N}, (_, i) => read(i / N * TAU));
const near = (value: number, expected: number, off: number, what: string) => assert.ok(Math.abs(value - expected) <= off, `${what}: ${value}, not ${expected}`);

test('the motion is light, and goes both ways round the approved picture', () => {
  const motions = track(mapMotionAt), range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
  const along = range(motions.map(({plane}) => plane.along)), turn = range(motions.map(({plane}) => plane.turn)), needle = range(motions.map((motion) => motion.needle));
  near(along[0], -26, 0.01, 'plane back'); near(along[1], 26, 0.01, 'plane on');
  near(turn[0], -3, 0.01, 'plane tilt'); near(turn[1], 3, 0.01, 'plane tilt');
  assert.ok(needle[0] > -4 && needle[0] < -3 && needle[1] < 4 && needle[1] > 3, `needle ${needle}`);
  assert.equal(motions[0]!.sea.length, SEA_GROUPS);
  for (let group = 0; group < SEA_GROUPS; group++) {
    const sea = range(motions.map((motion) => motion.sea[group]!));
    near(sea[0], -8, 0.01, 'sea'); near(sea[1], 8, 0.01, 'sea');
  }
  const starts = motions[0]!.sea.map((value, group) => `${value.toFixed(2)} ${(motions[1]!.sea[group]! > value)}`);
  assert.equal(new Set(starts).size, SEA_GROUPS, 'no two groups of sea marks move together');
});

test('the plane follows the thread, by px measured on it', () => {
  for (const screen of SCREENS) {
    const home = planeAt(screen, {along: 0, turn: 0});
    for (const way of [-1, 1]) {
      // The length of the walk, summed over 26 steps of one px.
      let length = 0, from = home;
      for (let px = 1; px <= 26; px++) {
        const to = planeAt(screen, {along: way * px, turn: 0});
        length += Math.hypot(to.x - from.x, to.y - from.y);
        const heading = home.heading / 360 * TAU;
        assert.ok(way * ((to.x - from.x) * Math.cos(heading) + (to.y - from.y) * Math.sin(heading)) > 0.9, `${screen} goes the way it faces`);
        from = to;
      }
      near(length, 26, 0.05, `${screen} walks`);
    }
    near(planeAt(screen, {along: 0, turn: 3}).heading - home.heading, 3, 1e-9, 'turn');
    assert.equal(planeAt(screen, {along: 26, turn: 3}).mirrored, screen !== 'starting', 'flying left, it is mirrored, and stays so');
    const [under, plane, ...rest] = mapMarkup(screen, STILL).split(/<g transform="[^"]*scale\(1\.3 -?1\.3\)">/);
    assert.ok(under!.length > 1e5 && rest.length === 0, 'one plane');
    assert.deepEqual([plane!.match(/<g /g)!.length, plane!.match(/<\/g>/g)!.length, plane!.endsWith('</g>')], [1, 2, true], 'nothing is drawn over it');
  }
  assert.deepEqual(PLANE_SPOTS, {starting: {leg: 0, t: 0.3}, brb: {leg: 2, t: 0.7}, ending: {leg: 6, t: 0.6}});
});

/** The thread as points under half a px apart, read back from its path. */
const thread = (() => {
  const values = [...ROUTE.matchAll(/-?\d+/g)].map((match) => Number(match[0]));
  return Array.from({length: (values.length - 2) / 6}, (_, leg) => Array.from({length: 1500}, (_, i) => {
    const t = i / 1500, u = 1 - t, at = (axis: 0 | 1) => [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3].reduce((sum, share, point) => sum + share * values[leg * 6 + point * 2 + axis]!, 0);
    return [at(0), at(1)] as const;
  })).flat();
})();

test('the plane keeps its nose by the thread, and turns little', () => {
  for (const screen of SCREENS) {
    const astray = ({x, y, heading}: ReturnType<typeof planeAt>) => {
      const a = heading / 360 * TAU, noseX = x + 58 * 1.3 * Math.cos(a), noseY = y + 58 * 1.3 * Math.sin(a);
      return Math.min(...thread.map(([px, py]) => Math.hypot(px - noseX, py - noseY)));
    };
    const rest = astray(planeAt(screen, STILL.plane)), planes = Array.from({length: 48}, (_, i) => planeAt(screen, mapMotionAt(i / 48 * TAU).plane));
    planes.forEach((plane, i) => assert.ok(astray(plane) <= rest + 6, `${screen} at ${i}/48: the nose is ${astray(plane)} px off, ${rest} at rest`));
    const headings = planes.map(({heading}) => heading), whole = Math.max(...headings) - Math.min(...headings);
    assert.ok(whole > 6 && whole < 14.5, `${screen} turns ${whole}° in all`);
  }
});

type Point = readonly [number, number];
/** The corners of a turned box: `x0…y1` in its own units, before the scale. */
const corners = (x: number, y: number, degrees: number, scale: number, [x0, y0, x1, y1]: readonly [number, number, number, number]): Point[] => {
  const a = degrees / 360 * TAU;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([px, py]) => [x + scale * (px! * Math.cos(a) - py! * Math.sin(a)), y + scale * (px! * Math.sin(a) + py! * Math.cos(a))]);
};
/** Whether two convex shapes touch: no side of either separates them. */
const meet = (one: readonly Point[], other: readonly Point[]) => ![one, other].some((shape) => shape.some(([x, y], i) => {
  const [nextX, nextY] = shape[(i + 1) % shape.length]!, side = ([px, py]: Point) => (px - x) * (nextY - y) - (py - y) * (nextX - x);
  const inner = Math.sign(shape.reduce((sum, point) => sum + side(point), 0));
  return (shape === one ? other : one).every((point) => side(point) * inner <= 0);
}));

test('nothing that moves enters the title area, at 48 moments of the loop', () => {
  assert.ok(meet([[0, 0], [2, 0], [2, 2], [0, 2]], [[1, 1], [3, 1], [3, 3], [1, 3]]) && !meet([[0, 0], [2, 0], [2, 2], [0, 2]], [[3, 0], [4, 0], [4, 1]]));
  // A stamp moves inside its own paper, so the paper with its shadow stands for every gesture; the thread of
  // the yarn leaves its paper by less than the margin added here. The compass turns inside its disc.
  const reach = ([x, y, width, rotation]: Place, name: StampName) => {
    const {w, h} = STAMPS[name];
    return corners(x, y, rotation, width / w, [-w / 2 - 4, -h / 2 - 4, w / 2 + 24, h / 2 + 24]);
  };
  for (const screen of SCREENS) {
    const {x, y, width, height} = TITLE_AREAS[screen], title: Point[] = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
    for (const name of names) assert.ok(!meet(title, reach(PLACES[name], name)), `${screen}: ${name}`);
    assert.ok(!meet(title, corners(196, 916, 12, 1, [-108, -108, 118, 118])), `${screen}: compass`);
    for (let i = 0; i < 48; i++) {
      const {plane} = mapMotionAt(i / 48 * TAU), {x: px, y: py, heading} = planeAt(screen, plane);
      assert.ok(!meet(title, corners(px, py, heading, 1.3, [-62, -48, 68, 48])), `${screen}: plane at ${i}/48`);
    }
  }
});

test('the title area is free paper: under the postmark and the stamp, under the seal, above the pocket', () => {
  // The mail's own edges, from the approved numbers, with the ink around them.
  const {starting, brb, ending} = TITLE_AREAS;
  const glued = corners(1322, 446, 5, 118 / 440, [-220, -290, 232, 306]);
  assert.ok(starting.y > Math.max(...glued.map(([, y]) => y)), 'the glued stamp');
  assert.ok(starting.y > Math.max(...corners(1180, 428, -10, 1, [-243, -47, 47, 47]).map(([, y]) => y)), 'the postmark');
  assert.ok(brb.y > 548 + 1.12 * 51, 'the seal');
  for (const {x, y, width, height} of [starting, brb]) assert.ok(x >= 527 && x + width <= 1393 && y + height <= 733, 'inside the envelope\'s band');
  assert.ok(ending.y >= 332 && ending.x >= 584 && ending.x + ending.width <= 1336, 'on the sheet, under its rule');
  const pocket = (x: number) => 500 + (x - 500) / 424 * 140 - 3.5 * Math.hypot(1, 140 / 424);
  assert.ok(ending.y + ending.height <= pocket(ending.x), 'above the pocket');
  for (const {x, width} of [starting, brb, ending]) assert.equal(x + width / 2, 960, 'centred');
});

test('only the stamps, the plane, the needle and the sea move', () => {
  for (const screen of SCREENS) {
    const still = mapMarkup(screen, STILL), moment = mapMotionAt(1.1);
    // The eight stamps, from the first one's place to the first piece of the mail.
    const stampsOf = (markup: string) => markup.slice(markup.indexOf('<g transform="translate(600 938)'), markup.search(/<defs><filter id="ink"|<g transform="translate\(960 390\)|<g transform="translate\(12 16\) rotate\(0\) scale\(1\)"><path d="M500 500h920/));
    const cut = (markup: string) => markup.replace(stampsOf(markup), '').replace(/<g transform="[^"]*scale\(1\.3 -?1\.3\)">.*$/s, '');
    assert.equal(stampsOf(still).match(/<clipPath /g)!.length, 8, `${screen}: the eight stamps, and none of the mail`);
    const only = (part: Partial<typeof STILL>) => mapMarkup(screen, {...STILL, ...part});
    assert.equal(cut(only({poses: moment.poses, plane: moment.plane})), cut(still), 'the stamps and the plane leave the rest alone');
    assert.equal(only({needle: 2}).replace('<g transform="rotate(2 0 0)">', '').length, still.length + '</g>'.length, 'the needle is one group');
    // Eight points turn; the disc and the pin do not.
    const turned = /<g transform="rotate\(2 0 0\)">(.*?)<\/g><path d="M-11 0/s.exec(only({needle: 2}))![1]!;
    assert.equal(turned.match(/<g /g)!.length, 8);
    const slid = only({sea: [1, 2, 3, 4, 5]});
    assert.deepEqual([...slid.matchAll(/<g transform="translate\((\d) 0\)"><path d="M(-?\d+) (\d+)q11/g)].map((match) => match.slice(1).map(Number)),
      SEA.map(([x, y], i) => [i % 5 + 1, x - 22, y]), 'each sea mark goes with its group');
    assert.equal(slid.replace(/<g transform="translate\(\d 0\)">(<path [^>]*>)<\/g>/g, '$1'), still);
  }
});

test('every stamp plays its own gesture, each from its own place in the loop', () => {
  assert.equal(new Set(Object.values(STAMP_PHASES)).size, names.length);
  const spots = names.map((name) => STAMP_PHASES[name]).sort((a, b) => a - b);
  spots.forEach((spot, i) => assert.ok((i ? spot - spots[i - 1]! : spot + 1 - spots.at(-1)!) > 0.1, 'the starts are spread'));
  const {poses} = mapMotionAt(0.7), markup = mapMarkup('starting', mapMotionAt(0.7));
  for (const name of names) {
    assert.deepEqual(poses[name], poseAt(name, 0.7 + STAMP_PHASES[name] * TAU));
    assert.ok(markup.includes(stamp(name, {grain: liveGrain, pose: poses[name], id: `pen-pal-starting-${name}`})), name);
  }
  assert.ok(markup.includes(stamp('cactus', {grain: liveGrain, id: 'pen-pal-starting-glued'})), 'the glued stamp stands still');
});

test('the comet\'s sparks dim one at a time, each in its own third of a round', () => {
  for (let k = 0; k < 360; k++) {
    const round = (k + 0.5) / 360 * 2 % 1, {sparks} = poseAt('comet', (k + 0.5) / 360 * TAU);
    sparks.forEach((size, i) => assert.equal(size < 1, i === Math.floor(round * 3), `spark ${i} at ${round.toFixed(3)} of a round`));
  }
});

test('the gestures and the moving screens are the reviewed ones', () => {
  // An intended change of a gesture (pose.ts, stamps.ts) or of the motion brings new hashes with it.
  const moments = [0.13, 0.37].map((turns) => turns * TAU);
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, sha(moments.map((t) => stamp(name, {grain: liveGrain, pose: poseAt(name, t), id: 'x'})).join(''))])), {
    light: 'b98fd9d127b5e754', fruit: '140bcf5a45c510fa', yarn: 'f10514dae2f85e08', cactus: 'a26ca7bc7fbb6bb1',
    peak: '0a876f02f38f7bd0', radio: '72a8b50cf8bec45a', bloom: '46113d138a367832', comet: 'c11612c8136f1259',
  });
  assert.deepEqual(Object.fromEntries(SCREENS.map((screen) => [screen, sha(moments.map((t) => mapMarkup(screen, mapMotionAt(t))).join(''))])), {
    starting: '2b26d16e05ef4e96', brb: 'f64a44c418fa3405', ending: '0bc210db3bfcf94a',
  });
});

test('the composition draws a new svg every frame', () => {
  // Without the key Chrome keeps tiles of the frame before (README, Known pitfalls).
  assert.match(readFileSync(new URL('../src/backgrounds/PenPalMapLoop.tsx', import.meta.url), 'utf8'), /<svg\s+key=\{frame\}/);
});
