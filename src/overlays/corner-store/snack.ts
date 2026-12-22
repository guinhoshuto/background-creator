// The sealed snack pack: crimped ends, a checkered band, a cream label for the text and a star seal that turns.
import {
  BLUE, CREAM, GREEN, ORANGE, RED, YELLOW,
  checker, clip, halftone, keepArt, path, roundRectPath, smooth,
} from './ink';
import {isFlat, packGeometry, packOutline, packSeal, packTeeth, type BlockArt, type BlockTone} from './layout-block';
import {flatShadow, runningLine, seal} from './parts';
import {bolt} from './products';

export type PackTone = Exclude<BlockTone, 'cream'>;
const BODY = {red: RED, green: GREEN, orange: ORANGE} as const;

/** `loose`: with its seal. Without bleed it has no shadow. */
export const packArt = keepArt('pack', (width: number, height: number, bleed: number, tone: PackTone, loose: boolean): BlockArt => {
  const {panel, text} = packGeometry({width, height});
  const body = BODY[tone];
  const d = packOutline({width, height}), label = roundRectPath(panel.x, panel.y, panel.width, panel.height, 14);
  const teeth = packTeeth(width), tooth = (width - 6) / teeth;
  const crimps = (y: number) => Array.from({length: teeth - 1}, (_, i) => path(`M${3 + (i + 1) * tooth} ${y}v14`, 'none', BLUE, 3)).join('');
  const right = text.x + text.width, bottom = text.y + text.height;
  // The seal covers the band's last 60 px.
  const band = Math.floor((panel.width - 32 - (loose ? 60 : 0)) / 18) * 18;
  return {
    still: (isFlat({bleed}) ? '' : flatShadow(d)) + path(d, body)
      + clip(d, halftone(body, (x, y) => Math.max(smooth(width - 64, width, x), 0.85 * smooth(60, 34, y)), 0, 0, width, height))
      + path(label, CREAM) + path(d, 'none', BLUE, 6)
      + crimps(15) + crimps(height - 29) + path(`M4 36H${width - 4}M4 ${height - 36}H${width - 4}`, 'none', BLUE, 4)
      + checker(panel.x + 16, 46, band, 18, 9, CREAM, BLUE)
      + clip(label, halftone(CREAM, (x, y) => (x > right + 4 || y > bottom + 4
        ? Math.max(0.9 * smooth(right, panel.x + panel.width, x), 0.8 * smooth(bottom, panel.y + panel.height, y)) : 0), panel.x, panel.y, panel.width, panel.height))
      + path(label, 'none', BLUE, 5)
      + path(`M17 ${panel.y + 8}q-3 ${(height - panel.y) * 0.2} -2 ${(height - panel.y) * 0.36}`, 'none', CREAM, 6),
    line: runningLine(d, 6),
    seal: loose ? seal({...packSeal({width}), fill: YELLOW, icon: bolt(19, 3.5, RED), tilt: 10}) : null,
    loose: '',
  };
});
