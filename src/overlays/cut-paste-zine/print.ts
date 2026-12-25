/**
 * Cut and Paste Zine print: what is on the paper. A halftone screen, writing nobody can read, and the
 * photocopier, whose toner clogs in the darks and vanishes in the lights. No fonts and no pictures:
 * everything is drawn, so the kit ships without a word on it.
 */
import {clamp, createSketch, f1, fbm2, path, poly, SHADOW, type Point, type Sketch} from './context';
import {COPIES} from './motion';
import {sheet, TONER, type SheetLook} from './paper';

/** How dark a print is at a point, 0 to 1; anything outside is clamped. */
export type Tone = (x: number, y: number) => number;

/** The screen's angle. */
const SCREEN_DEGREES = 25;
/** Dots on a tilted screen. Their sizes go in steps, one path per step, so a big area stays light. A dot under 1.5 px is left out, and none is drawn under 2. */
export const halftone = (
  sketch: Sketch, w: number, h: number, tone: Tone, pitch: number, color: string,
  {x0 = 0, y0 = 0, jitter = 0}: {x0?: number; y0?: number; jitter?: number} = {},
) => {
  const cos = Math.cos((SCREEN_DEGREES * Math.PI) / 180), sin = Math.sin((SCREEN_DEGREES * Math.PI) / 180), n = Math.ceil((w + h) / pitch);
  const levels: Record<number, string[]> = {};
  for (let i = -n; i < n; i++) {
    for (let j = -n; j < n; j++) {
      const x = w / 2 + (i * cos - j * sin) * pitch, y = h / 2 + (i * sin + j * cos) * pitch;
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const dark = clamp(tone(x, y) + (jitter ? sketch.between(-jitter, jitter) : 0)), level = Math.round(Math.sqrt(dark) * 14);
      if ((level / 14) * pitch * 1.36 >= 1.5) (levels[level] ??= []).push(`M${f1(x + x0)} ${f1(y + y0)}h.1`);
    }
  }
  return `<g fill="none" stroke="${color}" stroke-linecap="round">` + Object.keys(levels).map(Number)
    .map((level) => `<path stroke-width="${f1(Math.max(2, (level / 14) * pitch * 1.36))}" d="${levels[level].join('')}"/>`).join('') + '</g>';
};

/** A photograph of nothing: patches of light and dark. k is its contrast. */
export const photoBlot = (sketch: Sketch, w: number, h: number, k = 2.3): Tone => {
  const cloud = fbm2(sketch, Math.max(w, h) / 3.2), lean = sketch.between(-0.35, 0.35);
  return (x, y) => clamp((cloud(x, y) - 0.5) * k + 0.5 + lean * (x / w - 0.5) + (y / h - 0.5) * 0.35);
};
/** Another one: a sheet crumpled and copied, in flat facets. */
export const photoCrumple = (sketch: Sketch, w: number, h: number, facets = 26): Tone => {
  const cells = Array.from({length: facets}, () => {
    const x = sketch.between(0, w), y = sketch.between(0, h), dx = sketch.between(-1, 1), dy = sketch.between(-1, 1);
    return {x, y, dx, dy, dark: sketch.between(0.15, 0.85)};
  });
  const size = Math.sqrt((w * h) / facets);
  return (x, y) => {
    let nearest = 1e9, cell = cells[0];
    for (const each of cells) {
      const distance = (each.x - x) ** 2 + (each.y - y) ** 2;
      if (distance < nearest) { nearest = distance; cell = each; }
    }
    return clamp(cell.dark + ((x - cell.x) * cell.dx + (y - cell.y) * cell.dy) / size * 0.75);
  };
};

/**
 * Writing nobody can read: stems, bowls, risers and tails, in x-heights from the baseline, as
 * [advance, stems, curves]. No shape reads as i, o or u, so chance never spells a word.
 */
export const GLYPHS: readonly (readonly [number, string, string])[] = [
  [0.95, 'M.15 0V-1M.75 0V-.62', 'M.15 -.7Q.5 -1.2 .75 -.62'],
  [0.85, 'M.68 -.95V-.45', 'M.68 -.5H.12Q.1 0 .45 0Q.6 0 .7 -.12M.68 -.6Q.62 -1.05 .2 -.92'],
  [0.95, 'M.74 0V-1.75', 'M.74 -.85Q.08 -1.15 .1 -.45Q.15 .15 .74 -.2'],
  [0.95, 'M.16 .6V-1', 'M.16 -.85Q.85 -1.15 .84 -.5Q.78 .12 .16 -.1'],
  [0.45, 'M.24 .4V-.8', 'M.02 -.05H.46M.24 -.8Q.16 -1.1 0 -.94'],
  [0.6, 'M.22 0V-1.7', 'M.22 -1.7Q.3 -1.95 .58 -1.72M.02 -.98H.5'],
  [0.75, '', 'M.12 -.9Q.62 -1.15 .62 -.75Q.6 -.5 .3 -.5Q.05 -.35 .14 -.08Q.4 .1 .64 -.14'],
  [1.45, 'M.15 0V-1M.7 0V-.7M1.25 0V-.62', 'M.15 -.75Q.45 -1.15 .7 -.7Q1 -1.2 1.25 -.62'],
  [0.95, 'M.76 .6V-1', 'M.74 -.5L.14 -1M.5 -.7L.12 0'],
  [0.9, 'M.1 -1L.5 -.05', 'M.85 -1L.3 .55'],
  [0.8, '', 'M.66 -.85Q.1 -1.15 .1 -.48Q.14 .15 .7 -.12'],
  [0.55, 'M.22 -1.35V-.2', 'M0 -.95H.5M.22 -.2Q.3 .08 .55 -.08'],
];
/** A glyph's path moved to its place and scaled to the x-height k. */
const place = (d: string, x: number, y: number, k: number) => d.replace(/([MLVHQ])([^MLVHQ]*)/g, (_, command: string, numbers: string) => {
  const v = numbers.trim().split(/ /).map(Number);
  if (command === 'V') return command + f1(y + v[0] * k);
  if (command === 'H') return command + f1(x + v[0] * k);
  return command + v.map((q, i) => f1((i % 2 ? y : x) + q * k)).join(' ');
});
/** What each of GLYPHS looks like in small print, in the same order. */
export const LOOKS = [...'nadpifemgyct'];
/** Runs no product may carry, by looks, and the glyph of each that becomes another. */
const CHANCE_WORDS: readonly (readonly [run: RegExp, at: number, other: string])[] = [[/n[ig][pgy]/, 0, 'd'], [/fa[pg]/, 2, 'n'], [/iap/, 2, 'n'], [/cn+t/, 1, 'd']];
/**
 * A word drawn by chance, without the runs that read as an insult once printed: on 2026-12-23 the tear of the blue bar
 * showed the start of a slur. The other glyph is as wide as the one it replaces, so nothing else in the print moves.
 */
export const tame = (word: string): string => {
  for (const [run, at, other] of CHANCE_WORDS) {
    for (let from = word.search(run); from >= 0; from = word.search(run)) word = word.slice(0, from + at) + other + word.slice(from + at + 1);
  }
  return word;
};
/** A justified column with paragraphs, as [stems, curves]. */
const column = (sketch: Sketch, x: number, y: number, w: number, h: number, k: number, lead = 2.25): [string, string] => {
  let stems = '', curves = '', left = Math.floor(sketch.between(4, 9));
  for (let base = y + k * 1.8; base < y + h; base += k * lead) {
    const last = --left === 0, words: {glyphs: (typeof GLYPHS)[number][]; width: number}[] = [];
    let used = 0, start = 0;
    if (last) left = Math.floor(sketch.between(5, 12));
    const goal = last ? w * sketch.between(0.25, 0.8) : w;
    for (;;) {
      const letters = Math.floor(1 + sketch.random() * sketch.random() * 11 + sketch.between(0, 2));
      const word = tame(Array.from({length: letters}, () => sketch.pick(LOOKS)).join('')), glyphs = [...word].map((look) => GLYPHS[LOOKS.indexOf(look)]), width = glyphs.reduce((sum, glyph) => sum + glyph[0] * k, 0);
      if (used + width + words.length * k * 0.5 > goal) break;
      words.push({glyphs, width});
      used += width;
    }
    const gap = last ? k * 0.55 : Math.min(k * 1.5, (w - used) / Math.max(1, words.length - 1));
    for (const {glyphs, width} of words) {
      let pen = x + start;
      for (const glyph of glyphs) {
        if (glyph[1]) stems += place(glyph[1], pen, base, k);
        curves += place(glyph[2], pen, base, k);
        pen += glyph[0] * k;
      }
      start += width + gap;
    }
  }
  return [stems, curves];
};
/** Block capitals that are not letters: stems and bars at random. */
const headline = (sketch: Sketch, x: number, y: number, w: number, size: number, weight = 0.31) => {
  const stroke = size * weight, top = y + stroke / 2, foot = y + size, low = foot - stroke / 2, middle = y + size * 0.52;
  let d = '', pen = x, letters = Math.floor(sketch.between(3, 8));
  for (;;) {
    const width = size * sketch.between(0.5, 0.74);
    if (pen + width > x + w) break;
    const [l, r, c, s, e] = [pen + stroke / 2, pen + width - stroke / 2, pen + width / 2, pen, pen + width].map(f1);
    const [T, F, t, b, m] = [y, foot, top, low, middle].map(f1), bar = f1(pen + width * 0.3);
    d += [
      `M${l} ${T}V${F}M${l} ${t}H${r}V${m}H${l}`, `M${r} ${T}V${F}M${r} ${t}H${s}M${r} ${m}H${bar}`,
      `M${l} ${F}V${t}H${r}V${F}`, `M${l} ${T}V${b}H${r}V${m}`,
      `M${c} ${T}V${F}M${s} ${b}H${e}`, `M${l} ${T}V${F}M${r} ${T}V${F}M${l} ${m}H${r}`,
      `M${s} ${t}H${r}V${m}H${l}V${b}H${e}`, `M${l} ${T}V${m}H${r}M${r} ${T}V${F}`,
    ][Math.floor(sketch.random() * 8)];
    pen += width + size * 0.07;
    if (--letters === 0) { pen += size * 0.34; letters = Math.floor(sketch.between(2, 8)); }
  }
  return `<path d="${d}" fill="none" stroke="${TONER}" stroke-width="${f1(stroke)}" stroke-linejoin="round"/>`;
};

export type PageOptions = {
  cols?: number;
  /** The x-height of the writing, in px. */
  k?: number;
  /** Px of the headline, 0 for none. */
  head?: number;
  /** Share of the height the photograph takes, 0 for none. */
  photo?: number;
  pad?: number;
  /** The photograph's screen. */
  pitch?: number;
  /** The photograph went through the photocopier too: its dots clog, its rule is gone, and it changes with the copy. */
  copied?: boolean;
};
/** A page: a headline over the columns, one photograph across the first ones, hairlines between columns. */
export const page = (sketch: Sketch, w: number, h: number, {cols = 4, k = 4.4, head = 34, photo = 0.4, pad = 14, pitch = 4.6, copied = false}: PageOptions = {}) => {
  const gutter = 13, width = (w - pad * 2 - gutter * (cols - 1)) / cols, top = pad + (head ? head + 14 : 0);
  let drawn = head ? headline(sketch, pad, pad, w - pad * 2, head) : '', stems = '', curves = '', rules = '';
  const across = photo ? Math.max(1, Math.round(cols * 0.5)) : 0, photoWidth = across * width + (across - 1) * gutter;
  const photoHeight = Math.round((h - top) * photo), first = Math.floor(sketch.between(0, cols - across + 0.99));
  for (let c = 0; c < cols; c++) {
    const x = pad + c * (width + gutter), under = across > 0 && c >= first && c < first + across, y = top + (under ? photoHeight + 12 : 0);
    const [a, b] = column(sketch, x, y, width, h - y - pad * 0.6, k);
    stems += a;
    curves += b;
    const from = under && c > first ? y : top;
    if (c && from < h - pad) rules += `M${f1(x - gutter / 2)} ${f1(from)}V${f1(h - pad)}`; // none under a photograph that fills the page
  }
  if (across) {
    const x = pad + first * (width + gutter), at = {x0: x, y0: top};
    drawn += copied
      ? `<g filter="url(#toner1${sketch.copy})">` + halftone(sketch, photoWidth, photoHeight, photoBlot(sketch, photoWidth, photoHeight, 3), pitch, '#000', at) + '</g>'
      : halftone(sketch, photoWidth, photoHeight, photoBlot(sketch, photoWidth, photoHeight), pitch, TONER, at) +
        `<rect x="${f1(x)}" y="${top}" width="${f1(photoWidth)}" height="${photoHeight}" fill="none" stroke="${TONER}" stroke-width=".8"/>`;
  }
  return drawn + `<g fill="none" stroke="${TONER}"><path d="${stems}" stroke-width="${f1(k * 0.3)}"/>` +
    `<path d="${curves}" stroke-width="${f1(k * 0.2)}"/><path d="${rules}" stroke-width=".7"/></g>`;
};
/** A torn sheet of newspaper. */
export const newsprint = (sketch: Sketch, w: number, h: number, fill: string, height: number, {page: options, ...look}: SheetLook & {page?: PageOptions} = {}) => {
  const inner = `<g opacity=".84">${page(sketch, w, h, options)}</g>` + (look.inner || '');
  return sheet(sketch, {w, h, fill, height, sides: [4, 11, 8, 3], ...look, inner});
};

/** Degrees each copy adds to a print that has a stream of its own (`print`). */
export const COPY_TILT = [0, 0.3, -0.25, 0.15] as const;
/** The same for a print drawn in the main stream (`xerox`), less the wider it is. */
export const COPY_LEAN = [0, 0.16, -0.13, 0.07] as const;

export type TonerOptions = {
  /** The original on the glass, in black. */
  body?: string;
  /** Px of bare glass round the original (top, right, bottom, left), which copies black. */
  glass?: readonly [number, number, number, number];
  /** How crooked the original lay, in degrees. */
  turn?: number;
  corner?: number;
  dust?: number;
  hairs?: number;
  /** Which of the three grains. */
  variant?: number;
  /** A path kept free of toner: the text area. */
  hole?: string;
  /** Its stream already belongs to one copy (`print`): nothing here has to keep the main one in step. */
  own?: boolean;
};
/**
 * Toner on paper. The filter is the copier: it blurs the original a little, adds grain and horizontal
 * bands of weak toner, and hardens the result. So a half tone clogs in the darks and vanishes in the
 * lights, and any translucent shape turns into grain. Between copies the paper, the original and the
 * hairs stay; the grain, the bands and the dust are new, and the print lies a little more or less crooked.
 */
export const toner = (sketch: Sketch, w: number, h: number, options: TonerOptions = {}) => {
  const {body = '', glass = [0, 0, 0, 0], turn: lay = 1.4, corner = 1, dust = 1, hairs = 2, variant = 0, hole = '', own = false} = options;
  const {copy, between} = sketch, [top, right, bottom, left] = glass, m = 40;
  const turn = lay + (own ? 0 : COPY_LEAN[copy]) * Math.min(1, 420 / Math.max(w, h)), a = (turn * Math.PI) / 180;
  const lean = (x: number, y: number): Point => [
    w / 2 + (x - w / 2) * Math.cos(a) - (y - h / 2) * Math.sin(a), h / 2 + (x - w / 2) * Math.sin(a) + (y - h / 2) * Math.cos(a),
  ];
  // A side without glass runs off the sheet.
  const off = (side: number) => (side ? 0 : -m * 1.4), c = (own ? 18 : between(10, 26)) * corner;
  const x0 = left + off(left), y0 = top + off(top), x1 = w - right - off(right), y1 = h - bottom - off(bottom);
  const original = [[x0 + c, y0], [x1 - c * 0.4, y0], [x1, y0 + c * 0.5], [x1, y1 - c * 1.2], [x1 - c * 0.9, y1], [x0, y1], [x0, y0 + c * 0.8]]
    .map(([x, y]) => lean(x + between(-1, 1), y + between(-1, 1)));
  let drawn = `<g transform="rotate(${turn} ${f1(w / 2)} ${f1(h / 2)})">${body}</g>`;
  if (top + right + bottom + left) {
    drawn += path(`M${-m / 2} ${-m / 2}H${w + m / 2}V${h + m / 2}H${-m / 2}z` + poly(original), '#000', 'fill-rule="evenodd"') +
      path(poly(original), 'none', 'stroke="#000" stroke-width="7" opacity=".3"');
  }
  const specks = () => {
    let dots = '', dashes = '';
    for (let i = 0; i < (w * h) / 900 * dust; i++) {
      const kind = sketch.random(), at = `M${f1(between(0, w))} ${f1(between(0, h))}`;
      if (kind < 0.86) dots += at + 'h.1';
      else dashes += at + `l${f1(between(-2, 2))} ${f1(between(-1.5, 1.5))}`;
    }
    return [dots, dashes];
  };
  let [dots, dashes] = specks();
  // The main stream goes on as in copy 0, so the paper drawn after this does not change.
  if (copy && !own) [dots, dashes] = sketch.aside(copy * 7919, specks);
  drawn += `<g fill="none" stroke="#000" stroke-linecap="round"><path d="${dots}" stroke-width="2"/><path d="${dashes}" stroke-width="2.6"/>`;
  for (let i = 0; i < hairs; i++) {
    drawn += `<path d="M${f1(between(0, w))} ${f1(between(0, h))}q${f1(between(-30, 30))} ${f1(between(-22, 22))} ${f1(between(-14, 44))} ${f1(between(-30, 30))}` +
      `t${f1(between(-20, 28))} ${f1(between(-14, 14))}" stroke-width="1.3"/>`;
  }
  drawn = `<g filter="url(#toner${variant % 3}${copy})">${drawn}</g></g>`;
  if (!hole) return drawn;
  const id = sketch.id('h');
  sketch.define(`<clipPath id="${id}"><path clip-rule="evenodd" d="M-99 -99H${w + 99}V${h + 99}H-99z${hole}"/></clipPath>`);
  return `<g clip-path="url(#${id})">${drawn}</g>`;
};
/** Toner with a stream of its own for every copy, so nothing around it moves. seed: the print's own, whatever the copy. */
export const print = (sketch: Sketch, seed: number, w: number, h: number, options: TonerOptions) =>
  sketch.fixed(seed + sketch.copy * 7919, () => toner(sketch, w, h, {...options, own: true, turn: (options.turn || 0) + COPY_TILT[sketch.copy]}));
/** A photocopied sheet. */
export const xerox = (sketch: Sketch, w: number, h: number, fill: string, height: number, {copy, ...look}: SheetLook & {copy?: TonerOptions} = {}) => {
  const inner = toner(sketch, w, h, copy) + (look.inner || '');
  return sheet(sketch, {w, h, fill, height, ...look, inner});
};

/** The filters, tiles and gradients every drawing refers to. */
export const sharedDefs = () => {
  const sketch = createSketch('', {seed: 77}), {between} = sketch;
  let pale = '', dark = '';
  for (let i = 0; i < 90; i++) {
    const fleck = `M${f1(between(8, 350))} ${f1(between(8, 350))}q${f1(between(-4, 4))} ${f1(between(-4, 4))} ${f1(between(-6, 6))} ${f1(between(-5, 5))}`;
    if (i % 3) pale += fleck; else dark += fleck;
  }
  const flecks = `<g fill="none" stroke-width=".8" stroke-linecap="round"><path d="${pale}" stroke="#fff" opacity=".4"/><path d="${dark}" stroke="${SHADOW}" opacity=".2"/></g>`;
  const tile = (id: string, size: number, filter: string, more = '') =>
    `<filter id="${id}f" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${filter}</filter>` +
    `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><rect width="${size}" height="${size}" filter="url(#${id}f)"/>${more}</pattern>`;
  const noise = (frequency: string, octaves: number, seed: number, matrix: string, stitched = true) =>
    `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}"${stitched ? ' stitchTiles="stitch"' : ''}/><feColorMatrix values="${matrix}"`;
  const grain = noise('.85', 2, 3, '0 0 0 0 .05 0 0 0 0 .05 0 0 0 0 .06 .3 0 0 0 -.115') + '/>';
  const stops = (list: readonly (readonly [string, string, string])[]) =>
    list.map(([at, color, opacity]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('');
  const gradient = (id: string, x1: number, x2: number, list: Parameters<typeof stops>[0]) =>
    `<linearGradient id="${id}" x1="${x1}" y1="0" x2="${x2}" y2="1">${stops(list)}</linearGradient>`;
  const alpha = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0';
  let defs = tile('grain', 360, grain, flecks) + tile('calm', 360, grain) +
    tile('fibre', 240, noise('.32 .5', 3, 11, '0 0 0 0 .36 0 0 0 0 .34 0 0 0 0 .33 1 0 0 0 -.42') + '/>') +
    gradient('light', 0, 1, [['0', '#fff', '.12'], ['.45', '#fff', '0'], ['1', SHADOW, '.1']]) +
    gradient('edge', 0, 1, [['0', '#fff', '.6'], ['.45', '#fff', '.22'], ['.6', SHADOW, '.08'], ['1', SHADOW, '.22']]) +
    gradient('flap', 1, 0, [['0', SHADOW, '.22'], ['.35', '#fff', '.5'], ['1', '#fff', '.2']]);
  [7, 23, 41].forEach((first, variant) => {
    for (let copy = 0; copy < COPIES; copy++) {
      const seed = first + copy * 100;
      defs += `<filter id="toner${variant}${copy}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation=".6" result="o"/>` +
        noise('.62', 2, seed, alpha, false) + ' result="g"/>' + noise('.0016 .05', 3, seed + 1, alpha, false) + ' result="b"/>' +
        '<feComposite in="o" in2="g" operator="arithmetic" k2="1" k3="1.5" k4="-.75" result="m"/><feComposite in="m" in2="b" operator="arithmetic" k2="1" k3="1.5" k4="-.8"/>' +
        `<feComponentTransfer result="t"><feFuncA type="linear" slope="3.4" intercept="-1.1"/></feComponentTransfer><feFlood flood-color="${TONER}"/><feComposite operator="in" in2="t"/></filter>`;
    }
  });
  return defs;
};
/** The same, ready to go in front of a drawing. */
export const SHARED_DEFS = `<defs>${sharedDefs()}</defs>`;
