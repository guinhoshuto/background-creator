// The bottle cap: a crimped rim round a cream disc, which holds the text.
import {
  BLUE, CREAM, GREEN, ORANGE, RED,
  ballTone, circle, circlePath, clip, halftone, keepArt, outline, path, smooth, type Tone,
} from './ink';
import {CAP_TEETH, capCandy, capGeometry, capOutline, isFlat, type BlockArt, type BlockTone} from './layout-block';
import {flatShadow, runningLine} from './parts';
import {placeCentred} from './products';

export type CapTone = Exclude<BlockTone, 'cream'>;
/** The rim, and the candy, which never takes the rim's color. */
const TONES = {red: {rim: RED, candy: GREEN}, green: {rim: GREEN, candy: RED}, orange: {rim: ORANGE, candy: GREEN}} as const;

/** The disc's shade: a crescent between the corners of the text's square and the rim. */
const crescent = (center: number, radius: number): Tone => (x, y) => {
  const dx = x - center, dy = y - center, far = Math.hypot(dx, dy) / radius;
  return far < 0.885 ? 0 : 0.85 * smooth(0.86, 1.02, far) * smooth(-0.1, 0.8, (dx + dy) / (far * radius * Math.SQRT2));
};

/** `loose`: with its candy. Without bleed it has no shadow. */
export const capArt = keepArt('cap', (width: number, bleed: number, tone: CapTone, loose: boolean): BlockArt => {
  const {small, line, center, toothHeight, rim, disc} = capGeometry({width});
  const color = TONES[tone], d = capOutline({width}), candy = capCandy({width});
  // One short pleat in the valley between two teeth.
  const pleats = Array.from({length: CAP_TEETH}, (_, i) => {
    const angle = ((i + 0.5) / CAP_TEETH) * 2 * Math.PI, x = Math.cos(angle), y = Math.sin(angle), from = rim * 0.9, to = rim - toothHeight * 0.6;
    return `M${center + x * from} ${center + y * from}L${center + x * to} ${center + y * to}`;
  }).join('');
  return {
    still: (isFlat({bleed}) ? '' : flatShadow(d, small ? 6 : 9)) + path(d, color.rim)
      + clip(d, halftone(color.rim, ballTone(center, center, rim, 0.85), 0, 0, width, width)) + circle(center, center, disc, CREAM)
      + path(d, 'none', BLUE, line) + path(pleats, 'none', BLUE, small ? 2.5 : 3.5)
      + (small ? '' : clip(circlePath(center, center, disc), halftone(CREAM, crescent(center, disc), center - disc, center - disc, 2 * disc, 2 * disc)))
      + circle(center, center, disc, 'none', outline(BLUE, small ? 4 : 5))
      + path(`M${center - rim * 0.79} ${center - rim * 0.36}A${rim * 0.87} ${rim * 0.87} 0 0 1 ${center - rim * 0.42} ${center - rim * 0.76}`, 'none', CREAM, small ? 4 : 6),
    line: runningLine(d, line),
    seal: null,
    loose: loose && !small ? placeCentred('candy', candy.x, candy.y, candy.scale, candy.angle, 5, {fill: color.candy}) : '',
  };
});
