import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {getHauntedInteriorScene, hauntedInteriorLoopSchema} from '../src/backgrounds/HauntedInteriorLoop';
import {flamePathOf} from '../src/backgrounds/halloween/hauntedInteriorGeometry';
import {getBorderGeometry} from '../src/overlays/border';
import {
  cornerSlot, harmonics, rectDistance, roomAt, roundRectSdf, type OrnamentElement, type OrnamentFrame, type OrnamentPlacement,
} from '../src/overlays/shared';
import {CANDLE_COLORS, CANDLE_HZ, hauntedInteriorSet, STRIKE_LIGHT, TASSEL_HZ} from '../src/overlays/shared/ornaments/sets/haunted-interior';
import {candleBounds, candleHeight, candlePoints, FLICKER, flamePath, num} from '../src/overlays/shared/ornaments/sets/haunted-interior-candle';
import {FIXTURE_MARGIN, fixtureBounds, fixturePoints, FIXTURES} from '../src/overlays/shared/ornaments/sets/haunted-interior-girandole';
import {
  candleOf, fixtureOf, fixtureOrigin, footOf, GIRANDOLE_MIN, PARTNER_SHARE, scaleOf, SIDE_SPACING, TOP_SPACING,
} from '../src/overlays/shared/ornaments/sets/haunted-interior-place';
import {SWAG, SWAG_CORNER, SWAG_MOTIF, SWAG_TASSEL, swagLine, swagPoints} from '../src/overlays/shared/ornaments/sets/haunted-interior-swag';
import {getSize, sizeProps, type NamedSize} from '../src/sizes';
import {kitProps, ORNAMENT_KINDS, ORNAMENT_SIZES, packItemProps, unscaledItemProps, type OrnamentKindName} from './helpers/ornament-kinds';

/**
 * The haunted-interior set's own guarantees (the shared harness, tests/helpers/ornament-harness.ts, checks the
 * contract): which fixtures stand where at every named size and how much of their room they use,
 * the hero pose at frame 0, whole harmonics at any duration, the constants taken from the
 * background, and that nothing drawn reaches a text area, the window or another fixture.
 */

const preset = (kind: OrnamentKindName) =>
  JSON.parse(readFileSync(new URL(`../presets/${kind}-halloween-haunted-interior.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
/**
 * The band the screen frames were tuned for (rounder corners, a wider band). The pack renders the
 * screens only without ornaments; these props keep the set's screen-frame behaviour tested.
 */
const SCREEN_PROPS = {radius: 48, thickness: 24};

/**
 * The kit's layout at a size at its own px: the preset and the pack item's props, without the
 * pack's scale on the large frames (packLayout), SCREEN_PROPS on the screens, then extra props.
 */
const kitLayout = (size: NamedSize, extra: Record<string, unknown> = {}) => {
  const adapter = ORNAMENT_KINDS[size.kind as OrnamentKindName];
  const item = unscaledItemProps('halloween-haunted-interior', size.id);
  const screen = size.props?.fit === 'screen' ? SCREEN_PROPS : {};
  const props = adapter.parse({...preset(size.kind as OrnamentKindName), ...item, ...sizeProps(size), ...screen, ...extra});
  return {props, ...adapter.ornamentLayout(props)};
};
/** The kit exactly as the pack renders it (packs/halloween-haunted-interior.json), scale included. */
const packLayout = (size: NamedSize) => {
  const adapter = ORNAMENT_KINDS[size.kind as OrnamentKindName];
  const props = adapter.parse(kitProps('halloween-haunted-interior', size));
  return {adapter, props, ...adapter.ornamentLayout(props)};
};
/** The kind defaults' layout (no kit). */
const neutralLayout = (size: NamedSize, extra: Record<string, unknown> = {}) => {
  const adapter = ORNAMENT_KINDS[size.kind as OrnamentKindName];
  const props = adapter.parse({ornaments: 'haunted-interior', ...extra, ...sizeProps(size)});
  return {props, ...adapter.ornamentLayout(props)};
};

const motifs = (placements: readonly OrnamentPlacement[]) => placements.map((placement) => `${placement.motif}@${placement.slot}`);
const HEROES = ['candelabra-3', 'candelabra-2', 'candelabra-3-foot', 'candle-tall'];

test('ornaments haunted-interior: the hero is at all 34 sizes, with the kit, without it and at the ornamentSize extremes', () => {
  assert.equal(ORNAMENT_SIZES.length, 34);
  for (const size of ORNAMENT_SIZES) {
    for (const layout of [kitLayout(size), kitLayout(size, {ornamentSize: 12}), kitLayout(size, {ornamentSize: 256}), neutralLayout(size), neutralLayout(size, {ornamentSize: 12})]) {
      const hero = layout.placements[0];
      assert.ok(hero && HEROES.includes(hero.motif), `${size.id}: hero ${hero?.motif}`);
      for (const placement of layout.placements) assert.equal(placement.layer, 'front', size.id);
    }
  }
});

test('ornaments haunted-interior: which fixtures stand where in each size class (kit)', () => {
  const expect = (id: string, expected: string[], extra: Record<string, unknown> = {}) =>
    assert.deepEqual(motifs(kitLayout(getSize(id), extra).placements), expected, `${id} ${JSON.stringify(extra)}`);
  const corners = ['candelabra-3@TR', 'candelabra-2@TL'];
  for (const id of ['chat-compact', 'chat-standard', 'chat-tall', 'chat-column', 'chat-vertical', 'card', 'square', 'list']) expect(id, corners);
  for (const id of ['webcam-16x9', 'webcam-4x3', 'webcam-square', 'webcam-vertical', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg']) expect(id, corners);
  // Wide blocks and windows (AD round 3): the red-velvet swag valance along the bottom, a festoon
  // every 40 px (blocks) or 38 px (windows): lower-third and title 28, webcam-16x9-lg 24, gameplay 36.
  const swags = (count: number, slot = 'bottom') => Array(count).fill(`${SWAG_MOTIF}@${slot}`) as string[];
  for (const id of ['lower-third', 'title']) expect(id, [...corners, ...swags(28)]);
  // Wide windows: the top-centre girandole on its foot, two-light wall girandoles 320 px apart up
  // both sides, and on the gameplay two-light girandoles on the top rail at ±400 px.
  expect('webcam-16x9-lg', [...corners, 'candelabra-3-foot@top', 'sconce@right', 'sconce@left', ...swags(24)]);
  expect('gameplay', [
    ...corners, 'candelabra-3-foot@top', 'sconce@right', 'sconce@left', 'sconce@right', 'sconce@left',
    'candelabra-2-foot@top', 'candelabra-2-foot@top', ...swags(36),
  ]);
  // Labels: one two-light girandole.
  for (const id of ['label-sm', 'label']) expect(id, ['candelabra-2@TR']);
  // Round blocks: the left accent arc sends the partner to the right side; circle-sm is too small for two.
  expect('circle-sm', ['candelabra-3@TR']);
  for (const id of ['circle', 'circle-lg']) {
    expect(id, ['candelabra-3@TR', 'candelabra-2@right']);
    expect(id, corners, {accent: 'none'});
    expect(id, ['candelabra-3@right', 'candelabra-2@left'], {accent: 'top'});
  }
  // The Twitch panel keeps its sill candle (no room for a girandole, and no glow).
  expect('twitch-panel', ['candle-tall@BR']);
  // Screen frames (the pack's radius 48, thickness 24): standing girandoles below, two-light ones
  // above, wall girandoles up the sides, the swag valance across the top band between the top ones.
  const screenCorners = ['candelabra-3-foot@BR', 'candelabra-3-foot@BL', 'candelabra-2@TR', 'candelabra-2@TL'];
  expect('fullscreen', [...screenCorners, ...Array(3).fill(['sconce@right', 'sconce@left']).flat(), ...swags(54, 'top')]);
  expect('fullscreen-vertical', [...screenCorners, ...Array(5).fill(['sconce@right', 'sconce@left']).flat(), ...swags(28, 'top')]);
});

test('ornaments haunted-interior: in the pack, gameplay and webcam-16x9-lg scale the kit (×2 and ×1.5): the hero uses its room and grows with it', () => {
  for (const [id, scale, bleed] of [['gameplay', 2, 96], ['webcam-16x9-lg', 1.5, 72]] as const) {
    const size = getSize(id);
    const {adapter, props, frame, placements, scale: drawn} = packLayout(size);
    assert.equal(props.bleed, bleed, id);
    assert.equal(drawn, scale, id);
    const hero = placements[0]!;
    assert.ok(HEROES.includes(hero.motif), `${id}: hero ${hero.motif}`);
    assert.ok(hero.extent >= 0.85 * roomAt(frame, cornerSlot(frame, hero.slot as 'TR'), 'front').extent - 1e-9, `${id}: the hero uses its room`);
    assert.ok(hero.size * scale >= 0.9 * scale * kitLayout(size).placements[0]!.size - 1e-9, `${id}: hero ${hero.size * scale} px`);
    assert.ok(adapter.outset(props) <= props.bleed + 1e-9, `${id}: fits in the bleed`);
  }
});

test('ornaments haunted-interior: the room is the limit (hero ≥ 85 %, partner ≥ 60 %) and the sizes in px', () => {
  const at = (id: string) => kitLayout(getSize(id));
  // The screen is not here: its standing corner girandoles give up some room to keep their flames off the
  // picture (the 'screen' test below); its partners still use ≥ 60 %.
  for (const id of ['chat-compact', 'chat-standard', 'chat-vertical', 'label-sm', 'label', 'lower-third', 'title', 'card', 'square', 'list',
    'webcam-16x9', 'webcam-16x9-lg', 'webcam-4x3', 'webcam-square', 'webcam-vertical', 'gameplay', 'webcam-round-sm', 'webcam-round', 'webcam-round-lg',
    'circle-sm', 'fullscreen', 'fullscreen-vertical']) {
    const {frame, placements} = at(id);
    const share = (placement: OrnamentPlacement) => placement.extent / roomAt(frame, cornerSlot(frame, placement.slot as 'TR'), 'front').extent;
    if (frame.fit !== 'screen') assert.ok(share(placements[0]!) >= 0.85, `${id}: the hero uses ${share(placements[0]!)} of its room`);
    for (const partner of placements.slice(1).filter((placement) => ['TR', 'TL', 'BR', 'BL'].includes(placement.slot))) {
      assert.ok(share(partner) >= 0.6, `${id}: ${partner.motif}@${partner.slot} uses ${share(partner)}`);
      assert.ok(partner.size >= PARTNER_SHARE * placements[0]!.size - 1e-9, `${id}: partner near the hero's height`);
    }
  }
  const height = (id: string, index = 0) => at(id).placements[index]!.size;
  // Full heights (mount to the tallest flame tip), px: measured with the kit presets.
  for (const id of ['chat-compact', 'chat-standard', 'chat-vertical']) assert.ok(height(id) >= 52, `${id}: ${height(id)}`);
  for (const id of ['lower-third', 'title', 'card']) assert.ok(height(id) >= 60, `${id}: ${height(id)}`);
  for (const id of ['label-sm', 'label']) assert.ok(height(id) >= 49, `${id}: ${height(id)}`);
  for (const id of ['webcam-16x9', 'webcam-4x3', 'gameplay']) assert.ok(height(id) >= 54, `${id}: ${height(id)}`);
  // Round cams and blocks (AD round 2: the room, not the preset, limits them): webcam-round-sm, webcam-round and
  // circle-sm at their room (webcam-round gives up ≤ 14 % of it so its rosettes meet the ring);
  // round-lg, circle and circle-lg at the preset's ornamentSize.
  assert.ok(height('webcam-round-sm') >= 100, `webcam-round-sm: ${height('webcam-round-sm')}`);
  assert.ok(height('webcam-round') >= 115, `webcam-round: ${height('webcam-round')}`);
  assert.ok(height('circle-sm') >= 80, `circle-sm: ${height('circle-sm')}`);
  for (const id of ['webcam-round-lg', 'circle', 'circle-lg']) assert.equal(height(id), preset(getSize(id).kind as OrnamentKindName).ornamentSize, id);
  assert.deepEqual([preset('chat').ornamentSize, preset('block').ornamentSize, preset('border').ornamentSize], [56, 96, 144]);
  // On the round blocks and on webcam-round-sm/webcam-round the rosette meets the ring's outline.
  for (const id of ['circle-sm', 'circle', 'circle-lg', 'webcam-round-sm', 'webcam-round']) {
    const {frame, placements} = at(id);
    const {outline} = frame;
    for (const placement of placements) {
      const {fixture, bounds} = fixtureMap(placement);
      const origin = fixtureOrigin(placement, bounds.centre, fixture.dir);
      const rosette = FIXTURES[fixture.kind].rosette * placement.size;
      const off = Math.hypot(origin.x - (outline.x + outline.width / 2), origin.y - rosette - (outline.y + outline.height / 2)) - outline.width / 2;
      assert.ok(off <= rosette + 1e-6, `${id} ${placement.motif}: rosette on the ring (${off})`);
    }
  }
  // The round blocks' side partner (the left accent arc takes TL) keeps the side's room.
  for (const id of ['circle', 'circle-lg']) assert.ok(height(id, 1) >= 64, `${id}: side partner`);
  assert.ok(height('gameplay', 2) >= 43, 'gameplay: top girandole');
  for (const index of [3, 4, 5, 6]) assert.ok(height('gameplay', index) >= 43, 'gameplay: sconces');
  for (const index of [7, 8]) assert.ok(height('gameplay', index) >= PARTNER_SHARE * height('gameplay', 2), 'gameplay: rail girandoles');
  for (const id of ['fullscreen', 'fullscreen-vertical']) {
    for (const index of [0, 1]) assert.ok(height(id, index) >= 45, `${id}: bottom corner ${index}`);
    for (const index of [2, 3]) assert.ok(height(id, index) >= 55, `${id}: top corner ${index}`);
    assert.ok(height(id, 4) >= 37, `${id}: sconce`);
  }
  // The Twitch panel's sill candle is unchanged.
  assert.equal(height('twitch-panel'), 22.5);
  // Where the rows stand.
  const gameplay = at('gameplay').placements;
  assert.deepEqual(gameplay.filter((placement) => placement.motif === 'sconce').map((placement) => Math.round(placement.y)), [293, 293, 613, 613]);
  assert.deepEqual(at('fullscreen').placements.filter((placement) => placement.motif === 'sconce').map((placement) => Math.round(placement.y)), [220, 220, 540, 540, 860, 860]);
  const offsets = (id: string, keep: (placement: OrnamentPlacement) => boolean, of = (placement: OrnamentPlacement) => placement.x) => {
    const {frame, placements} = at(id);
    const centre = frame.outline.x + frame.outline.width / 2;
    return placements.filter(keep).map((placement) => Math.round((of(placement) - centre) * 1000) / 1000).sort((a, b) => a - b);
  };
  assert.deepEqual(offsets('gameplay', (placement) => placement.motif === 'candelabra-2-foot'), [-TOP_SPACING, TOP_SPACING]);
  // The valance: festoons abutting at their pitch, centred on the frame, hanging from the bottom
  // line's centreline (a border's outer line: 1 px inside the outline; a block's stroke), their
  // circles centred 6.5 / 8 px below it; its ends ≥ 16 px past the corner curve. On a screen frame
  // it hangs from a rail 15 px into the top band.
  const isSwag = (placement: OrnamentPlacement) => placement.motif === SWAG_MOTIF;
  for (const [id, pitch, count, joinFromOutline, centre] of [
    ['lower-third', 40, 28, -2, 8], ['title', 40, 28, -2, 8], ['webcam-16x9-lg', 38, 24, -1, 6.5], ['gameplay', 38, 36, -1, 6.5],
  ] as const) {
    const {frame, placements} = at(id);
    const {outline} = frame;
    const expected = Array.from({length: count}, (_, index) => (index - (count - 1) / 2) * pitch);
    assert.deepEqual(offsets(id, isSwag), expected, id);
    assert.equal(swagLine(frame)!.y, outline.y + outline.height + joinFromOutline, `${id}: join line`);
    for (const placement of placements.filter(isSwag)) {
      assert.equal(placement.y, outline.y + outline.height + joinFromOutline + centre, `${id}: circle centre`);
      assert.equal(placement.size, pitch);
    }
    const reach = (count * pitch) / 2;
    assert.ok(outline.width / 2 - outline.radius - reach >= SWAG_CORNER - 1e-9, `${id}: ends clear of the curve`);
  }
  for (const [id, count] of [['fullscreen', 54], ['fullscreen-vertical', 28]] as const) {
    const {frame, placements} = at(id);
    assert.deepEqual(offsets(id, isSwag), Array.from({length: count}, (_, index) => (index - (count - 1) / 2) * SWAG.screen.pitch), id);
    assert.equal(swagLine(frame)!.y, frame.outline.y + 15);
    for (const placement of placements.filter(isSwag)) assert.equal(placement.y, 21.5, id);
    // As long as the top corners' girandoles allow (the pair gap), an even count.
    const corners = placements.filter((placement) => placement.slot === 'TR' || placement.slot === 'TL');
    const wider = [-(count + 1) / 2, (count + 1) / 2].map((index) => ({x: frame.outline.x + frame.outline.width / 2 + index * SWAG.screen.pitch, y: 21.5, extent: placements.find(isSwag)!.extent}));
    assert.ok(wider.some((festoon) => corners.some((corner) => Math.hypot(festoon.x - corner.x, festoon.y - corner.y) < festoon.extent + corner.extent + 2)), `${id}: the valance reaches the girandoles`);
  }
  assert.equal(SIDE_SPACING, 320);
  // Each festoon's circle is the AD's: window r ≤ 23.5 (room 23.5 at the outline + 5.5), blocks ≤ 25, screen ≤ 20.5.
  assert.deepEqual(['gameplay', 'lower-third', 'fullscreen'].map((id) => at(id).placements.find(isSwag)!.extent), [23.5, 25, 20.5]);
});

/** Every pair of placements keeps its circles apart by 2 px, except two festoons of the valance (they abut). */
const assertApart = (placements: readonly OrnamentPlacement[], label: string) =>
  placements.forEach((a, i) => placements.slice(i + 1).forEach((b) => assert.ok(
    (a.motif === SWAG_MOTIF && b.motif === SWAG_MOTIF) || Math.hypot(a.x - b.x, a.y - b.y) >= a.extent + b.extent + 2 - 1e-9,
    `${label}: ${a.motif}@${a.slot} over ${b.motif}@${b.slot}`)));

test('ornaments haunted-interior: the fixtures never overlap (kit, defaults, extremes, pill radii)', () => {
  for (const size of ORNAMENT_SIZES) {
    for (const ornamentSize of [12, 32, 64, 96, 256]) {
      assertApart(kitLayout(size, {ornamentSize}).placements, `${size.id} kit ${ornamentSize}`);
      assertApart(neutralLayout(size, {ornamentSize}).placements, `${size.id} ${ornamentSize}`);
    }
  }
  for (const id of ['chat-standard', 'chat-compact', 'square', 'card', 'lower-third', 'webcam-square', 'webcam-4x3', 'gameplay']) {
    const size = getSize(id);
    for (let radius = 0; radius <= Math.min(size.width, size.height) / 2; radius += 3) {
      const {placements} = kitLayout(size, {radius});
      assert.ok(HEROES.includes(placements[0]!.motif), `${id} radius ${radius}: hero`);
      assertApart(placements, `${id} radius ${radius}`);
    }
  }
});

test('ornaments haunted-interior: frame 0 is the hero pose (flames near the mean, the valance tassels at rest)', () => {
  const glowMin = FLICKER.glowMean - FLICKER.glowSlow - FLICKER.glowFast;
  const glowSpan = 2 * (FLICKER.glowSlow + FLICKER.glowFast);
  for (const id of ['chat-standard', 'lower-third', 'gameplay', 'circle', 'twitch-panel', 'fullscreen']) {
    for (let seed = 0; seed < 60; seed++) {
      const {props, frame, placements} = kitLayout(getSize(id), {seed});
      const elements = hauntedInteriorSet.build(frame, placements, props, 0, 960);
      for (const element of elements) {
        const flames = element.type === 'haunted-interior-flames'
          ? [0, 1, 2].filter((index) => (element[`scale${index}`] as number) > 0).map((index) => ({glow: element[`glow${index}`] as number, scale: element[`scale${index}`] as number}))
          : element.type === 'haunted-interior-flame' ? [{glow: element.glow as number, scale: element.scale as number}] : [];
        for (const flame of flames) {
          const glow = glowMin + flame.glow * glowSpan;
          assert.ok(Math.abs(glow - FLICKER.glowMean) <= 0.15 * FLICKER.glowMean, `${id} seed ${seed}: glow ${glow}`);
          assert.ok(Math.abs(flame.scale - FLICKER.scaleMean) <= 0.15 * FLICKER.scaleMean, `${id} seed ${seed}: height`);
        }
        if (element.type === 'haunted-interior-swag') {
          for (const key of ['angleLeft', 'angleRight']) assert.ok(Math.abs(element[key] as number) <= 0.5 + 1e-9, `${id} seed ${seed}: tassel at rest`);
        }
        assert.ok(element.opacity >= 0.8, `${id} seed ${seed}: lit`);
      }
      assert.equal(elements.filter((element) => element.type === 'haunted-interior-flames').length, placements.filter((placement) => fixtureOf(placement)).length);
    }
  }
});

test('ornaments haunted-interior: whole harmonics from Hz (16 s, 3.7 s and 12.25 s), periodic and continuous at the seam', () => {
  assert.deepEqual([CANDLE_HZ.glowSlow, CANDLE_HZ.glowFast, CANDLE_HZ.height, CANDLE_HZ.leanSlow, CANDLE_HZ.leanFast].map((hz) => harmonics(hz, 16)), [7, 19, 11, 5, 13]);
  assert.deepEqual([CANDLE_HZ.glowSlow, CANDLE_HZ.glowFast, CANDLE_HZ.height, CANDLE_HZ.leanSlow, CANDLE_HZ.leanFast].map((hz) => harmonics(hz, 12.25)), [5, 15, 8, 4, 10]);
  assert.equal(harmonics(TASSEL_HZ, 16), 2);
  for (const id of ['lower-third', 'twitch-panel', 'fullscreen-vertical']) {
    for (const durationSeconds of [3.7, 12.25, 16]) {
      const {props, frame, placements} = kitLayout(getSize(id), {durationSeconds});
      const n = Math.round(durationSeconds * 60);
      const at = (f: number) => hauntedInteriorSet.build(frame, placements, props, f, n);
      const close = (a: OrnamentElement[], b: OrnamentElement[], tolerance: number, label: string) => {
        assert.equal(a.length, b.length);
        a.forEach((element, index) => {
          for (const [key, value] of Object.entries(element)) {
            if (typeof value === 'number') assert.ok(Math.abs(value - (b[index]![key] as number)) <= tolerance, `${id} ${durationSeconds} s ${label} ${element.type}.${key}`);
            else assert.equal(value, b[index]![key]);
          }
        });
      };
      close(at(0), at(n), 1e-9, 'N = 0');
      close(at(-0.25), at(n - 0.25), 1e-9, 'periodic');
      // Velocity at the seam: the step into frame 0 matches the step out of it.
      const before = at(-0.5);
      const zero = at(0);
      const after = at(0.5);
      before.forEach((element, index) => {
        for (const key of ['glow', 'lean', 'scale', 'glow0', 'lean0', 'scale0', 'lean2', 'angleLeft', 'angleRight']) {
          if (typeof element[key] !== 'number') continue;
          const inStep = (zero[index]![key] as number) - (element[key] as number);
          const outStep = (after[index]![key] as number) - (zero[index]![key] as number);
          assert.ok(Math.abs(inStep - outStep) < 0.02, `${id} ${durationSeconds} s: ${key} velocity at the seam`);
        }
      });
    }
  }
});

/** The strongest non-zero frequency bins of a periodic series (a plain DFT). */
const topBins = (series: number[], count: number) => {
  const n = series.length;
  const mean = series.reduce((sum, value) => sum + value, 0) / n;
  const power = Array.from({length: 40}, (_, bin) => {
    let re = 0;
    let im = 0;
    series.forEach((value, index) => {
      re += (value - mean) * Math.cos((2 * Math.PI * bin * index) / n);
      im -= (value - mean) * Math.sin((2 * Math.PI * bin * index) / n);
    });
    return {bin, power: re * re + im * im};
  }).slice(1);
  return power.sort((a, b) => b.power - a.power).slice(0, count).map((entry) => entry.bin).sort((a, b) => a - b);
};

test('ornaments haunted-interior: rhythms, flame and colours come from the background (HauntedInteriorLoop)', () => {
  const props = hauntedInteriorLoopSchema.parse({});
  const n = 960;
  const candles = Array.from({length: n}, (_, frame) => getHauntedInteriorScene(props, frame, n).find((element) => element.kind === 'candle')!);
  assert.deepEqual(topBins(candles.map((candle) => candle.glow!), 2), [7, 19], 'glow');
  assert.deepEqual(topBins(candles.map((candle) => candle.scale!), 1), [11], 'height');
  assert.deepEqual(topBins(candles.map((candle) => candle.lean!), 2), [5, 13], 'lean');
  assert.equal(props.durationSeconds, 16);
  assert.deepEqual([CANDLE_HZ.glowSlow, CANDLE_HZ.glowFast, CANDLE_HZ.height, CANDLE_HZ.leanSlow, CANDLE_HZ.leanFast].map((hz) => hz * 16), [7, 19, 11, 5, 13]);
  // The flame is the background's own path and gradient.
  const source = readFileSync(new URL('../src/backgrounds/HauntedInteriorLoop.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('d={flamePathOf(lean)}'), 'the background draws the flame from flameSegments');
  assert.equal(flamePathOf(1.5), 'M0 2 C-11-5-7-14 1.5-28 C5.5-16 11-5 0 2Z');
  assert.equal(flamePath(1.5), flamePathOf(1.5, num));
  // The sampled bounds come from the same segments: the envelope's top is the tallest flame's tip.
  for (const kind of ['tall', 'medium', 'short'] as const) {
    const top = Math.min(...candlePoints(kind, null).flame.map((point) => point.y));
    assert.ok(Math.abs(top + candleHeight(kind)) < 1e-9, `${kind}: flame tip ${top}`);
  }
  for (const color of [CANDLE_COLORS.flameMid, CANDLE_COLORS.flameBase, CANDLE_COLORS.core, CANDLE_COLORS.wick]) assert.ok(source.includes(color), color);
  // The wax is the background's hi-wax-warm gradient, stop for stop.
  const wax = [CANDLE_COLORS.waxDark, CANDLE_COLORS.waxLight, CANDLE_COLORS.waxShade].map((color) => color.toLowerCase());
  assert.ok(source.includes(`<stop stopColor="${wax[0]}" /><stop offset="0.45" stopColor="${wax[1]}" /><stop offset="1" stopColor="${wax[2]}" />`), 'hi-wax-warm');
  // The kit's palette is the background's `colors`, in all three presets.
  for (const kind of ['chat', 'block', 'border'] as const) assert.deepEqual(preset(kind).ornamentColors, hauntedInteriorLoopSchema.parse({}).colors);
});

/** Fixture units → canvas px for a placement. */
const fixtureMap = (placement: OrnamentPlacement) => {
  const fixture = fixtureOf(placement)!;
  const bounds = fixtureBounds(fixture.kind, fixture.mount);
  const origin = fixtureOrigin(placement, bounds.centre, fixture.dir);
  return {fixture, bounds, map: (point: {x: number; y: number}) => ({x: origin.x + fixture.dir * placement.size * point.x, y: origin.y + placement.size * point.y})};
};

/** Every drawn point of a placement, px, and how far its stroke reaches past it. */
const drawnOf = (frame: OrnamentFrame, placement: OrnamentPlacement): {x: number; y: number; margin: number}[] => {
  if (placement.motif === SWAG_MOTIF) {
    // The fabric, the hem cord and its rule, both joins' bosses and tassels over their whole swing.
    const {spec, y} = swagLine(frame)!;
    return swagPoints(spec).map((point) => ({x: placement.x + point.x, y: y + point.y, margin: point.margin}));
  }
  if (fixtureOf(placement)) {
    const {fixture, bounds, map} = fixtureMap(placement);
    const {body, flames} = fixturePoints(fixture.kind, fixture.mount);
    const halos = bounds.halos.flatMap((halo) => Array.from({length: 24}, (_, index) => {
      const angle = (index / 24) * 2 * Math.PI;
      const centre = map(halo);
      const radius = halo.radius * placement.size + FIXTURE_MARGIN - 0.5;
      return {x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle), margin: 0};
    }));
    return [...body.map((point) => ({...map(point), margin: FIXTURE_MARGIN})), ...flames.map((point) => ({...map(point), margin: 0.6})), ...halos];
  }
  const spec = candleOf(frame, placement);
  const u = scaleOf(placement, spec.kind);
  const foot = footOf(placement, spec, u);
  const {body, flame} = candlePoints(spec.kind, spec.bracket);
  const map = (point: {x: number; y: number}) => ({x: foot.x + spec.dir * u * point.x, y: foot.y + u * point.y});
  assert.ok(u * candleBounds(spec.kind, spec.bracket).radius > 0);
  return [...body.map((point) => ({...map(point), margin: Math.max(0.35, 0.35 * u)})), ...flame.map((point) => ({...map(point), margin: 0}))];
};

test('ornaments haunted-interior: nothing drawn leaves its placement or enters the text or the window, at the ornamentSize extremes', () => {
  for (const size of ORNAMENT_SIZES) {
    for (const ornamentSize of [12, 48, 96, 256]) {
      for (const extra of [{}, {accent: 'top'}, {radius: 0}]) {
        if (size.kind !== 'block' && 'accent' in extra) continue;
        for (const {frame, placements} of [kitLayout(size, {ornamentSize, ...extra}), neutralLayout(size, {ornamentSize, ...extra})]) {
          const label = `${size.id} ${ornamentSize} ${JSON.stringify(extra)}`;
          for (const placement of placements) {
            for (const point of drawnOf(frame, placement)) {
              assert.ok(Math.hypot(point.x - placement.x, point.y - placement.y) + point.margin <= placement.extent + 1e-6, `${label} ${placement.motif}: inside the placement`);
              for (const area of frame.keepOut) assert.ok(rectDistance(area, point.x, point.y) >= 1 - 1e-6, `${label}: clear of the text`);
              if (frame.hole) assert.ok(roundRectSdf(frame.hole, point.x, point.y) >= -1e-6, `${label}: clear of the window`);
            }
          }
        }
      }
    }
  }
});

test('ornaments haunted-interior: the light does not use up the room (≤ the body\'s reach) and goes away without glow', () => {
  for (const size of ORNAMENT_SIZES) {
    const {props, frame, placements} = kitLayout(size);
    for (const at of [0, 174, 500]) {
      for (const element of hauntedInteriorSet.build(frame, placements, props, at, 960)) {
        const placement = placements[element.anchor]!;
        if (element.type === 'haunted-interior-flames') {
          const body = fixtureBounds(element.fixture as never, element.mount as never).body * placement.size + FIXTURE_MARGIN;
          assert.ok(element.light <= body + 1e-9, `${size.id}: light ≤ the body's reach`);
          if (frame.glow > 0) assert.ok(element.lightOpacity >= 0.35 - 1e-9 && element.lightOpacity <= 0.58 + 1e-9, `${size.id}: light alpha`);
          assert.ok(Math.hypot((element.fx as number) - element.x, (element.fy as number) - element.y) < element.light || element.light === 0, `${size.id}: focus inside the light`);
        }
        if (frame.glow === 0) assert.equal(element.light, 0, `${size.id}: no glow, no light`);
      }
    }
  }
  // glow 0 on any size: no light.
  for (const id of ['chat-standard', 'webcam-16x9', 'lower-third']) {
    const {props, frame, placements} = kitLayout(getSize(id), {glow: 0});
    for (const element of hauntedInteriorSet.build(frame, placements, props, 0, 960)) assert.equal(element.light, 0, id);
  }
});

test('ornaments haunted-interior: at a lightning strike the brass lights up on the window\'s side, a cold light opens around it and the valance glows', () => {
  const {props, frame, placements} = kitLayout(getSize('chat-standard'));
  const calm = hauntedInteriorSet.build(frame, placements, props, 0, 960);
  const strike = hauntedInteriorSet.build(frame, placements, props, 174, 960);
  const flames = (elements: OrnamentElement[]) => elements.filter((element) => element.type === 'haunted-interior-flames');
  assert.ok(flames(strike).some((element) => (element.flash as number) > 0.3), 'a flash at frame 174');
  assert.ok(flames(calm).every((element) => element.flash === 0), 'no flash at frame 0');
  for (const element of flames(strike)) assert.equal(element.side, element.x < frame.outline.x + frame.outline.width / 2 ? -1 : 1);
  // The cold light (AD round 3): 0.5·flash, as large as the warm one; ≤ 0.2 where it meets the text
  // (chat and block corners), 0 without glow; no flash (so no cold light) at frames 0 and N−1.
  const lit = (element: OrnamentElement) => element.type === 'haunted-interior-flames' || element.type === 'haunted-interior-flame';
  for (const size of ORNAMENT_SIZES) {
    for (const extra of [{}, {glow: 0}]) {
      const layout = kitLayout(size, extra);
      for (const at of [0, 959, 172, 174, 176, 803]) {
        for (const element of hauntedInteriorSet.build(layout.frame, layout.placements, layout.props, at, 960).filter(lit)) {
          const label = `${size.id} ${JSON.stringify(extra)} frame ${at}`;
          const cold = element.cold as number;
          assert.ok(cold >= 0 && cold <= STRIKE_LIGHT + 1e-9, label);
          if (at === 0 || at === 959) assert.equal(element.flash, 0, `${label}: no flash`);
          if (at === 0 || at === 959 || layout.frame.glow === 0) assert.equal(cold, 0, `${label}: no cold light`);
          if (element.light > 0 && layout.frame.keepOut.some((area) => rectDistance(area, element.x, element.y) < element.light)) {
            assert.ok(cold <= 0.2 + 1e-9, `${label}: cold light ≤ 0.2 over the text`);
          } else if (layout.frame.glow > 0) {
            assert.ok(Math.abs(cold - STRIKE_LIGHT * Math.min(1, element.flash as number)) < 1e-9, `${label}: cold light = 0.5·flash`);
          }
        }
      }
    }
  }
  // At the strike with the kit border (lightning 1.0) the gameplay's fixtures bloom (≈ 0.5 at full flash).
  const gameplay = kitLayout(getSize('gameplay'));
  const bloom = hauntedInteriorSet.build(gameplay.frame, gameplay.placements, gameplay.props, 174, 960).filter((element) => element.type === 'haunted-interior-flames');
  assert.ok(bloom.every((element) => (element.cold as number) > 0.3), 'gameplay: cold light at frame 174');
  // The valance flares on the flashing window's side, and not before the strike.
  const swag = (at: number) => hauntedInteriorSet.build(gameplay.frame, gameplay.placements, gameplay.props, at, 960).filter((element) => element.type === 'haunted-interior-swag');
  assert.ok(swag(174).every((element) => (element.flash as number) > 0.3), 'gameplay: the valance lights up');
  assert.ok(swag(0).every((element) => element.flash === 0) && swag(959).every((element) => element.flash === 0), 'gameplay: the valance without a flash');
  assert.equal(SWAG_TASSEL.swing, 3);
});

/** Small round screen frames (a square screen with radius ≥ side/2): the girandoles do not fit, so the chambersticks stand on the band. */
const ROUND_SCREENS = [
  {width: 96, height: 96, bleed: 0, fit: 'screen', shape: 'rectangle', radius: 1920, thickness: 24, glow: 4, lines: 1, strokeWidth: 2, corners: 'none', ornamentSize: 48},
  {width: 96, height: 96, bleed: 0, fit: 'screen', shape: 'rectangle', radius: 1920, thickness: 32, glow: 8, lines: 2, strokeWidth: 2, corners: 'none', ornamentSize: 96},
];

test('ornaments haunted-interior: on a round screen the candles stand on the band, without a bracket, and the drawing fits its placement and the file', () => {
  const adapter = ORNAMENT_KINDS.border;
  for (const input of ROUND_SCREENS) {
    const props = adapter.parse({...input, ornaments: 'haunted-interior'});
    const {frame, placements} = adapter.ornamentLayout(props);
    const label = JSON.stringify(input);
    assert.ok(frame.circle && frame.fit === 'screen', `${label}: round screen`);
    assert.ok(placements.length > 0 && placements.every((placement) => placement.motif.startsWith('candle-')), `${label}: chambersticks (${motifs(placements)})`);
    for (const placement of placements) {
      assert.equal(candleOf(frame, placement).bracket, null, `${label} ${placement.motif}@${placement.slot}: no bracket on a screen`);
      for (const point of drawnOf(frame, placement)) {
        const where = `${label} ${placement.motif}@${placement.slot}`;
        assert.ok(Math.hypot(point.x - placement.x, point.y - placement.y) + point.margin <= placement.extent + 1e-6, `${where}: inside the placement`);
        const limit = frame.paintLimit;
        const inside = Math.min(point.x - limit.x, limit.x + limit.width - point.x, point.y - limit.y, limit.y + limit.height - point.y) - point.margin;
        assert.ok(inside >= 1 - 1e-6, `${where}: ${inside} px inside the file`);
        assert.ok(roundRectSdf(frame.hole!, point.x, point.y) >= -1e-6, `${where}: clear of the window`);
      }
    }
    for (const at of [0, 174, 500]) {
      for (const element of hauntedInteriorSet.build(frame, placements, props, at, 960)) {
        const placement = placements[element.anchor]!;
        if (element.type === 'haunted-interior-candle') assert.equal(element.mount, 'edge', `${label}: standing chamberstick`);
        const reach = Math.hypot(element.x - placement.x, element.y - placement.y) + Math.max(element.reach, element.light);
        assert.ok(reach <= placement.extent + 1e-6, `${label} frame ${at} ${element.type}: ${reach} > ${placement.extent}`);
      }
    }
  }
});

test('ornaments haunted-interior: a screen at any radius and thickness never refuses, and the fixtures stay on the band', () => {
  for (const id of ['fullscreen', 'fullscreen-vertical']) {
    const size = getSize(id);
    for (const extra of [{}, {radius: 0}, {radius: 16}, {radius: 96}, {radius: 200}, {radius: 300}, {thickness: 12, radius: 8}]) {
      for (const layout of [() => kitLayout(size, extra), () => neutralLayout(size, extra)]) {
        const {frame, placements} = layout();
        const label = `${id} ${JSON.stringify(extra)}`;
        assert.ok(HEROES.includes(placements[0]!.motif), `${label}: hero`);
        for (const placement of placements) assert.ok(roundRectSdf(frame.hole!, placement.x, placement.y) >= placement.extent - 1e-6, `${label}: clear of the window`);
        assertApart(placements, label);
      }
    }
  }
  // The pack renders the screens without ornaments only; SCREEN_PROPS is the band their corners were tuned for.
  assert.deepEqual(packItemProps('halloween-haunted-interior', 'fullscreen'), {});
  assert.ok(GIRANDOLE_MIN <= 12);
  // The girandoles standing on the band (the bottom corners) and the top band's valance keep
  // everything they draw (flames, halos, wax, brass, velvet, tassels) ≥ 1 px off the picture (layout.window), not only off
  // holeShape (the window less the glow margin, which the contract allows): with the pack's props
  // and at any radius.
  for (const id of ['fullscreen', 'fullscreen-vertical']) {
    const size = getSize(id);
    for (const extra of [{}, {radius: 0}, {radius: 16}, {radius: 96}, {radius: 200}, {radius: 300}, {thickness: 20}, {thickness: 32, radius: 0}, {thickness: 22, glow: 20}, {glow: 24}]) {
      const {props, frame, placements} = kitLayout(size, extra);
      const {window} = getBorderGeometry(props as never).layout;
      for (const placement of placements.filter((entry) => entry.motif.endsWith('-foot') || entry.motif === SWAG_MOTIF)) {
        for (const point of drawnOf(frame, placement)) {
          assert.ok(roundRectSdf(window, point.x, point.y) - point.margin >= 1 - 1e-6, `${id} ${JSON.stringify(extra)} ${placement.motif}@${placement.slot}: off the picture`);
        }
      }
    }
  }
});
