import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ORNAMENT_REGISTRY, ORNAMENT_SET_IDS, ornamentOutset, scaleOrnamentFrame, type OrnamentSetId} from '../src/overlays/shared';
import {getSize, sizeProps} from '../src/sizes';
import {ORNAMENT_KINDS, type OrnamentKindName} from './helpers/ornament-kinds';
import {kitThemeOf} from './helpers/themes';

/**
 * ornamentScale: every motif grows by s together. The set is placed on the kind's frame shrunk by
 * 1/s and drawn scaled by s, so each motif stays in its room of the real frame (the harness checks
 * the whole contract on the kits' scaled pack items, gameplay and webcam-16x9-lg); these tests pin the
 * mechanism itself.
 */

/** [size, the wider bleed that gives the scaled motifs room, scale]. */
const CASES: [string, number, number][] = [
  ['chat-standard', 64, 2],
  ['card', 48, 1.5],
  ['webcam-16x9-lg', 72, 1.5],
  ['gameplay', 96, 2],
];

const inputOf = (set: OrnamentSetId, id: string, extra: Record<string, unknown>) => {
  const size = getSize(id);
  const kind = size.kind as OrnamentKindName;
  return {kind, input: {...ORNAMENT_KINDS[kind].preset(kitThemeOf(set)), ...sizeProps(size), ...extra}};
};

test('ornamentScale: the set is placed on the frame shrunk by 1/s, and what leaves the box (× s) fits in the bleed', () => {
  for (const set of ORNAMENT_SET_IDS) {
    for (const [id, bleed, scale] of CASES) {
      const {kind, input} = inputOf(set, id, {bleed});
      const adapter = ORNAMENT_KINDS[kind];
      const where = `${set} ${id} ×${scale}`;
      const real = adapter.ornamentLayout(adapter.parse({...input, ornamentScale: 1}));
      const props = adapter.parse({...input, ornamentScale: scale});
      const layout = adapter.ornamentLayout(props);
      assert.equal(layout.scale, scale, where);
      assert.deepEqual(layout.frame, scaleOrnamentFrame(real.frame, 1 / scale), `${where}: shrunk frame`);
      assert.deepEqual(layout.placements, ORNAMENT_REGISTRY[set].place(layout.frame, {ornamentSize: props.ornamentSize}), `${where}: places`);
      assert.ok(layout.placements.length > 0, `${where}: the main motif fits`);
      const outset = ornamentOutset(layout.frame, layout.placements) * scale;
      assert.ok(outset <= adapter.outset(props) + 1e-9, `${where}: the outset includes the ornaments (${outset})`);
      assert.ok(adapter.outset(props) <= props.bleed + 1e-9, `${where}: everything fits in the bleed`);
    }
  }
});

test('ornamentScale 1 gives exactly the layout from before (no scale) and the same markup', () => {
  for (const set of ORNAMENT_SET_IDS) {
    for (const [id] of CASES) {
      const {kind, input} = inputOf(set, id, {});
      const adapter = ORNAMENT_KINDS[kind];
      const props = adapter.parse(input);
      assert.equal(props.ornamentScale, 1, 'default 1');
      const layout = adapter.ornamentLayout(props);
      assert.deepEqual(Object.keys(layout).sort(), ['frame', 'placements'], `${set} ${id}: no scale key`);
      assert.deepEqual(layout, adapter.ornamentLayout(adapter.parse({...input, ornamentScale: 1})));
      assert.doesNotMatch(adapter.render(props, 0), /data-ornaments="(back|front)" transform=/, `${set} ${id}: no transform`);
    }
  }
});

test('ornamentScale: the ornament layers are drawn inside a scale(s)', () => {
  for (const set of ORNAMENT_SET_IDS) {
    for (const [id, bleed, scale] of CASES) {
      const {kind, input} = inputOf(set, id, {bleed});
      const adapter = ORNAMENT_KINDS[kind];
      const props = adapter.parse({...input, ornamentScale: scale});
      const markup = adapter.render(props, 0);
      const layers = [...markup.matchAll(/data-ornaments="(back|front)"( transform="([^"]*)")?/g)];
      assert.ok(layers.some((layer) => layer[1] === 'front'), `${set} ${id}: front layer`);
      for (const layer of layers) assert.equal(layer[3], `scale(${scale})`, `${set} ${id} ${layer[1]}`);
    }
  }
});
