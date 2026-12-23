/** The round box: a record whose cream label is big enough for the text, a ring of the tone's colour round it, and a flower on its rim, or, plain, a light that runs on the ring. SVG text in px from the box's corner. */
import {labelFlower, labelGeometry, labelRing, ringPath, type BlockProps} from './geometry-block';
import {flowerSticker} from './geometry-frame';
import {circle, colorOf, group, inkOf, keepArt, mix, outline} from './ink';
import {flowerAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, TONE_TINT, WARM, type Scheme, type Tone} from './palette';
import {flower, flowerAt, recordBody, runningLight, runningLightAt} from './parts';

/** The light on the ring, as on the round camera's: half as wide, in the ring's colour, most of the way to white. */
export const RING_LIGHT = {width: 0.5, white: 0.6} as const;
const disc = keepArt('label', (scheme: Scheme, tone: Tone, width: number) => {
  const {center, radius, label, line} = labelGeometry({width}), ring = labelRing({width}), tint = colorOf(scheme, TONE_TINT[tone]);
  return {
    body: group(center, center, 0, 1, recordBody(scheme, radius, label + line / 2 + ring.width, line)
      + circle(0, 0, ring.radius, 'none', outline(tint, ring.width)) + circle(0, 0, label, colorOf(scheme, CREAM), outline(inkOf(scheme), line))),
    light: runningLight(ringPath({width}), ring.width * RING_LIGHT.width, mix(tint, '#FFFFFF', RING_LIGHT.white)),
  };
});
/** The outer ring of the flower, by tone. */
const FLOWER = {main: [MAIN, CREAM, WARM, COOL], cool: [COOL, CREAM, WARM, MAIN], warm: [WARM, CREAM, MAIN, COOL]} as const;
export const labelAt = (props: BlockProps & {scheme: Scheme; tone: Tone}, clock: Clock) => {
  const {scheme, tone, width} = props, {body, light} = disc(scheme, tone, width), spot = labelFlower(props);
  return body + (spot
    ? flowerAt(flower(scheme, {radius: spot.radius, sticker: flowerSticker(spot.radius), colors: FLOWER[tone]}), spot.x, spot.y, flowerAngle(clock))
    : runningLightAt(light, clock));
};
