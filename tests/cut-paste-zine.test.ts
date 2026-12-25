import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {CutPasteZineLoopFrame, cutPasteZineLoopSchema} from '../src/backgrounds/CutPasteZineLoop';
import {drawingOf, getCutPasteZineScene} from '../src/backgrounds/cut-paste-zine/scene';
import {getLayoutOf, getMaskOf, getMotionOf, overlayCatalog} from '../src/catalog';
import {CutPasteZineBlockFrame} from '../src/overlays/cut-paste-zine/CutPasteZineBlock';
import {CutPasteZineChatFrame} from '../src/overlays/cut-paste-zine/CutPasteZineChat';
import {CutPasteZineFrameArt} from '../src/overlays/cut-paste-zine/CutPasteZineFrame';
import {TURN_REF, turnFor} from '../src/overlays/cut-paste-zine/layout';
import {
  blockDrawing, blockPiece, blockReach, blockTexts, cutPasteZineBlockSchema, discGeometry, getCutPasteZineBlockLayout, slipAreas,
} from '../src/overlays/cut-paste-zine/layout-block';
import {chatReach, chatTear, cutPasteZineChatSchema, getCutPasteZineChatLayout} from '../src/overlays/cut-paste-zine/layout-chat';
import {
  cutPasteZineFrameSchema, framePiece, frameReach, frameWindow, getCutPasteZineFrameLayout, getCutPasteZineMask, topFold,
} from '../src/overlays/cut-paste-zine/layout-frame';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

// The geometry, the refusals and the frame-to-drawing rule of the Cut and Paste Zine kit, with the approved
// numbers written out. What each piece draws inside it has tests of its own.

const sized = (id: string, more: Record<string, unknown> = {}) => ({...sizeProps(getSize(id)), ...more});
const chat = (input: Record<string, unknown> = {}) => cutPasteZineChatSchema.parse(input);
const block = (input: Record<string, unknown> = {}) => cutPasteZineBlockSchema.parse(input);
const frame = (input: Record<string, unknown> = {}) => cutPasteZineFrameSchema.parse(input);
const box = ({x, y, width, height}: {x: number; y: number; width: number; height: number}) => [x, y, width, height];
const sides = ({left, top, right, bottom}: {left: number; top: number; right: number; bottom: number}) => [left, top, right, bottom];

type Parser = {safeParse: (input: unknown) => {success: boolean; error?: {issues: {path: PropertyKey[]; message: string}[]}}};
/** The refusals of some props, as "field: message". */
const refusals = (schema: Parser, input: Record<string, unknown>) =>
  (schema.safeParse(input).error?.issues ?? []).map(({path, message}) => `${path.join('.')}: ${message}`);
const refuses = (schema: Parser, input: Record<string, unknown>, ...expected: RegExp[]) => {
  const got = refusals(schema, input);
  assert.equal(got.length, expected.length, `${JSON.stringify(input)}: ${got.join(' | ') || 'accepted'}`);
  expected.forEach((pattern, i) => assert.match(got[i]!, pattern));
};
const accepts = (schema: Parser, input: Record<string, unknown>) => assert.deepEqual(refusals(schema, input), [], JSON.stringify(input));
/** A bleed 2 px short is refused with the bleed that holds the piece, and that one is accepted. */
const needsBleed = (schema: Parser, input: Record<string, unknown>, need: number) => {
  refuses(schema, {...input, bleed: need - 2}, new RegExp(`^bleed: .*the bleed is ${need - 2} px: use bleed ${need} or more\\.$`));
  accepts(schema, {...input, bleed: need});
};

test('every named size is accepted as it is sold', () => {
  for (const [schema, kind] of [[cutPasteZineChatSchema, 'chat'], [cutPasteZineBlockSchema, 'block'], [cutPasteZineFrameSchema, 'border']] as const) {
    for (const {id} of sizesForKind(kind)) accepts(schema, sized(id));
  }
  accepts(cutPasteZineBlockSchema, {shape: 'circle', width: 344, height: 344, bleed: 0});
});

test('a sheet turns as approved up to the approved width, and less on a wider box', () => {
  assert.deepEqual(TURN_REF, {chat: 364, strip: 456, label: 480, frame: 640, game: 1408, cam: 340});
  assert.equal(turnFor(-0.6, 364, 364), -0.6);
  assert.equal(turnFor(0.7, 320, 480), 0.7);
  assert.equal(turnFor(0.7, 960, 480), 0.35);
  // The far end goes down by the same px however wide the sheet is.
  const drop = (width: number) => width * Math.sin((turnFor(0.9, width, TURN_REF.strip) * Math.PI) / 180);
  for (const width of [456, 700, 1200, 2400]) assert.ok(Math.abs(drop(width) - 7.16) < 0.01, `${width}: ${drop(width)}`);
});

test('chat: the text area of every named size, from the margin of 28 to above the tear', () => {
  const areas = Object.fromEntries(sizesForKind('chat').map(({id}) => [id, box(getCutPasteZineChatLayout(chat(sized(id))).content)]));
  assert.deepEqual(areas, {
    'chat-compact': [60, 78, 304, 330], 'chat-standard': [60, 81, 344, 426], 'chat-tall': [60, 92, 344, 584],
    'chat-column': [60, 92, 392, 800], 'chat-vertical': [60, 84, 904, 456],
    'layout-chat': [60, 85, 308, 460], 'layout-chat-tall': [60, 92, 308, 774], 'layout-chat-lg': [60, 90, 308, 508],
  });
  assert.deepEqual([300, 446, 448, 710, 780, 782, 1016].map(chatTear), [96, 96, 96, 153, 168, 168, 168]);
});

test('chat: a box too small for the messages or a bleed too small for the paper is refused with the way out', () => {
  accepts(cutPasteZineChatSchema, {width: 216, height: 266});
  refuses(cutPasteZineChatSchema, {width: 214, height: 266}, /^width: This box leaves 158×121 px for the messages, below the 160×120 px minimum: enlarge the box \(chat-compact is 360×480\)\.$/);
  refuses(cutPasteZineChatSchema, {width: 216, height: 264}, /^height: This box leaves 160×119 px for the messages/);
  needsBleed(cutPasteZineChatSchema, {}, 30);
  assert.deepEqual(sides(chatReach({width: 364, height: 1080})), [15, 0, 22, 30]);
  // 1000 px taller, a sheet turned by 0.6 degrees leans 10.5 px further out.
  assert.deepEqual(sides(chatReach({width: 364, height: 2080})), [26, 0, 33, 30]);
  assert.equal(getCutPasteZineChatLayout(chat()).outset, 30);
  refuses(cutPasteZineChatSchema, {width: 3840, height: 300}, /^width: The final file would be 3904×364 px/);
});

test('block: each named size takes its papers by its box, never by its bleed', () => {
  const pieces = Object.fromEntries(sizesForKind('block').map(({id}) => [id, blockPiece(block(sized(id)))]));
  assert.deepEqual(pieces, {
    'label-sm': 'label', label: 'label', 'lower-third': 'news', title: 'label', card: 'label', square: 'label', list: 'label',
    'layout-bar': 'news', 'circle-sm': 'disc', circle: 'disc', 'circle-lg': 'disc', 'twitch-panel': 'label',
  });
  assert.equal(blockPiece(block(sized('layout-bar', {bleed: 48}))), 'news');
  assert.equal(blockPiece(block({width: 456, height: 114})), 'label');
  assert.equal(blockPiece(block({width: 458, height: 112})), 'label');
  for (const build of ['news', 'blue', 'xerox', 'label'] as const) assert.equal(blockPiece(block(sized('layout-bar', {build}))), build);
});

test('block: the slips of a strip and of a label', () => {
  const areas = (piece: 'news' | 'blue' | 'xerox' | 'label', width: number, height: number) => {
    const {label, name} = slipAreas(piece, width, height);
    return [label && box(label), box(name)];
  };
  assert.deepEqual(areas('news', 456, 112), [[24, 15, 178, 21], [30, 51, 310, 44]]);
  assert.deepEqual(areas('blue', 456, 112), [[24, 15, 160, 21], [30, 51, 258, 44]]);
  assert.deepEqual(areas('xerox', 456, 112), [[24, 15, 134, 21], [30, 51, 274, 44]]);
  assert.deepEqual(areas('label', 480, 96), [null, [50, 23, 352, 50]]);
  assert.deepEqual(areas('label', 320, 80), [null, [50, 23, 192, 34]]);
  assert.deepEqual(areas('label', 320, 78), [null, [34, 15, 236, 48]]);
  assert.deepEqual(areas('label', 320, 64), [null, [34, 15, 236, 34]]);
  // The file reports the slip for the name, moved by the bleed.
  assert.deepEqual(box(getCutPasteZineBlockLayout(block(sized('layout-bar'))).content), [62, 83, 310, 44]);
  assert.deepEqual(box(blockTexts(block(sized('layout-bar'))).label!), [24, 15, 178, 21]);
});

test('block: the text of a round cutout goes in the square inside its white disc', () => {
  const read = (width: number) => { const {ring, radius, text} = discGeometry(width); return [ring, radius, ...box(text)].map((value) => Math.round(value * 100) / 100); };
  assert.deepEqual(read(160), [13, 64, 35, 35, 90, 90]);
  assert.deepEqual(read(238), [13, 103, 47, 47, 144, 144]);
  assert.deepEqual(read(240), [21.28, 95.72, 53, 53, 134, 134]);
  assert.deepEqual(read(320), [23.04, 133.96, 66, 66, 188, 188]);
  assert.deepEqual(read(480), [26.56, 210.44, 92, 92, 296, 296]);
  assert.deepEqual(box(getCutPasteZineBlockLayout(block(sized('circle'))).content), [98, 98, 188, 188]);
});

test('block: what a build cannot be pasted for is refused with the way out', () => {
  for (const build of ['news', 'blue', 'xerox', 'label']) {
    refuses(cutPasteZineBlockSchema, sized('circle', {build}), new RegExp(`^build: A circle is always the round cutout and has no ${build} build: use build auto, or shape rectangle\\.$`));
  }
  for (const build of ['blue', 'xerox']) {
    accepts(cutPasteZineBlockSchema, {build, width: 480, height: 240});
    refuses(cutPasteZineBlockSchema, {build, width: 478, height: 240}, new RegExp(`^build: The ${build} build is a strip, at least twice as wide as it is tall \\(the box is 478×240\\): use build label or news, or a wider box`));
  }
  accepts(cutPasteZineBlockSchema, {build: 'news', width: 478, height: 240});
  accepts(cutPasteZineBlockSchema, {build: 'news', width: 240, height: 112});
  refuses(cutPasteZineBlockSchema, {build: 'news', width: 238, height: 112}, /^width: A strip needs 240 px or more for the slip of its label \(the box is 238 px wide\): use build label or a wider box/);
  accepts(cutPasteZineBlockSchema, {width: 238, height: 112});
  refuses(cutPasteZineBlockSchema, {shape: 'circle', width: 320, height: 300}, /^shape: A circle needs equal width and height/);
  refuses(cutPasteZineBlockSchema, {width: 3840, height: 300}, /^width: The final file would be 3904×364 px/);
});

test('block: a text area below 60×24 is refused with the way out', () => {
  accepts(cutPasteZineBlockSchema, {width: 144, height: 54});
  refuses(cutPasteZineBlockSchema, {width: 142, height: 54}, /^width: This box leaves 58×24 px for the text, below the 60×24 px minimum: enlarge the box \(label-sm is 320×64\)\.$/);
  refuses(cutPasteZineBlockSchema, {width: 144, height: 52}, /^height: This box leaves 60×22 px for the text/);
  accepts(cutPasteZineBlockSchema, {build: 'news', width: 456, height: 92});
  refuses(cutPasteZineBlockSchema, {build: 'news', width: 456, height: 90}, /^height: .*\(layout-bar is 456×112\)\.$/);
  accepts(cutPasteZineBlockSchema, {shape: 'circle', width: 118, height: 118});
  refuses(cutPasteZineBlockSchema, {shape: 'circle', width: 116, height: 116}, /^width: .*\(circle-sm is 160×160\)\.$/);
});

test('block: how far each piece goes past its box, and the bleed it asks for', () => {
  const reach = (input: Record<string, unknown>) => sides(blockReach(block(input)));
  assert.deepEqual(reach(sized('layout-bar')), [7, 11, 21, 19]);
  assert.deepEqual(reach(sized('layout-bar', {build: 'blue'})), [11, 1, 14, 18]);
  assert.deepEqual(reach(sized('layout-bar', {build: 'xerox'})), [8, 8, 15, 26]);
  assert.deepEqual(reach(sized('label-sm')), [5, 7, 12, 19]);
  assert.deepEqual(reach(sized('label')), [5, 10, 18, 24]);
  assert.deepEqual(reach(sized('title')), [10, 10, 21, 30]);
  assert.deepEqual(reach(sized('circle-sm')), [6, 3, 9, 12]);
  assert.deepEqual(reach(sized('circle')), [7, 12, 17, 19]);
  // Where the smaller drawings and their shorter reach end.
  assert.deepEqual([[480, 78], [480, 80], [480, 160], [482, 160], [480, 162]].map(([width, height]) => blockReach(block({width, height})).bottom), [19, 24, 24, 30, 30]);
  assert.deepEqual([238, 240].map((side) => blockReach(block({shape: 'circle', width: side, height: side})).bottom), [12, 19]);
  // A sheet 1000 px taller leans out at the sides by its own turn.
  assert.deepEqual(sides(blockReach({...block(), height: 1720})), [23, 10, 34, 30]);
  assert.deepEqual((['news', 'blue', 'xerox'] as const).map((build) => sides(blockReach({...block(), build, height: 1300}))), [[23, 11, 37, 19], [22, 1, 25, 18], [26, 8, 33, 26]]);
  needsBleed(cutPasteZineBlockSchema, {}, 30);
  needsBleed(cutPasteZineBlockSchema, {width: 480, height: 96}, 24);
  needsBleed(cutPasteZineBlockSchema, {width: 456, height: 112}, 22);
  needsBleed(cutPasteZineBlockSchema, {width: 456, height: 112, build: 'xerox'}, 26);
  needsBleed(cutPasteZineBlockSchema, {width: 160, height: 160, shape: 'circle'}, 12);
  assert.deepEqual(['layout-bar', 'label-sm', 'label', 'title', 'circle-sm', 'circle-lg'].map((id) => getCutPasteZineBlockLayout(block(sized(id))).outset), [21, 19, 24, 30, 12, 19]);
});

test('block: a file without bleed holds a label or a cutout drawn 12 px in, and no other paper', () => {
  const panel = block(sized('twitch-panel'));
  assert.deepEqual(box(blockDrawing(panel)), [12, 12, 296, 136]);
  const layout = getCutPasteZineBlockLayout(panel);
  assert.deepEqual([layout.canvas.width, layout.canvas.height, layout.outset], [320, 160, 0]);
  assert.deepEqual(box(layout.content), [62, 35, 168, 90]);
  assert.deepEqual(box(blockDrawing(block(sized('label')))), [0, 0, 480, 96]);
  accepts(cutPasteZineBlockSchema, {width: 504, height: 184, bleed: 0});
  refuses(cutPasteZineBlockSchema, {width: 506, height: 184, bleed: 0}, /^bleed: .*use bleed 30 or more\.$/);
  refuses(cutPasteZineBlockSchema, {width: 504, height: 186, bleed: 0}, /^bleed: .*use bleed 30 or more\.$/);
  refuses(cutPasteZineBlockSchema, sized('layout-bar', {bleed: 0}), /^bleed: .*use bleed 22 or more\.$/);
  const flat = block({shape: 'circle', width: 344, height: 344, bleed: 0});
  assert.deepEqual(box(blockTexts(flat).name), [78, 78, 188, 188]);
  // Any bleed brings the shadow back, so it has to hold it.
  refuses(cutPasteZineBlockSchema, sized('twitch-panel', {bleed: 2}), /^bleed: .*use bleed 24 or more\.$/);
});

test('frame: the piece, the window and the reach of every named size', () => {
  const rows = Object.fromEntries(sizesForKind('border').map(({id}) => {
    const props = frame(sized(id)), layout = getCutPasteZineFrameLayout(props);
    return [id, [framePiece(props), ...sides(frameReach(props)), layout.outset]];
  }));
  const single = ['single', 44, 40, 48, 48, 48], round = ['round', 35, 35, 43, 44, 44];
  assert.deepEqual(rows, {
    'webcam-16x9': single, 'webcam-16x9-lg': single, 'webcam-4x3': single, 'webcam-square': single, 'webcam-vertical': single, gameplay: single,
    'webcam-round-sm': round, 'webcam-round': round, 'webcam-round-lg': round,
    // By its id a grid size has 48 px of bleed, and its top folds back into it.
    'layout-game': ['game', 41, 46, 48, 48, 48], 'layout-cam': ['cam', 26, 46, 47, 48, 48], 'layout-cam-16x9': ['cam', 25, 46, 46, 48, 48],
    fullscreen: ['screen', 0, 0, 0, 0, 0], 'fullscreen-vertical': ['screen', 0, 0, 0, 0, 0],
  });
  const areas = (id: string) => { const {content, hole} = getCutPasteZineFrameLayout(frame(sized(id))); return [box(content), box(hole!)]; };
  assert.deepEqual(areas('webcam-16x9'), [[48, 48, 640, 360], [48, 48, 640, 360]]);
  assert.deepEqual(areas('webcam-round'), [[48, 48, 400, 400], [107, 107, 282, 282]]);
  assert.deepEqual(areas('fullscreen'), [[66, 66, 1788, 948], [66, 66, 1788, 948]]);
  assert.deepEqual([frameWindow(frame(sized('webcam-round'))).radius, frameWindow(frame(sized('webcam-16x9', {radius: 40}))).radius], [200, 0]);
});

test('frame: on the grid the game starts at 1200 px, and a bleed of 64 unfolds both frames', () => {
  const grid = {ornamentOpenSides: ['top'], bleed: 64};
  assert.equal(framePiece(frame({...grid, width: 1200, height: 700})), 'game');
  assert.equal(framePiece(frame({...grid, width: 1198, height: 700})), 'cam');
  assert.equal(framePiece(frame({width: 1200, height: 700})), 'single');
  assert.equal(framePiece(frame({...grid, width: 400, height: 400, shape: 'circle'})), 'round');
  const fold = (id: string, bleed: number) => topFold(frame(sized(id, {bleed})));
  // At 62 the paper ends where the file does: there is nothing to fold.
  assert.deepEqual([48, 50, 60, 62, 64, 80].map((bleed) => fold('layout-game', bleed)), [16, 14, 4, 0, 0, 0]);
  assert.deepEqual([48, 64].map((bleed) => fold('layout-cam-16x9', bleed)), [13, 0]);
  assert.equal(topFold(frame(sized('webcam-16x9'))), 0);
  assert.deepEqual(sides(frameReach(frame(sized('layout-game', {bleed: 64})))), [41, 62, 48, 48]);
  assert.deepEqual(sides(frameReach(frame(sized('layout-cam-16x9', {bleed: 64})))), [25, 59, 46, 48]);
  assert.deepEqual([400, 402].map((width) => frameReach(frame({...grid, width, height: 226})).bottom), [48, 54]);
  // Only the top folds back: the other sides ask for their bleed.
  needsBleed(cutPasteZineFrameSchema, sized('layout-game'), 48);
  needsBleed(cutPasteZineFrameSchema, sized('layout-cam-16x9'), 48);
  needsBleed(cutPasteZineFrameSchema, {}, 48);
  needsBleed(cutPasteZineFrameSchema, sized('webcam-round'), 44);
});

test('frame: a tall frame leans out, and the slip of the top edge leaves a narrow one on the right', () => {
  const reach = (input: Record<string, unknown>) => sides(frameReach(frame({bleed: 100, ...input})));
  assert.deepEqual(reach({width: 360, height: 1900}), [53, 40, 57, 48]);
  assert.deepEqual(reach({width: 1600, height: 1900, ornamentOpenSides: ['top']}), [46, 62, 53, 48]);
  assert.deepEqual(reach({width: 340, height: 1240, ornamentOpenSides: ['top']}), [52, 59, 73, 54]);
  assert.deepEqual([400, 402].map((height) => reach({width: 340, height, ornamentOpenSides: ['top']})[3]), [48, 54]);
  assert.deepEqual([120, 160, 174, 176].map((width) => reach({width, height: 90})[2]), [70, 54, 49, 48]);
});

test('frame: a window below 120×68 is refused with the way out', () => {
  accepts(cutPasteZineFrameSchema, {width: 120, height: 68, bleed: 70});
  refuses(cutPasteZineFrameSchema, {width: 118, height: 68, bleed: 80}, /^width: This box leaves 118×68 px for the window, below the 120×68 px minimum: enlarge the box \(webcam-4x3 is 480×360\)\.$/);
  refuses(cutPasteZineFrameSchema, {width: 120, height: 66, bleed: 80}, /^height: This box leaves 120×66 px for the window/);
  accepts(cutPasteZineFrameSchema, {fit: 'screen', width: 252, height: 200, bleed: 0});
  refuses(cutPasteZineFrameSchema, {fit: 'screen', width: 250, height: 200, bleed: 0}, /^width: This box leaves 118×68 px .*\(fullscreen is 1920×1080\)\.$/);
  refuses(cutPasteZineFrameSchema, {fit: 'screen', width: 1920, height: 1080, bleed: 2}, /^bleed: On a full screen the box is the whole file: use bleed 0/);
  refuses(cutPasteZineFrameSchema, {fit: 'screen', shape: 'circle', width: 1080, height: 1080, bleed: 0}, /^shape: A full screen is rectangular/);
  refuses(cutPasteZineFrameSchema, {shape: 'circle', width: 400, height: 300}, /^shape: A circle needs equal width and height .*webcam-round-sm/);
  refuses(cutPasteZineFrameSchema, {width: 3840, height: 300}, /^width: The final file would be 3936×396 px/);
});

test('frame: only a round camera has an OBS mask, with the radius that tells it apart in a pack', () => {
  const mask = getCutPasteZineMask(frame(sized('webcam-round')));
  assert.deepEqual(mask, {
    width: 400, height: 400, shape: 'circle', radius: 200, fit: 'window', mask: true, bleed: 0, outputFormat: 'png', transparent: true,
  });
  assert.equal(getMaskOf(overlayCatalog.CutPasteZineFrame)?.(frame(sized('webcam-round-lg')))?.radius, 280);
  for (const id of ['webcam-16x9', 'webcam-square', 'layout-game', 'layout-cam-16x9', 'fullscreen']) assert.equal(getCutPasteZineMask(frame(sized(id))), null, id);
  const props = frame(mask!);
  assert.equal(getCutPasteZineMask(props), null);
  const layout = getCutPasteZineFrameLayout(props);
  assert.deepEqual([box(layout.content), layout.hole, layout.outset], [[0, 0, 400, 400], undefined, 0]);
  const svg = renderToStaticMarkup(CutPasteZineFrameArt({props, frame: 0, durationInFrames: 480}));
  assert.match(svg, /<path d="M200 0H200A200 200 [^"]+" fill="#FFFFFF" data-mask="true">/);
  refuses(cutPasteZineFrameSchema, {...mask, bleed: 2}, /^bleed: In the mask the file is the window itself/);
  refuses(cutPasteZineFrameSchema, {...mask, outputFormat: 'webm'}, /^outputFormat: The mask is a still image/);
  refuses(cutPasteZineFrameSchema, {...mask, transparent: false}, /^transparent: The mask needs a transparent background/);
  refuses(cutPasteZineFrameSchema, {...mask, shape: 'rectangle', fit: 'screen'}, /^fit: The mask only applies to fit window/);
});

test('the schemas take what the kit draws and nothing else', () => {
  for (const schema of [cutPasteZineChatSchema, cutPasteZineBlockSchema, cutPasteZineFrameSchema]) {
    const props = schema.parse({});
    assert.deepEqual([props.durationSeconds, props.copies, props.transparent, props.backgroundColor, props.outputFormat], [8, 4, true, '#1F4F43', 'webm']);
    for (const copies of [0, 4, 6]) assert.equal(schema.parse({copies}).copies, copies);
    for (const extra of [{copies: 5}, {copies: 12}, {seed: 1}, {colors: ['#FFFFFF', '#000000']}, {alert: true}]) {
      assert.equal(schema.strict().safeParse(extra).success, false, JSON.stringify(extra));
    }
  }
  for (const field of ['glow', 'halo', 'depth']) {
    accepts(cutPasteZineBlockSchema, {[field]: 0});
    refuses(cutPasteZineBlockSchema, {[field]: 1}, new RegExp(`^${field}: Cut and Paste Zine pieces are paper and draw no \\w+: use ${field} 0\\.$`));
  }
  assert.deepEqual(cutPasteZineLoopSchema.parse({}), {
    durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#1F4F43', outputFormat: 'webm', scene: 'table',
  });
  assert.equal(cutPasteZineLoopSchema.safeParse({transparent: true}).success, false);
  assert.equal(cutPasteZineLoopSchema.safeParse({scene: 'brb'}).success, false);
});

const themed = [overlayCatalog.CutPasteZineChat, overlayCatalog.CutPasteZineBlock, overlayCatalog.CutPasteZineFrame] as const;
test('every named size fits its bleed, and nothing runs on an outline', () => {
  for (const entry of themed) {
    for (const size of sizesForKind(entry.kind)) {
      const props = entry.schema.parse(sizeProps(size)) as Record<string, unknown>, layout = getLayoutOf(entry)!(props);
      assert.ok(layout.outset <= size.bleed, `${size.id}: ${layout.outset} px in a bleed of ${size.bleed}`);
      assert.ok(layout.content.x >= layout.box.x && layout.content.x + layout.content.width <= layout.box.x + layout.box.width, size.id);
      assert.ok(layout.content.y >= layout.box.y && layout.content.y + layout.content.height <= layout.box.y + layout.box.height, size.id);
      assert.deepEqual(getMotionOf(entry)!(props), {strokeSpeed: 0, fillSpeed: 0});
    }
  }
});

/** The keys a root takes over a loop, each with the frame it starts at. */
const keysOf = (at: (frame: number) => {key: string | null}, frames = 480) => {
  const keys = Array.from({length: frames}, (_, index) => at(index).key);
  return keys.map((key, index) => ({key, index})).filter(({key}, index) => key !== keys[index - 1]);
};
/** The first twelve prints of each piece: its seed's own order. */
const ORDERS = {
  chat: '020231213101', news: '020103101202', disc: '031020323123', 'webcam-16x9': '021232130301', 'webcam-round': '021232130301',
  'layout-game': '031013131313', 'layout-cam-16x9': '023021320301', fullscreen: '023020213032',
};
test('the root of each piece is its print: new when the print changes, the same while it repeats', () => {
  const roots = {
    chat: (copies: number) => keysOf((index) => CutPasteZineChatFrame({props: chat({copies}), frame: index, durationInFrames: 480})),
    news: (copies: number) => keysOf((index) => CutPasteZineBlockFrame({props: block(sized('layout-bar', {copies})), frame: index, durationInFrames: 480})),
    disc: (copies: number) => keysOf((index) => CutPasteZineBlockFrame({props: block(sized('circle', {copies})), frame: index, durationInFrames: 480})),
    ...Object.fromEntries((['webcam-16x9', 'webcam-round', 'layout-game', 'layout-cam-16x9', 'fullscreen'] as const).map((id) =>
      [id, (copies: number) => keysOf((index) => CutPasteZineFrameArt({props: frame(sized(id, {copies})), frame: index, durationInFrames: 480}))])),
  };
  const orders: Record<string, string> = {};
  for (const [name, keys] of Object.entries(roots)) {
    assert.deepEqual(keys(0).map(({index}) => index), [0], name);
    // Four a second for 8 s: every 15 frames.
    assert.deepEqual(keys(4).map(({index}) => index), Array.from({length: 32}, (_, i) => i * 15), name);
    assert.equal(keys(6).length, 48, name);
    orders[name] = keys(4).slice(0, 12).map(({key}) => key).join('');
  }
  assert.deepEqual(orders, ORDERS);
  const props = frame({...getCutPasteZineMask(frame(sized('webcam-round')))});
  assert.equal(keysOf((index) => CutPasteZineFrameArt({props, frame: index, durationInFrames: 480})).length, 1);
});

test('every piece draws in the kit\'s own way: shapes only, moved by the bleed', () => {
  const pictures = [
    ...sizesForKind('chat').map((size) => CutPasteZineChatFrame({props: chat(sizeProps(size)), frame: 7, durationInFrames: 480})),
    ...sizesForKind('block').map((size) => CutPasteZineBlockFrame({props: block(sizeProps(size)), frame: 7, durationInFrames: 480})),
    ...sizesForKind('border').map((size) => CutPasteZineFrameArt({props: frame(sizeProps(size)), frame: 7, durationInFrames: 480})),
  ].map((picture) => renderToStaticMarkup(picture));
  for (const svg of pictures) assert.doesNotMatch(svg, /<text|<image|mix-blend|animation|transition|NaN|undefined/);
  assert.match(pictures[0]!, /<svg width="424" height="544".*<g transform="translate\(32 32\)">/);
  // Every piece starts at its box; a block without bleed, 12 px in.
  const starts = (['chat', 'block', 'border'] as const).flatMap((kind) => sizesForKind(kind).map((size) => size.bleed || (size.id === 'twitch-panel' ? 12 : 0)));
  assert.deepEqual(pictures.map((svg) => /<g transform="translate\((\S+) (\S+)\)">/.exec(svg)?.slice(1).map(Number)), starts.map((px) => [px, px]));
});

test('table: the mat, nine loose sheets and three piles, bottom sheet first', () => {
  const at = (step: number, seed = 1) => getCutPasteZineScene(cutPasteZineLoopSchema.parse({seed}), step * 5, 480);
  const rest = at(0);
  assert.deepEqual(rest.map(({kind, id}) => (kind === 'loose' ? kind : id)), ['mat', ...Array<string>(9).fill('loose'), 'top-b', 'top-a', 'bottom-b', 'bottom-a', 'right-b', 'right-a']);
  // The approved seed leaves the loose sheets where they were drawn.
  assert.deepEqual(rest.filter(({kind}) => kind === 'loose').map(({x, y, turn, height}) => [x, y, turn, height]), [
    [1352, -96, 6, 12], [1604, -84, -7, 8], [-74, 588, 9, 5], [-84, 802, -5, 15], [1392, 1004, -3, 4],
    [1700, 742, 8, 11], [640, -26, 11, 3], [-20, 236, -13, 3], [1886, 520, 5, 4],
  ]);
  // A sheet's angle is how it lies plus how crooked it falls: top-b lies at -2 and is let go 5 degrees further.
  const falling = at(4);
  assert.equal(falling.length, 17);
  assert.deepEqual(falling[12], {kind: 'pile', id: 'top-b-falling', x: 1382, y: -156, turn: -7, scale: 1.15, height: 60, opacity: 1});
  // Landed, it is the top of its pile and its twin is gone.
  assert.deepEqual(at(10).slice(10, 12).map(({id}) => id), ['top-a', 'top-b']);
  for (let step = 0; step < 96; step++) assert.equal(new Set(at(step).map(({id}) => id)).size, at(step).length, `step ${step}`);
});

test('table: another seed pushes each loose sheet up to 8 px and 1.5 degrees, and no other', () => {
  const at = (seed: number) => getCutPasteZineScene(cutPasteZineLoopSchema.parse({seed}), 0, 480);
  const approved = at(1), most = {x: 0, y: 0, turn: 0}, least = {x: 0, y: 0, turn: 0};
  for (let seed = 2; seed < 80; seed++) {
    at(seed).forEach((sheet, i) => {
      for (const key of ['x', 'y', 'turn'] as const) {
        const drift = sheet[key] - approved[i]![key];
        if (sheet.kind !== 'loose') assert.equal(drift, 0, `${sheet.id}.${key}`);
        most[key] = Math.max(most[key], drift);
        least[key] = Math.min(least[key], drift);
      }
    });
  }
  assert.ok(most.x > 7.8 && most.x <= 8 && most.y > 7.8 && most.y <= 8, `${most.x}, ${most.y}`);
  assert.ok(most.turn > 1.45 && most.turn <= 1.5, `${most.turn}`);
  // As far the other way.
  assert.ok(least.x < -7.8 && least.x >= -8 && least.y < -7.8 && least.y >= -8, `${least.x}, ${least.y}`);
  assert.ok(least.turn < -1.45 && least.turn >= -1.5, `${least.turn}`);
});

test('table: its root is the drawing, new 42 times a loop and at rest across the seam', () => {
  const props = cutPasteZineLoopSchema.parse({});
  const keys = keysOf((index) => CutPasteZineLoopFrame({props, frame: index, durationInFrames: 480}));
  // Six falls of seven drawings, after the table at rest.
  assert.equal(keys.length, 1 + 42);
  assert.deepEqual(keys.slice(0, 9).map(({index}) => index), [0, 20, 25, 30, 35, 40, 45, 50, 100]);
  const first = CutPasteZineLoopFrame({props, frame: 0, durationInFrames: 480});
  assert.equal(CutPasteZineLoopFrame({props, frame: 479, durationInFrames: 480}).key, first.key);
  // Two frames with one key are one picture, and two keys are two pictures.
  const pictures = new Map<string, string>();
  for (let index = 0; index < 480; index += 5) {
    const picture = CutPasteZineLoopFrame({props, frame: index, durationInFrames: 480}), svg = renderToStaticMarkup(picture);
    assert.equal(pictures.get(picture.key!) ?? svg, svg, `frame ${index}`);
    pictures.set(picture.key!, svg);
  }
  assert.equal(new Set(pictures.values()).size, pictures.size);
  assert.equal(drawingOf(getCutPasteZineScene(props, 0, 480)), first.key);
});
