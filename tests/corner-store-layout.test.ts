import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {planPack, realPackDeps, type PackManifest} from '../scripts/pack-plan';
import {cornerStoreLoopSchema} from '../src/backgrounds/CornerStoreLoop';
import {getCornerStoreScene} from '../src/backgrounds/corner-store/scene';
import {
  cornerStoreBlockSchema, blockPiece, blockReach, blockTone, couponGeometry, getCornerStoreBlockLayout, getCornerStoreBlockMotion,
} from '../src/overlays/corner-store/layout-block';
import {cornerStoreChatSchema, chatReach, getCornerStoreChatLayout, getCornerStoreChatMotion} from '../src/overlays/corner-store/layout-chat';
import {
  awningSides, cornerStoreFrameSchema, framePiece, frameReach, getCornerStoreFrameLayout, getCornerStoreFrameMotion, getCornerStoreMask,
  isCeiling,
} from '../src/overlays/corner-store/layout-frame';
import {cornerStoreBlockCatalogEntry, cornerStoreChatCatalogEntry, cornerStoreFrameCatalogEntry} from '../src/overlays/corner-store';
import {CornerStoreFrameArt} from '../src/overlays/corner-store/CornerStoreFrame';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

// The Corner Store's geometry in literal numbers: which piece each box becomes, its text area, window,
// reach and mask, and what is refused. The numbers come from the approved drawings, measured in pixels.

const chat = (input: object = {}) => cornerStoreChatSchema.strict().parse(input);
const block = (input: object = {}) => cornerStoreBlockSchema.strict().parse(input);
const frame = (input: object = {}) => cornerStoreFrameSchema.strict().parse(input);
const named = (id: string, more: object = {}) => ({...sizeProps(getSize(id)), ...more});
const rect = (x: number, y: number, width: number, height: number) => ({x, y, width, height});
const sides = (left: number, top: number, right: number, bottom: number) => ({left, top, right, bottom});
/** The two free measures of the 16:9 grid, until it has sizes of its own. */
const CAM_16X9 = {width: 340, height: 192, ornamentOpenSides: ['top', 'right']};
const CHAT_LG = {width: 364, height: 710, ornamentOpenSides: ['right', 'bottom']};

type Refusal = {path: string; message: string};
const refusals = (schema: {safeParse: (input: unknown) => {success: boolean; error?: {issues: {path: PropertyKey[]; message: string}[]}}}, input: object): Refusal[] =>
  (schema.safeParse(input).error?.issues ?? []).map(({path, message}) => ({path: path.join('.'), message}));

test('corner store blocks: the box decides the piece, at the limit too', () => {
  const pieces = Object.fromEntries(sizesForKind('block').map((size) => [size.id, blockPiece(block(sizeProps(size)))]));
  assert.deepEqual(pieces, {
    'label-sm': 'coupon', label: 'coupon', 'lower-third': 'coupon', title: 'coupon', card: 'pack', square: 'pack', list: 'pack',
    'layout-bar': 'coupon', 'circle-sm': 'cap', circle: 'cap', 'circle-lg': 'cap', 'twitch-panel': 'coupon',
  });
  assert.equal(blockPiece({width: 600, height: 300, shape: 'rectangle'}), 'coupon', 'exactly twice as wide');
  assert.equal(blockPiece({width: 598, height: 300, shape: 'rectangle'}), 'pack');
});

test('corner store frames: the window decides the piece, at the limit too', () => {
  const pieces = Object.fromEntries(sizesForKind('border').map((size) => [size.id, framePiece(frame(sizeProps(size)))]));
  assert.deepEqual(pieces, {
    'webcam-16x9': 'monitor', 'webcam-16x9-lg': 'monitor', 'webcam-4x3': 'monitor', 'webcam-square': 'monitor',
    'webcam-round-sm': 'mirror', 'webcam-round': 'mirror', 'webcam-round-lg': 'mirror', 'webcam-vertical': 'monitor',
    gameplay: 'door', 'layout-game': 'door', 'layout-cam': 'monitor', fullscreen: 'screen', 'fullscreen-vertical': 'screen',
  });
  assert.equal(framePiece(frame({width: 1200, height: 676})), 'door');
  assert.equal(framePiece(frame({width: 1198, height: 676})), 'monitor');
  assert.equal(framePiece(frame({look: 'checker'})), 'checker');
  assert.equal(framePiece(frame(named('webcam-round', {look: 'checker'}))), 'round-checker');
});

test('corner store blocks: auto picks the color by box and shape, whatever the bleed', () => {
  const tones = Object.fromEntries(sizesForKind('block').map((size) => [size.id, blockTone(block(sizeProps(size)))]));
  assert.deepEqual(tones, {
    'label-sm': 'red', label: 'green', 'lower-third': 'red', title: 'cream', card: 'red', square: 'green', list: 'orange',
    'layout-bar': 'red', 'circle-sm': 'red', circle: 'red', 'circle-lg': 'red', 'twitch-panel': 'red',
  });
  assert.equal(blockTone(block(named('label', {bleed: 64}))), 'green');
  assert.equal(blockTone(block(named('circle-lg'))), 'red', 'a circle in the square\'s box is not the square');
  assert.equal(blockTone(block({width: 482, height: 96})), 'red');
  assert.equal(blockTone(block(named('label', {tone: 'cream'}))), 'cream');
});

test('corner store: the text area of each piece', () => {
  const content = (props: ReturnType<typeof chat>) => getCornerStoreChatLayout(props).content;
  assert.deepEqual(content(chat()), rect(32 + 28, 32 + 70, 336, 418));
  assert.deepEqual(content(chat(CHAT_LG)), rect(32 + 28, 32 + 78, 300, 512));
  assert.deepEqual(content(chat(named('layout-chat'))), rect(32 + 28, 32 + 73, 300, 458));
  const text = (id: string) => getCornerStoreBlockLayout(block(named(id))).content;
  assert.deepEqual(text('label-sm'), rect(24 + 90, 24 + 10, 182, 44));
  assert.deepEqual(text('label'), rect(24 + 133, 24 + 17, 275, 62));
  assert.deepEqual(text('title'), rect(32 + 240, 32 + 17, 737, 206));
  assert.deepEqual(text('layout-bar'), rect(32 + 148, 32 + 17, 240, 78));
  assert.deepEqual(text('twitch-panel'), rect(139, 17, 133, 126));
  // Without bleed the seal is smaller, and on a low coupon it is the regular one, inside the box.
  assert.deepEqual(getCornerStoreBlockLayout(block(named('label-sm', {bleed: 0}))).content, rect(90, 10, 182, 44));
  assert.equal(couponGeometry({width: 320, height: 160, bleed: 0}).sealRadius, 34);
  for (const height of [60, 64, 78, 80, 88, 160]) {
    assert.ok(2 * couponGeometry({width: 320, height, bleed: 0}).sealRadius < height, `the seal leaves a flat ${height} px coupon`);
  }
  assert.deepEqual(text('card'), rect(32 + 48, 32 + 88, 538, 202));
  assert.deepEqual(text('circle-sm'), rect(24 + 43, 24 + 43, 74, 74));
  assert.deepEqual(text('circle-lg'), rect(32 + 132, 32 + 132, 216, 216));
});

test('corner store frames: the window, and the part of it nothing ever covers', () => {
  const layout = (input: object) => getCornerStoreFrameLayout(frame(input));
  const camera = layout({});
  assert.deepEqual([camera.content, camera.hole], [rect(48, 48, 640, 360), rect(48, 48, 640, 360)]);
  const round = layout(named('webcam-round'));
  assert.deepEqual([round.content, round.hole], [rect(48, 48, 400, 400), rect(48 + 59, 48 + 59, 282, 282)]);
  const game = layout(named('layout-game'));
  assert.deepEqual([game.content, game.hole], [rect(48, 48, 1408, 792), rect(48 + 3, 48 + 3, 1402, 786)]);
  const ceiling = layout(named('layout-game', {bleed: 84}));
  assert.deepEqual([ceiling.content, ceiling.hole], [rect(84, 84, 1408, 792), rect(84 + 3, 84 + 32, 1402, 757)]);
  // No awning, no loss: the plain version keeps the whole window, and so does a camera hung from the ceiling.
  assert.deepEqual(layout(named('layout-game', {bleed: 84, ornaments: 'none'})).hole, rect(84 + 3, 84 + 3, 1402, 786));
  assert.deepEqual(layout({...CAM_16X9, bleed: 84}).hole, rect(84, 84, 340, 192));
  const screen = layout(named('fullscreen'));
  assert.deepEqual([screen.content, screen.hole, screen.outset], [rect(28, 28, 1864, 1024), rect(31, 31, 1858, 1018), 0]);
});

test('corner store: how far each piece is drawn past its box', () => {
  assert.deepEqual(chatReach(chat()), sides(6, 30, 14, 17));
  assert.deepEqual(chatReach(chat({ornaments: 'none'})), sides(6, 0, 12, 17));
  assert.deepEqual(chatReach(chat(CHAT_LG)), sides(6, 0, 14, 17));
  assert.deepEqual(chatReach(chat(named('chat-vertical'))), sides(6, 30, 23, 25));
  const reach = (id: string, more: object = {}) => blockReach(block(named(id, more)));
  assert.deepEqual(reach('label-sm'), sides(0, 0, 4, 4));
  assert.deepEqual(reach('label'), sides(0, 19, 17, 5));
  assert.deepEqual(reach('title'), sides(0, 32, 17, 5));
  assert.deepEqual(reach('layout-bar'), sides(0, 0, 10, 22));
  assert.deepEqual(reach('layout-bar', {ornaments: 'none'}), sides(0, 0, 5, 5));
  assert.deepEqual(reach('twitch-panel'), sides(0, 0, 0, 0), 'without bleed the coupon is flat');
  assert.deepEqual(reach('card'), sides(0, 6, 15, 5));
  assert.deepEqual(reach('circle'), sides(0, 0, 15, 6));
  assert.deepEqual(reach('circle-sm'), sides(0, 0, 4, 4));
  const around = (input: object) => frameReach(frame(input));
  assert.deepEqual(around({}), sides(27, 48, 47, 38));
  assert.deepEqual(around({ornaments: 'none'}), sides(27, 28, 33, 38));
  assert.deepEqual(around(CAM_16X9), sides(18, 48, 22, 20));
  assert.deepEqual(around({...CAM_16X9, bleed: 84}), sides(18, 85, 22, 20));
  assert.deepEqual(around({...CAM_16X9, look: 'checker'}), sides(18, 31, 35, 20));
  assert.deepEqual(around({look: 'checker'}), sides(30, 42, 47, 36));
  assert.deepEqual(around(named('webcam-round')), sides(30, 48, 39, 39));
  assert.deepEqual(around(named('webcam-round', {look: 'checker'})), sides(32, 32, 41, 41));
  assert.deepEqual(around(named('gameplay')), sides(48, 48, 48, 34));
  assert.deepEqual(around(named('layout-game')), sides(39, 48, 40, 34));
  assert.deepEqual(around(named('layout-game', {bleed: 84})), sides(99, 147, 40, 34));
  assert.deepEqual(around(named('fullscreen')), sides(0, 0, 0, 0));
});

test('corner store: nothing is drawn past the bleed but what hangs from the ceiling, above and to the left', () => {
  for (const [entry, kind] of [[cornerStoreChatCatalogEntry, 'chat'], [cornerStoreBlockCatalogEntry, 'block'], [cornerStoreFrameCatalogEntry, 'border']] as const) {
    for (const size of sizesForKind(kind)) {
      for (const ornaments of ['store', 'none']) {
        const props = entry.schema.parse({...sizeProps(size), ornaments});
        const {outset} = (entry.getLayout as (value: unknown) => {outset: number})(props);
        assert.ok(outset <= size.bleed, `${size.id} ${ornaments}: ${outset} past a ${size.bleed} px bleed`);
      }
    }
  }
  assert.equal(getCornerStoreFrameLayout(frame(named('layout-game', {bleed: 84}))).outset, 84);
  assert.equal(getCornerStoreFrameLayout(frame({...CAM_16X9, bleed: 84})).outset, 84);
  assert.equal(getCornerStoreFrameLayout(frame(named('layout-cam'))).outset, 48);
  // Anything else past the bleed is refused with the bleed that holds it, which is accepted.
  assert.deepEqual(refusals(cornerStoreFrameSchema, {bleed: 40}), [{
    path: 'bleed', message: 'The piece is drawn up to 48 px past the box and the bleed is 40 px: use bleed 48 or more, or ornaments none.',
  }]);
  assert.ok(cornerStoreFrameSchema.safeParse({bleed: 40, ornaments: 'none'}).success);
  assert.deepEqual(refusals(cornerStoreFrameSchema, {bleed: 20}).map(({message}) => message), [
    'The piece is drawn up to 48 px past the box and the bleed is 20 px: use bleed 48 or more.',
  ]);
  assert.match(refusals(cornerStoreChatSchema, {bleed: 20})[0]!.message, /up to 30 px .* use bleed 30 or more, or ornaments none\.$/);
  assert.match(refusals(cornerStoreBlockSchema, {bleed: 8})[0]!.message, /up to 15 px .* use bleed 16 or more, or ornaments none\.$/);
  assert.match(refusals(cornerStoreFrameSchema, named('layout-game', {bleed: 32}))[0]!.message, /use bleed 48 or more\.$/);
});

test('corner store frames: the ceiling version needs the grid, 84 px of bleed and the ornaments', () => {
  const game = (more: object = {}) => frame(named('layout-game', more));
  assert.equal(isCeiling(game()), false, 'the size id alone draws the short awning');
  assert.equal(isCeiling(game({bleed: 82})), false);
  assert.equal(isCeiling(game({bleed: 84})), true);
  assert.equal(isCeiling(game({bleed: 84, ornaments: 'none'})), false);
  assert.equal(isCeiling(frame(named('gameplay', {bleed: 84}))), false);
  assert.equal(isCeiling(frame({...CAM_16X9, bleed: 84})), true);
  assert.equal(isCeiling(frame({...CAM_16X9, bleed: 84, look: 'checker'})), false);
  assert.deepEqual(awningSides(game()), {left: 34, right: 34});
  assert.deepEqual(awningSides(game({bleed: 84})), {left: 50, right: 34});
  assert.deepEqual(awningSides(frame(named('gameplay'))), {left: 43, right: 43});
  // The grid: the game's window starts at x 52 and the camera's frame at x 1500, so the awning and its outline end before it.
  assert.ok(52 + 1408 + awningSides(game()).right + 4.1 < 1500);
});

test('corner store frames: the OBS mask of rounded windows, told apart by its radius', () => {
  const mask = (input: object) => getCornerStoreMask(frame(input));
  const of = (width: number, height: number, shape: string, radius: number) =>
    ({width, height, shape, radius, fit: 'window', mask: true, bleed: 0, outputFormat: 'png', transparent: true});
  assert.deepEqual(mask(named('gameplay')), of(1440, 810, 'rectangle', 8));
  assert.deepEqual(mask(named('layout-game', {bleed: 84})), of(1408, 792, 'rectangle', 8));
  assert.deepEqual(mask(named('webcam-round')), of(400, 400, 'circle', 200));
  assert.deepEqual(mask(named('webcam-round-sm', {look: 'checker'})), of(280, 280, 'circle', 140));
  assert.equal(mask({}), null, 'a camera with square corners');
  assert.equal(mask({look: 'checker'}), null);
  assert.equal(mask(named('fullscreen')), null, 'a full screen has no camera');
  const masked = frame(mask(named('gameplay'))!);
  assert.equal(getCornerStoreMask(masked), null);
  assert.deepEqual(getCornerStoreFrameLayout(masked), {canvas: {width: 1440, height: 810}, box: rect(0, 0, 1440, 810), content: rect(0, 0, 1440, 810), outset: 0});
  assert.deepEqual(getCornerStoreFrameMotion(masked), {strokeSpeed: 0, fillSpeed: 0});
  assert.match(renderToStaticMarkup(createElement(CornerStoreFrameArt, {props: masked, frame: 0, durationInFrames: 1})), /<path d="M8 0[^"]*" fill="#FFFFFF" data-mask="true"/);
  // The pack planner tells masks of one shape apart by the radius: a door and a round camera are two files.
  const manifest = {name: 'corner-store', items: [
    {composition: 'CornerStoreFrame', sizes: ['webcam-16x9', 'gameplay', 'webcam-round', 'fullscreen'], formats: ['webm']},
  ]} as unknown as PackManifest;
  const masks = planPack(manifest, realPackDeps).filter((file) => file.role === 'mask').map(({exportProps}) => [exportProps.width, exportProps.radius]);
  assert.deepEqual(masks, [[1440, 8], [400, 200]]);
});

test('corner store frames: the mask, the full screen and the checker refuse what they cannot be, with the way out', () => {
  const messages = (input: object) => refusals(cornerStoreFrameSchema, input);
  const good = {mask: true, bleed: 0, outputFormat: 'png'};
  assert.deepEqual(messages(good), []);
  assert.match(messages({...good, bleed: 48})[0]!.message, /use bleed 0/);
  assert.match(messages({...good, outputFormat: 'webm'})[0]!.message, /export it as PNG/);
  assert.match(messages({...good, transparent: false})[0]!.message, /use transparent true/);
  assert.match(messages({...good, fit: 'screen'})[0]!.message, /only applies to fit window/);
  assert.match(messages(named('fullscreen', {bleed: 48}))[0]!.message, /use bleed 0/);
  assert.match(messages(named('fullscreen', {look: 'checker'}))[0]!.message, /for cameras only: use look store on a full screen/);
  assert.match(messages(named('gameplay', {look: 'checker'}))[0]!.message, /for cameras only: use look store on a game window/);
  assert.match(messages({fit: 'screen', shape: 'circle', width: 400, height: 400, bleed: 0})[0]!.message, /use shape rectangle with fit screen/);
  assert.match(messages({shape: 'circle'})[0]!.message, /equal width and height .* webcam-round/);
});

test('corner store: a box too small for its text or its window is refused, naming a size that fits', () => {
  const cases = [
    [cornerStoreChatSchema, {width: 220, height: 480}, 'width', '156×306 px for the messages, below the 160×120', 'chat-compact'],
    [cornerStoreChatSchema, {width: 400, height: 290}, 'height', '336×116 px for the messages', 'chat-compact'],
    [cornerStoreBlockSchema, {width: 160, height: 64}, 'width', '46×44 px for the text, below the 64×40', 'label-sm'],
    [cornerStoreBlockSchema, {width: 320, height: 56}, 'height', '36 px for the text', 'label-sm'],
    [cornerStoreBlockSchema, {width: 400, height: 206, bleed: 32, shape: 'rectangle'}, null],
    [cornerStoreBlockSchema, {width: 160, height: 480}, 'width', '58×322 px for the text', 'card'],
    [cornerStoreBlockSchema, {width: 120, height: 120, shape: 'circle'}, 'width', '50×50 px for the text', 'circle-sm'],
    [cornerStoreFrameSchema, {width: 158, height: 120}, 'width', '158×120 px for the window, below the 160×90', 'webcam-4x3'],
    [cornerStoreFrameSchema, {width: 160, height: 88}, 'height', '160×88 px for the window, below the 160×90', 'webcam-4x3'],
    [cornerStoreFrameSchema, {width: 160, height: 90}, null],
    [cornerStoreFrameSchema, {width: 158, height: 120, look: 'checker'}, 'width', '158×120 px for the window, below the 160×90', 'webcam-4x3'],
    [cornerStoreFrameSchema, {width: 160, height: 88, look: 'checker'}, 'height', '160×88 px for the window, below the 160×90', 'webcam-4x3'],
    [cornerStoreFrameSchema, {width: 160, height: 90, look: 'checker'}, null],
    [cornerStoreFrameSchema, {width: 1200, height: 300}, 'height', 'below the 1200×360', 'gameplay'],
    [cornerStoreFrameSchema, {width: 158, height: 158, shape: 'circle'}, 'width', 'below the 160×160', 'webcam-round-sm'],
    [cornerStoreFrameSchema, {width: 158, height: 158, shape: 'circle', look: 'checker'}, 'width', 'below the 160×160', 'webcam-round-sm'],
    [cornerStoreFrameSchema, {width: 160, height: 160, shape: 'circle', look: 'checker'}, null],
    [cornerStoreFrameSchema, {width: 480, height: 480, fit: 'screen', bleed: 0}, 'width', '424×424 px for the window, below the 480×360', 'fullscreen'],
  ] as const;
  for (const [schema, input, path, text, size] of cases) {
    const found = refusals(schema, input);
    assert.deepEqual(found.map((issue) => issue.path), path === null ? [] : [path], `${JSON.stringify(input)}: ${JSON.stringify(found)}`);
    if (path === null) continue;
    assert.ok(found[0]!.message.includes(text), found[0]!.message);
    assert.match(found[0]!.message, new RegExp(`enlarge the box \\(${size} is `));
  }
});

test('corner store blocks: colors a piece does not come in are refused, with the ones it has', () => {
  const messages = (input: object) => refusals(cornerStoreBlockSchema, input).map(({message}) => message);
  assert.deepEqual(messages(named('label', {tone: 'orange'})), ['A coupon has no orange tone: use red, green, cream or auto.']);
  assert.match(messages(named('card', {tone: 'cream'}))[0]!, /^The snack pack has no cream tone.* use red, green, orange or auto\.$/);
  assert.match(messages(named('circle', {tone: 'cream'}))[0]!, /^The bottle cap has no cream tone/);
  for (const [id, tone] of [['label', 'cream'], ['card', 'orange'], ['circle', 'orange'], ['circle', 'green']]) assert.deepEqual(messages(named(id!, {tone})), [], `${id} ${tone}`);
  assert.deepEqual(messages(named('label', {glow: 4})), ['Corner Store pieces are flat print and draw no glow: use glow 0.']);
  assert.deepEqual(messages(named('label', {halo: 4, depth: 2})).length, 2);
});

test('corner store blocks: the alert is measured per axis against the bleed', () => {
  const alert = (id: string, more: object = {}) => refusals(cornerStoreBlockSchema, named(id, {alert: true, durationSeconds: 5, ...more}));
  // Per axis the bar needs 30 of its 32 px; one outset on both axes would ask for 42 and refuse it.
  for (const id of ['layout-bar', 'label-sm']) for (const ornaments of ['store', 'none']) assert.deepEqual(alert(id, {ornaments}), [], id);
  assert.equal(getCornerStoreBlockLayout(block(named('layout-bar', {alert: true, durationSeconds: 5}))).outset, 30);
  for (const [id, bleed, ornaments] of [
    ['label', 38, 'store'], ['label', 26, 'none'], ['lower-third', 58, 'store'], ['title', 68, 'store'], ['title', 54, 'none'], ['twitch-panel', 32, 'store'],
  ] as const) {
    const [issue] = alert(id, {ornaments});
    assert.equal(issue?.path, 'alert', id);
    assert.match(issue!.message, new RegExp(`raise bleed to ${bleed}, or turn alert off\\.$`), `${id} ${ornaments}`);
    assert.deepEqual(alert(id, {ornaments, bleed}), [], `${id}: the bleed it asks for is accepted`);
    assert.equal(alert(id, {ornaments, bleed: bleed - 2}).length, 1, `${id}: and nothing smaller is`);
  }
  assert.match(alert('layout-bar', {durationSeconds: 1})[0]!.message, /at least 1\.125 s/);
  for (const id of ['card', 'circle']) {
    assert.match(alert(id)[0]!.message, /^Only a coupon plays the alert/, id);
    assert.equal(alert(id).length, 1, id);
  }
});

test('corner store: the line runs whole periods, near 48 px/s, at every duration', () => {
  // 12 whole periods of 48.3 px in 12 s, on an outline of 41 of them.
  assert.equal(getCornerStoreChatMotion(chat()).strokeSpeed, 48.3);
  for (const size of sizesForKind('border')) {
    const {strokeSpeed} = getCornerStoreFrameMotion(frame(sizeProps(size)));
    assert.ok(Math.abs(strokeSpeed - 48) < 1.5, `${size.id}: ${strokeSpeed}`);
  }
  // At least one period, however short the file: 48.3 px in 0.4 s.
  assert.equal(getCornerStoreChatMotion(chat({durationSeconds: 0.4})).strokeSpeed, 120.7);
});

test('corner store: the catalog entries report the speed of their line', () => {
  assert.equal(cornerStoreChatCatalogEntry.getMotion, getCornerStoreChatMotion);
  assert.equal(cornerStoreBlockCatalogEntry.getMotion, getCornerStoreBlockMotion);
  assert.equal(cornerStoreFrameCatalogEntry.getMotion, getCornerStoreFrameMotion);
});

test('corner store background: every motion runs whole cycles, whatever the duration', () => {
  // The two that start over at the end of a lap, where they are drawn as at the start.
  const laps = new Set(['belt.x', 'seal.angle']);
  for (const scene of ['store', 'waiting']) {
    for (const durationSeconds of [0.4, 5, 7.3]) {
      const props = cornerStoreLoopSchema.parse({scene, durationSeconds});
      const length = Math.round(durationSeconds * 60);
      const first = getCornerStoreScene(props, 0, length);
      const last = getCornerStoreScene(props, length - 1e-6, length);
      assert.equal(last.length, first.length);
      first.forEach((element, index) => {
        for (const [key, value] of Object.entries(element)) {
          const field = `${element.type}.${key}`;
          if (typeof value !== 'number' || laps.has(field)) continue;
          assert.ok(Math.abs(value - Number(last[index]![key])) < 1e-3, `${scene}, ${durationSeconds} s: ${field} jumps at the seam`);
        }
      });
    }
  }
});

test('corner store background: an opaque scene, so alpha is refused', () => {
  assert.equal(cornerStoreLoopSchema.parse({}).transparent, false);
  assert.equal(cornerStoreLoopSchema.safeParse({transparent: true}).success, false);
  assert.equal(cornerStoreLoopSchema.strict().safeParse({colors: ['#FFFFFF', '#000000']}).success, false);
  assert.equal(cornerStoreLoopSchema.safeParse({scene: 'closed'}).success, false);
});
