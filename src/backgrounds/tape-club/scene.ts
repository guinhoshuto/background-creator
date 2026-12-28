import {createSeededRandom} from '../../loop';
import {floatingTape} from '../../overlays/tape-club/cassette';
import {alpha, at, box, circle, clip, defs, edge, gradient, group, lanes, line, n, P, path, pattern, seq, smooth, stripes, tau, url, type Transport} from '../../overlays/tape-club/print';

export const scenes = ['signal', 'feature', 'waiting', 'break', 'ending'] as const;
export type Scene = typeof scenes[number];

const {pink, sky, ink, cream, black} = P;
const horizon = 748;
const sunsetDefs = '<defs>' + gradient('dusk', ['#151338', '#37216f', '#9e3280', '#ef4676', '#ff9559']) +
  gradient('apricot', ['#fff19d', '#ffcb57', '#ff723c', '#ff3467', '#f01184']) +
  gradient('ground', ['#402060', '#1a1431', '#100d21']) +
  gradient('foil', ['#312538', '#965262', '#f9ae66', '#8d3e57', '#271d3c'], true) +
  '<radialGradient id="flare"><stop stop-color="#ffa42f"/><stop offset=".64" stop-color="#ff366e" stop-opacity=".62"/><stop offset="1" stop-color="#ff366e" stop-opacity="0"/></radialGradient>' +
  pattern('scan', 4, 4, box(0, 0, 4, 1, '#070612', 0, alpha(.18))) + '</defs>';

const palm = (x: number, y: number, k: number, lean: number, seed: number, wind: number) => {
  const r = createSeededRandom(seed);
  const leaves = seq(14, i => {
    const a = 2.86 + i * .27 + (r() - .5) * .12;
    const length = (i < 4 || i > 10 ? 154 : 131) * (.75 + r() * .36);
    const fall = (i < 4 || i > 10 ? 110 : 65) * (.73 + r() * .5);
    const bend = 24 + r() * 16;
    const point = (t: number, offset = 0) =>
      n(Math.cos(a) * length * t + Math.sin(a) * offset * .5) + ' ' + n(Math.sin(a) * length * t + fall * t * t - bend * Math.sin(Math.PI * t) + offset);
    // Each leaf turns at the crown as one rigid cutout. The stem and fronds always meet.
    const rib = 'M0 0' + seq(15, j => 'L' + point((j + 1) / 15, -2 * Math.sin((j + 1) * Math.PI / 15)));
    const fringe = seq(16, j => {
      const t = (16 - j) / 17, m = Math.sin(Math.PI * t) ** .65;
      const d = (12 + r() * 13) * m;
      return 'Q' + point(t + .075, d * .5) + ' ' + point(t + .12 * m, d) +
        'Q' + point(t + .01, d * .63) + ' ' + point(t - .03, (j % 5 ? 4 + 4 * r() : 2) * m);
    });
    return at(0, 0, path(rib + fringe + 'Z', '#0e0b20') + line(rib, pink, .87, alpha(.7)), 1, wind * (i % 2 ? 1 : 1.7));
  });
  return at(x, y, path('M-4 -5Q-11 210 -17 568H17Q10 210 4 -5Z', '#100c21', edge('#a72f6b', 1.2)) +
    seq(19, i => line(`M-${4 + .6 * i} ${15 + 24 * i}l${6 + 1.2 * i} -3`, '#472444', 1.1)) + leaves, k, lean);
};

const sun = (x: number, t: number, seed: number) => {
  const r = createSeededRandom(seed);
  return box(0, 0, 1920, horizon, url('dusk')) +
    seq(66, i => {
      const a = 22 + r() * 1860, b = 12 + r() * 428;
      const scale = 1 + r() ** 6 * 7;
      return group(.68 + .23 * Math.sin(t * tau * 2 + i), at(a, b,
        path('M0 -1Q.1 -.1 1 0Q.1 .1 0 1Q-.1 .1 -1 0Q-.1 -.1 0 -1', i % 5 ? cream : sky), scale));
    }) + at(x, 404,
      circle(0, 0, 613, url('flare')) + circle(0, 0, 398, '#fc7782', alpha(.15)) +
      circle(0, 0, 373, '#fcb472', alpha(.19)) +
      clip('sun', circle(0, 0, 346, 'white'), box(-350, -350, 700, 700, url('apricot')) +
        seq(7, i => box(-350, -46 + i * 56, 700, 5 + i * 5, '#45194e'))) +
      // A ticked winding scale, with one active splice, orbits the sun.
      at(0, 0, seq(100, i => at(0, 0, box(-1.8, -373, 3.6, i % 5 ? 6 : 17, i ? '#ffe6b0' : sky, 1, alpha(i % 5 ? .35 : .82)), 1, i * 3.6)), 1, 360 * t));
};

const mountains = (mirror: boolean) => at(mirror ? 1920 : 0, 0,
  '<g transform="scale(' + (mirror ? -1 : 1) + ' 1)">' +
  path('M0 648L132 592L210 635L375 530L544 674L633 621L907 748H0Z', '#25183d') +
  seq(7, j => {
    const d = 1 - Math.pow(1 - j / 7, 1.6);
    return line(`M0 ${648 + d * 100}L132 ${592 + d * 156}L210 ${635 + d * 113}L375 ${530 + d * 218}L544 ${674 + d * 74}L633 ${621 + d * 127}L907 748`,
      j ? '#8656cb' : sky, j ? 1.7 : 3.5);
  }) + line('M375 530V748M544 674V748M210 635V748M633 621V748M375 530L210 748M375 530L544 748M132 592L53 748M132 592L210 748', '#c46ae9', 1.5) + '</g>');

const plane = (t: number) => box(0, horizon, 1920, 340, url('ground')) + line('M0 748H1920', sky, 6) +
  seq(36, i => line(`M963 752L${i * 210 - 2712} 1090`, i % 2 ? '#7b42df' : '#5032a1', 2.2)) +
  seq(10, i => {
    const k = ((i + 10 + t * 2) % 10) / 10;
    return box(0, horizon + 7 + 421 * k * k, 1920, 1.25 + k * 3, i % 2 ? pink : P.plum, 0, alpha(.85 * smooth(k * 6)));
  });

// A 74 px ribbon: the two 96 px bends put its inside edge 59 px from each pin.
// Both spans meet the bends on the tangent. A marked segment identifies a splice.
const tapePath = 'M2130 233C1918 240 1817 298 1711.412 466.872A96 96 0 0 1 1630 512C1378 512 530 480 322.292 654.46A96 96 0 0 0 384 824C742 824 901 916 1152 987S1618 1052 2050 856';
const guide = (x: number, y: number, turn: number) => at(x, y,
  circle(0, 0, 61, black, edge('#ff9771', 3)) + circle(0, 0, 55, url('foil')) + circle(0, 0, 42, ink) +
  circle(0, 0, 27, '#d3b3af') + circle(0, 0, 17, '#483145') + circle(0, 0, 9, black) +
  seq(3, i => at(0, 0, circle(0, -34, 4, cream), 1, i * 120)), 1, turn);
const ribbon = (t: number) => {
  const pitch = tau * 96;
  const length = [18, 8, 16, 15, 11];
  let start = pitch * (2 * t + .34);
  const splice = lanes.map((color, i) => {
    const offset = start;
    start += length[i] + 3;
    return line(tapePath, color, 47, ` stroke-dasharray="${length[i]} ${n(pitch - length[i])}" stroke-dashoffset="${n(-offset)}"`);
  }).join('');
  return line(tapePath, black, 74) + line(tapePath, '#be6b77', 65) + line(tapePath, '#402430', 60) +
    line(tapePath, '#2b1d30', 53) + splice + line(tapePath, '#f3ac93', 8, alpha(.07)) +
    guide(384, 728, -720 * t) + guide(1630, 416, 720 * t);
};

const signal = (t: number) =>
  box(0, 0, 1920, 1080, '#14131f') +
  at(-760, 860, stripes(0, 0, 3760, 111) +
    at(0, 0, seq(15, i => group(i % 3 ? .075 : .15, box((i + t * 3) % 15 * 284 - 600, 0, 36, 555, cream))), 1, -32)) +
  box(0, 0, 1920, 1080, '#0e0c1e', 0, alpha(.23)) + box(0, 0, 1920, 1080, url('scan'));

export const scenePose = (scene: Scene, phase: number) => {
  const pause = scene === 'break', end = scene === 'ending';
  const release = end ? smooth((phase - .64) / .12) * smooth((.98 - phase) / .08) : 0;
  const state: Transport = pause ? 'pause' : end ? release > .5 ? 'eject' : 'rewind' : 'play';
  // The cassette stops before the spring lifts it. The tape advances only whole turns.
  const travel = pause ? 0 : end ? -2 * smooth((phase - .04) / .56) : phase;
  return {state, travel, release};
};

export const sceneAt = (scene: Scene, t: number, seed: number) => {
  if (scene === 'signal') return sunsetDefs + signal(t);
  const {state, travel, release} = scenePose(scene, t);
  const feature = scene === 'feature', wind = Math.sin(t * tau);
  const night = scene === 'ending' ? .36 : scene === 'break' ? .21 : 0;
  return defs('tv') + sunsetDefs + sun(feature ? 739 : 688, travel, seed) + mountains(false) + mountains(true) + plane(travel) +
    box(0, 0, 1920, 1080, '#150d49', 0, alpha(night)) +
    palm(216, 282, 2.05, 8, 611, wind) + palm(1718, 264, 2.18, -7, 407, -wind) + palm(1878, 516, 1.54, -9, 405, wind) +
    box(0, 0, 1920, 1080, url('scan')) + ribbon(travel) +
    floatingTape('tv', t, state, feature ? 1090 : 1333, (feature ? 624 : 598) - 99 * release,
      feature ? 1 : .92, (feature ? -10 : -8) + 4 * release, 720 * travel);
};
