import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {bezel, block, chat, emblem, events, fresh, ink, ledger, mark, paper, period, rust} from '../src/overlays/sun-survey/art';
import {background, surveyScene} from '../src/overlays/sun-survey/horizon';

// The widgets also use the captionless and shadowless states and drive the disc by time remaining.
// Freeze the actual drawing, not just its props. The mask, sizes and content contract have separate tests.
test('Sun Survey: approved print, staff, event alphabet and altitude readings', () => {
  assert.equal(ledger(456, 112), ledger(456, 112, 4, paper));
  const negative = surveyScene({seed: -7}, 0, 720)[0]!;
  assert.equal(negative.opacity, 1);
  assert.deepEqual(negative, surveyScene({seed: 94}, 0, 720)[0]);
  assert.ok(Math.abs(negative.cursor - (1 - Math.cos(2 * Math.PI * (94 / 101 + 0.15))) / 2) < 1e-12);
  const digest = createHash('sha256');
  const all = [fresh, String(period), mark(), mark(ink), ...events.map(e => emblem(e)), ...events.map(e => emblem(e, paper, ink))];
  for (const phase of [0, 0.175, 0.5, 0.83]) {
    for (const on of [true, false]) {
      all.push(chat(364, 710, phase, on), chat(400, 600, phase, on, false, 0),
        block(456, 112, phase, on, false), block(320, 320, phase, on, true), block(320, 160, phase, on, false, 0),
        bezel(340, 192, phase, on, false, false), bezel(1408, 792, phase, on, false, false),
        bezel(400, 400, phase, on, true, false), bezel(1896, 1056, phase, on, false, true));
    }
    const reading = surveyScene({seed: 1}, phase * 720, 720)[0]!;
    all.push(background('field', reading), background('horizon', reading), background('horizon', reading, phase));
  }
  assert.equal(new Set(events.map(e => emblem(e))).size, 6);
  for (const svg of all) {
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    digest.update(svg);
  }
  assert.equal(digest.digest('hex'), '1674db16a24f8685fd5f31d34d38d74750cbc1c1b3f699a5b2572f629d6325f0');
});

test('Sun Survey: only the horizon has a sun. Live ornaments and chat are neutral even on first draw', () => {
  const first = surveyScene({seed: 2}, 0, 720)[0]!;
  assert.match(background('horizon', first), new RegExp(rust));
  for (const live of [background('field', first), chat(364, 990, 0, true), block(456, 112, 0, true, false),
    bezel(340, 192, 0, true, false, false), ...events.map(e => emblem(e))]) {
    assert.doesNotMatch(live, new RegExp(rust + '|' + fresh));
  }
});
