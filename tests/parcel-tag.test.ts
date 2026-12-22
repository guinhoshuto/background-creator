import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  MIN_TEXT, PAPER_REACH, ParcelTag, TAG_POSTMARKS, TAG_TONES, getParcelTag, getParcelTagLayout, parcelTagLoopSchema, parcelTagMarkup, waxEdge,
} from '../src/overlays/post';
import {canvasOf, getSize, sizeProps, sizesForKind} from '../src/sizes';
import {GRID_REACH, STREAM_LAYOUT_16X9} from '../src/stream-grid';

// The Pen Pal Post parcel tag (src/overlays/post): the port of the labels of the approved scene PP-01 and of
// the wax seal RD-03, measured on the drawn paths against the numbers of those sources, written out here.

const INK = '#123B52', PAPER = '#FBF7EE', DARK = '#092C2E', CORAL = '#F2674A', GOLD = '#F6AE2D', SKY = '#6EC1E4', BRICK = '#C9432F', NIGHT = '#1B4E8C', BLUSH = '#FA9A7C';
const sizes = sizesForKind('block'), ROUND = ['circle-sm', 'circle', 'circle-lg'];
const propsOf = (id: string, extra: object = {}) => parcelTagLoopSchema.parse({...sizeProps(getSize(id)), ...extra});
const free = (width: number, height: number, extra: object = {}) => parcelTagLoopSchema.parse({width, height, ...extra});
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

type Point = readonly [number, number];
/** The points a path passes through, curves and arcs sampled: only the commands the tag uses. */
const trace = (d: string): Point[] => {
  const points: Point[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = (rest!.match(/-?\d*\.?\d+/g) ?? []).map(Number), size = ({M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, A: 7, a: 7, z: 0} as Record<string, number>)[command!];
    assert.ok(size !== undefined, `the test does not read "${command}"`);
    if (command === 'z') { x = sx; y = sy; points.push([x, y]); continue; }
    for (let k = 0; k < n.length; k += size) {
      const a = n.slice(k, k + size), from: Point = [x, y];
      const end: Point = command === 'H' ? [a[0]!, y] : command === 'V' ? [x, a[0]!] : command === 'a' ? [x + a[5]!, y + a[6]!] : [a.at(-2)!, a.at(-1)!];
      if (command === 'M' && k === 0) { [sx, sy] = end; points.push(end); }
      else if (command === 'Q' || command === 'C') {
        const p: Point[] = [from]; for (let i = 0; i < size; i += 2) p.push([a[i]!, a[i + 1]!]);
        for (let i = 1; i <= 24; i++) { let q = p; while (q.length > 1) q = q.slice(1).map(([bx, by], j) => [q[j]![0] + (bx - q[j]![0]) * i / 24, q[j]![1] + (by - q[j]![1]) * i / 24] as const); points.push(q[0]!); }
      } else if (command === 'a' || command === 'A') {
        // A round arc: its centre is on the bisector of its two ends.
        const r = a[0]!, dx = end[0] - x, dy = end[1] - y, half = Math.hypot(dx, dy) / 2, h = Math.sqrt(Math.max(0, r * r - half * half)) * (a[3] === a[4] ? 1 : -1);
        const cx = x + dx / 2 + h * dy / (2 * half), cy = y + dy / 2 - h * dx / (2 * half), start = Math.atan2(y - cy, x - cx);
        let turn = Math.atan2(end[1] - cy, end[0] - cx) - start; if (a[4] && turn <= 0) turn += 2 * Math.PI; if (!a[4] && turn >= 0) turn -= 2 * Math.PI;
        for (let i = 1; i <= 24; i++) points.push([cx + r * Math.cos(start + turn * i / 24), cy + r * Math.sin(start + turn * i / 24)]);
      } else points.push(end);
      [x, y] = end;
    }
  }
  return points;
};

type Drawn = {d: string; fill: string; stroke: string; width: number; origin: Point; turn: number; scale: number; filter: string | null; points: Point[]};
/** Every painted path, in canvas px, with its groups' moves applied. */
const drawn = (markup: string): Drawn[] => {
  const out: Drawn[] = [], stack = [{x: 0, y: 0, turn: 0, s: 1, filter: null as string | null}];
  const place = ({x, y, turn, s}: {x: number; y: number; turn: number; s: number}, [px, py]: Point): Point => {
    const cos = Math.cos(turn * Math.PI / 180), sin = Math.sin(turn * Math.PI / 180);
    return [x + s * (px * cos - py * sin), y + s * (px * sin + py * cos)];
  };
  for (const [tag] of markup.replace(/<defs>.*?<\/defs>/gs, '').matchAll(/<\/?g[^>]*>|<path[^>]*>/g)) {
    const top = stack.at(-1)!, read = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    if (tag === '</g>') { stack.pop(); continue; }
    const filter = read('filter') ?? top.filter;
    if (tag.startsWith('<g')) {
      const move = /translate\((\S+) (\S+)\) rotate\((\S+)\) scale\((\S+)\)/.exec(tag)?.slice(1).map(Number) as [number, number, number, number] | undefined;
      if (!move) { stack.push({...top, filter}); continue; }
      const [x, y] = place(top, [move[0], move[1]]);
      stack.push({x, y, turn: top.turn + move[2], s: top.s * move[3], filter});
      continue;
    }
    const stroke = read('stroke')!, d = read('d')!;
    out.push({d, fill: read('fill')!, stroke, width: stroke === 'none' ? 0 : Number(read('stroke-width')) * top.s, origin: [top.x, top.y], turn: top.turn, scale: top.s, filter, points: trace(d).map((point) => place(top, point))});
  }
  assert.equal(stack.length, 1);
  return out;
};
const boundsOf = ({points, width}: Pick<Drawn, 'points' | 'width'>) => {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), half = width / 2;
  return {left: Math.min(...xs) - half, right: Math.max(...xs) + half, top: Math.min(...ys) - half, bottom: Math.max(...ys) + half};
};
const near = (value: number, expected: number, message: string, slack = 0.01) => assert.ok(Math.abs(value - expected) <= slack, `${message}: ${value}, expected ${expected}`);
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
/** What one path is, with where its group stands: enough to compare a drawing with its source. */
const facts = ({d, fill, stroke, width, scale, origin: [x, y], turn, filter}: Drawn) => [d, fill, stroke, width / scale, Number(x.toFixed(3)), Number(y.toFixed(3)), turn, Number(scale.toFixed(3)), filter];
const thin = (item: Drawn) => ({...item, width: 0});

/** The scene's label(), written out: a bar's outline, its looks and its three icons. */
const BAR = 'M0 26L26 0H456Q464 0 464 8V112Q464 120 456 120H26L0 94z';
const LOOKS = [
  {tone: 'paper', postmark: 'heart', fill: PAPER, shade: 'E9CFA6', tint: CORAL, turn: -12, icon: 'M0 20C-30 0 -26 -22 -11 -22C-4 -22 0 -16 0 -12C0 -16 4 -22 11 -22C26 -22 30 0 0 20z'},
  {tone: 'gold', postmark: 'star', fill: GOLD, shade: 'E08414', tint: BRICK, turn: 8, icon: 'M0 -24L7 -8L24 -6L11 6L15 23L0 14L-15 23L-11 6L-24 -6L-7 -8z'},
  {tone: 'sky', postmark: 'drop', fill: SKY, shade: '3E9BC6', tint: NIGHT, turn: -12, icon: 'M0 -26C14 -8 19 0 19 8A19 19 0 0 1 -19 8C-19 0 -14 -8 0 -26z'},
] as const;

test('the three grid bars are the labels of the approved scene, path by path, without their text and tilt', () => {
  LOOKS.forEach(({tone, postmark, fill, shade, tint, turn, icon}, i) => {
    const props = propsOf('layout-bar', {tone, postmark, thread: false}), markup = parcelTagMarkup(props), [x, y] = [32, 32];
    const mark = [x + 406, y + 60, turn, 0.92, 'url(#ink)'];
    assert.deepEqual(drawn(markup).map(facts), [
      [BAR, DARK, DARK, 5, x + 8, y + 10, 0, 1, null],
      [BAR, fill, 'none', 0, x, y, 0, 1, null], [BAR, 'url(#gd)', 'none', 0, x, y, 0, 1, `url(#grain-${shade})`], [BAR, 'none', INK, 6, x, y, 0, 1, null],
      ['M60 14H450V106H60', 'none', INK, 3, x, y, 0, 1, null],
      [circle(0, 0, 44), 'none', tint, 5, ...mark], [circle(0, 0, 34), 'none', tint, 2.5, ...mark], [icon, tint, 'none', 0, ...mark],
      [circle(32, 60, 17), CORAL, INK, 5, x, y, 0, 1, null], [circle(32, 60, 7), DARK, INK, 4, x, y, 0, 1, null],
    ], tone);
    // The bar stands where the scene's does: 464×120 at (40, 529 or 1018, 920).
    const {box} = STREAM_LAYOUT_16X9.bars[i]!, {paper} = getParcelTag(props);
    assert.deepEqual([box.x + paper.x - 32, box.y + paper.y - 32, paper.width, paper.height], [[40, 529, 1018][i], 920, 464, 120], tone);
    // The filters and the gradient the drawing names are the ones it brings.
    assert.deepEqual([...markup.matchAll(/ id="([^"]*)"/g)].map((found) => found[1]).sort(), ['gd', `grain-${shade}`, 'ink'].sort(), tone);
    assert.equal(hash(/<filter id="ink".*?<\/filter>/.exec(markup)![0]), '0d1212119eec9107', 'the worn ink of the scene');
  });
  assert.equal(PAPER_REACH, GRID_REACH.block.right);
  assert.equal(PAPER_REACH, GRID_REACH.block.bottom);
});

/** Per size: the paper, the text area, how much the cut end shrinks, the postmark's centre in the file and its scale. */
const EXPECTED: Record<string, {paper: number[]; content: number[]; head?: number; postmark: number[] | null; hangs?: boolean}> = {
  'label-sm': {paper: [24, 24, 328, 72], content: [77, 42, 257, 36], head: 0.79, postmark: null},
  label: {paper: [24, 24, 488, 104], content: [90, 46, 329, 60], postmark: [462, 76, 0.75]},
  'lower-third': {paper: [32, 32, 1208, 168], content: [98, 54, 1033, 124], postmark: [1182, 116, 0.92]},
  title: {paper: [32, 32, 1208, 248], content: [98, 54, 1033, 204], postmark: [1182, 156, 0.92]},
  card: {paper: [32, 32, 648, 368], content: [54, 98, 604, 193], postmark: [622, 342, 0.92], hangs: true},
  square: {paper: [32, 32, 488, 488], content: [54, 98, 444, 313], postmark: [462, 462, 0.92], hangs: true},
  list: {paper: [32, 32, 488, 728], content: [54, 98, 444, 553], postmark: [462, 702, 0.92], hangs: true},
  'layout-bar': {paper: [32, 32, 464, 120], content: [98, 54, 289, 76], postmark: [438, 92, 0.92]},
  'circle-sm': {paper: [24, 24, 160, 160], content: [70, 70, 68, 68], postmark: null},
  circle: {paper: [32, 32, 320, 320], content: [101, 101, 182, 182], postmark: null},
  'circle-lg': {paper: [32, 32, 480, 480], content: [125, 125, 294, 294], postmark: null},
  'twitch-panel': {paper: [18, 3, 291, 144], content: [84, 25, 116, 100], postmark: [251, 75, 0.92]},
};

test('every block size opens with its canvas, its paper, its text area and its postmark where the kit expects them', () => {
  assert.deepEqual(sizes.map(({id}) => id).sort(), Object.keys(EXPECTED).sort());
  for (const size of sizes) {
    const props = propsOf(size.id), {canvas, box, content, outset} = getParcelTagLayout(props), tag = getParcelTag(props), want = EXPECTED[size.id]!;
    assert.deepEqual(canvas, canvasOf(size), size.id);
    assert.deepEqual([box.x, box.y, box.width, box.height], [size.bleed, size.bleed, size.width, size.height], size.id);
    assert.deepEqual([tag.paper.x, tag.paper.y, tag.paper.width, tag.paper.height], want.paper, `${size.id}: paper`);
    assert.deepEqual([content.x, content.y, content.width, content.height], want.content, `${size.id}: text area`);
    assert.equal(tag.head, want.head ?? 1, `${size.id}: head`);
    assert.equal(tag.hanging, want.hangs ?? false, `${size.id}: hanging`);
    assert.ok(outset <= size.bleed, `${size.id}: ${outset}`);
    const stamp = drawn(parcelTagMarkup(props)).filter((item) => item.filter === 'url(#ink)');
    assert.equal(stamp.length, want.postmark ? 3 : 0, `${size.id}: a postmark or none`);
    for (const {origin, scale} of stamp) assert.deepEqual([...origin, scale], want.postmark, `${size.id}: postmark`);
    if (want.postmark) assert.deepEqual([tag.paper.x + tag.postmark!.x, tag.paper.y + tag.postmark!.y, tag.postmark!.scale], want.postmark, size.id);
  }
});

test('everything stays inside the file, the reported outset is the drawn one, and only paper lies under the text', () => {
  for (const size of sizes) for (const thread of [true, false]) for (const postmark of TAG_POSTMARKS) {
    const props = propsOf(size.id, {thread, postmark}), {canvas, box, content, outset} = getParcelTagLayout(props), name = `${size.id} ${thread} ${postmark}`;
    let reach = 0;
    for (const item of drawn(parcelTagMarkup(props))) {
      const b = boundsOf(item);
      assert.ok(b.left >= 0 && b.top >= 0 && b.right <= canvas.width && b.bottom <= canvas.height, `${name}: ${item.d} ${JSON.stringify(b)}`);
      reach = Math.max(reach, box.x - b.left, box.y - b.top, b.right - box.x - box.width, b.bottom - box.y - box.height);
      const inText = item.points.some(([x, y]) => x > content.x - item.width / 2 - 1 && x < content.x + content.width + item.width / 2 + 1
        && y > content.y - item.width / 2 - 1 && y < content.y + content.height + item.width / 2 + 1);
      assert.equal(inText, false, `${name}: ${item.d} crosses the text area`);
    }
    // A seal reports the most its two waves could add up to, a few px over what they do.
    if (ROUND.includes(size.id)) assert.ok(outset >= reach && outset - reach < 4, `${name}: ${outset}, drawn ${reach}`);
    else if (size.bleed > 0) near(outset, reach, `${name}: outset`, 0.05); else assert.deepEqual([outset, reach], [0, 0], name);
  }
});

test('a hanging tag has its cuts and eyelet at the top, in the middle, and its postmark in the lower right corner', () => {
  for (const [id, w, h] of [['card', 648, 368], ['square', 488, 488], ['list', 488, 728]] as const) {
    const items = drawn(parcelTagMarkup(propsOf(id, {thread: false}))), edge = `M60 0H${w - 60}L${w} 60V${h - 8}Q${w} ${h} ${w - 8} ${h}H8Q0 ${h} 0 ${h - 8}V60z`;
    assert.deepEqual(items.map(({d}) => d).slice(0, 5), [edge, edge, edge, edge, `M14 60V${h - 14}H${w - 14}V60`], id);
    assert.deepEqual(items.slice(-2).map(({d}) => d), [circle(w / 2, 32, 17), circle(w / 2, 32, 7)], id);
  }
  // Taller than half its width, it hangs; at half, as the Twitch panel, it lies.
  assert.deepEqual([[640, 320], [640, 322]].map(([w, h]) => getParcelTag(free(w!, h!)).hanging), [false, true]);
});

test('on a short tag the cuts, the eyelet, the line and the thread shrink together, only as much as they must', () => {
  const [edge, , , , , , rule, ring, core, ...front] = drawn(parcelTagMarkup(propsOf('label-sm')));
  assert.deepEqual([edge!.d, rule!.d], ['M0 20.54L20.54 0H320Q328 0 328 8V64Q328 72 320 72H20.54L0 51.46z', 'M47.4 11.06H316.94V60.94H47.4']);
  for (const [item, r, width] of [[ring, 13.43, 3.95], [core, 5.53, 3.16]] as const) {
    const b = boundsOf(thin(item!)); near((b.right - b.left) / 2, r, 'radius'); near(item!.width, width, 'stroke'); near((b.left + b.right) / 2, 24 + 25.28, 'x'); near((b.top + b.bottom) / 2, 60, 'y');
  }
  assert.deepEqual(front.map(({width}) => width), [10.27, 4.74, 4.74]);
  // The straight stretch between the cuts holds the eyelet with its ink, and one more hundredth would not.
  for (const [height, head] of [[82, 0.98], [84, 1], [96, 1]] as const) assert.equal(getParcelTag(free(320, height)).head, head, `${height}`);
  for (let height = 40; height < 82; height += 2) {
    const h = height + 8, {head} = getParcelTag(free(320, height));
    assert.ok(h - 52 * head >= 39 * head && h - 52 * (head + 0.01) < 39 * (head + 0.01), `${height}: ${head}`);
  }
});

test('the postmark clears the frame line at every height, shrinks on a thin tag and leaves a thinner one', () => {
  let last = 0;
  for (let height = 48; height <= 200; height += 2) {
    const {postmark, paper, head, content} = getParcelTag(free(480, height));
    if (!postmark) { assert.equal(last, 0, `${height}: once it fits, it stays`); assert.equal(content.x + content.width, paper.x + paper.width - Math.ceil(22 * head)); continue; }
    const radius = 46.5 * postmark.scale;
    assert.ok(postmark.scale >= 0.6 && postmark.scale <= 0.92 && postmark.scale >= last, `${height}: ${postmark.scale}`);
    assert.ok(postmark.y - radius >= 14 * head + 1.5 + 1.5, `${height}: ${postmark.y - radius}`);
    near(paper.width - postmark.x - radius, 58 - 46.5 * 0.92, `${height}: the scene's gap on the right`, 0.51);
    const gap = paper.x + postmark.x - radius - content.x - content.width; assert.ok(gap >= 8 && gap < 9, `${height}: ${gap} px to the text`);
    last = postmark.scale;
  }
  assert.deepEqual([80, 82, 84, 110, 112].map((height) => getParcelTag(free(480, height)).postmark?.scale ?? null), [null, 0.6, 0.62, 0.9, 0.92]);
  const bare = getParcelTag(propsOf('layout-bar', {postmark: 'none'}));
  assert.deepEqual([bare.postmark, bare.content.width], [null, 376]);
  assert.equal(getParcelTag(propsOf('card', {postmark: 'none'})).content.height, 280);
});

test('the loop of thread leaves the eyelet as in the scene and ends hidden behind the paper', () => {
  for (const size of sizes.filter(({id}) => !ROUND.includes(id))) {
    const props = propsOf(size.id, {postmark: 'none'}), {paper, eyelet, head, hanging, canvas} = getParcelTag(props), items = drawn(parcelTagMarkup(props));
    const eye: Point = [paper.x + eyelet!.x, paper.y + eyelet!.y];
    /** From the eyelet, unscaled: towards the cut end (negative) or away, then across. */
    const from = ([x, y]: Point): Point => (hanging ? [(y - eye[1]) / head, (x - eye[0]) / head] : [(x - eye[0]) / head, (y - eye[1]) / head]);
    const [, tailInk, tail] = items, [frontInk, front, cover] = items.slice(-3);
    assert.equal(items.length, 12, size.id);
    assert.deepEqual([tailInk, tail, frontInk, front, cover].map((item) => [item!.stroke, Number((item!.width / head).toFixed(2)), item!.fill]), [[INK, 13, 'none'], [PAPER, 6, 'none'], [INK, 13, 'none'], [PAPER, 6, 'none'], [PAPER, 6, 'none']], size.id);
    assert.deepEqual([tailInk!.d, frontInk!.d], [tail!.d, front!.d], size.id);
    // The curve the scene draws from (hx-43, 1012) to the hole at (hx, 980): its two ends, its middle and its reach.
    const line = front!.points.map(from), back = tail!.points.map(from);
    for (const [point, want] of [[line[0], [-43, 32]], [line[12], [-29.75, 2.5]], [line.at(-1), [0, 0]], [back[0], [-43, 32]], [back[12], [-29.75, 49]], [back.at(-1), [12, 36]]] as const) {
      near(point![0], want[0]!, `${size.id}: along`, 0.02); near(point![1], want[1]!, `${size.id}: across`, 0.02);
    }
    // The cover is the start of the tail itself, long enough to hide the round cap of the front's ink.
    const covered = cover!.points.map(from);
    near(covered[0]![0], -43, size.id); near(covered.at(-1)![0], -40.928, `${size.id}: cover end along`, 0.02); near(covered.at(-1)![1], 42.016, `${size.id}: cover end across`, 0.02);
    for (const point of covered) assert.ok(Math.min(...back.map((other) => Math.hypot(point[0] - other[0], point[1] - other[1]))) < 1.8, `${size.id}: the cover is on the tail`);
    // The tail's end, cap included, is under the paper: inside the outline and away from the cuts.
    const [ex, ey] = tail!.points.at(-1)!, cut = (hanging ? 60 : 26) * head, x = ex - paper.x, y = ey - paper.y, cap = 6.5 * head;
    assert.ok(x >= cap && y >= cap && paper.width - x >= cap && paper.height - y >= cap, `${size.id}: ${x} ${y}`);
    assert.ok((hanging ? Math.min(x + y, paper.width - x + y) : Math.min(x + y, x + paper.height - y)) - cut >= cap * Math.SQRT2, `${size.id}: a cut shows the end`);
    // It shows past the paper's edge and stays in the file.
    const b = boundsOf(frontInk!); assert.ok((hanging ? paper.y - b.top : paper.x - b.left) > 10 && Math.min(b.left, b.top) >= 0 && b.right <= canvas.width, size.id);
  }
  // The loop never needs more margin than the shadow, whatever the height.
  for (let height = 48; height <= 240; height += 2) {
    const props = free(480, height), lowest = Math.max(...drawn(parcelTagMarkup(props)).map((item) => boundsOf(item).bottom));
    near(lowest, props.bleed + height + getParcelTagLayout(props).outset, `${height}: the shadow is the lowest line`);
  }
  const off = drawn(parcelTagMarkup(propsOf('layout-bar', {thread: false}))), on = drawn(parcelTagMarkup(propsOf('layout-bar')));
  assert.deepEqual(on.filter((_, i) => ![1, 2].includes(i)).slice(0, -3).map(facts), off.map(facts), 'the prop only adds the thread');
});

test('without a bleed the tag and the seal are drawn up to the file\'s edge, never past it', () => {
  const edges = (extra: object) => { const props = propsOf('twitch-panel', extra), all = drawn(parcelTagMarkup(props)).map(boundsOf); return [Math.min(...all.map((b) => b.left)), Math.min(...all.map((b) => b.top)), Math.max(...all.map((b) => b.right)), Math.max(...all.map((b) => b.bottom))].map((v) => Number(v.toFixed(2))); };
  assert.deepEqual(edges({}), [0.5, 0, 319.5, 159.5]);
  assert.deepEqual(edges({thread: false}), [0, 0, 319.5, 159.5]);
  const seal = free(200, 200, {shape: 'circle', bleed: 0}), all = drawn(parcelTagMarkup(seal)).map(boundsOf);
  assert.ok(Math.min(...all.map((b) => b.left), ...all.map((b) => b.top)) >= 0 && Math.max(...all.map((b) => b.right), ...all.map((b) => b.bottom)) <= 200);
  assert.equal(getParcelTag(seal).seal!.face, 59);
});

/** WCAG contrast of two colours. */
const contrast = (one: string, other: string) => {
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [a, b] = [light(one), light(other)].sort((p, q) => q - p) as [number, number];
  return (a + 0.05) / (b + 0.05);
};

test('a round tag is the approved wax ring with a smooth brick face', () => {
  const approved: Record<string, string> = {'circle-sm': 'e6e63fdc75be4956', circle: 'c91343b951dcc092', 'circle-lg': '0d38b2f1f0e86323'};
  for (const id of ROUND) {
    const props = propsOf(id), items = drawn(parcelTagMarkup(props)), face = props.width / 2 - 27, middle = props.bleed + props.width / 2, edge = waxEdge(face);
    assert.equal(hash(edge), approved[id], id);
    const at = [middle, middle, 0, 1];
    const glint = (from: number, to: number) => { const r = face + 20, on = (deg: number) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r]; return [...on(from), ...on(to)]; };
    assert.deepEqual(items.slice(0, 7).map(facts), [
      [edge, DARK, 'none', 0, middle + 9, middle + 11, 0, 1, null], [edge, CORAL, 'none', 0, ...at, null], [edge, 'url(#gd)', 'none', 0, ...at, 'url(#grain-C9432F)'], [edge, 'none', INK, 6, ...at, null],
      // RD-03: the brick band from 0.5 to 9.5 px out, now filled, and its two ink lines.
      [circle(0, 0, face + 9.5), BRICK, 'none', 0, ...at, null], [circle(0, 0, face + 10), 'none', INK, 3.5, ...at, null], [circle(0, 0, face + 1), 'none', INK, 4, ...at, null],
    ], id);
    assert.equal(items.length, 9, id);
    [[-150, -118], [-110, -105]].forEach(([from, to], i) => {
      const {points, stroke, width} = items[7 + i]!, want = glint(from!, to!);
      assert.deepEqual([stroke, width], [BLUSH, 7], id);
      [points[0]![0], points[0]![1], points.at(-1)![0], points.at(-1)![1]].forEach((value, k) => near(value - middle, want[k]!, `${id}: glint ${i}`));
      const [hx, hy] = points[12]!; near(Math.hypot(hx - middle, hy - middle), face + 20, `${id}: glint ${i} bends with the ring`);
    });
    const {content} = getParcelTagLayout(props);
    near(content.x + content.width / 2, middle, `${id}: the text is centred`); near(content.y + content.height / 2, middle, `${id}: the text is centred`);
    assert.ok(Math.hypot(content.width, content.height) / 2 <= face - 4, `${id}: the text area is inside the face`);
  }
  assert.ok(contrast(PAPER, BRICK) >= 4.5, `paper text on the face: ${contrast(PAPER, BRICK)}`);
  assert.equal(parcelTagMarkup(propsOf('circle')), parcelTagMarkup(propsOf('circle', {tone: 'sky', postmark: 'star', thread: false})), 'the tag\'s own props change nothing on the seal');
});

test('it stands still, writes nothing, blends nothing and draws every tone with every postmark', () => {
  for (const tone of TAG_TONES) for (const postmark of TAG_POSTMARKS) {
    const markup = renderToStaticMarkup(createElement(ParcelTag, {props: propsOf('label', {tone, postmark})})), look = LOOKS.find((one) => one.tone === tone)!, icon = LOOKS.find((one) => one.postmark === postmark);
    assert.doesNotMatch(markup, /<text|blend|<animate|NaN|undefined/, `${tone} ${postmark}`);
    const items = drawn(markup), stamp = items.filter((item) => item.filter === 'url(#ink)');
    assert.equal(items[3]!.fill, look.fill);
    assert.deepEqual(stamp.map(({turn}) => turn), icon ? [icon.turn, icon.turn, icon.turn] : []);
    if (icon) assert.deepEqual([stamp[2]!.d, stamp[2]!.fill], [icon.icon, look.tint], `${tone} ${postmark}`);
    assert.equal(markup.includes('id="ink"'), icon !== undefined, 'no unused filter');
  }
});

test('invalid combinations are refused with the way out', () => {
  const refuse = (props: object, message: RegExp) => { const result = parcelTagLoopSchema.safeParse(props); assert.ok(!result.success, JSON.stringify(props)); assert.match(result.error.issues.map((issue) => issue.message).join('\n'), message); };
  refuse({width: 400, height: 300, shape: 'circle'}, /equal width and height.*circle-sm, circle or circle-lg/);
  refuse({width: 400, height: 120, bleed: 20}, /use bleed ≥ 22, or 0/);
  refuse({width: 200, height: 200, shape: 'circle', bleed: 16}, /use bleed ≥ 18, or 0/);
  refuse({width: 160, height: 120, bleed: 24}, /text area would be .* or use postmark none/);
  refuse({width: 320, height: 24, bleed: 24}, /enlarge width or height\./);
  refuse({glow: 4}, /./);
  refuse({width: 114, height: 56, postmark: 'none'}, /would be 59×.* needs 60×24: enlarge width or height\./);
  refuse({width: 320, height: 36}, /would be \d+×22 px/);
  for (const props of [{width: 400, height: 120, bleed: 22}, {width: 116, height: 56, postmark: 'none'}, {width: 320, height: 38}]) assert.ok(parcelTagLoopSchema.safeParse(props).success, JSON.stringify(props));
  const {backgroundColor, tone, postmark, thread, shape} = parcelTagLoopSchema.parse({});
  assert.deepEqual([backgroundColor, tone, postmark, thread, shape], ['#0E3F40', 'paper', 'heart', true, 'rectangle']);
  for (const size of sizes) { const {content} = getParcelTagLayout(propsOf(size.id)); assert.ok(content.width >= MIN_TEXT.width && content.height >= MIN_TEXT.height, size.id); }
});
