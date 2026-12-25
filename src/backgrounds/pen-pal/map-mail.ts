// The mail in the middle of each Pen Pal Post waiting screen: a port of the approved drawing (TE-01 to
// TE-03, 2026-12-21). It stands still, and nothing is written on it: the title goes in TITLE_AREAS.
import {waxSeal} from '../../overlays/post/airmail';
import {boxPath, wavePath, type Box} from '../../overlays/post/art';
import {ICON, INK_FILTER, POSTMARK} from '../../overlays/post/parcel-tag';
import {C, SHADES, at, ell, line, liveGrain, part, path} from './stamps';

export const SCREENS = ['starting', 'brb', 'ending'] as const;
export type Screen = (typeof SCREENS)[number];

/**
 * The room each screen leaves for its title, in px of the 1920×1080 picture: under the postmark and the
 * stamp, under the wax seal, and on the sheet between its rule and the envelope's pocket. On `brb` the two
 * pale folds of the paper cross the lower corners, as in the approved screen.
 */
export const TITLE_AREAS: Record<Screen, Box> = {
  starting: {x: 548, y: 544, width: 824, height: 180},
  brb: {x: 548, y: 616, width: 824, height: 108},
  ending: {x: 604, y: 344, width: 712, height: 176},
};

const P = part(liveGrain);
const rect = (x: number, y: number, width: number, height: number) => boxPath({x, y, width, height});
const ENVELOPE = {x: 500, y: 330, w: 920, h: 430} as const;
const RULE = '#E4D3B4';

/** An envelope's face: airmail stripes between its outline and its inner edge. `id` names the clip path. */
const striped = (outline: string, inner: string, id: string, {x, y, width, height}: Box) => {
  let stripes = '';
  for (let i = 0; i < (width + height) / 26 + 2; i++) stripes += path(`M${x + i * 26} ${y}h14l${-height} ${height}h-14z`, i % 2 ? C.coral : C.sea);
  return path(outline, C.paper) + `<clipPath id="${id}"><path clip-rule="evenodd" d="${outline}${inner}"/></clipPath><g clip-path="url(#${id})">${stripes}</g>`
    + path(outline, 'none', C.ink, 7) + path(inner, C.paper, C.ink, 5);
};

const envelope = (id: string) => {
  const {x, y, w, h} = ENVELOPE, outline = rect(x, y, w, h);
  return at(12, 16, 0, 1, path(outline, C.bgDark, C.bgDark, 6))
    + striped(outline, rect(x + 24, y + 24, w - 48, h - 48), id, {x, y, width: w, height: h})
    + liveGrain(rect(x + 26, y + 26, w - 52, h - 52), SHADES.paper!, 'gd');
};
const SHEET_BEHIND = at(960, 390, -3, 1, at(8, 10, 0, 1, path(rect(-400, -118, 800, 300), C.bgDark))
  + P(rect(-400, -118, 800, 300), 'mint', {g: 0}) + line('M-360 -90H360', 4));

/** The heart postmark and its cancellation, one worn print: the ink filter takes them together. */
const CANCELLATION = `<g transform="translate(1180 428) rotate(-10) scale(1)" filter="url(#ink)">${
  path(ell(0, 0, POSTMARK.ring), 'none', C.brick, POSTMARK.ringStroke) + path(ell(0, 0, POSTMARK.inner), 'none', C.brick, POSTMARK.innerStroke) + path(ICON.heart, C.brick)
  + [-27, -9, 9, 27].map((y) => path(wavePath(-240, y, 184, 11, 6), 'none', C.brick, 5)).join('')}</g>`;

const POCKET = {outline: 'M500 500L924 640Q960 654 996 640L1420 500V770H500z', inner: 'M524 536L916 664Q960 680 1004 664L1396 536V746H524z', grain: 'M526 540L916 668Q960 684 1004 668L1394 540V744H526z'} as const;

/** The mail of a screen, still. `gluedStamp` is the one on the `starting` envelope; `id` names the clip path. */
export const mailMarkup = (screen: Screen, id: string, gluedStamp: string) => {
  switch (screen) {
    case 'starting':
      return `<defs>${INK_FILTER}</defs>` + SHEET_BEHIND + envelope(id) + gluedStamp + CANCELLATION;
    case 'brb':
      return SHEET_BEHIND + envelope(id) + line('M526 734L870 560M1394 734L1050 560', 5, RULE)
        + P('M503 333H1417L996 556Q960 576 924 556z', 'paper', {g: 'gv'}) + at(960, 548, 0, 1.12, waxSeal({x: 0, y: 0}));
    case 'ending':
      return at(12, 16, 0, 1, path(rect(500, 500, 920, 270), C.bgDark, C.bgDark, 6)) + P('M503 505L924 262Q960 244 996 262L1417 505z', 'gold')
        + at(8, 10, 0, 1, path(rect(580, 296, 760, 400), C.bgDark)) + P(rect(580, 296, 760, 400), 'paper', {g: 0}) + line('M616 330H1304', 4, RULE)
        + striped(POCKET.outline, POCKET.inner, id, {x: 500, y: 500, width: 920, height: 270}) + liveGrain(POCKET.grain, SHADES.paper!, 'gd');
  }
};
