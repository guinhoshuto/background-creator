// The `ending` screen: a rainbow sun behind the sideboard, its cream disc left blank for the streamer's text.
// Coordinates are px of the 1920×1080 stage.
import {circle, colorOf, group, inkOf, keepArt, outline, path, roundRectPath} from '../../overlays/sunday-groove/ink';
import {COOL, CREAM, DEEP, MAIN, WARM, type Scheme} from '../../overlays/sunday-groove/palette';
import {arcsAt, record, recordAt} from '../../overlays/sunday-groove/parts';
import {bloomAt, bouquet, cones, doorArcs, lamp, readRoom, roomScene, sideboard, sleeveAt, speaker, vase, type Bloom, type Sleeve} from './furniture';
import {petalLayers, petalScene} from './petals';
import type {Screen} from './screen';

const RECORD = {x: 188, y: 168, radius: 104} as const;
const HUNG: Sleeve = {tone: 'cool', x: 1637, y: 66, size: 187, tilt: 6};

/** The sideboard hides the sun's foot. `disc` is the blank face, to the middle of its contour. */
const SUN = {x: 960, y: 544, radius: 512, band: 56, line: 8} as const;
const DISC = {radius: 292, line: 9} as const;
const SUN_SHADOW = {x: 972, y: 558, radius: 520} as const;

/** Sleeves lying flat, from the sideboard up. */
const STACK = [
  {x: 356, y: 846, width: 270, tint: COOL}, {x: 372, y: 822, width: 250, tint: MAIN}, {x: 350, y: 798, width: 262, tint: WARM},
  {x: 380, y: 774, width: 236, tint: CREAM}, {x: 362, y: 750, width: 256, tint: DEEP},
] as const;
/** On top of the stack. */
const FLOWER: Bloom = {x: 486, y: 706, radius: 60, sticker: 8, tilt: 0, direction: -1, colors: [MAIN, CREAM, WARM, COOL]};

const still = keepArt('ending', (scheme: Scheme) => ({
  back: group(RECORD.x, RECORD.y, 0, 1, record(scheme, RECORD.radius, MAIN, WARM).body),
  front: circle(SUN.x, SUN.y, DISC.radius, colorOf(scheme, CREAM), outline(inkOf(scheme), DISC.line)) + speaker(scheme)
    + STACK.map(({x, y, width, tint}) => path(roundRectPath(x, y, width, 22, 5), colorOf(scheme, tint), inkOf(scheme), 6)).join('')
    + lamp(scheme) + vase(scheme) + sideboard(scheme),
}));

export const ending: Screen = {
  text: {x: 730, y: 409, width: 460, height: 270},
  face: {x: 672.5, y: 256.5, width: 575, height: 575},
  scene: ({seed}, clock) => [...roomScene(clock), ...petalScene(seed, clock)],
  layers: (props, scene, clock) => {
    const {scheme} = props, room = readRoom(scene), {behind, ahead} = petalLayers(props, scene, ending.face);
    return {
      ...still(scheme),
      moving: recordAt({body: '', label: record(scheme, RECORD.radius, MAIN, WARM).label}, RECORD.x, RECORD.y, room.record)
        + sleeveAt(scheme, HUNG, clock) + behind + circle(SUN_SHADOW.x, SUN_SHADOW.y, SUN_SHADOW.radius, inkOf(scheme))
        + arcsAt(scheme, {...SUN, colors: [MAIN, WARM, COOL, DEEP]}, room.arcs),
      over: cones(scheme, room.cone) + bloomAt(scheme, FLOWER, room.flower) + bouquet(scheme, room.flower) + doorArcs(scheme, room.arcs) + ahead,
    };
  },
};
