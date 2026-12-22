// The map behind the Pen Pal Post waiting screens, as SVG markup: a port of the approved drawing (TE-01 to
// TE-03, 2026-12-21), an original study of ours, drawn in code. Islands of invented places, the eight stamps,
// the thread that joins them and the paper plane on it. tests/pen-pal-map.test.ts compares the markup at
// STILL with the approved one's hash; what moves comes in through a MapMotion (map-motion.ts).
import {TAU} from '../../loop';
import {boxPath} from '../../overlays/post/art';
import {SEA_GROUPS, type MapMotion} from './map-motion';
import {mailMarkup, type Screen} from './map-mail';
import {REST, type Pose} from './pose';
import {C, SHADES, STAMPS, at, defs, ell, line, liveGrain, num, part, path, pine, shadow, shift, stamp, turn, type StampName} from './stamps';

const P = part(liveGrain);

/** Where the sea's small marks are; the grid lines and the shallows round the coasts have tones of their own. */
export const SEA: readonly (readonly [number, number])[] = [
  [80, 90], [430, 330], [300, 1040], [930, 820], [1000, 280], [1250, 330], [1330, 1040], [1470, 640], [1880, 560],
  [1870, 80], [60, 720], [460, 780], [1500, 480], [1230, 60], [860, 1050], [1880, 1040], [330, 60], [1700, 560],
];
const SEA_TONES = {grid: '#175052', mark: '#2B7577', shallow: '#17575A', dots: '#1C6264'} as const;
/** The canvas paints the flat sea under this: its grain and its grid. */
const SEA_FLOOR = liveGrain(boxPath({x: 0, y: 0, width: 1920, height: 1080}), SHADES.bg!, 'gv')
  + line([240, 720, 1200, 1680].map((x) => `M${x} 0Q${x + 40} 540 ${x} 1080`).join('') + [270, 810].map((y) => `M0 ${y}Q960 ${y - 36} 1920 ${y}`).join(''), 3, SEA_TONES.grid);
const seaMarks = (sea: MapMotion['sea']) => SEA.map(([x, y], i) =>
  shift(sea[i % SEA_GROUPS]!, line(`M${x - 22} ${y}q11 -11 22 0t22 0M${x - 8} ${y + 14}q9 -9 18 0t18 0`, 5, SEA_TONES.mark))).join('');

type Island = {x: number; y: number; R: number; h: readonly [number, number, number]; ph: number; tone: string; on: string};
/** A closed curve from three harmonics, so every coast is different and repeatable; `k` grows it. */
const coast = ({R, h: [a, b, c], ph}: Island, k = 1) => 'M' + Array.from({length: 72}, (_, i) => {
  const t = i / 72 * TAU, r = R * k * (1 + a * Math.sin(2 * t + ph) + b * Math.sin(3 * t + ph * 2.1) + c * Math.sin(5 * t + ph * 0.7));
  return `${(Math.cos(t) * r).toFixed(1)} ${(Math.sin(t) * r * 0.72).toFixed(1)}`;
}).join('L') + 'z';
const hill = (x: number, y: number, s: number) => at(x, y, 0, s, P('M-34 0C-26 -34 26 -34 34 0z', 'mint', {g: 'gh', w: 6 / s}) + line('M-6 -14q8 -6 16 0', 4 / s));
const hut = (x: number, y: number, s: number, roof: string) => at(x, y, 0, s,
  P('M-18 0V-22H18V0z', 'paper', {g: 0, w: 6 / s}) + P('M-26 -20L0 -44L26 -20z', roof, {g: 0, w: 6 / s}) + P('M-6 0V-13H6V0z', 'ink', {g: 0, w: 0}));
const tuft = (x: number, y: number) => line(`M${x} ${y}l-5 -9M${x} ${y}v-11M${x} ${y}l5 -9`, 4);
const ISLANDS: readonly Island[] = [
  {x: 330, y: 560, R: 270, h: [0.14, 0.08, 0.04], ph: 0.6, tone: 'leaf',
    on: pine(P, 60, -112, 0.95) + pine(P, 98, -96, 1.15) + pine(P, 132, -108, 0.9) + hill(70, 40, 1.1) + hut(130, 70, 1, 'coral') + tuft(20, 96) + tuft(170, 10)},
  {x: 820, y: 250, R: 250, h: [0.2, 0.07, 0.05], ph: 2.4, tone: 'mint',
    on: hill(120, 24, 0.9) + tuft(60, -60) + tuft(-120, 60) + hut(176, -20, 0.8, 'sky')},
  {x: 1560, y: 220, R: 260, h: [0.12, 0.1, 0.05], ph: 4.1, tone: 'leaf',
    on: pine(P, -170, 60, 1) + pine(P, -136, 78, 1.2) + hill(-60, 110, 1) + tuft(-196, 0)},
  {x: 1640, y: 850, R: 300, h: [0.16, 0.06, 0.05], ph: 5.3, tone: 'paper',
    on: hill(-150, 60, 1) + line('M-210 -40q18 -9 36 0M-120 -110q18 -9 36 0M-60 130q18 -9 36 0', 5) + hut(-70, -70, 1, 'gold') + tuft(-10, 100)},
  {x: 720, y: 930, R: 330, h: [0.1, 0.09, 0.04], ph: 1.5, tone: 'mint',
    on: tuft(-250, -20) + hill(-220, 60, 1.1) + pine(P, 250, -34, 1) + pine(P, 284, -18, 1.2) + tuft(200, 60)},
];
/** From the water up: the dotted line, the shallows, the shadow, the beach, the land and what stands on it. */
const island = (land: Island) => at(land.x, land.y, 0, 1, path(coast(land, 1.2), 'none', SEA_TONES.dots, 5, 'stroke-dasharray="2 17"')
  + path(coast(land, 1.1), SEA_TONES.shallow) + at(8, 12, 0, 1, path(coast(land), C.bgDark))
  + P(coast(land), land.tone === 'paper' ? 'gold' : 'paper', {g: 0}) + P(coast(land, 0.92), land.tone, {g: 'gd', w: 5}) + land.on);
const ISLANDS_MARKUP = ISLANDS.map(island).join('');

const COMPASS_DISC = at(6, 9, 0, 1, path(ell(0, 0, 104), C.bgDark)) + P(ell(0, 0, 104), 'paper', {g: 'gd'})
  + path(ell(0, 0, 84), 'none', C.ink, 4, 'stroke-dasharray="3 13"');
const COMPASS_POINTS = [45, 135, 225, 315].map((a) => at(0, 0, a, 0.62, P('M0 -98L18 -18L0 0L-18 -18z', 'sky', {g: 0, w: 8}))).join('')
  + [0, 90, 180, 270].map((a) => at(0, 0, a, 1, P('M0 -92L20 -20L0 0z', 'coral', {g: 0, w: 5}) + P('M0 -92L-20 -20L0 0z', a ? 'blush' : 'gold', {g: 0, w: 5}))).join('');
const COMPASS_PIN = P(ell(0, 0, 11), 'paper', {g: 0, w: 5});
const compass = (needle: number) => at(196, 916, 12, 1, COMPASS_DISC + turn(needle, 0, 0, COMPASS_POINTS) + COMPASS_PIN);

/** Centre x and y, width, rotation in degrees. */
export type Place = readonly [number, number, number, number];
/** The eight stamps, back to front: 190 to 430 px wide, so the ring never reads as a row. */
export const PLACES: Record<StampName, Place> = {
  yarn: [600, 938, 430, 5], fruit: [1130, 952, 270, -7], cactus: [1690, 800, 330, 8], radio: [1770, 330, 330, -7],
  bloom: [1440, 176, 196, 9], comet: [1080, 130, 300, -5], peak: [600, 158, 390, 4], light: [176, 330, 320, -8],
};
/** The cactus stamp on the `starting` envelope. It is glued: it never plays its gesture. */
const GLUED: Place = [1322, 446, 118, 5];
const placed = (name: StampName, [x, y, width, rotation]: Place, id: string, pose: Pose) => {
  const {w, h} = STAMPS[name];
  return at(x, y, rotation, width / w, `<g transform="translate(${-w / 2} ${-h / 2})">${shadow(name)}${stamp(name, {grain: liveGrain, pose, id})}</g>`);
};

type Point = readonly [number, number];
/** The thread from place to place, behind the stamps: one cubic a leg, each from the end of the one before. */
const START: Point = [806, 1010];
const BENDS: readonly (readonly [Point, Point, Point])[] = [
  [[890, 1066], [960, 900], [1130, 952]], [[1300, 1010], [1400, 820], [1690, 800]], [[1900, 640], [1560, 560], [1770, 330]],
  [[1640, 120], [1600, 300], [1440, 176]], [[1300, 60], [1260, 250], [1080, 130]], [[900, 30], [860, 300], [600, 158]],
  [[380, 60], [420, 420], [176, 330]],
];
const LEGS = BENDS.map((bend, i) => [BENDS[i - 1]?.[2] ?? START, ...bend] as const);
export const ROUTE = `M${START.join(' ')}` + BENDS.map(([a, b, c]) => `C${a.join(' ')} ${b.join(' ')} ${c.join(' ')}`).join('');
const ROUTE_MARKUP = line(ROUTE, 18) + line(ROUTE, 8, C.paper);

/** Where the plane is on each screen: the leg of the route, and how far into it. */
export const PLANE_SPOTS: Record<Screen, {leg: number; t: number}> = {starting: {leg: 0, t: 0.3}, brb: {leg: 2, t: 0.7}, ending: {leg: 6, t: 0.6}};
/** A leg's point and its speed there, both per unit of t. */
const onLeg = (leg: number, t: number) => {
  const [a, b, c, d] = LEGS[leg]!, u = 1 - t;
  const point = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
  const speed = (i: 0 | 1) => 3 * u * u * (b[i] - a[i]) + 6 * u * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i]);
  return {x: point(0), y: point(1), vx: speed(0), vy: speed(1)};
};
/** The t that is `px` of thread away from `t`, in short midpoint steps. */
const walk = (leg: number, t: number, px: number) => {
  const steps = 16, pace = (at: number) => { const {vx, vy} = onLeg(leg, at); return px / steps / Math.hypot(vx, vy); };
  let here = t;
  for (let i = 0; i < steps; i++) here += pace(here + pace(here) / 2);
  return here;
};
/** From the plane's place to its nose, in px. */
const NOSE = 58 * 1.3;
/** How much of the thread's bend the plane takes: enough to keep its nose by the thread, and still a light turn. */
const BEND = 0.6;
/** Degrees from a point of the leg to the one a nose further on. */
const ahead = (leg: number, t: number) => {
  const here = onLeg(leg, t), there = onLeg(leg, walk(leg, t, NOSE));
  return Math.atan2(there.y - here.y, there.x - here.x) / TAU * 360;
};
/** The plane's place, its heading in degrees, and whether it is mirrored to keep its keel down. */
export const planeAt = (screen: Screen, {along, turn: off}: MapMotion['plane']) => {
  const {leg, t} = PLANE_SPOTS[screen], home = onLeg(leg, t), moved = walk(leg, t, along), now = onLeg(leg, moved);
  // At rest it lies along the thread at its own place, as approved. Moving, it turns with the stretch up to its
  // nose: turning with the thread at its place alone points the nose off it where the route bends.
  const rest = Math.atan2(home.vy, home.vx) / TAU * 360, bend = BEND * (ahead(leg, moved) - ahead(leg, t));
  // The approved screens round the resting place to a tenth; the motion is added to it unrounded.
  const from = (value: number, change: number) => num(Number(value.toFixed(1)) + change);
  return {x: from(home.x, now.x - home.x), y: from(home.y, now.y - home.y), heading: from(rest, bend + off), mirrored: Math.abs(rest) > 90};
};
const PLANE = at(6, 10, 0, 1, path('M58 0L-52 -38L-30 0L-52 34z', C.bgDark)) + P('M58 0L-52 -40L-28 -2z', 'paper', {g: 0})
  + P('M58 0L-28 -2L-34 32z', 'sky', {g: 0}) + P('M58 0L-28 -2L-56 22z', 'paper', {g: 'gh'});
const plane = (screen: Screen, motion: MapMotion['plane']) => {
  const {x, y, heading, mirrored} = planeAt(screen, motion);
  return `<g transform="translate(${x} ${y}) rotate(${heading}) scale(1.3 ${mirrored ? -1.3 : 1.3})">${PLANE}</g>`;
};

/** A whole screen, as the content of one 1920×1080 SVG over the flat sea colour. `id` starts every clip path's name. */
export const mapMarkup = (screen: Screen, motion: MapMotion, id = `pen-pal-${screen}`) =>
  `<defs>${defs}</defs>` + SEA_FLOOR + seaMarks(motion.sea) + ISLANDS_MARKUP + compass(motion.needle) + ROUTE_MARKUP
  + (Object.keys(PLACES) as StampName[]).map((name) => placed(name, PLACES[name], `${id}-${name}`, motion.poses[name])).join('')
  + mailMarkup(screen, `${id}-envelope`, screen === 'starting' ? placed('cactus', GLUED, `${id}-glued`, REST) : '')
  + plane(screen, motion.plane);
