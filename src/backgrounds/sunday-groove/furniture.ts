// The furniture of the listening room, which more than one screen uses: the speaker, the lamp, the vase, the sideboard,
// and what hangs on the wall. Coordinates are px of the 1920×1080 stage. The still drawing of a piece and what moves
// on it are two functions, because they go to different layers (screen.ts).
import {
  boxPath, circle, clip, colorOf, group, inkOf, keepArt, mix, newId, outline, path, rect, roundRectPath, tidy, wood, WOOD, type Box,
} from '../../overlays/sunday-groove/ink';
import {arcShift, beatAt, flowerAngle, recordAngle, type Clock} from '../../overlays/sunday-groove/motion';
import {COOL, CREAM, DEEP, MAIN, WARM, type Scheme, type Tint, type Tone} from '../../overlays/sunday-groove/palette';
import {arcsAt, cloth, flower, flowerAt, squareSleeve, squareSleeveAt, type FlowerSpec} from '../../overlays/sunday-groove/parts';
import {STAGE, readScene, type SundayGrooveElement} from './screen';

// ---- what the furniture of every screen does

/** The dome and the cap of a speaker's cone, as shares of its radius: at rest, and what a beat adds. */
export const CONE = {dome: 0.5, domeBeat: 0.07, cap: 0.18, capBeat: 0.05} as const;
/** Colours in every rainbow of the room. */
const ARC_COLORS = 4;
/** One element per movement, whatever the number of pieces that make it. The angles and the shift start over on an equal drawing. */
export const roomScene = (clock: Clock): SundayGrooveElement[] => {
  const beat = beatAt(clock);
  return [
    {type: 'cone', dome: CONE.dome + CONE.domeBeat * beat, cap: CONE.cap + CONE.capBeat * beat, opacity: 1},
    {type: 'record', angle: recordAngle(clock), opacity: 1},
    {type: 'flower', angle: flowerAngle(clock), opacity: 1},
    {type: 'arcs', shift: arcShift(clock, ARC_COLORS), opacity: 1},
  ];
};
export const readRoom = (scene: readonly SundayGrooveElement[]) => {
  const one = (type: string, key: string) => readScene(scene, type, key)[0]!;
  return {
    cone: {dome: one('cone', 'dome'), cap: one('cone', 'cap')}, record: one('record', 'angle'), flower: one('flower', 'angle'), arcs: one('arcs', 'shift'),
  };
};

// ---- the sideboard

/** The top edge of the sideboard's contour: everything in the room stands on it. */
export const EDGE = 860.5;
const TOP: Box = {x: -20, y: 864, width: 1960, height: 34};
const FRONT: Box = {x: -10, y: 892, width: 1940, height: 200};
/** Six doors in pairs; the handle is by the outer edge and the rainbow by the inner one. */
const DOORS = [0, 1, 2, 3, 4, 5].map((i) => ({x: 24 + i * 316, left: i % 2 === 0}));
const DOOR = {y: 916, width: 292, height: 190, radius: 10, line: 6} as const;
const DOOR_ARCS = {y: 1106, radius: 200, band: 42, line: 5} as const;
const DOOR_COLORS: Readonly<Record<'left' | 'right', readonly Tint[]>> = {left: [MAIN, WARM, CREAM, COOL], right: [COOL, CREAM, WARM, MAIN]};
const doorPath = (x: number) => roundRectPath(x, DOOR.y, DOOR.width, DOOR.height, DOOR.radius);

export const sideboard = keepArt('sideboard', (scheme: Scheme) => {
  const ink = inkOf(scheme);
  return rect(-10, 878, 1940, 210, ink)
    + wood(boxPath(FRONT.x, FRONT.y, FRONT.width, FRONT.height), FRONT, scheme, {warmth: 0.2})
    + wood(roundRectPath(TOP.x, TOP.y, TOP.width, TOP.height, 10), TOP, scheme, {warmth: 0})
    + DOORS.map(({x, left}) => path(doorPath(x), mix(WOOD, colorOf(scheme, DEEP), 0.05), ink, DOOR.line)
      + circle(x + (left ? 24 : 268), 944, 9, colorOf(scheme, WARM), outline(ink, 4))).join('');
});

const doorClips = keepArt('doors', (scheme: Scheme) => DOORS.map(({x}) => {
  const id = newId();
  return {
    open: `<clipPath id="${id}"><path d="${doorPath(x)}"/></clipPath><g clip-path="url(#${id})">`,
    close: `</g>${path(doorPath(x), 'none', inkOf(scheme), DOOR.line)}`,
  };
}));
/** The rainbows printed on the doors, `shift` bands out. */
export const doorArcs = (scheme: Scheme, shift: number) => doorClips(scheme).map(({open, close}, i) => {
  const {x, left} = DOORS[i]!;
  return open + arcsAt(scheme, {...DOOR_ARCS, x: left ? x + DOOR.width : x, colors: DOOR_COLORS[left ? 'left' : 'right']}, shift) + close;
}).join('');

const edgeClip = keepArt('edge', () => {
  const id = newId();
  return `<clipPath id="${id}"><path d="${boxPath(0, 0, STAGE.width, EDGE)}"/></clipPath><g clip-path="url(#${id})">`;
});
/** What moves and stands on the sideboard, cut at its edge: the sideboard is on a layer below. */
export const standing = (body: string) => `${edgeClip()}${body}</g>`;

// ---- the speaker

const SPEAKER: Box = {x: 70, y: 486, width: 236, height: 380};
const CONES = [{x: 188, y: 584, radius: 50}, {x: 188, y: 732, radius: 80}] as const;

export const speaker = keepArt('speaker', (scheme: Scheme) => {
  const {x, y, width, height} = SPEAKER, ink = inkOf(scheme);
  return path(roundRectPath(x + 8, y + 10, width, height, 18), ink, ink, 7) + wood(roundRectPath(x, y, width, height, 18), SPEAKER, scheme)
    + cloth({x: 92, y: 508, width: 192, height: 336}, 12, scheme, 5)
    + CONES.map((cone) => circle(cone.x, cone.y, cone.radius, colorOf(scheme, MAIN), outline(ink, 6)) + circle(cone.x, cone.y, cone.radius * 0.72, ink)).join('');
});
/** `dome` and `cap` are shares of a cone's radius. */
export const cones = (scheme: Scheme, {dome, cap}: {dome: number; cap: number}) => CONES.map(({x, y, radius}) =>
  circle(x, y, tidy(radius * dome), mix(inkOf(scheme), colorOf(scheme, DEEP), 0.35), outline(inkOf(scheme), 3))
  + circle(x, y, tidy(radius * cap), colorOf(scheme, WARM), outline(inkOf(scheme), 4))).join('');

// ---- the lamp and the vase

const SHADE = 'M1362 700C1362 560 1590 560 1590 700C1590 722 1362 722 1362 700z';
export const lamp = keepArt('lamp', (scheme: Scheme) => {
  const ink = inkOf(scheme);
  return path('M1476 860V690', 'none', ink, 50) + path('M1476 860V690', 'none', colorOf(scheme, CREAM), 36)
    + path(roundRectPath(1420, 838, 112, 30, 15), colorOf(scheme, CREAM), ink, 7) + path(SHADE, colorOf(scheme, MAIN))
    // The rim is printed on the shade: it never covers the contour.
    + clip(SHADE, path('M1350 698C1420 714 1532 714 1602 698', 'none', colorOf(scheme, WARM), 13)) + path(SHADE, 'none', ink, 8)
    + path('M1386 670C1392 642 1414 618 1450 613', 'none', '#FFFFFF', 9, 'opacity=".3"');
});

const VASE = 'M1660 868C1626 800 1672 772 1684 740H1768C1780 772 1826 800 1792 868z';
const STEMS = ['M1716 760C1712 660 1690 600 1668 548', 'M1734 760C1742 660 1760 620 1796 580', 'M1726 760C1728 700 1716 660 1730 632'];
const LEAVES = ['M1722 730C1690 700 1636 712 1622 740C1660 762 1700 756 1722 730z', 'M1738 700C1770 670 1826 676 1842 704C1806 730 1762 726 1738 700z'];
export const vase = keepArt('vase', (scheme: Scheme) => {
  const ink = inkOf(scheme), green = colorOf(scheme, COOL);
  const waves = ([MAIN, CREAM, DEEP] as const).map((tint, i) =>
    path(`M1630 ${792 + i * 24}${'q12 -8 24 0q12 8 24 0'.repeat(4)}`, 'none', colorOf(scheme, tint), 11)).join('');
  return STEMS.map((d) => path(d, 'none', ink, 17) + path(d, 'none', green, 8)).join('') + LEAVES.map((d) => path(d, green, ink, 6)).join('')
    + path(VASE, colorOf(scheme, WARM)) + clip(VASE, waves) + path(VASE, 'none', ink, 8);
});

/** A loose flower with its cream edge, which keeps it off the flowers of the wallpaper. */
export type Bloom = FlowerSpec & {x: number; y: number; tilt: number; direction: 1 | -1};
const BOUQUET: readonly Bloom[] = [
  {x: 1806, y: 566, radius: 84, sticker: 9, tilt: 0, direction: 1, colors: [MAIN, WARM, CREAM, DEEP]},
  {x: 1660, y: 516, radius: 98, sticker: 9, tilt: 14, direction: -1, colors: [COOL, CREAM, WARM, MAIN]},
  {x: 1736, y: 646, radius: 58, sticker: 8, tilt: 4, direction: 1, colors: [WARM, CREAM, MAIN, COOL]},
];
/** `angle` is how far every flower of the room has turned. */
export const bloomAt = (scheme: Scheme, {x, y, tilt, direction, ...look}: Bloom, angle: number) => flowerAt(flower(scheme, look), x, y, tilt + direction * angle);
export const bouquet = (scheme: Scheme, angle: number) => BOUQUET.map((one) => bloomAt(scheme, one, angle)).join('');

// ---- the sleeves

export type Sleeve = {tone: Tone; x: number; y: number; size: number; tilt: number};
/** A square sleeve, turned round its top left corner. */
export const sleeveAt = (scheme: Scheme, {tone, x, y, size, tilt}: Sleeve, clock: Clock) =>
  group(x, y, tilt, 1, squareSleeveAt(squareSleeve(scheme, tone, size, true), clock));
