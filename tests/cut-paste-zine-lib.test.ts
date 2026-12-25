import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createSketch, drawPiece, f1, fbm2, noise2, path, rect, SHADOW, shade, type Point, type Sketch} from '../src/overlays/cut-paste-zine/context';
import {areaPath, around, away, crease, knife, CORE, opening, PAPER, paper, ragged, rip, sheet, staple, tapeAt, TONER, torn, type Silhouette} from '../src/overlays/cut-paste-zine/paper';
import {COPY_LEAN, COPY_TILT, GLYPHS, halftone, LOOKS, newsprint, page, photoBlot, photoCrumple, print, sharedDefs, tame, toner, xerox} from '../src/overlays/cut-paste-zine/print';

/**
 * The library was ported from the drawings the owner approved, and the proof of the port is the same string,
 * byte for byte: the fingerprints below were taken from the approved source, not from this code. The order of the
 * draws, the rounding and the ids are part of the art, so a change here changes every piece of the kit.
 * The two with print on them (page, newsprint) were taken again on 2026-12-23, when chance words were tamed (tame, print.ts).
 */
const APPROVED: Record<string, string> = JSON.parse(readFileSync(new URL('./__snapshots__/cut-paste-zine-lib.json', import.meta.url), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const drawn = (seed: number, copy: number, draw: (s: Sketch) => string) => {
  const s = createSketch('t-', {seed, copy}), body = draw(s);
  return s.defs() + '\n' + body;
};

const CASES: Record<string, [number, (s: Sketch) => string]> = {
  'sheet-cut': [5, (s) => sheet(s, {w: 200, h: 90, fill: PAPER.pink, height: 7, folds: crease(s, 40, 0, 60, 90, 0.9)})],
  'sheet-torn': [6, (s) => torn(s, 320, 210, PAPER.blue, 12, {folds: crease(s, 0, 120, 320, 96)})],
  'sheet-mixed': [7, (s) => sheet(s, {w: 260, h: 180, fill: PAPER.white, height: 5, sides: [0, 9, 0, 6], wild: 0.6, err: 0.9, grain: 0.5, light: 0.3, inner: path('M0 0H50', '#000')})],
  'sheet-calm': [8, (s) => paper(s, 300, 60, PAPER.white, 3, {calm: true, err: 0.9})],
  'sheet-fold': [9, (s) => sheet(s, {w: 450, h: 110, fill: PAPER.blue, height: 6, fold: 38, back: PAPER.white})],
  'sheet-tilted': [10, (s) => s.at(12.34, -7, -33.5, () => s.at(4, 5, 8, () => paper(s, 180, 170, PAPER.lime, 14)))],
  'rip': [11, (s) => rip(s, [[838, 52], [900, 45], [1010, 49], [1108, 44], [1150, 58], [1100, 72], [985, 69], [900, 74]], rect(820, 36, 350, 48, PAPER.blue), 5, {width: 9, wild: 0.6})],
  'rip-plain': [12, (s) => rip(s, [[838, 52], [900, 45], [1010, 49], [1108, 44], [1150, 58], [1100, 72], [985, 69], [900, 74]], '', 4)],
  'opening': [13, (s) => opening(s, {x: 52, y: 82, width: 1408, height: 792}, [5, 7, 4, 3], TONER, 5)],
  'knife': [14, (s) => knife(s, around(s, 200, 201, 204.2, 31, 0.7, -1.8), PAPER.white, 4)],
  'ragged': [15, (s) => path(ragged(s, {x: 28, y: 58, width: 308, height: 508}, 77), TONER) + path(areaPath({x: 28, y: 58, width: 308, height: 508}, 8), '#000') + [[0, 0], [100, 100], [400, 900]].map(([x, y]) => away({x: 28, y: 58, width: 308, height: 508}, x, y)).join(' ')],
  'tape': [16, (s) => tapeAt(s, 43, 43, 104, -44) + tapeAt(s, 1694, 41, 122, -4, 27)],
  'staple': [17, (s) => s.at(6, 30, 78, () => staple(s, 26)) + staple(s)],
  'halftone': [18, (s) => halftone(s, 120, 80, (x, y) => x / 90 - y / 200, 5.8, '#000', {x0: 3, y0: -4, jitter: 0.07})],
  'photo-blot': [19, (s) => halftone(s, 200, 160, photoBlot(s, 200, 160, 3.4), 6, TONER)],
  'photo-crumple': [20, (s) => halftone(s, 200, 160, photoCrumple(s, 200, 160, 13), 6, TONER)],
  'page': [21, (s) => page(s, 420, 460, {cols: 3, k: 4.7, head: 44, photo: 0.6, pitch: 6})],
  'newsprint': [22, (s) => newsprint(s, 400, 300, PAPER.news, 5, {sides: [10, 5, 0, 0], page: {cols: 3, k: 4.7, head: 0, photo: 0}, inner: '<g/>'})],
};
/** Drawn in every copy: the toner in the main stream (xerox, toner) and the one with a stream of its own (print). */
const COPIED: Record<string, [number, (s: Sketch) => string]> = {
  'print': [31, (s) => print(s, 400, 364, 710, {glass: [7, 0, 0, 8], turn: -0.8, hairs: 4, dust: 0.8, body: rect(0, 0, 9, 9, '#000'), hole: 'M9 9h9v9z'}) + f1(s.between(0, 100))],
  'xerox': [32, (s) => xerox(s, 374, 256, PAPER.white, 5, {copy: {glass: [17, 13, 12, 5], turn: 1.1, variant: 1, dust: 1.4, body: halftone(s, 374, 90, (_x, y) => 0.75 - y / 110, 5.4, '#000', {jitter: 0.05})}})],
  'toner-wide': [33, (s) => toner(s, 1424, 38, {turn: 0, dust: 1.5, variant: 5}) + f1(s.between(0, 100))],
};

test('every primitive draws the approved string', () => {
  const now: Record<string, string> = {};
  for (const [name, [seed, draw]] of Object.entries(CASES)) now[name] = sha(drawn(seed, 0, draw));
  for (const [name, [seed, draw]] of Object.entries(COPIED)) for (let copy = 0; copy < 4; copy++) now[name + '/' + copy] = sha(drawn(seed, copy, draw));
  now['sheet-bare'] = sha(drawn(41, 0, (s) => {
    const seen: string[] = [], bare = ({d, points}: Silhouette) => { seen.push(d + JSON.stringify(points)); };
    const first = torn(s, 300, 180, PAPER.pink, 0, {bare}) + seen[0];
    return first + paper(s, 90, 40, PAPER.pink, 0, {bare}) + seen[1];
  }));
  now['shared-defs'] = sha(sharedDefs());
  assert.deepEqual(now, APPROVED);
});

// The fingerprints say that something changed; the rules below say what.

test('the colours of the kit', () => {
  assert.deepEqual(PAPER, {
    table: '#1F4F43', line: '#BFE3D1', white: '#F4F3EF', grey: '#C9C8C5', news: '#DAD8D2', pink: '#F3A6BC', blue: '#A8CFE7', lime: '#CBF03E',
  });
  assert.deepEqual([SHADOW, TONER, CORE], ['#0E0B0A', '#1B191A', '#F8F7F3']);
});

test('one light: a shadow falls right and down whatever the tilt, and softens and fades with the height', () => {
  const s = createSketch('t-', {seed: 1});
  assert.deepEqual(s.offset(10).map((v) => +v.toFixed(6)), [5.5, 8.5]);
  for (const tilt of [-33, 12, 90]) {
    s.at(0, 0, tilt, () => {
      const [x, y] = s.offset(10), a = (tilt * Math.PI) / 180;
      assert.ok(Math.abs(x * Math.cos(a) - y * Math.sin(a) - 5.5) < 1e-9 && Math.abs(x * Math.sin(a) + y * Math.cos(a) - 8.5) < 1e-9, `tilt ${tilt}`);
      return '';
    });
  }
  assert.deepEqual([0, 10, 15, 60].map((height) => +shade(height).toFixed(3)), [0.42, 0.34, 0.3, 0.3]);
  s.cast(9);
  s.cast(9);
  assert.equal(s.defs().match(/<filter/g)?.length, 1, 'one filter per height');
  assert.match(s.defs(), /stdDeviation="4\.5"/);
});

test('each side is cut or torn on its own, and only a torn one leaves its place', () => {
  const reach = (sides: number[]) => {
    let points: readonly Point[] = [];
    sheet(createSketch('t-', {seed: 3}), {w: 400, h: 300, fill: PAPER.news, err: 0, sides, bare: (silhouette) => { points = silhouette.points; }});
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return [-Math.min(...ys), Math.max(...xs) - 400, Math.max(...ys) - 300, -Math.min(...xs)];
  };
  for (let side = 0; side < 4; side++) {
    const out = reach([0, 1, 2, 3].map((i) => (i === side ? 24 : 0)));
    out.forEach((px, i) => assert.ok(i === side ? px > 8 : Math.abs(px) < 1e-9, `side ${side} torn, side ${i} out by ${px}`));
  }
});

test('the screen leans 25 degrees and no dot is thinner than 2 px', () => {
  const s = createSketch('t-', {seed: 1}), dots = halftone(s, 200, 200, () => 0.02, 8, '#000');
  const at = new Set([...dots.matchAll(/M(\S+) (\S+)h/g)].map((m) => `${m[1]} ${m[2]}`));
  assert.ok(at.has('100 100') && at.has(`${f1(100 + 8 * 0.906308)} ${f1(100 + 8 * 0.422618)}`));
  assert.deepEqual([...dots.matchAll(/stroke-width="([^"]+)"/g)].map((m) => m[1]), ['2']);
  assert.ok(!halftone(s, 200, 200, () => 0, 8, '#000').includes('<path'), 'white stays white');
});

test('the cloud is three octaves, the widest the strongest', () => {
  const cloud = fbm2(createSketch('', {seed: 9}), 40), s = createSketch('', {seed: 9});
  const [a, b, c] = [noise2(s, 40), noise2(s, 40 / 2.1), noise2(s, 40 / 4.3)];
  for (const [x, y] of [[3, 5], [81, 17], [240, 333]]) assert.ok(Math.abs(cloud(x, y) - (a(x, y) * 0.55 + b(x, y) * 0.3 + c(x, y) * 0.15)) < 1e-12);
});

test('twelve copiers: three grains in four copies, none like another', () => {
  const defs = sharedDefs(), seeds: Record<string, string[]> = {};
  for (const [, id, body] of defs.matchAll(/<filter id="toner(\d\d)"(.*?)<\/filter>/g)) {
    assert.deepEqual([...body.matchAll(/baseFrequency="([^"]+)"/g)].map((m) => m[1]), ['.62', '.0016 .05']);
    seeds[id] = [...body.matchAll(/ seed="(\d+)"/g)].map((m) => m[1]);
  }
  assert.deepEqual(seeds, {
    '00': ['7', '8'], '01': ['107', '108'], '02': ['207', '208'], '03': ['307', '308'],
    10: ['23', '24'], 11: ['123', '124'], 12: ['223', '224'], 13: ['323', '324'],
    20: ['41', '42'], 21: ['141', '142'], 22: ['241', '242'], 23: ['341', '342'],
  });
  assert.match(defs, /id="grainf".*?baseFrequency="\.85" numOctaves="2" seed="3".*?id="fibref".*?baseFrequency="\.32 \.5" numOctaves="3" seed="11"/);
});

test('a new copy changes the print alone: what is drawn after it stays', () => {
  assert.deepEqual([COPY_TILT, COPY_LEAN], [[0, 0.3, -0.25, 0.15], [0, 0.16, -0.13, 0.07]]);
  for (const draw of [
    (s: Sketch) => toner(s, 300, 200, {glass: [9, 9, 9, 9]}),
    (s: Sketch) => print(s, 12, 300, 200, {glass: [9, 9, 9, 9]}),
  ]) {
    const after = [0, 1, 2, 3].map((copy) => {
      const s = createSketch('t-', {seed: 5, copy}), drawn = draw(s);
      return {drawn, next: s.random()};
    });
    assert.equal(new Set(after.map(({drawn}) => drawn)).size, 4);
    assert.equal(new Set(after.map(({next}) => next)).size, 1);
  }
});

test('a copied photograph passes through the copier, and only it changes with the copy', () => {
  const draw = (copy: number, copied: boolean) => page(createSketch('t-', {seed: 8, copy}), 400, 300, {cols: 3, copied});
  assert.ok(!draw(0, false).includes('filter='));
  assert.equal(draw(2, true).match(/filter="url\(#toner12\)"/g)?.length, 1);
  assert.equal(draw(2, true).replace('#toner12', '#toner10'), draw(0, true));
  const rest = (text: string) => text.slice(text.lastIndexOf('<g fill="none" stroke="#1B191A">'));
  assert.equal(rest(draw(0, true)), rest(draw(0, false)), 'the writing stays where it was');
  // The photograph itself, on a page whose letters are too big to write any: black toner, with more contrast than the ink of the press.
  for (const [copied, contrast, color] of [[true, 3, '#000'], [false, 2.3, TONER]] as const) {
    const s = createSketch('t-', {seed: 8, copy: 2});
    s.random(); // where the photograph goes
    s.random(); // where the first paragraph ends
    const photo = halftone(s, 200, 100, photoBlot(s, 200, 100, contrast), 6, color, {x0: 14, y0: 14});
    const whole = page(createSketch('t-', {seed: 8, copy: 2}), 228, 214, {cols: 1, k: 1000, head: 0, photo: 0.5, pitch: 6, copied});
    assert.ok(photo.length > 2000 && whole.startsWith(copied ? `<g filter="url(#toner12)">${photo}</g>` : photo + '<rect '), `copied ${copied}`);
  }
});

test('what a call leaves out: 26 facets, a sheet of newspaper torn on every side, an original 1.4 degrees crooked', () => {
  const same = (given: (s: Sketch) => string, left: (s: Sketch) => string) => assert.equal(drawn(8, 0, left), drawn(8, 0, given));
  same((s) => halftone(s, 200, 160, photoCrumple(s, 200, 160, 26), 6, TONER), (s) => halftone(s, 200, 160, photoCrumple(s, 200, 160), 6, TONER));
  same((s) => newsprint(s, 300, 200, PAPER.news, 5, {sides: [4, 11, 8, 3]}), (s) => newsprint(s, 300, 200, PAPER.news, 5));
  same((s) => toner(s, 300, 200, {turn: 1.4, glass: [9, 9, 9, 9]}), (s) => toner(s, 300, 200, {glass: [9, 9, 9, 9]}));
});

test('a piece carries every def it points at, and another seed draws another piece', () => {
  const piece = (seed: number) => drawPiece('chat', {w: 364, h: 710, seed}, (s) => torn(s, 160, 120, PAPER.pink, 9)), markup = piece(1);
  const ids = new Set([...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])), used = [...markup.matchAll(/(?:href="|url\()#(chat-[^")]+)/g)].map((m) => m[1]);
  assert.ok(used.length > 5, `${used.length} references`);
  for (const id of used) assert.ok(ids.has(id), id);
  assert.notEqual(piece(2).replaceAll('chat-364-710-2-', 'chat-364-710-1-'), markup);
});

test('two drawings made in turns are the two made alone, and no id is shared', () => {
  const steps = (s: Sketch) => [
    () => s.at(3, 4, 9, () => torn(s, 160, 120, PAPER.pink, 9)), () => xerox(s, 180, 160, PAPER.white, 5, {copy: {glass: [9, 0, 0, 9]}}), () => tapeAt(s, 40, 20, 90, -8),
  ];
  const alone = [1, 2].map((copy) => { const s = createSketch(`p${copy}-`, {seed: 4, copy}); return [steps(s).map((step) => step()).join(''), s.defs()]; });
  const both = [1, 2].map((copy) => createSketch(`p${copy}-`, {seed: 4, copy})), turns = both.map(steps), out = ['', ''];
  for (let i = 0; i < 3; i++) for (const side of [1, 0]) out[side] += turns[side][i]();
  assert.deepEqual(out.map((body, side) => [body, both[side].defs()]), alone);

  const piece = (seed: number, copy: number) => drawPiece('chat', {w: 364, h: 710, seed, copy}, (s) => torn(s, 160, 120, PAPER.pink, 9));
  assert.equal(piece(1, 0), piece(1, 0));
  const ids = [piece(1, 0), piece(1, 1), piece(2, 0)].map((markup) => [...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(ids[0].every((id) => id.startsWith('chat-364-710-1-0---')));
  assert.equal(new Set(ids.flat()).size, ids.flat().length);
});

test('no word of the print reads as an insult: a run that would changes one glyph for another as wide', () => {
  // By looks: n + i or the slanted g + a letter with a tail, and three more.
  const forbidden = /n[ig][pgy]|fa[pg]|iap|cn+t/, width = (word: string) => [...word].reduce((sum, look) => sum + GLYPHS[LOOKS.indexOf(look)][0], 0);
  assert.equal(new Set(LOOKS).size, GLYPHS.length, 'each glyph has a look of its own');
  // The word on the tear of the blue bar (2026-12-23), and one for each run; the rest of the word stays.
  for (const [word, tamed] of [['nggmi', 'dggmi'], ['anig', 'adig'], ['nip', 'dip'], ['ngy', 'dgy'], ['tfagt', 'tfant'], ['fap', 'fan'], ['ciapm', 'cianm'], ['cnt', 'cdt'], ['ecnnta', 'ecdnta'], ['npt', 'npt'], ['', '']]) {
    assert.equal(tame(word), tamed, word);
  }
  // Runs that overlap or follow one another, and every word of four glyphs or fewer.
  assert.equal(tame('ngpnigcnntfap'), 'dgpdigcdntfan');
  let words = [''];
  for (let size = 1; size <= 4; size++) {
    words = words.flatMap((word) => LOOKS.map((look) => word + look));
    for (const word of words) {
      const safe = tame(word);
      if (forbidden.test(safe) || safe.length !== word.length || Math.abs(width(safe) - width(word)) > 1e-9) assert.fail(`${word} became ${safe}`);
      if (!forbidden.test(word)) assert.equal(safe, word);
    }
  }
});

test('nothing here is a word, a picture or a blend, and every number is a number', () => {
  const all = [sharedDefs(), ...[...Object.values(CASES), ...Object.values(COPIED)].map(([seed, draw]) => drawn(seed, 1, draw))].join('');
  assert.doesNotMatch(all, /<text|<image|mix-blend|feBlend|NaN|undefined|Infinity|https?:/);
});
