/** The card: cream paper with a rainbow in two opposite corners and a flower on a third. SVG text in px from the box's corner. */
import {isFlat} from './geometry';
import {CARD_CORNER, cardFlower, cardGeometry, type BlockProps} from './geometry-block';
import {flowerSticker} from './geometry-frame';
import {colorOf, inkOf, keepArt, newId, path} from './ink';
import {flowerAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, WARM, type Scheme, type Tint, type Tone} from './palette';
import {box, boxInside, boxShadow, flower, flowerAt, flowingArcs} from './parts';

/** Bands of the big and the small rainbow, in shares of the radius. The big one's outer band is the tone's own colour. */
export const CARD_BANDS = {big: 0.2133, small: 0.2826} as const;
const BIG: Readonly<Record<Tone, readonly Tint[]>> = {main: [MAIN, WARM, COOL, CREAM], cool: [COOL, WARM, MAIN, CREAM], warm: [WARM, MAIN, COOL, CREAM]};
/** How many bands of the big rainbow make a set. */
export const CARD_COLORS = BIG.main.length;
const SMALL: Readonly<Record<Tone, readonly Tint[]>> = {main: [COOL, WARM, MAIN], cool: [MAIN, WARM, COOL], warm: [COOL, MAIN, WARM]};

const paper = keepArt('card', (scheme: Scheme, width: number, height: number, flat: boolean) => {
  const area = {x: 0, y: 0, width, height}, {line} = cardGeometry(area), id = newId(), edge = boxInside(area, CARD_CORNER, line);
  return {
    open: `${box(area, colorOf(scheme, CREAM), scheme, {radius: CARD_CORNER, line, shadow: flat ? null : boxShadow(height)})}`
      + `<clipPath id="${id}"><path d="${edge}"/></clipPath><g clip-path="url(#${id})">`,
    close: `</g>${path(edge, 'none', inkOf(scheme), line)}`,
  };
});
export const cardAt = (props: BlockProps & {scheme: Scheme; tone: Tone}, clock: Clock) => {
  const {scheme, tone, width, height} = props, {big, small} = cardGeometry(props), spot = cardFlower(props);
  const {open, close} = paper(scheme, width, height, isFlat(props));
  return open + flowingArcs(scheme, {...big, band: big.radius * CARD_BANDS.big, colors: BIG[tone]}, clock)
    + flowingArcs(scheme, {...small, band: small.radius * CARD_BANDS.small, colors: SMALL[tone]}, clock) + close
    + (spot ? flowerAt(flower(scheme, {radius: spot.radius, sticker: flowerSticker(spot.radius), colors: [WARM, CREAM, MAIN, COOL]}), spot.x, spot.y, flowerAngle(clock)) : '');
};
