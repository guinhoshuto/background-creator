import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  ChatFrame, chatCatalogEntry, chatGlowSources, chatLoopSchema, getChatLayers, getChatLayout, getChatScene, type ChatLoopProps,
} from '../src/overlays/chat';
import {
  MAX_CONTENT_OPACITY, getStrokeMotion, glowOverArea, layoutPanel, maxSpeedFor, minBleedFor, perimeterLength, rectContains,
  roundRectSdf, type Rect, type RoundRect,
} from '../src/overlays/shared';
import {getCompositionMetadata} from '../src/settings';
import {sizeProps, sizesForKind} from '../src/sizes';
import {bruteGlowAt, cornersOf} from './helpers/glow-brute';
import {
  assertDeterministic, assertPeriodic, assertSeamVelocity, assertValidElements, type Sampler, type Scene, type SceneInput,
} from './helpers/scene-scans';
import {CHAT_STROKE_WIDTHS, isBareKit, OVERLAY_THEMES, boxStylesOf, chatStrokeWidthFits, type KitTheme} from './helpers/themes';
import {rootDefaultProps} from './helpers/find-composition';
import {RemotionRoot} from '../src/Root';

const THEMES = OVERLAY_THEMES;

const readPreset = (theme: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../presets/chat-${theme}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;

const PRESETS = Object.fromEntries(THEMES.map((theme) => [theme, readPreset(theme)])) as Record<(typeof THEMES)[number], Record<string, unknown>>;

/** The kits' box styles (KIT_BOX_STYLES), by `<theme>-<style>`: presets/chat-<theme>-<style>.json, shipped beside the theme's own. */
const STYLE_PRESETS: Record<string, Record<string, unknown>> = Object.fromEntries(THEMES.flatMap((theme) =>
  boxStylesOf(theme).map((style) => [`${theme}-${style}`, readPreset(`${theme}-${style}`)])));

const CHAT_SIZES = sizesForKind('chat');

const parse = (input: object): ChatLoopProps => chatLoopSchema.parse(input);

const sampler = (input: object): Sampler => (scene: SceneInput, frame: number, length: number): Scene =>
  getChatScene(parse({...input, ...scene}), frame, length);

const issuesOf = (input: object) => {
  const result = chatLoopSchema.safeParse(input);
  return result.success ? [] : result.error.issues;
};

// ── Generic scans ───────────────────────────────────────────────────────────────────────────

const CASES: {id: string; input: object}[] = [
  {id: 'default (neon)', input: {}},
  ...THEMES.map((theme) => ({id: `preset ${theme}`, input: PRESETS[theme]})),
  ...Object.entries(STYLE_PRESETS).map(([style, input]) => ({id: `preset ${style}`, input})),
  ...CHAT_SIZES.map((size) => ({id: `size ${size.id}`, input: sizeProps(size)})),
  {id: 'no header, marching ants', input: {headerHeight: 0, strokeMotion: 'dashes', strokeColors: ['#FFFFFF', '#22D3EE']}},
  {id: 'pill with a header, gradient on the stroke', input: {radius: 999, strokeMotion: 'gradient', padding: 24, headerHeight: 64}},
  {id: 'stripes, pulse, pulsing halo', input: {fill: 'stripes', strokeMotion: 'pulse', strokePulses: 3, glowPulses: 2, halo: 24}},
  {id: 'sparkles in place, square corners', input: {fill: 'sparkles', radius: 0, strokeWidth: 4, headerLineWidth: 0}},
  {id: 'vertical with glass', input: {...sizeProps(CHAT_SIZES.find((size) => size.id === 'chat-vertical')!), fill: 'glass', fillColors: ['#FFFFFF']}},
];

for (const {id, input} of CASES) {
  const sample = sampler(input);
  test(`ChatLoop ${id}: seed and frame determine the scene`, () => {
    assertDeterministic(id, sample);
    assert.notDeepEqual(sample({seed: 42}, 180, 480), sample({seed: 42}, 137, 480), `${id}: the scene moves`);
  });
  test(`ChatLoop ${id}: the cycle closes at N for 50/60 fps and fractional durations`, () => assertPeriodic(id, sample));
  test(`ChatLoop ${id}: continuous velocity at the seam, no exceptions`, () => assertSeamVelocity(id, sample));
  test(`ChatLoop ${id}: valid dimensions and opacities`, () => assertValidElements(id, sample));
}

// ── Sizes and layout ────────────────────────────────────────────────────────────────────────

const inside = (shape: RoundRect, rect: Rect) =>
  [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y + rect.height]]
    .every(([x, y]) => roundRectSdf(shape, x!, y!) <= 1e-9);

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('Sizes: the 8 chat sizes, in every theme, give the table\'s file with the glow inside the bleed', () => {
  assert.deepEqual(CHAT_SIZES.map((size) => size.id), ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'layout-chat', 'layout-chat-tall', 'layout-chat-lg']);
  for (const size of CHAT_SIZES) {
    for (const [theme, preset] of [['default', {}], ...Object.entries(PRESETS)] as const) {
      const props = parse({...preset, ...sizeProps(size)});
      const layout = getChatLayout(props);
      const label = `${size.id} ${theme}`;
      assert.deepEqual(layout.canvas, {width: size.width + 2 * size.bleed, height: size.height + 2 * size.bleed}, label);
      assert.deepEqual(layout.box, {x: size.bleed, y: size.bleed, width: size.width, height: size.height}, label);
      assert.deepEqual(getCompositionMetadata(props, layout.canvas).width, layout.canvas.width);
      assert.ok(layout.outset <= size.bleed, `${label}: glow ${layout.outset} > bleed ${size.bleed}`);
      assert.ok(inside(layout.inner, layout.content), `${label}: content inside the stroke and the corners`);
      // A bare kit's chat is one clean sheet, with no header; every other theme has a title to check.
      assert.equal(layout.header === null, isBareKit(theme), label);
      if (layout.header) assert.ok(inside(layout.inner, layout.header), `${label}: title inside the stroke and the corners`);
      for (const rect of [layout.content, ...(layout.header ? [layout.header] : [])]) {
        assert.ok(rect.width >= 1 && rect.height >= 1, label);
        for (const value of Object.values(rect)) assert.ok(Number.isInteger(value), `${label}: whole pixels`);
      }
    }
  }
  // The full-height column: the file is exactly the screen's height.
  const column = getChatLayout(parse(sizeProps(CHAT_SIZES.find((size) => size.id === 'chat-column')!)));
  assert.deepEqual(column.canvas, {width: 512, height: 1080});
  const vertical = getChatLayout(parse(sizeProps(CHAT_SIZES.find((size) => size.id === 'chat-vertical')!)));
  assert.deepEqual(vertical.canvas, {width: 1024, height: 704});
});

test('Layout: the header sits at the top, the line right below it and the messages one padding after', () => {
  const props = parse({});
  const layout = getChatLayout(props);
  const {inner} = layout;
  assert.deepEqual(layout.headerBand, {x: inner.x, y: inner.y, width: inner.width, height: 48});
  assert.deepEqual(layout.divider, {x: inner.x, y: inner.y + 48, width: inner.width, height: 2});
  assert.equal(layout.content.y, inner.y + 48 + 2 + props.padding);
  // The title keeps the side padding and a quarter of the band above and below.
  assert.deepEqual(layout.header, {x: inner.x + 16, y: inner.y + 12, width: inner.width - 32, height: 24});
  // Without a header the panel is the engine's plain panel.
  const plain = parse({headerHeight: 0});
  const bare = getChatLayout(plain);
  assert.equal(bare.header, null);
  assert.equal(bare.headerBand, null);
  assert.equal(bare.divider, null);
  assert.deepEqual(bare.content, layoutPanel(plain).content);
  // Without the line the messages start right after the band.
  const noLine = getChatLayout(parse({headerLineWidth: 0}));
  assert.equal(noLine.divider, null);
  assert.equal(noLine.content.y, inner.y + 48 + props.padding);
});

test('Layout: the seed never moves the box, the content or the title', () => {
  for (const theme of THEMES) {
    const layout = getChatLayout(parse({...PRESETS[theme], seed: 1}));
    for (const seed of [-7, 2, 2026]) assert.deepEqual(getChatLayout(parse({...PRESETS[theme], seed})), layout, theme);
  }
});

test('Decoration: the header band and line stay off the messages, and the line off the title', () => {
  for (const size of CHAT_SIZES) {
    // The pill keeps an 8 px padding, so its glow is the engine's plain one (the neon's would wash the text).
    for (const input of [{}, ...Object.values(PRESETS), {radius: 999, headerHeight: 96, headerLineWidth: 6, padding: 8, glowStrength: 1}]) {
      const props = parse({...input, ...sizeProps(size)});
      const layout = getChatLayout(props);
      const layers = getChatLayers(props, 77, 480);
      for (const band of layers.header) {
        assert.ok(!overlaps(band, layout.content), `${size.id}: the band does not cover the messages`);
        assert.ok(rectContains(band, layout.header!), `${size.id}: the title sits in the band`);
      }
      for (const line of layers.divider) {
        const rect = {x: line.x1, y: line.y - line.width / 2, width: line.x2 - line.x1, height: line.width};
        assert.ok(!overlaps(rect, layout.content), `${size.id}: the line does not cover the messages`);
        assert.ok(!overlaps(rect, layout.header!), `${size.id}: the line does not cover the title`);
        assert.ok(line.width >= 2, 'a line of 2 px or more (VP9 chroma)');
      }
      // The stroke is a band inside the box edge: the content sits wholly inside it.
      assert.ok(inside(layout.inner, layout.content));
    }
  }
});

// ── Legibility ──────────────────────────────────────────────────────────────────────────────

/** The brightest glow over an area by brute force: its corners, where the edge's sides meet. */
const bruteOver = (props: ChatLoopProps, area: Rect) =>
  Math.max(...cornersOf(area).map(([x, y]) => bruteGlowAt(chatGlowSources(getChatLayout(props)), props.glow, x, y, 0.25, props.glowStrength)));

test('Legibility: the glow of the stroke and of the line stays faint over the messages and the title', () => {
  // What the review found accepted, now refused with the way out: glow over the messages from the
  // edge, and over the title from the line 4 px below it.
  for (const [input, where] of [
    [{padding: 4, strokeWidth: 8, glow: 48, bleed: 48}, 'messages'],
    [{padding: 6, strokeWidth: 6, glow: 30, bleed: 32}, 'messages'],
    [{headerHeight: 16, headerLineWidth: 4}, 'title'],
  ] as const) {
    const props = chatLoopSchema.parse({...input, glow: 0});
    const layout = getChatLayout(props);
    const area = where === 'title' ? layout.header! : layout.content;
    // The brute-force measure agrees that these really are too bright.
    assert.ok(bruteOver({...props, glow: input.glow ?? parse({}).glow}, area) > MAX_CONTENT_OPACITY, JSON.stringify(input));
    const messages = issuesOf(input).map((issue) => issue.message);
    assert.ok(messages.some((message) => message.includes(`over the ${where} area (the limit is 20%)`)), `${JSON.stringify(input)}: ${messages}`);
    assert.ok(issuesOf(input).every((issue) => issue.path[0] === 'glow'));
  }
  assert.match(issuesOf({padding: 4, strokeWidth: 8, glow: 48, bleed: 48})[0]!.message,
    /^The glow would reach \d+% opacity over the messages area \(the limit is 20%\): increase padding, or reduce glow or headerLineWidth\.$/);
  // Following the message works.
  // More padding clears the messages; a glow that wide then reaches the title from the line, and a
  // taller header (so more room between the title and the line) clears that too. At the plain
  // strength: the neon's triple gain needs more room still, which the same messages ask for.
  const wide = {padding: 40, strokeWidth: 8, glow: 48, bleed: 48, glowStrength: 1};
  assert.match(issuesOf(wide)[0]!.message, /over the title area/);
  assert.equal(chatLoopSchema.safeParse({...wide, headerHeight: 64}).success, true);
  assert.match(issuesOf({...wide, headerHeight: 64, glowStrength: 3})[0]!.message, /over the title area/);
  assert.equal(chatLoopSchema.safeParse({headerHeight: 48, headerLineWidth: 4}).success, true);
  assert.equal(chatLoopSchema.safeParse({headerHeight: 16, headerLineWidth: 4, glow: 4}).success, true);

  // The fast measure matches the brute force at the corners (square, round, pill; with and without a line).
  // Both scale the blur by the same gain, so the blur itself is compared at the plain strength.
  for (const input of [{radius: 0, padding: 8, glow: 20}, {radius: 16, padding: 10, glow: 16, strokeWidth: 4}, {radius: 999, padding: 24, glow: 20}]) {
    const props = chatLoopSchema.parse({...input, glow: 0, glowStrength: 1});
    const layout = getChatLayout(props);
    for (const area of [layout.content, layout.header!]) {
      const fast = glowOverArea(chatGlowSources(layout), input.glow, area, props.glowStrength);
      assert.ok(Math.abs(fast - bruteOver({...props, glow: input.glow}, area)) < 0.01, `${JSON.stringify(input)}: ${fast}`);
    }
  }

  // Every theme at every size stays under the limit (the schema would refuse it otherwise).
  for (const size of CHAT_SIZES) {
    for (const preset of [{}, ...Object.values(PRESETS)]) {
      const props = parse({...preset, ...sizeProps(size)});
      const layout = getChatLayout(props);
      for (const area of [layout.content, layout.header!]) {
        assert.ok(glowOverArea(chatGlowSources(layout), props.glow, area, props.glowStrength) <= MAX_CONTENT_OPACITY, size.id);
      }
    }
  }
});

test('Legibility: on a pill, messages and title keep the padding from the curve', () => {
  const props = parse({radius: 999, padding: 24, headerHeight: 64});
  const layout = getChatLayout(props);
  const clearance = (area: Rect) => Math.min(...cornersOf(area).map(([x, y]) => -roundRectSdf(layout.inner, x, y)));
  assert.ok(clearance(layout.content) >= 24 - 1, `messages ${clearance(layout.content)} px from the curve`);
  assert.ok(clearance(layout.header!) >= 16 - 1, `title ${clearance(layout.header!)} px from the curve`);
});

// ── Refusals ────────────────────────────────────────────────────────────────────────────────

test('Refusals: an odd size, a file above 4K, and an even free size accepted', () => {
  assert.match(issuesOf({width: 401})[0]!.message, /width must be even/);
  assert.match(issuesOf({bleed: 33})[0]!.message, /bleed must be even/);
  assert.match(issuesOf({width: 3840, height: 2160, bleed: 32})[0]!.message, /above the 3840×2160 limit/);
  assert.equal(chatLoopSchema.safeParse({width: 520, height: 900, bleed: 40}).success, true);
});

test('Refusals: glow or halo past the bleed ask for the even bleed that fits, which is accepted', () => {
  // A 40 px glow at the neon's strength would also wash the messages: the plain strength keeps
  // the bleed the only refusal.
  for (const input of [{glow: 40, halo: 0, glowStrength: 1}, {glow: 0, halo: 45}, {bleed: 0}]) {
    const issues = issuesOf(input);
    assert.equal(issues.length, 1, JSON.stringify(input));
    assert.deepEqual(issues[0]!.path, ['bleed']);
    const outset = Math.max(parse({...input, bleed: 256}).glow, parse({...input, bleed: 256}).halo);
    assert.equal(issues[0]!.message, `The glow goes past the margin: use bleed ≥ ${minBleedFor(outset)} or reduce the glow.`);
    assert.equal(chatLoopSchema.safeParse({...input, bleed: minBleedFor(outset)}).success, true);
  }
  // With no bleed, a chat panel without glow or halo is fine (a Twitch-style flat export).
  assert.equal(chatLoopSchema.safeParse({bleed: 0, glow: 0, halo: 0}).success, true);
});

test('Refusals: a header too tall for the messages, or too short for the title', () => {
  const tall = issuesOf({height: 200, headerHeight: 170});
  assert.equal(tall.length, 1);
  assert.deepEqual(tall[0]!.path, ['headerHeight']);
  assert.match(tall[0]!.message, /leaves no room for the messages: reduce headerHeight/);
  const short = issuesOf({headerHeight: 2});
  assert.equal(short.length, 1);
  assert.match(short[0]!.message, /header of 2 px leaves no room for the title: increase headerHeight/);
  // An 8 px band leaves a 4 px title 2 px from the line: without a glow that is fine, with the
  // default glow the line's light would cover it (see the legibility test).
  assert.equal(chatLoopSchema.safeParse({headerHeight: 8, glow: 0}).success, true);
  assert.match(issuesOf({headerHeight: 8}).map((issue) => issue.message).join(), /over the title area/);
  // Without a header the engine's own refusal speaks.
  assert.match(issuesOf({headerHeight: 0, width: 64, height: 32, padding: 40})[0]!.message, /The padding leaves no room/);
});

test('Aliasing: a stroke too fast is refused with the maximum speed, which is accepted', () => {
  for (const outputFormat of ['webm', 'gif'] as const) {
    const input = {strokeMotion: 'dashes', strokeColors: ['#FFFFFF'], dashLength: 4, gapLength: 4, durationSeconds: 3.7, outputFormat};
    const issues = issuesOf({...input, strokeSpeed: 4000});
    assert.equal(issues.length, 1);
    assert.deepEqual(issues[0]!.path, ['strokeSpeed']);
    const max = Number(/up to ([\d.]+) px\/s/.exec(issues[0]!.message)![1]);
    assert.ok(max > 0);
    assert.equal(chatLoopSchema.safeParse({...input, strokeSpeed: max}).success, true, `${outputFormat}: ${max} px/s`);
    assert.equal(chatLoopSchema.safeParse({...input, strokeSpeed: max + 1}).success, false);
    // The message's limit is the engine's, on the chat's own track.
    const props = parse({...input, strokeSpeed: max});
    const motion = getStrokeMotion(props, getChatLayout(props).track);
    const {durationInFrames} = getCompositionMetadata(props);
    assert.equal(max, maxSpeedFor(motion.period * motion.unitsPerPeriod, 3.7, durationInFrames, motion.unitsPerPeriod));
  }
});

test('Aliasing: dots too fast in the fill are refused with the way out', () => {
  const issues = issuesOf({fill: 'dots', fillScale: 8, fillSpeed: 480, fillAngle: 0, outputFormat: 'gif'});
  assert.equal(issues.length, 1);
  assert.deepEqual(issues[0]!.path, ['fillSpeed']);
  assert.match(issues[0]!.message, /Speed too high for the dots: .* Use fillSpeed up to \d+ px\/s or increase fillScale\./);
});

// ── Scene details ───────────────────────────────────────────────────────────────────────────

test('Scene: the header and the line are fixed, only the edge, the glow and the fill move', () => {
  const props = parse({});
  const a = getChatLayers(props, 0, 480);
  const b = getChatLayers(props, 211, 480);
  assert.deepEqual(a.header, b.header);
  assert.deepEqual(a.divider, b.divider);
  assert.notDeepEqual(a.stroke, b.stroke);
  assert.notDeepEqual(a.fill, b.fill);
  assert.equal(a.divider[0]!.colorCount, 3);
  // The comets run on the chat's track over the dimmer tube (trackOpacity).
  const outline = a.stroke.find((element) => element.type === 'outline');
  assert.ok(outline && outline.opacity === props.trackOpacity && outline.opacity < 1);
  assert.equal(a.stroke.filter((element) => element.type === 'comet').length, 3);
  assert.ok(perimeterLength(getChatLayout(props).track) > 0);
  // Without a header, no header elements at all.
  const bare = getChatLayers(parse({headerHeight: 0}), 0, 480);
  assert.equal(bare.header.length + bare.divider.length, 0);
  assert.equal(getChatLayers(parse({headerOpacity: 0}), 0, 480).header.length, 0);
});

test('Scene: the glass sheen stays subtler than the engine default, for the messages\' sake', () => {
  const props = parse(PRESETS.glass);
  for (const frame of [0, 100, 300]) {
    const sheen = getChatLayers(props, frame, 480).fill.find((element) => element.type === 'sheen');
    assert.ok(sheen && sheen.opacity <= 0.2);
  }
});

// ── Render ──────────────────────────────────────────────────────────────────────────────────

const render = (input: object, frame = 123) => {
  const props = parse(input);
  return renderToStaticMarkup(createElement(ChatFrame, {props, frame, durationInFrames: 480}));
};

// Dies with (.cache/illustration-inspired-overlay/mutations-boxes-f2.json): F2-2, glow 2 → 0 in chat-sticker-pop-indigo-pop.json.
test('Render: SVG at the file\'s size, no blend mode, alpha only in the formats with alpha', () => {
  for (const input of [{}, ...Object.values(PRESETS), ...Object.values(STYLE_PRESETS), {headerHeight: 0}, {fill: 'stripes', strokeMotion: 'dashes'}]) {
    const markup = render(input);
    assert.match(markup, /<svg width="464" height="664" viewBox="0 0 464 664"/);
    // Only a bare kit has no glow at all.
    if (input === PRESETS['back-page-doodles']) assert.doesNotMatch(markup, /<filter/);
    else assert.match(markup, /<filter id="chat-stroke-glow" filterUnits="userSpaceOnUse" x="0" y="0" width="464" height="664"/);
    assert.match(markup, /clip-path="url\(#chat-fill-clip\)"/);
    assert.doesNotMatch(markup, /mix-blend-mode|NaN|Infinity|undefined/);
    assert.doesNotMatch(markup, /data-guides/);
  }
  assert.match(render({}), /background-color:transparent/);
  assert.match(render({outputFormat: 'mp4'}), /background-color:#0B0620/);
  assert.match(render({}), /clip-path="url\(#chat-header-clip\)"/);
  assert.match(render({}), /<linearGradient id="chat-divider-0" gradientUnits="userSpaceOnUse"/);
  assert.doesNotMatch(render({headerHeight: 0}), /chat-header-clip|chat-divider/);
  for (const size of CHAT_SIZES) {
    const markup = render(sizeProps(size));
    assert.match(markup, new RegExp(`<svg width="${size.width + 2 * size.bleed}" height="${size.height + 2 * size.bleed}"`));
  }
  const guides = render({guides: true});
  assert.match(guides, /data-guides="true"/);
  assert.match(guides, /data-guides="header"/);
});

test('Scene: the dimmed outline under the ants and comets is the trackOpacity prop, as in the block and the border', () => {
  const outlines = (input: object) => getChatLayers(parse({strokeMotion: 'dashes', ...input}), 50, 480).stroke
    .filter((element) => element.type === 'outline');
  assert.deepEqual(outlines({}).map((element) => element.opacity), [0.45]);
  assert.deepEqual(outlines({trackOpacity: 0.5}).map((element) => element.opacity), [0.5]);
  assert.deepEqual(outlines({trackOpacity: 0}), []);
  // One family: the pastel chat and the pastel border both march their dashes over the same faint outline.
  const border = JSON.parse(readFileSync(new URL('../presets/border-pastel.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  assert.equal(PRESETS.pastel.strokeMotion, border.strokeMotion);
  assert.equal(parse(PRESETS.pastel).trackOpacity, border.trackOpacity);
});

// ── Catalog, Root and presets ───────────────────────────────────────────────────────────────

test('Catalog: the chat entry, the schema defaults and the Root literal', () => {
  assert.equal(chatCatalogEntry.id, 'ChatLoop');
  assert.equal(chatCatalogEntry.kind, 'chat');
  assert.equal(chatCatalogEntry.schema, chatLoopSchema);
  assert.deepEqual(chatCatalogEntry.defaultProps, chatLoopSchema.parse({}));
  assert.deepEqual(chatLoopSchema.parse(chatCatalogEntry.defaultProps), chatCatalogEntry.defaultProps);
  const registered = rootDefaultProps(RemotionRoot(), 'ChatLoop');
  assert.deepEqual(registered, chatCatalogEntry.defaultProps);
  assert.equal(chatLoopSchema.strict().safeParse(registered).success, true);
  const layout = chatCatalogEntry.getLayout(chatCatalogEntry.defaultProps);
  assert.deepEqual(layout.canvas, {width: 464, height: 664});
  // The kind policy: transparent WebM at chat-standard.
  assert.equal(chatCatalogEntry.defaultProps.transparent, true);
  assert.equal(chatCatalogEntry.defaultProps.outputFormat, 'webm');
});

// Dies with (.cache/illustration-inspired-overlay/mutations-boxes-f2.json): F2-1, strokeWidth 3 → 4 in chat-sticker-pop-cream-soda.json.
test('Presets: every theme passes the strict schema, without a size, and the default is neon', () => {
  for (const [theme, preset] of [...Object.entries(PRESETS), ...Object.entries(STYLE_PRESETS)]) {
    assert.equal(chatLoopSchema.strict().safeParse(preset).success, true, theme);
    for (const key of ['width', 'height', 'bleed', 'guides']) assert.ok(!(key in preset), `${theme}: no ${key}`);
  }
  const neon = parse(PRESETS.neon);
  const defaults = parse({});
  assert.deepEqual({...neon, seed: defaults.seed}, defaults);
  // One family: the kind's stroke weight (2–3 px, or the exact weight a theme's named exception gives) and the theme palettes.
  for (const theme of THEMES) {
    const props = parse(PRESETS[theme]);
    assert.ok(chatStrokeWidthFits(props.strokeWidth, CHAT_STROKE_WIDTHS[theme as KitTheme]), theme);
  }
  // A box style keeps the kind's 2–3 px: the theme's exception names its main preset only (owner, 2026-11-22: 3 px in each).
  for (const [style, preset] of Object.entries(STYLE_PRESETS)) assert.ok(chatStrokeWidthFits(parse(preset).strokeWidth), style);
  assert.deepEqual(parse(PRESETS.halloween).strokeColors.slice(0, 2), ['#F97316', '#A855F7']);
  assert.deepEqual(parse(PRESETS.pastel).strokeColors, ['#F48FB8', '#6FCDB8', '#FFBA70']);
  assert.equal(parse(PRESETS.glass).fill, 'glass');
});
