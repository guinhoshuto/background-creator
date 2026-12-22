import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {CutPasteZineBlockFrame} from '../src/overlays/cut-paste-zine/CutPasteZineBlock';
import {CutPasteZineChatFrame} from '../src/overlays/cut-paste-zine/CutPasteZineChat';
import {CutPasteZineFrameArt} from '../src/overlays/cut-paste-zine/CutPasteZineFrame';
import {blockDrawing, blockPiece, blockReach, blockTexts, cutPasteZineBlockSchema} from '../src/overlays/cut-paste-zine/layout-block';
import {chatReach, chatText, cutPasteZineChatSchema} from '../src/overlays/cut-paste-zine/layout-chat';
import {cutPasteZineFrameSchema, framePiece, frameReach, frameWindow, SCREEN_HOLE} from '../src/overlays/cut-paste-zine/layout-frame';
import {outlinePoints, reachOf, type OutlinePoint, type Reach} from './helpers/paper-reach';

// What the components draw, measured on their own markup: where the paper lands in the file, at every named size.

type Drawn = {name: string; markup: string; bleed: number; width: number; height: number; reach: Reach; piece: string};
const FRAMES = 240;
const chat = (name: string, input: Record<string, unknown>, frame = 0): Drawn => {
  const props = cutPasteZineChatSchema.parse(input);
  return {name, ...props, piece: 'chat', reach: chatReach(props), markup: renderToStaticMarkup(createElement(CutPasteZineChatFrame, {props, frame, durationInFrames: FRAMES}))};
};
const block = (name: string, input: Record<string, unknown>, frame = 0): Drawn => {
  const props = cutPasteZineBlockSchema.parse(input);
  return {name, ...props, piece: blockPiece(props), reach: blockReach(props), markup: renderToStaticMarkup(createElement(CutPasteZineBlockFrame, {props, frame, durationInFrames: FRAMES}))};
};
const border = (name: string, input: Record<string, unknown>, frame = 0): Drawn => {
  const props = cutPasteZineFrameSchema.parse(input);
  return {name, ...props, piece: framePiece(props), reach: frameReach(props), markup: renderToStaticMarkup(createElement(CutPasteZineFrameArt, {props, frame, durationInFrames: FRAMES}))};
};
const sized = (id: string, more: Record<string, unknown> = {}) => ({...sizeProps(getSize(id)), ...more});
const boxOf = ({bleed, width, height}: Drawn) => ({x: bleed, y: bleed, width, height});
const BLOCKS: [string, Record<string, unknown>][] = [
  ...sizesForKind('block').map(({id}): [string, Record<string, unknown>] => [id, {}]),
  ...['layout-bar', 'lower-third', 'title'].flatMap((id) => ['blue', 'xerox'].map((build): [string, Record<string, unknown>] => [id, {build}])),
];
const PIECES: Drawn[] = [
  ...sizesForKind('chat').map(({id}) => chat(id, sized(id))),
  ...BLOCKS.filter(([id]) => id !== 'twitch-panel').map(([id, more]) => block([id, ...Object.values(more)].join(' '), sized(id, more))),
  ...sizesForKind('border').filter(({id}) => !id.startsWith('fullscreen')).map(({id}) => border(id, sized(id))),
  ...['layout-game', 'layout-cam-16x9'].map((id) => border(`${id} bleed 64`, sized(id, {bleed: 64}))),
  // Sizes of a buyer's own on the grid, in the smallest bleed that takes them: there the top sheets come down.
  ...[[1452, 562], [1408, 794], [1920, 540], [340, 700]].map(([width, height]) => border(`grid ${width}x${height}`, {width, height, bleed: height === 700 ? 60 : 48, ornamentOpenSides: ['top']})),
];
const SIDES = ['left', 'top', 'right', 'bottom'] as const;

test('the paper and its shadow go as far as each piece says, and stay in the file', () => {
  for (const drawn of PIECES) {
    const points = outlinePoints(drawn.markup), reach = reachOf(points, boxOf(drawn), true);
    assert.ok(points.length > 200, `${drawn.name}: ${points.length} points`);
    for (const side of SIDES) {
      assert.ok(reach[side] <= drawn.reach[side] + 0.5, `${drawn.name} ${side}: ${reach[side].toFixed(1)} px, the piece says ${drawn.reach[side]}`);
      assert.ok(reach[side] <= drawn.bleed + 0.5, `${drawn.name} ${side}: ${reach[side].toFixed(1)} px in a bleed of ${drawn.bleed}`);
    }
  }
});

test('beside a neighbour the paper keeps to its half of the gutter, and the frames of the grid never touch', () => {
  const {game, cam, chat: talk, bars} = STREAM_LAYOUT_16X9;
  const edges = (id: string, at: {x: number; y: number}, drawn: Drawn) => {
    const {left, top, right, bottom} = reachOf(outlinePoints(drawn.markup), boxOf(drawn));
    return {id, left: at.x - left, top: at.y - top, right: at.x + drawn.width + right, bottom: at.y + drawn.height + bottom};
  };
  const builds = ['news', 'blue', 'xerox'];
  const on = {
    game: edges('game', game.box, border('game', sized('layout-game', {bleed: 64}))), cam: edges('cam', cam.box, border('cam', sized('layout-cam-16x9', {bleed: 64}))),
    chat: edges('chat', talk.box, chat('chat', sized('layout-chat-lg'))), bars: bars.map(({box}, i) => edges(builds[i], box, block('bar', sized('layout-bar', {build: builds[i]})))),
  };
  const across = (a: {id: string; right: number}, b: {id: string; left: number}) => assert.ok(b.left - a.right >= 4, `${a.id} and ${b.id}: ${(b.left - a.right).toFixed(1)} px`);
  const below = (a: {id: string; bottom: number}, b: {id: string; top: number}) => assert.ok(b.top - a.bottom >= 4, `${a.id} over ${b.id}: ${(b.top - a.bottom).toFixed(1)} px`);
  across(on.game, on.cam);
  across(on.game, on.chat);
  below(on.cam, on.chat);
  on.bars.forEach((bar) => below(on.game, bar));
  across(on.bars[0], on.bars[1]);
  across(on.bars[1], on.bars[2]);
  across(on.bars[2], on.chat);
});

/** Sheets laid over an area: the outlines, in drawing order, that hold all four of its corners. */
const holds = (points: readonly {x: number; y: number}[], x: number, y: number) => {
  let inside = false;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
};
const corners = ({x, y, width, height}: {x: number; y: number; width: number; height: number}) => [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];

/** WCAG contrast of two opaque colors. */
const contrast = (a: string, b: string) => {
  const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
/** The text colors the kit is sold with: paper on the toner, toner on the papers. */
const LIGHT_TEXT = '#F4F3EF', DARK_TEXT = '#1B191A';

test('every text area lies whole on its slip, and dark text reads on it', () => {
  // The tall boxes are where a slip that turned as much as on a bar would leave its text.
  const tall: [string, Record<string, unknown>][] = [[240, 1200], [480, 940], [640, 1700]].map(([width, height]) => ['', {width, height, bleed: 64, build: 'label'}]);
  tall.push(['', {width: 456, height: 1400, bleed: 64, build: 'news'}]);
  for (const [id, more] of [...BLOCKS, ...tall]) {
    const input = id ? sized(id, more) : more, props = cutPasteZineBlockSchema.parse(input), {markup} = block(id, input), points = outlinePoints(markup).filter(({shadow, fill}) => !shadow && fill.startsWith('#'));
    const {name, label} = blockTexts(props), sheets = runs(points);
    for (const area of [name, ...(label ? [label] : [])]) {
      const where = `${id} ${JSON.stringify(more)}: ${JSON.stringify(area)}`, moved = {...area, x: area.x + props.bleed, y: area.y + props.bleed};
      // The sheet on top of all that hold the area. It is a slip cut for it, not the paper under everything; on a cutout, the disc round the square.
      const slip = sheets.filter((sheet) => corners(moved).every(([x, y]) => holds(sheet, x, y))).pop();
      assert.ok(slip && spanOf(slip) < (props.shape === 'circle' ? area.width * Math.SQRT2 + 10 : area.width + 40), `${where} is off its slip`);
      assert.ok(contrast(DARK_TEXT, slip[0].fill) >= 7, `${where}: ${contrast(DARK_TEXT, slip[0].fill).toFixed(1)} on ${slip[0].fill}`);
    }
  }
});
const spanOf = (sheet: readonly {x: number}[]) => Math.max(...sheet.map((p) => p.x)) - Math.min(...sheet.map((p) => p.x));
const runs = (points: readonly OutlinePoint[]) => {
  const sheets: OutlinePoint[][] = [];
  points.forEach((point, i) => (i && points[i - 1].sheet === point.sheet ? sheets[sheets.length - 1].push(point) : sheets.push([point])));
  return sheets;
};

test('chat: the text area is flat toner, the same in the four prints, and nothing is drawn over it', () => {
  for (const {id} of sizesForKind('chat')) {
    const props = cutPasteZineChatSchema.parse(sized(id)), area = chatText(props);
    const flat = Array.from({length: 32}, (_, i) => chat(id, sized(id), i * 7.5)).map(({markup}) => {
      const found = [...markup.matchAll(/<path d="(M[^"]+z)" fill="(#1[0-9A-F]{5})" \/><\/g>/g)];
      assert.equal(found.length, 1, id);
      return {d: found[0][1], fill: found[0][2], markup};
    });
    assert.equal(new Set(flat.map(({d}) => d)).size, 1, `${id}: one middle for every print`);
    assert.ok(contrast(LIGHT_TEXT, flat[0].fill) >= 12, `${id}: ${contrast(LIGHT_TEXT, flat[0].fill).toFixed(1)} on ${flat[0].fill}`);
    const middle = [...flat[0].d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({x: Number(m[1]), y: Number(m[2])}));
    for (const [x, y] of corners(area)) assert.ok(holds(middle, x, y), `${id}: ${x} ${y} is off the flat toner`);
    // What comes after the middle is the strip pulled off the top, down to its thinned ply: it stays above the text.
    const strip = runs(outlinePoints(flat[0].markup)).slice(-3).flat(), lowest = Math.max(...strip.map(({y}) => y)) - props.bleed;
    assert.ok(strip.length > 100 && lowest > 0 && lowest < area.y, `${id}: the strip reaches ${lowest.toFixed(1)}, the text starts at ${area.y}`);
  }
});

test('no paper and no shadow falls in the window of a frame', () => {
  for (const {id} of sizesForKind('border')) {
    const props = cutPasteZineFrameSchema.parse(sized(id)), {markup} = border(id, sized(id)), {x, y, width, height} = frameWindow(props), piece = framePiece(props);
    const clip = /<clipPath id="[^"]+win"><path clip-rule="evenodd" d="([^"]+)"\/><\/clipPath>/.exec(markup)?.[1] ?? '', window = clip.slice(clip.indexOf('z') + 1);
    const at = piece === 'game' ? {x: 52, y: 82} : piece === 'cam' ? {x: 1518, y: 82} : {x: 0, y: 0};
    const expected = piece === 'round' ? `M0 ${width / 2}a${width / 2} ${width / 2} 0 1 0 ${width} 0a${width / 2} ${width / 2} 0 1 0 ${-width} 0z`
      : piece === 'screen' ? `M${SCREEN_HOLE} ${SCREEN_HOLE}H${props.width - SCREEN_HOLE}V${props.height - SCREEN_HOLE}H${SCREEN_HOLE}z`
        : `M${x + at.x} ${y + at.y}h${width}v${height}h${-width}z`;
    assert.equal(window, expected, id);
    // Everything drawn is inside the group that carries the cut.
    assert.match(markup, /<\/defs><g clip-path="url\(#[^"]+win\)">.*<\/g><\/g><\/g><\/svg>/s, id);
  }
  const papers = outlinePoints(border('fullscreen', sized('fullscreen')).markup);
  const depth = Math.max(...papers.map(({x, y, shadow}) => Math.min(x, y, 1920 - x, 1080 - y) + shadow * 0.85));
  assert.ok(depth > 50 && depth <= SCREEN_HOLE, `the paper comes ${depth.toFixed(1)} px in`);
});

test('a file without bleed holds its paper whole, and its shadow but for the last 2 px, where it is all but gone', () => {
  for (const input of [sized('twitch-panel'), sized('circle', {bleed: 0}), sized('circle-sm', {bleed: 0})]) {
    const props = cutPasteZineBlockSchema.parse(input), drawn = block('flat', input), points = outlinePoints(drawn.markup), file = {x: 0, y: 0, width: props.width, height: props.height};
    const paper = reachOf(points, file), shadow = reachOf(points, file, true);
    assert.equal(blockDrawing(props).x, 12);
    for (const side of SIDES) assert.ok(paper[side] <= 0 && shadow[side] <= 2, `${props.width}x${props.height} ${side}: ${paper[side].toFixed(1)}, ${shadow[side].toFixed(1)}`);
  }
});
