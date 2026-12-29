// Shared by the video render and the browser sources. All coordinates are in the piece's local pixels.
export const P = {
  ink: '#171421', black: '#080812', shell: '#34313f', steel: '#9d96ad', cream: '#fff2d6',
  pink: '#ff416e', gold: '#ffce52', sky: '#36e4dc', plum: '#7341e6', orange: '#ff7947',
} as const;

export type EventId = 'follow' | 'sub' | 'gift' | 'tip' | 'cheer' | 'raid';
export const colors = {
  follow: P.pink, sub: P.gold, gift: '#ff9260', tip: P.sky, cheer: '#b397ff', raid: '#a4e866',
} as const;
export const eventIndex: EventId[] = ['follow', 'sub', 'tip', 'gift', 'cheer', 'raid'];

// At 32 degrees the print has a short gold keyline and a purple interruption in the warm run.
// The staggered leading edges repeat the same splice at every scale.
export const lanes = [P.pink, P.gold, P.plum, P.sky, P.orange] as const;
const widths = [1.32, 0.64, 1.15, 1.11, 0.78];
export const tau = Math.PI * 2;
export const n = (value: number) => +value.toFixed(3);
export const seq = (count: number, fn: (i: number) => string) => Array.from({length: count}, (_, i) => fn(i)).join('');
export const transform = (t: string, svg: string, attrs = '') => `<g transform="${t}" ${attrs}>${svg}</g>`;
export const at = (x: number, y: number, svg: string, k = 1, turn = 0) =>
  transform(`translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${n(k)})`, svg);
export const alpha = (o: number) => ` opacity="${n(o)}"`;
export const group = (o: number, svg: string) => `<g${alpha(o)}>${svg}</g>`;
export const edge = (c: string, w: number) => ` stroke="${c}" stroke-width="${w}"`;
export const box = (x: number, y: number, w: number, h: number, fill: string, r = 0, attrs = '') =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${fill}"${attrs}/>`;
export const path = (d: string, fill: string, attrs = '') => `<path d="${d}" fill="${fill}"${attrs}/>`;
export const line = (d: string, color: string, w: number, attrs = '') => path(d, 'none', edge(color, w) + attrs);
export const circle = (x: number, y: number, r: number, c: string, attrs = '') =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}"${attrs}/>`;
export const url = (id: string) => `url(#${id})`;
export const clip = (id: string, shape: string, svg: string) =>
  `<defs><clipPath id="${id}">${shape}</clipPath></defs><g clip-path="${url(id)}">${svg}</g>`;
export const gradient = (id: string, stops: string[], horizontal = false) =>
  `<linearGradient id="${id}" x2="${horizontal ? 1 : 0}" y2="${horizontal ? 0 : 1}">` +
  stops.map((stop, i) => `<stop offset="${n(i / (stops.length - 1))}" stop-color="${stop}"/>`).join('') + '</linearGradient>';
export const pattern = (id: string, w: number, h: number, svg: string) =>
  `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${svg}</pattern>`;
export const defs = (id: string) => '<defs>' +
  gradient(id + 'case', ['#565265', '#363442', '#24222f', '#181621', '#373541']) +
  gradient(id + 'rim', ['#f4dcc8', '#777282', '#49465c', '#b5a8c4']) +
  gradient(id + 'glass', ['#252436', '#090810', '#36303e']) +
  pattern(id + 'dot', 7, 7, circle(2, 2, .84, '#a85732', alpha(.23)) + circle(5.5, 5.5, .68, '#a85732', alpha(.17))) + '</defs>';

export const stripes = (x: number, y: number, length: number, unit: number, turn = -32) => {
  let top = 0;
  return at(x, y, lanes.map((color, i) => {
    const h = widths[i] * unit;
    const start = unit * [0, .7, .7, 1.5, 1.5][i];
    const paint = box(start, top, length - start, h + .42, color);
    top += h;
    return paint;
  }).join(''), 1, turn);
};
const pitch = 15, stripeWidth = 13, stripeHeight = 17, skew = -32;
const right = (lanes.length - 1) * pitch + stripeWidth;
// The last stripe ends at the top right. The first one leans past the origin at the bottom.
const left = stripeHeight * Math.tan(skew * Math.PI / 180);
export const speedMark = (x: number, y: number, k = 1, anchor: 'origin' | 'right' | 'center' = 'origin') => {
  const dx = anchor === 'right' ? right : anchor === 'center' ? (left + right) / 2 : 0;
  const dy = anchor === 'center' ? stripeHeight / 2 : 0;
  return at(x - k * dx, y - k * dy, transform('skewX(' + skew + ')',
    lanes.map((c, i) => box(pitch * i, 0, stripeWidth, stripeHeight, c)).join('')), k);
};
export const screw = (x: number, y: number, k: number) => at(x, y,
  circle(0, 1, 5.4, '#655f71') + circle(0, 0, 5, P.black) + circle(0, 0, 3.5, '#888191') +
  line('M-2.6 0H2.6M0 -2.6V2.6', P.ink, 1.6), k, -16);

const glyphs = {
  follow: 'M0 13L-12 1C-22 -10 -8 -20 0 -10C8 -20 22 -10 12 1Z',
  sub: 'M0 -16L5 -6L16 -5L8 3L10 15L0 9L-10 15L-8 3L-16 -5L-5 -6Z',
  // Cut the dollar sign out of a solid disc, with wide counters at 19 px.
  tip: 'M-16 0A16 16 0 1 0 16 0A16 16 0 1 0 -16 0ZM-2 -12H2V-10Q6 -10 8 -7L5 -4Q3 -6 0 -6Q-3 -6 -3 -4Q-3 -3 2 -2Q8 -1 8 4Q8 9 2 10V12H-2V10Q-7 9 -9 6L-5 3Q-3 6 0 6Q3 6 3 4Q3 3 -2 2Q-8 1 -8 -4Q-8 -9 -2 -10Z',
  gift: 'M-15 -5H15V1H-15ZM-13 3H-2V14H-13ZM2 3H13V14H2ZM-2 -4Q-21 -10 -10 -16Q-4 -18 0 -9Q4 -18 10 -16Q21 -10 2 -4L4 -9Q11 -14 8 -14L0 -7L-8 -14Q-11 -14 -4 -9Z',
  cheer: 'M-16 -5L-9 -14H9L16 -5L0 16ZM-10 -3L-2 8L-6 -3ZM10 -3H6L2 8ZM-4 -7H4L0 -12Z',
  raid: 'M-15 -14L0 0L-15 14V4L-10 0L-15 -4ZM0 -14L16 0L0 14V4L5 0L0 -4Z',
  play: 'M-10 -15L15 0L-10 15Z', pause: 'M-12 -14H-3V14H-12ZM3 -14H12V14H3Z',
  rewind: 'M15 -13V13L0 1V13L-16 0L0 -13V-1Z', eject: 'M-16 5L0 -14L16 5ZM-16 9H16V15H-16Z',
  forward: 'M-15 -13V13L0 1V13L16 0L0 -13V-1Z',
};
export type Transport = 'play' | 'pause' | 'rewind' | 'eject';
export const icon = (type: keyof typeof glyphs, x: number, y: number, k: number, color: string) => at(x, y,
  path(glyphs[type], color, type === 'cheer' || type === 'tip' ? ' fill-rule="evenodd"' : ''), k);

export const smooth = (value: number) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};
export const sweep = (phase: number, center: number) => Math.pow(.5 + .5 * Math.cos(tau * (phase - center)), 4);
export const transport = (phase: number) => ({
  // A fully stopped hold on both sides of the join. The blank frames are intentional.
  in: smooth((phase - .02) / .49), out: smooth((phase - .01) / .42),
});
