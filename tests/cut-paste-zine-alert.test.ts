import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CutPasteZineBlockFrame} from '../src/overlays/cut-paste-zine/CutPasteZineBlock';
import {drawAlertSheet} from '../src/overlays/cut-paste-zine/alert-sheet';
import {ALERT_REACH, ALERT_SHEETS, ALERT_TEXTS, alertAt} from '../src/overlays/cut-paste-zine/layout-alert';
import {blockTexts, cutPasteZineBlockSchema, getCutPasteZineBlockLayout} from '../src/overlays/cut-paste-zine/layout-block';
import {copyAt} from '../src/overlays/cut-paste-zine/motion';
import {poseLoose} from '../src/overlays/cut-paste-zine/pose';
import {CUT_PASTE_ZINE_ALERTS} from '../src/overlays/cut-paste-zine/schema';
import {getSize, sizeProps} from '../src/sizes';
import {contrast, corners, holds, runs, spanOf} from './helpers/paper-areas';
import {outlinePoints, reachOf} from './helpers/paper-reach';

const APPROVED: Record<string, string> = JSON.parse(readFileSync(new URL('./__snapshots__/cut-paste-zine-alert.json', import.meta.url), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const SECONDS = 5, STEPS = 60, FRAMES = 300;
const input = (more: Record<string, unknown> = {}) => ({...sizeProps(getSize('layout-bar')), alert: 'pink', bleed: 48, durationSeconds: SECONDS, ...more});
const parse = (more?: Record<string, unknown>) => cutPasteZineBlockSchema.parse(input(more));
const frameOf = (props: ReturnType<typeof parse>, step: number) => CutPasteZineBlockFrame({props, frame: step * 5, durationInFrames: FRAMES});
const markupOf = (props: ReturnType<typeof parse>, step: number) => renderToStaticMarkup(createElement(CutPasteZineBlockFrame, {props, frame: step * 5, durationInFrames: FRAMES}));
/** The drawing inside the file: what follows the shared defs. */
const drawnIn = (markup: string) => markup.slice(markup.indexOf('<g transform="translate(48 48)">'));

test('the pink alert is the approved one, drawing by drawing', () => {
  const bare = (text: string) => text.replaceAll('alert-pink-', 'alert-'), sheet = drawAlertSheet('pink');
  assert.equal(sha(bare(sheet.defs + '\n' + sheet.body)), APPROVED.sheet);
  for (let step = 0; step < STEPS; step++) {
    const at = alertAt('pink', step, SECONDS);
    assert.equal(sha(at ? bare(poseLoose(ALERT_SHEETS.pink, at.pose, sheet, 'cast')) : ''), APPROVED[`step-${step}`], `drawing ${step}`);
  }
});

test('an alert is empty when it starts and ends, and in between shows its own sheet at its pose', () => {
  for (const alert of CUT_PASTE_ZINE_ALERTS) {
    const props = parse({alert}), keys = new Map<string, string>(), prints = new Set<number>();
    for (let step = 0; step < STEPS; step++) {
      const at = alertAt(alert, step, SECONDS), element = frameOf(props, step), drawn = drawnIn(markupOf(props, step));
      if (step === 0 || step >= 57) {
        assert.equal(at, null);
        assert.ok(!drawn.includes('<path id="alert') && !drawn.includes('<use'), `${alert} ${step} is empty`);
      } else {
        assert.equal(at!.moving, step < 7 || step >= 53, `${alert} ${step}`);
        const copy = at!.moving ? 0 : copyAt(3, step, 4, SECONDS), ref = `alert-${alert}-cast${Math.round(at!.pose.height * 10)}`, sheet = drawAlertSheet(alert, copy);
        assert.ok(drawn.includes(`<defs>${sheet.defs}</defs>${poseLoose(ALERT_SHEETS[alert], at!.pose, sheet, ref)}`), `${alert} ${step}`);
        if (!at!.moving) prints.add(copy);
      }
      // One key per drawing: the same drawing keeps its root, another starts from a new one.
      const key = String(element.key);
      assert.equal(keys.get(key) ?? drawn, drawn, `${alert} ${step}: key ${key}`);
      keys.set(key, drawn);
    }
    assert.equal(prints.size, 4, 'the resting sheet shows its four prints');
    assert.equal(new Set(keys.values()).size, keys.size);
  }
  assert.equal(new Set(CUT_PASTE_ZINE_ALERTS.map((alert) => drawnIn(markupOf(parse({alert}), 20)))).size, 3);
});

test('an alert of any length falls at its start and leaves before its end, and its prints follow `copies`', () => {
  for (const [seconds, steps] of [[1.34, 16], [2, 24], [20, 240]]) {
    const empty = Array.from({length: steps}, (_, step) => step).filter((step) => !alertAt('blue', step, seconds));
    assert.deepEqual(empty, [0, steps - 3, steps - 2, steps - 1], `${seconds} s`);
  }
  // How many prints the resting sheet goes through in 5 s.
  const prints = (copies: number) => {
    const drawn = Array.from({length: 46}, (_, i) => drawnIn(markupOf(parse({copies}), i + 7)));
    return drawn.filter((drawing, i) => drawing !== drawn[i - 1]).length;
  };
  assert.deepEqual([0, 4, 6].map(prints), [1, 16, 24]);
  // At another length the order of the prints is that length's: a longer one parts from the order of 5 s at drawing 63.
  assert.notEqual(copyAt(3, 63, 4, 8), copyAt(3, 63, 4, 5));
  for (const [seconds, from, to] of [[2, 7, 17], [8, 58, 89]]) {
    const props = parse({durationSeconds: seconds});
    for (let step = from; step < to; step++) {
      const markup = renderToStaticMarkup(createElement(CutPasteZineBlockFrame, {props, frame: step * 5, durationInFrames: seconds * 60}));
      assert.ok(markup.includes(`<defs>${drawAlertSheet('pink', copyAt(3, step, 4, seconds)).defs}</defs>`), `${seconds} s, drawing ${step}`);
    }
  }
});

test('the resting sheet hides the words of any bar, keeps its own on its slips and stays in the file', () => {
  for (const alert of CUT_PASTE_ZINE_ALERTS) {
    const props = parse({alert}), points = outlinePoints(markupOf(props, 7)), sheets = runs(points.filter(({shadow, fill}) => !shadow && fill.startsWith('#')));
    const inFile = (area: {x: number; y: number; width: number; height: number}) => ({...area, x: area.x + 48, y: area.y + 48});
    for (const build of ['news', 'blue', 'xerox']) {
      const {label, name} = blockTexts(cutPasteZineBlockSchema.parse({...sizeProps(getSize('layout-bar')), build}));
      for (const area of [label!, name]) assert.ok(corners(inFile(area)).every(([x, y]) => holds(sheets[0], x, y)), `${alert} over ${build}: ${JSON.stringify(area)} shows`);
    }
    for (const [which, area] of Object.entries(ALERT_TEXTS[alert])) {
      const slip = sheets.filter((sheet) => corners(inFile(area)).every(([x, y]) => holds(sheet, x, y))).pop();
      assert.ok(slip && spanOf(slip) < area.width + 40, `${alert}: the ${which} is off its slip`);
      assert.ok(contrast('#1B191A', slip[0].fill) >= 7, `${alert}: the ${which} on ${slip[0].fill}`);
    }
    // The sheet's shadow is a path of its own: 6 px high, so 3.3 px right, 5.1 down and 1.7 blurs of 3 px round it.
    const {left, top, right, bottom} = reachOf(points, {x: 48, y: 48, width: 456, height: 112});
    const reach = {left: left - 3.3 + 5.1, top: top - 5.1 + 5.1, right: right + 3.3 + 5.1, bottom: bottom + 5.1 + 5.1};
    for (const side of ['left', 'top', 'right', 'bottom'] as const) assert.ok(Math.max(reach[side], {left, top, right, bottom}[side]) <= ALERT_REACH[side], `${alert} ${side}: ${reach[side].toFixed(1)}`);
    assert.deepEqual(getCutPasteZineBlockLayout(props).content, inFile(ALERT_TEXTS[alert].name));
    assert.equal(getCutPasteZineBlockLayout(props).outset, 25);
  }
});

test('the sheet comes in and goes out through the foot of the file', () => {
  for (const alert of CUT_PASTE_ZINE_ALERTS) {
    const {pose} = alertAt(alert, 1, SECONDS)!, {width, height, angle} = ALERT_SHEETS[alert], a = ((angle + pose.turn) * Math.PI) / 180;
    const top = pose.y - (pose.scale * (Math.abs(width * Math.sin(a)) + height * Math.cos(a))) / 2;
    assert.ok(top > 112 + 48 - 12, `${alert}: let go with ${(160 - top).toFixed(1)} px already in the picture`);
    const last = alertAt(alert, 56, SECONDS)!.pose;
    assert.ok(last.y > 61 + 60 && last.x < 232, `${alert} leaves down and to the left, the way it came`);
  }
});

test('an alert is refused off its bar, without its bleed, too short or as another piece', () => {
  const refuses = (more: Record<string, unknown>, message: RegExp) => {
    const result = cutPasteZineBlockSchema.safeParse(input(more));
    assert.ok(!result.success, JSON.stringify(more));
    assert.match(result.error.issues.map(({path, message: text}) => `${path.join('.')}: ${text}`).join('\n'), message);
  };
  parse({durationSeconds: 1.34});
  refuses({durationSeconds: 1.2}, /^durationSeconds: An alert needs 1\.34 s or more/);
  refuses({width: 480, height: 96}, /^alert: An alert drops on a bar of the layout grid, 456×112 \(the box is 480×96\): use --size layout-bar/);
  refuses({height: 114}, /^alert: An alert drops on a bar .*the box is 456×114/);
  refuses({width: 458}, /^alert: An alert drops on a bar .*the box is 458×112/);
  refuses({bleed: 46}, /^bleed: .* \(the bleed is 46 px\): use bleed 48 or more\.$/);
  refuses({build: 'news'}, /^alert: An alert is a sheet of its own/);
  refuses({shape: 'circle', width: 160, height: 160}, /alert: An alert is a sheet of its own/);
  refuses({alert: true}, /^alert: /);
});
