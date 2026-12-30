import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {packNameProblems, packNames} from './helpers/pack-name';
import {PACK_NAME_EXCEPTIONS, isNameChecked} from './helpers/themes';

/**
 * No piece of a pack draws the pack's own name (owner, 2026-12-29): the stream is the buyer's. Every overlay pack in
 * packs/ but those on sale before the rule, one test per kind; `npm run test:kit` narrows it to a pack (PACK_NAME_ONLY).
 */

const folder = new URL('../packs/', import.meta.url);
const only = process.env.PACK_NAME_ONLY;
const packs = readdirSync(folder)
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.slice(0, -'.json'.length))
  .filter((pack) => isNameChecked(pack) && (only === undefined || pack === only));
assert.ok(packs.length > 0, `no pack to check${only === undefined ? '' : `: PACK_NAME_ONLY is "${only}"`}`);

for (const pack of packs) {
  const manifest = parsePackManifest(JSON.parse(readFileSync(new URL(`${pack}.json`, folder), 'utf8')));
  const plan = planPack(manifest, realPackDeps);
  for (const kind of new Set(plan.map((file) => file.kind))) {
    test(`pack name [${pack}] ${kind}: no piece draws it`, (t) => {
      const {problems, unread} = packNameProblems(plan, kind, packNames(manifest), PACK_NAME_EXCEPTIONS[pack]);
      if (unread.length > 0) t.diagnostic(`NOT READ, look at them for the name: ${unread.join(', ')}`);
      assert.deepEqual(problems, [], `${problems.length} problem(s) in ${pack}. The name stays on the cover, the listing, the guide and the file names; `
        + 'a word used in another sense goes in PACK_NAME_EXCEPTIONS (tests/helpers/themes.ts), with the reason');
    });
  }
}
