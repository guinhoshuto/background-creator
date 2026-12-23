// The chat's drawing: a cash register with a slot, and the receipt that comes out of it. Its measures
// are in layout-chat.ts; here they get ink. In px from the box's corner.
import {
  BLUE, BLUE_DARK, CREAM, GREEN, RED, RED_LIGHT, boxPath, clip, halftone, keepArt, linearTone, path, roundRectPath, smooth,
} from './ink';
import {chatOrnaments, receiptGeometry, registerOutline} from './layout-chat';
import {blinkAt, nudgeAt, type Clock} from './motion';
import {
  BARCODE_SEED, barcode, flatShadow, light, lightAt, runningLine, runningLineAt, slottedPaper, slottedPaperAt, tornEdge,
} from './parts';
import {placeCentred} from './products';

/** How far the sheet and its contour go on inside the slot at rest: past the 14 px of a feed, so no gap opens behind the lip. */
const PAPER_TUCK = 20;
/** The flat shadow of the paper. */
const PAPER_SHADOW = [9, 7] as const;
/** Width of a torn tooth, before rounding to whole teeth. */
const TOOTH = 17.3;

const receiptArt = keepArt('receipt', (width: number, height: number, ornaments: boolean, grid: boolean) => {
  const {registerHeight, paper, code, ruleTop, text} = receiptGeometry({width, height});
  const register = registerOutline({width, height});
  const left = paper.x, right = paper.x + paper.width, textRight = text.x + text.width;
  const torn = tornEdge(Math.round(paper.width / TOOTH), -paper.width, paper.tearDepth);
  // The slot's shade ends 4 px over the text area; the shade of the right edge starts there and 4 px beside it.
  const shadeEnd = text.y - 4;
  const screen = (tone: (x: number, y: number) => number) =>
    halftone(CREAM, tone, left, paper.top - 2, paper.width, height - paper.top);
  const {orange, candy} = chatOrnaments({width, height});
  return {
    register: flatShadow(register) + path(register, RED)
      + clip(register, halftone(RED, linearTone(width * 0.5, 14, width + 10, registerHeight + 8), -6, 0, width + 12, registerHeight + 4))
      + path(register, 'none', BLUE, 6),
    line: runningLine(register, 6),
    face: path(`M14 11.5h${Math.min(120, width * 0.3)}`, 'none', RED_LIGHT, 4),
    lights: {yellow: light(width - 24, 12.5, 3.6, 'yellow', 2.4), green: light(width - 10, 12.5, 3.6, 'green', 2.4)},
    slot: path(roundRectPath(4, 19, width - 8, registerHeight > 58 ? 25 : 23, 11), BLUE_DARK, BLUE, 5),
    paper: slottedPaper({
      paper: `M${left} ${paper.top - PAPER_TUCK}h${paper.width}V${paper.tearTop}${torn}z`,
      contour: `M${right} ${paper.top - PAPER_TUCK}V${paper.tearTop}${torn}V${paper.top - PAPER_TUCK}`,
      contourWidth: 5,
      slot: boxPath(-20, paper.top, width + 60, height + 30),
      shadowSlot: boxPath(-20, paper.top + PAPER_SHADOW[1], width + 60, height + 30),
      shadow: PAPER_SHADOW,
      print: screen((x, y) => (y >= shadeEnd && x > textRight + 4 ? 0.9 * smooth(textRight, right, x) : 0))
        + path(`M${text.x} ${ruleTop}H${textRight}`, 'none', BLUE, 3, 'stroke-dasharray="3 9"')
        + barcode(width / 2 - code.width / 2, code.top, code.width, code.height, BLUE_DARK, BARCODE_SEED.receipt),
      shade: screen((_, y) => (y < shadeEnd ? 1 - smooth(paper.top + 2, shadeEnd, y) : 0)),
    }),
    lip: path(`M${left - 3} ${paper.top}H${right + 3}`, 'none', BLUE_DARK, 5),
    ornaments: ornaments
      ? placeCentred('orange', orange.x, orange.y, orange.scale, 8, 5)
        + (grid ? '' : placeCentred('candy', candy.x, candy.y, candy.scale, -6, 5, {fill: GREEN}, null))
      : '',
  };
});

export type ReceiptOptions = {width: number; height: number; ornaments: boolean; grid: boolean};
/**
 * The receipt at a frame. The paper, with its print and torn edge, comes out of the slot and goes back;
 * the slot's shade on it, the register, the orange and the candy stay. One light is on while the other is off.
 */
export const receiptAt = ({width, height, ornaments, grid}: ReceiptOptions, clock: Clock) => {
  const art = receiptArt(width, height, ornaments, grid), paper = slottedPaperAt(art.paper, nudgeAt(clock));
  return art.register + runningLineAt(art.line, clock) + art.face
    + lightAt(art.lights.yellow, blinkAt(clock, -0.25)) + lightAt(art.lights.green, blinkAt(clock, 0.25))
    + art.slot + paper.under + paper.over + art.lip + art.ornaments;
};
