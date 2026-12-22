import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {grooveLoopSchema, getGrooveScene, getGrooveUniforms} from '../src/backgrounds/GrooveLoop';
import {SUNDAY_GROOVE_SCENES, SundayGrooveLoopFrame, sundayGrooveLoopSchema} from '../src/backgrounds/SundayGrooveLoop';
import {SCREENS, getSundayGrooveLayers, getSundayGrooveScene} from '../src/backgrounds/sunday-groove/scene';
import {getWallpaper} from '../src/backgrounds/sunday-groove/wallpaper';
import {sundayGrooveBlockCatalogEntry, sundayGrooveChatCatalogEntry, sundayGrooveFrameCatalogEntry} from '../src/overlays/sunday-groove';
import {SundayGrooveFrameArt} from '../src/overlays/sunday-groove/SundayGrooveFrame';
import {NEIGHBOUR_REACH} from '../src/overlays/sunday-groove/geometry';
import {alertGeometry, blockPiece, cardFlower, labelFlower, labelGeometry, sleeveGeometry} from '../src/overlays/sunday-groove/geometry-block';
import {chatArcs, chatArt, chatFlower, chatRecord, chatText, bloomReach} from '../src/overlays/sunday-groove/geometry-chat';
import {FRAME_LINE, bodySides, frameFlowers, framePiece, frameWindow, lightPaths} from '../src/overlays/sunday-groove/geometry-frame';
import {pathLength, samplePath} from '../src/overlays/sunday-groove/ink';
import {alertSides, blockSides, blockTone, getSundayGrooveBlockLayout, getSundayGrooveBlockMotion, sundayGrooveBlockSchema} from '../src/overlays/sunday-groove/layout-block';
import {chatSides, getSundayGrooveChatLayout, getSundayGrooveChatMotion, sundayGrooveChatSchema} from '../src/overlays/sunday-groove/layout-chat';
import {
  frameSides, getSundayGrooveFrameLayout, getSundayGrooveFrameMotion, getSundayGrooveMask, sundayGrooveFrameSchema,
} from '../src/overlays/sunday-groove/layout-frame';
import {SCHEMES} from '../src/overlays/sunday-groove/palette';
import {flowerReach, lightSpeed, recordReach} from '../src/overlays/sunday-groove/parts';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

// Sunday Groove's geometry in literal numbers: which piece each box becomes, its text area, window, reach and mask, and what is
// refused, at every named size.

const chat = (input: object = {}) => sundayGrooveChatSchema.strict().parse(input);
const block = (input: object = {}) => sundayGrooveBlockSchema.strict().parse(input);
const frame = (input: object = {}) => sundayGrooveFrameSchema.strict().parse(input);
const named = (id: string, more: object = {}) => ({...sizeProps(getSize(id)), ...more});
const rect = (x: number, y: number, width: number, height: number) => ({x, y, width, height});
const sides = (left: number, top: number, right: number, bottom: number) => ({left, top, right, bottom});
const PLAIN = {ornaments: 'none'};

type Parser = {safeParse: (input: unknown) => {success: boolean; error?: {issues: {path: PropertyKey[]; message: string}[]}}};
const refusals = (schema: Parser, input: object) => (schema.safeParse(input).error?.issues ?? []).map(({path, message}) => ({path: path.join('.'), message}));

test('sunday groove blocks: the box decides the piece, at the limit too', () => {
  assert.deepEqual(Object.fromEntries(sizesForKind('block').map((size) => [size.id, blockPiece(block(sizeProps(size)))])), {
    'label-sm': 'sleeve', label: 'sleeve', 'lower-third': 'sleeve', title: 'sleeve', card: 'card', square: 'card', list: 'card',
    'layout-bar': 'sleeve', 'circle-sm': 'label', circle: 'label', 'circle-lg': 'label', 'twitch-panel': 'sleeve',
  });
  assert.equal(blockPiece({width: 600, height: 300, shape: 'rectangle'}), 'sleeve', 'exactly twice as wide');
  assert.equal(blockPiece({width: 598, height: 300, shape: 'rectangle'}), 'card');
  assert.equal(blockPiece({width: 300, height: 300, shape: 'circle'}), 'label');
});

test('sunday groove frames: the window decides the piece, at the limit too', () => {
  assert.deepEqual(Object.fromEntries(sizesForKind('border').map((size) => [size.id, framePiece(frame(sizeProps(size)))])), {
    'webcam-16x9': 'plastic', 'webcam-16x9-lg': 'plastic', 'webcam-4x3': 'plastic', 'webcam-square': 'plastic',
    'webcam-round-sm': 'record', 'webcam-round': 'record', 'webcam-round-lg': 'record', 'webcam-vertical': 'plastic',
    gameplay: 'tv', 'layout-game': 'tv', 'layout-cam': 'plastic', 'layout-cam-16x9': 'plastic', fullscreen: 'screen', 'fullscreen-vertical': 'screen',
  });
  assert.equal(framePiece(frame({width: 1200, height: 676})), 'tv');
  assert.equal(framePiece(frame({width: 1198, height: 676})), 'plastic');
});

test('sunday groove blocks: auto picks the tone by box and shape, whatever the bleed', () => {
  assert.deepEqual(Object.fromEntries(sizesForKind('block').map((size) => [size.id, blockTone(block(sizeProps(size)))])), {
    'label-sm': 'main', label: 'warm', 'lower-third': 'cool', title: 'main', card: 'main', square: 'main', list: 'main',
    'layout-bar': 'main', 'circle-sm': 'main', circle: 'main', 'circle-lg': 'main', 'twitch-panel': 'main',
  });
  assert.equal(blockTone(block(named('label', {bleed: 64}))), 'warm');
  assert.equal(blockTone(block({width: 482, height: 96})), 'main');
  assert.equal(blockTone(block(named('label', {tone: 'cool'}))), 'cool');
});

test('sunday groove chat: the text keeps 24 px at the sides, and 156 and 118 px that shrink with a low chat', () => {
  assert.deepEqual(chatText({width: 400, height: 800}), rect(24, 156, 352, 526));
  assert.deepEqual(chatText({width: 364, height: 710}), rect(24, 156, 316, 436));
  // Under 700 px the art and its margins follow the height, down to 0.62 of their size at 434 px.
  assert.deepEqual([chatArt(700), chatArt(350), chatArt(434)].map((art) => Number(art.toFixed(3))), [1, 0.62, 0.62]);
  assert.deepEqual(chatText({width: 360, height: 480}), rect(24, 107, 312, 292));
  assert.deepEqual(chatText({width: 960, height: 640}), rect(24, 143, 912, 389));
  assert.deepEqual(getSundayGrooveChatLayout(chat()).content, rect(32 + 24, 32 + 134, 352, 365));
  // The arcs of both corners end before the text, at every size.
  for (const height of [300, 480, 600, 640, 700, 1016]) {
    const text = chatText({width: 400, height}), [top, low] = chatArcs({width: 400, height});
    assert.ok(top.y + (top.radius + top.line / 2) * top.sy < text.y, `${height}: the top arcs`);
    assert.ok(low.y - (low.radius + low.line / 2) * low.sy > text.y + text.height, `${height}: the low arcs`);
  }
  assert.deepEqual(chatArcs({width: 400, height: 800}).map(({x, y, sx, sy, radius, band}) => [x, y, sx, sy, radius, band]), [[366, -2, 1.5, 0.95, 128, 24], [40, 810, 1.9, 0.62, 118, 28]]);
});

test('sunday groove blocks: the text area of each size', () => {
  const text = (id: string, more: object = {}) => {
    const {content} = getSundayGrooveBlockLayout(block(named(id, more))), {bleed} = {...getSize(id), ...more};
    return [content.x - bleed, content.y - bleed, content.width, content.height];
  };
  assert.deepEqual(Object.fromEntries(sizesForKind('block').map(({id}) => [id, text(id)])), {
    'label-sm': [16, 9, 245, 46], label: [16, 14, 299, 68], 'lower-third': [22, 14, 902, 132], title: [22, 14, 692, 212],
    card: [115, 65, 410, 230], square: [101, 101, 278, 278], list: [79, 119, 322, 482], 'layout-bar': [22, 14, 202, 84],
    'circle-sm': [46, 46, 68, 68], circle: [88, 88, 144, 144], 'circle-lg': [131, 131, 218, 218], 'twitch-panel': [22, 14, 164, 132],
  });
  assert.deepEqual(text('layout-bar', PLAIN), [22, 14, 279, 84], 'without its record the sleeve takes the whole box');
  assert.deepEqual([text('layout-bar', {tone: 'cool'})[2], text('layout-bar', {tone: 'warm'})[2]], [240, 244]);
});

test('sunday groove blocks: the text ends before the art, and the record comes out inside the box', () => {
  for (const id of ['label', 'lower-third', 'title', 'layout-bar']) {
    for (const tone of ['main', 'cool', 'warm'] as const) {
      const props = block(named(id, {tone})), {text, art, record, sleeve} = sleeveGeometry(props, tone);
      assert.ok(art && text.x + text.width <= art.x - art.radius - 10, `${id} ${tone}`);
      assert.ok(record && record.x - record.radius < sleeve.width && record.x > sleeve.width, `${id}: the record comes out by more than half`);
      assert.ok(record.x + recordReach(record.radius) <= props.width, `${id}: ${record.x + recordReach(record.radius)}`);
    }
  }
  assert.equal(sleeveGeometry(block(named('label-sm')), 'main').art, null, 'the small label has no art');
  // The approved proportions, on the layout bar: 0.69 of the height taken, the middle 0.15 out, the radius 0.485.
  const bar = sleeveGeometry(block(named('layout-bar')), 'main');
  assert.deepEqual([bar.sleeve.width, bar.record], [379, {x: 395.8, y: 56, radius: 54.3}]);
  const {label, radius, center} = labelGeometry({width: 320});
  assert.deepEqual([label, radius, center], [105.6, 156.5, 160]);
});

test('sunday groove frames: the window and the part of it nothing ever covers', () => {
  const layout = (input: object) => getSundayGrooveFrameLayout(frame(input));
  const camera = layout({});
  assert.deepEqual([camera.content, camera.hole], [rect(48, 48, 640, 360), rect(57, 57, 622, 342)]);
  assert.deepEqual(layout(named('webcam-round')).hole, rect(48 + 59, 48 + 59, 282, 282));
  assert.deepEqual(layout(named('layout-game')).hole, rect(48 + 7, 48 + 7, 1394, 778));
  const screen = layout(named('fullscreen'));
  assert.deepEqual([screen.content, screen.hole, screen.outset], [rect(28, 28, 1864, 1024), rect(35, 35, 1850, 1010), 0]);
  assert.deepEqual(['gameplay', 'layout-cam-16x9', 'webcam-16x9', 'webcam-round-lg', 'fullscreen'].map((id) => frameWindow(frame(named(id))).radius), [22, 30, 30, 280, 22]);
  // `radius` belongs to the mask: the frame's window ignores it.
  assert.deepEqual(layout({radius: 80}), camera);
  assert.equal(getSundayGrooveMask(frame({radius: 80}))!.radius, 30);
});

test('sunday groove: how far each piece is drawn past its box', () => {
  for (const {id} of sizesForKind('chat')) {
    assert.deepEqual(chatSides(chat(named(id))), sides(0, 0, 32, 32), id);
    assert.deepEqual(chatSides(chat(named(id, PLAIN))), sides(0, 0, 7, 10), id);
  }
  const box = (id: string, more: object = {}) => blockSides(block(named(id, more)));
  assert.deepEqual(box('label-sm'), sides(0, 0, 0, 7));
  assert.deepEqual(box('label-sm', PLAIN), sides(0, 0, 6, 7));
  assert.deepEqual(box('layout-bar'), sides(0, 0, 0, 10));
  assert.deepEqual(box('layout-bar', PLAIN), sides(0, 0, 8, 10));
  assert.deepEqual(box('card'), sides(0, 32, 32, 10));
  assert.deepEqual(box('card', PLAIN), sides(0, 0, 8, 10));
  assert.deepEqual(box('circle'), sides(0, 0, 0, 0));
  assert.deepEqual(box('twitch-panel'), sides(0, 0, 0, 0), 'without bleed the sleeve is flat');
  const around = (id: string, more: object = {}) => frameSides(frame(named(id, more)));
  assert.deepEqual(bodySides('tv', true), sides(12, 42, 22, 22));
  assert.deepEqual(bodySides('plastic', true), sides(12, 42, 22, 22));
  assert.deepEqual(bodySides('plastic', false), sides(30, 30, 30, 30));
  assert.deepEqual(bodySides('record', false), sides(40, 40, 40, 40));
  // The body, half its contour, and the shadow on the right and below.
  assert.deepEqual(around('layout-game', PLAIN), sides(16, 46, 36, 38));
  assert.deepEqual(around('layout-cam-16x9', PLAIN), sides(16, 46, 36, 38));
  assert.deepEqual(around('webcam-16x9', PLAIN), sides(34, 34, 43, 45));
  assert.deepEqual(around('webcam-round', PLAIN), sides(44, 44, 44, 44));
  assert.deepEqual(around('layout-game'), sides(48, 48, 38, 38));
  assert.deepEqual(around('layout-cam-16x9'), sides(16, 47, 48, 38));
  assert.deepEqual(around('webcam-16x9'), sides(48, 47, 48, 48));
  assert.deepEqual(around('webcam-round-sm'), sides(44, 44, 47, 44));
  assert.deepEqual(around('fullscreen'), sides(0, 0, 0, 0));
});

test('sunday groove: nothing passes the bleed at any named size, and less bleed is refused with the way out', () => {
  for (const [entry, kind] of [[sundayGrooveChatCatalogEntry, 'chat'], [sundayGrooveBlockCatalogEntry, 'block'], [sundayGrooveFrameCatalogEntry, 'border']] as const) {
    for (const size of sizesForKind(kind)) {
      for (const ornaments of ['groove', 'none']) {
        const props = entry.schema.parse({...sizeProps(size), ornaments});
        const {outset} = (entry.getLayout as (value: unknown) => {outset: number})(props);
        assert.ok(outset <= size.bleed, `${size.id} ${ornaments}: ${outset} past a ${size.bleed} px bleed`);
      }
    }
  }
  assert.deepEqual(refusals(sundayGrooveFrameSchema, {bleed: 40}), [{
    path: 'bleed', message: 'The piece is drawn up to 45 px past the box and the bleed is 40 px: use bleed 46 or more.',
  }]);
  assert.ok(sundayGrooveFrameSchema.safeParse({bleed: 46}).success);
  assert.match(refusals(sundayGrooveChatSchema, {bleed: 8})[0]!.message, /up to 10 px .* use bleed 10 or more\.$/);
  assert.match(refusals(sundayGrooveBlockSchema, {bleed: 8})[0]!.message, /up to 10 px .* use bleed 10 or more\.$/);
  // The flowers never ask for bleed: they shrink to what the frame alone needs.
  assert.deepEqual(frameFlowers(frame(named('webcam-round-sm'))).map(({radius}) => radius), [40]);
  assert.deepEqual(frameFlowers(frame(named('webcam-round-sm', {bleed: 44}))).map(({radius}) => radius), [38]);
  assert.ok(sundayGrooveChatSchema.safeParse({bleed: 0}).success && sundayGrooveBlockSchema.safeParse({bleed: 0}).success, 'flat');
});

test('sunday groove frames: a flower stays out of the window, and 12 px at the most towards a neighbour of the grid', () => {
  for (const size of sizesForKind('border')) {
    for (const bleed of [size.bleed, 64, 84]) {
      if (size.props?.fit === 'screen') continue;
      const props = frame({...sizeProps(size), bleed}), {width, height, radius: corner} = frameWindow(props), piece = framePiece(props), open = props.ornamentOpenSides;
      const flowers = frameFlowers(props);
      assert.equal(flowers.length, piece === 'record' || size.id.startsWith('layout-cam') ? 1 : piece === 'tv' ? 3 : 2, size.id);
      for (const {x, y, radius} of flowers) {
        // The cream edge counts: 4 px, or 5 on a flower over 40.
        const reach = flowerReach(radius, radius > 40 ? 5 : 4);
        // From the flower's middle to the rounded window.
        const dx = Math.max(corner - x, x - (width - corner), 0), dy = Math.max(corner - y, y - (height - corner), 0);
        assert.ok(Math.hypot(dx, dy) - corner >= reach.left + 2, `${size.id} at ${bleed}: ${Math.hypot(dx, dy) - corner - reach.left} px off the window`);
        if (!open.length) continue;
        const body = bodySides(piece, true), past = {left: reach.left - x, top: reach.top - y, right: x + reach.right - width, bottom: y + reach.bottom - height};
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
          if (!open.includes(side)) assert.ok(past[side] <= body[side] + FRAME_LINE / 2 + NEIGHBOUR_REACH, `${size.id}: ${side}`);
        }
      }
    }
  }
  assert.equal(NEIGHBOUR_REACH, 12);
  // Which corner, how big, and which way each one turns.
  const spots = (id: string, more: object = {}) => frameFlowers(frame(named(id, more))).map(({x, y, radius, direction}) => [x, y, radius, direction]);
  assert.deepEqual(spots('layout-game'), [[-17.7, -17.7, 25, 1], [1416.9, -20, 22, -1], [-14.1, 803.4, 19, -1]]);
  assert.deepEqual(spots('layout-game', {bleed: 84}), [[-33.2, -33.2, 42, 1], [1404.2, -39.5, 34, -1], [-27.9, 795.6, 26, -1]], 'more bleed, a bigger flower, further out');
  assert.deepEqual(spots('layout-cam-16x9'), [[355.2, -15.5, 26, 1]]);
  assert.deepEqual(spots('layout-cam-16x9', {bleed: 84}), [[370.9, -30.9, 44, 1]]);
  assert.deepEqual(spots('webcam-16x9'), [[655.2, -15.5, 26, 1], [-16.5, 374.2, 26, -1]]);
  assert.deepEqual(spots('webcam-round'), [[387, 372, 44, 1]]);
  assert.deepEqual(spots('webcam-16x9', PLAIN), []);
  assert.deepEqual(spots('fullscreen'), [], 'a whole screen takes no flower');
});

test('sunday groove: no flower lies on a text area, at any bleed', () => {
  const clear = (text: {x: number; y: number; width: number; height: number}, {x, y, radius}: {x: number; y: number; radius: number}) =>
    Math.hypot(Math.max(text.x - x, x - text.x - text.width, 0), Math.max(text.y - y, y - text.y - text.height, 0)) - bloomReach(radius).left;
  for (const bleed of [10, 16, 32, 64]) {
    for (const size of [...sizesForKind('chat'), {width: 260, height: 300}]) {
      const props = chat({width: size.width, height: size.height, bleed}), spot = chatFlower(props);
      assert.ok(spot && spot.radius > 16 && clear(chatText(props), spot) >= 2, `chat ${size.width}×${size.height} at ${bleed}: ${JSON.stringify(spot)}`);
      const disc = chatRecord(props)!;
      assert.ok(disc.x + recordReach(disc.radius) > props.width + bleed - 2 && disc.x - recordReach(disc.radius) > 0, 'the record comes out on the right only');
    }
    for (const input of [named('card'), named('square'), named('list'), {width: 200, height: 160}, named('circle-sm'), named('circle'), named('circle-lg')]) {
      const props = block({...input, bleed}), spot = props.shape === 'circle' ? labelFlower(props) : cardFlower(props), {content} = getSundayGrooveBlockLayout(props);
      assert.ok(spot && clear({...content, x: content.x - bleed, y: content.y - bleed}, spot) >= 2, `${props.width}×${props.height} at ${bleed}: ${JSON.stringify(spot)}`);
    }
  }
  assert.equal(chatFlower(chat(PLAIN)), null);
  assert.equal(chatRecord(chat(PLAIN)), null);
});

test('sunday groove frames: every window has its OBS mask, told apart by its radius; a full screen has none', () => {
  const mask = (input: object) => getSundayGrooveMask(frame(input));
  const of = (width: number, height: number, shape: string, radius: number) =>
    ({width, height, shape, radius, fit: 'window', mask: true, bleed: 0, outputFormat: 'png', transparent: true});
  assert.deepEqual(mask(named('gameplay')), of(1440, 810, 'rectangle', 22));
  assert.deepEqual(mask(named('layout-cam-16x9')), of(340, 192, 'rectangle', 30));
  assert.deepEqual(mask({}), of(640, 360, 'rectangle', 30));
  assert.deepEqual(mask(named('webcam-round')), of(400, 400, 'circle', 200));
  assert.equal(mask(named('fullscreen')), null);
  const masked = frame(mask(named('gameplay'))!);
  assert.equal(getSundayGrooveMask(masked), null);
  assert.deepEqual(getSundayGrooveFrameLayout(masked), {canvas: {width: 1440, height: 810}, box: rect(0, 0, 1440, 810), content: rect(0, 0, 1440, 810), outset: 0});
  assert.deepEqual(getSundayGrooveFrameMotion(masked), {strokeSpeed: 0, fillSpeed: 0});
  assert.match(renderToStaticMarkup(createElement(SundayGrooveFrameArt, {props: masked, frame: 0, durationInFrames: 1})), /<path d="M22 0[^"]*" fill="#FFFFFF" data-mask="true"/);
  const good = {mask: true, bleed: 0, outputFormat: 'png'}, messages = (input: object) => refusals(sundayGrooveFrameSchema, input).map(({message}) => message);
  assert.deepEqual(messages(good), []);
  assert.match(messages({...good, bleed: 48})[0]!, /use bleed 0/);
  assert.match(messages({...good, outputFormat: 'webm'})[0]!, /export it as PNG/);
  assert.match(messages({...good, transparent: false})[0]!, /use transparent true/);
  assert.match(messages({...good, fit: 'screen'})[0]!, /only applies to fit window/);
});

test('sunday groove: what a piece cannot be is refused, with the way out', () => {
  const cases = [
    [sundayGrooveChatSchema, {width: 206, height: 480}, 'width', '158×292 px for the messages, below the 160×120', 'chat-compact'],
    [sundayGrooveChatSchema, {width: 208, height: 480}, null],
    [sundayGrooveChatSchema, {width: 400, height: 288}, 'height', '352×118 px for the messages', 'chat-compact'],
    [sundayGrooveBlockSchema, {width: 140, height: 64}, 'width', '65×46', null],
    [sundayGrooveBlockSchema, {width: 136, height: 64}, 'width', '61×46 px for the text, below the 64×40', 'label-sm'],
    [sundayGrooveBlockSchema, {width: 320, height: 56}, 'height', '38 px for the text', 'label-sm'],
    [sundayGrooveBlockSchema, {width: 120, height: 120}, 'width', '46×46 px for the text', 'card'],
    [sundayGrooveBlockSchema, {width: 140, height: 140, shape: 'circle'}, 'width', '60×60 px for the text', 'circle-sm'],
    [sundayGrooveFrameSchema, {width: 158, height: 120}, 'width', '158×120 px for the window, below the 160×90', 'webcam-4x3'],
    [sundayGrooveFrameSchema, {width: 160, height: 88}, 'height', '160×88 px for the window', 'webcam-4x3'],
    [sundayGrooveFrameSchema, {width: 160, height: 90}, null],
    [sundayGrooveFrameSchema, {width: 1200, height: 358}, 'height', 'below the 1200×360', 'gameplay'],
    [sundayGrooveFrameSchema, {width: 158, height: 158, shape: 'circle'}, 'width', 'below the 160×160', 'webcam-round-sm'],
    [sundayGrooveFrameSchema, {width: 480, height: 480, fit: 'screen', bleed: 0}, 'width', '424×424 px for the window, below the 480×360', 'fullscreen'],
  ] as const;
  for (const [schema, input, path, text, size] of cases) {
    const found = refusals(schema, input);
    if (path === null || size === null) {
      assert.deepEqual(found, [], JSON.stringify(input));
      continue;
    }
    assert.deepEqual(found.map((issue) => issue.path), [path], `${JSON.stringify(input)}: ${JSON.stringify(found)}`);
    assert.ok(found[0]!.message.includes(text), found[0]!.message);
    assert.match(found[0]!.message, new RegExp(`enlarge the box \\(${size} is `));
  }
  const messages = (schema: Parser, input: object) => refusals(schema, input).map(({message}) => message);
  assert.match(messages(sundayGrooveFrameSchema, named('fullscreen', {bleed: 48}))[0]!, /use bleed 0/);
  assert.match(messages(sundayGrooveFrameSchema, {fit: 'screen', shape: 'circle', width: 600, height: 600, bleed: 0})[0]!, /use shape rectangle with fit screen/);
  assert.match(messages(sundayGrooveFrameSchema, {shape: 'circle'})[0]!, /equal width and height .* webcam-round/);
  for (const schema of [sundayGrooveChatSchema, sundayGrooveBlockSchema, sundayGrooveFrameSchema]) {
    assert.deepEqual(messages(schema, {glow: 4, halo: 2, depth: 1}), ['glow: use glow 0.', 'halo: use halo 0.', 'side: use depth 0.']
      .map((end) => `Sunday Groove pieces are flat print and draw no ${end}`));
    assert.equal(schema.strict().safeParse({seed: 3}).success, false);
    assert.equal(schema.strict().safeParse({colors: ['#FFFFFF', '#000000']}).success, false);
  }
});

test('sunday groove blocks: the alert plays in two sizes, in 3 s or more, inside their bleed', () => {
  const alert = (id: string, more: object = {}) => refusals(sundayGrooveBlockSchema, named(id, {alert: true, durationSeconds: 5, ...more}));
  for (const id of ['layout-bar', 'lower-third']) for (const scheme of SCHEMES) assert.deepEqual(alert(id, {scheme}), [], id);
  for (const id of ['label', 'title', 'card', 'circle', 'twitch-panel']) {
    assert.deepEqual(alert(id), [{path: 'alert', message: 'The alert is drawn for two sizes only: use --size lower-third or layout-bar, or turn alert off.'}], id);
  }
  assert.match(alert('layout-bar', {durationSeconds: 2.9})[0]!.message, /at least 3 s/);
  assert.deepEqual([alertSides(getSize('layout-bar')), alertSides(getSize('lower-third'))], [sides(10, 10, 6, 18), sides(15, 23, 8, 31)]);
  assert.match(alert('layout-bar', {bleed: 16})[0]!.message, /reaches 18 px .* use bleed 18 or more/);
  assert.deepEqual(alert('layout-bar', {bleed: 18}), []);
  const props = block(named('layout-bar', {alert: true, durationSeconds: 5})), {banner, record, sleeve, text} = alertGeometry(props);
  assert.deepEqual(getSundayGrooveBlockLayout(props).content, rect(32 + 202, 32 + 26, 232, 60));
  assert.deepEqual([sleeve.side, record.radius, record.to, banner], [112, 49, 144, {x: 120, y: 14, width: 336, height: 84, radius: 22, line: 5, closed: 23}]);
  assert.ok(text.x > record.to + recordReach(record.radius), 'the text starts after the record');
});

test('sunday groove: the light runs at one speed wherever there is one, within 35% of 72 px/s', () => {
  const speeds = [
    ...['circle-sm', 'circle', 'circle-lg'].map((id) => [id, getSundayGrooveBlockMotion(block(named(id, PLAIN)))] as const),
    ...['layout-bar', 'lower-third'].flatMap((id) => [3, 5, 12].map((durationSeconds) => [id, getSundayGrooveBlockMotion(block(named(id, {alert: true, durationSeconds})))] as const)),
    ...sizesForKind('border').map((size) => [size.id, getSundayGrooveFrameMotion(frame(sizeProps(size)))] as const),
  ];
  for (const [id, {strokeSpeed, fillSpeed}] of speeds) assert.ok(Math.abs(strokeSpeed - 72) <= 72 * 0.35 && fillSpeed === 0, `${id}: ${strokeSpeed}`);
  // Whole turns of the stroke in the loop's own length.
  const alert = (id: string, durationSeconds: number) => getSundayGrooveBlockMotion(block(named(id, {alert: true, durationSeconds}))).strokeSpeed;
  assert.deepEqual([3, 5].map((seconds) => [alert('layout-bar', seconds), alert('lower-third', seconds)]), [[82.3, 79], [49.4, 94.8]]);
  // The three stripes of a TV carry it side by side, and none of them enters the window.
  for (const id of ['gameplay', 'layout-game']) {
    const stripes = lightPaths(frame(named(id)), false);
    assert.equal(stripes.length, 3);
    assert.equal(new Set(stripes.map((d) => lightSpeed(d, 12))).size, 1);
    assert.ok(stripes.every((d) => pathLength(d) > 700 && samplePath(d).flat().every(([, y]) => y < -8)));
  }
  assert.deepEqual([sundayGrooveChatCatalogEntry.getMotion, sundayGrooveBlockCatalogEntry.getMotion, sundayGrooveFrameCatalogEntry.getMotion],
    [getSundayGrooveChatMotion, getSundayGrooveBlockMotion, getSundayGrooveFrameMotion]);
});

test('sunday groove: a chat and a box report what flows in them, in whole sets per loop', () => {
  const flow = ({strokeSpeed, fillSpeed}: {strokeSpeed: number; fillSpeed: number}) => { assert.equal(strokeSpeed, 0); return fillSpeed; };
  const box = (id: string, more: object = {}) => flow(getSundayGrooveBlockMotion(block(named(id, more))));
  // The rainbow of a chat, 4 bands of 24 px stretched by 1.5, in 12 s.
  assert.deepEqual(['chat-tall', 'chat-standard', 'chat-compact'].map((id) => flow(getSundayGrooveChatMotion(chat(named(id))))), [12, 10.3, 8.2]);
  assert.equal(flow(getSundayGrooveChatMotion(chat(named('chat-tall', {durationSeconds: 5})))), 28.8, 'at least one set, so a short loop is faster');
  // Arcs, rays and petals, by tone; then a card's arcs, the petals of a round box, and the small label's record and dots.
  assert.deepEqual(['cool', 'main', 'warm'].map((tone) => box('lower-third', {tone})), [9.5, 12.6, 8]);
  assert.deepEqual([box('card'), box('circle'), box('label-sm'), box('label-sm', PLAIN)], [8.5, 2.5, 35.5, 11.3]);
  assert.equal(box('label-sm', {...PLAIN, durationSeconds: 7.5}), 12.1, '8 whole meshes in 7.5 s');
});

test('sunday groove: the file is told how far each chat, box and alert goes past its box', () => {
  const past = (layout: {outset: number}) => layout.outset;
  const chats = (more: object = {}) => ['chat-compact', 'chat-tall', 'layout-chat-lg'].map((id) => past(getSundayGrooveChatLayout(chat(named(id, more)))));
  assert.deepEqual([chats(), chats(PLAIN), chats({...PLAIN, bleed: 0})], [[32, 32, 32], [10, 10, 10], [0, 0, 0]]);
  const boxes = (ids: string[], more: object = {}) => ids.map((id) => past(getSundayGrooveBlockLayout(block(named(id, more)))));
  assert.deepEqual(boxes(['label-sm', 'lower-third', 'card', 'circle-sm', 'circle']), [7, 10, 32, 7, 0]);
  assert.deepEqual(boxes(['layout-bar', 'lower-third'], {alert: true, durationSeconds: 5}), [18, 31]);
});

test('sunday groove screens: opaque, over the Groove background itself in the same scheme and print', () => {
  assert.equal(sundayGrooveLoopSchema.parse({}).transparent, false);
  assert.equal(sundayGrooveLoopSchema.safeParse({transparent: true}).success, false);
  assert.equal(sundayGrooveLoopSchema.strict().safeParse({colors: ['#FFFFFF', '#000000']}).success, false);
  assert.equal(sundayGrooveLoopSchema.safeParse({scene: 'store'}).success, false);
  const read = (name: string) => grooveLoopSchema.parse(JSON.parse(readFileSync(new URL(`../presets/groove-${name}.json`, import.meta.url), 'utf8')));
  for (const scheme of SCHEMES) {
    for (const pattern of ['bands', 'flowers'] as const) {
      const preset = read(`${pattern}-${scheme}`);
      assert.deepEqual(getWallpaper(sundayGrooveLoopSchema.parse({scheme, pattern}), 137, 720).uniforms,
        getGrooveUniforms(preset, getGrooveScene(preset, 137, 720), 1920, 1080), `${pattern} ${scheme}`);
    }
  }
});

test('sunday groove screens: the text areas, and a still layer that never changes', () => {
  assert.deepEqual(Object.fromEntries(SUNDAY_GROOVE_SCENES.map((scene) => [scene, SCREENS[scene].text])), {
    waiting: rect(612, 398, 548, 342), break: rect(560, 206, 640, 470), ending: rect(730, 409, 460, 270),
  });
  for (const scene of SUNDAY_GROOVE_SCENES) {
    const props = sundayGrooveLoopSchema.parse({scene}), first = getSundayGrooveLayers(props, 0, 720), later = getSundayGrooveLayers(props, 100, 720);
    assert.deepEqual([later.back, later.front], [first.back, first.front]);
    assert.notEqual(later.moving, first.moving);
    assert.deepEqual(getSundayGrooveLayers(props, 720, 720), first, 'frame N is frame 0');
    assert.ok(first.moving.length < 150_000, `${scene}: ${first.moving.length} characters move`);
    const markup = renderToStaticMarkup(createElement(SundayGrooveLoopFrame, {props, frame: 0, durationInFrames: 720}));
    assert.match(markup, /^<div [^>]*><canvas [^>]*width="1920" height="1080"[^>]*><\/canvas><svg [\s\S]*<svg [\s\S]*<svg /, 'the wallpaper is under the room');
    assert.doesNotMatch(markup, /mix-blend-mode|<filter|<text/);
    assert.ok(getSundayGrooveScene(props, 0, 720).some(({type}) => type === 'wall-flower'));
  }
});
