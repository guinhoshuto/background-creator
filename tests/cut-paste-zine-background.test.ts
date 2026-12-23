import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {PILES, PILE_SHEETS, pileAt, type PileSheet} from '../src/backgrounds/cut-paste-zine/falls';
import {drawMat, drawPileSheet, poseSheet} from '../src/backgrounds/cut-paste-zine/mat';
import {LOOSE_SHEETS} from '../src/backgrounds/cut-paste-zine/scene';

/** The mat the owner approved, by the fingerprint of its approved source: the port gives the same string, byte for byte. Those with print on them were taken again on 2026-12-23, when chance words were tamed (tame, print.ts): nothing but letters changed. */
const APPROVED: Record<string, string> = JSON.parse(readFileSync(new URL('./__snapshots__/cut-paste-zine-background.json', import.meta.url), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const SHEETS = Object.keys(PILE_SHEETS) as PileSheet[];

test('the mat and the six sheets that fall are the approved drawings', () => {
  const now = Object.fromEntries([['table', drawMat(1, LOOSE_SHEETS)] as const, ...SHEETS.map((id) => [id, drawPileSheet(id)] as const)].map(([id, {defs, body}]) => [id, sha(defs + '\n' + body)]));
  assert.deepEqual(now, Object.fromEntries(['table', ...SHEETS].map((id) => [id, APPROVED[id]])));
});

test('every sheet lies and falls over its own shadow, as approved', () => {
  const drawn = Object.fromEntries(SHEETS.map((id) => [id, drawPileSheet(id)]));
  const steps = Object.keys(APPROVED).filter((key) => key.startsWith('step-'));
  assert.equal(steps.length, 15);
  for (const key of steps) {
    const layers = PILES.flatMap((pile) => pileAt(pile, Number(key.slice(5)), 8));
    assert.equal(sha(layers.map((posed, i) => poseSheet(posed.sheet, posed, drawn[posed.sheet], `cast${i}`)).join('')), APPROVED[key], key);
  }
});
