// The `break` screen: a record coming out of its sleeve, whose label card is left blank for the streamer's text, by a
// mug that steams. Coordinates are px of the 1920×1080 stage.
import {clip, colorOf, dots, ellipse, group, inkOf, keepArt, newId, outline, path, roundRectPath, shadeOf, tidy} from '../../overlays/sunday-groove/ink';
import {steamAt, type Clock} from '../../overlays/sunday-groove/motion';
import {COOL, CREAM, DEEP, MAIN, WARM, type Scheme} from '../../overlays/sunday-groove/palette';
import {arcsAt, flower, flowerAt, record, recordAt} from '../../overlays/sunday-groove/parts';
import {bloomAt, cones, doorArcs, readRoom, roomScene, sideboard, sleeveAt, speaker, standing, type Bloom, type Sleeve} from './furniture';
import {petalLayers, petalScene} from './petals';
import {readScene, type Screen, type SundayGrooveElement} from './screen';

const HUNG: readonly Sleeve[] = [{tone: 'main', x: 246, y: 71, size: 197, tilt: -5}, {tone: 'warm', x: 89, y: 232, size: 157, tilt: 6}];
const SMALL = {x: 1700, y: 170, radius: 104} as const;
const BIG = {x: 1236, y: 520, radius: 330, flower: 70} as const;

/** The big sleeve, to the middle of its 8 px contour, and the blank card on it. */
const SLEEVE = {x: 500, y: 146, width: 760, height: 724, radius: 18, line: 8} as const;
const CARD = {x: 536, y: 182, width: 688, height: 518, radius: 26, line: 8} as const;
/** The card's print: a warm line 12 px inside its contour, and a screen of dots in its two lower corners, fading as they leave them. */
const CARD_LINE = {in: 12, radius: 12, line: 3} as const;
const CARD_DOTS = {out: 96, sizes: [4.2, 3.2, 2.2]} as const;
const SLEEVE_ARCS = {x: 880, y: 930, radius: 470, band: 58, line: 7} as const;

const MUG = {x: 1735, y: 866} as const;
/** The steam leaves the coffee behind the mug's rim. `x` is from the middle of the mug. */
const STEAM = {threads: [{x: -22, phase: 0}, {x: 20, phase: 0.5}], foot: MUG.y - 110, rise: 128, steps: 24} as const;
/** It lands on the sideboard's edge: its cream edge, whole, ends there. */
const FLOWER: Bloom = {x: 1530, y: 789, radius: 62, sticker: 8, tilt: 0, direction: 1, colors: [MAIN, CREAM, WARM, COOL]};

const mug = keepArt('mug', (scheme: Scheme) => {
  const {x, y} = MUG, ink = inkOf(scheme), main = colorOf(scheme, MAIN), handle = `M${x + 58} ${y - 84}c54 -12 54 62 0 52`;
  const glaze = `M${x - 64} ${y - 44}q16 -16 32 0q16 16 32 0q16 -16 32 0q16 16 32 0v24h-128z`;
  return path(handle, 'none', ink, 26) + path(handle, 'none', main, 12) + path(roundRectPath(x - 64, y - 108, 128, 108, 20), main, ink, 7)
    + clip(roundRectPath(x - 60, y - 104, 120, 100, 17), path(glaze, colorOf(scheme, WARM), ink, 5))
    + ellipse(x, y - 106, 62, 12, colorOf(scheme, DEEP), outline(ink, 6));
});
const steamScene = (clock: Clock): SundayGrooveElement[] => STEAM.threads.flatMap(({x, phase}) => Array.from({length: STEAM.steps + 1}, (_, i) =>
  ({type: 'steam', x: MUG.x + x + steamAt(clock, i / STEAM.steps, phase), y: STEAM.foot - (STEAM.rise * i) / STEAM.steps, opacity: 1})));
const steam = (scheme: Scheme, scene: readonly SundayGrooveElement[]) => {
  const xs = readScene(scene, 'steam', 'x'), ys = readScene(scene, 'steam', 'y'), points = STEAM.steps + 1;
  return STEAM.threads.map((_, thread) => {
    const d = `M${Array.from({length: points}, (_, i) => `${tidy(xs[thread * points + i]!)} ${tidy(ys[thread * points + i]!)}`).join('L')}`;
    return path(d, 'none', inkOf(scheme), 15) + path(d, 'none', colorOf(scheme, CREAM), 7);
  }).join('');
};

const headphones = keepArt('headphones', (scheme: Scheme) => {
  const x = 414, y = 870, ink = inkOf(scheme), band = `M${x - 92} ${y - 60}C${x - 96} ${y - 210} ${x + 96} ${y - 210} ${x + 92} ${y - 60}`;
  return path(band, 'none', ink, 34) + path(band, 'none', colorOf(scheme, COOL), 18) + [-1, 1].map((side) =>
    path(roundRectPath(x + side * 92 - 30, y - 102, 60, 100, 26), colorOf(scheme, WARM), ink, 7)
    + path(roundRectPath(x + side * 74 - 13, y - 92, 26, 80, 13), colorOf(scheme, CREAM), ink, 6)).join('');
});

/** The big sleeve under and over its rainbow. Its shadow falls to the right only: it stands on the sideboard. */
const sleeve = keepArt('big-sleeve', (scheme: Scheme) => {
  const {x, y, width, height, radius, line} = SLEEVE, d = roundRectPath(x, y, width, height, radius), ink = inkOf(scheme), id = newId();
  return {
    under: path(d, ink, ink, line, 'transform="translate(12 0)"') + path(d, colorOf(scheme, COOL), ink, line),
    open: `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">`, close: `</g>${path(d, 'none', ink, line)}`,
  };
});

/** All of it goes round the text: nothing is printed under a word. */
const cardPrint = (scheme: Scheme) => {
  const {text, face} = breakScreen, half = face.width / 2, bottom = face.y + face.height, {in: inset, radius, line} = CARD_LINE;
  // From the middle of the card, so both corners have the same dots.
  const share = (x: number, y: number) => Math.hypot(half - Math.abs(x), bottom - y) / CARD_DOTS.out;
  // The corner of the face is 22 px round. A dot stays 3 px clear of the contour and of the text.
  const printed = (x: number, y: number) => {
    const dx = Math.max(Math.abs(x) - half + 22, 0), dy = Math.max(y - bottom + 22, 0);
    return Math.hypot(dx, dy) < 22 - 3 && (y > text.y + text.height + 3 || Math.abs(x) > text.width / 2 + 3);
  };
  return group(face.x + half, 0, 0, 1, CARD_DOTS.sizes.map((size, i, {length}) => dots(shadeOf(scheme, CREAM), size, -half, bottom - CARD_DOTS.out, face.width, CARD_DOTS.out,
    (x, y) => share(x, y) >= i / length && share(x, y) < (i + 1) / length && printed(x, y))).join(''))
    + path(roundRectPath(face.x + inset, face.y + inset, face.width - 2 * inset, face.height - 2 * inset, radius), 'none', colorOf(scheme, WARM), line);
};

const still = keepArt('break', (scheme: Scheme) => ({
  back: group(SMALL.x, SMALL.y, 0, 1, record(scheme, SMALL.radius, COOL, CREAM).body),
  front: path(roundRectPath(CARD.x, CARD.y, CARD.width, CARD.height, CARD.radius), colorOf(scheme, CREAM), inkOf(scheme), CARD.line)
    + cardPrint(scheme) + speaker(scheme) + headphones(scheme) + mug(scheme) + sideboard(scheme),
}));

export const breakScreen: Screen = {
  text: {x: 560, y: 206, width: 640, height: 470},
  face: {x: 540, y: 186, width: 680, height: 510},
  scene: ({seed}, clock) => [...roomScene(clock), ...steamScene(clock), ...petalScene(seed, clock)],
  layers: (props, scene, clock) => {
    const {scheme} = props, room = readRoom(scene), {behind, ahead} = petalLayers(props, scene, breakScreen.face), {under, open, close} = sleeve(scheme);
    const print = flower(scheme, {radius: BIG.flower, colors: [CREAM, WARM, MAIN, COOL], shadow: false});
    return {
      ...still(scheme),
      moving: recordAt({body: '', label: record(scheme, SMALL.radius, COOL, CREAM).label}, SMALL.x, SMALL.y, room.record)
        + HUNG.map((one) => sleeveAt(scheme, one, clock)).join('') + behind + steam(scheme, scene)
        // The flower is printed on the label: they turn together.
        + recordAt(record(scheme, BIG.radius, MAIN, WARM), BIG.x, BIG.y, room.record) + flowerAt(print, BIG.x, BIG.y, room.record)
        + under + open + arcsAt(scheme, {...SLEEVE_ARCS, colors: [MAIN, WARM, CREAM, COOL]}, room.arcs) + close,
      over: cones(scheme, room.cone) + standing(bloomAt(scheme, FLOWER, room.flower)) + doorArcs(scheme, room.arcs) + ahead,
    };
  },
};
