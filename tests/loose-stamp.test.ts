import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {STAMPS, liveGrain, stamp} from '../src/backgrounds/pen-pal/stamps';
import {LooseStamp, STAMP_NAMES, looseStampLoopSchema} from '../src/overlays/post';

// The loose Pen Pal Post stamps (src/overlays/post/LooseStampLoop.tsx), measured on the markup.

const CANVAS = 304;
const markupOf = (name: string, extra: object = {}) =>
  renderToStaticMarkup(createElement(LooseStamp, {props: looseStampLoopSchema.parse({stamp: name, ...extra})}));

/** Where the stamp and its shadow land, in canvas px, read from the groups around the two perforated edges. */
const placed = (name: string) => {
  const number = '(-?[\\d.]+)';
  const group = `<g transform="translate\\(${number} ${number}\\) rotate\\(${number}\\) scale\\(${number}\\)">`;
  const found = markupOf(name).match(new RegExp(`</defs>${group}${group}${group}<path d="M0 0[^"]+" fill="([^"]+)"`));
  assert.ok(found, `${name}: the shadow is the first thing drawn, inside the scale and the centring`);
  const [cx, cy, turn, scale, ox, oy, innerTurn, innerScale, sx, sy, shadowTurn, shadowScale] = found.slice(1, 13).map(Number) as [number, number, number, number, number, number, number, number, number, number, number, number];
  assert.deepEqual([turn, innerTurn, innerScale, shadowTurn, shadowScale], [0, 0, 1, 0, 1], `${name}: straight, scaled once`);
  const {w, h} = STAMPS[name as keyof typeof STAMPS];
  const left = cx + ox * scale, top = cy + oy * scale;
  return {
    scale, fill: found[13]!, left, top, right: left + w * scale, bottom: top + h * scale,
    shadowRight: left + (w + sx) * scale, shadowBottom: top + (h + sy) * scale, shadow: [sx * scale, sy * scale] as const,
  };
};

test('loose stamps: the eight of the approved scene, each its own drawing', () => {
  assert.deepEqual([...STAMP_NAMES], ['light', 'fruit', 'yarn', 'cactus', 'peak', 'radio', 'bloom', 'comet']);
  for (const name of STAMP_NAMES) {
    assert.ok(markupOf(name).includes(stamp(name, {grain: liveGrain, id: 'loose-stamp'})), `${name}: the approved stamp, grain and all`);
  }
  assert.equal(new Set(STAMP_NAMES.map((name) => markupOf(name))).size, 8);
  assert.throws(() => looseStampLoopSchema.parse({stamp: 'star'}), /stamp/);
});

test('loose stamps: one scale for the eight, 256 px for the tall ones, centred, with the shadow inside the square', () => {
  for (const name of STAMP_NAMES) {
    const box = placed(name);
    assert.ok(Math.abs(box.scale - 256 / 580) < 0.001, `${name}: ${box.scale}`);
    assert.ok(Math.abs((box.left + box.right) / 2 - CANVAS / 2) < 0.01 && Math.abs((box.top + box.bottom) / 2 - CANVAS / 2) < 0.01, `${name}: turns round its own middle`);
    assert.ok(Math.min(box.left, box.top, CANVAS - box.shadowRight, CANVAS - box.shadowBottom) >= 12, `${name}: at least 12 px of air on every side, shadow included`);
    assert.ok(box.shadow[0] > 5 && box.shadow[1] > 7, `${name}: the shadow falls right and down, ${box.shadow}`);
    assert.equal(box.fill, '#092C2E', name);
  }
  assert.ok(Math.abs(placed('light').bottom - placed('light').top - 256) < 0.3);
});

test('loose stamps: a transparent square, still, whose ids are defined once and used', () => {
  for (const name of STAMP_NAMES) {
    const markup = markupOf(name);
    assert.match(markup, /<svg width="304" height="304" viewBox="0 0 304 304"/);
    assert.match(markup, /background-color:transparent/, `${name}: nothing behind the stamp`);
    const ids = [...markup.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
    assert.equal(new Set(ids).size, ids.length, `${name}: an id twice`);
    for (const [, id] of markup.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id!), `${name}: ${id} is used and never defined`);
  }
  // The frame is not an input: the drawing takes the props alone.
  assert.equal(markupOf('comet', {durationSeconds: 5}), markupOf('comet'));
  assert.match(markupOf('comet', {outputFormat: 'mp4', backgroundColor: '#112233'}), /background-color:#112233/);
});
