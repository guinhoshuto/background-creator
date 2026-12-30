import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps, type PlannedFile} from '../scripts/pack-plan';
import {tapeClubLoopSchema} from '../src/backgrounds/TapeClubLoop';
import {sceneAt} from '../src/backgrounds/tape-club/scene';
import {loopPhase, TAU} from '../src/loop';
import {getSize, sizeProps, sizesForKind} from '../src/sizes';
import {frameSchema, frameLayout, maskFor, blockSchema, blockLayout, chatSchema, chatLayout, panelMotion, stickerSchema} from '../src/overlays/tape-club/layout';
import {blockArt, chatArt, frameArt, frameWidth, stickerArt} from '../src/overlays/tape-club/panels';
import {box, icon, P, speedMark} from '../src/overlays/tape-club/print';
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
    assert.ok(panelMotion(props).strokeSpeed > 0);
    assert.equal(panelMotion({...props, ornaments: 'none'}).strokeSpeed, panelMotion(props).strokeSpeed);
    assert.equal(frameSchema.safeParse({...mask, bleed: 4}).success, false);
    assert.equal(frameSchema.safeParse({...mask, outputFormat: 'webm'}).success, false);
  }
});

const manifest = parsePackManifest(JSON.parse(readFileSync(new URL('../packs/tape-club.json', import.meta.url), 'utf8')));
const plan = planPack(manifest, realPackDeps);

// Compare the artwork under the same SVG id. A different filename, props object
// or frame number in the Remotion wrapper cannot count as a visible change.
const drawing = ({kind, exportProps}: PlannedFile): ((phase: number) => string) => {
  if (kind === 'background') {
    const {scene, seed} = tapeClubLoopSchema.parse(exportProps);
    return t => sceneAt(scene, t, seed);
  }
  if (kind === 'sticker') {
    const {item} = stickerSchema.parse(exportProps);
    return t => stickerArt('panel', item, t);
  }
  if (kind === 'border') {
    const frame = frameSchema.parse(exportProps);
    return t => frameArt('panel', frame, t);
  }
  if (kind === 'chat') {
    const chat = chatSchema.parse(exportProps);
    return t => chatArt('panel', chat, t);
  }
  assert.equal(kind, 'block');
  const block = blockSchema.parse(exportProps);
  return t => blockArt('panel', block, t, block.durationSeconds);
};

test('Tape Club ships 31 distinct pairs of regular and plain panels', () => {
  assert.equal(plan.length, 151);
  for (const format of ['png', 'webm']) {
    const panels = plan.filter(file => file.format === format && file.size && !file.role && !file.exportProps.alert);
    const regular = panels.filter(file => !file.variant?.endsWith('plain'));
    assert.equal(regular.length, 31);
    for (const file of regular) {
      const plainName = file.output.replace('.' + format, '-plain.' + format);
      const plain = panels.find(other => other.output === plainName);
      assert.ok(plain, plainName);
      assert.deepEqual(file.canvas, plain.canvas);
      assert.notEqual(drawing(file)(0), drawing(plain)(0), plainName);
    }
  }
});

test('Every Tape Club WebM moves throughout its cycle, including the plain rings', () => {
  const videos = plan.filter(file => file.format === 'webm');
  assert.equal(videos.length, 78);
  for (const file of videos) {
    const draw = drawing(file);
    assert.equal(file.frames, file.exportProps.alert ? 300 : 720, file.output);
    // A brief hold is deliberate at the start and end of the five-second alerts.
    const changes = [0, 0, 0, 0];
    let previous = draw(0);
    for (let frame = 1; frame < file.frames; frame++) {
      const art = draw(loopPhase(frame, file.frames) / TAU);
      if (art !== previous) changes[Math.floor(4 * frame / file.frames)]++;
      previous = art;
    }
    assert.ok(changes.every(count => count > 0), file.output + ' changes per quarter: ' + changes.join(', '));
  }
});

test('Window sides and read head travel stay balanced in every rectangular frame', () => {
  for (const size of sizesForKind('border')) {
    for (const ornaments of ['none', 'tape'] as const) {
      const p = frameSchema.parse({...sizeProps(size), ornaments});
      if (p.shape === 'circle') continue;
      const screen = p.fit === 'screen';
      const w = p.width + (screen ? 0 : size.id === 'layout-game' ? 26 : 24);
      const h = p.height + (screen ? 0 : 64);
      const art = frameArt('frame', p, .25);
      assert.equal(frameWidth(p), w, size.id);
      assert.ok(art.includes(`M0.5 0.5H${w - .5}V${h - .5}H0.5Z M${screen ? '16 44' : '12 42'}h`), size.id);
      if (!screen) {
        assert.ok(art.includes('translate(-12 -42)'), size.id);
        assert.deepEqual(frameLayout(p).hole, {x: size.bleed, y: size.bleed, width: size.width, height: size.height});
      }
      // The play triangle reaches x = 25 - 10 × .62. The last stripe reaches x = 60 + 13.
      assert.equal(art.includes(icon('play', 25, 21, .62, P.sky)), ornaments === 'tape', size.id);
      assert.equal(art.includes(speedMark(w - 18.8 - 73, 13)), ornaments === 'tape', size.id);
      assert.ok(art.includes(`d="M18 ${h - 12}h${w - 36}"`), size.id);
      assert.equal(panelMotion(p).strokeSpeed, Math.round(20 * (w - 36) / p.durationSeconds) / 10, size.id);
    }
  }
});

test('The chat rail sits below the header and the two writing areas grow upward', () => {
  for (const size of sizesForKind('chat')) {
    for (const ornaments of ['tape', 'none'] as const) {
      const c = chatSchema.parse({...sizeProps(size), ornaments});
      const {content, header} = chatLayout(c);
      const art = chatArt('slot', c, .25);
      assert.ok(art.includes(box(7, 7, c.width - 14, 99, P.ink, 4)));
      assert.ok(art.includes(box(21, 113, c.width - 42, 2.4, P.ink)));
      assert.ok(art.includes(`d="M21 114h${c.width - 42}" fill="none" stroke="${P.pink}"`));
      assert.deepEqual(content, {x: c.bleed + 21, y: c.bleed + 119, width: c.width - 42, height: c.height - 175});
      assert.deepEqual(header, {x: c.bleed + 21, y: c.bleed + 15, width: c.width - (ornaments === 'tape' ? 181 : 42), height: 83});
    }
  }
});

test('Tape Club label and insert text zones stay clear of case edges', () => {
  for (const ornaments of ['tape', 'none'] as const) {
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
  assert.deepEqual(panelMotion(game), {strokeSpeed: 233, fillSpeed: 0});
});
