import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ASSET_KINDS, OVERLAY_KINDS, kindPolicies} from '../src/kinds';
import {MAX_CANVAS, getBoxCanvas, overlayBoxSchema} from '../src/overlays/shared/box';
import {
  NAMED_SIZES, assetFileName, assetFileStem, canvasOf, getSize, matchNamedSize, sizeProps, sizeTag, sizesForKind,
} from '../src/sizes';

/** The product table from the SPEC: id, kind, box, bleed and the exact file size sold. */
const PRODUCT_TABLE = [
  ['chat-compact', 'chat', 360, 480, 32, 424, 544],
  ['chat-standard', 'chat', 400, 600, 32, 464, 664],
  ['chat-tall', 'chat', 400, 800, 32, 464, 864],
  ['chat-column', 'chat', 448, 1016, 32, 512, 1080],
  ['chat-vertical', 'chat', 960, 640, 32, 1024, 704],
  ['layout-chat', 'chat', 364, 646, 32, 428, 710],
  ['layout-chat-tall', 'chat', 364, 990, 32, 428, 1054],
  ['layout-chat-lg', 'chat', 364, 710, 32, 428, 774],
  ['label-sm', 'block', 320, 64, 24, 368, 112],
  ['label', 'block', 480, 96, 24, 528, 144],
  ['lower-third', 'block', 1200, 160, 32, 1264, 224],
  ['title', 'block', 1200, 240, 32, 1264, 304],
  ['card', 'block', 640, 360, 32, 704, 424],
  ['square', 'block', 480, 480, 32, 544, 544],
  ['list', 'block', 480, 720, 32, 544, 784],
  ['layout-bar', 'block', 456, 112, 32, 520, 176],
  ['circle-sm', 'block', 160, 160, 24, 208, 208],
  ['circle', 'block', 320, 320, 32, 384, 384],
  ['circle-lg', 'block', 480, 480, 32, 544, 544],
  ['twitch-panel', 'block', 320, 160, 0, 320, 160],
  ['webcam-16x9', 'border', 640, 360, 48, 736, 456],
  ['webcam-16x9-lg', 'border', 960, 540, 48, 1056, 636],
  ['webcam-4x3', 'border', 480, 360, 48, 576, 456],
  ['webcam-square', 'border', 400, 400, 48, 496, 496],
  ['webcam-round-sm', 'border', 280, 280, 48, 376, 376],
  ['webcam-round', 'border', 400, 400, 48, 496, 496],
  ['webcam-round-lg', 'border', 560, 560, 48, 656, 656],
  ['webcam-vertical', 'border', 360, 640, 48, 456, 736],
  ['gameplay', 'border', 1440, 810, 48, 1536, 906],
  ['layout-game', 'border', 1408, 792, 48, 1504, 888],
  ['layout-cam', 'border', 340, 256, 48, 436, 352],
  ['layout-cam-16x9', 'border', 340, 192, 48, 436, 288],
  ['fullscreen', 'border', 1920, 1080, 0, 1920, 1080],
  ['fullscreen-vertical', 'border', 1080, 1920, 0, 1080, 1920],
  ['live-frame', 'vertical', 1080, 1920, 0, 1080, 1920],
  ['sticker', 'sticker', 304, 304, 0, 304, 304],
] as const;

test('sizes: the table matches the product line exactly, in the same order', () => {
  assert.deepEqual(
    NAMED_SIZES.map((size) => {
      const canvas = canvasOf(size);
      return [size.id, size.kind, size.width, size.height, size.bleed, canvas.width, canvas.height];
    }),
    PRODUCT_TABLE.map((row) => [...row]),
  );
});

test('sizes: unique ids, valid kinds, everything even and file = box + 2·bleed', () => {
  assert.equal(new Set(NAMED_SIZES.map((size) => size.id)).size, NAMED_SIZES.length);
  for (const size of NAMED_SIZES) {
    assert.match(size.id, /^[a-z0-9-]+$/, `${size.id}: the id becomes a file name`);
    assert.ok((OVERLAY_KINDS as readonly string[]).includes(size.kind), size.id);
    for (const value of [size.width, size.height, size.bleed]) {
      assert.ok(Number.isInteger(value) && value % 2 === 0, `${size.id}: ${value} must be an even integer`);
    }
    const canvas = canvasOf(size);
    assert.deepEqual(canvas, {width: size.width + 2 * size.bleed, height: size.height + 2 * size.bleed});
    assert.ok(canvas.width * canvas.height <= MAX_CANVAS.width * MAX_CANVAS.height, size.id);
    assert.equal(overlayBoxSchema(size).safeParse(sizeProps(size)).success, true, `${size.id}: the schema must accept it`);
  }
});

test('sizes: labels and uses in English, with no empty fields', () => {
  for (const size of NAMED_SIZES) {
    assert.ok(size.label.trim().length > 2, `${size.id}: empty label`);
    assert.ok(size.use.trim().length > 5, `${size.id}: empty use`);
    // Size ids quoted in the text (webcam-round) stay Portuguese until the renaming round; the prose around them does not.
    const prose = `${size.label} ${size.use}`.replace(/[a-z0-9]+(?:-[a-z0-9]+)+/g, '');
    assert.doesNotMatch(prose, /[à-ú]|\b(de|da|do|das|dos|na|para|com|em|ou|um|uma|sem|alt[oa]|grande|pequen[oa]|redond[oa]|quadrad[oa]|cheia|tela|jogo|faixa|etiqueta|lista|painel|canto)\b/i, `${size.id}: Portuguese text`);
  }
  assert.equal(getSize('chat-standard').label, 'Standard chat');
});

test('sizes: only the full-screen frames use fit screen, always with no bleed', () => {
  for (const size of NAMED_SIZES) {
    const fit = size.props?.fit;
    assert.equal(fit === 'screen', size.id.startsWith('fullscreen'), size.id);
    if (fit === 'screen') {
      assert.equal(size.kind, 'border');
      assert.equal(size.bleed, 0);
    }
  }
  assert.deepEqual(sizeProps(getSize('fullscreen')), {width: 1920, height: 1080, bleed: 0, fit: 'screen', shape: 'rectangle'});
  assert.deepEqual(sizeProps(getSize('webcam-16x9')), {width: 640, height: 360, bleed: 48, fit: 'window', shape: 'rectangle'});
  // The id alone fixes the product: every border size spells out its fit.
  for (const size of sizesForKind('border')) assert.ok(size.props?.fit, size.id);
  // Chat and block have no fit: an unparsed border without one is still a window.
  assert.equal(sizeTag('border', {width: 640, height: 360, bleed: 48}), 'webcam-16x9');
  assert.equal(sizeTag('border', {width: 1920, height: 1080, bleed: 0}), '1920x1080');
});

test('sizes: getSize lists the options in English; sizesForKind splits by kind', () => {
  assert.throws(() => getSize('giant'), /Unknown size: giant\. Options: chat-compact, .*fullscreen-vertical, live-frame, sticker\./);
  assert.throws(() => getSize('__proto__'), /Unknown size/);
  for (const kind of ASSET_KINDS) {
    for (const size of sizesForKind(kind)) assert.equal(size.kind, kind);
  }
  assert.deepEqual(sizesForKind('background'), []);
  assert.equal(
    OVERLAY_KINDS.reduce((count, kind) => count + sizesForKind(kind).length, 0),
    NAMED_SIZES.length,
  );
  assert.deepEqual(sizesForKind('chat').map((size) => size.id), ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'layout-chat', 'layout-chat-tall', 'layout-chat-lg']);
});

test('sizes: the vertical kind has a fixed canvas, and the size only names the file', () => {
  const size = getSize('live-frame');
  assert.deepEqual(canvasOf(size), kindPolicies.vertical.fixedSize);
  // No width/height props: the kind's schemas have none, and a strict parse would refuse them.
  assert.deepEqual(sizeProps(size), {});
  assert.equal(matchNamedSize('vertical', {}), size);
  assert.equal(sizeTag('vertical', {layout: 'three-blocks'}), 'live-frame');
  assert.equal(assetFileStem({id: 'LiveFrameLoop', kind: 'vertical', props: {}}), 'LiveFrameLoop-live-frame');
  assert.equal(assetFileName({id: 'SafeZoneGuide', kind: 'vertical', props: {}, format: 'png'}), 'SafeZoneGuide-live-frame.png');
  // A sized kind still sets its box.
  assert.deepEqual(sizeProps(getSize('fullscreen-vertical')), {width: 1080, height: 1920, bleed: 0, fit: 'screen', shape: 'rectangle'});
});

// Dies with: F1-10 (the sticker kind's size is named sticker-256, so the default size and the file tag drift).
test('sizes: the sticker kind has a fixed canvas, and the size only names the file', () => {
  const size = getSize('sticker');
  assert.equal(kindPolicies.sticker.defaultSizeId, size.id);
  assert.deepEqual(canvasOf(size), kindPolicies.sticker.fixedSize);
  assert.deepEqual(sizesForKind('sticker'), [size]);
  // No width/height props: the sticker schema has none, and a strict parse would refuse them.
  assert.deepEqual(sizeProps(size), {});
  assert.equal(matchNamedSize('sticker', {}), size);
  assert.equal(sizeTag('sticker', {motif: 'bolt'}), 'sticker');
  assert.equal(assetFileStem({id: 'StickerLoop', kind: 'sticker', props: {}}), 'StickerLoop-sticker');
  assert.equal(assetFileName({id: 'StickerLoop', kind: 'sticker', props: {}, format: 'png'}), 'StickerLoop-sticker.png');
});

test('sizes: the default size of each kind exists and belongs to that kind', () => {
  for (const kind of OVERLAY_KINDS) {
    const id = kindPolicies[kind].defaultSizeId;
    assert.ok(id, kind);
    assert.equal(getSize(id).kind, kind);
  }
});

test('file names: backgrounds without a size, catalog sizes by id, free ones by the box WxH', () => {
  assert.equal(assetFileName({id: 'GradientLoop', kind: 'background', props: {}, format: 'webm'}), 'GradientLoop.webm');
  // Remotion's defaultOutName gets the stem: it appends the codec's extension itself.
  assert.equal(assetFileStem({id: 'GradientLoop', kind: 'background', props: {}}), 'GradientLoop');
  assert.equal(assetFileStem({id: 'ChatLoop', kind: 'chat', props: {width: 400, height: 600, bleed: 32}}), 'ChatLoop-chat-standard');
  assert.equal(
    assetFileName({id: 'BorderLoop', kind: 'border', props: {width: 640, height: 360, bleed: 48, fit: 'window'}, format: 'mov'}),
    'BorderLoop-webcam-16x9.mov',
  );
  assert.equal(
    assetFileName({id: 'BorderLoop', kind: 'border', props: {width: 1920, height: 1080, bleed: 0, fit: 'screen'}, format: 'png'}),
    'BorderLoop-fullscreen.png',
  );
  // The same box drawn as a window is a different product than the full-screen frame.
  assert.equal(sizeTag('border', {width: 1920, height: 1080, bleed: 0, fit: 'window'}), '1920x1080');
  assert.equal(sizeTag('border', {width: 640, height: 360, bleed: 48, fit: 'screen'}), '640x360');
  // Another bleed is another file size, so it is no longer the named size.
  assert.equal(sizeTag('chat', {width: 400, height: 600, bleed: 40}), '400x600');
  assert.equal(sizeTag('chat', {width: 400, height: 600, bleed: 32}), 'chat-standard');
  assert.equal(assetFileName({id: 'BlockLoop', kind: 'block', props: {width: 500, height: 100, bleed: 24}, format: 'webm'}), 'BlockLoop-500x100.webm');
  // A window's OBS mask has no bleed but keeps its size's name, tagged as the mask.
  assert.equal(
    assetFileName({id: 'BorderLoop', kind: 'border', props: {width: 640, height: 360, bleed: 0, fit: 'window', mask: true}, format: 'png'}),
    'BorderLoop-webcam-16x9-mask.png',
  );
  assert.equal(
    assetFileName({id: 'BorderLoop', kind: 'border', props: {width: 500, height: 300, bleed: 0, fit: 'window', mask: true}, format: 'png'}),
    'BorderLoop-500x300-mask.png',
  );
  // Sizes of another kind never name a file.
  assert.equal(matchNamedSize('block', {width: 400, height: 600, bleed: 32}), undefined);
  assert.throws(() => sizeTag('chat', {}), /width\/height/);
});

test('box: odd sizes and files above 4K are refused in English', () => {
  const schema = overlayBoxSchema({width: 400, height: 600, bleed: 32});
  for (const [field, input] of [
    ['width', {width: 401}], ['height', {height: 599}], ['bleed', {bleed: 33}],
  ] as const) {
    const result = schema.safeParse(input);
    assert(!result.success, field);
    assert.equal(result.error.issues[0]?.message, `${field} must be even: H.264 silently crops 1 px off odd dimensions.`);
  }
  for (const input of [{width: 14}, {width: 3842}, {bleed: -2}, {bleed: 258}, {width: 400.5}]) {
    assert.equal(schema.safeParse(input).success, false, JSON.stringify(input));
  }
  for (const input of [{width: 3840, height: 2160, bleed: 2}, {width: 3840, height: 16, bleed: 2}, {width: 3000, height: 3000, bleed: 0}]) {
    const result = schema.safeParse(input);
    assert(!result.success, JSON.stringify(input));
    assert.match(result.error.issues[0]!.message, /above the 3840×2160 limit: reduce width, height or bleed\.$/);
  }
});

test('box: even free sizes are accepted, up to exactly 4K', () => {
  const schema = overlayBoxSchema({width: 400, height: 600, bleed: 32});
  assert.deepEqual(schema.parse({}), {width: 400, height: 600, bleed: 32});
  for (const input of [
    {width: 16, height: 16, bleed: 0}, {width: 502, height: 318, bleed: 10}, {width: 3840, height: 2160, bleed: 0},
    {width: 2160, height: 3840, bleed: 0}, {width: 3776, height: 2096, bleed: 32},
  ]) {
    assert.deepEqual(schema.parse(input), input);
  }
});

test('box: the file centres the box inside the bleed', () => {
  assert.deepEqual(getBoxCanvas({width: 640, height: 360, bleed: 48}), {
    canvas: {width: 736, height: 456},
    box: {x: 48, y: 48, width: 640, height: 360},
  });
  for (const size of NAMED_SIZES) {
    assert.deepEqual(getBoxCanvas(size).canvas, canvasOf(size), size.id);
  }
});
