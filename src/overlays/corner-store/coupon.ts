// The coupon: notched ends, a perforation, a star seal that turns and, on the wide ones, a bar code.
import {
  BLUE, BLUE_DARK, CREAM, GREEN, RED, YELLOW,
  clip, group, halftone, keepArt, linearTone, path, smooth,
} from './ink';
import {couponCandy, couponGeometry, couponOutline, isFlat, type BlockArt, type BlockTone} from './layout-block';
import {BARCODE_SEED, barcode, flatShadow, runningLine, seal, sealIcons} from './parts';
import {placeCentred} from './products';

export type CouponTone = Exclude<BlockTone, 'orange'>;
/** Paper, print on it, seal and its icon, and the candy, which never takes the paper's color. */
const TONES = {
  red: {paper: RED, print: CREAM, seal: YELLOW, icon: sealIcons.heart, candy: GREEN},
  green: {paper: GREEN, print: CREAM, seal: YELLOW, icon: sealIcons.star, candy: RED},
  cream: {paper: CREAM, print: BLUE_DARK, seal: RED, icon: sealIcons.coin, candy: GREEN},
} as const;

/** `loose`: with its candy; `grid`: the stream layout's version. Without bleed it has no shadow. */
export const couponArt = keepArt('coupon', (width: number, height: number, bleed: number, tone: CouponTone, loose: boolean, grid: boolean): BlockArt => {
  const {small, big, line, notch, sealRadius, sealX, perforationX, codeX, text} = couponGeometry({width, height, bleed});
  const color = TONES[tone];
  const d = couponOutline({width, height}, line / 2, notch);
  const textEnd = text.x + text.width, end = width - textEnd;
  const shade = linearTone(textEnd, height * 0.1, width, height * 0.9, 0.95);
  const dots = halftone(color.paper, (x, y) => (x > textEnd + 4 ? shade(x, y) * smooth(textEnd, textEnd + end * 0.6, x) : 0), textEnd, 0, end, height);
  const candy = couponCandy({width, height}, big, grid);
  return {
    still: (isFlat({bleed}) ? '' : flatShadow(d, small ? 6 : 8)) + path(d, color.paper) + clip(d, dots) + path(d, 'none', BLUE, line)
      + (small ? '' : path(couponOutline({width, height}, 9, notch + 5), 'none', color.print, 2.5, 'opacity=".75"'))
      + path(`M${perforationX} ${small ? 13 : 17}V${height - (small ? 12 : 16)}`, 'none', color.print, small ? 4 : 5, `stroke-dasharray="${small ? '2 8' : '2 11'}"`)
      + (codeX === null ? '' : path(`M${codeX} 17V${height - 16}`, 'none', color.print, 5, 'stroke-dasharray="2 11"')
        + group(codeX + 16 + height * 0.4, height * 0.2, 90, 1, barcode(0, 0, height * 0.6, height * 0.4, color.print, BARCODE_SEED.coupon))),
    line: runningLine(d, line),
    seal: seal({
      x: sealX, y: height / 2, radius: sealRadius, fill: color.seal, icon: small ? '' : color.icon(sealRadius),
      tilt: -8, contour: small ? 4 : 5, shadow: null,
    }),
    loose: loose && !small ? placeCentred('candy', candy.x, candy.y, candy.scale, candy.angle, 5, {fill: color.candy}) : '',
  };
});
