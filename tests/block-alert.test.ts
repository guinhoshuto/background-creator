import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BlockFrame, blockLoopSchema, getBlockLayout, type BlockLoopProps} from '../src/overlays/block/BlockLoop';
import {ALERT_MAX_SCALE, ALERT_MIN_SECONDS, ALERT_POP_IN, ALERT_POP_OUT, ALERT_STEPS_PER_SECOND, alertScaleAt} from '../src/overlays/shared/alert-pop';
import {getCompositionMetadata} from '../src/settings';
import {getSize, sizeProps} from '../src/sizes';

// The alert play of a block (src/overlays/shared/alert-pop.ts), Sticker Pop v2's AL-A: the magenta
// layout bar an alerts widget plays once per event. Each test names the mutation of
// .cache/sticker-pop-v2/mutations-alert.json that makes it fail (A-1 is the first).

const SECONDS = 5;
const {durationInFrames: N} = getCompositionMetadata({durationSeconds: SECONDS, outputFormat: 'webm'});
const STEPS = SECONDS * ALERT_STEPS_PER_SECOND;
const firstFrameOf = (step: number) => Math.ceil((step * N) / STEPS);

test('the alert is hidden on its first and last step, pops in, holds and pops out, eight poses a second (A-1 to A-6)', () => {
  assert.equal(ALERT_STEPS_PER_SECOND, 8);
  assert.deepEqual([...ALERT_POP_IN], [0.86, 1.08, 0.98, 1]);
  assert.deepEqual([...ALERT_POP_OUT], [1.06, 0.55]);
  const steps = Array.from({length: STEPS}, (_, step) => alertScaleAt(firstFrameOf(step), N, SECONDS));
  assert.deepEqual(steps.slice(0, 6), [null, 0.86, 1.08, 0.98, 1, 1]);
  assert.deepEqual(steps.slice(-4), [1, 1.06, 0.55, null]);
  assert.ok(steps.slice(5, -3).every((scale) => scale === 1), 'it holds at rest between');
  // Every frame of a step shares its pose, and frame N is frame 0: the file meets the loop rule.
  assert.equal(alertScaleAt(firstFrameOf(2) + 1, N, SECONDS), 1.08);
  assert.equal(alertScaleAt(N, N, SECONDS), alertScaleAt(0, N, SECONDS));
  assert.equal(alertScaleAt(N - 1, N, SECONDS), null);
});

const raw = JSON.parse(fs.readFileSync(new URL('../presets/block-sticker-pop.json', import.meta.url), 'utf8'));
const bar = sizeProps(getSize('layout-bar'));
const propsOf = (patch: Partial<BlockLoopProps> & Record<string, unknown>) =>
  blockLoopSchema.parse({...raw, ...bar, ornamentReach: 12, durationSeconds: SECONDS, alert: true, ...patch});
const markupAt = (props: BlockLoopProps, frame: number) => renderToStaticMarkup(createElement(BlockFrame, {props, frame, durationInFrames: N}));

test('the pack bar as an alert: empty first, then the whole block scaled round its box centre (A-7 the hide, A-8 the scale, A-9 the centre)', () => {
  const props = propsOf({});
  const layout = getBlockLayout(props);
  assert.deepEqual([layout.canvas.width, layout.canvas.height], [520, 176], 'the layout bar file, so it drops on the bar');
  const empty = markupAt(props, 0);
  assert.doesNotMatch(empty, /<path|<rect[^>]*fill="#/, 'nothing drawn on the first step');
  const overshoot = markupAt(props, firstFrameOf(2));
  assert.match(overshoot, /<g data-alert-scale="1.08" transform="translate\(260 88\) scale\(1.08\) translate\(-260 -88\)">/);
  const rest = markupAt(props, firstFrameOf(10));
  assert.match(rest, /data-alert-scale="1" transform="translate\(260 88\) scale\(1\) translate\(-260 -88\)"/);
  assert.ok(rest.length > empty.length * 3, 'the bar is drawn at rest');
});

test('without alert, the block is drawn as it always was (no wrapper) (A-10)', () => {
  const loop = propsOf({alert: false, durationSeconds: 12});
  const {durationInFrames} = getCompositionMetadata({durationSeconds: 12, outputFormat: 'webm'});
  const html = renderToStaticMarkup(createElement(BlockFrame, {props: loop, frame: 0, durationInFrames}));
  assert.doesNotMatch(html, /data-alert-scale/);
});

test('at its largest pose the pack bar, with and without stickers, stays inside the 32 px bleed', () => {
  for (const patch of [{}, {ornaments: 'none'}] as const) {
    const layout = getBlockLayout(propsOf(patch));
    const reachX = (layout.box.width / 2 + layout.outset) * ALERT_MAX_SCALE;
    const reachY = (layout.box.height / 2 + layout.outset) * ALERT_MAX_SCALE;
    assert.ok(reachX <= layout.canvas.width / 2, `x ${reachX} within ${layout.canvas.width / 2}`);
    assert.ok(reachY <= layout.canvas.height / 2, `y ${reachY} within ${layout.canvas.height / 2}`);
  }
});

test('an alert too short or past the bleed is refused with the way out (A-11 the length, A-12 the bleed, A-13 the scale in the check)', () => {
  const short = blockLoopSchema.safeParse({...raw, ...bar, ornamentReach: 12, alert: true, durationSeconds: 1});
  assert.equal(short.success, false);
  assert.match(short.error!.issues.map((issue) => issue.message).join(' '), new RegExp(`at least ${ALERT_MIN_SECONDS} s`));
  // A 1200 px wide box: its half grows 48 px at 1.08, past a 32 px bleed.
  const wide = blockLoopSchema.safeParse({...raw, ...sizeProps(getSize('title')), ornaments: 'none', alert: true, durationSeconds: SECONDS});
  assert.equal(wide.success, false);
  assert.match(wide.error!.issues.map((issue) => issue.message).join(' '), /raise bleed to \d+/);
  // A 32 px bleed holds the layout bar (the half grows 30 px with its 11 px of stickers).
  assert.equal(blockLoopSchema.safeParse({...raw, ...bar, ornamentReach: 12, alert: true, durationSeconds: SECONDS}).success, true);
});
