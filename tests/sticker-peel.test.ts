import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {motifPoints, stickerLine} from '../src/overlays/shared/ornaments/sets/sticker-motifs';
import {
  lightnessOf, PEEL_BEND, PEEL_CURL, PEEL_CURL_IN, PEEL_DROP, PEEL_FOLD, PEEL_LIFT, PEEL_SHADOW, PEEL_TIP,
  peelGeometry, peelShadowColour, peelShadowOffset,
} from '../src/overlays/shared/ornaments/sets/sticker-peel';
import {StickerGlyph} from '../src/overlays/shared/ornaments/sets/sticker';
import {StickerFrame, stickerLoopSchema, type StickerLoopProps} from '../src/overlays/stickers';
import {getCompositionMetadata} from '../src/settings';

// The peeled star (src/overlays/shared/ornaments/sets/sticker-peel.ts), approved on the owner's board
// on 2026-11-28 (item 143, FD-01 to FD-03). Each test names the mutation of
// .cache/sticker-pop-v2/mutations-peel.json that makes it fail (P-1 is the first).

type Point = [number, number];
const INK = '#4A3A69';
const CREAM = '#F6E2E4';
const H = 256 - stickerLine(256) - 2 * 4; // the pack's star: 256 px, 6 px line, 4 px rim
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const len = (a: Point) => Math.hypot(a[0], a[1]);
const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const close = (actual: number, expected: number, slack: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: ${actual} against ${expected} ± ${slack}`);

const STAR = motifPoints('star', H);
const TIP = STAR[PEEL_TIP]!;
const R = len(TIP);
const U: Point = [TIP[0] / R, TIP[1] / R];
const geometry = peelGeometry(H);
const {foldStart, foldControl, foldEnd} = geometry.face;
const {tip: flapTip, outerControl, innerControl} = geometry.flap;

test('the fold crosses the upper-right arm at 0.44 of the radius, on both of its edges (P-1 fold, P-2 tip)', () => {
  // At the star's −14° tilt, vertex 2 is the upper-right tip: right of the centre and above it on screen.
  const tilt = (-14 * Math.PI) / 180;
  const screen: Point = [TIP[0] * Math.cos(tilt) - TIP[1] * Math.sin(tilt), TIP[0] * Math.sin(tilt) + TIP[1] * Math.cos(tilt)];
  assert.ok(screen[0] > 0 && screen[1] < 0, `the peeled tip is the upper-right one, at ${screen.map(Math.round)}`);
  close(dot(foldStart, U), PEEL_FOLD * R, 1e-9, 'fold start along the arm');
  close(dot(foldEnd, U), PEEL_FOLD * R, 1e-9, 'fold end along the arm');
  close(PEEL_FOLD, 0.44, 0, 'PEEL_FOLD');
  // Each end lies on its edge of the arm (collinear with the inner vertex and the tip).
  for (const [end, inner] of [[foldStart, STAR[PEEL_TIP - 1]!], [foldEnd, STAR[PEEL_TIP + 1]!]] as const) {
    const a = sub(end, inner);
    const b = sub(TIP, inner);
    close(a[0] * b[1] - a[1] * b[0], 0, 1e-6, 'fold end on the arm edge');
  }
});

test('the flap folds back towards the centre, 0.95 of the cut tip long (P-3 lift, P-4 its direction)', () => {
  const middle = mid(foldStart, foldEnd);
  const back = sub(flapTip, middle);
  close(len(back), PEEL_LIFT * (1 - PEEL_FOLD) * R, 1e-9, 'flap length');
  close(dot(back, U) / len(back), -1, 1e-9, 'the flap points back at the centre');
  close(PEEL_LIFT, 0.95, 0, 'PEEL_LIFT');
});

test('the fold edge bows towards the centre by 0.12 of its length (P-5 bend, P-6 its sign)', () => {
  const chord = len(sub(foldEnd, foldStart));
  const bow = sub(foldControl, mid(foldStart, foldEnd));
  close(dot(bow, U), -PEEL_BEND * chord, 1e-9, 'fold control towards the centre');
  close(PEEL_BEND, 0.12, 0, 'PEEL_BEND');
  // The curve's middle sits half the control's offset inside the chord: 4.3 px at the pack's 256 px.
  close(PEEL_BEND * chord / 2, 4.3, 0.1, 'the bow at the middle of the curve, px');
});

test('the flap curls one way: the outer edge bows out, the inner one in by 0.6 of it (P-7 curl, P-8 its sign, P-9 the inner share, P-10 its sign)', () => {
  const centroid: Point = [(foldStart[0] + foldEnd[0] + flapTip[0]) / 3, (foldStart[1] + foldEnd[1] + flapTip[1]) / 3];
  const outward = (a: Point, b: Point) => {
    const m = mid(a, b);
    const d = sub(m, centroid);
    return [d[0] / len(d), d[1] / len(d)] as Point;
  };
  const outerBow = dot(sub(outerControl, mid(foldEnd, flapTip)), outward(foldEnd, flapTip));
  const innerBow = dot(sub(innerControl, mid(flapTip, foldStart)), outward(flapTip, foldStart));
  close(outerBow, PEEL_CURL * len(sub(flapTip, foldEnd)), 1e-9, 'outer edge bows out');
  close(innerBow, -PEEL_CURL * PEEL_CURL_IN * len(sub(foldStart, flapTip)), 1e-9, 'inner edge bows in');
  close(PEEL_CURL, 0.12, 0, 'PEEL_CURL');
  close(PEEL_CURL_IN, 0.6, 0, 'PEEL_CURL_IN');
});

test('the flap and its curves stay inside the unpeeled star, so the sticker canvas still holds it', () => {
  const inside = ([x, y]: Point) => {
    let hit = false;
    for (let i = 0, j = STAR.length - 1; i < STAR.length; j = i++) {
      const [xi, yi] = STAR[i]!;
      const [xj, yj] = STAR[j]!;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  for (const p of [flapTip, outerControl, innerControl, foldControl]) assert.ok(inside(p), `${p.map(Math.round)} inside the star`);
});

test('the shadow falls 10 px down and to the right on screen at every turn (P-11 size, P-12 the turn back)', () => {
  for (const angle of [-14, -26, 0, 9, 180]) {
    const [dx, dy] = peelShadowOffset(256, angle);
    const r = (angle * Math.PI) / 180;
    close(dx * Math.cos(r) - dy * Math.sin(r), 10, 1e-9, `screen x at ${angle}°`);
    close(dx * Math.sin(r) + dy * Math.cos(r), 10, 1e-9, `screen y at ${angle}°`);
  }
  close(PEEL_SHADOW * 256, 10, 1e-12, 'PEEL_SHADOW at 256 px');
});

test('the shadow is the indigo tint 15 L* below each face: the tones of the approved board (P-13 drop, P-14 its sign, P-15 ink and cream swapped)', () => {
  const APPROVED: Record<string, string> = {
    '#F4A66C': '#9B8AA3', '#E9BA67': '#A592AA', '#9AC7F2': '#A694AB', '#EE9DE6': '#9C8AA4', '#F74CA9': '#746387',
  };
  for (const [fill, tone] of Object.entries(APPROVED)) {
    const shadow = peelShadowColour(fill, INK, CREAM);
    // The board's mock rounded its bisection a little differently: one unit per channel of slack.
    const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    channels(shadow).forEach((v, i) => close(v, channels(tone)[i]!, 1, `shadow of ${fill}, channel ${i} (${shadow})`));
    close(lightnessOf(fill) - lightnessOf(shadow), PEEL_DROP, 0.5, `L* drop under ${fill}`);
  }
  close(PEEL_DROP, 15, 0, 'PEEL_DROP');
});

const DEFAULTS = stickerLoopSchema.parse({});
const {durationInFrames: N} = getCompositionMetadata({durationSeconds: DEFAULTS.durationSeconds, outputFormat: 'webm'});
const markup = (patch: Partial<StickerLoopProps>, frame = 0) =>
  renderToStaticMarkup(createElement(StickerFrame, {props: stickerLoopSchema.parse({...DEFAULTS, ...patch}), frame, durationInFrames: N}));

test('a peeled star draws rim, face, the clipped shadow, the face line and the cream flap, in that order (P-16 order, P-17 clip, P-18 flap colours)', () => {
  const html = markup({peel: true, fill: '#F4A66C'});
  assert.match(html, /data-peel="star"/);
  const paths = [...html.matchAll(/<path d="[^"]+"(?: fill="([^"]+)")?(?: stroke="([^"]+)")?/g)].map((m) => `${m[1] ?? ''}/${m[2] ?? ''}`);
  assert.deepEqual(paths, [
    `${CREAM}/${CREAM}`, `${CREAM}/${CREAM}`, // the rim of the face and of the flap
    `#F4A66C/${INK}`, // the face
    '/', // the clip
    '#9B8AA3/#9B8AA3', // the shadow
    `none/${INK}`, // the face's line over the shadow's edge
    `${CREAM}/${INK}`, // the flap
  ]);
  assert.match(html, /<clipPath id="sticker-peel"><path d="[^"]+"><\/path><\/clipPath><g clip-path="url\(#sticker-peel\)"/);
  const rimless = markup({peel: true, rim: 0});
  assert.equal([...rimless.matchAll(/<path /g)].length, 5, 'no rim paths at rim 0');
});

test('the shadow path is the flap moved by the screen offset turned back by the glyph angle, at a turned pose too', () => {
  for (const frame of [0, Math.floor(N / 3)]) {
    const html = markup({peel: true}, frame);
    const angle = Number(/rotate\(([-\d.]+)\)/.exec(html)![1]);
    const numbers = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);
    const flapD = /<path d="([^"]+)" fill="#F6E2E4" stroke="#4A3A69"[^>]*data-peel-flap/.exec(html)![1]!;
    const shadowD = /data-peel-shadow=""><path d="([^"]+)"/.exec(html)![1]!;
    const [dx, dy] = peelShadowOffset(256, angle);
    const a = numbers(flapD);
    const b = numbers(shadowD);
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i += 2) {
      close(b[i]! - a[i]!, dx, 0.02, `x shift at frame ${frame}`);
      close(b[i + 1]! - a[i + 1]!, dy, 0.02, `y shift at frame ${frame}`);
    }
  }
});

test('without peel nothing changes, a sparkle or bolt glyph ignores it, and the schema refuses it on them (P-19 the guard)', () => {
  assert.doesNotMatch(markup({}), /data-peel/);
  const glyph = (motif: 'sparkle' | 'bolt' | 'star', peel: boolean) => renderToStaticMarkup(createElement('svg', null, createElement(StickerGlyph, {
    motif, size: 256, line: 6, rim: 4, angle: 0, scale: 1, fill: '#F4A66C', ink: INK, rimColor: CREAM, x: 0, y: 0,
    peel: peel ? {clipId: 'p'} : undefined,
  })));
  for (const motif of ['sparkle', 'bolt'] as const) assert.equal(glyph(motif, true), glyph(motif, false), motif);
  assert.notEqual(glyph('star', true), glyph('star', false));
  for (const motif of ['sparkle', 'bolt'] as const) {
    const result = stickerLoopSchema.safeParse({motif, peel: true});
    assert.equal(result.success, false, motif);
    assert.match(result.error!.issues[0]!.message, /Only the star peels/);
  }
  assert.equal(stickerLoopSchema.safeParse({motif: 'star', peel: true}).success, true);
});
