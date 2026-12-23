import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {reachOrnamentFrame} from '../src/overlays/shared/ornaments/frame';
import type {OrnamentFrame} from '../src/overlays/shared/ornaments/types';
import {getSize, sizeProps} from '../src/sizes';
import {
  CAM_16X9, CAM_4X3, GRID_REACH, GRID_SCENES, GRID_SCENES_16X9, GRID_SCENES_BAR_COLORS, LAYOUT_OPEN_SIDES, LAYOUT_ORNAMENT_REACH, LAYOUT_SIZES, PAPER_BAR_SCENES, SCHEME_SCENES, STREAM_GRID,
  STREAM_LAYOUT, STREAM_LAYOUT_16X9, streamGrid,
  type GridRect, type GridSlot, type StreamGrid,
} from '../src/stream-grid';
import {ORNAMENT_KINDS, type OrnamentKindName} from './helpers/ornament-kinds';

const right = (rect: GridRect) => rect.x + rect.width;
const bottom = (rect: GridRect) => rect.y + rect.height;
const {margin, gutter} = STREAM_GRID;

// Dies with (.cache/twitch-layout/mutations.json): G-1 margin 40 → 48, G-2 the chat's top without the gutter;
// (.cache/stream-grid-16x9/mutations.json): S-1 the sold layout on the 16:9 cam, S-2 the new layout on the 4:3 cam,
// S-3 the cam's height rounded down, S-4 and S-5 a new size taking the sold one's box, S-6 the new cam's size without its open sides.
test('stream grid: the sizes the owner approved on 2026-11-25, and the 16:9 cam pair of 2026-11-26 after them (they reach buyers: change them only in a planned round)', () => {
  assert.deepEqual(
    Object.entries(LAYOUT_SIZES).map(([id, size]) => [id, size.kind, size.width, size.height]),
    [
      ['layout-game', 'border', 1408, 792],
      ['layout-cam', 'border', 340, 256],
      ['layout-chat', 'chat', 364, 646],
      ['layout-chat-tall', 'chat', 364, 990],
      ['layout-bar', 'block', 456, 112],
      ['layout-cam-16x9', 'border', 340, 192],
      ['layout-chat-lg', 'chat', 364, 710],
    ],
  );
  // The named sizes are the grid's boxes.
  for (const [id, size] of Object.entries(LAYOUT_SIZES)) {
    const named = getSize(id);
    assert.deepEqual([named.kind, named.width, named.height], [size.kind, size.width, size.height], id);
  }
  assert.deepEqual(STREAM_GRID, {width: 1920, height: 1080, margin: 40, gutter: 24, barHeight: 120, barCount: 3});
  // The sides on the scene's margin, where the stickers keep their full size; each size sets its own.
  assert.deepEqual(LAYOUT_OPEN_SIDES, {
    'layout-game': ['left', 'top'], 'layout-cam': ['top', 'right'], 'layout-chat': ['right', 'bottom'],
    'layout-chat-tall': ['top', 'right', 'bottom'], 'layout-bar': ['bottom'],
    'layout-cam-16x9': ['top', 'right'], 'layout-chat-lg': ['right', 'bottom'],
  });
  for (const [id, sides] of Object.entries(LAYOUT_OPEN_SIDES)) assert.deepEqual(getSize(id).props?.ornamentOpenSides, sides, id);
});

// Dies with: G-3 the game window's 16:9 width, G-4 the bar gap, G-5 the cam's 4:3 height.
test('stream grid: thin even margin and gutters between the drawn frames, the game at 16:9 and the cam at 4:3', () => {
  const {game, column, cam, chat, chatTall, bars} = STREAM_LAYOUT;
  // Margin: the outermost frames sit on it, on all four sides.
  assert.deepEqual([game.frame.x, game.frame.y, cam.frame.y, right(chat.frame), bottom(chat.frame), bottom(bars[0]!.frame)],
    [margin, margin, margin, STREAM_GRID.width - margin, STREAM_GRID.height - margin, STREAM_GRID.height - margin]);
  assert.deepEqual([chatTall.frame.y, right(chatTall.frame), bottom(chatTall.frame)], [margin, STREAM_GRID.width - margin, STREAM_GRID.height - margin]);
  // Gutters: game ↔ column, cam ↔ chat, game ↔ bars, and between the bars (the row closes on the game's edge).
  assert.equal(column.x - right(game.frame), gutter);
  assert.equal(chat.frame.y - bottom(cam.frame), gutter);
  assert.equal(bars[0]!.frame.y - bottom(game.frame), gutter);
  for (let index = 1; index < bars.length; index++) {
    const gap = bars[index]!.frame.x - right(bars[index - 1]!.frame);
    assert.ok(gap >= gutter && gap <= gutter + 1, `bar gap ${gap}`);
  }
  assert.equal(bars[0]!.frame.x, game.frame.x);
  assert.equal(right(bars.at(-1)!.frame), right(game.frame));
  assert.equal(bars.length, STREAM_GRID.barCount);
  assert.ok(bars.every((bar) => bar.frame.height === STREAM_GRID.barHeight));
  // The column holds the cam's frame and the chat's, edge to edge.
  assert.deepEqual([cam.frame.x, chat.frame.x, chat.frame.width], [column.x, column.x, column.width]);
  assert.ok(right(cam.frame) <= right(column) && right(cam.frame) >= right(column) - 1, 'cam fills the column');
  // Proportions: the game window exactly 16:9, the cam 4:3 within one percent (340×256); every side even.
  assert.equal(game.box.width * 9, game.box.height * 16);
  assert.ok(Math.abs(cam.box.width / cam.box.height / (4 / 3) - 1) < 0.01);
  for (const slot of [game, cam, chat, chatTall, ...bars]) {
    assert.ok(slot.box.width % 2 === 0 && slot.box.height % 2 === 0, `${slot.kind} ${slot.box.width}×${slot.box.height}`);
  }
  // A frame is its box plus the kind's reach.
  const reach = GRID_REACH.border;
  assert.deepEqual(game.frame, {x: game.box.x - reach.left, y: game.box.y - reach.top,
    width: game.box.width + reach.left + reach.right, height: game.box.height + reach.top + reach.bottom});
});

// Dies with (.cache/stream-grid-16x9/mutations.json): S-2 the new layout on the 4:3 cam, S-3 the cam's height rounded down,
// S-7 the chat's top without the gutter.
test('stream grid: the 16:9 cam of the new kits keeps the 40 px margin and the 24 px gutter, and moves nothing but the cam and its chat', () => {
  const {column, cam, chat, ...rest} = STREAM_LAYOUT_16X9;
  const {column: soldColumn, cam: soldCam, chat: soldChat, ...soldRest} = STREAM_LAYOUT;
  assert.deepEqual([rest, column], [soldRest, soldColumn]);
  assert.deepEqual([soldCam.box, soldChat.box], [{x: 1518, y: 82, width: 340, height: 256}, {x: 1506, y: 384, width: 364, height: 646}]);
  assert.deepEqual([cam.box, chat.box], [{x: 1518, y: 82, width: 340, height: 192}, {x: 1506, y: 320, width: 364, height: 710}]);
  // Margin and gutters, in literal px between the drawn frames.
  assert.deepEqual([cam.frame.y, 1920 - right(cam.frame), 1920 - right(chat.frame), 1080 - bottom(chat.frame)], [40, 40, 40, 40]);
  assert.deepEqual([chat.frame.y - bottom(cam.frame), cam.frame.x - right(rest.game.frame), chat.frame.x - right(rest.game.frame)], [24, 24, 24]);
  // 16:9 within one percent (the height rounds up to even), never 4:3.
  assert.ok(Math.abs(cam.box.width / cam.box.height / (16 / 9) - 1) < 0.01);
  assert.deepEqual([CAM_4X3, CAM_16X9], [{width: 4, height: 3}, {width: 16, height: 9}]);
});

test('stream grid: the tokens drive the layout (a wider gutter moves every piece, the margin still holds)', () => {
  const wide = streamGrid(CAM_4X3, {...STREAM_GRID, gutter: 40});
  assert.equal(wide.column.x - right(wide.game.frame), 40);
  assert.equal(wide.chat.frame.y - bottom(wide.cam.frame), 40);
  assert.equal(right(wide.chat.frame), STREAM_GRID.width - margin);
  assert.ok(wide.game.box.width < STREAM_LAYOUT.game.box.width);
});

// Dies with: G-6 a scene's layer off its slot; (.cache/stream-grid-16x9/mutations.json): S-8 the new scenes on the sold
// layout, S-9 and S-10 the new scenes with the sold cam or its chat.
test('stream grid: the qa:kit scenes put each piece on its slot, one ornamented piece per scene', () => {
  const slotOf = ({game, cam, chat, chatTall, bars}: StreamGrid, size: string, x: number, y: number) =>
    [game, cam, chat, chatTall, ...bars]
      .find((slot) => slot.box.x === x && slot.box.y === y && slot.box.width === getSize(size).width && slot.box.height === getSize(size).height);
  for (const [layout, scenes, cam, chat] of [
    [STREAM_LAYOUT, GRID_SCENES, 'layout-cam', 'layout-chat'],
    [STREAM_LAYOUT_16X9, GRID_SCENES_16X9, 'layout-cam-16x9', 'layout-chat-lg'],
  ] as const) {
    assert.deepEqual(scenes.map((scene) => scene.out), ['mock-chatting', 'mock-gameplay']);
    for (const scene of scenes) {
      for (const layer of scene.layers) assert.ok(slotOf(layout, layer.size, layer.x, layer.y), `${scene.out}: ${layer.size} at ${layer.x},${layer.y}`);
      assert.equal(scene.layers.filter((layer) => layer.variant === undefined).length, 1, scene.out);
      assert.equal(scene.layers.filter((layer) => layer.size === 'layout-bar').length, STREAM_GRID.barCount);
    }
    assert.deepEqual(scenes[0]!.layers.slice(0, 2).map((layer) => layer.size), ['layout-game', 'layout-chat-tall']);
    assert.deepEqual(scenes[1]!.layers.slice(0, 3).map((layer) => layer.size), ['layout-game', cam, chat]);
  }
});

// Dies with (mutations-K1.json): the camera of the three-color scenes plain, and their bars all red.
test('stream grid: the scenes of a kit with three bar colors change only which pieces they pick, never where', () => {
  const where = (scenes: typeof GRID_SCENES) => scenes.map(({out, layers}) => ({out, layers: layers.map(({size, x, y}) => ({size, x, y}))}));
  assert.deepEqual(where(GRID_SCENES_BAR_COLORS), where(GRID_SCENES_16X9));
  const picks = (scenes: typeof GRID_SCENES) => scenes.map(({layers}) => layers.map(({size, variant}) => (variant === undefined ? size : `${size}:${variant}`)));
  assert.deepEqual(picks(GRID_SCENES_BAR_COLORS), [
    ['layout-game', 'layout-chat-tall:plain', 'layout-bar:plain', 'layout-bar:green-plain', 'layout-bar:cream-plain'],
    ['layout-game', 'layout-cam-16x9', 'layout-chat-lg:plain', 'layout-bar:plain', 'layout-bar:green-plain', 'layout-bar:cream-plain'],
  ]);
  const plainBars = ['layout-bar:plain', 'layout-bar:plain', 'layout-bar:plain'];
  assert.deepEqual(picks(GRID_SCENES_16X9), [
    ['layout-game', 'layout-chat-tall:plain', ...plainBars], ['layout-game', 'layout-cam-16x9:plain', 'layout-chat-lg:plain', ...plainBars]]);
  assert.deepEqual(picks(GRID_SCENES), [
    ['layout-game', 'layout-chat-tall:plain', ...plainBars], ['layout-game', 'layout-cam:plain', 'layout-chat:plain', ...plainBars]]);
});

// Dies with (mutations-K1.json): the scheme scenes' bars all in the main tone, two tones swapped, a plain game, camera or chat.
test('stream grid: the scenes of a kit whose files name their color put the whole first color on the same slots, a bar in each tone', () => {
  const where = (scenes: typeof GRID_SCENES) => scenes.map(({out, layers}) => ({out, layers: layers.map(({size, x, y}) => ({size, x, y}))}));
  assert.deepEqual(where(SCHEME_SCENES), where(GRID_SCENES_16X9));
  const bars = ['layout-bar:cool-orange-teal', 'layout-bar:orange-teal', 'layout-bar:warm-orange-teal'];
  assert.deepEqual(SCHEME_SCENES.map(({layers}) => layers.map(({size, variant}) => `${size}:${variant}`)), [
    ['layout-game:orange-teal', 'layout-chat-tall:orange-teal', ...bars],
    ['layout-game:orange-teal', 'layout-cam-16x9:orange-teal', 'layout-chat-lg:orange-teal', ...bars],
  ]);
});

// Dies with: G-12 the limit's left side moved out by the reach instead of in, G-15 the top band starting at the outline,
// G-16 the left band starting further in.
test('ornamentReach: the paint limit comes in to the reach past the outline, never past the old limit', () => {
  const frame = {
    outline: {x: 48, y: 48, width: 200, height: 100, radius: 8},
    paintLimit: {x: 0, y: 0, width: 296, height: 156},
    keepOut: [],
  } as unknown as OrnamentFrame;
  assert.equal(reachOrnamentFrame(frame, 0), frame);
  assert.deepEqual(reachOrnamentFrame(frame, 12).paintLimit, {x: 36, y: 36, width: 224, height: 120});
  // A reach wider than the bleed keeps the canvas.
  assert.deepEqual(reachOrnamentFrame(frame, 100).paintLimit, {x: 0, y: 0, width: 296, height: 156});
  // Open sides keep the old limit: left and bottom here.
  assert.deepEqual(reachOrnamentFrame(frame, 12, ['left', 'bottom']).paintLimit, {x: 0, y: 36, width: 260, height: 120});
  // A closed side keeps a band clear inside the outline, from the reach to the middle: motifs there stay small.
  assert.deepEqual(reachOrnamentFrame(frame, 12, ['top', 'right', 'bottom']).keepOut, [{x: 60, y: 48, width: 88, height: 100}]);
  assert.deepEqual(reachOrnamentFrame(frame, 12, ['left', 'bottom']).keepOut, [
    {x: 48, y: 60, width: 200, height: 38}, {x: 148, y: 48, width: 88, height: 100},
  ]);
});

const STYLES = [undefined, 'cream-soda', 'fine-line', 'indigo-pop'] as const;
type PackItem = {composition: string; preset: string; sizes?: string[]; props?: Record<string, unknown>; variant?: string};
const pack = JSON.parse(readFileSync(new URL('../packs/sticker-pop.json', import.meta.url), 'utf8')) as {items: PackItem[]};
const slotsBySize: Record<keyof typeof LAYOUT_SIZES, GridSlot[]> = {
  'layout-game': [STREAM_LAYOUT.game], 'layout-cam': [STREAM_LAYOUT.cam], 'layout-chat': [STREAM_LAYOUT.chat],
  'layout-chat-tall': [STREAM_LAYOUT.chatTall], 'layout-bar': STREAM_LAYOUT.bars,
  'layout-cam-16x9': [STREAM_LAYOUT_16X9.cam], 'layout-chat-lg': [STREAM_LAYOUT_16X9.chat],
};
/** The pack was sold with the 4:3 cam: its boxes on the new kits' two sizes come from the items of the sizes they replace. */
const ITEM_SIZE: Readonly<Record<string, string>> = {'layout-cam-16x9': 'layout-cam', 'layout-chat-lg': 'layout-chat'};

// Dies with: G-7 the registry ignoring ornamentReach, G-8 the pack's reach 12 → 24, G-13 the registry ignoring
// ornamentOpenSides (the game's star shrinks), G-16 the left band starting further in (the cam's star grows).
test('sticker-pop, and its boxes on the 16:9 cam pair: every ornamented layout piece keeps its stickers within half the gutter on the sides that face a neighbour, full size on the margin, so no neighbour is ever touched', () => {
  const others = (slot: GridSlot, all: GridSlot[]) => all.filter((other) => other !== slot);
  for (const style of STYLES) {
    for (const [id, slots] of Object.entries(slotsBySize)) {
      const item = pack.items.find((entry) => entry.variant === style && entry.sizes?.includes(ITEM_SIZE[id] ?? id) && entry.props?.ornaments !== 'none');
      assert.ok(item, `${style ?? 'base'} ${id}: ornamented item`);
      assert.equal(item.props?.ornamentReach, LAYOUT_ORNAMENT_REACH, `${style ?? 'base'} ${id}`);
      const size = getSize(id);
      const adapter = ORNAMENT_KINDS[size.kind as OrnamentKindName];
      const preset = JSON.parse(readFileSync(new URL(`../presets/${item.preset}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
      const props = adapter.parse({...preset, ...item.props, ...sizeProps(size)});
      const layout = adapter.ornamentLayout(props);
      assert.ok(layout.placements.length > 0, `${style ?? 'base'} ${id}: the star is placed`);
      // The game's star sits on its left side, on the margin: it keeps the kit's full size (owner, 2026-11-25).
      if (id === 'layout-game') {
        const star = (layout.placements[0] as {size?: number}).size ?? 0;
        assert.ok(Math.abs(star - props.ornamentSize) < 1e-6, `${style ?? 'base'} game star ${star}`);
      }
      const scale = layout.scale ?? 1;
      for (const slot of slots) {
        const fileX = slot.box.x - props.bleed;
        const fileY = slot.box.y - props.bleed;
        // The tall chat replaces the cam and the chat: its neighbours are the game and the bars.
        const grid = id in ITEM_SIZE ? STREAM_LAYOUT_16X9 : STREAM_LAYOUT;
        const scene = slot === grid.chatTall ? [grid.game, ...grid.bars] : [grid.game, grid.cam, grid.chat, ...grid.bars];
        const neighbours = others(slot, scene);
        for (const placement of layout.placements) {
          const cx = fileX + placement.x * scale;
          const cy = fileY + placement.y * scale;
          const r = placement.extent * scale;
          const label = `${style ?? 'base'} ${id} ${String((placement as {motif?: string}).motif ?? '')} at ${cx.toFixed(1)},${cy.toFixed(1)} r ${r}`;
          // Within half the gutter of the piece's own outline (its drawn edge in this box style) on the sides
          // that face a neighbour; the sides on the scene's margin are open. Inside the scene either way.
          const outline = layout.frame.outline;
          const ox = fileX + outline.x * scale;
          const oy = fileY + outline.y * scale;
          const open = LAYOUT_OPEN_SIDES[id as keyof typeof LAYOUT_SIZES];
          const reach = LAYOUT_ORNAMENT_REACH + 1e-6;
          if (!open.includes('left')) assert.ok(cx - r >= ox - reach, `${label}: past the left side`);
          if (!open.includes('top')) assert.ok(cy - r >= oy - reach, `${label}: past the top side`);
          if (!open.includes('right')) assert.ok(cx + r <= ox + outline.width * scale + reach, `${label}: past the right side`);
          if (!open.includes('bottom')) assert.ok(cy + r <= oy + outline.height * scale + reach, `${label}: past the bottom side`);
          // A sticker on a side that faces a neighbour (its circle crosses that side's line) stays small.
          const crosses = (!open.includes('left') && cx - r < ox) || (!open.includes('top') && cy - r < oy)
            || (!open.includes('right') && cx + r > ox + outline.width * scale) || (!open.includes('bottom') && cy + r > oy + outline.height * scale);
          if (crosses) assert.ok(2 * r <= 2 * LAYOUT_ORNAMENT_REACH + 1e-6, `${label}: a big sticker on a side that faces a neighbour`);
          assert.ok(cx - r >= 0 && cy - r >= 0 && cx + r <= STREAM_GRID.width && cy + r <= STREAM_GRID.height, `${label} leaves the scene`);
          for (const other of neighbours) {
            const inside = cx + r > other.frame.x && cx - r < right(other.frame) && cy + r > other.frame.y && cy - r < bottom(other.frame);
            assert.ok(!inside, `${label} enters the frame of the ${other.kind} at ${other.frame.x},${other.frame.y}`);
          }
        }
      }
    }
  }
});

test('stream grid: the scenes of Cut and Paste Zine put its one look on the same slots, the bars in newspaper, blue paper and photocopy', () => {
  const where = (scenes: typeof GRID_SCENES) => scenes.map(({out, layers}) => ({out, layers: layers.map(({size, x, y}) => ({size, x, y}))}));
  assert.deepEqual(where(PAPER_BAR_SCENES), where(GRID_SCENES_16X9));
  const bars = ['layout-bar:undefined', 'layout-bar:blue', 'layout-bar:xerox'];
  assert.deepEqual(PAPER_BAR_SCENES.map(({layers}) => layers.map(({size, variant}) => `${size}:${variant}`)), [
    ['layout-game:undefined', 'layout-chat-tall:undefined', ...bars],
    ['layout-game:undefined', 'layout-cam-16x9:undefined', 'layout-chat-lg:undefined', ...bars],
  ]);
});
