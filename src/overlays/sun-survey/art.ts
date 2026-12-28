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
export const at = (x: number, y: number, body: string, scale = 1) =>
  `<g transform="translate(${q(x)} ${q(y)}) scale(${scale})">${body}</g>`;
export const circle = (x: number, y: number, r: number, c: string, weight = 0, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${q(r)}" fill="${weight ? 'none' : c}" stroke="${weight ? c : 'none'}" stroke-width="${weight}" opacity="${opacity}"/>`;

export const mark = (c = paper) => rect(-27, 14, 54, 6, c) + rect(-27, -2, 36, 6, c)
  + rect(-27, -18, 18, 6, c) + rect(12, -18, 15, 15, c);
export const events = ['follower', 'subscriber', 'tip', 'cheer', 'raid', 'gift'] as const;
export type EventKind = typeof events[number];

/** Two stations, a stack of bearings, strata, a prism, incoming arrows and a tied parcel. */
export const emblem = (kind: EventKind, c = ink, ground = paper) => {
  switch (kind) {
    case 'follower': return line('M-25 22V-2H-1V-26H23V-2H-1V22Z', c, 4) + rect(-17, 6, 8, 8, c) + rect(7, -18, 8, 8, c);
    case 'subscriber': return times(6, i => at(0, i * 8, line('M-23 -14L0 -25L23 -14', c, i % 3 ? 2.5 : 4)));
    case 'tip': return line('M-24 1L0 14L24 1M-24 11L0 24L24 11', c, 3.5)
      + fill('M-26 -9L0 -24L26 -9L0 6Z', c) + circle(0, -9, 4.5, ground);
    case 'cheer': return line('M0 -26L23 4L0 25L-23 4Z M-23 4H23 M0 -26L-9 4L0 25L9 4Z', c, 3);
    case 'raid': return fill('M-27 -22L-4 0L-27 22V10L-16 0L-27 -10Z M-7 -22L16 0L-7 22V10L4 0L-7 -10Z', c)
      + rect(21, -23, 4, 46, c);
    case 'gift': return line('M-21 0V23H21V0M-25 -10H25V0H-25Z M0 24V-10C-35 -10 -12 -42 0 -10C12 -42 35 -10 0 -10', c, 3.5);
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
  + (caption && ornament ? at(86, 53, fill(CHAT, paper)) : '')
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
    + (ornament ? rect(2, 2, 7, h - 4, ink) + at(42, h / 2 - 3, mark(ink), 0.64) + rect(71, 12, 1, h - 29, ink, 0.5) : '');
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
    + (ornament ? rect(-6, -37, 96, 24, paper) + rect(7, -30, 10, 10, ink) + at(26, -18, fill(LIVE, ink))
      + (w <= 400 ? at(108, -18, fill(CAMERA, paper)) : '')
      + at(w - 72, -33, hatch(dust)) : '')
    + (w > 400 ? index(122, -25, w - 224, phase, paper, ornament) : '');
  return trim + cap + index(20, h + 6, w - 40, phase, ink, ornament)
    + (ornament && screen ? at(24, -9, hatch(ink), 0.46) : '');
};
