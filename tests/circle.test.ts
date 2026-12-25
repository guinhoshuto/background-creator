import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {resolveExport} from '../scripts/export';
import {planPack, realPackDeps, type PackManifest} from '../scripts/pack-plan';
import {buildExportOptions, parseRenderArgs} from '../scripts/render-args';
import {
  ACCENT_ARC_SPREAD, BlockFrame, blockLoopSchema, contentGlowOpacity, getBlockLayers, getBlockLayout, getBlockScene, type AccentArc,
  type BlockLoopProps,
} from '../src/overlays/block';
import {
  BorderFrame, borderLoopSchema, getBorderGeometry, getBorderLayout, getBorderMask, getBorderMaskElement, getBorderScene, getBorderSceneParts,
  type BorderLoopProps,
} from '../src/overlays/border';
import {
  MAX_CONTENT_OPACITY, PANEL_SHAPES, arcBandPath, contentClearance, fitPeriod, getStrokeMotion, inscribedRect, isCircle,
  lapsFor, perimeterLength, pointAt, rectContains, roundRectPath, roundRectSdf, samplePerimeter, shapeRadius,
  type Rect,
} from '../src/overlays/shared';
import {getCompositionMetadata} from '../src/settings';
import {
  NAMED_SIZES, assetFileName, canvasOf, getSize, matchNamedSize, sizeProps, sizeTag,
} from '../src/sizes';
import {cornersOf} from './helpers/glow-brute';
import {maskGroupsOf} from './helpers/masks';
import {assertSeamVelocity, type Sampler} from './helpers/scene-scans';
import {KIT_ALERTS, KIT_BAR_COLOURS, isBareKit, KIT_BACKGROUND_VARIANTS, KIT_STICKERS, KIT_THEMES, OVERLAY_THEMES, boxStylesOf, droppedWebms, isStaticOnly, layoutSizeCount} from './helpers/themes';

/**
 * Round blocks and round webcam borders: the shape prop, the round named sizes, the text area in
 * a circle, the decorations that follow it, the round window's mask and the files a pack sells.
 * The generic scans (determinism, periodicity, seam velocity) run on them in backgrounds.test.ts.
 */

const THEMES = OVERLAY_THEMES;
const presetOf = (kind: 'block' | 'border', theme: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../presets/${kind}-${theme}.json`, import.meta.url), 'utf8'));

const parseBlock = (input: object): BlockLoopProps => blockLoopSchema.parse(input);
const parseBorder = (input: object): BorderLoopProps => borderLoopSchema.parse(input);
const messagesOf = (schema: typeof blockLoopSchema | typeof borderLoopSchema, input: object) =>
  schema.safeParse(input).error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? [];

const ROUND_BLOCKS = ['circle-sm', 'circle', 'circle-lg'] as const;
const ROUND_BORDERS = ['webcam-round-sm', 'webcam-round', 'webcam-round-lg'] as const;
const sized = (id: string) => sizeProps(getSize(id));

/** Every corner of the rect lies within the inner edge of the arc's band. */
const arcClearOf = (arc: AccentArc, area: Rect) =>
  cornersOf(area).every(([x, y]) => Math.hypot(x - arc.cx, y - arc.cy) <= arc.outer - arc.width + 1e-9);

// ── The shape prop ──────────────────────────────────────────────────────────────────────────

test('Shape: block and border start rectangular; circle is a schema option, with an English description', () => {
  assert.deepEqual(PANEL_SHAPES, ['rectangle', 'circle']);
  for (const schema of [blockLoopSchema, borderLoopSchema]) {
    assert.equal(schema.parse({}).shape, 'rectangle');
    assert.equal(schema.safeParse({shape: 'oval'}).success, false);
  }
  for (const schema of [blockLoopSchema, borderLoopSchema]) {
    assert.match(schema.shape.shape.unwrap().description ?? '', /circle.*must be square/);
    assert.match(schema.shape.radius.unwrap().description ?? '', /with shape circle it is ignored, the radius is half the side/);
  }
});

test('Shape: a circle needs width equal to height, with the way out in the message', () => {
  assert.deepEqual(messagesOf(blockLoopSchema, {shape: 'circle'}), [[
    'shape', 'A circle needs equal width and height (the box is 640×360): use --size circle-sm, circle or circle-lg, make width and height equal or use shape rectangle.',
  ]]);
  assert.deepEqual(messagesOf(borderLoopSchema, {shape: 'circle'}), [[
    'shape', 'A circle needs equal width and height (the box is 640×360): use --size webcam-round-sm, webcam-round or webcam-round-lg, make width and height equal or use shape rectangle.',
  ]]);
  // Each way out is accepted.
  assert.equal(blockLoopSchema.safeParse({shape: 'circle', width: 360}).success, true);
  assert.equal(blockLoopSchema.safeParse({...sized('circle'), shape: 'circle'}).success, true);
  assert.equal(blockLoopSchema.safeParse({shape: 'rectangle'}).success, true);
  assert.equal(borderLoopSchema.safeParse({shape: 'circle', width: 360}).success, true);
  // Even a mask needs a square for a circle.
  assert.deepEqual(messagesOf(borderLoopSchema, {shape: 'circle', mask: true, bleed: 0, outputFormat: 'png'})[0]![0], 'shape');
});

test('Shape: a screen frame cannot be a circle; the message points to the round webcam', () => {
  const screen = {...sized('fullscreen'), width: 1080, height: 1080, shape: 'circle'};
  assert.deepEqual(messagesOf(borderLoopSchema, screen), [[
    'shape', 'A screen border follows the screen, which is rectangular: use shape rectangle with fit screen, or fit window for a round camera (--size webcam-round).',
  ]]);
  assert.equal(borderLoopSchema.safeParse({...screen, shape: 'rectangle'}).success, true);
  assert.equal(borderLoopSchema.safeParse({...sized('webcam-round')}).success, true);
  // A round screen frame in a wide box gets only this refusal, not first the square-box one whose
  // way out (square the box) would lead straight back here.
  const wide = {...sized('fullscreen'), shape: 'circle'};
  assert.deepEqual(messagesOf(borderLoopSchema, wide), messagesOf(borderLoopSchema, screen));
  assert.equal(borderLoopSchema.safeParse({...wide, shape: 'rectangle'}).success, true);
});

test('Shape: in a circle the radius is half the side, whatever radius says', () => {
  for (const radius of [0, 16, 200, 1920]) {
    assert.equal(shapeRadius({shape: 'circle', radius, width: 400, height: 400}), 200);
    assert.equal(shapeRadius({shape: 'rectangle', radius, width: 400, height: 400}), radius);
    const round = getBlockLayout(parseBlock({...sized('circle'), radius}));
    assert.equal(round.shape.radius, 160);
    assert.ok(round.circle && isCircle(round.shape) && isCircle(round.inner) && isCircle(round.track));
    assert.deepEqual(round, getBlockLayout(parseBlock({...sized('circle'), radius: 7})), 'the requested radius changes nothing');
    const window = getBorderGeometry(parseBorder({...sized('webcam-round'), radius})).layout;
    assert.deepEqual([window.window.radius, window.holeShape.radius], [200, 200]);
  }
  // A square with the old trick (radius ≥ half the side) is a circle too, laid out the same way.
  const trick = getBlockLayout(parseBlock({...sized('circle'), shape: 'rectangle', radius: 999}));
  assert.ok(trick.circle);
  assert.deepEqual(trick.content, getBlockLayout(parseBlock(sized('circle'))).content);
  assert.equal(getBlockLayout(parseBlock(sized('square'))).circle, false);
});

// ── Named sizes ─────────────────────────────────────────────────────────────────────────────

test('Round sizes: square box, bleed, file = box + 2·bleed and shape fixed by the size', () => {
  const expected = {
    'circle-sm': [160, 24, 208], circle: [320, 32, 384], 'circle-lg': [480, 32, 544],
    'webcam-round-sm': [280, 48, 376], 'webcam-round': [400, 48, 496], 'webcam-round-lg': [560, 48, 656],
  } as const;
  for (const [id, [side, bleed, file]] of Object.entries(expected)) {
    const size = getSize(id);
    assert.deepEqual([size.width, size.height, size.bleed], [side, side, bleed], id);
    assert.deepEqual(canvasOf(size), {width: file, height: file}, id);
    assert.equal(size.props?.shape, 'circle', id);
    if (size.kind === 'border') assert.equal(size.props?.fit, 'window', id);
  }
  // Every block and border size spells its shape out, so a size id alone fixes the product; the chat has none.
  for (const size of NAMED_SIZES) {
    // The chat, the vertical kind (fixed 1080×1920 screen, windows set by the layout) and the sticker kind
    // (one loose motif on a fixed 304×304 square) have none.
    if (size.kind === 'chat' || size.kind === 'vertical' || size.kind === 'sticker') {
      assert.equal(size.props?.shape, undefined, size.id);
      continue;
    }
    assert.ok(size.props?.shape, size.id);
    assert.equal(size.props.shape === 'circle', size.id.startsWith('circle') || size.id.startsWith('webcam-round'), size.id);
    if (size.props.shape === 'circle') assert.equal(size.width, size.height, size.id);
  }
  assert.match(getSize('webcam-square').use, /webcam-round/);
  assert.doesNotMatch(getSize('webcam-square').use, /radius 200/);
});

test('Round sizes: a rectangular size draws a rectangle even over a round preset, and vice versa', () => {
  const roundPreset = {...presetOf('border', 'neon'), shape: 'circle'};
  const rect = parseBorder({...roundPreset, ...sized('webcam-16x9')});
  assert.equal(rect.shape, 'rectangle');
  assert.equal(getBorderGeometry(rect).layout.window.radius, 16);
  const square = parseBorder({...roundPreset, ...sized('webcam-square')});
  assert.equal(square.shape, 'rectangle');
  const round = parseBorder({...presetOf('border', 'neon'), ...sized('webcam-round')});
  assert.equal(round.shape, 'circle');
  const card = parseBlock({...presetOf('block', 'neon'), shape: 'circle', ...sized('card')});
  assert.equal(card.shape, 'rectangle');
});

test('Round sizes: square and circle of the same box are different products, in the name too', () => {
  const box = {width: 400, height: 400, bleed: 48, fit: 'window'};
  assert.equal(matchNamedSize('border', box)?.id, 'webcam-square');
  assert.equal(matchNamedSize('border', {...box, shape: 'rectangle'})?.id, 'webcam-square');
  assert.equal(matchNamedSize('border', {...box, shape: 'circle'})?.id, 'webcam-round');
  assert.equal(matchNamedSize('block', {width: 480, height: 480, bleed: 32, shape: 'rectangle'})?.id, 'square');
  assert.equal(matchNamedSize('block', {width: 480, height: 480, bleed: 32, shape: 'circle'})?.id, 'circle-lg');
  // Masks match by the box and the shape.
  assert.equal(matchNamedSize('border', {...box, bleed: 0, mask: true, shape: 'circle'})?.id, 'webcam-round');
  assert.equal(matchNamedSize('border', {...box, bleed: 0, mask: true})?.id, 'webcam-square');
  // A free circle never takes the square's name.
  assert.equal(sizeTag('block', {width: 300, height: 300, bleed: 24, shape: 'circle'}), '300x300-circle');
  assert.equal(sizeTag('block', {width: 300, height: 300, bleed: 24, shape: 'rectangle'}), '300x300');
  assert.equal(assetFileName({id: 'BorderLoop', kind: 'border', props: {...box, shape: 'circle'}, format: 'webm'}), 'BorderLoop-webcam-round.webm');
  assert.equal(
    assetFileName({id: 'BorderLoop', kind: 'border', props: {...box, bleed: 0, shape: 'circle', mask: true}, format: 'png'}),
    'BorderLoop-webcam-round-mask.png',
  );
});

// ── The text area in a circle ───────────────────────────────────────────────────────────────

test('Round block: the text goes in the centred square, in whole px, with the larger padding to the stroke', () => {
  const inputs = [{}, ...THEMES.map((theme) => presetOf('block', theme)), {accent: 'top', accentSize: 20, paddingX: 4, paddingY: 30}];
  for (const input of inputs) {
    for (const id of ROUND_BLOCKS) {
      const props = parseBlock({...input, ...sized(id)});
      const layout = getBlockLayout(props);
      const label = `${JSON.stringify(input).slice(0, 30)} ${id}`;
      const {inner, content} = layout;
      const centre = {x: layout.box.x + layout.box.width / 2, y: layout.box.y + layout.box.height / 2};
      for (const value of Object.values(content)) assert.ok(Number.isInteger(value), `${label}: whole px`);
      assert.equal(content.width, content.height, `${label}: square`);
      assert.equal(content.width % 2, 0, `${label}: even side, centred on whole px`);
      assert.deepEqual([content.x + content.width / 2, content.y + content.height / 2], [centre.x, centre.y], `${label}: centred`);
      // Every corner keeps the accent and the larger padding from the inside of the stroke…
      const inset = (props.accent === 'none' ? 0 : props.accentSize) + Math.max(props.paddingX, props.paddingY);
      assert.ok(contentClearance(inner, content) >= inset - 1e-9, `${label}: clearance to the stroke`);
      assert.ok(rectContains(layout.box, content));
      // …and it is the largest such square: two more pixels would cross that line.
      const bigger = {x: content.x - 1, y: content.y - 1, width: content.width + 2, height: content.height + 2};
      assert.ok(contentClearance(inner, bigger) < inset, `${label}: the largest square that fits`);
      // The glow stays under the legibility limit over it.
      assert.ok(contentGlowOpacity({...layout, glow: props.glow, glowStrength: props.glowStrength}) <= MAX_CONTENT_OPACITY, label);
    }
  }
  // The sizes the buyer gets, for the default neon look (accent off): the square of the text.
  assert.deepEqual(ROUND_BLOCKS.map((id) => getBlockLayout(parseBlock(sized(id))).content.width), [72, 186, 298]);
});

test('Round block: padding or a bar that leaves no room is refused with the way out', () => {
  const small = sized('circle-sm');
  assert.deepEqual(messagesOf(blockLoopSchema, {...small, paddingX: 80}), [
    ['padding', 'The padding leaves no room for the content: reduce padding or strokeWidth, or enlarge the box.'],
  ]);
  assert.equal(blockLoopSchema.safeParse({...small, paddingX: 60}).success, true);
  // A bright rim light needs a pixel between the text and the line, as on a rectangle. With a 3 px
  // stroke and no padding the whole-pixel square comes within 0.64 px of it.
  const rim = {...small, paddingX: 0, paddingY: 0, strokeWidth: 3, glow: 0, halo: 0, rimLight: 1};
  assert.match(messagesOf(blockLoopSchema, rim).map(([, message]) => message).join(), /The top rim light would touch the text area/);
  assert.equal(blockLoopSchema.safeParse({...rim, paddingX: 1}).success, true);
});

// ── Decorations on a circle ─────────────────────────────────────────────────────────────────

test('Round block: the accent is a 120° arc inside the stroke, on the left or at the top, clear of the text', () => {
  assert.equal(ACCENT_ARC_SPREAD, Math.PI / 3);
  for (const id of ROUND_BLOCKS) {
    for (const accent of ['left', 'top'] as const) {
      for (const accentSize of [2, 6, 24]) {
        const props = parseBlock({...sized(id), accent, accentSize});
        const layout = getBlockLayout(props);
        const label = `${id} ${accent} ${accentSize}`;
        const arc = layout.accentArc!;
        assert.equal(layout.accent, null, label);
        assert.deepEqual([arc.nx, arc.ny], accent === 'left' ? [-1, 0] : [0, -1], label);
        assert.equal(arc.width, accentSize, `${label}: fixed thickness in px`);
        // Its outer edge is the inside of the stroke, concentric with the panel.
        assert.equal(arc.outer, layout.inner.width / 2);
        assert.deepEqual([arc.cx, arc.cy], [layout.inner.x + arc.outer, layout.inner.y + arc.outer]);
        assert.ok(arcClearOf(arc, layout.content), `${label}: the arc does not reach the text`);
        const [element] = getBlockLayers(props, 0, 480).accent;
        assert.deepEqual(element, {type: 'arc', ...arc, color: props.accentColor, opacity: 1});
        // The band's path: two arcs of the circle and the two radial ends, 120° apart.
        const d = arcBandPath(arc);
        assert.equal((d.match(/A/g) ?? []).length, 2, label);
        const at = (angle: number, radius: number) => [arc.cx + radius * Math.cos(angle), arc.cy + radius * Math.sin(angle)];
        const middle = Math.atan2(arc.ny, arc.nx);
        const [x0, y0] = at(middle - ACCENT_ARC_SPREAD, arc.outer);
        assert.ok(d.startsWith(`M${Math.round(x0! * 1000) / 1000} ${Math.round(y0! * 1000) / 1000}A${arc.outer} ${arc.outer} 0 0 1 `), `${label}: ${d}`);
      }
    }
  }
  // The rendered layer is clipped to the arc band, not to the panel.
  const props = parseBlock({...sized('circle'), accent: 'left', accentSheen: 1});
  const markup = renderToStaticMarkup(createElement(BlockFrame, {props, frame: 0, durationInFrames: 480}));
  const clip = /<clipPath id="block-accent-clip"[^>]*><path d="([^"]+)"/.exec(markup)!;
  assert.equal(clip[1], arcBandPath(getBlockLayout(props).accentArc!));
  assert.match(markup, new RegExp(`<path d="${arcBandPath(getBlockLayout(props).accentArc!).replace(/[.]/g, '\\.')}" fill="${props.accentColor}" opacity="1"></path>`));
});

test('Round block: the accent\'s glint makes whole turns through the middle of the arc, tangent to it, without a jump', () => {
  for (const accent of ['left', 'top'] as const) {
    for (const seed of [-7, 1, 2026]) {
      const props = parseBlock({...sized('circle'), accent, accentSize: 10, accentSheen: 2, seed});
      const arc = getBlockLayout(props).accentArc!;
      const middle = arc.outer - arc.width / 2;
      let visible = 0;
      let previous: {cx: number; cy: number} | null = null;
      for (let frame = 0; frame <= 480; frame++) {
        const sheen = getBlockLayers(props, frame, 480).accent[1]!;
        assert.equal(sheen.type, 'sheen');
        if (sheen.type !== 'sheen') continue;
        const radius = Math.hypot(sheen.cx - arc.cx, sheen.cy - arc.cy);
        assert.ok(Math.abs(radius - middle) < 1e-9, 'in the middle of the band');
        // Tangent: its motion direction is perpendicular to the radius.
        assert.ok(Math.abs((sheen.cx - arc.cx) * sheen.nx + (sheen.cy - arc.cy) * sheen.ny) < 1e-6, 'tangent');
        assert.equal(sheen.length, arc.width, 'as wide as the band');
        // Never a jump: one frame moves it 2 turns / 480 frames of the circle at most.
        if (previous) assert.ok(Math.hypot(sheen.cx - previous.cx, sheen.cy - previous.cy) <= (2 * 2 * Math.PI * middle) / 480 + 1e-9);
        previous = sheen;
        const angle = Math.atan2(sheen.cy - arc.cy, sheen.cx - arc.cx) - Math.atan2(arc.ny, arc.nx);
        const off = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
        if (off < ACCENT_ARC_SPREAD) visible++;
      }
      // Two crossings of a third of the circle per cycle: about two thirds of 480 frames × 1/3.
      assert.ok(visible > 0.25 * 480 && visible < 0.42 * 480, `${accent} seed ${seed}: ${visible}`);
      assert.deepEqual(getBlockLayers(props, 480, 480).accent, getBlockLayers(props, 0, 480).accent);
    }
  }
});

test('Round: the top glint lights only the top arc of the circle, fading out by the middle', () => {
  const props = parseBlock({...sized('circle'), rimLight: 0.9, paddingX: 24, paddingY: 24});
  const [rim] = getBlockLayers(props, 0, 480).rim;
  const inner = getBlockLayout(props).inner;
  assert.ok(rim);
  assert.equal(rim.corner, rim.width / 2, 'the stroke is the circle itself');
  assert.equal(rim.hold, 0, 'no straight stretch to hold the light');
  assert.equal(rim.fade, rim.height / 2, 'fades out by half the height');
  assert.ok(Math.abs(roundRectSdf(inner, rim.x + rim.width / 2, rim.y - 0.5)) < 1e-9);
  const markup = renderToStaticMarkup(createElement(BlockFrame, {props, frame: 0, durationInFrames: 480}));
  const gradient = /<linearGradient id="block-rim-rim-0"[^>]*y1="([\d.]+)"[^>]*y2="([\d.]+)">([\s\S]*?)<\/linearGradient>/.exec(markup)!;
  assert.equal(Number(gradient[2]) - Number(gradient[1]), rim.height / 2);
  assert.equal((gradient[3]!.match(/<stop/g) ?? []).length, 2, 'from a lit top to a dark middle, without a plateau');
  // A rectangle keeps its hold over the top corners.
  const [flat] = getBlockLayers(parseBlock({rimLight: 0.9}), 0, 480).rim;
  assert.ok(flat && flat.hold === flat.corner && flat.hold > 0);
  // The border's glass rim follows its round band the same way.
  const round = parseBorder({...presetOf('border', 'glass'), ...sized('webcam-round')});
  const [bandRim] = getBorderSceneParts(round, 0, 480).rim;
  assert.ok(bandRim && bandRim.hold === 0 && bandRim.corner === bandRim.width / 2);
});

test('Round block: the fill, the halo and the glass glint follow the circle (clip and halo by the same outline)', () => {
  for (const theme of THEMES) {
    const props = parseBlock({...presetOf('block', theme), ...sized('circle')});
    const layout = getBlockLayout(props);
    const markup = renderToStaticMarkup(createElement(BlockFrame, {props, frame: 100, durationInFrames: 480}));
    // A trembling line is the circle's edge: the fill stops at the ink (fillClipOf).
    const pen = getBlockLayers(props, 100, 480).stroke.find((element) => element.type === 'tremble');
    const circle = pen ? pen.line : roundRectPath(layout.shape);
    assert.match(markup, new RegExp(`<clipPath id="block-fill-clip"[^>]*><path d="${circle.replace(/[.]/g, '\\.')}"`), theme);
    if (props.halo > 0) assert.ok(markup.includes(`<path d="${circle}" fill="#000000">`), `${theme}: the halo is masked by the circle`);
  }
});

// ── Round borders ───────────────────────────────────────────────────────────────────────────

test('Round border: the window is a transparent disc, and everything that leaves the box fits in the bleed', () => {
  for (const theme of THEMES) {
    for (const id of ROUND_BORDERS) {
      for (const corners of ['none', 'brackets', 'jewels'] as const) {
        const props = parseBorder({...presetOf('border', theme), corners, ...sized(id)});
        const geometry = getBorderGeometry(props);
        const {layout} = geometry;
        const label = `${theme} ${id} ${corners}`;
        const side = getSize(id).width;
        // The hole is the whole disc, the window itself, and its reported rect lies inside it.
        assert.deepEqual(layout.holeShape, {...layout.box, radius: side / 2}, label);
        assert.deepEqual(layout.hole, inscribedRect(layout.holeShape), label);
        assert.ok(isCircle(geometry.band) && isCircle(layout.outer) && geometry.tracks.every(isCircle), `${label}: concentric`);
        assert.ok(layout.outset <= props.bleed, `${label}: outset ${layout.outset} ≤ bleed ${props.bleed}`);
        // Brackets: four arcs outside the band, centred on the diagonals, their outer edge within the outset.
        const centre = {x: layout.box.x + side / 2, y: layout.box.y + side / 2};
        for (const {s, half} of corners === 'brackets' ? geometry.brackets : []) {
          const track = geometry.tracks[2];
          const mid = pointAt(track, s);
          const angle = Math.atan2(mid.y - centre.y, mid.x - centre.x);
          assert.ok(Math.abs(Math.abs(Math.cos(angle)) - Math.SQRT1_2) < 1e-9, `${label}: on the diagonal`);
          assert.ok(half < (Math.PI / 4) * (track.width / 2), `${label}: they do not close a ring`);
          const edge = track.width / 2 + geometry.cornerWidth / 2;
          assert.ok(edge - side / 2 <= geometry.cornerOutset + 1e-9, label);
          for (const point of samplePerimeter(track, s - half, s + half, 2)) {
            assert.ok(Math.abs(roundRectSdf(layout.outer, point.x, point.y) - props.cornerGap - geometry.cornerWidth / 2) < 1e-6, `${label}: outside the frame`);
            const reach = Math.max(layout.box.x - point.x, point.x - (layout.box.x + side), layout.box.y - point.y, point.y - (layout.box.y + side));
            assert.ok(reach + geometry.cornerWidth / 2 <= geometry.cornerOutset + 1e-9, `${label}: within the outset`);
          }
        }
        // Gems: on the ring at the diagonals, never touching the hole.
        for (const gem of corners === 'jewels' ? geometry.gems : []) {
          const angle = Math.atan2(gem.y - centre.y, gem.x - centre.x);
          assert.ok(Math.abs(Math.abs(Math.cos(angle)) - Math.SQRT1_2) < 1e-9, `${label}: gem on the diagonal`);
          assert.ok(roundRectSdf(layout.holeShape, gem.x, gem.y) >= props.gemSize / 2 - 1e-9, `${label}: gem clear of the hole`);
          assert.ok(roundRectSdf(geometry.band, gem.x, gem.y) <= props.gemSize / 2, `${label}: gem on the ring`);
        }
      }
    }
  }
});

test('Round border: the brackets have the same length in px at every round size, and cornerSize controls it', () => {
  const bracketLength = (id: string, cornerSize: number) => {
    const geometry = getBorderGeometry(parseBorder({...presetOf('border', 'neon'), corners: 'brackets', cornerSize, ...sized(id)}));
    const lengths = geometry.brackets.map(({half}) => 2 * half);
    assert.ok(lengths.every((length) => length === lengths[0]));
    return lengths[0]!;
  };
  for (const cornerSize of [4, 28]) {
    // An arc of 4·cornerSize px (112 px at the default), whatever the circle's size.
    for (const id of ROUND_BORDERS) assert.ok(Math.abs(bracketLength(id, cornerSize) - 4 * cornerSize) < 1e-9, `${id} ${cornerSize}`);
  }
  assert.ok(bracketLength('webcam-round', 40) > bracketLength('webcam-round', 28), 'cornerSize changes the round bracket');
  // A long bracket stops at 70% of a quarter, so the four never close into a ring.
  for (const id of ROUND_BORDERS) {
    const geometry = getBorderGeometry(parseBorder({...presetOf('border', 'neon'), corners: 'brackets', cornerSize: 512, ...sized(id)}));
    const quarter = perimeterLength(geometry.tracks[2]) / 4;
    for (const {half} of geometry.brackets) assert.ok(Math.abs(2 * half - 0.7 * quarter) < 1e-9, id);
  }
  // A square box with the radius trick is a circle too, and so are its brackets.
  const trick = getBorderGeometry(parseBorder({...sized('webcam-square'), radius: 200, corners: 'brackets', cornerSize: 28}));
  assert.ok(trick.brackets.every(({half}) => Math.abs(2 * half - 112) < 1e-9));
  // A rectangular window keeps its arms: the corner's curve plus cornerSize on each side.
  assert.ok(Math.abs(bracketLength('webcam-square', 40) - bracketLength('webcam-square', 28) - 24) < 1e-9);
});

test('Round border: nothing is drawn inside the disc, in any frame', () => {
  for (const theme of THEMES) {
    const props = parseBorder({...presetOf('border', theme), ...sized('webcam-round-sm')});
    const markup = renderToStaticMarkup(createElement(BorderFrame, {props, frame: 123, durationInFrames: 480}));
    // The frame group hides the disc from every layer.
    const {layout} = getBorderGeometry(props);
    assert.ok(markup.includes(`<mask id="border-frame-hole"`), theme);
    assert.ok(markup.includes(`<path d="${roundRectPath(layout.holeShape)}" fill="#000000">`), theme);
    const {stroke} = getBorderSceneParts(props, 123, 480);
    for (const element of stroke) assert.ok(element.width <= props.thickness);
  }
});

test('Round border: marching ants, comets and gradient on P = 2πr, whole turns, and aliasing refused at the limit', () => {
  for (const id of ROUND_BORDERS) {
    const track = getBorderGeometry(parseBorder(sized(id))).tracks[0];
    const r = track.width / 2;
    const perimeter = perimeterLength(track);
    assert.ok(Math.abs(perimeter - 2 * Math.PI * r) < 1e-9, id);
    // The closed form matches the sampled polyline, and the track closes on itself.
    const points = samplePerimeter(track, 0, perimeter, 0.5);
    const polyline = points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index]!.x, point.y - points[index]!.y), 0);
    assert.ok(Math.abs(polyline - perimeter) / perimeter < 1e-4, id);
    const [start, end] = [pointAt(track, 0), pointAt(track, perimeter)];
    assert.ok(Math.hypot(start.x - end.x, start.y - end.y) < 1e-9, id);
    for (const [strokeMotion, extra] of [
      ['dashes', {dashLength: 18, gapLength: 12}], ['comets', {cometSpacing: 640}], ['gradient', {gradientLength: 480}],
    ] as const) {
      const props = parseBorder({...sized(id), strokeMotion, strokeColors: ['#22D3EE', '#E879F9', '#A78BFA'], ...extra});
      const motion = getStrokeMotion(props, track);
      assert.ok(Number.isInteger(motion.count) && motion.count >= 1, `${id} ${strokeMotion}`);
      assert.ok(Math.abs(motion.count * motion.period - perimeter) < 1e-6, `${id} ${strokeMotion}: n·period = P`);
      assert.equal(motion.laps, lapsFor(props.strokeSpeed, props.durationSeconds, motion.period * motion.unitsPerPeriod));
      assert.ok(Number.isInteger(motion.laps) && motion.laps >= 1);
    }
    assert.equal(fitPeriod(perimeter, 640).n, Math.max(1, Math.round(perimeter / 640)));
    // Aliasing: the limit the message names is accepted, one px/s more is refused.
    const ants = {...sized(id), strokeMotion: 'dashes', dashLength: 4, gapLength: 4, strokeColors: ['#FFFFFF']};
    const [, message] = messagesOf(borderLoopSchema, {...ants, strokeSpeed: 4000})[0]!;
    assert.match(message!, /Speed too high for the dashes/);
    const limit = Number(/strokeSpeed up to ([\d.]+) px\/s/.exec(message!)![1]);
    assert.equal(borderLoopSchema.safeParse({...ants, strokeSpeed: limit}).success, true, id);
    assert.equal(borderLoopSchema.safeParse({...ants, strokeSpeed: limit + 1}).success, false, id);
  }
});

test('Round: the cycle closes at N for every theme and round size, in WebM and GIF', () => {
  for (const theme of THEMES) {
    for (const outputFormat of ['webm', 'gif'] as const) {
      const {durationInFrames} = getCompositionMetadata({durationSeconds: 7.3, outputFormat});
      for (const id of ROUND_BLOCKS) {
        const props = parseBlock({...presetOf('block', theme), ...sized(id), durationSeconds: 7.3, outputFormat, accentSheen: 1});
        assert.deepEqual(getBlockLayers(props, durationInFrames, durationInFrames), getBlockLayers(props, 0, durationInFrames), `${theme} ${id}`);
      }
      for (const id of ROUND_BORDERS) {
        const props = parseBorder({...presetOf('border', theme), ...sized(id), durationSeconds: 7.3, outputFormat});
        const at = (frame: number) => getBorderSceneParts(props, frame, durationInFrames);
        assert.deepEqual(at(durationInFrames), at(0), `${theme} ${id}`);
      }
    }
  }
});

test('Round: the speed stays continuous at the seam on the large circle too, with the accent glint at full speed', () => {
  // The glint turns round the biggest circle four times a cycle; near the top of its circle one
  // coordinate barely moves while it accelerates hard, which the scan must not take for a seam.
  const blockSample: Sampler = (input, frame, length) => getBlockScene(parseBlock({
    ...sized('circle-lg'), fill: 'stripes', fillSpeed: 48, strokeMotion: 'dashes', accent: 'left', accentSheen: 4,
    glowPulses: 4, halo: 32, ...input,
  }), frame, length);
  assertSeamVelocity('BlockLoop (circle-lg, maximums)', blockSample);
  for (const theme of THEMES) {
    for (const accent of ['left', 'top'] as const) {
      assertSeamVelocity(`BlockLoop ${theme} circle-lg ${accent}`, (input, frame, length) =>
        getBlockScene(parseBlock({...presetOf('block', theme), ...sized('circle-lg'), accent, accentSheen: 4, ...input}), frame, length));
    }
  }
  assertSeamVelocity('BorderLoop (webcam-round-lg, maximums)', (input, frame, length) => getBorderScene(parseBorder({
    ...sized('webcam-round-lg'), fill: 'dots', fillColors: ['#0B0620', '#E879F9'], strokeMotion: 'gradient', lines: 2,
    corners: 'jewels', cornerPulses: 4, glowPulses: 4, ...input,
  }), frame, length));
  // The scan still catches a real seam: a point turning round a circle whose speed jumps there.
  const kinked: Sampler = (_input, frame, length) => {
    const t = ((frame % length) + length) % length / length;
    const angle = 2 * Math.PI * (t + 0.05 * Math.sin(Math.PI * t));
    return [{x: 200 * Math.cos(angle), y: 200 * Math.sin(angle), opacity: 1}];
  };
  assert.throws(() => assertSeamVelocity('kink', kinked), /kink seed -?\d+ 0\.[xy]: velocity/);
});

// ── The round webcam's mask ─────────────────────────────────────────────────────────────────

test('Round mask: a white disc the size of the webcam, with the shape in the name', () => {
  for (const id of ROUND_BORDERS) {
    const side = getSize(id).width;
    for (const theme of THEMES) {
      const maskProps = getBorderMask(parseBorder({...presetOf('border', theme), ...sized(id)}))!;
      assert.deepEqual(maskProps, {
        width: side, height: side, shape: 'circle', radius: side / 2, fit: 'window', mask: true, bleed: 0,
        outputFormat: 'png', transparent: true,
      }, `${theme} ${id}: the same in every theme`);
      const mask = parseBorder(maskProps);
      assert.deepEqual(getBorderMaskElement(mask), {
        type: 'mask-window', x: 0, y: 0, width: side, height: side, corner: side / 2, color: '#FFFFFF', opacity: 1,
      });
      assert.deepEqual(getBorderLayout(mask).canvas, {width: side, height: side});
      assert.equal(matchNamedSize('border', mask)?.id, id);
      assert.equal(sizeTag('border', mask), id);
    }
  }
});

test('CLI: --size webcam-round and circle name the file, and the mask comes out with --bleed 0', () => {
  const cli = (...args: string[]) => parseRenderArgs(args);
  for (const [composition, id] of [['BorderLoop', 'webcam-round'], ['BorderLoop', 'webcam-round-lg'], ['BlockLoop', 'circle'], ['BlockLoop', 'circle-sm']] as const) {
    const kind = composition === 'BorderLoop' ? 'border' : 'block';
    for (const format of ['webm', 'png', 'mov'] as const) {
      const {output, props} = resolveExport(buildExportOptions(cli(composition, '--size', id, '--format', format), presetOf(kind, 'neon')));
      assert.equal(path.basename(output), `${composition}-${id}.${format}`);
      assert.equal((props as {shape: string}).shape, 'circle');
    }
  }
  const mask = resolveExport(buildExportOptions(cli('BorderLoop', '--size', 'webcam-round', '--bleed', '0', '--format', 'png'), {mask: true}));
  assert.equal(path.basename(mask.output), 'BorderLoop-webcam-round-mask.png');
  assert.equal((mask.props as {radius: number}).radius, 16, 'the requested radius stays in the props…');
  assert.equal(getBorderMaskElement(mask.props as BorderLoopProps).corner, 200, '…but the mask is the disc');
  assert.throws(() => resolveExport(buildExportOptions(cli('BorderLoop', '--size', 'webcam-round', '--format', 'png'), {mask: true})),
    /use bleed 0 \(with --size, add --bleed 0\)/);
});

// ── Packs ───────────────────────────────────────────────────────────────────────────────────

test('Packs: the round sizes ship in webm and png (static borders only in png), and every round webcam gets its mask', () => {
  for (const name of THEMES) {
    const manifest = JSON.parse(readFileSync(new URL(`../packs/${name}.json`, import.meta.url), 'utf8')) as PackManifest;
    const plan = planPack(manifest, realPackDeps);
    const files = plan.map((file) => path.posix.relative(`out/packs/${name}`, file.output));
    for (const id of ROUND_BLOCKS) {
      for (const format of ['webm', 'png']) assert.ok(files.includes(`text-boxes/${name}-${id}.${format}`), `${name}: ${id}.${format}`);
    }
    // The kits also ship every size without ornaments (variant plain).
    const kit = (KIT_THEMES as readonly string[]).includes(name);
    const twins = kit && !isBareKit(name);
    for (const id of ROUND_BLOCKS.filter(() => twins)) {
      for (const format of ['webm', 'png']) assert.ok(files.includes(`text-boxes/${name}-${id}-plain.${format}`), `${name}: ${id} without ornaments`);
    }
    // A kit may ship its borders as still PNG only (STATIC_ONLY).
    const borderFormats = isStaticOnly(name, 'BorderLoop') ? ['png'] : ['webm', 'png'];
    for (const id of ROUND_BORDERS) {
      for (const format of borderFormats) assert.ok(files.includes(`borders/${name}-${id}.${format}`), `${name}: ${id}.${format}`);
      if (twins) for (const format of borderFormats) assert.ok(files.includes(`borders/${name}-${id}-plain.${format}`), `${name}: ${id} without ornaments`);
      // OBS stretches the mask to the camera, so every round webcam shares one disc, named after
      // webcam-round and drawn at the widest round size.
      const mask = plan.find((file) => file.output.endsWith(`masks/${name}-webcam-round-mask.png`))!;
      assert.ok(mask, `${name}: mask of ${id}`);
      assert.deepEqual([mask.exportProps.shape, mask.exportProps.radius, mask.canvas.width], ['circle', 280, 560]);
      for (const file of plan.filter((entry) => entry.size === id && entry.role !== 'mask')) assert.equal(file.mask, mask.output);
    }
    // The square webcam keeps its own (rounded-rect) mask; with square corners it has none.
    const square = plan.find((file) => file.output.endsWith(`masks/${name}-webcam-square-mask.png`));
    assert.equal(square?.exportProps.shape, maskGroupsOf(name).of('webcam-square') ? 'rectangle' : undefined, name);
    assert.ok(!plan.some((file) => /round-(sm|lg)-mask/.test(file.output)), `${name}: a single disc`);
    // Kits: the background (one per variant where KIT_BACKGROUND_VARIANTS names some), 24 sizes with ornaments (no screens, no
    // Twitch panel) and 26 without, in two formats, plus one mask per window shape, shared by both (seven with rounded corners:
    // maskGroupsOf), and each loose sticker KIT_STICKERS names, in two formats. Dies with: a variant dropped from
    // KIT_BACKGROUND_VARIANTS['sticker-pop']; F2-4 (mutations-stickers-f2.json), the sparkle-cream item left out.
    // Each box style (KIT_BOX_STYLES) ships the 24 + 26 again, on the same masks. Dies with (mutations-boxes-f2.json):
    // F2-7, webcam-vertical left out of the indigo-pop frames with ornaments.
    const styles = boxStylesOf(name).length;
    const backgrounds = KIT_BACKGROUND_VARIANTS[name as keyof typeof KIT_BACKGROUND_VARIANTS]?.length ?? 1;
    const stickers = KIT_STICKERS[name as keyof typeof KIT_STICKERS]?.length ?? 0;
    // Each alert play (KIT_ALERTS) ships one WebM.
    const alerts = KIT_ALERTS[name as keyof typeof KIT_ALERTS]?.length ?? 0;
    // A bare kit ships its sizes once, plus the layout bar in each extra colour (KIT_BAR_COLOURS).
    const colours = KIT_BAR_COLOURS[name as keyof typeof KIT_BAR_COLOURS]?.length ?? 0;
    const stills = droppedWebms(name);
    // A pack after the layout grid adds its five sizes to each half (layoutSizeCount; PRE_GRID_PACKS keep theirs).
    const layout = layoutSizeCount('chat', name) + layoutSizeCount('block', name) + layoutSizeCount('border', name);
    assert.equal(plan.length, (name === 'halloween' ? 67 : kit ? 2 * backgrounds + 2 * stickers + alerts + (1 + styles) * ((twins ? 2 * (24 + layout) : 0) + 2 * (26 + layout) + 2 * colours) + maskGroupsOf(name).masks.length : 63) - stills, name);
  }
});

test('Packs: two themes with different radii share the same round mask', () => {
  const border = (preset: string, format: 'webm' | 'png') => ({composition: 'BorderLoop', preset, sizes: ['webcam-round'], formats: [format]});
  const plan = planPack({name: 'test', items: [border('border-neon', 'webm'), border('border-pastel', 'png')]}, realPackDeps);
  assert.deepEqual(plan.filter((file) => file.role === 'mask').map((file) => path.posix.basename(file.output)), ['test-webcam-round-mask.png']);
});
