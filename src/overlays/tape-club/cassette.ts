import {label} from './lettering';
import {alpha, at, box, circle, clip, colors, edge, group, icon, line, n, P, path, screw, seq, speedMark, stripes, tau, url, type EventId, type Transport} from './print';

/** Face in units of 0.2 mm. The lip of the bottom shell is seen beyond this projection. */
export const face = {width: 935, height: 515, thickness: 22};
const {ink, black, cream, sky, pink, gold} = P;

/** A smooth white flange with three kidney-shaped reliefs, never teeth. The flange
 * and its tape pack rotate behind a stationary piece of smoked acrylic. */
export const spool = (x: number, y: number, scale: number, turn: number, wound: number) => at(x, y,
  circle(0, 0, 139, '#666475') + circle(0, 0, 136, '#b6b4b7') + circle(0, 0, 130, '#c7c4bd') +
  circle(0, 0, wound + 2, '#17151f') + circle(0, 0, wound, '#352b35') +
  seq(6, i => circle(0, 0, wound - 3 - 3 * i, 'none', edge(i % 2 ? black : '#a07057', 1.2) + alpha(.53))) +
  circle(0, 0, 63, black) + circle(0, 0, 59, '#968d91') + circle(0, -2, 57, cream) +
  '<g data-reel="1" transform="rotate(' + n(turn) + ')">' + seq(3, i => at(0, 0,
    path('M-22 -39Q0 -52 22 -39Q29 -34 21 -28Q0 -15 -21 -28Q-29 -34 -22 -39Z', '#564e59') +
    line('M-20 -37Q0 -47 20 -37', black, 3) + circle(0, 37, 4.8, '#beaeb1'), 1, i * 120)) +
    box(-6, -56, 12, 8, pink, 2) + '</g>' +
  circle(0, 0, 18, '#cfbfac') + circle(0, 0, 11, black) + circle(0, 0, 5.2, '#857989'),
  scale);

export const glass = (id: string, x: number, y: number, w: number, h: number, inside: string) =>
  box(x - 6, y - 5, w + 12, h + 13, '#676075', 21) +
  box(x - 6, y - 8, w + 12, h + 13, black, 21) +
  clip(id, box(x, y, w, h, 'white', 16),
    box(x, y, w, h, url(id.split('-')[0] + 'glass')) + inside +
    at(x, y, path(`M0 0H${w * .76}L0 ${h * .65}Z M${w * .84} 0H${w * .91}L0 ${h * .78}V${h * .72}Z`, '#e7ecff', alpha(.1))) +
    box(x + 1, y + 1, w - 2, h - 2, 'none', 16, edge('#d2d5eb', 3) + alpha(.4)));

export const cassetteLabel = (id: string, state: Transport | EventId, small: boolean) => {
  const event = Object.hasOwn(colors, state);
  const accent = event ? colors[state as EventId] : ({play: sky, pause: gold, rewind: pink, eject: cream} as const)[state as Transport];
  return box(299, 111, 337, 296, black, 6) + box(303, 115, 329, 288, cream, 4) +
    box(303, 115, 329, 288, url(id + 'dot'), 4) +
    clip(id + '-print', box(303, 115, 329, 288, 'white', 4), stripes(229, small ? 362 : 409, 573, 24)) +
    (small ? '' : label('club', 317, 171, 47, ink) + label('video', 321, 202, 18, ink) +
      line('M320 219H454', ink, 2.5) + label('format', 320, 243, 14, ink)) +
    (event || small
      ? box(319, 131, 148, 124, accent, 10, edge(ink, 8)) + icon(state, 393, 194, 3.05, ink)
      : box(483, 344, 136, 46, ink, 3) + icon(state, 506, 367, .85, accent) + label(state as Transport, 529, 375, 23, accent));
};

export const cassette = (id: string, turn: number, state: Transport | EventId = 'play', small = false) => {
  const {width: w, height: h, thickness: d} = face;
  const key = (x: number, index: number) => glass(id + '-window' + index, x - 101, 126, 202, 268,
    spool(x + (index ? -11 : 11), 260, 1, turn * (index ? 1.5 : 1), index ? 86 : 129));
  return box(0, d, w, h, black, 13, edge(black, 5)) +
    box(9, 485, w - 18, 43, '#282432', 9) + box(75, 496, w - 150, 32, url(id + 'grip')) +
    box(0, 0, w, h, url(id + 'case'), 12, edge(black, 6)) +
    box(4, 3, w - 8, h - 6, 'none', 10, edge(url(id + 'rim'), 4)) +
    box(4, 7, w - 8, 78, '#161521', 8) + box(8, 6, w - 16, 70, '#373543', 6) +
    box(13, 11, w - 26, 4, '#817889', 2) +
    box(28, 24, 879, 38, black, 6) + box(40, 28, 855, 27, url(id + 'grip')) +
    box(411, 23, 113, 39, '#22202a') + path('M443 51L468 30L492 51Z', '#8c8693') +
    line('M8 79H927', black, 7) + line('M11 85H924', '#676476', 2.7) +
    seq(2, i => box(i ? 897 : 8, 76, 30, 26, black, 3) + box(i ? 900 : 11, 79, 24, 15, '#655f6c', 2)) +
    box(29, 99, 877, 323, black, 18) + box(34, 104, 867, 313, '#292735', 14, edge('#5e586a', 2)) +
    key(158, 0) + key(777, 1) +
    seq(2, i => at(i ? 649 : 270, 144, seq(17, j => box(0, 14 * j, j % 4 ? 7 : 15, j % 4 ? 2 : 4, '#c6b9ad', 1)), 1, 0)) +
    cassetteLabel(id, state, small) +
    box(52, 439, 827, 55, '#0b0a13', 7) + box(55, 443, 821, 48, '#292834', 5) +
    box(62, 448, 235, 35, url(id + 'grip'), 3) + box(634, 448, 236, 35, url(id + 'grip'), 3) +
    box(301, 447, 329, 38, '#414051', 4) + speedMark(325, 456, 1.2) +
    (!small ? label('speed', 459, 475, 23, cream) : '') +
    screw(26, 467, 1.6) + screw(909, 467, 1.6);
};

export const floatingTape = (id: string, phase: number, state: Transport, x: number, y: number, size: number, angle: number, turn: number) => {
  const lift = Math.sin(phase * tau);
  return group(.54, at(x, 934, `<ellipse rx="${n(452 * size - 24 * lift)}" ry="37" fill="#060612"/>`)) +
    at(x, y + 11 * lift, at(-face.width / 2, -face.height / 2, cassette(id, turn, state)), size, angle + .85 * lift);
};
