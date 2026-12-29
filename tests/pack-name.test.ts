import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {drawnText, isOutlinedWord, nameIn, packNameProblems, packNames} from './helpers/pack-name';
import {PRE_NAME_RULE_PACKS, isNameChecked} from './helpers/themes';

const NAMES = ['tapeclub'];

// Letters of our own, 70 px tall on the baseline y = 70, at `x`.
const T = (x: number, top = 0) => `M${x} ${top}h60v12h-24V70h-12V${top + 12}h-24Z`;
const L = (x: number, top = 0, base = 70) => `M${x} ${top}h12V${base - 12}h30v12h-42Z`;
const E = (x: number) => `M${x} 0h50v12h-38v17h30v12h-30v17h38v12h-50Z`;
const C = (x: number) => `M${x + 40} 10Q${x} -21 ${x} 35Q${x} 91 ${x + 40} 60V50Q${x + 12} 58 ${x + 12} 35Q${x + 12} 12 ${x + 40} 20Z`; // ends 1 px past the baseline

test('pack name: a pack goes by its id, without the kind, and by its product folder', () => {
  assert.deepEqual(packNames({name: 'tape-club', archiveFolder: 'Tape Club'}), ['tapeclub']);
  assert.deepEqual(packNames({name: 'cut-paste-zine', archiveFolder: 'Cut and Paste Zine'}), ['cutpastezine', 'cutandpastezine']);
  assert.deepEqual(packNames({name: 'prismatic-pop-vertical'}), ['prismaticpop']);
});

test('pack name: the text of a markup is its text nodes and data-text, never an attribute, a style or a title', () => {
  const {texts} = drawnText('<svg aria-label="no"><title>no</title><style>.no{}</style><g data-text="ON AIR"><path d="M0 0"/></g>'
    + '<text x="1">TAPE<tspan> &amp; REEL</tspan></text><img src="x"><div title="a > b">live&#x27;s</div></svg>');
  assert.deepEqual(texts, ['ON AIR', 'TAPE', '& REEL', 'live\'s']);
});

test('pack name: found in any case, spacing or accent, a letter at a time and inside a longer text', () => {
  assert.equal(nameIn(['LIVE', 'Tape-Club TV'], NAMES), 'Tape-Club TV');
  assert.equal(nameIn(['TÁPE', 'CLUB', 'LIVE'], NAMES), 'TÁPE CLUB');
  assert.equal(nameIn(['on', ...'TAPECLUB', 'air'], NAMES), 'T A P E C L U B');
  assert.equal(nameIn(['CLUB', 'TAPE'], NAMES), null);
  assert.equal(nameIn(['cut & paste zine'], ['zinecutter', 'cutpastezine']), 'cut & paste zine');
});

test('pack name: a listed exception lets that text through, and nothing else', () => {
  const exceptions = [{text: 'Glass half full', reason: 'the drink'}];
  assert.equal(nameIn(['GLASS HALF FULL'], ['glass'], exceptions), null);
  assert.equal(nameIn(['GLASS HALF FULL', 'glass kit'], ['glass'], exceptions), 'glass kit');
  // The texts on both sides of it do not join into the name.
  assert.equal(nameIn(['gl', 'glass half full', 'ass'], ['glass'], exceptions), null);
});

test('pack name: a word drawn as one path of outlines is recognised', () => {
  assert.ok(isOutlinedWord(T(0) + L(70) + E(120)), 'capitals');
  assert.ok(isOutlinedWord(C(0) + L(50) + T(100)), 'a round letter past the baseline');
  assert.ok(isOutlinedWord(T(0) + L(70, 25) + E(120)), 'a lowercase height');
  assert.ok(isOutlinedWord(T(0) + L(58) + E(98)), 'kerned');
});

test('pack name: a drawing is not taken for a word', () => {
  assert.equal(isOutlinedWord(T(0) + L(70)), false, 'two shapes');
  assert.equal(isOutlinedWord(L(0) + L(60) + L(120) + L(180)), false, 'one shape repeated');
  assert.equal(isOutlinedWord((T(0) + L(70) + E(120)).replaceAll('Z', '')), false, 'open strokes');
  assert.equal(isOutlinedWord('M0 0H30V70H0ZM40 0H90V70H40ZM120 0L180 0L160 70L100 70Z'), false, 'tiles');
  assert.equal(isOutlinedWord(T(0) + L(70, 0, 60) + E(120)), false, 'off the baseline');
  assert.equal(isOutlinedWord(T(0) + L(70, 40) + E(120)), false, 'a mark far below the letters\' height');
  assert.equal(isOutlinedWord(T(0) + L(50) + E(80)), false, 'shapes over one another');
});

test('pack name: outlines say what they read on their element or around it', () => {
  const word = `<path d="${T(0) + L(70) + E(120)}"/>`;
  assert.equal(drawnText(word).undeclared.length, 1);
  assert.deepEqual(drawnText(`<g data-text="TLE"><g>${word}</g></g>`).undeclared, []);
  assert.deepEqual(drawnText(word.replace('<path', '<path data-text="TLE"')).undeclared, []);
  assert.equal(drawnText(`<g data-text="">${word}</g>`).undeclared.length, 1);
  assert.equal(drawnText(`<g data-text="ON"></g>${word}`).undeclared.length, 1);
  assert.equal(drawnText(`<g data-text="ON"><img src="x"></g>${word}`).undeclared.length, 1, 'an unclosed <img> leaves the group closed');
});

/** A planned file as the check reads it. */
const planned = (piece: string, format: string, rest: Partial<PlannedFile> = {}) =>
  ({composition: 'X', kind: 'block', output: `out/packs/tape-club/blocks/${piece}.${format}`, format, frames: 80, ...rest}) as PlannedFile;

test('pack name: a problem names the piece, the frame and the text, once per piece', () => {
  const draw = ({output}: PlannedFile, frame: number) => (output.includes('alert') && frame >= 40 ? '<text>TAPE CLUB</text>' : '<text>LIVE</text>');
  const plan = [planned('alert', 'png'), planned('alert', 'webm'), planned('label', 'webm'), planned('alert-chat', 'webm', {kind: 'chat'})];
  const {problems} = packNameProblems(plan, 'block', NAMES, [], draw);
  assert.deepEqual(problems, ['alert, frame 40, draws the pack\'s name: "TAPE CLUB"']);
});

test('pack name: a still is read at its own frame, and a mask is not read', () => {
  const read: string[] = [];
  const draw = ({output}: PlannedFile, frame: number) => {
    read.push(`${output.split('/').at(-1)} ${frame}`);
    return '<text/>';
  };
  packNameProblems([planned('card', 'png', {frame: 13}), planned('card-mask', 'png', {role: 'mask'})], 'block', NAMES, [], draw);
  assert.deepEqual(read, ['card.png 13']);
  read.length = 0;
  packNameProblems([planned('card', 'png', {frame: 13}), planned('card', 'webm')], 'block', NAMES, [], draw);
  assert.deepEqual(read.map((line) => Number(line.split(' ')[1])), [13, 0, 10, 20, 30, 40, 50, 60, 70]);
});

test('pack name: undeclared outlines are a problem, and a picture the markup does not hold is reported', () => {
  const outlined = packNameProblems([planned('label', 'png')], 'block', NAMES, [], () => `<path d="${T(0) + L(70) + E(120)}"/>`);
  assert.equal(outlined.problems.length, 1);
  assert.match(outlined.problems[0]!, /^label, frame 0, draws an outlined word .*data-text/);
  for (const tag of ['canvas', 'img', 'image', 'video']) {
    const picture = packNameProblems([planned('stage', 'png')], 'block', NAMES, [], () => `<div><${tag} /></div>`);
    assert.deepEqual(picture, {problems: [], unread: [`stage (<${tag}>)`]});
  }
});

test('pack name: an exception holds the name and has a reason', () => {
  const night = [{text: 'Tape club night', reason: 'the event of the song'}];
  assert.deepEqual(packNameProblems([planned('label', 'png')], 'block', NAMES, night, () => '<text>TAPE CLUB NIGHT</text>').problems, []);
  const of = (text: string, reason: string) => packNameProblems([], 'block', NAMES, [{text, reason}]).problems;
  assert.deepEqual(of('tape club night', 'the event of the song'), []);
  assert.deepEqual(of('tape night', 'the event'), ['the exception "tape night" does not hold the pack\'s name']);
  assert.deepEqual(of('tape club night', ' '), ['the exception "tape club night" gives no reason']);
});

test('pack name: a real pack is drawn and read, piece by piece', () => {
  // The safe-zone guides of the vertical pack are the pieces of this repo that write text: a pack named after one fails.
  const manifest = parsePackManifest(JSON.parse(readFileSync(new URL('../packs/prismatic-pop-vertical.json', import.meta.url), 'utf8')));
  const plan = planPack(manifest, realPackDeps);
  const {problems} = packNameProblems(plan, 'vertical', packNames({name: 'message-bar'}));
  assert.ok(problems.length > 0);
  for (const problem of problems) assert.match(problem, /^prismatic-pop-vertical-.*guide.*, frame 0, draws the pack's name: "Message bar"$/);
  assert.deepEqual(packNameProblems(plan, 'vertical', packNames(manifest)).problems, []);
});

test('pack name: the packs on sale before the rule and the packs of backgrounds are left out, every other one is checked', () => {
  for (const pack of PRE_NAME_RULE_PACKS) {
    assert.ok(existsSync(new URL(`../packs/${pack}.json`, import.meta.url)), `packs/${pack}.json`);
    assert.equal(isNameChecked(pack), false, pack);
  }
  for (const pack of ['galaxy-backgrounds', 'background-wildfire-smoke']) assert.equal(isNameChecked(pack), false, pack);
  for (const pack of ['sand-terminal', 'vaporwave-horizon', 'tape-club', 'a-new-kit-vertical']) assert.equal(isNameChecked(pack), true, pack);
});
