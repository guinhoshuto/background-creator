/**
 * The chat: a cream back cover with a rainbow in two opposite corners, its record behind it and a flower on the corner under the
 * text. SVG text in px from the box's corner; the caller writes the messages in `chatText` (geometry-chat.ts).
 */
import {CHAT_CORNER, CHAT_LINE, CHAT_SHADOW, chatArcs, chatFlower, chatOutline, chatRecord, type ChatProps, type CornerArcs} from './geometry-chat';
import {isFlat} from './geometry';
import {colorOf, inkOf, keepArt, newId, path} from './ink';
import {flowerAngle, recordAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, WARM, type Scheme} from './palette';
import {box, flower, flowerAt, flowingArcs, record, recordAt} from './parts';
import {contourLight, contourLightAt} from './sleeve';

const cover = keepArt('chat', (scheme: Scheme, width: number, height: number, flat: boolean) => {
  const id = newId(), edge = chatOutline({width, height});
  return {
    open: `${box({x: 0, y: 0, width, height}, colorOf(scheme, CREAM), scheme, {radius: CHAT_CORNER, line: CHAT_LINE, shadow: flat ? null : CHAT_SHADOW})}`
      + `<clipPath id="${id}"><path d="${edge}"/></clipPath><g clip-path="url(#${id})">`,
    close: `</g>${path(edge, 'none', inkOf(scheme), CHAT_LINE)}`,
    light: contourLight(scheme, edge, CHAT_LINE),
  };
});
const arcsOf = (scheme: Scheme, {x, y, sx, sy, radius, band, colors, line}: CornerArcs, clock: Clock) =>
  `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${flowingArcs(scheme, {x: 0, y: 0, radius, band, colors, line}, clock)}</g>`;

/** The back cover alone, its shadow included unless `flat`. */
export const backCoverAt = ({scheme, width, height, flat = false}: {scheme: Scheme; width: number; height: number; flat?: boolean}, clock: Clock) => {
  const {open, close, light} = cover(scheme, width, height, flat);
  return open + chatArcs({width, height}).map((arcs) => arcsOf(scheme, arcs, clock)).join('') + close + contourLightAt(light, clock);
};

/** The flower at rest, as on the approved scene, in degrees. */
export const CHAT_FLOWER_TILT = 12;
/** The whole chat at a frame: the record under the cover and its shadow, the flower over them. */
export const chatAt = (props: ChatProps & {scheme: Scheme}, clock: Clock) => {
  const {scheme, width, height} = props, disc = chatRecord(props), bloom = chatFlower(props);
  return (disc ? recordAt(record(scheme, disc.radius, MAIN, WARM), disc.x, disc.y, recordAngle(clock)) : '')
    + backCoverAt({scheme, width, height, flat: isFlat(props)}, clock)
    + (bloom ? flowerAt(flower(scheme, {radius: bloom.radius, colors: [COOL, CREAM, WARM, MAIN]}), bloom.x, bloom.y, CHAT_FLOWER_TILT + flowerAngle(clock)) : '');
};
