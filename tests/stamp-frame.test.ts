import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  HOLE, MIN_WINDOW, PAPER, StampFrameLoop, WIDE_FROM, getStampFrame, getStampFrameLayout, stampFrameLoopSchema, stampFrameMarkup, waxEdge,
} from '../src/overlays/post';
import {canvasOf, getSize, sizeProps, sizesForKind} from '../src/sizes';
import {GRID_REACH, STREAM_LAYOUT_16X9} from '../src/stream-grid';

// The Pen Pal Post frame (src/overlays/post): the port of the approved scene PP-01 (rectangular windows) and
// of the wax seal RD-03 (round ones), measured on the drawn paths, not on the constants that made them.

const INK = '#123B52', PAPER_COLOUR = '#FBF7EE', DARK = '#092C2E', CORAL = '#F2674A', GOLD = '#F6AE2D', BRICK = '#C9432F', BLUSH = '#FA9A7C';
const sizes = sizesForKind('border');
const propsOf = (id: string, extra: object = {}) => stampFrameLoopSchema.parse({...sizeProps(getSize(id)), ...extra});
const free = (width: number, height = 400, extra: object = {}) => stampFrameLoopSchema.parse({width, height, ...extra});

type Point = readonly [number, number];
/** The points a path passes through, one list per subpath: every command the frame uses, curves sampled. */
const trace = (d: string): Point[][] => {
  const parts: Point[][] = [];
  let x = 0, y = 0, sx = 0, sy = 0, control: Point = [0, 0];
  const curve = (at: (t: number) => Point) => { for (let i = 1; i <= 24; i++) parts.at(-1)!.push(at(i / 24)); };
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = (rest!.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number), low = command === command!.toLowerCase(), kind = command!.toLowerCase();
    const size = ({m: 2, l: 2, h: 1, v: 1, t: 2, q: 4, c: 6, a: 7, z: 0} as Record<string, number>)[kind];
    assert.ok(size !== undefined, `the test does not read "${command}"`);
    for (let k = 0; k === 0 || k < n.length; k += size || 1) {
      const a = n.slice(k, k + size), ox = low ? x : 0, oy = low ? y : 0, from: Point = [x, y];
      if (kind === 'z') { x = sx; y = sy; parts.at(-1)!.push([x, y]); continue; }
      const end: Point = kind === 'h' ? [ox + a[0]!, y] : kind === 'v' ? [x, oy + a[0]!] : [ox + a.at(-2)!, oy + a.at(-1)!];
      if (kind === 'm') { sx = end[0]; sy = end[1]; parts.push([end]); }
      else if (kind === 'q' || kind === 'c') {
        const p: Point[] = [from]; for (let i = 0; i < size; i += 2) p.push([ox + a[i]!, oy + a[i + 1]!]);
        control = p.at(-2)!;
        curve((t) => { let q = p; while (q.length > 1) q = q.slice(1).map(([bx, by], i) => [q[i]![0] + (bx - q[i]![0]) * t, q[i]![1] + (by - q[i]![1]) * t] as const); return q[0]!; });
      } else if (kind === 't') {
        const mirror: Point = [2 * x - control[0], 2 * y - control[1]]; control = mirror;
        curve((t) => [0, 1].map((i) => (1 - t) ** 2 * from[i]! + 2 * t * (1 - t) * mirror[i]! + t * t * end[i]!) as unknown as Point);
      } else if (kind === 'a') {
        // Endpoints to centre, for the unturned circles and ellipses drawn here (SVG 1.1, F.6.5).
        const [rx0, ry0, , large, sweep] = a as [number, number, number, number, number], hx = (x - end[0]) / 2, hy = (y - end[1]) / 2;
        const grow = Math.max(1, Math.sqrt((hx / rx0) ** 2 + (hy / ry0) ** 2)), rx = rx0 * grow, ry = ry0 * grow;
        const k2 = Math.sqrt(Math.max(0, (rx * ry) ** 2 / ((rx * hy) ** 2 + (ry * hx) ** 2) - 1)) * (large === sweep ? -1 : 1);
        const cx = (x + end[0]) / 2 + k2 * rx * hy / ry, cy = (y + end[1]) / 2 - k2 * ry * hx / rx;
        const start = Math.atan2((from[1] - cy) / ry, (from[0] - cx) / rx), stop = Math.atan2((end[1] - cy) / ry, (end[0] - cx) / rx);
        let turn = stop - start; if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI;
        curve((t) => [cx + rx * Math.cos(start + turn * t), cy + ry * Math.sin(start + turn * t)]);
      } else parts.at(-1)!.push(end);
      [x, y] = end;
    }
  }
  return parts;
};

type Drawn = {d: string; fill: string; stroke: string; width: number; scale: number; clipped: boolean; evenodd: boolean; origin: Point; parts: Point[][]};
/** Every painted path, in canvas px: its groups' moves applied, and whether it is clipped to the outside of the window. */
const drawn = (markup: string): Drawn[] => {
  const out: Drawn[] = [], stack = [{x: 0, y: 0, s: 1, clipped: false, evenodd: false}];
  const body = markup.replace(/<defs>.*?<\/defs>/gs, '').replace(/<clipPath.*?<\/clipPath>/gs, '');
  for (const [tag] of body.matchAll(/<\/?g[^>]*>|<path[^>]*>/g)) {
    const top = stack.at(-1)!, read = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    if (tag === '</g>') { stack.pop(); continue; }
    if (tag.startsWith('<g')) {
      const move = /translate\((\S+) (\S+)\) rotate\(0\) scale\((\S+)\)/.exec(tag);
      stack.push(move ? {...top, x: top.x + Number(move[1]) * top.s, y: top.y + Number(move[2]) * top.s, s: top.s * Number(move[3])}
        : {...top, clipped: top.clipped || read('clip-path') !== undefined, evenodd: top.evenodd || read('fill-rule') === 'evenodd'});
      continue;
    }
    const stroke = read('stroke')!, d = read('d')!;
    out.push({
      d, fill: read('fill')!, stroke, width: stroke === 'none' ? 0 : Number(read('stroke-width')) * top.s, scale: top.s, clipped: top.clipped, evenodd: top.evenodd || read('fill-rule') === 'evenodd', origin: [top.x, top.y],
      parts: trace(d).map((part) => part.map(([x, y]) => [x * top.s + top.x, y * top.s + top.y] as const)),
    });
  }
  assert.equal(stack.length, 1);
  return out;
};
const boundsOf = ({parts, width}: Pick<Drawn, 'parts' | 'width'>) => {
  const xs = parts.flat().map(([x]) => x), ys = parts.flat().map(([, y]) => y), half = width / 2;
  return {left: Math.min(...xs) - half, right: Math.max(...xs) + half, top: Math.min(...ys) - half, bottom: Math.max(...ys) + half};
};
const near = (value: number, expected: number, message: string, slack = 0.01) => assert.ok(Math.abs(value - expected) <= slack, `${message}: ${value}, expected ${expected}`);
const circleOf = (item: Pick<Drawn, 'parts' | 'width'>) => { const b = boundsOf({...item, width: 0}); return {x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, r: (b.right - b.left) / 2}; };
const paint = ({fill, stroke, width}: Drawn) => [fill, stroke, Number(width.toFixed(3))];

test('every border size opens with its canvas, its window as the hole, and draws', () => {
  assert.equal(sizes.length, 14);
  for (const size of sizes) {
    const props = propsOf(size.id), {canvas, box, content, hole, outset} = getStampFrameLayout(props);
    assert.deepEqual(canvas, canvasOf(size), size.id);
    assert.deepEqual([box.x, box.y, box.width, box.height], [size.bleed, size.bleed, size.width, size.height], size.id);
    assert.ok(outset <= size.bleed, `${size.id}: ${outset}`);
    if (size.props?.fit !== 'screen') assert.deepEqual(content, box, size.id);
    if (size.props?.shape !== 'circle') assert.deepEqual(hole, content, size.id);
    else assert.ok(hole!.width >= size.width * 0.7 && hole!.width < size.width * 0.7072, `${size.id}: the square inside the circle`);
    assert.ok(drawn(stampFrameMarkup(props)).length > 6, size.id);
  }
});

test('nothing is drawn in the window, and everything stays inside the file', () => {
  for (const size of sizes) {
    const props = propsOf(size.id), {canvas, window} = getStampFrame(props), round = props.shape === 'circle', markup = stampFrameMarkup(props);
    const cx = window.x + window.width / 2, cy = window.y + window.height / 2, radius = window.width / 2;
    /** How far a point is from the window; negative inside it. */
    const clear = ([x, y]: Point) => (round ? Math.hypot(x - cx, y - cy) - radius
      : Math.max(window.x - x, x - window.x - window.width, window.y - y, y - window.y - window.height));
    let reach = 0;
    for (const [i, item] of drawn(markup).entries()) {
      const b = boundsOf(item), name = `${size.id} #${i} ${item.fill} ${item.stroke}`;
      assert.ok(b.left >= 0 && b.top >= 0 && b.right <= canvas.width && b.bottom <= canvas.height, `${name}: ${JSON.stringify(b)}`);
      reach = Math.max(reach, window.x - b.left, window.y - b.top, b.right - window.x - window.width, b.bottom - window.y - window.height);
      if (item.clipped) continue;
      const nearest = Math.min(...item.parts.flat().map(clear));
      assert.ok(nearest - item.width / 2 >= -0.005, `${name}: ${nearest} px from the window with a ${item.width} px line`);
      // A fill that goes round the window has it as its hole.
      if (b.left < window.x && b.right > window.x + window.width && item.fill !== 'none') {
        assert.equal(item.parts.length, 2, name);
        for (const point of item.parts[1]!) near(clear(point), 0, `${name}: the hole is the window`);
        assert.ok(item.evenodd, `${name}: the hole is cut`);
      }
    }
    if (props.fit === 'window') assert.ok(reach <= getStampFrameLayout(props).outset + 1e-6, `${size.id}: reaches ${reach}`);
    // The clip of the shadow is the file minus the window.
    const clip = trace(/<clipPath id="stamp-frame"><path clip-rule="evenodd" d="([^"]*)"/.exec(markup)![1]!);
    const [file, hole] = clip.map((part) => boundsOf({parts: [part], width: 0}));
    assert.deepEqual(file, {left: 0, top: 0, right: canvas.width, bottom: canvas.height}, size.id);
    for (const [side, value] of Object.entries({left: window.x, top: window.y, right: window.x + window.width, bottom: window.y + window.height})) near(hole![side as 'left'], value, `${size.id}: clip ${side}`);
    for (const point of clip[1]!) near(clear(point), 0, `${size.id}: the clip follows the window`);
    assert.equal(drawn(markup).filter((item) => item.clipped).length, 1, `${size.id}: only the shadow is clipped`);
  }
});

/** The centres of a perforated edge's holes, side by side, from its arcs. */
const holesOf = (edge: string) => {
  let x = 0, y = 0;
  const holes: {x: number; y: number; r: number}[] = [];
  for (const [, command, rest] of edge.matchAll(/([Mla])([^Mlaz]*)/g)) {
    const n = rest!.trim().split(' ').map(Number);
    if (command === 'M') { [x, y] = n as [number, number]; continue; }
    const [dx, dy] = n.slice(-2) as [number, number];
    if (command === 'a') { assert.equal(n[4], 0, 'a hole bites into the paper'); holes.push({x: x + dx / 2, y: y + dy / 2, r: n[0]!}); }
    x += dx; y += dy;
  }
  return holes;
};

test('the perforation keeps clear of the accent line, with the scene\'s rhythm and corners', () => {
  assert.deepEqual([HOLE.radius, HOLE.gap], [5, 15]);
  for (const size of sizes.filter(({props}) => props?.shape !== 'circle')) {
    const props = propsOf(size.id), {window, paper} = getStampFrame(props), items = drawn(stampFrameMarkup(props)), holes = holesOf(items[1]!.d);
    assert.ok(holes.length > 20, size.id);
    for (const {x, y, r} of holes) {
      assert.equal(r, 5);
      const depth = Math.max(window.x - x, x - window.x - window.width, window.y - y, y - window.y - window.height) - r;
      assert.ok(depth >= 5 + 2, `${size.id}: a hole ${depth} px from the window meets the 5 px line`);
    }
    const sides = [holes.filter((h) => h.y === paper.y).map((h) => h.x - paper.x), holes.filter((h) => h.x === paper.x + paper.width).map((h) => h.y - paper.y),
      holes.filter((h) => h.y === paper.y + paper.height).map((h) => h.x - paper.x), holes.filter((h) => h.x === paper.x).map((h) => h.y - paper.y)];
    assert.equal(sides.flat().length, holes.length, `${size.id}: every hole sits on the paper's edge`);
    for (const [i, side] of sides.entries()) {
      const at = [...side].sort((a, b) => a - b), length = i % 2 ? paper.height : paper.width;
      at.slice(1).forEach((value, k) => near(value - at[k]!, 25, `${size.id} side ${i}: pitch`));
      near(at[0]!, length - at.at(-1)!, `${size.id} side ${i}: both corners alike`);
      assert.ok(at[0]! >= 20 && at[0]! < 32.5, `${size.id} side ${i}: first hole ${at[0]} px from the corner`);
    }
  }
});

test('the grid frames stand on the approved scene\'s numbers', () => {
  assert.deepEqual(PAPER, GRID_REACH.border);
  const scene = [
    {id: 'layout-game', slot: STREAM_LAYOUT_16X9.game, accent: CORAL, paper: [40, 40, 1442, 856], window: [52, 82, 1408, 792], first: [21, 28],
      marks: [[82, 59.55], [126, 55.7], [170, 57.45], [214, 57.1]], dots: [1396, 1416, 1436]},
    {id: 'layout-cam-16x9', slot: STREAM_LAYOUT_16X9.cam, accent: GOLD, paper: [1506, 40, 374, 256], window: [1518, 82, 340, 192], first: [24.5, 28],
      marks: [[1534, 55.7], [1574, 56.75]], dots: [1826, 1846]},
  ];
  for (const {id, slot, accent, paper, window, first, marks, dots} of scene) {
    const props = propsOf(id, {accentColor: accent}), frame = getStampFrame(props), items = drawn(stampFrameMarkup(props));
    const dx = slot.box.x - frame.box.x, dy = slot.box.y - frame.box.y, wide = marks.length === 4;
    const placed = (box: {x: number; y: number; width: number; height: number}) => [box.x + dx, box.y + dy, box.width, box.height];
    assert.deepEqual([placed(frame.paper), placed(frame.window)], [paper, window], id);
    const holes = holesOf(items[1]!.d);
    assert.deepEqual([holes[0]!.x - frame.paper.x, holes.find((h) => h.x === frame.paper.x + frame.paper.width)!.y - frame.paper.y], first, `${id}: the first holes of the scene`);
    // Shadow, ink under the paper, paper, accent line, marks, dots, then the cancellation.
    assert.deepEqual(items.map(paint), [
      [DARK, DARK, 6], ['none', INK, 7], [PAPER_COLOUR, 'none', 0], ['none', accent, 5], ...marks.map(() => ['none', INK, 4.2]), ...dots.map(() => [INK, 'none', 0]),
      ...(wide ? [['none', BRICK, 3], ['none', BRICK, 3], ['none', BRICK, 3], ['none', BRICK, 3], [BRICK, 'none', 0]] : []),
    ], id);
    assert.deepEqual([items[0]!.origin, items[0]!.d], [[9, 11], items[1]!.d], `${id}: the shadow is the paper, moved`);
    const line = boundsOf({...items[3]!, width: 0}), [wx, wy, ww, wh] = window as [number, number, number, number];
    assert.deepEqual([line.left + dx, line.top + dy, line.right + dx, line.bottom + dy], [wx - 2.5, wy - 2.5, wx + ww + 2.5, wy + wh + 2.5], id);
    marks.forEach(([x, y], i) => {
      const {origin, scale} = items[4 + i]!;
      near(origin[0] + dx, x!, `${id}: mark ${i} x`); near(origin[1] + dy, y!, `${id}: mark ${i} y`); assert.equal(scale, 0.7);
    });
    dots.forEach((x, i) => { const dot = circleOf(items[4 + marks.length + i]!); near(dot.x + dx, x, `${id}: dot ${i}`); near(dot.y + dy, 62, `${id}: dot ${i} y`); near(dot.r, 6, `${id}: dot ${i} radius`); });
    if (!wide) continue;
    const [a, b, c, ring, core] = items.slice(-5) as [Drawn, Drawn, Drawn, Drawn, Drawn];
    [a, b, c].forEach((wave, i) => {
      const points = wave.parts[0]!, box = boundsOf({...wave, width: 0}), row = [54, 62, 70][i]!;
      near(points[0]![0] + dx, 1130, 'wave start'); near(points.at(-1)![0] + dx, 1306, 'wave end', 0.02);
      near(box.top + dy, row - 3.5, 'wave crest'); near(box.bottom + dy, row + 3.5, 'wave trough');
      assert.ok(points[12]![1] < points[0]![1], 'the first bow goes up');
      assert.equal(wave.d.match(/q/g)!.length, 6);
    });
    for (const [item, r] of [[ring, 13], [core, 6]] as const) { const o = circleOf(item); near(o.x + dx, 1330, 'cancel x'); near(o.y + dy, 62, 'cancel y'); near(o.r, r, 'cancel radius'); }
  }
});

test('the four marks and the two marks are the approved ones, in order', () => {
  const heads = (id: string) => drawn(stampFrameMarkup(propsOf(id))).filter((item) => item.scale === 0.7).map((item) => item.d.slice(0, 12));
  assert.deepEqual(heads('layout-game'), ['M0 0q7 -11 1', 'M0 10A10 10 ', 'M11 3A6 6 0 ', 'M11 -6V20M0 ']);
  assert.deepEqual(heads('layout-cam-16x9'), ['M0 18A18 18 ', 'M11 -7L15 3L']);
});

test('at every width the marks, the cancellation and the dots never touch, and stay between the holes and the line', () => {
  for (let width = MIN_WINDOW; width <= 1920; width += 2) {
    const props = free(width), {window, paper} = getStampFrame(props), items = drawn(stampFrameMarkup(props)).slice(4);
    assert.equal(items.length, width >= WIDE_FROM ? 12 : 4, `${width}: decided by the width alone`);
    const spots = items.map(boundsOf);
    // The three waves are one figure, and so are the ring and its core.
    const figures = width >= WIDE_FROM ? [...spots.slice(0, 7), spots[7]!, spots[10]!] : spots;
    figures.sort((a, b) => a.left - b.left).slice(1).forEach((next, i) => assert.ok(next.left - figures[i]!.right >= 7, `${width}: ${next.left - figures[i]!.right} px between two figures`));
    for (const b of spots) {
      assert.ok(b.left >= window.x + 6 && b.right <= window.x + window.width - 6, `${width}: inside the window's width`);
      assert.ok(b.top >= paper.y + HOLE.radius && b.bottom <= window.y - 5, `${width}: ${b.top}..${b.bottom}`);
    }
  }
  assert.deepEqual([359, 360, 480, 559, 560, 640].map((w) => drawn(stampFrameMarkup({...free(400), width: w})).length), [8, 8, 8, 8, 16, 16]);
});

test('a full-screen frame draws its outline and its shadow up to the file\'s edge, never past it', () => {
  for (const [id, window] of [['fullscreen', [16, 46, 1870, 998]], ['fullscreen-vertical', [16, 46, 1030, 1838]]] as const) {
    const props = propsOf(id), {canvas, window: w} = getStampFrame(props), [shadow, ink] = drawn(stampFrameMarkup(props)).map(boundsOf);
    assert.deepEqual([w.x, w.y, w.width, w.height], window, id);
    assert.deepEqual([shadow!.right, shadow!.bottom], [canvas.width, canvas.height], id);
    assert.deepEqual([ink!.left, ink!.top], [0.5, 0.5], id);
  }
});

test('the wax seal is the approved ring at the three round sizes', () => {
  // Hashes of the edge of the approved source (round.mjs, RD-03) at each radius.
  const approved: Record<string, string> = {'webcam-round-sm': 'c51a2faa5ab0f277', 'webcam-round': 'e7c07edac90635ce', 'webcam-round-lg': '02bdbbdf8fa84b5e'};
  for (const id of ['webcam-round-sm', 'webcam-round', 'webcam-round-lg']) {
    const props = propsOf(id), radius = props.width / 2, items = drawn(stampFrameMarkup(props)), centre = 48 + radius;
    assert.equal(createHash('sha256').update(waxEdge(radius)).digest('hex').slice(0, 16), approved[id], id);
    // Shadow, coral, grain, ink edge, the pressed lines, the two glints.
    assert.deepEqual(items.map(paint), [
      [DARK, 'none', 0], [CORAL, 'none', 0], ['url(#gd)', 'none', 0], ['none', INK, 6], ['none', BRICK, 9], ['none', INK, 3.5], ['none', INK, 3], ['none', BLUSH, 7], ['none', BLUSH, 7],
    ], id);
    assert.deepEqual(items.map(({origin}) => origin), [[centre + 9, centre + 11], ...Array.from({length: 8}, () => [centre, centre])], id);
    for (const item of items.slice(0, 4)) assert.ok(item.d.startsWith(waxEdge(radius)), id);
    assert.deepEqual(items.slice(4, 7).map((item) => Number((circleOf(item).r - radius).toFixed(3))), [5, 10, 1.5], id);
    // The approved inner line ran from 1 px inside the window to 3 px outside: this one keeps the outside.
    near(circleOf(items[6]!).r - items[6]!.width / 2, radius, `${id}: the ink starts at the window`);
    const angle = ([x, y]: Point) => Math.atan2(y - centre, x - centre) * 180 / Math.PI;
    for (const [item, from, to] of [[items[7]!, -150, -118], [items[8]!, -110, -105]] as const) {
      const points = item.parts[0]!;
      near(angle(points[0]!), from, `${id}: glint start`, 0.05); near(angle(points.at(-1)!), to, `${id}: glint end`, 0.05);
      for (const [x, y] of points) near(Math.hypot(x - centre, y - centre), radius + 20, `${id}: glint radius`, 0.02);
    }
  }
});

test('the frame stands still: it reads no timeline, and draws the same twice', () => {
  for (const id of ['layout-game', 'webcam-round', 'fullscreen']) {
    const props = propsOf(id);
    // Outside a composition any frame hook throws, so this render proves frame N is frame 0.
    const once = renderToStaticMarkup(createElement(StampFrameLoop, props));
    assert.equal(renderToStaticMarkup(createElement(StampFrameLoop, props)), once);
    assert.ok(once.includes(stampFrameMarkup(props)));
    assert.equal(once.includes('data-guides'), false);
    assert.ok(renderToStaticMarkup(createElement(StampFrameLoop, {...props, guides: true})).includes('data-guides'));
    assert.doesNotMatch(once, /mix-blend-mode|<image|<animate/);
    assert.equal(once.match(/<filter /g)?.length ?? 0, props.shape === 'circle' ? 1 : 0, `${id}: only the wax has a filter, its grain`);
    assert.equal(once.match(/filter="url/g)?.length ?? 0, props.shape === 'circle' ? 1 : 0, id);
  }
  // The grain finds its own gradient and filter in the file.
  const wax = stampFrameMarkup(propsOf('webcam-round'));
  for (const [, id] of wax.matchAll(/url\(#([^)]+)\)/g)) assert.ok(wax.includes(` id="${id}"`), id);
  assert.match(wax, /<g fill-rule="evenodd"><path [^>]*filter="url\(#grain-C9432F\)"/);
  assert.match(stampFrameMarkup(propsOf('layout-game'), 'other'), /<clipPath id="other">.*clip-path="url\(#other\)"/s);
});

test('the accent colour paints the line around the window and nothing else', () => {
  const {accentColor, backgroundColor} = stampFrameLoopSchema.parse({});
  assert.deepEqual([accentColor, backgroundColor], [CORAL, '#0E3F40']);
  const coral = stampFrameMarkup(propsOf('webcam-16x9')), gold = stampFrameMarkup(propsOf('webcam-16x9', {accentColor: GOLD}));
  assert.equal(coral.split(CORAL).length, 2);
  assert.equal(gold, coral.replace(CORAL, GOLD));
});

test('what cannot be drawn is refused with the way out', () => {
  const problem = (input: object) => { const result = stampFrameLoopSchema.safeParse(input); return result.success ? null : result.error.issues.map((issue) => issue.message).join(' '); };
  assert.equal(problem({}), null);
  assert.match(problem({bleed: 44})!, /use bleed ≥ 46\./); assert.equal(problem({bleed: 46}), null);
  assert.match(problem({...sizeProps(getSize('webcam-round')), bleed: 44})!, /use bleed ≥ 46\./);
  assert.match(problem({width: 158})!, /158×360 px and the frame needs 160 px/); assert.equal(problem({width: 160}), null);
  assert.match(problem({height: 158})!, /enlarge width or height/);
  assert.match(problem({fit: 'screen', bleed: 0, width: 200, height: 400})!, /150×318 px/);
  assert.match(problem({shape: 'circle'})!, /webcam-round-sm/);
  assert.match(problem({shape: 'circle', fit: 'screen', width: 400, height: 400})!, /use shape rectangle, or fit window/);
  assert.match(problem({width: 3840, height: 2160})!, /above the 3840×2160 limit/);
  // The layout sizes carry the ornaments' open sides; an export parses strictly, so the schema takes them and draws the same.
  const {ornamentOpenSides, ...plain} = sizeProps(getSize('layout-game'));
  assert.ok(Array.isArray(ornamentOpenSides) && ornamentOpenSides.length > 0);
  assert.equal(stampFrameMarkup(stampFrameLoopSchema.strict().parse({...plain, ornamentOpenSides})), stampFrameMarkup(stampFrameLoopSchema.parse(plain)));
  // Nothing is drawn at random: a seed is refused, never swallowed.
  assert.throws(() => stampFrameLoopSchema.strict().parse({seed: 3}), /seed/);
});
