import {cassette, glass, spool} from './cassette';
import {label} from './lettering';
import {alpha, at, box, circle, clip, colors, defs, edge, group, icon, line, n, P, path, screw, seq, speedMark, stripes, sweep, tau, transport, url, type EventId} from './print';

const {cream, pink, sky, gold, black, ink} = P;
export type Box = {width: number; height: number};
export type Panel = Box & {ornaments: 'tape' | 'none'};
export type Block = Panel & {shape: 'rectangle' | 'circle'; tone: 'pink' | 'gold' | 'sky'; alert: boolean};
export type PanelSize = Box & {x: number; y: number};

const barcode = (x: number, y: number, h: number) =>
  at(x, y, seq(32, i => box(4.5 * i, 0, [1.6, 3, 2.5, 1, 4, 2, 3.2][(i + i % 4) % 7], h, ink)));

const steelCase = (id: string, w: number, h: number) =>
  box(0, 0, w, h, black, 10) + box(2, 1, w - 4, h - 6, url(id + 'rim'), 9) +
  box(4, 4, w - 8, h - 12, url(id + 'case'), 7) +
  box(10, 10, w - 20, h - 27, black, 6, edge('#554f62', 2));

// A read head travels down a separate rail. Names and the writing area remain uncovered.
export const readHead = (x: number, y: number, length: number, t: number, color: string) =>
  line(`M${x} ${y}h${length}`, color, 3,
    ` data-track="${length}" pathLength="100" stroke-dasharray="8 92" stroke-dashoffset="${n(-200 * t)}"`);

export const chatText = ({width, height}: Box) => ({x: 21, y: 151, width: width - 42, height: height - 207});
export const chatArt = (id: string, {width: w, height: h, ornaments}: Panel, t: number) => {
  const loose = ornaments === 'tape';
  return defs(id) + box(2, 3, w + 8, h + 7, black, 9) + box(3, 3, w + 3, h + 2, P.shell, 8) +
    box(1.5, 1.5, w - 3, h - 3, cream, 6, edge(ink, 3)) + box(4, 4, w - 8, h - 8, url(id + 'dot'), 5) +
    box(7, 7, w - 14, 99, ink, 4) +
    (loose ? clip(id + '-stripes', box(w - 163, 7, 156, 99, 'white', 3), stripes(w - 181, 116, 237, 13)) : '') +
    label('format', 21, 36, 15, sky) +
    label('index', 21, 137, 15, ink) + label('mark', w - 92, 137, 15, ink) +
    box(21, 145, w - 42, 2.4, ink) + readHead(21, 146, w - 42, t, pink) +
    box(21, h - 49, w - 42, 2, ink) + label('cut', 21, h - 19, 15, ink) +
    (loose ? barcode(w / 2 - 66, h - 37, 21) + icon('forward', w - 40, h - 26, 1.05, ink) :
      icon('play', w - 34, h - 26, .76, ink));
};

export const barGeometry = ({width: w, height: h}: Box, loose: boolean) => {
  const small = h < 80, inset = small ? 8 : 16;
  const x = loose ? small ? 55 : h < 108 ? 91 : 106 : inset;
  const y = small ? 8 : 15, bottom = small ? 10 : 21;
  return {small, x, y, width: w - inset - x, height: h - y - bottom, band: small ? 0 : h < 108 ? 22 : 30};
};

export const band = (id: string, w: number, h: number, color: string, t: number, loose: boolean) => {
  const g = barGeometry({width: w, height: h}, loose);
  const cy = g.y + g.height / 2, cx = g.x / 2 + 5;
  const k = g.small ? .215 : g.height < 72 ? .29 : .371;
  return steelCase(id, w, h) +
    (loose ? at(cx, cy, glass(id + '-port', -89, -88, 178, 176, spool(0, 0, 1, t * 720, 106)), k) : '') +
    box(g.x, g.y, g.width, g.height, cream, 2) + box(g.x, g.y, g.width, g.height, url(id + 'dot'), 2) +
    (g.small ? box(g.x, g.y, 7, g.height, color, 1) : box(g.x, g.y, g.width, g.band, color, 2)) +
    (g.small ? '' : screw(15, h - 12, .7) + screw(w - 15, h - 12, .7) + box(29, h - 15, w - 58, 5, url(id + 'grip'))) +
    readHead(27, h - (g.small ? 6 : 12), w - 54, t, color);
};

export const alertPose = (t: number, seconds: number) => {
  const enter = transport(t * seconds).in, exit = transport((1 - t) * seconds).out;
  return {progress: enter * exit, lift: (1 - enter) * 14 - (1 - exit) * 12, turn: (1 - enter) * -11 + (1 - exit) * 8};
};
export const alertText = ({width: w, height: h}: Box, loose: boolean) => {
  const x = loose ? (h < 135 ? 180 : 238) : 26;
  return {x, y: 13, width: w - x - (loose && w >= 700 ? 152 : 25), height: h - 31};
};
export const alertArt = (id: string, b: Box, event: EventId, t: number, seconds: number, loose = true) => {
  const {width: w, height: h} = b, color = colors[event];
  const anchor = alertText(b, loose).x - 19;
  const {progress, lift, turn} = alertPose(t, seconds);
  if (!progress) return '';
  return defs(id) + clip(id + '-crop', box(0, 0, w, h, 'white'), at(0, lift,
    group(progress, box(3, 5, w - 3, h - 5, black, 8) + box(3, 3, w - 9, h - 12, cream, 6, edge(ink, 5)) +
    box(5, 5, w - 13, h - 17, url(id + 'dot'), 4) +
    (loose ?
      box(anchor, 14, 3, h - 35, ink) + box(anchor - 8, 17, 7, h - 41, color) +
      at(anchor / 2 - (1 - progress) * 86, h / 2 - 5, at(-468, -261, cassette(id, t * 720, event, true)), h < 135 ? .139 : .18, -5 + turn) +
      (w >= 700 ? clip(id + '-cut', box(w - 153, 6, 144, h - 18, 'white', 3), stripes(w - 165, h - 32, 284, 18)) : '') : '') +
    readHead(24, h - 11, w - 48, t, color))));
};

export const blockText = (b: Block): PanelSize => {
  const {width: w, height: h} = b, loose = b.ornaments === 'tape';
  if (b.alert) return alertText(b, loose);
  if (b.shape === 'circle') {
    const side = Math.floor((w - 56) / Math.SQRT2);
    return {x: (w - side) / 2, y: (h - side) / 2, width: side, height: side};
  }
  if (w < 2 * h) return {x: 26, y: 61, width: w - 52, height: h - 117};
  const g = barGeometry(b, loose);
  return {x: g.x + 14, y: g.y + g.band + 3, width: g.width - 24, height: g.height - g.band - 6};
};

export const blockArt = (id: string, b: Block, t: number, seconds: number) => {
  const {width: w, height: h, shape, ornaments, tone} = b;
  const loose = ornaments === 'tape', c = P[tone];
  if (b.alert) return alertArt(id, b, tone === 'pink' ? 'follow' : tone === 'gold' ? 'sub' : 'tip', t, seconds, loose);
  if (shape === 'circle') {
    const r = w / 2;
    return defs(id) + at(r, r, circle(0, 0, r, black) + circle(0, 0, r - 3, url(id + 'case'), edge(P.steel, 2)) +
      circle(0, 0, r - 14, 'none', edge(c, 10)) + circle(0, 0, r - 21, cream) +
      at(0, 0, seq(3, i => at(0, 0, box(-9, -r + 9, 18, 10, black, 3) + (loose ? circle(0, -r + 14, 3, cream) : ''), 1, 120 * i)), 1, t * 360));
  }
  if (w < 2 * h) {
    return defs(id) + box(0, 0, w, h, black, 9) + box(3, 3, w - 10, h - 11, cream, 6) +
      box(5, 5, w - 14, h - 15, url(id + 'dot'), 4) + box(10, 10, w - 24, 39, ink, 3) +
      (loose ? speedMark(33, 21) + barcode(w - 182, h - 40, 18) : '') +
      box(25, h - 51, w - 54, 2, ink) + readHead(25, h - 50, w - 54, t, c) +
      icon('play', 37, h - 31, .62, ink);
  }
  return defs(id) + band(id, w, h, c, t, loose);
};

// The hardware cutout is independent of a moving reflection or lamp.
export type Frame = Panel & {fit: 'window' | 'screen'; shape: 'rectangle' | 'circle'};
export const windowOf = ({width: w, height: h, fit, shape}: Frame) => {
  const screen = fit === 'screen';
  return {x: screen ? 16 : 0, y: screen ? 44 : 0, width: w - (screen ? 32 : 0), height: h - (screen ? 64 : 0), radius: shape === 'circle' ? w / 2 : 0};
};

export const frameArt = (id: string, b: Frame, t: number) => {
  const {width, height, shape, ornaments, fit} = b;
  const loose = ornaments === 'tape';
  if (shape === 'circle') {
    const r = width / 2;
    return defs(id) + at(r, r,
      circle(0, 0, r + 14, 'none', edge(black, 28)) + circle(0, 0, r + 14, 'none', edge(P.steel, 24)) +
      circle(0, 0, r + 14, 'none', edge(url(id + 'case'), 20)) +
      at(0, 0, seq(3, i => at(0, 0, box(-16, -r - 20, 32, 12, pink, 4) +
        (loose ? seq(6, j => at(0, 0, box(0, -r - 17, 2, 6, cream), 1, -13 - j * 3)) : ''), 1, i * 120)), 1, t * 360));
  }
  const screen = fit === 'screen', main = width >= 1160;
  const w = screen ? width : width + 34, h = screen ? height : height + 64;
  const {width: ww, height: wh} = windowOf(b), x = screen ? 16 : 12, y = screen ? 44 : 42;
  const fascia = (d: number) => `M${d} ${d}H${w - d}V${h - d}H${d}Z M${x} ${y}h${ww}v${wh}h-${ww}Z`;
  const surround = (d: number, color: string) => path(fascia(d), color, ' fill-rule="evenodd"');
  const indicators = seq(5, i => box(w - 110 + 18 * i, h - 14, 13, 5, i < 1 ? pink : '#90899f', 1, alpha(.46 + .54 * sweep(t * 4, i / 5))));
  // Only the silhouette has a half-pixel bevel. The clear cutout stays on whole pixels.
  const bezel = surround(.5, black) + surround(2, url(id + 'rim')) + surround(4, url(id + 'case')) +
    box(x - 3.5, y - 3.5, ww + 7, wh + 7, 'none', 0, edge('#dfd7ec', 2.8)) +
    box(x - 1, y - 1, ww + 2, wh + 2, 'none', 0, edge(black, 2));
  const top = circle(22, 21, 5.8, pink) + label(main ? 'play' : 'capture', 37, 28, 18, cream) +
    (main ? icon('forward', 121, 21, .65, cream) + box(151, 9, 78, 24, pink, 2) + label('live', 165, 27, 17, ink) +
      label('club', 258, 29, 23, cream) + label('video', 426, 28, 15, cream) +
      box(602, 13, w - 980, 15, url(id + 'grip')) +
      box(w - 334, 7, 182, 28, black, 4) + label('audio', w - 305, 27, 18, sky) : '') +
    (loose ? speedMark(w - 110, 13) : '') + label('sp', w - 30, 28, 15, cream);
  return defs(id) + at(screen ? 0 : -12, screen ? 0 : -42, bezel + top +
    (loose ? box(w - (screen ? 12 : 16), 51, screen ? 6 : 10, wh - 20, url(id + 'grip')) +
      box(18, h - 15, w - 154, 6, url(id + 'grip')) : '') +
    readHead(18, h - 12, w - 154, t, sky) + indicators);
};

export const stickerArt = (id: string, item: 'cassette' | 'mark' | 'transport', t: number) => {
  const sway = Math.sin(t * tau);
  const art = item === 'cassette' ? at(152, 150 + 6 * sway,
    at(-468, -265, cassette(id, t * 720)), .278, -11 + 2 * sway)
    : item === 'mark' ? at(152, 152, box(-128, -55, 256, 112, cream, 8, edge(ink, 6)) +
      box(-119, -46, 238, 70, ink, 4) + label('club', -105, 5, 35, cream) + speedMark(-24, 31, .93) +
      box(-106, 35, 68, 3, ink) + readHead(-106, 36, 68, t, pink) + icon('play', 96, 36, .51, ink), 1, -9 + 2 * sway)
    : at(152, 152, box(-137, -47, 274, 96, url(id + 'case'), 12, edge(black, 5)) +
      seq(3, i => at(i * 86 - 86, 0, box(-37, -35, 74, 70, ink, 5, edge('#716b81', 3)) +
        group(.56 + .44 * sweep(t, i / 3), icon((['play', 'pause', 'eject'] as const)[i], 0, 0, 1.58, [sky, gold, pink][i])))), 1, -7);
  return defs(id) + art;
};
