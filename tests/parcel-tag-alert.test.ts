import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ParcelTag, getAlertOutset, parcelTagLoopSchema} from '../src/overlays/post';
import {HIT_SECONDS, HIT_STEP, SLAM, TAG_ALERT_MIN_SECONDS, TAG_IN, TAG_OUT, TAG_WAIT, alertPoseAt, alertReach, alertStepAt} from '../src/overlays/post/tag-alert';
import {ALERT_STEPS_PER_SECOND} from '../src/overlays/shared/alert-pop';
import {getCompositionMetadata} from '../src/settings';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';

// The alert play of the Pen Pal Post tag (src/overlays/post/tag-alert.ts): the tag swings in from its
// eyelet and the postmark slams down on it.

const SECONDS = 5, STEPS = SECONDS * ALERT_STEPS_PER_SECOND;
const {durationInFrames: N} = getCompositionMetadata({durationSeconds: SECONDS, outputFormat: 'webm'});

test('the tag comes in, waits bare, is stamped, holds and leaves, empty on the first and the last step', () => {
  const poses = Array.from({length: STEPS}, (_, step) => alertPoseAt(step, STEPS));
  assert.deepEqual([poses[0], poses.at(-1)], [null, null]);
  assert.ok(poses.slice(1, -1).every(Boolean), 'empty nowhere else');
  assert.deepEqual(poses.slice(1, 7).map((pose) => [pose!.tag.scale, pose!.tag.turn, pose!.mark]),
    [[0.6, -7, null], [1.025, 1, null], [0.99, -0.5, null], [1, 0, null], [1, 0, null], [1, 0, null]]);
  assert.deepEqual(poses.slice(7, 11), [
    {tag: {scale: 1, turn: 0}, mark: {scale: 1.5, ink: 0.4, rays: false}},
    {tag: {scale: 0.985, turn: 1}, mark: {scale: 0.9, ink: 1, rays: true}},
    {tag: {scale: 1.01, turn: -0.5}, mark: {scale: 1.04, ink: 1, rays: false}},
    {tag: {scale: 1, turn: 0}, mark: {scale: 1, ink: 1, rays: false}},
  ]);
  for (const pose of poses.slice(10, -3)) assert.deepEqual(pose, poses[10], 'it holds at rest');
  assert.deepEqual(poses.slice(-3, -1).map((pose) => [pose!.tag.scale, pose!.tag.turn, pose!.mark!.scale]), [[1.025, 1, 1], [0.5, -7, 1]]);
});

test('the postmark hits the paper one second in, once, and that is the only step with rays', () => {
  assert.deepEqual([HIT_STEP, HIT_SECONDS], [8, 1]);
  const rays = Array.from({length: STEPS}, (_, step) => step).filter((step) => alertPoseAt(step, STEPS)?.mark?.rays);
  assert.deepEqual(rays, [HIT_STEP]);
});

test('every frame of a step shares its pose, and frame N is frame 0', () => {
  const frames = Array.from({length: N}, (_, frame) => alertStepAt(frame, N, SECONDS));
  assert.deepEqual([frames[0], frames.at(-1), new Set(frames).size], [0, STEPS - 1, STEPS]);
  assert.ok(frames.every((step, i) => i === 0 || step === frames[i - 1] || step === frames[i - 1]! + 1), 'the steps run in order');
  assert.equal(alertStepAt(N, N, SECONDS), 0);
  assert.equal(alertStepAt(-1, N, SECONDS), STEPS - 1);
});

test('the shortest alert holds one stamped step at rest', () => {
  assert.equal(TAG_ALERT_MIN_SECONDS, 1.75);
  const steps = TAG_ALERT_MIN_SECONDS * ALERT_STEPS_PER_SECOND;
  assert.equal(steps, 1 + TAG_IN.length + TAG_WAIT + SLAM.length + 1 + TAG_OUT.length + 1);
  assert.deepEqual(alertPoseAt(steps - 2 - TAG_OUT.length, steps), alertPoseAt(HIT_STEP + 2, STEPS));
});

test('the reach is the widest any pose takes the drawing, on each side of the eyelet', () => {
  const {left, top, right, bottom} = alertReach({left: 50, top: 60, right: 440, bottom: 70});
  const near = (value: number, wanted: number) => assert.ok(Math.abs(value - wanted) < 0.01, `${value} is not ${wanted}`);
  const a = Math.PI / 180;
  near(right, 1.025 * (440 * Math.cos(a) + 60 * Math.sin(a)));
  near(bottom, 1.025 * (440 * Math.sin(a) + 70 * Math.cos(a)));
  near(left, 1.025 * (50 * Math.cos(a) + 70 * Math.sin(a)));
  near(top, 0.6 * (440 * Math.sin(7 * a) + 60 * Math.cos(7 * a)));
});

const bar = sizeProps(getSize('layout-bar'));
const propsOf = (patch: Record<string, unknown> = {}) => parcelTagLoopSchema.parse({...bar, durationSeconds: SECONDS, alert: true, ...patch});
const firstFrameOf = (step: number) => Math.ceil(step * N / STEPS);
const at = (step: number, patch: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(ParcelTag, {props: propsOf(patch), frame: firstFrameOf(step), durationInFrames: N}));
/** Every `translate rotate scale` group, in order. */
const groups = (html: string) => [...html.matchAll(/translate\((\S+) (\S+)\) rotate\((\S+)\) scale\((\S+)\)/g)].map((match) => match.slice(1).map(Number));

test('the alert turns the whole tag, its thread too, round the eyelet, and draws nothing on its ends', () => {
  for (const step of [0, STEPS - 1]) assert.doesNotMatch(at(step), /<path/, `step ${step} is empty`);
  // The paper is at 32,32 in the bar's file; its eyelet, 32 px in and half way down.
  assert.deepEqual(groups(at(1)).slice(0, 3), [[32, 32, 0, 1], [32, 60, -7, 0.6], [-32, -60, 0, 1]]);
  assert.deepEqual(groups(at(2))[1], [32, 60, 1, 1.025]);
  const inside = (html: string) => html.slice(html.indexOf('translate(-32 -60)'));
  assert.equal(inside(at(1)).match(/stroke-width="13"/g)?.length, 2, 'both halves of the thread');
  // At rest, stamped, the group round the eyelet is the only thing the alert adds to the still tag.
  const still = renderToStaticMarkup(createElement(ParcelTag, {props: parcelTagLoopSchema.parse(bar)}));
  const rest = at(20).replace('<g transform="translate(32 60) rotate(0) scale(1)"><g transform="translate(-32 -60) rotate(0) scale(1)">', '').replace('</g></g></g></svg>', '</g></svg>');
  assert.equal(rest.replace(/<\/g>/g, ''), still.replace(/<\/g>/g, ''));
});

test('the postmark is not there, comes down faint and large, hits with rays, and stays', () => {
  const mark = (step: number) => groups(at(step)).find(([x, y, turn]) => x === 406 && y === 60 && turn === -12)?.[3];
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 37, 38].map(mark), [undefined, undefined, undefined, undefined, undefined, undefined, 1.38, 0.828, 0.957, 0.92, 0.92, 0.92]);
  assert.match(at(7), /<g opacity="0.4"><g transform="translate\(406 60\) rotate\(-12\) scale\(1.38\)">/);
  for (const step of [8, 9, 10]) assert.doesNotMatch(at(step), /<g opacity=/);
  const raysAt = (step: number) => at(step).match(/<path d="((?:M\S+ [-\d.]+L\S+ [-\d.]+){8})" fill="none" stroke="#F2674A" stroke-width="5"/);
  const rays = raysAt(HIT_STEP)!;
  const strokes = [...rays[1]!.matchAll(/M(\S+) (\S+?)L(\S+) ([-\d.]+)/g)].map((match) => match.slice(1).map(Number) as [number, number, number, number]);
  assert.equal(strokes.length, 8);
  strokes.forEach(([x1, y1, x2, y2], i) => {
    assert.ok(Math.abs(Math.hypot(x1, y1) - 55) < 0.02 && Math.abs(Math.hypot(x2, y2) - 69) < 0.02, 'clear of the ring');
    const angle = (Math.atan2(y1, x1) * 180 / Math.PI + 360) % 360;
    assert.ok(Math.abs(angle - (22.5 + 45 * i)) < 0.05 && Math.abs(x1 * y2 - x2 * y1) < 2, 'each points away from the centre');
  });
  assert.match(at(HIT_STEP), /<g transform="translate\(406 60\) rotate\(0\) scale\(0\.92\)"><path d="M\S+ \S+L/, 'round the postmark, at its own scale');
  assert.deepEqual([HIT_STEP - 1, HIT_STEP + 1, 20].map(raysAt), [null, null, null]);
});

test('the bar fits its own file at every pose, and an alert that cannot play is refused with the way out', () => {
  const reach = getAlertOutset(propsOf())!;
  // The swing at 1.025 takes the right end furthest: 432 px of paper and 10.5 of shadow from the eyelet, 63 up to the ink, in a box that ends 424 px from it.
  const a = Math.PI / 180;
  assert.ok(Math.abs(reach - (1.025 * (442.5 * Math.cos(a) + 63 * Math.sin(a)) - 424)) < 0.01 && reach <= 32, `${reach}`);
  const issue = (patch: Record<string, unknown>) => parcelTagLoopSchema.safeParse({...bar, durationSeconds: SECONDS, alert: true, ...patch}).error?.issues.map(({message}) => message).join(' ') ?? '';
  assert.match(issue({bleed: 24}), /reaches 31 px past the box and the bleed is 24 px: use bleed ≥ 32/);
  assert.match(issue({postmark: 'none'}), /this tag has none: choose postmark heart, star or drop/);
  assert.match(issue({...sizeProps(getSize('circle'))}), /this tag has none/);
  assert.match(issue({durationSeconds: 1}), /at least 1.75 s/);
  assert.equal(issue({durationSeconds: 1, alert: false}), '');
  // Sizes that hang from the top play too, with the bleed the refusal asks for.
  for (const size of sizesForKind('block').filter(({id}) => ['card', 'square', 'list', 'title'].includes(id))) {
    const asked = Number(/use bleed ≥ (\d+)/.exec(issue({...sizeProps(size)}))?.[1] ?? size.bleed);
    assert.equal(issue({...sizeProps(size), bleed: asked}), '', size.id);
  }
});
