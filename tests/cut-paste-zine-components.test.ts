import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CutPasteZineLoopFrame, cutPasteZineLoopSchema} from '../src/backgrounds/CutPasteZineLoop';
import {PILES, PILE_SHEETS, pileAt, type PileSheet} from '../src/backgrounds/cut-paste-zine/falls';
import {drawMat, drawPileSheet, poseSheet} from '../src/backgrounds/cut-paste-zine/mat';
import {getCutPasteZineScene} from '../src/backgrounds/cut-paste-zine/scene';
import {CutPasteZineBlockFrame} from '../src/overlays/cut-paste-zine/CutPasteZineBlock';
import {CutPasteZineChatFrame} from '../src/overlays/cut-paste-zine/CutPasteZineChat';
import {CutPasteZineFrameArt} from '../src/overlays/cut-paste-zine/CutPasteZineFrame';
import {drawChatSheet} from '../src/overlays/cut-paste-zine/chat-sheet';
import {drawDisc} from '../src/overlays/cut-paste-zine/disc';
import {drawCameraFrame, drawGameFrame} from '../src/overlays/cut-paste-zine/frame-grid';
import {drawScreenFrame} from '../src/overlays/cut-paste-zine/frame-screen';
import {drawFrame, drawRoundFrame} from '../src/overlays/cut-paste-zine/frame-sheet';
import {cutPasteZineBlockSchema} from '../src/overlays/cut-paste-zine/layout-block';
import {cutPasteZineChatSchema} from '../src/overlays/cut-paste-zine/layout-chat';
import {cutPasteZineFrameSchema} from '../src/overlays/cut-paste-zine/layout-frame';
import {SHARED_DEFS} from '../src/overlays/cut-paste-zine/print';
import {drawStrip} from '../src/overlays/cut-paste-zine/strip';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

// The approved drawings are held by their own functions (cut-paste-zine-art and -background). This file holds
// the way from there to the screen: that each component shows the drawing its props and its frame ask for.

const FRAMES = 480;
type Input = Record<string, unknown>;
const sized = (id: string, more: Input = {}): Input => ({...sizeProps(getSize(id)), ...more});
const chat = (input: Input) => (frame: number) => renderToStaticMarkup(createElement(CutPasteZineChatFrame, {props: cutPasteZineChatSchema.parse(input), frame, durationInFrames: FRAMES}));
const block = (input: Input) => (frame: number) => renderToStaticMarkup(createElement(CutPasteZineBlockFrame, {props: cutPasteZineBlockSchema.parse(input), frame, durationInFrames: FRAMES}));
const border = (input: Input) => (frame: number) => renderToStaticMarkup(createElement(CutPasteZineFrameArt, {props: cutPasteZineFrameSchema.parse(input), frame, durationInFrames: FRAMES}));
const table = (input: Input = {}) => (frame: number) => renderToStaticMarkup(createElement(CutPasteZineLoopFrame, {props: cutPasteZineLoopSchema.parse(input), frame, durationInFrames: FRAMES}));

/** What a component puts in its canvas, moved to where the box starts in the file. */
const placed = (at: number, drawing: string) => `<g transform="translate(${at} ${at})">${SHARED_DEFS}${drawing}</g>`;
const NEWS = {name: {x: 30, y: 51, width: 310, height: 44}, label: {x: 24, y: 15, width: 178, height: 21}};
const LABEL = {name: {x: 50, y: 23, width: 352, height: 50}, label: null};
const SHOWN: Record<string, [show: (frame: number) => string, at: number, draw: (copy: number) => string]> = {
  chat: [chat(sized('layout-chat-lg')), 32, (copy) => drawChatSheet({w: 364, h: 710, copy}, {area: {x: 28, y: 58, width: 308, height: 508}, tear: 153})],
  strip: [block(sized('layout-bar')), 32, (copy) => drawStrip('news', {w: 456, h: 112, copy}, NEWS)],
  label: [block(sized('label')), 24, (copy) => drawStrip('label', {w: 480, h: 96, copy}, LABEL)],
  disc: [block(sized('circle-sm')), 24, (copy) => drawDisc({w: 160, copy}, {radius: 64, ring: 13})],
  single: [border(sized('webcam-16x9')), 48, (copy) => drawFrame({w: 640, h: 360, copy})],
  round: [border(sized('webcam-round')), 48, (copy) => drawRoundFrame({w: 400, copy})],
  screen: [border(sized('fullscreen')), 0, (copy) => drawScreenFrame({w: 1920, h: 1080, copy})],
  game: [border(sized('layout-game', {bleed: 64})), 64, (copy) => drawGameFrame({w: 1408, h: 792, copy})],
  camera: [border(sized('layout-cam-16x9', {bleed: 64})), 64, (copy) => drawCameraFrame({w: 340, h: 192, copy})],
};
for (const [name, [show, at, draw]] of Object.entries(SHOWN)) {
  test(`${name}: the component shows the approved drawing, and all four prints of it`, () => {
    const prints = [0, 1, 2, 3].map((copy) => placed(at, draw(copy))), seen = new Set<number>();
    for (let frame = 0; frame < FRAMES; frame += 15) {
      const markup = show(frame), print = prints.findIndex((drawing) => markup.includes(drawing));
      assert.notEqual(print, -1, `frame ${frame} shows none of the prints`);
      seen.add(print);
    }
    assert.equal(seen.size, 4);
  });
}

test('two files that differ only in their bleed never lend each other a drawing', () => {
  const pairs: [string, (frame: number) => string, string, (frame: number) => string, string][] = [
    ['disc', block(sized('circle-sm')), placed(24, drawDisc({w: 160, copy: 0}, {radius: 64, ring: 13})),
      block({width: 184, height: 184, bleed: 0, shape: 'circle'}), placed(12, drawDisc({w: 160, copy: 0, flat: true}, {radius: 64, ring: 13}))],
    ['label', block({width: 296, height: 136, bleed: 24}), placed(24, drawStrip('label', {w: 296, h: 136, copy: 0}, {name: {x: 50, y: 23, width: 168, height: 90}, label: null})),
      block(sized('twitch-panel')), placed(12, drawStrip('label', {w: 296, h: 136, copy: 0, flat: true}, {name: {x: 50, y: 23, width: 168, height: 90}, label: null}))],
    ['game', border(sized('layout-game')), placed(48, drawGameFrame({w: 1408, h: 792}, 16)), border(sized('layout-game', {bleed: 64})), placed(64, drawGameFrame({w: 1408, h: 792}))],
    ['camera', border(sized('layout-cam-16x9')), placed(48, drawCameraFrame({w: 340, h: 192}, 13)), border(sized('layout-cam-16x9', {bleed: 64})), placed(64, drawCameraFrame({w: 340, h: 192}))],
  ];
  for (const [name, one, first, other, second] of pairs) {
    assert.ok(one(0).includes(first), `${name}: the first`);
    assert.ok(other(0).includes(second), `${name}: the second`);
    assert.ok(one(0).includes(first), `${name}: the first again`);
    assert.notEqual(first.slice(first.indexOf('<defs>')), second.slice(second.indexOf('<defs>')), name);
  }
});

const SHEETS = Object.keys(PILE_SHEETS) as PileSheet[];
test('the table shows its mat and its piles, each sheet at its pose over its own shadow, for the seed it is given', () => {
  const sheets = Object.fromEntries(SHEETS.map((id) => [id, drawPileSheet(id)]));
  // Step 7 of 96 has a sheet in the air; seeds 1 and 2 take turns, so neither shows the other's mat.
  for (const [seed, step] of [[1, 0], [2, 0], [1, 7], [2, 7]]) {
    const props = cutPasteZineLoopSchema.parse({seed}), markup = table({seed})(step * 5);
    const mat = drawMat(seed, getCutPasteZineScene(props, 0, FRAMES).filter(({kind}) => kind === 'loose'));
    assert.ok(markup.includes(`${SHARED_DEFS}<defs>${mat.defs}${SHEETS.map((id) => sheets[id].defs).join('')}</defs>${mat.body}`), `seed ${seed}: the mat`);
    const posed = PILES.flatMap((pile) => pileAt(pile, step, 8));
    assert.equal(posed.length, step ? 7 : 6);
    // The names of the blurs are the component's; what they hold is not.
    const bare = (text: string) => text.replace(/<filter id="[^"]+"/g, '<filter').replace(/ filter="url\(#[^)]+\)"/g, '');
    const drawn = bare(posed.map((pose) => poseSheet(pose.sheet, pose, sheets[pose.sheet], 'any')).join(''));
    const after = markup.slice(markup.indexOf(mat.body) + mat.body.length, markup.lastIndexOf('</svg>'));
    // The scene carries whole angles and the component takes the resting one off again: a hair of rounding, never seen at two decimals.
    assert.equal(bare(after), drawn, `seed ${seed}, step ${step}: the piles`);
  }
});

const ALL: [string, (frame: number) => string][] = [
  ...sizesForKind('chat').map(({id}): [string, (frame: number) => string] => [id, chat(sized(id))]),
  ...sizesForKind('block').map(({id}): [string, (frame: number) => string] => [id, block(sized(id))]),
  ...['blue', 'xerox'].flatMap((build) => ['layout-bar', 'lower-third'].map((id): [string, (frame: number) => string] => [`${id} ${build}`, block(sized(id, {build}))])),
  ...sizesForKind('border').map(({id}): [string, (frame: number) => string] => [id, border(sized(id))]),
  ...['layout-game', 'layout-cam-16x9'].map((id): [string, (frame: number) => string] => [`${id} bleed 64`, border(sized(id, {bleed: 64}))]),
  // Where a rule of the drawing changes: a wide window turns less, a low one has a short toner band, a file without bleed no shadow.
  ['game 1800x700', border({width: 1800, height: 700, bleed: 64, ornamentOpenSides: ['top']})],
  ['game 1300x380', border({width: 1300, height: 380, bleed: 64, ornamentOpenSides: ['top']})],
  ['camera 640x360', border({width: 640, height: 360, bleed: 64, ornamentOpenSides: ['top']})],
  ['circle bleed 0', block(sized('circle', {bleed: 0}))],
  ['circle-sm bleed 0', block(sized('circle-sm', {bleed: 0}))],
  ['label 480x1000', block({width: 480, height: 1000, bleed: 48, build: 'label'})],
  ...['pink', 'blue', 'black'].flatMap((alert) => ['rest', 'step 7'].map((at): [string, (frame: number) => string] => {
    const show = block(sized('layout-bar', {alert, bleed: 48, durationSeconds: 5}));
    return [`alert ${alert} ${at}`, (frame) => show(frame || 80)];
  })),
  ['table', table()], ['table step 7', table()], ['table seed 2', table({seed: 2})],
  ['waiting', table({scene: 'waiting'})], ['waiting step 7', table({scene: 'waiting'})], ['waiting seed 2', table({scene: 'waiting', seed: 2})],
  // The other three prints of the zine, by the first frame that shows each.
  ...[15, 45, 60].map((frame): [string, (frame: number) => string] => [`waiting frame ${frame}`, () => table({scene: 'waiting'})(frame)]),
];
const markupOf = ([name, show]: [string, (frame: number) => string]) => show(name.endsWith('step 7') ? 35 : 0);

test('every filter, clip and shape a file names is in the file, once', () => {
  for (const file of ALL) {
    const markup = markupOf(file), ids = [...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]), known = new Set(ids);
    assert.equal(known.size, ids.length, `${file[0]}: ${ids.filter((id, i) => ids.indexOf(id) !== i).slice(0, 3)}`);
    const named = [...markup.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    assert.ok(named.length > 20, file[0]);
    assert.deepEqual(named.filter((id) => !known.has(id)), [], file[0]);
  }
});

test('two files on one page never share the name of a different drawing', () => {
  const contents = new Map<string, {name: string; tag: string}>();
  // A page never holds the tables of two seeds. The shared defs are the same in every file.
  for (const file of ALL.filter(([name]) => !name.startsWith('table seed'))) {
    for (const [tag, id] of markupOf(file).matchAll(/<(?:path|clipPath|filter|pattern|linearGradient|radialGradient) id="([^"]+)"[^>]*>(?:<use [^>]*>|<feGaussianBlur [^>]*>)?/g)) {
      const known = contents.get(id);
      assert.ok(!known || known.tag === tag, `${id} is one thing in ${known?.name} and another in ${file[0]}`);
      contents.set(id, {name: file[0], tag});
    }
  }
  assert.ok(contents.size > 500);
});

/**
 * Every file, as it was last looked at. UPDATE_SNAPSHOTS=1 writes it again: for a change of the drawing
 * that was meant, and seen on an enlarged still.
 */
test('every file draws what it drew when it was last looked at', () => {
  const at = new URL('./__snapshots__/cut-paste-zine-files.json', import.meta.url);
  const now = Object.fromEntries(ALL.map((file) => [file[0], createHash('sha256').update(markupOf(file)).digest('hex')]));
  if (process.env.UPDATE_SNAPSHOTS === '1') writeFileSync(at, `${JSON.stringify(now, null, 2)}\n`);
  assert.deepEqual(now, JSON.parse(readFileSync(at, 'utf8')));
});
