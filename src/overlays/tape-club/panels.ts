import {cassette} from './cassette';
import {label} from './lettering';
import {at, box, circle, clip, colors, defs, edge, group, icon, line, n, P, path, screw, seq, speedMark, stripes, sweep, tau, transport, url, type EventId} from './print';

const {cream, pink, sky, gold, black, ink} = P;
export type Box = {width: number; height: number};
export type Panel = Box & {ornaments: 'tape' | 'none'};
export type Block = Panel & {shape: 'rectangle' | 'circle'; tone: 'pink' | 'gold' | 'sky'; alert: boolean};
export type PanelSize = Box & {x: number; y: number};

const steelCase = (id: string, w: number, h: number) =>
  box(0, 0, w, h, black, 10) + box(2, 1, w - 4, h - 6, url(id + 'rim'), 9) +
  box(4, 4, w - 8, h - 12, url(id + 'case'), 7) +
  box(10, 10, w - 20, h - 27, black, 6, edge('#554f62', 2));

// A read head travels down a separate rail. Names and the writing area remain uncovered.
export const readHead = (x: number, y: number, length: number, t: number, color: string) =>
  line(`M${x} ${y}h${length}`, color, 3,
    ` data-track="${length}" pathLength="100" stroke-dasharray="8 92" stroke-dashoffset="${n(-200 * t)}"`);

const chatRailY = 114, chatTextY = chatRailY + 5;
export const chatText = ({width, height}: Box) => ({x: 21, y: chatTextY, width: width - 42, height: height - 56 - chatTextY});
export const chatArt = (id: string, {width: w, height: h, ornaments}: Panel, t: number) => {
  const loose = ornaments === 'tape';
  return defs(id) + box(2, 3, w + 8, h + 7, black, 9) + box(3, 3, w + 3, h + 2, P.shell, 8) +
    box(1.5, 1.5, w - 3, h - 3, cream, 6, edge(ink, 3)) + box(4, 4, w - 8, h - 8, url(id + 'dot'), 5) +
    box(7, 7, w - 14, 99, ink, 4) +
    (loose ? clip(id + '-stripes', box(w - 163, 7, 156, 99, 'white', 3), stripes(w - 181, 116, 237, 13)) : '') +
    box(21, chatRailY - 1, w - 42, 2.4, ink) + readHead(21, chatRailY, w - 42, t, pink) +
    box(21, h - 49, w - 42, 2, ink) +
    (loose ? icon('forward', w - 40, h - 26, 1.05, ink) :
      icon('play', w - 34, h - 26, .76, ink));
};

export const barGeometry = ({width: w, height: h}: Box) => {
  const small = h < 80, inset = small ? 8 : 16;
  const y = small ? 8 : 15, bottom = small ? 10 : 21;
  return {small, x: inset, y, width: w - 2 * inset, height: h - y - bottom, band: small ? 0 : h < 108 ? 22 : 30};
};

export const band = (id: string, w: number, h: number, color: string, t: number, loose: boolean) => {
  const g = barGeometry({width: w, height: h});
  return steelCase(id, w, h) +
    box(g.x, g.y, g.width, g.height, cream, 2) +
    (loose ? box(g.x, g.y, g.width, g.height, url(id + 'dot'), 2) : '') +
    (g.small ? box(g.x, g.y, 7, g.height, color, 1) : box(g.x, g.y, g.width, g.band, color, 2)) +
    (g.small || !loose ? '' : screw(15, h - 12, .7) + screw(w - 15, h - 12, .7)) +
    readHead(27, h - (g.small ? 6 : 12), w - 54, t, color);
};

export const alertPose = (t: number, seconds: number) => {
  const enter = transport(t * seconds).in, exit = transport((1 - t) * seconds).out;
  return {progress: enter * exit, lift: (1 - enter) * 14 - (1 - exit) * 12};
};
// Keep the kit's entire writing rectangle clear, including under a short heading.
// Interactive names can also use the space below the small event stamp.
export const alertStampSpace = 40;
export const alertText = ({width: w, height: h}: Box, loose: boolean) => {
  // Leave 15 px between the stamp's trailing edge and the first possible stripe.
  const end = loose && w >= 700 ? 164 : 25;
  return {x: 26, y: 13, width: w - 26 - end - (loose ? alertStampSpace : 0), height: h - 31};
};
// The interactive amount aligns with the stamp below the heading.
export const alertStamp = (area: PanelSize) => ({x: area.x + area.width + 6, y: area.y, size: 30});
export const alertArt = (id: string, b: Box, event: EventId, t: number, seconds: number, loose = true) => {
  const {width: w, height: h} = b, color = colors[event];
  const {progress, lift} = alertPose(t, seconds);
  if (!progress) return '';
  const stamp = alertStamp(alertText(b, loose));
  return defs(id) + clip(id + '-crop', box(0, 0, w, h, 'white'), at(0, lift,
    group(progress, box(3, 5, w - 3, h - 5, black, 8) + box(3, 3, w - 9, h - 12, cream, 6, edge(ink, 5)) +
    box(5, 5, w - 13, h - 17, url(id + 'dot'), 4) +
    (loose ? box(stamp.x, stamp.y, stamp.size, stamp.size, color, 4) +
      icon(event, stamp.x + stamp.size / 2, stamp.y + stamp.size / 2, .78, ink) +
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
  const g = barGeometry(b);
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
      (loose ? speedMark(33, 21) : '') +
      box(25, h - 51, w - 54, 2, ink) + readHead(25, h - 50, w - 54, t, c) +
      icon('play', 37, h - 31, .62, ink);
  }
  return defs(id) + band(id, w, h, c, t, loose);
};

// The hardware cutout is independent of the moving read head.
export type Frame = Panel & {fit: 'window' | 'screen'; shape: 'rectangle' | 'circle'};
export const windowOf = ({width: w, height: h, fit, shape}: Frame) => {
  const screen = fit === 'screen';
  return {x: screen ? 16 : 0, y: screen ? 44 : 0, width: w - (screen ? 32 : 0), height: h - (screen ? 64 : 0), radius: shape === 'circle' ? w / 2 : 0};
};

// Window cases have 12 px sides. Only the grid's game case extends another
// 2 px on the right to meet the last event label at x = 1474.
export const frameWidth = ({fit, width, height}: Frame) =>
  fit === 'screen' ? width : width + (width === 1408 && height === 792 ? 26 : 24);

const trackInset = 18;
export const frameTrackLength = (w: number) => w - 2 * trackInset;

export const frameArt = (id: string, b: Frame, t: number) => {
  const {width, height, shape, ornaments, fit} = b;
  const loose = ornaments === 'tape';
  if (shape === 'circle') {
    const r = width / 2;
    return defs(id) + at(r, r,
      circle(0, 0, r + 14, 'none', edge(black, 28)) + circle(0, 0, r + 14, 'none', edge(P.steel, 24)) +
      circle(0, 0, r + 14, 'none', edge(url(id + 'case'), 20)) +
      at(0, 0, seq(loose ? 3 : 1, i => at(0, 0, box(-16, -r - 20, 32, 12, pink, 4), 1, i * 120)), 1, t * 360));
  }
  const screen = fit === 'screen', main = width >= 1160;
  const w = frameWidth(b), h = screen ? height : height + 64;
  const {width: ww, height: wh} = windowOf(b), x = screen ? 16 : 12, y = screen ? 44 : 42;
  const fascia = (d: number) => `M${d} ${d}H${w - d}V${h - d}H${d}Z M${x} ${y}h${ww}v${wh}h-${ww}Z`;
  const surround = (d: number, color: string) => path(fascia(d), color, ' fill-rule="evenodd"');
  // Only the silhouette has a half-pixel bevel. The clear cutout stays on whole pixels.
  const bezel = surround(.5, black) + surround(2, url(id + 'rim')) + surround(4, url(id + 'case')) +
    box(x - 3.5, y - 3.5, ww + 7, wh + 7, 'none', 0, edge('#dfd7ec', 2.8)) +
    box(x - 1, y - 1, ww + 2, wh + 2, 'none', 0, edge(black, 2));
  // The play path starts ten local units to the left of its anchor.
  const playX = 25, playScale = .62, inset = playX - 10 * playScale;
  const top = loose
    ? icon('play', playX, 21, playScale, sky) + label(main ? 'play' : 'capture', 45, 28, 18, cream) + speedMark(w - inset, 13, 1, 'right')
    : screw(22, 21, 1) + screw(w - 22, 21, 1);
  return defs(id) + at(screen ? 0 : -12, screen ? 0 : -42, bezel + top +
    readHead(trackInset, h - 12, frameTrackLength(w), t, sky));
};

export const stickerArt = (id: string, item: 'cassette' | 'mark' | 'transport', t: number) => {
  const sway = Math.sin(t * tau);
  const art = item === 'cassette' ? at(152, 150 + 6 * sway,
    at(-468, -265, cassette(id, t * 720)), .278, -11 + 2 * sway)
    : item === 'mark' ? at(152, 152, box(-128, -55, 256, 112, cream, 8, edge(ink, 6)) +
      clip(id + '-corner', box(-119, -46, 238, 70, 'white', 4), stripes(10, 31, 154, 10.5)) +
      line('M-106 -24H67M-106 4H22', ink, 3) +
      box(-106, 35, 68, 3, ink) + readHead(-106, 36, 68, t, pink) + icon('play', 96, 36, .51, ink), 1, -9 + 2 * sway)
    : at(152, 152, box(-137, -47, 274, 96, url(id + 'case'), 12, edge(black, 5)) +
      seq(3, i => at(i * 86 - 86, 0, box(-37, -35, 74, 70, ink, 5, edge('#716b81', 3)) +
        group(.56 + .44 * sweep(t, i / 3), icon((['play', 'pause', 'eject'] as const)[i], 0, 0, 1.58, [sky, gold, pink][i])))), 1, -7);
  return defs(id) + art;
};
