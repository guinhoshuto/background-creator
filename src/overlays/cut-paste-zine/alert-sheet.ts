/**
 * The three sheets an alert drops: a pink copy, a blue one and one that came out black, each torn on
 * sides of its own, with two empty slips. No two are assembled the same way.
 */
import type {Sketch} from './context';
import {ALERT_SHEETS, type AlertKind} from './layout-alert';
import {PAPER, paper, type SheetLook} from './paper';
import {drawLoose, type LooseSheet} from './pose';
import {halftone, photoBlot, photoCrumple, xerox} from './print';

type Draw = (s: Sketch, w: number, h: number, look: SheetLook) => string;
const DRAWS: Readonly<Record<AlertKind, {seed: number; draw: Draw}>> = {
  pink: {seed: 130, draw: (s, w, h, look) => xerox(s, w, h, PAPER.pink, 0, {...look, sides: [0, 10, 6, 0], copy: {
    glass: [9, 0, 0, 10], turn: 0.7, variant: 1, hairs: 2, body: halftone(s, 150, h, (x, y) => 0.62 * (x / 150) - 0.1 + y / 700, 5.6, '#000', {x0: w - 150, jitter: 0.07}),
  }}) + s.at(20, 42, 0.8, () => paper(s, 300, 50, PAPER.white, 3.4, {sides: [0, 8, 0, 0]})) + s.at(22, 8, -1.4, () => paper(s, 138, 30, PAPER.lime, 2.2, {err: 1.6}))},
  blue: {seed: 131, draw: (s, w, h, look) => {
    const crumple = s.fixed(231, () => photoCrumple(s, 170, h, 12));
    return xerox(s, w, h, PAPER.blue, 0, {...look, sides: [6, 0, 8, 0], copy: {
      glass: [0, 13, 0, 0], turn: -0.8, variant: 2, hairs: 2, dust: 1.3, body: halftone(s, 170, h, (x, y) => crumple(x, y) * Math.min(1, x / 40 + 0.15), 5.6, '#000', {x0: w - 172, jitter: 0.07}),
    }}) + s.at(18, 43, -0.6, () => paper(s, 296, 50, PAPER.white, 3.4, {sides: [0, 0, 7, 0]})) + s.at(30, 9, 1.2, () => paper(s, 150, 30, PAPER.pink, 2.2, {err: 1.6}));
  }},
  // White paper shows only at its right end, where the toner starved.
  black: {seed: 132, draw: (s, w, h, look) => {
    const blot = s.fixed(232, () => photoBlot(s, w, h, 2.6));
    return xerox(s, w, h, PAPER.white, 0, {...look, sides: [0, 7, 0, 9], copy: {
      glass: [6, 0, 8, 0], turn: 0.9, variant: 0, hairs: 3, dust: 1.2, body: halftone(s, w, h, (x, y) => 1.18 - blot(x, y) * 0.55 - Math.max(0, x - 330) / 190, 5.6, '#000', {jitter: 0.07}),
    }}) + s.at(24, 42, 0.5, () => paper(s, 292, 50, PAPER.white, 3.4, {sides: [0, 9, 0, 0]})) + s.at(20, 8, -1, () => paper(s, 144, 30, PAPER.blue, 2.2, {err: 1.6}));
  }},
};

/** The sheet of an alert in one of its four prints, ready to be posed. */
export const drawAlertSheet = (kind: AlertKind, copy = 0): LooseSheet =>
  drawLoose(copy ? `alert-${kind}-${copy}-` : `alert-${kind}-`, ALERT_SHEETS[kind], {seed: DRAWS[kind].seed, copy}, DRAWS[kind].draw);
