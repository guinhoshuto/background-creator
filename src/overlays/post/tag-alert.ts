// The alert play of the parcel tag, pure and on eight poses a second like the other kits' alerts
// (src/overlays/shared/alert-pop.ts). The tag swings in from its eyelet, where the thread holds it, waits
// a moment without its postmark, and the postmark slams down. It leaves the way it came. The first and the
// last step are empty, so the file meets the loop rule and an alerts widget can play it from the start.
import {ALERT_STEPS_PER_SECOND, alertSteps} from '../shared/alert-pop';

/** `scale` and `turn` (degrees) go round the eyelet. */
export type TagPose = {scale: number; turn: number};
/** `scale` is times the postmark's own; `ink` its opacity; `rays` draws the strokes of the hit. */
export type MarkPose = {scale: number; ink: number; rays: boolean};
export type AlertPose = {tag: TagPose; mark: MarkPose | null};

const REST: TagPose = {scale: 1, turn: 0};
const STAMPED: MarkPose = {scale: 1, ink: 1, rays: false};

/** From the second step: small and tilted up, past its size and tilted down, a settle, rest. */
export const TAG_IN: readonly TagPose[] = [{scale: 0.6, turn: -7}, {scale: 1.025, turn: 1}, {scale: 0.99, turn: -0.5}, REST];
/** Steps the bare tag waits before the postmark comes down. */
export const TAG_WAIT = 2;
/** The slam: the stamp above the paper, the hit (which knocks the tag), the ink settling. */
export const SLAM: readonly AlertPose[] = [
  {tag: REST, mark: {scale: 1.5, ink: 0.4, rays: false}},
  {tag: {scale: 0.985, turn: 1}, mark: {scale: 0.9, ink: 1, rays: true}},
  {tag: {scale: 1.01, turn: -0.5}, mark: {scale: 1.04, ink: 1, rays: false}},
];
/** On the steps before the last, which is empty. */
export const TAG_OUT: readonly TagPose[] = [{scale: 1.025, turn: 1}, {scale: 0.5, turn: -7}];

/** The step the postmark hits the paper on, and when: where the sound goes. */
export const HIT_STEP = 1 + TAG_IN.length + TAG_WAIT + 1;
export const HIT_SECONDS = HIT_STEP / ALERT_STEPS_PER_SECOND;
/** The shortest alert: the entrance, the wait, the slam, one held step, the exit and the two empty steps. */
export const TAG_ALERT_MIN_SECONDS = (TAG_IN.length + TAG_WAIT + SLAM.length + 1 + TAG_OUT.length + 2) / ALERT_STEPS_PER_SECOND;

export const alertStepAt = (frame: number, durationInFrames: number, durationSeconds: number) => {
  const wrapped = ((frame % durationInFrames) + durationInFrames) % durationInFrames;
  return Math.floor(wrapped * alertSteps(durationSeconds) / durationInFrames);
};

/** The pose at a step of `steps`, or null while the alert is hidden. */
export const alertPoseAt = (step: number, steps: number): AlertPose | null => {
  if (step <= 0 || step >= steps - 1) return null;
  const out = step - (steps - 1 - TAG_OUT.length);
  if (out >= 0) return {tag: TAG_OUT[out]!, mark: STAMPED};
  if (step <= TAG_IN.length) return {tag: TAG_IN[step - 1]!, mark: null};
  const slam = step - 1 - TAG_IN.length - TAG_WAIT;
  return slam < 0 ? {tag: REST, mark: null} : SLAM[slam] ?? {tag: REST, mark: STAMPED};
};

type Edges = {left: number; top: number; right: number; bottom: number};
/** How far a drawing with these edges, in px from the eyelet, reaches from it at the widest of all the poses. */
export const alertReach = ({left, top, right, bottom}: Edges): Edges => {
  const corners = [...TAG_IN, ...SLAM.map(({tag}) => tag), ...TAG_OUT].flatMap(({scale, turn}) => {
    const a = turn * Math.PI / 180, cos = Math.cos(a) * scale, sin = Math.sin(a) * scale;
    return [[-left, -top], [right, -top], [right, bottom], [-left, bottom]].map(([x, y]) => [x! * cos - y! * sin, x! * sin + y! * cos] as const);
  });
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  return {left: -Math.min(...xs), top: -Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys)};
};
