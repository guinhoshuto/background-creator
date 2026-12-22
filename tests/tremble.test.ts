import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BlockFrame, blockLoopSchema, getBlockLayers, getBlockLayout, getBlockMotion} from '../src/overlays/block';
import {BorderFrame, TRACK_MAIN, TRACK_SECOND, borderLoopSchema, getBorderGeometry, getBorderSceneParts} from '../src/overlays/border';
import {ChatFrame, chatLoopSchema, getChatLayers, getChatLayout} from '../src/overlays/chat';
import {
  TREMBLE_DRAWINGS, TREMBLE_LIMIT, offsetRoundRect, perimeterLength, rectContains, roundRectPath, roundRectSdf, strokeBandOf, trembleAlong, trembleBand,
  trembleOffset, type RoundRect, type TrembleElement,
} from '../src/overlays/shared';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {pathPoints} from './helpers/path-points';

// The trembling pen line (src/overlays/shared/tremble.ts) and what the chat, the block and the border
// do with it: one approved drawing, inside its own band in every one of its six drawings.

const DRAWINGS = Array.from({length: TREMBLE_DRAWINGS}, (_, drawing) => drawing);
/** 12 s at 60 fps: 96 steps of 7.5 frames. */
const FRAMES = 720;
/** A frame of each of the six drawings. */
const POSES = DRAWINGS.map((drawing) => Math.ceil(drawing * 7.5));

const PEN = {
  strokeMotion: 'tremble', strokeWidth: 5, strokeColors: ['#2234B4'], radius: 0, glow: 0, halo: 0, durationSeconds: 12, seed: 0,
};
const chat = (input: object = {}) => chatLoopSchema.parse({...sizeProps(getSize('layout-chat')), ...PEN, ...input});
const block = (size = 'label-sm', input: object = {}) => blockLoopSchema.parse({...sizeProps(getSize(size)), ...PEN, ...input});
const border = (size = 'webcam-16x9', input: object = {}) =>
  borderLoopSchema.parse({...sizeProps(getSize(size)), ...PEN, thickness: 13, lines: 1, corners: 'none', ...input});

const penOf = (stroke: readonly {type: string}[]): TrembleElement => {
  assert.deepEqual(stroke.map(({type}) => type), ['tremble']);
  return stroke[0] as TrembleElement;
};

/** Both passes of a drawing as points along every chord, each with half its pen's width. */
const inkOf = ({line, second, secondWidth}: Pick<TrembleElement, 'line' | 'second' | 'secondWidth'>, width: number) =>
  [[line, width / 2], [second, secondWidth / 2]].flatMap(([path, reach]) => {
    const points = pathPoints(path as string);
    return points.flatMap((a, index) => {
      const b = points[(index + 1) % points.length]!;
      return [a, {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}].map((point) => ({...point, reach: reach as number}));
    });
  });

test('Tremble: every point moves as in the approved line', () => {
  const approved: [number, number, number, [number, number][]][] = [
    [0.5, 0.5, 0, [[0.145, 0.206], [0.077, 0.200], [0.197, 0.093], [0.184, 0.205], [0.088, 0.103], [0.023, 0.093]]],
    [100, 50, 0, [[-1.778, 1.635], [0.428, 1.541], [-1.380, 1.818], [1.015, 0.223], [-0.437, -0.423], [0.132, 1.081]]],
    [100, 50, 1, [[0.525, 0.721], [1.428, 0.504], [-0.788, -1.495], [0.353, -2.185], [-0.614, 1.460], [1.787, -0.239]]],
    [613.5, 91, 0, [[-0.889, -0.904], [-0.827, -0.188], [-0.263, -0.596], [0.114, 0.893], [-0.988, 0.910], [1.275, 0.208]]],
  ];
  for (const [x, y, seed, moves] of approved) moves.forEach(([dx, dy], drawing) => {
    const offset = trembleOffset({x, y}, seed, drawing);
    assert.ok(Math.abs(offset.x - dx) < 6e-4 && Math.abs(offset.y - dy) < 6e-4, `(${x}, ${y}) seed ${seed} drawing ${drawing}: ${offset.x}, ${offset.y}`);
  });
});

test('Tremble: the two passes of a small box, point by point, and the second one grows with the pen', () => {
  const track: RoundRect = {x: 10, y: 10, width: 12, height: 8, radius: 0};
  assert.deepEqual(trembleAlong(track, {seed: 0, drawing: 2, width: 5}), {
    line: 'M18.516 10.92L21.432 11.035L24.226 11.166L24.318 15.458L24.291 19.595L20.442 19.356L16.392 19.045L12.007 18.618L12.147 14.623L12.247 10.636L15.466 10.798Z', second: 'M18.461 8.988L21.732 9.353L24.808 9.742L24.559 12.953L24.194 16.164L23.717 19.365L20.395 19.11L17.03 18.703L13.565 18.215L9.971 17.729L10.424 14.397L10.878 11.288L11.267 8.344L14.982 8.654Z', secondWidth: 2,
  });
  assert.deepEqual(trembleAlong(track, {seed: 0, drawing: 2, width: 10}), {
    line: 'M18.516 10.92L21.432 11.035L24.226 11.166L24.318 15.458L24.291 19.595L20.442 19.356L16.392 19.045L12.007 18.618L12.147 14.623L12.247 10.636L15.466 10.798Z', second: 'M18.526 8.211L22.161 8.6L25.55 9.03L25.308 12.767L24.915 16.49L24.372 20.183L20.635 19.975L16.874 19.556L13.015 19.023L9.01 18.495L9.491 14.565L10.002 10.95L10.435 7.562L14.631 7.871Z', secondWidth: 4,
  });
});

test('Tremble: the shake between two drawings is small and the run stays', () => {
  const spots = Array.from({length: 400}, (_, n) => ({x: 7.3 * n, y: 91}));
  const drawn = DRAWINGS.map((drawing) => spots.map((spot) => trembleOffset(spot, 0, drawing)));
  assert.ok(drawn.flat().every(({x, y}) => Math.hypot(x, y) <= TREMBLE_LIMIT));
  // The mean of the six drawings is the run they share; it is not flat, and each drawing leaves it by a little.
  const run = spots.map((_, n) => drawn.reduce((sum, list) => sum + list[n]!.y, 0) / TREMBLE_DRAWINGS);
  assert.ok(Math.max(...run) - Math.min(...run) > 1.5, 'the run is there');
  const shake = drawn.flatMap((list) => list.map(({y}, n) => Math.abs(y - run[n]!)));
  const mean = shake.reduce((sum, value) => sum + value, 0) / shake.length;
  assert.ok(mean > 0.4 && mean < 1.5, `mean shake ${mean}`);
});

test('Tremble: the line keeps to a band of 12.5 px on its track, closes, and repeats after six drawings', () => {
  assert.equal(trembleBand(), 12.5);
  assert.equal(trembleBand(10), 17.5);
  assert.equal(strokeBandOf({strokeMotion: 'tremble', strokeWidth: 5}), 12.5);
  assert.equal(strokeBandOf({strokeMotion: 'tremble', strokeWidth: 0}), 0);
  assert.equal(strokeBandOf({strokeMotion: 'still', strokeWidth: 5}), 5);
  assert.equal(TREMBLE_DRAWINGS, 6);
  const tracks: RoundRect[] = [
    {x: 24, y: 24, width: 320, height: 64, radius: 0}, {x: 48, y: 48, width: 280, height: 280, radius: 140},
    {x: 6, y: 6, width: 640, height: 360, radius: 24},
  ];
  for (const track of tracks) for (const width of [5, 10]) for (const drawing of DRAWINGS) {
    const where = `${track.width}x${track.height} pen ${width} drawing ${drawing}`;
    const drawn = trembleAlong(track, {seed: 3, drawing, width});
    assert.deepEqual(drawn, trembleAlong(track, {seed: 3, drawing: drawing + 6, width}), where);
    assert.notEqual(drawn.line, trembleAlong(track, {seed: 3, drawing: drawing + 1, width}).line, where);
    for (const path of [drawn.line, drawn.second]) {
      assert.match(path, /^M[^MZ]+Z$/, where);
      assert.ok(pathPoints(path).length >= perimeterLength(track) / 4, `${where}: a point every 4 px or closer`);
    }
    for (const {x, y, reach} of inkOf(drawn, width)) {
      const away = Math.abs(roundRectSdf(track, x, y)) + reach;
      assert.ok(away <= trembleBand(width) / 2, `${where}: ${away} px from the track`);
    }
  }
});

test('Tremble: on a chat and on every block the ink stays inside the box and the content inside the ink', () => {
  const panels = [
    ...sizesForKind('chat').map((size) => {
      const props = chat(sizeProps(size));
      return {id: size.id, layout: getChatLayout(props), stroke: (frame: number) => getChatLayers(props, frame, FRAMES).stroke};
    }),
    ...sizesForKind('block').map((size) => {
      const props = block(size.id);
      return {id: size.id, layout: getBlockLayout(props), stroke: (frame: number) => getBlockLayers(props, frame, FRAMES).stroke};
    }),
  ];
  assert.ok(panels.some(({layout}) => layout.circle), 'a round block is among them');
  for (const {id, layout, stroke} of panels) {
    assert.deepEqual(layout.inner, offsetRoundRect(layout.shape, -12.5), id);
    assert.ok(rectContains(layout.inner, layout.content), `${id}: content`);
    assert.equal(layout.outset, 0, `${id}: no bleed needed`);
    for (const frame of POSES) for (const {x, y, reach} of inkOf(penOf(stroke(frame)), 5)) {
      const depth = -roundRectSdf(layout.shape, x, y);
      assert.ok(depth - reach >= 0 && depth + reach <= 12.5, `${id} frame ${frame}: ${depth} px inside the edge`);
    }
  }
});

test('Tremble: round a border the ink stays off the window and in its band, square, round and full screen', () => {
  for (const {id} of sizesForKind('border')) {
    const props = border(id);
    const {layout} = getBorderGeometry(props);
    assert.equal(layout.thickness, 13);
    for (const frame of POSES) for (const {x, y, reach} of inkOf(penOf(getBorderSceneParts(props, frame, FRAMES).stroke), 5)) {
      assert.ok(roundRectSdf(layout.window, x, y) >= reach, `${id} frame ${frame}: (${x}, ${y}) enters the window`);
      assert.ok(roundRectSdf(layout.outer, x, y) <= -reach, `${id} frame ${frame}: (${x}, ${y}) leaves the band`);
    }
  }
});

test('Tremble: a chat and a block fill only as far as the pen line, drawing by drawing', () => {
  const clipOf = (markup: string) => /<clipPath id="[^"]*fill-clip"[^>]*><path d="([^"]+)"/.exec(markup)?.[1];
  const kinds = [
    ['chat', (input: object, frame: number) => {
      const props = chat(input);
      return {
        markup: renderToStaticMarkup(createElement(ChatFrame, {props, frame, durationInFrames: FRAMES})),
        stroke: getChatLayers(props, frame, FRAMES).stroke, shape: getChatLayout(props).shape,
      };
    }],
    ['block', (input: object, frame: number) => {
      const props = block('label-sm', input);
      return {
        markup: renderToStaticMarkup(createElement(BlockFrame, {props, frame, durationInFrames: FRAMES})),
        stroke: getBlockLayers(props, frame, FRAMES).stroke, shape: getBlockLayout(props).shape,
      };
    }],
  ] as const;
  for (const [kind, draw] of kinds) {
    for (const frame of POSES) {
      const {markup, stroke} = draw({}, frame);
      assert.ok(clipOf(markup) === penOf(stroke).line, `${kind} frame ${frame}`);
    }
    for (const input of [{strokeMotion: 'still'}, {strokeWidth: 0}]) {
      const {markup, shape} = draw(input, 0);
      assert.equal(clipOf(markup), roundRectPath(shape), `${kind} ${JSON.stringify(input)}: the panel's own shape`);
    }
  }
});

test('Tremble: without a width there is no line and no band', () => {
  const props = block('label-sm', {strokeWidth: 0});
  assert.deepEqual(getBlockLayers(props, 0, FRAMES).stroke, []);
  assert.deepEqual(getBlockLayout(props).inner, getBlockLayout(props).shape);
  // Any width at all has the line, and with it the band.
  assert.equal(strokeBandOf({strokeMotion: 'tremble', strokeWidth: 0.5}), trembleBand(0.5));
});

test('Tremble: the second line of a border stands still, ruled', () => {
  const props = border('webcam-16x9', {lines: 2});
  const [first, later] = [0, 8].map((frame) => getBorderSceneParts(props, frame, FRAMES));
  assert.deepEqual(first!.stroke.map(({type, track}) => [type, track]), [['tremble', TRACK_MAIN], ['outline', TRACK_SECOND]]);
  assert.notDeepEqual(later!.stroke[0], first!.stroke[0]);
  assert.deepEqual(later!.stroke[1], first!.stroke[1]);
});

test('Tremble: only the first colour draws, both passes with it', () => {
  const strokeColors = ['#2234B4', '#F48BA9'];
  const props = border('webcam-16x9', {strokeColors});
  assert.equal(penOf(getBorderSceneParts(props, 0, FRAMES).stroke).color, '#2234B4');
  const markup = renderToStaticMarkup(createElement(BorderFrame, {props, frame: 0, durationInFrames: FRAMES}));
  const pen = penOf(getBorderSceneParts(props, 0, FRAMES).stroke);
  assert.ok(markup.includes(`<g fill="none" stroke="#2234B4" stroke-linejoin="round" opacity="1"><path d="${pen.line}" stroke-width="5"></path>`
    + `<path d="${pen.second}" stroke-width="2"></path></g>`));
  assert.ok(!markup.includes('#F48BA9'));
});

test('Tremble: eight drawings a second, and the seam changes the drawing like any other step', () => {
  const props = block('label-sm', {durationSeconds: 3});
  const {track} = getBlockLayout(props);
  const lineAt = (frame: number, seed = 0) => penOf(getBlockLayers({...props, seed}, frame, 180).stroke).line;
  const lines = Array.from({length: 181}, (_, frame) => lineAt(frame));
  const changes = lines.flatMap((line, frame) => (frame > 0 && line !== lines[frame - 1] ? [frame] : []));
  assert.deepEqual(changes, Array.from({length: 24}, (_, step) => Math.ceil((step + 1) * 7.5)));
  assert.equal(lines[180], lines[0]);
  assert.equal(new Set(lines).size, 6);
  assert.equal(lines[8], trembleAlong(track, {seed: 0, drawing: 1, width: 5}).line);
  assert.notEqual(lineAt(0, 1), lines[0], 'another seed is another hand');
  assert.equal(getBlockMotion(props).strokeSpeed, 0);
});

test('Tremble: what is ruled along the edge is refused one by one, with the way out', () => {
  type Schema = {safeParse: (input: object) => {success: boolean; error?: {issues: {path: PropertyKey[]; message: string}[]}}};
  const issues = (schema: Schema, input: object) =>
    (schema.safeParse(input).error?.issues ?? []).map(({path, message}) => `${path.join('.')}: ${message}`);
  const panels: [string, Schema, object][] = [
    ['chat', chatLoopSchema, chat({fillOpacity: 1})], ['block', blockLoopSchema, block('card', {fillOpacity: 1})],
  ];
  const ruled: [object, string][] = [
    [{strokeMargin: 4}, 'strokeMargin 0'], [{strokeSides: 'top-bottom'}, 'strokeSides all'], [{depth: 4}, 'depth 0'], [{lightning: 1}, 'lightning 0'],
    [{rimLight: 0.5}, 'rimLight 0'], [{halo: 8}, 'halo 0'],
  ];
  for (const [kind, schema, props] of panels) for (const [change, off] of ruled) {
    const field = Object.keys(change)[0]!;
    assert.deepEqual(issues(schema, {...props, ...change}), [`${field}: The trembling line is the panel's whole edge: use ${off}, or another strokeMotion.`], `${kind} ${field}`);
    assert.deepEqual(issues(schema, {...props, ...change, strokeMotion: 'still'}), [], `${kind} ${field}, still`);
  }
  const frame = border();
  assert.deepEqual(issues(borderLoopSchema, {...frame, thickness: 12}),
    ['thickness: The trembling line needs a band of 12.5 px, so it never enters the window: use thickness ≥ 13 or reduce strokeWidth.']);
  assert.deepEqual(issues(borderLoopSchema, {...frame, thickness: 12.5}), []);
  assert.deepEqual(issues(borderLoopSchema, {...frame, thickness: 12, strokeMotion: 'still'}), []);
  assert.deepEqual(issues(borderLoopSchema, {...frame, titleBarHeight: 24}),
    ['titleBarHeight: The title bar needs a ruled outline: use titleBarHeight 0, or another strokeMotion.']);
  assert.deepEqual(issues(borderLoopSchema, {...frame, titleBarHeight: 24, strokeMotion: 'still'}), []);
});
