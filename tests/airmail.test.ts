import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {STAMPS, defs, liveGrain, shadow, stamp} from '../src/backgrounds/pen-pal/stamps';
import {
  AirmailLoop, MIN_WRITING, SHEET_REACH, airmailLoopSchema, airmailMarkup, getAirmail, getAirmailLayout, getStampFrame, stampFrameLoopSchema, stampFrameMarkup,
} from '../src/overlays/post';
import {canvasOf, getSize, sizeProps, sizesForKind} from '../src/sizes';
import {GRID_REACH, STREAM_LAYOUT_16X9} from '../src/stream-grid';

// The Pen Pal Post letter (src/overlays/post/airmail.ts): the port of the approved scene PP-01, measured on
// the drawn paths, not on the constants that made them.

const INK = '#123B52', PAPER = '#FBF7EE', DARK = '#092C2E', CORAL = '#F2674A', SEA = '#2E86B5', BRICK = '#C9432F', BLUSH = '#FA9A7C', FOLD = '#EFE6D3';
const sizes = sizesForKind('chat');
const propsOf = (id: string, extra: object = {}) => airmailLoopSchema.parse({...sizeProps(getSize(id)), ...extra});

type Point = readonly [number, number];
type Bounds = {left: number; top: number; right: number; bottom: number};
/** The points of a path, one list per subpath: curves sampled, arcs by their ends (a half circle keeps its width, a hole of a stamp bites inward). */
const trace = (d: string): Point[][] => {
  const parts: Point[][] = [];
  let x = 0, y = 0;
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = (rest!.match(/-?\d*\.?\d+/g) ?? []).map(Number), low = command === command!.toLowerCase(), kind = command!.toLowerCase();
    const size = ({m: 2, l: 2, h: 1, v: 1, q: 4, c: 6, a: 7, z: 0} as Record<string, number>)[kind];
    assert.ok(size !== undefined, `the test does not read "${command}"`);
    if (kind === 'z') { [x, y] = parts.at(-1)![0]!; continue; }
    for (let k = 0; k < n.length; k += size) {
      const a = n.slice(k, k + size), ox = low ? x : 0, oy = low ? y : 0;
      const end: Point = kind === 'h' ? [ox + a[0]!, y] : kind === 'v' ? [x, oy + a[0]!] : [ox + a.at(-2)!, oy + a.at(-1)!];
      if (kind === 'm' && k === 0) parts.push([end]);
      else if (kind === 'c' || kind === 'q') {
        const poles: Point[] = [[x, y]]; for (let i = 0; i < size; i += 2) poles.push([ox + a[i]!, oy + a[i + 1]!]);
        for (let i = 1; i <= 40; i++) { let q = poles; while (q.length > 1) q = q.slice(1).map(([bx, by], j) => [q[j]![0] + (bx - q[j]![0]) * i / 40, q[j]![1] + (by - q[j]![1]) * i / 40] as const); parts.at(-1)!.push(q[0]!); }
      } else parts.at(-1)!.push(end);
      [x, y] = end;
    }
  }
  return parts;
};

type Group = {x: number; y: number; rotation: number; scale: number; clip: string | undefined};
type Drawn = {d: string; fill: string; stroke: string; width: number; group: Group; parts: Point[][]};
/** Every painted path, in canvas px, with its groups' moves, turns and scales applied. */
const drawn = (markup: string): Drawn[] => {
  const out: Drawn[] = [], stack: Group[] = [{x: 0, y: 0, rotation: 0, scale: 1, clip: undefined}];
  const place = ({x, y, rotation, scale}: Group, [px, py]: Point): Point => {
    const a = rotation * Math.PI / 180, cos = Math.cos(a) * scale, sin = Math.sin(a) * scale;
    return [x + px * cos - py * sin, y + px * sin + py * cos];
  };
  for (const [tag] of markup.replace(/<defs>.*?<\/defs>/gs, '').replace(/<clipPath.*?<\/clipPath>/gs, '').matchAll(/<\/?g[^>]*>|<path[^>]*>/g)) {
    const top = stack.at(-1)!, read = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    if (tag === '</g>') { stack.pop(); continue; }
    if (tag.startsWith('<g')) {
      const move = /translate\((\S+) (\S+)\)/.exec(tag), turn = Number(/rotate\((\S+)\)/.exec(tag)?.[1] ?? 0), scale = Number(/scale\((\S+)\)/.exec(tag)?.[1] ?? 1);
      const [x, y] = move ? place(top, [Number(move[1]), Number(move[2])]) : [top.x, top.y];
      stack.push({x, y, rotation: top.rotation + turn, scale: top.scale * scale, clip: read('clip-path') ?? top.clip});
      continue;
    }
    const stroke = read('stroke')!, d = read('d')!;
    out.push({d, fill: read('fill')!, stroke, width: stroke === 'none' ? 0 : Number(read('stroke-width')) * top.scale, group: top, parts: trace(d).map((part) => part.map((point) => place(top, point)))});
  }
  assert.equal(stack.length, 1);
  return out;
};
const boundsOf = (items: Pick<Drawn, 'parts' | 'width'>[]): Bounds => {
  const all = items.flatMap(({parts, width}) => parts.flat().map(([x, y]) => ({x, y, half: width / 2})));
  return {
    left: Math.min(...all.map((p) => p.x - p.half)), top: Math.min(...all.map((p) => p.y - p.half)),
    right: Math.max(...all.map((p) => p.x + p.half)), bottom: Math.max(...all.map((p) => p.y + p.half)),
  };
};
const near = (value: number, expected: number, message: string, slack = 0.01) => assert.ok(Math.abs(value - expected) <= slack, `${message}: ${value}, expected ${expected}`);
const edges = ({left, top, right, bottom}: Bounds) => [left, top, right, bottom].map((value) => Number(value.toFixed(3)));
const bare = (item: Drawn) => boundsOf([{...item, width: 0}]);
const paint = ({fill, stroke, width}: Drawn) => [fill, stroke, Number(width.toFixed(3))];
const sha = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

/** The letter's paths by name; the seal's four and the stamp's own come with the extras. */
const pieces = (props: ReturnType<typeof propsOf>) => {
  const all = drawn(airmailMarkup(props)), [cast, sheet, sea, coral, outer, writing, folds, ...rest] = all;
  const seal = rest.slice(0, 4), corner = rest.slice(4);
  return {all, cast: cast!, sheet: sheet!, sea: sea!, coral: coral!, outer: outer!, writing: writing!, folds: folds!, seal, corner, thread: corner.filter(({d}) => d.startsWith('M322 176'))};
};
/** The scene's coordinates of a letter drawn at the grid's place. */
const onGrid = (bleed: number, item: Drawn): Drawn => {
  const {box} = STREAM_LAYOUT_16X9.chat, dx = box.x - bleed, dy = box.y - bleed;
  return {...item, group: {...item.group, x: item.group.x + dx, y: item.group.y + dy}, parts: item.parts.map((part) => part.map(([x, y]) => [x + dx, y + dy] as const))};
};

test('every chat size opens with its canvas and its box, with and without the extras', () => {
  assert.equal(sizes.length, 8);
  for (const size of sizes) for (const extras of [true, false]) {
    const props = propsOf(size.id, {extras}), {canvas, box, content, header, outset} = getAirmailLayout(props);
    assert.deepEqual(canvas, canvasOf(size), size.id);
    assert.deepEqual([box.x, box.y, box.width, box.height], [size.bleed, size.bleed, size.width, size.height], size.id);
    assert.ok(outset <= size.bleed, `${size.id}: ${outset}`);
    assert.equal(Boolean(header), extras, `${size.id}: the title goes beside the stamp`);
    assert.equal(pieces(props).all.length > 7, extras, size.id);
    for (const value of [content, ...(header ? [header] : [])].flatMap(Object.values)) assert.ok(Number.isInteger(value) && value > 0, `${size.id}: ${JSON.stringify(content)}`);
  }
});

test('on the grid the letter is the approved one, path by path', () => {
  assert.deepEqual(SHEET_REACH, {right: GRID_REACH.chat.right, bottom: GRID_REACH.chat.bottom});
  const raw = pieces(propsOf('layout-chat-lg', {bleed: 48})), scene = (item: Drawn) => onGrid(48, item);
  assert.deepEqual(raw.all.slice(0, 11).map(paint), [
    [DARK, DARK, 5], [PAPER, 'none', 0], [SEA, 'none', 0], [CORAL, 'none', 0], ['none', INK, 6], [PAPER, INK, 4], ['none', FOLD, 3],
    [DARK, 'none', 0], [CORAL, INK, 5], [BRICK, INK, 4], [BLUSH, INK, 3.6],
  ]);
  const sheet = [1506, 320, 1880, 1040];
  assert.deepEqual(edges(bare(scene(raw.sheet))), sheet);
  assert.deepEqual(edges(bare(scene(raw.outer))), sheet);
  assert.deepEqual(edges(bare(scene(raw.cast))), [1515, 331, 1889, 1051]);
  assert.deepEqual(edges(bare(scene(raw.writing))), [1524, 338, 1862, 1022]);
  // The camera's paper and the letter end on the same line.
  assert.equal(sheet[2], STREAM_LAYOUT_16X9.cam.frame.x + STREAM_LAYOUT_16X9.cam.frame.width);
  assert.deepEqual(scene(raw.folds).parts, [[[1693, 430], [1693, 1018]], [[1528, 588], [1858, 588]], [[1528, 814], [1858, 814]]]);
  // The seal: its centre, its turn and its two approved outlines (hashes of scene.mjs), the ring and the star.
  const [cast, wax, ring, star] = raw.seal.map(scene) as [Drawn, Drawn, Drawn, Drawn];
  for (const item of [wax, ring]) assert.deepEqual([item.group.x, item.group.y, item.group.rotation, item.group.scale], [1862, 1022, -10, 1]);
  const turned = (x: number, y: number) => { const a = -10 * Math.PI / 180; return [1862 + x * Math.cos(a) - y * Math.sin(a), 1022 + x * Math.sin(a) + y * Math.cos(a)] as const; };
  near(cast.group.x, turned(5, 7)[0], 'seal shadow x'); near(cast.group.y, turned(5, 7)[1], 'seal shadow y');
  near(star.group.x, turned(0, 1)[0], 'star x'); near(star.group.y, turned(0, 1)[1], 'star y'); assert.equal(star.group.scale, 0.72);
  assert.equal(cast.d, wax.d);
  assert.deepEqual([sha(wax.d), sha(star.d)], ['cfcc2b722da6c5b5', '60522fd5e6e04c78']);
  assert.equal(ring.d, 'M-25 0a25 25 0 1 0 50 0a25 25 0 1 0 -50 0z');
});

test('the stripes slant down to the left, sea then coral, and fill the band of every size', () => {
  for (const size of sizes) {
    const props = propsOf(size.id), {sheet} = getAirmail(props), {sea, coral} = pieces(props), right = sheet.x + sheet.width, bottom = sheet.y + sheet.height;
    for (const [item, first] of [[sea, -20], [coral, 2]] as const) {
      item.parts.forEach((stripe, i) => {
        const [a, b, c, d] = stripe as [Point, Point, Point, Point];
        assert.deepEqual([a[0], a[1]], [sheet.x + first + i * 44, sheet.y], `${size.id}: stripe ${i} of ${item.fill}`);
        assert.equal(b[0] - a[0], 12); assert.equal(b[1], a[1]);
        assert.equal(b[0] - c[0], c[1] - b[1], 'at 45 degrees'); assert.ok(c[0] < b[0] && c[1] > bottom, 'down to the left, past the sheet');
        assert.deepEqual([d[0], d[1]], [c[0] - 12, c[1]]);
      });
      // A stripe is known by the line x + y it runs along: the last one is past the bottom right corner.
      const last = item.parts.at(-1)![0]!;
      assert.ok(last[0] + 44 + last[1] >= right + bottom, `${size.id}: ${item.fill} stops short of the corner`);
      assert.equal(item.group.clip, 'url(#airmail-sheet)');
    }
    assert.ok(airmailMarkup(props).includes(`<clipPath id="airmail-sheet"><path d="${pieces(props).sheet.d}"/></clipPath>`), `${size.id}: the clip is the sheet`);
  }
});

test('the band, the shadow and the folds keep their rule at every size', () => {
  for (const size of sizes) for (const extras of [true, false]) {
    const props = propsOf(size.id, {extras}), {sheet, box} = getAirmail(props), {writing, folds, cast} = pieces(props), name = `${size.id} ${extras}`;
    assert.deepEqual([sheet.x, sheet.y, sheet.width, sheet.height], [box.x, box.y, size.width + 10, size.height + 10], name);
    const right = sheet.x + sheet.width, bottom = sheet.y + sheet.height;
    assert.deepEqual(edges(bare(writing)), [sheet.x + 18, sheet.y + 18, right - 18, bottom - 18], name);
    assert.deepEqual(edges(boundsOf([cast])), [sheet.x + 6.5, sheet.y + 8.5, right + 11.5, bottom + 13.5], name);
    const [down, one, two, ...more] = folds.parts as [Point[], Point[], Point[]];
    assert.equal(more.length, 0);
    assert.deepEqual(down, [[sheet.x + sheet.width / 2, sheet.y + (extras ? 110 : 22)], [sheet.x + sheet.width / 2, bottom - 22]], name);
    for (const [fold, share] of [[one, 268 / 720], [two, 494 / 720]] as const) {
      assert.deepEqual([fold[0]![0], fold[1]![0], fold[0]![1]], [sheet.x + 22, right - 22, fold[1]![1]], name);
      assert.ok(Number.isInteger(fold[0]![1])); near(fold[0]![1] - sheet.y, sheet.height * share, `${name}: fold`, 0.5);
    }
  }
});

test('the corner stamp is the approved yarn, lowered clear of the camera\'s shadow, and its thread ends where the background picks it up', () => {
  const props = propsOf('layout-chat-lg', {bleed: 48}), markup = airmailMarkup(props), {corner, thread} = pieces(props);
  assert.ok(markup.endsWith(`<g transform="translate(350 98) rotate(6) scale(${122 / 600})"><g transform="translate(-300 -220) rotate(0) scale(1)">${shadow('yarn')}${stamp('yarn', {grain: liveGrain, id: 'airmail-stamp'})}</g></g>`));
  assert.deepEqual([STAMPS.yarn.w, STAMPS.yarn.h], [600, 440]);
  const [cast, edge] = corner.slice(0, 2).map((item) => onGrid(48, item)) as [Drawn, Drawn];
  // The scene had its centre at 1808, 352: only the height changed.
  const {left, top, right, bottom} = bare(edge);
  near((left + right) / 2, 1808, 'stamp centre x'); near((top + bottom) / 2, 370, 'stamp centre y');
  const camera = stampFrameLoopSchema.parse(sizeProps(getSize('layout-cam-16x9'))), [camCast] = drawn(stampFrameMarkup(camera));
  const camBottom = boundsOf([camCast!]).bottom - getStampFrame(camera).box.y + STREAM_LAYOUT_16X9.cam.box.y;
  assert.equal(camBottom, 310);
  assert.ok(Math.min(top, bare(cast).top) - camBottom >= 8, `${top - camBottom} px under the camera's shadow`);
  // Two strokes of thread, ink and paper, both ending at the point the background's thread starts from.
  assert.equal(thread.length, 2);
  for (const item of thread) { const end = onGrid(48, item).parts[0]!.at(-1)!; near(end[0], 1862.33, 'thread x'); near(end[1], 401.68, 'thread y'); }
});

test('nothing is cut by the file, and the text areas stay clear of the band, the stamp and the seal', () => {
  for (const size of sizes) for (const extras of [true, false]) for (const bleed of [24, 32, 40, 42, 44, 48, 64]) {
    const props = propsOf(size.id, {extras, bleed}), {canvas, box, content, header, outset} = getAirmailLayout(props), {cast, outer, writing, seal, corner} = pieces(props);
    const name = `${size.id} bleed ${bleed}${extras ? '' : ' plain'}`, right = canvas.width - bleed, bottom = canvas.height - bleed;
    const all = boundsOf([cast, outer, ...seal, ...corner.slice(0, 2)]);
    assert.ok(all.left >= 0 && all.top >= 0 && all.right <= canvas.width && all.bottom <= canvas.height, `${name}: ${JSON.stringify(all)}`);
    const reach = Math.max(all.right - right, all.bottom - bottom, bleed - all.left, bleed - all.top);
    assert.ok(reach <= outset && outset - reach < 1, `${name}: reaches ${reach}, says ${outset}`);
    const inner = bare(writing), text = {left: content.x, top: content.y, right: content.x + content.width, bottom: content.y + content.height};
    assert.deepEqual([text.left - inner.left, inner.right - text.right], [20, 20], `${name}: the scene's margin`);
    if (!extras) {
      assert.deepEqual([text.top - inner.top, inner.bottom - text.bottom, outset], [20, 20, 23.5], name);
      continue;
    }
    const spot = boundsOf(corner.slice(0, 2)), wax = boundsOf(seal);
    assert.ok(text.top - spot.bottom >= 12 && text.top - spot.bottom < 13.1, `${name}: ${text.top - spot.bottom} px under the stamp`);
    assert.ok(wax.top - text.bottom >= 12 && wax.top - text.bottom < 14, `${name}: ${wax.top - text.bottom} px above the seal`);
    assert.deepEqual([header!.x, header!.y - inner.top], [text.left, 20], name);
    assert.ok(spot.left - header!.x - header!.width >= 12 && spot.left - header!.x - header!.width < 13.1, `${name}: the title stops short of the stamp`);
    assert.equal(header!.y + header!.height + 12, text.top, `${name}: the title sits over the messages`);
    // The seal hangs off the corner as in the scene when the bleed holds it; with less, it moves in by what is missing and no more.
    const centre = seal[1]!.group, edge = [box.x + size.width + 10 - 18, box.y + size.height + 10 - 18] as const;
    if (bleed >= 44) assert.deepEqual([centre.x, centre.y], edge, name);
    else for (const [value, at, end, limit] of [[centre.x, edge[0], wax.right, canvas.width], [centre.y, edge[1], wax.bottom, canvas.height]] as const) {
      assert.ok(value <= at && (value === at || limit - end < 1), `${name}: ${value} against ${at}, ${limit - end} px from the file's edge`);
    }
  }
});

test('the letter stands still, carries no text and finds its own gradients, filters and clips', () => {
  for (const extras of [true, false]) {
    const props = propsOf('layout-chat-lg', {extras}), once = renderToStaticMarkup(createElement(AirmailLoop, props)), markup = airmailMarkup(props);
    // Outside a composition any frame hook throws, so this render proves frame N is frame 0.
    assert.equal(renderToStaticMarkup(createElement(AirmailLoop, props)), once);
    assert.ok(once.includes(markup));
    assert.equal(once.includes('data-guides'), false);
    assert.ok(renderToStaticMarkup(createElement(AirmailLoop, {...props, guides: true})).includes('data-guides'));
    assert.doesNotMatch(once, /mix-blend-mode|<image|<animate|<text|font-family/);
    for (const [, id] of markup.matchAll(/url\(#([^)]+)\)/g)) assert.equal(markup.split(` id="${id}"`).length, 2, `${extras}: ${id}`);
    assert.equal(markup.includes('filter'), extras, 'only the stamp has grain');
    assert.equal(markup.split(defs).length, extras ? 2 : 1);
  }
  const other = airmailMarkup(propsOf('chat-compact'), 'other');
  assert.deepEqual([...other.matchAll(/<clipPath id="([^"]*)"/g)].map(([, id]) => id), ['other-sheet', 'other-stamp']);
});

test('what cannot be drawn is refused with the way out', () => {
  const problem = (input: object) => { const result = airmailLoopSchema.safeParse(input); return result.success ? null : result.error.issues.map((issue) => issue.message).join(' '); };
  assert.equal(problem({}), null);
  assert.deepEqual([airmailLoopSchema.parse({}).extras, airmailLoopSchema.parse({}).backgroundColor, MIN_WRITING], [true, '#0E3F40', {width: 160, height: 96}]);
  for (const extras of [true, false]) { assert.match(problem({extras, bleed: 22})!, /use bleed ≥ 24\./); assert.equal(problem({extras, bleed: 24}), null); }
  assert.match(problem({width: 224})!, /158×\d+ px and the letter needs 160×96: enlarge width or height, or turn extras off\./);
  assert.equal(problem({width: 226}), null);
  assert.match(problem({height: 286})!, /334×94 px .*, or turn extras off\.$/); assert.equal(problem({height: 288}), null);
  assert.match(problem({height: 160, extras: false})!, /334×94 px .* enlarge width or height\.$/); assert.equal(problem({height: 162, extras: false}), null);
  assert.ok(getAirmailLayout(airmailLoopSchema.parse({width: 226})).header!.width >= 48, 'the narrowest letter still has room for a title');
  assert.match(problem({width: 3840, height: 2160})!, /above the 3840×2160 limit/);
  // The layout sizes carry the ornaments' open sides; an export parses strictly, so the schema takes them and draws the same.
  const {ornamentOpenSides, ...plain} = sizeProps(getSize('layout-chat-lg'));
  assert.ok(Array.isArray(ornamentOpenSides) && ornamentOpenSides.length > 0);
  assert.equal(airmailMarkup(airmailLoopSchema.strict().parse({...plain, ornamentOpenSides})), airmailMarkup(airmailLoopSchema.parse(plain)));
  // Nothing is drawn at random: a seed is refused, never swallowed.
  assert.throws(() => airmailLoopSchema.strict().parse({seed: 3}), /seed/);
});
