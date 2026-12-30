import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {sceneAt, scenePose, scenes} from '../src/backgrounds/tape-club/scene';
import {face} from '../src/overlays/tape-club/cassette';
import {label} from '../src/overlays/tape-club/lettering';
import {alertArt, alertPose, alertStamp, alertText, barGeometry, blockArt, blockText, chatArt, chatText, frameArt, frameWidth, stickerArt, windowOf, type Block} from '../src/overlays/tape-club/panels';
import {colors, eventIndex, icon, lanes, P, speedMark, stripes} from '../src/overlays/tape-club/print';

const size = {width: 456, height: 112};
const base = {...size, ornaments: 'tape', shape: 'rectangle', tone: 'pink', alert: false} as const;
// Keep the approved print digest independent of the metadata on outlined words.
const digest = (markup: string[]) => createHash('sha256').update(
  markup.join('\n').replace(/ data-text="(?:PLAY|CAM|PAUSE|REW|EJECT)"/g, ''),
).digest('hex').slice(0, 20);
const inspect = (name: string, parts: string[], expected: string) => {
  for (const piece of parts) {
    assert.doesNotMatch(piece, /NaN|undefined|Infinity|\s(?:width|height|r)="-|mix-blend-mode|<filter/);
    const ids = Array.from(piece.matchAll(/ id="([^"]+)"/g), m => m[1]);
    assert.equal(ids.length, new Set(ids).size);
    for (const [, ref] of piece.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), ref);
  }
  assert.equal(digest(parts), expected, name);
};

test('Tape Club stock, face, window and read head', () => {
  assert.equal(face.width * 103, 187 * face.height);
  assert.deepEqual([colors.follow, colors.sub, colors.tip], [P.pink, P.gold, P.sky]);
  assert.equal(new Set(lanes).size, 5);
  assert.equal(new Set(Object.values(colors)).size, 6);
  assert.deepEqual(windowOf({...base, fit: 'window'}), {x: 0, y: 0, ...size, radius: 0});
  const window = frameArt('small', {...base, width: 340, height: 192, fit: 'window'}, 0);
  assert.ok(window.includes('M0.5 0.5H363.5V255.5H0.5Z M12 42h340v192h-340Z'));
  assert.deepEqual(chatText({width: 364, height: 710}), {x: 21, y: 119, width: 322, height: 535});
  assert.deepEqual(blockText(base), {x: 30, y: 48, width: 400, height: 40});
  assert.deepEqual(alertText({width: 830, height: 140}, true), {x: 26, y: 13, width: 600, height: 109});
  assert.deepEqual(alertText(size, true), {x: 26, y: 13, width: 365, height: 81});
  assert.deepEqual(alertText(size, false), {x: 26, y: 13, width: 405, height: 81});
  assert.deepEqual(blockText({...base, width: 640, height: 360}), {x: 26, y: 61, width: 588, height: 243});
  assert.deepEqual(blockText({...base, width: 160, height: 160, shape: 'circle'}), {x: 43.5, y: 43.5, width: 73, height: 73});
  assert.deepEqual(windowOf({...base, fit: 'screen'}), {x: 16, y: 44, width: 424, height: 48, radius: 0});
  for (const t of [0, .137, .673, .999]) {
    assert.equal(scenePose('break', t).travel, 0);
    assert.equal(scenePose('waiting', t).travel, t);
  }
  assert.equal(scenePose('ending', .81).state, 'eject');
  assert.equal(scenePose('ending', .81).travel, -2);
  assert.equal(scenePose('ending', 1).release, 0);
  assert.equal(scenePose('ending', .35).state, 'rewind');
  assert.equal(alertPose(.5, 5).progress, 1);
  assert.equal(alertArt('cta', size, 'follow', 0, 5), '');
  assert.equal(alertArt('cta', size, 'follow', 1, 5), '');
});

test('Tape Club screens at rest, in motion and at ejection', () => {
  const shots = scenes.flatMap(s => [0, .171, .711, .81, .94].map(t => sceneAt(s, t, 721)));
  assert.notEqual(sceneAt('feature', .171, 809), shots[6]);
  inspect('screens', shots, '57815a103435a328e454');
});

test('Tape Club parts, both cuts and all six inserts', () => {
  const drawings: string[] = [];
  for (const t of [.04, .263, .955]) {
    for (const ornaments of ['none', 'tape'] as const) {
      const p = {...base, ornaments};
      const boxes: Block[] = [p, {...p, width: 320, height: 64}, {...p, width: 480, height: 96, tone: 'gold'},
        {...p, width: 640, height: 360}, {...p, width: 160, height: 160, shape: 'circle'}, {...p, alert: true, tone: 'sky'}];
      drawings.push(...boxes.map(b => blockArt('bar', b, t, 5)));
      drawings.push(chatArt('index', {...p, width: 364, height: 710}, t));
      drawings.push(frameArt('frame', {...p, fit: 'window', width: 1408, height: 792}, t),
        frameArt('frame', {...p, fit: 'window', width: 340, height: 192}, t),
        frameArt('frame', {...p, fit: 'window', width: 400, height: 400, shape: 'circle'}, t),
        frameArt('frame', {...p, fit: 'screen', width: 1080, height: 1920}, t));
    }
    drawings.push(...eventIndex.map(kind => alertArt('insert', {width: 830, height: 140}, kind, t, 5)));
    for (const item of ['cassette', 'transport', 'mark'] as const) drawings.push(stickerArt('decal', item, t));
  }
  inspect('hardware', drawings, 'f6596b106708d562f7ab');
});

test('The five stripes stay centered on the cassette plate, including the sticker', () => {
  const mark = speedMark(0, 0);
  assert.ok(mark.includes('skewX(-32)'));
  for (const [i, color] of lanes.entries()) {
    assert.ok(mark.includes(`x="${15 * i}" y="0" width="13" height="17" rx="0" fill="${color}"`));
  }
  // Include the skew overhang on the left when matching the center of the 329 × 38 plate.
  const centerOffset = (73 - 17 * Math.tan(32 * Math.PI / 180)) / 2;
  const centered = speedMark(465.5 - 1.2 * centerOffset, 466 - 1.2 * 8.5, 1.2);
  assert.ok(stickerArt('stock', 'cassette', 0).includes(centered));
  for (const scene of scenes.filter(s => s !== 'signal')) assert.ok(sceneAt(scene, 0, 721).includes(centered), scene);
  assert.ok(blockArt('card', {...base, width: 640, height: 360}, .5, 12).includes(speedMark(33, 21)));
});

test('Event stock leaves the left edge for the viewer, and uses exactly one small stamp', () => {
  assert.deepEqual(barGeometry({width: 320, height: 64}), {small: true, x: 8, y: 8, width: 304, height: 46, band: 0});
  const regular = barGeometry(size);
  assert.deepEqual(regular, {small: false, x: 16, y: 15, width: 424, height: 76, band: 30});
  for (const ornaments of ['tape', 'none'] as const) {
    const block = {...base, ornaments};
    assert.doesNotMatch(blockArt('wide', block, .5, 5), /data-reel|port|window0/);
    assert.equal(blockText(block).width, 400);
    for (const kind of eventIndex) {
      const art = alertArt('slot', size, kind, .5, 5, ornaments === 'tape');
      assert.doesNotMatch(art, /data-reel|window0/);
      const stamp = icon(kind, 412, 28, .78, P.ink);
      assert.equal(art.split(stamp).length, ornaments === 'tape' ? 2 : 1);
    }
  }
  const coin = icon('tip', 9.5, 9.5, .54, P.ink);
  assert.match(coin, /A16 16.*fill-rule="evenodd"/);
  assert.doesNotMatch(coin, /<circle/);
});

test('The wide insert keeps its amount and stamp 15 pixels inside the diagonal print', () => {
  for (const width of [699, 700, 830, 1200]) {
    const surface = {width, height: 140};
    const stamp = alertStamp(alertText(surface, true));
    const stripe = width - 153;
    assert.equal(stamp.x + stamp.size, width < 700 ? width - 29 : stripe - 15);
    assert.equal(stamp.size, 30);
    assert.equal(stamp.y, 13);
    const plate = alertArt('rail', surface, 'raid', .5, 5);
    assert.ok(plate.includes(icon('raid', stamp.x + 15, 28, .78, P.ink)));
    assert.equal(plate.includes('rail-cut'), width >= 700);
  }
});

test('Smooth stock has no grilles, scales, barcodes or decorative lettering', () => {
  // Fixed words are outlined glyphs. Remove only the permitted transport legend
  // before checking for any further paths using currentColor or live text.
  const smooth = (art: string, legend = '') => {
    assert.ok(art.includes(legend));
    const rest = art.replace(legend, '');
    assert.doesNotMatch(rest, /currentColor|<g color=|<text\b|grip|barcode/i);
    for (const [, id] of rest.matchAll(/<pattern id="([^"]+)"/g)) assert.match(id, /dot$|^scan$/);
    // The old barcode was 32 narrow bars. The case had twin graduated scales,
    // the sunset had a ticked dial, and the frame had a second bank of lights.
    assert.doesNotMatch(rest, /width="(?:1\.6|3\.2)" height="(?:18|21)"|#c6b9ad|y="-373" width="3\.6"|#90899f/);
  };
  for (const [width, height, fit] of [[1408, 792, 'window'], [340, 192, 'window'], [1920, 1080, 'screen']] as const) {
    const frame = {...base, width, height, fit};
    const art = frameArt('frame', frame, .6);
    const clean = frameArt('frame', {...frame, ornaments: 'none'}, .6);
    smooth(clean);
    smooth(art, label(width >= 1160 ? 'play' : 'capture', 45, 28, 18, P.cream));
    assert.ok(art.includes(icon('play', 25, 21, .62, P.sky)));
    for (const drawing of [clean, art]) {
      assert.doesNotMatch(drawing, /width="182" height="28"/);
      assert.equal(drawing.split('data-track=').length - 1, 1);
    }
    assert.equal(frameWidth(frame), fit === 'screen' ? width : width === 1408 ? 1434 : 364);
    assert.ok(art.includes('M0.5 0.5H' + (frameWidth(frame) - .5)));
  }
  for (const ornaments of ['none', 'tape'] as const) {
    const p = {...base, ornaments};
    smooth(chatArt('index', {...p, width: 364, height: 710}, .5));
    for (const b of [p, {...p, width: 320, height: 64}, {...p, width: 640, height: 360}, {...p, alert: true}]) {
      smooth(blockArt('case', b, .5, 5));
    }
    for (const width of [280, 400, 560]) {
      const round = {...p, width, height: width, shape: 'circle', fit: 'window'} as const;
      const ring = frameArt('ring', round, .5);
      smooth(ring);
      assert.doesNotMatch(ring, /width="2" height="6"/);
      assert.equal(ring.split('fill="' + P.pink + '"').length - 1, ornaments === 'tape' ? 3 : 1);
      assert.notEqual(ring, frameArt('ring', round, 0));
      assert.match(frameArt('ring', round, .25), /rotate\(90\)/);
    }
  }
  for (const scene of scenes) {
    for (const t of [.2, .81]) {
      const art = sceneAt(scene, t, 721);
      const {state} = scenePose(scene, t);
      const color = {play: P.sky, pause: P.gold, rewind: P.pink, eject: P.cream}[state];
      smooth(art, scene === 'signal' ? '' : label(state, 529, 375, 23, color));
      assert.ok(art.includes('fill="url(#scan)"'));
    }
  }
  const mark = stickerArt('stock', 'mark', .3);
  smooth(mark);
  smooth(stickerArt('keys', 'transport', .3));
  // At (116,21) inside the clipped corner, the last stripe must still show.
  assert.ok(mark.includes(stripes(10, 31, 154, 10.5)));
  const normal = 106 * Math.sin(32 * Math.PI / 180) - 10 * Math.cos(32 * Math.PI / 180);
  assert.ok(normal > 4.22 * 10.5 && normal < 5 * 10.5);
  assert.ok(mark.includes('M-106 -24H67M-106 4H22'));
  const tape = stickerArt('tape', 'cassette', .3);
  smooth(tape, label('play', 529, 375, 23, P.sky));
  assert.equal(tape.split('data-reel').length - 1, 2);
  assert.ok(tape.includes('M322 157H598M322 201H532M322 245H461'));
});
