/**
 * The alert: a square sleeve pops in, its record rolls out from behind it, and the banner slides out from behind the record;
 * they leave in the opposite order. SVG text in px from the box's corner; the text goes in `alertGeometry(...).text`.
 */
import {alertGeometry, alertThread} from './geometry-block';
import {boxPath, colorOf, group, keepArt, newId, path, tidy} from './ink';
import {alertAt as poseAt, type AlertPose, type Clock} from './motion';
import {COOL, CREAM, MAIN, TONE_TINT, WARM, type Scheme, type Tint, type Tone} from './palette';
import {box, record, recordAt, runningLight, runningLightAt, squareSleeve, squareSleeveAt} from './parts';

/** The sleeve and the record (label, accent) that go with a banner of each tone, never in the banner's colour. */
export const ALERT_LOOK: Readonly<Record<Tone, {sleeve: Tone; record: readonly [Tint, Tint]}>> = {
  main: {sleeve: 'cool', record: [WARM, MAIN]}, cool: {sleeve: 'warm', record: [CREAM, MAIN]}, warm: {sleeve: 'main', record: [COOL, WARM]},
};
/** The light on the cream thread: white and as wide as it, as approved. A colour or a wider streak would make a dashed line of it. */
export const THREAD_LIGHT = '#FFFFFF';
export type AlertProps = {scheme: Scheme; tone: Tone; width: number; height: number};

const bannerArt = keepArt('banner', (scheme: Scheme, tone: Tone, width: number, height: number) => {
  const {banner, rim} = alertGeometry({width, height}), thread = alertThread({width, height}), id = newId();
  return {
    // Everything left of the record's middle is behind it, so the cut never shows. The cut moves with the group it is on, never in
    // the clip itself: two alerts of one page at two poses have the same id, and the page keeps one clip for both.
    clip: `<clipPath id="${id}"><path d="${boxPath(0, -height, 2 * width, 3 * height)}"/></clipPath>`, id,
    body: box(banner, colorOf(scheme, TONE_TINT[tone]), scheme, {radius: banner.radius, line: banner.line})
      + path(thread, 'none', colorOf(scheme, CREAM), rim.width),
    light: runningLight(thread, rim.width, THREAD_LIGHT),
  };
});
/** The middle of the record, and how far the whole banner is moved left, at a pose. Closed, it ends behind the record. */
export const alertSlide = ({width, height}: {width: number; height: number}, pose: Pick<AlertPose, 'record' | 'banner'>) => {
  const {record: disc, banner} = alertGeometry({width, height}), end = banner.x + banner.width;
  const x = disc.from + (disc.to - disc.from) * pose.record;
  return {x, shift: (x + banner.closed - end) * (1 - pose.banner)};
};

/** The alert at a pose; `clock` moves the sleeve's art and the light. A widget may pose it by its own event. */
export const alertPosed = ({scheme, tone, width, height}: AlertProps, pose: AlertPose, clock: Clock) => {
  if (pose.sleeve <= 0) return '';
  const {sleeve, record: disc} = alertGeometry({width, height}), look = ALERT_LOOK[tone], {x, shift} = alertSlide({width, height}, pose);
  let s = '';
  if (pose.banner > 0) {
    const {clip, id, body, light} = bannerArt(scheme, tone, width, height);
    s += `${clip}<g transform="translate(${tidy(x)} 0)" clip-path="url(#${id})"><g transform="translate(${tidy(shift - x)} 0)">${body}${runningLightAt(light, clock)}</g></g>`;
  }
  // On the way out the sleeve shrinks before the record is all the way in: the record shrinks with it, always behind it.
  if (pose.record > 0) s += group(tidy(x), disc.y, 0, tidy(Math.min(1, pose.sleeve)), recordAt(record(scheme, disc.radius, ...look.record), 0, 0, pose.recordAngle));
  return s + group(sleeve.x, sleeve.y, tidy(pose.tilt), tidy(pose.sleeve),
    group(-sleeve.side / 2, -sleeve.side / 2, 0, 1, squareSleeveAt(squareSleeve(scheme, look.sleeve, sleeve.side, true), clock)));
};
/** The alert of a file, which plays it once: nothing on the first and the last eighth of a second. */
export const alertAt = (props: AlertProps, clock: Clock) => {
  const pose = poseAt(clock);
  return pose ? alertPosed(props, pose, clock) : '';
};
