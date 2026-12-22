import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fallsFor, pileAt, PILE_SHEETS, PILES, type PileSheet} from '../src/backgrounds/cut-paste-zine/falls';
import {COPY_RATES, copyAt, copyOrder, fallPose, restPose, stepAt, stepsFor} from '../src/overlays/cut-paste-zine/motion';

/**
 * Cut and Paste Zine motion. Every expected number is a literal of the approved motion proof
 * (2026-12-22), never read from the module under test.
 */

const round = (value: number) => +value.toFixed(3) + 0; // + 0: no negative zero

test('zine motion: twelve drawings a second, at any duration and frame rate, and frame N is frame 0', () => {
  assert.deepEqual([0.02, 0.4, 3.7, 8, 12.25].map(stepsFor), [1, 5, 44, 96, 147]);
  assert.deepEqual([0, 4, 5, 9, 10, 479, 480, 485, -1].map((frame) => stepAt(frame, 480, 96)), [0, 0, 1, 1, 2, 95, 0, 1, 95]);
  // A GIF runs at 50 fps: a drawing holds four frames, and one in six holds five.
  assert.deepEqual([0, 4, 5, 8, 9, 399, 400].map((frame) => stepAt(frame, 400, 96)), [0, 0, 1, 1, 2, 95, 0]);
});

test('zine motion: a box changes print four or six times a second and never repeats one, across the seam too', () => {
  assert.deepEqual([...COPY_RATES], [0, 4, 6]);
  const prints = [[0.4, 4, 2], [0.4, 6, 2], [3.7, 4, 15], [3.7, 6, 22], [8, 4, 32], [8, 6, 48], [12.25, 4, 49], [12.25, 6, 74]] as const;
  for (const [seconds, rate, count] of prints) for (let seed = 1; seed <= 12; seed++) {
    const order = copyOrder(seed, rate, seconds);
    assert.equal(order.length, count);
    order.forEach((copy, i) => assert.notEqual(copy, order[(i + 1) % order.length], `${seconds} s, ${rate} a second, seed ${seed}: print ${i} repeats`));
    assert.ok(order.every((copy) => [0, 1, 2, 3].includes(copy)));
    if (seconds >= 3.7) assert.equal(new Set(order).size, 4, 'all four prints show');
  }
  // At 4 a second a print holds three drawings; at 0 it never changes.
  const at = (step: number) => copyAt(3, step, 4, 8);
  for (let step = 0; step < 96; step += 3) assert.deepEqual([at(step + 1), at(step + 2)], [at(step), at(step)]);
  assert.equal(new Set(Array.from({length: 96}, (_, step) => copyAt(3, step, 0, 8))).size, 1);
  assert.deepEqual([copyAt(3, 96, 4, 8), copyAt(3, -1, 4, 8)], [at(0), at(95)]);
  assert.notDeepEqual(copyOrder(1, 4, 8), copyOrder(2, 4, 8));
});

test('zine motion: a fall is the seven approved drawings, one by one', () => {
  const sheet = {x: 1000, y: 500, rest: 10, turn: 10, from: [100, -200] as const};
  const drawings = Array.from({length: 7}, (_, i) => { const p = fallPose(sheet, i); return [p.x, p.y, p.turn, p.scale, p.height].map(round); });
  assert.deepEqual(drawings, [
    [1100, 300, 10, 1.15, 60], [1068, 364, 9, 1.141, 57], [1040, 420, 7, 1.123, 51], [1018, 464, 4.2, 1.093, 41],
    [1005, 490, 1.4, 1.051, 27], [998.8, 502.4, -0.6, 1.008, 12.5], [1000, 500, 0, 1, 10],
  ]);
  assert.deepEqual(restPose(sheet), {x: 1000, y: 500, turn: 0, scale: 1, height: 10});
  assert.deepEqual(fallPose(sheet, 99), restPose(sheet));
});

test('zine motion: the approved loop drops six sheets, one at a time, at the approved steps', () => {
  assert.deepEqual(fallsFor(96).map(({sheet, start}) => [sheet, start]), [['top-b', 4], ['bottom-b', 20], ['right-b', 37], ['top-a', 52], ['bottom-a', 66], ['right-a', 83]]);
  // Where every sheet lies, how it falls and how big it is.
  assert.deepEqual(Object.entries(PILE_SHEETS).map(([id, s]) => [id, s.x, s.y, s.width, s.height, s.angle, s.rest, s.turn, ...s.from]), [
    ['top-a', 1262, -12, 470, 150, 2.5, 3.4, 4.5, -46, -146], ['top-b', 1330, -10, 440, 146, -2, 4.4, -5, 52, -146],
    ['bottom-a', 1262, 1010, 560, 196, -2, 3.4, 5, 46, 208], ['bottom-b', 1222, 1014, 580, 190, 2, 4.4, -4.5, -58, 202],
    ['right-a', 1872, 508, 330, 380, 3, 3.4, -5, 256, -12], ['right-b', 1884, 560, 310, 440, -3, 4.4, 5.5, 232, 20],
  ]);
});

test('zine motion: a pile keeps two sheets, the new one lands on its twin, and the loop closes at every duration', () => {
  for (let steps = 1; steps <= 400; steps++) {
    const seconds = steps / 12, falls = fallsFor(steps);
    assert.equal(falls.length, steps < 24 ? 0 : steps < 64 ? 2 : steps < 96 ? 4 : 6, `${steps} steps`);
    for (const pile of PILES) assert.ok([0, 2].includes(falls.filter(({sheet}) => sheet.startsWith(pile)).length), 'a pile plays both sheets or none');
    assert.deepEqual([...new Set(falls.map(({sheet}) => sheet.split('-')[0]))], ['top', 'bottom', 'right'].slice(0, falls.length / 2), 'the piles join in this order');
    // One fall ends before the next begins, and before the seam.
    falls.forEach(({start}, i) => { assert.ok(start >= 1); assert.ok(start + 6 <= (falls[i + 1]?.start ?? steps), `${steps} steps: fall ${i} runs into the next`); });
    if (steps % 7 && steps !== 96) continue;
    for (const pile of PILES) {
      for (let step = 0; step < steps; step++) {
        const sheets = pileAt(pile, step, seconds), resting = sheets.filter((sheet) => !sheet.falling).map(({sheet}) => sheet);
        assert.deepEqual([...resting].sort(), [`${pile}-a`, `${pile}-b`], 'one of each at rest: the hidden twin is gone');
        assert.ok(sheets.length <= 3);
        assert.ok(sheets.slice(0, 2).every((sheet) => !sheet.falling), 'the sheet in the air is on top');
      }
      const first = pileAt(pile, 0, seconds);
      assert.deepEqual(first.map(({sheet}) => sheet), [`${pile}-b`, `${pile}-a`]);
      assert.deepEqual(pileAt(pile, steps, seconds), first);
      assert.deepEqual(pileAt(pile, steps - 1, seconds), first);
    }
  }
});

test('zine motion: in the approved loop each sheet lands on top, on its twin, and starts outside the picture', () => {
  const start: Record<PileSheet, number> = {'top-b': 4, 'bottom-b': 20, 'right-b': 37, 'top-a': 52, 'bottom-a': 66, 'right-a': 83};
  for (const pile of PILES) for (const sheet of [`${pile}-a`, `${pile}-b`] as const) {
    const at = start[sheet], inAir = Array.from({length: 96}, (_, step) => step).filter((step) => pileAt(pile, step, 8).some((s) => s.falling && s.sheet === sheet));
    assert.deepEqual(inAir, [at, at + 1, at + 2, at + 3, at + 4, at + 5], sheet);
    const landed = pileAt(pile, at + 6, 8);
    assert.equal(landed.length, 2);
    assert.equal(landed[1].sheet, sheet);
    // The first drawing keeps every corner off the 1920×1080 picture.
    const first = pileAt(pile, at, 8)[2], {width, height, angle} = PILE_SHEETS[sheet], a = ((angle + first.turn) * Math.PI) / 180;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const u = (i * width * first.scale) / 2, v = (j * height * first.scale) / 2;
      return [first.x + u * Math.cos(a) - v * Math.sin(a), first.y + u * Math.sin(a) + v * Math.cos(a)];
    });
    const out = {top: corners.every(([, y]) => y < 0), bottom: corners.every(([, y]) => y > 1080), right: corners.every(([x]) => x > 1920)}[pile];
    assert.ok(out, `${sheet}: ${corners.map((c) => c.map(Math.round).join(' ')).join(', ')}`);
  }
});
