// This module and horizon.ts are also bundled by the widgets. Only geometry enters the SVG.
import {CAMERA, CHAT, LIVE} from './type';

export const ink = '#302F28', sand = '#CBC6B3', paper = '#E9E4D1', bone = '#F1ECD8', dust = '#B6AF95';
export const rust = '#B44122', fresh = '#EB724E';
// The outer keyline and offset paper edge let the backing show through at 209/255.
export const edgeInk = ink + 'D1';
export const period = 12;
export const q = (n: number) => +n.toFixed(3);
export const times = (n: number, fn: (i: number) => string) => Array.from({length: n}, (_, i) => fn(i)).join('');
export const rect = (x: number, y: number, w: number, h: number, c: string, opacity = 1) =>
  `<rect x="${q(x)}" y="${q(y)}" width="${q(w)}" height="${q(h)}" fill="${c}" opacity="${opacity}"/>`;
export const line = (d: string, color: string, width: number, opacity = 1) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`;
export const fill = (d: string, c: string) => `<path d="${d}" fill="${c}"/>`;
/** A word drawn as outlines says what it reads: the check of the pack's name (tests/helpers/pack-name.ts) reads it here. */
const word = (reads: string, d: string, c: string) => `<path data-text="${reads}" d="${d}" fill="${c}"/>`;
export const at = (x: number, y: number, body: string, scale = 1) =>
  `<g transform="translate(${q(x)} ${q(y)}) scale(${scale})">${body}</g>`;
export const circle = (x: number, y: number, r: number, c: string, weight = 0, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${q(r)}" fill="${weight ? 'none' : c}" stroke="${weight ? c : 'none'}" stroke-width="${weight}" opacity="${opacity}"/>`;

// A seven-station screen with one weighty register. Keep the smallest printed dot
// at least 3.4 px across in a 64 px strip. Seals use simpler forms on a 24 px grid.
const pill = (x: number, y: number, w: number, h: number, c: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${c}"/>`;
const screen = (c: string, sample: (x: number, y: number) => number) =>
  times(7, j => times(7, i => {
    const x = i - 3, y = j - 3, r = sample(x, y);
    return r > 0 ? circle(x * 8, y * 8, Math.max(1.7, r), c) : '';
  }));

// Print the ridge on the same pitch as the event dots. Keep the disc clear of the crest at chat size.
const crest = [4, 5, 4, 3, 2, 2, 3];
const radii = [3.5, 3, 2.5, 2.1, 1.8];
export const mark = (c = paper) => circle(11, -15, 12, c)
  + crest.map((height, i) => times(height, j =>
    circle((i - 3) * 8, 24 - j * 8, radii[height - 1 - j]!, c))).join('');

export const events = ['follower', 'subscriber', 'tip', 'cheer', 'raid', 'gift'] as const;
export type EventKind = typeof events[number];

// One additional slot fills per month. The precise count remains in the text above twelve.
export const emblem = (kind: EventKind, c = ink, months = 0) => {
  switch (kind) {
    case 'follower': return screen(c, (x, y) => x + y < -1 ? 2.9 + (x + y) * 0.2 : 0)
      + `<g transform="rotate(45)">${pill(-5.5, -20, 11, 40, c)}</g>` + circle(17, 17, 8, c);
    case 'subscriber': return times(12, i => {
      const x = -22.5 + i % 6 * 9, y = i < 6 ? -13 : 13;
      return i < months ? pill(q(x - 3.1), y - 13, 6.2, 22, c) : circle(x, y - 2, 2.4, c);
    }) + pill(-26, 24, 52, 3, c);
    case 'tip': return screen(c, (x, y) => y >= 0 && Math.abs(x) <= 3 - y ? 3.6 - (3 - y) * 0.58 : 0)
      + pill(-27, -25, 54, 11, c) + pill(-19, -10, 38, 4, c);
    case 'cheer': return [9, 23, 36, 53, 20, 32, 12].map((h, i) => pill(i * 8 - 27, -h / 2, 6, h, c)).join('')
      + circle(-24, -14, 2.2, c) + circle(24, 15, 2.2, c);
    case 'raid': return screen(c, (x, y) => x + Math.abs(y) <= 2 ? 3.7 - Math.abs(x - 2 + Math.abs(y)) * 0.48 : 0)
      + pill(21, -26, 7, 19, c) + pill(21, 7, 7, 19, c);
    case 'gift': return times(4, i => `<g transform="rotate(${i * 90})">${pill(-5, -27, 10, 17, c)
      + circle(13, -13, 3.3, c) + circle(21, -21, 2.2, c)}</g>`) + rect(-5, -5, 10, 10, c);
  }
};

export const roles = ['broadcaster', 'moderator', 'vip', 'subscriber'] as const;
export const seal = (role: typeof roles[number]) => {
  const c = 'currentColor';
  switch (role) {
    case 'broadcaster': return circle(5, 6, 3, c) + circle(5, 17, 3, c) + circle(13, 17, 3, c) + circle(16, 6, 5, c);
    case 'moderator': return line('M2 4H22M4 10H20', c, 2.7) + circle(12, 18, 4, c);
    case 'vip': return circle(12, 4, 2.4, c) + circle(12, 20, 2.4, c)
      + circle(4, 12, 2.4, c) + circle(20, 12, 2.4, c) + circle(12, 12, 4.5, c);
    case 'subscriber': return line('M4 4V20M9 4V20M14 4V20M20 4V20', c, 2.7);
  }
};


export const hatch = (c: string, n = 7) => times(n, i => at(i * 8, 0, line('M0 15L15 0', c, 2)));
export const ledger = (w: number, h: number, shade = 4, color = paper) =>
  (shade ? rect(shade, shade, w, h, edgeInk) : '') + rect(0, 0, w, h, ink) + rect(2, 2, w - 4, h - 4, color);

/** Unit travel goes there and back once, only along the registration line. */
export const travel = (phase: number) => (1 - Math.cos(2 * Math.PI * phase)) / 2;
export const index = (x: number, y: number, w: number, phase: number, color: string, ornament: boolean) => {
  const count = Math.floor(w / 20);
  return rect(x, y, w, 1, color, 0.42)
    + (ornament ? times(count, i => rect(x + i * 20, y - 3, i % 5 ? 1 : 2, i % 5 ? 4 : 7, color, 0.58)) : '')
    + rect(x + (w - 10) * travel(phase), y - 3, 10, 7, color);
};

export const chat = (w: number, h: number, phase: number, ornament: boolean, caption = true, shade = 4) =>
  ledger(w, h, shade) + rect(0, 0, w, 78, ink) + rect(0, 83, w, 2, ink)
  + (ornament ? at(42, 39, mark(), 0.77) + at(w - 94, 32, hatch(dust)) : '')
  + (caption && ornament ? at(86, 53, word('Chat', CHAT, paper)) : '')
  + index(18, h - 11, w - 36, phase, ink, ornament);

const compass = (r: number, phase: number, ornament: boolean) => {
  const angle = Math.PI * 2 * phase;
  return (ornament ? times(36, i => `<g transform="rotate(${10 * i})">${rect(-1, -r - 7, 2, i % 3 ? 4 : 8, ink, 0.78)}</g>`) : '')
    + circle(q(r * Math.sin(angle)), q(-r * Math.cos(angle)), 4, ink);
};

export const block = (w: number, h: number, phase: number, ornament: boolean, round: boolean, shade = 4) => {
  if (round) return at(w / 2, h / 2, circle(0, 0, w / 2, ink) + circle(0, 0, w / 2 - 3, paper)
    + compass(w / 2 - 13, phase, ornament));
  return ledger(w, h, shade) + index(18, h - 10, w - 36, phase, ink, ornament)
    + (ornament ? rect(2, 2, 7, h - 4, ink) + at(42, h >= 360 ? 42 : h / 2 - 3, mark(ink), 0.64) + rect(71, 12, 1, h - 29, ink, 0.5) : '');
};

// Window frames grow outward. The centre is never painted, even under the drop edge.
export const bezel = (w: number, h: number, phase: number, ornament: boolean, round: boolean, screen: boolean) => {
  if (round) return at(w / 2, h / 2, circle(0, 0, w / 2 + 11, ink, 22) + circle(0, 0, w / 2 + 11, paper, 18)
    + compass(w / 2 + 11, phase, ornament));
  const band = 12, top = screen ? band : 42, span = w + 2 * band;
  const rim = (t: number, c: string) => rect(-t, -t, w + 2 * t, t, c) + rect(-t, 0, t, h, c)
    + rect(w, 0, t, h, c) + rect(-t, h, w + 2 * t, t, c);
  const trim = rim(band, edgeInk) + rim(10, paper) + rim(2, ink);
  const cap = screen ? '' : rect(-band, -top, span, 34, ink)
    + (ornament ? rect(-6, -37, 96, 24, paper) + rect(7, -30, 10, 10, ink) + at(26, -18, word('LIVE', LIVE, ink))
      + (w <= 400 ? at(108, -18, word('CAMERA', CAMERA, paper)) : '')
      + at(w - 72, -33, hatch(dust)) : '')
    + (w > 400 ? index(122, -25, w - 224, phase, paper, ornament) : '');
  return trim + cap + index(20, h + 6, w - 40, phase, ink, ornament)
    + (ornament && screen ? at(24, -9, hatch(ink), 0.46) : '');
};
