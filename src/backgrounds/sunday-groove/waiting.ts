// The `waiting` screen: a TV on the sideboard, its picture left blank for the streamer's text. Coordinates are px of the 1920×1080 stage.
import {circle, colorOf, group, inkOf, keepArt, mix, outline, path, roundRectPath, shadeOf, wood, WOOD} from '../../overlays/sunday-groove/ink';
import {COOL, CREAM, MAIN, WARM, type Scheme} from '../../overlays/sunday-groove/palette';
import {cloth, record, recordAt} from '../../overlays/sunday-groove/parts';
import {bouquet, cones, doorArcs, lamp, readRoom, roomScene, sideboard, sleeveAt, speaker, standing, vase, type Sleeve} from './furniture';
import {petalLayers, petalScene} from './petals';
import type {Screen} from './screen';

const TV = {x: 540, y: 326, width: 840, height: 486} as const;
/** The dark glass, to the middle of its 6 px contour. */
const GLASS = {x: 586, y: 372, width: 600, height: 394, radius: 54, line: 6} as const;

/** Flat on the wall. */
const RECORDS = [{x: 214, y: 236, radius: 128, label: MAIN, accent: WARM, at: 10}, {x: 452, y: 150, radius: 84, label: COOL, accent: CREAM, at: 60}] as const;
const HUNG: readonly Sleeve[] = [{tone: 'main', x: 1517, y: 92, size: 203, tilt: 5}, {tone: 'warm', x: 1712, y: 259, size: 157, tilt: -6}];
/** Leaning by the TV: they stop short of its glass, shadow included. */
const LEANING: readonly Sleeve[] = [{tone: 'cool', x: 327, y: 646, size: 215, tilt: 6}, {tone: 'warm', x: 394, y: 700, size: 168, tilt: -7}];
const LEANING_RECORD = {x: 466, y: 742, radius: 96} as const;

const tv = (scheme: Scheme) => {
  const {x, y, width, height} = TV, ink = inkOf(scheme), cream = colorOf(scheme, CREAM);
  const rods = 'M960 330L820 122M960 330L1096 96', legs = 'M640 790L612 872M1280 790L1308 872';
  const knob = (tint: typeof MAIN | typeof WARM, top: number, dx: number, dy: number) =>
    circle(1290, top, 38, colorOf(scheme, tint), outline(ink, 6)) + path(`M1290 ${top}l${dx} ${dy}`, 'none', ink, 7);
  return path(rods, 'none', ink, 16) + path(rods, 'none', cream, 6)
    + circle(820, 122, 13, colorOf(scheme, MAIN), outline(ink, 5)) + circle(1096, 96, 13, colorOf(scheme, MAIN), outline(ink, 5))
    + path('M900 338a60 44 0 0 1 120 0z', colorOf(scheme, WARM), ink, 7)
    + path(legs, 'none', ink, 30) + path(legs, 'none', mix(WOOD, '#000000', 0.1), 16)
    + path(roundRectPath(x + 12, y + 14, width, height, 44), ink, ink, 8) + wood(roundRectPath(x, y, width, height, 44), TV, scheme)
    + path(roundRectPath(566, 352, 640, 434, 40), cream, ink, 6)
    + path(roundRectPath(1230, 360, 120, 418, 18), mix(cream, shadeOf(scheme, CREAM), 0.35), ink, 6)
    + knob(MAIN, 422, 18, -24) + knob(WARM, 526, -22, -20) + cloth({x: 1246, y: 590, width: 88, height: 158}, 10, scheme, 5)
    + path(roundRectPath(GLASS.x, GLASS.y, GLASS.width, GLASS.height, GLASS.radius), mix(ink, '#000000', 0.25), ink, GLASS.line)
    // The light on the glass follows its corner, between the edge and the text.
    + path('M594.5 536V426a45.5 45.5 0 0 1 45.5 -45.5H728', 'none', '#FFFFFF', 8, 'opacity=".16"');
};

const still = keepArt('waiting', (scheme: Scheme) => ({
  back: RECORDS.map(({x, y, radius, label, accent}) => group(x, y, 0, 1, record(scheme, radius, label, accent).body)).join(''),
  front: tv(scheme) + speaker(scheme) + lamp(scheme) + vase(scheme) + sideboard(scheme),
}));

export const waiting: Screen = {
  text: {x: 612, y: 398, width: 548, height: 342},
  face: {x: 589, y: 375, width: 594, height: 388},
  scene: ({seed}, clock) => [...roomScene(clock), ...petalScene(seed, clock)],
  layers: (props, scene, clock) => {
    const {scheme} = props, room = readRoom(scene), {behind, ahead} = petalLayers(props, scene, waiting.face);
    const labels = RECORDS.map(({x, y, radius, label, accent, at}) => recordAt({body: '', label: record(scheme, radius, label, accent).label}, x, y, at + room.record));
    const {x, y, radius} = LEANING_RECORD;
    return {
      ...still(scheme),
      moving: labels.join('') + HUNG.map((one) => sleeveAt(scheme, one, clock)).join('') + behind,
      over: cones(scheme, room.cone)
        + standing(recordAt(record(scheme, radius, CREAM, MAIN), x, y, room.record) + LEANING.map((one) => sleeveAt(scheme, one, clock)).join(''))
        + bouquet(scheme, room.flower) + doorArcs(scheme, room.arcs) + ahead,
    };
  },
};
