/** The round box: a record whose cream label is big enough for the text, a ring of the tone's colour round it, and a flower on its rim. SVG text in px from the box's corner. */
import {labelFlower, labelGeometry, type BlockProps} from './geometry-block';
import {circle, circlePath, colorOf, group, inkOf, keepArt, outline} from './ink';
import {flowerAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, TONE_TINT, WARM, type Scheme, type Tone} from './palette';
import {flower, flowerAt, recordBody} from './parts';
import {contourLight, contourLightAt} from './sleeve';

/** The ring's width, in shares of the record's radius. */
export const RING = 0.05;
const disc = keepArt('label', (scheme: Scheme, tone: Tone, width: number) => {
  const {center, radius, label, line} = labelGeometry({width}), ring = Math.max(5, center * RING);
  return {
    body: group(center, center, 0, 1, recordBody(scheme, radius, label + line / 2 + ring, line)
      + circle(0, 0, label + (line + ring) / 2, 'none', outline(colorOf(scheme, TONE_TINT[tone]), ring)) + circle(0, 0, label, colorOf(scheme, CREAM), outline(inkOf(scheme), line))),
    light: contourLight(scheme, circlePath(center, center, label), line),
  };
});
/** The outer ring of the flower, by tone. */
const FLOWER = {main: [MAIN, CREAM, WARM, COOL], cool: [COOL, CREAM, WARM, MAIN], warm: [WARM, CREAM, MAIN, COOL]} as const;
export const labelAt = (props: BlockProps & {scheme: Scheme; tone: Tone}, clock: Clock) => {
  const {scheme, tone, width} = props, {body, light} = disc(scheme, tone, width), spot = labelFlower(props);
  return body + contourLightAt(light, clock)
    + (spot ? flowerAt(flower(scheme, {radius: spot.radius, colors: FLOWER[tone]}), spot.x, spot.y, flowerAngle(clock)) : '');
};
