import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {bezel, block, chat, edgeInk, emblem, events, fresh, ink, ledger, mark, paper, period, roles, rust, seal} from '../src/overlays/sun-survey/art';
import {background, solar, surveyScene} from '../src/overlays/sun-survey/horizon';

// The widgets also use the captionless and shadowless states and drive the disc by time remaining.
// Freeze the actual drawing, not just its props. The mask, sizes and content contract have separate tests.
test('Paper Dunes: approved print, staff, event alphabet and altitude readings', () => {
  assert.equal(ledger(456, 112), ledger(456, 112, 4, paper));
  const negative = surveyScene({seed: -7}, 0, 720)[0]!;
  assert.equal(negative.opacity, 1);
  assert.deepEqual(negative, surveyScene({seed: 94}, 0, 720)[0]);
  assert.ok(Math.abs(negative.cursor - (1 - Math.cos(2 * Math.PI * (94 / 101 + 0.15))) / 2) < 1e-12);
  const digest = createHash('sha256');
  const all = [fresh, String(period), mark(), mark(ink), ...events.map(e => emblem(e)), ...events.map(e => emblem(e, paper, 6)), ...roles.map(seal), emblem('subscriber', ink, 12)];
  for (const phase of [0, 0.175, 0.5, 0.83, 0.97, 1]) {
    for (const on of [true, false]) {
      all.push(chat(364, 710, phase, on), chat(400, 600, phase, on, false, 0),
        block(456, 112, phase, on, false), block(320, 320, phase, on, true), block(320, 160, phase, on, false, 0),
        block(640, 360, phase, on, false),
        bezel(340, 192, phase, on, false, false), bezel(1408, 792, phase, on, false, false),
        bezel(400, 400, phase, on, true, false), bezel(1896, 1056, phase, on, false, true));
    }
    const reading = surveyScene({seed: 1}, phase * 720, 720)[0]!;
    all.push(background('field', reading), background('horizon', reading), background('horizon', reading, phase));
  }
  assert.equal(new Set(events.map(e => emblem(e))).size, 6);
  for (const svg of all) {
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    // What an outlined word reads (data-text) is a label, not part of the print.
    digest.update(svg.replace(/ data-text="[^"]*"/g, ''));
  }
  assert.equal(digest.digest('hex'), '6638ec5faa97373a40158c136e941a2772ae20cc6418b84e0ec7dde83bc37626');
});

test('Paper Dunes: the cuts hold their elevation until the disc clears the crest', () => {
  const reading = surveyScene({seed: 1}, 0, 720)[0]!;
  for (const elevation of [0, 0.5, 1]) {
    const loop = solar({...reading, elevation});
    const y = Number(/cy="([\d.]+)"/.exec(loop)?.[1]);
    assert.ok(Math.abs(y - 493) + 252 <= 260);
  }
  for (let step = 0; step <= 99; step++) {
    const disk = solar(reading, step / 100);
    assert.match(disk, /r="252"/);
    assert.match(disk, / 597H/);
    for (const [, y] of disk.matchAll(/ (\d+)H/g)) assert.equal((Number(y) - 457) % 10, 0);
    assert.doesNotMatch(disk, /NaN/);
  }
  assert.doesNotMatch(solar(reading, 1), /<circle|<path/);
  assert.match(solar(reading, 1), /<rect/);
});

test('Paper Dunes: only tall rectangular blocks put the mark on the first line', () => {
  for (const [w, h] of [[640, 360], [480, 480], [480, 720]] as const) {
    assert.match(block(w, h, 0, true, false), /translate\(42 42\)/);
    assert.doesNotMatch(block(w, h, 0, false, false), /translate\(42 42\)/);
  }
  assert.match(block(1200, 240, 0, true, false), /translate\(42 117\)/);
});

test('Paper Dunes: the disc clears the crest at both polarities of the live mark', () => {
  for (const color of [ink, paper]) {
    const graphic = mark(color);
    const points = [...graphic.matchAll(/<circle cx="(-?\d+)" cy="(-?\d+)" r="([\d.]+)" fill="([^"]+)"/g)];
    assert.equal(points.length, 24);
    assert.ok(points.every(point => point[4] === color));
    const [[cx, cy, radius], ...dune] = points.map(hit => hit.slice(1, 4).map(Number));
    assert.deepEqual([cx, cy, radius], [11, -15, 12]);
    assert.deepEqual([...new Set(dune.map(([x]) => x))], [-24, -16, -8, 0, 8, 16, 24]);
    assert.deepEqual([-24, -16, -8, 0, 8, 16, 24].map(column =>
      Math.min(...dune.filter(([x]) => x === column).map(([, y]) => y))), [0, -8, 0, 8, 16, 16, 8]);
    for (const [x, y, r] of dune) {
      assert.ok(Math.hypot(x - cx, y - cy) - radius - r >= 4);
    }
  }
  assert.ok(chat(364, 710, 0, true).includes(mark(paper)));
  assert.ok(block(456, 112, 0, true, false).includes(mark(ink)));
  assert.ok(!block(456, 112, 0, false, false).includes(mark(ink)));
});

test('Paper Dunes: only the horizon has a coloured sun. Live ornaments and chat are neutral even on first draw', () => {
  const first = surveyScene({seed: 2}, 0, 720)[0]!;
  assert.match(background('horizon', first), new RegExp(rust));
  for (const live of [background('field', first), chat(364, 990, 0, true), block(456, 112, 0, true, false),
    bezel(340, 192, 0, true, false, false), ...events.map(e => emblem(e))]) {
    assert.doesNotMatch(live, new RegExp(rust + '|' + fresh));
  }
});

test('Paper Dunes: soft ink belongs to the drop edge and the outside rim, never the type or the paper', () => {
  assert.equal(edgeInk, '#302F28D1');
  for (const decorated of [false, true]) {
    for (const card of [chat(364, 710, 0, decorated), block(456, 112, 0, decorated, false)]) {
      assert.equal(card.split(edgeInk).length - 1, 1);
      assert.ok(card.startsWith('<rect x="4" y="4"'));
      assert.ok(card.includes('fill="' + paper + '"'));
    }
    const frame = bezel(340, 192, 0, decorated, false, false);
    assert.equal(frame.split(edgeInk).length - 1, 4);
    assert.ok(frame.includes('fill="' + ink + '"'));
  }
});

test('Paper Dunes: subscription slots fill up to twelve, channel roles stay distinct', () => {
  for (const amount of [0, 1, 6, 7, 12, 13]) {
    for (const shade of [paper, ink]) {
      const slots = emblem('subscriber', shade, amount);
      assert.equal(slots.split('<rect ').length - 2, Math.min(amount, 12));
      assert.equal(slots.split('<circle ').length - 1, Math.max(0, 12 - amount));
      assert.ok(slots.includes(shade));
    }
  }
  assert.equal(new Set(roles.map(seal)).size, 4);
  for (const stamp of roles.map(seal)) assert.match(stamp, /currentColor/);
});
