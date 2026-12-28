import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {frameSchema, frameLayout, maskFor, blockSchema, blockLayout, chatSchema, chatLayout, panelMotion} from '../src/overlays/tape-club/layout';
import {frameWidth} from '../src/overlays/tape-club/panels';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';

test('Tape Club keeps the two grid windows unmasked and at the exact published positions', () => {
  for (const [key, {box, frame}] of [['layout-game', STREAM_LAYOUT_16X9.game], ['layout-cam-16x9', STREAM_LAYOUT_16X9.cam]] as const) {
    const p = frameSchema.parse(sizeProps(getSize(key)));
    const {content, hole, outset} = frameLayout(p);
    assert.equal(outset, 42);
    assert.deepEqual(hole, {x: p.bleed, y: p.bleed, width: box.width, height: box.height});
    assert.deepEqual(content, hole);
    assert.deepEqual([box.x - frame.x, box.y - frame.y, frame.width - box.width, frame.height - box.height], [12, 42, 34, 64]);
    assert.equal(maskFor(p), null);
    assert.equal(frameSchema.safeParse({...p, bleed: 41}).success, false);
    assert.equal(frameSchema.safeParse({...p, bleed: 0, mask: true, outputFormat: 'png'}).success, false);
  }
});

test('Tape Club round cameras alone get cropped masks, every size gets the right diameter', () => {
  for (const size of sizesForKind('border')) {
    const props = frameSchema.parse(sizeProps(size)), patch = maskFor(props);
    if (props.shape !== 'circle') {
      assert.equal(patch, null);
      continue;
    }
    assert.ok(patch);
    const mask = frameSchema.parse({...props, ...patch});
    assert.equal(mask.width, size.width);
    assert.equal(mask.radius, size.width / 2);
    assert.equal(mask.transparent, true);
    assert.equal(mask.bleed, 0);
    assert.equal(mask.outputFormat, 'png');
    assert.deepEqual(frameLayout(mask).content, {x: 0, y: 0, width: size.width, height: size.height});
    assert.equal(maskFor(mask), null);
    assert.equal(panelMotion(mask).strokeSpeed, 0);
    assert.equal(frameSchema.safeParse({...mask, bleed: 4}).success, false);
    assert.equal(frameSchema.safeParse({...mask, outputFormat: 'webm'}).success, false);
  }
});

test('Tape Club label, chat and insert text zones stay clear of case edges', () => {
  for (const ornaments of ['tape', 'none'] as const) {
    const c = chatSchema.parse({...sizeProps(getSize('layout-chat-tall')), ornaments});
    const chat = chatLayout(c);
    assert.equal(chat.content.y, c.bleed + 151);
    assert.equal(chat.content.width, 322);
    assert.equal(chat.content.height, 783);
    assert.equal(chat.header?.x, c.bleed + 21);
    assert.equal(chat.header?.width, c.width - (ornaments === 'tape' ? 181 : 42));
    for (const name of ['lower-third', 'layout-bar']) {
      const p = blockSchema.parse({...sizeProps(getSize(name)), ornaments, alert: true});
      const {content} = blockLayout(p);
      assert.ok(content.width >= 230 && content.height >= 80);
      assert.equal(content.x - p.bleed, 26);
      assert.ok(content.x + content.width <= p.bleed + p.width - 25);
    }
  }
});

test('The game bezel and third event label end on the same pixel without moving the grid', () => {
  const grid = STREAM_LAYOUT_16X9;
  const bar = grid.bars[2].box;
  const game = frameSchema.parse(sizeProps(getSize('layout-game')));
  assert.equal(grid.game.frame.x + frameWidth(game), bar.x + bar.width);
  assert.equal(bar.x + bar.width, 1474);
  assert.equal(frameLayout(game).hole?.width, 1408);
  assert.equal(frameLayout(game).hole?.height, 792);
  assert.deepEqual(panelMotion(game), {strokeSpeed: 213.3, fillSpeed: 0});
});
