import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {drawChatSheet} from '../src/overlays/cut-paste-zine/chat-sheet';
import {createSketch, type Sketch} from '../src/overlays/cut-paste-zine/context';
import {drawDisc} from '../src/overlays/cut-paste-zine/disc';
import {CAMERA_AT, cameraSheets, GAME_AT, gameSheets} from '../src/overlays/cut-paste-zine/frame-grid';
import {drawScreenFrame} from '../src/overlays/cut-paste-zine/frame-screen';
import {drawFrame, drawRoundFrame} from '../src/overlays/cut-paste-zine/frame-sheet';
import {drawStrip} from '../src/overlays/cut-paste-zine/strip';

/** The pieces the owner approved, by the fingerprint of their approved source: the port gives the same string, byte for byte. Those with print on them were taken again on 2026-12-23, when chance words were tamed (tame, print.ts): nothing but letters changed. */
const APPROVED: Record<string, string[]> = JSON.parse(readFileSync(new URL('./__snapshots__/cut-paste-zine-art.json', import.meta.url), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const loose = (name: string, seed: number, copy: number, draw: (s: Sketch) => string) => {
  const s = createSketch(copy ? `${name}-${copy}-` : `${name}-`, {seed, copy}), body = draw(s);
  return s.defs() + '\n' + body;
};

const PIECES: Record<string, (copy: number) => string> = {
  'chat-toner-364x710': (copy) => drawChatSheet({w: 364, h: 710, copy}, {area: {x: 28, y: 58, width: 308, height: 508}, tear: 153}),
  'chat-toner-360x480': (copy) => drawChatSheet({w: 360, h: 480, copy}, {area: {x: 28, y: 46, width: 304, height: 330}, tear: 103}),
  'strip-news-456x112': (copy) => drawStrip('news', {w: 456, h: 112, copy}, {name: {x: 30, y: 51, width: 310, height: 44}, label: {x: 24, y: 15, width: 178, height: 21}}),
  'strip-blue-456x112': (copy) => drawStrip('blue', {w: 456, h: 112, copy}, {name: {x: 30, y: 51, width: 258, height: 44}, label: {x: 24, y: 15, width: 160, height: 21}}),
  'strip-xerox-456x112': (copy) => drawStrip('xerox', {w: 456, h: 112, copy}, {name: {x: 30, y: 51, width: 274, height: 44}, label: {x: 24, y: 15, width: 134, height: 21}}),
  'strip-label-480x96': (copy) => drawStrip('label', {w: 480, h: 96, copy}, {label: null, name: {x: 50, y: 23, width: 352, height: 50}}),
  'strip-label-320x64': (copy) => drawStrip('label', {w: 320, h: 64, copy}, {label: null, name: {x: 34, y: 15, width: 236, height: 34}}),
  'disc-160': (copy) => drawDisc({w: 160, copy}, {radius: 64, ring: 13}),
  'disc-320': (copy) => drawDisc({w: 320, copy}, {radius: 160 - (16 + 320 * 0.022) - 3, ring: 16 + 320 * 0.022}),
  'disc-480': (copy) => drawDisc({w: 480, copy}, {radius: 240 - (16 + 480 * 0.022) - 3, ring: 16 + 480 * 0.022}),
  'frame-rect-640x360': (copy) => drawFrame({w: 640, h: 360, copy}),
  'frame-round-280': (copy) => drawRoundFrame({w: 280, copy}),
  'frame-round-400': (copy) => drawRoundFrame({w: 400, copy}),
  'screen-1920x1080': (copy) => drawScreenFrame({w: 1920, h: 1080, copy}),
  'screen-1080x1920': (copy) => drawScreenFrame({w: 1080, h: 1920, copy}),
  'grid-game': (copy) => loose('game', 30, copy, (s) => gameSheets(s, {...GAME_AT, width: 1408, height: 792})),
  'grid-camera': (copy) => loose('cam', 40, copy, (s) => cameraSheets(s, {...CAMERA_AT, width: 340, height: 192})),
};
test('no approved piece is left out', () => assert.deepEqual(Object.keys(PIECES).sort(), Object.keys(APPROVED).sort()));
for (const [name, draw] of Object.entries(PIECES)) {
  test(`${name} is the approved drawing in its four copies`, () => {
    const now = [0, 1, 2, 3].map((copy) => sha(draw(copy)));
    assert.deepEqual(now, APPROVED[name]);
    assert.equal(new Set(now).size, 4);
  });
}
