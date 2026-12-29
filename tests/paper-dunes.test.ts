import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {blockArt, chatArt, frameArt} from '../src/overlays/sun-survey';
import {blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, getMask} from '../src/overlays/sun-survey/layout';
import {cycleOf} from '../src/overlays/shared';
import {sizeProps, sizesForKind} from '../src/sizes';
import {inkOf} from './helpers/ink';

test('Paper Dunes: only the round camera has a mask and all layout pieces have a clean twin', () => {
  const manifest = parsePackManifest(JSON.parse(readFileSync('packs/paper-dunes.json', 'utf8')));
  const plan = planPack(manifest, realPackDeps);
  assert.equal(plan.length, 125);
  assert.deepEqual(plan.filter(p => p.format === 'mp4').map(p => p.props.scene), ['field', 'horizon']);
  assert.equal(plan.filter(p => p.role === 'mask').length, 1);
  for (const p of plan.filter(p => p.format === 'webm')) {
    assert.equal(p.props.ornaments, p.variant !== 'plain');
    assert.equal(p.frames, 720);
    assert.ok(!['layout-chat', 'layout-cam'].includes(p.size!));
    if (!p.variant) assert.ok(plan.some(other => other.size === p.size && other.variant === 'plain'));
  }
});

test('Paper Dunes: every size keeps its paper in the file, the window clear and the loop exact', () => {
  for (const kind of ['chat', 'block', 'border'] as const) {
    for (const size of sizesForKind(kind)) for (const ornaments of [true, false]) {
      const params = {...sizeProps(size), ornaments};
      const [schema, layoutOf, drawing] = kind === 'chat' ? [chatSchema, chatLayout, chatArt] as const :
        kind === 'block' ? [blockSchema, blockLayout, blockArt] as const : [frameSchema, frameLayout, frameArt] as const;
      const props = schema.strict().parse(params);
      const layout = layoutOf(props as never), draw = (f: number) => drawing(props as never, cycleOf(f, 720));
      assert.ok(layout.content.width > 0 && layout.content.height > 0 && layout.outset <= props.bleed);
      assert.equal(draw(0), draw(720));
      assert.notEqual(draw(0), draw(180));
      for (const frame of [0, 180, 360, 540]) {
        for (const point of inkOf(draw(frame))) {
          const x = point.x + props.bleed, y = point.y + props.bleed, half = point.half;
          const margin = Math.min(x, y, layout.canvas.width - x, layout.canvas.height - y);
          assert.ok(margin >= half - 0.01, size.id + ' at frame ' + frame + ' outside ' + JSON.stringify(point));
          const hole = layout.hole;
          if (hole) {
            const clearance = 'shape' in props && props.shape === 'circle'
              ? Math.hypot(point.x - props.width / 2, point.y - props.height / 2) - props.width / 2
              : Math.max(hole.x - x, x - hole.x - hole.width, hole.y - y, y - hole.y - hole.height);
            assert.ok(clearance >= half - 0.01, size.id + ' at frame ' + frame + ' over window ' + JSON.stringify(point));
          }
        }
      }
    }
  }
});

test('Paper Dunes: wrong bleed, shape and mask combinations give a way out', () => {
  assert.throws(() => frameSchema.parse({bleed: 40}), /42 px/);
  assert.throws(() => frameSchema.parse({shape: 'circle'}), /equal/);
  assert.throws(() => frameSchema.parse({mask: true}), /PNG/);
  assert.throws(() => chatSchema.parse({width: 260}), /308 px/);
  assert.throws(() => blockSchema.parse({height: 42}), /56 px/);
  assert.equal(getMask(frameSchema.parse({})), null);
  const disc = getMask(frameSchema.parse({shape: 'circle', width: 400, height: 400}));
  assert.equal(frameSchema.parse(disc).radius, 200);
});
