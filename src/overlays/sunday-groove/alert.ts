/**
 * The alert: a square sleeve pops in, its record rolls out from behind it, and the banner slides out from behind the record;
 * they leave in the opposite order. SVG text in px from the box's corner; the text goes in `alertGeometry(...).text`.
 */
import {alertGeometry} from './geometry-block';
import {boxPath, colorOf, group, keepArt, newId, path, tidy} from './ink';
import {alertAt as poseAt, type AlertPose, type Clock} from './motion';
import {COOL, CREAM, MAIN, TONE_TINT, WARM, type Scheme, type Tint, type Tone} from './palette';
import {box, boxOutline, record, recordAt, squareSleeve, squareSleeveAt} from './parts';
import {contourLight, contourLightAt} from './sleeve';

/** The sleeve and the record (label, accent) that go with a banner of each tone, never in the banner's colour. */
export const ALERT_LOOK: Readonly<Record<Tone, {sleeve: Tone; record: readonly [Tint, Tint]}>> = {
  main: {sleeve: 'cool', record: [WARM, MAIN]}, cool: {sleeve: 'warm', record: [CREAM, MAIN]}, warm: {sleeve: 'main', record: [COOL, WARM]},
};
export type AlertProps = {scheme: Scheme; tone: Tone; width: number; height: number};

const bannerArt = keepArt('banner', (scheme: Scheme, tone: Tone, width: number, height: number) => {
  const {banner, rim} = alertGeometry({width, height});
  const area = {x: banner.x + rim.inset, y: banner.y + rim.inset, width: banner.width - 2 * rim.inset, height: banner.height - 2 * rim.inset};
  return {
    id: newId(),
    body: box(banner, colorOf(scheme, TONE_TINT[tone]), scheme, {radius: banner.radius, line: banner.line})
      + path(boxOutline(area, banner.radius - rim.inset + banner.line / 2, rim.width), 'none', colorOf(scheme, CREAM), rim.width),
    light: contourLight(scheme, boxOutline(banner, banner.radius, banner.line), banner.line),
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
    const {id, body, light} = bannerArt(scheme, tone, width, height);
    // Everything left of the record's middle is behind it, so the cut never shows.
    s += `<clipPath id="${id}"><path d="${boxPath(tidy(x), -height, 2 * width, 3 * height)}"/></clipPath>`
      + `<g clip-path="url(#${id})"><g transform="translate(${tidy(shift)} 0)">${body}${contourLightAt(light, clock)}</g></g>`;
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
