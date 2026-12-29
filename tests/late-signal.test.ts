import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {getLateSignalScene, lateSignalLoopSchema} from '../src/backgrounds/LateSignalLoop';
import {receiverArt} from '../src/backgrounds/late-signal/art';
import {receiverAt} from '../src/overlays/late-signal';
import {blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, maskFor, motion} from '../src/overlays/late-signal/layout';
import {advance, pitch, printLevel, transport} from '../src/overlays/late-signal/radio';
import {seal} from '../src/overlays/late-signal/tape';
import {rectContains} from '../src/overlays/shared/geometry';
import {getSize, sizeProps} from '../src/sizes';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';

const plan = planPack(parsePackManifest(JSON.parse(readFileSync('packs/late-signal.json','utf8'))),realPackDeps);
const timed = (frame: number) => ({frame, frames:720, seconds:12});
const overlays = plan.filter(f => f.kind!=='background' && f.role!=='mask' && f.format==='webm');
const parsed = (f: typeof plan[number]) => {
  const schema = f.kind==='border'?frameSchema:f.kind==='chat'?chatSchema:blockSchema;
  return schema.strict().parse(f.exportProps);
};

test('Late Signal: the desk leads the live grid and only round cameras need the one mask', () => {
  assert.equal(plan.length,125);
  assert.deepEqual(plan.filter(f => f.kind==='background' && f.format==='webm').map(f=>f.variant),['desk','station']);
  assert.deepEqual(plan.filter(f => f.kind==='background' && f.format==='webm').map(f=>f.exportProps.scene),['desk','station']);
  assert.equal(plan.filter(f=>f.role==='mask').length,1);
  assert.equal(plan.filter(f=>f.mask).length,12);
  const job = parseJob(buildKitJob(plan,{frames:[0]}));
  assert.equal(job.stills.length,62);
  assert.ok(job.mockups?.some(m => m.layers.some(p => p.x===STREAM_LAYOUT_16X9.cam.box.x && p.y===STREAM_LAYOUT_16X9.cam.box.y)));
  for (const f of plan.filter(f=>f.kind!=='background' && f.role!=='mask')) {
    const p = parsed(f);
    const layout = f.kind === 'border' ? frameLayout(frameSchema.parse(p))
      : f.kind === 'block' ? blockLayout(blockSchema.parse(p)) : chatLayout(p);
    assert.ok(layout.outset<=p.bleed && rectContains(layout.box,layout.content),f.output);
    assert.equal(p.ornaments,f.output.includes('-plain.')?'none':'radio');
    assert.equal(p.transparent,true);
    assert.equal(p.durationSeconds,12);
    assert.deepEqual(motion(),{strokeSpeed:0,fillSpeed:0});
    const draw = (frame:number) => receiverAt(p,timed(frame));
    const zero = draw(0);
    assert.equal(draw(720),zero);
    assert.equal(draw(-1),draw(719));
    assert.notEqual(draw(180),zero,f.output);
    assert.doesNotMatch(zero,/NaN|Infinity|undefined|mix-blend-mode/);
  }
});

test('Late Signal: no perforation rows on either background or any shipped overlay', () => {
  // Count the actual SVG primitives, including transformed circles on a round rim.
  // A strip drawn inline must also fail, even without a nested SVG or a feed hook.
  const check = (art:string, circles:number, label:string) => {
    assert.doesNotMatch(art,/<svg\b|data-feed=/,label);
    assert.equal(art.match(/<circle\b/g)?.length ?? 0,circles,label);
  };
  for (const frame of [0,137,719]) {
    for (const file of plan.filter(f=>f.kind==='background' && f.format==='webm')) {
      const p = lateSignalLoopSchema.parse(file.exportProps);
      const signal = getLateSignalScene(p,frame,720)[0]!;
      // Station has one glass clip, one case, the sun and four concentric mast lights.
      check(receiverArt(p.scene,signal,p.backgroundColor),p.scene==='desk'?0:7,file.output);
    }
    for (const file of overlays) {
      const p = parsed(file);
      const round = 'shape' in p && p.shape==='circle';
      // Three rim strokes, plus a solid centre only for a text box. Elsewhere a
      // lamp or a call sign has three circles. Only a decorated chat has both.
      const circles = round ? (file.kind==='block'?4:3)
        : p.ornaments==='none' ? 0 : file.kind==='chat' ? 6 : 3;
      check(receiverAt(p,timed(frame)),circles,file.output);
    }
  }
});

test('Late Signal: plain twins remain visibly distinct at rest and across the tuning cycle', () => {
  const decorated = overlays.filter(f=>!f.variant);
  assert.equal(decorated.length,29);
  for (const file of decorated) {
    const twin = overlays.find(f=>f.variant==='plain' && f.size===file.size && f.kind===file.kind);
    assert.ok(twin,file.output);
    assert.deepEqual(twin.canvas,file.canvas);
    for (const frame of [0,90,180]) {
      assert.notEqual(receiverAt(parsed(file),timed(frame)),receiverAt(parsed(twin),timed(frame)),file.output);
    }
  }
});

test('Late Signal: ink level follows the six-second tuner and meets the seam at rest', () => {
  const level = (frame:number) => printLevel(transport(timed(frame)).tune);
  assert.equal(printLevel('live'),1);
  for (const [frame,expected] of [[0,1],[90,0.9],[180,0.8],[270,0.9],[360,1],[720,1]]) {
    assert.ok(Math.abs(level(frame)-expected) < 1e-12);
  }
  assert.ok(Math.abs(level(719)-level(1)) < 1e-12);
  assert.ok(Math.abs(level(1)-level(0)) < 0.00002);
});

test('Late Signal: the transparent window is exactly the box and every exposed edge fits', () => {
  for (const id of ['layout-cam-16x9','layout-game','webcam-16x9']) {
    const p = frameSchema.parse(sizeProps(getSize(id)));
    const layout = frameLayout(p);
    assert.equal(maskFor(p),null);
    assert.deepEqual(layout.box,layout.hole);
    assert.equal(layout.outset,42);
    assert.throws(()=>frameSchema.parse({...p,bleed:40}),/bleed 42/);
    assert.throws(()=>frameSchema.parse({...p,mask:true}),/circle/);
  }
  const badge = blockSchema.parse(sizeProps(getSize('layout-bar')));
  assert.match(receiverAt(badge,timed(0)),/M4 24A18 18/);
  assert.doesNotMatch(receiverAt({...badge,ornaments:'none'},timed(0)),/M4 24A18 18/);
  const camera = frameSchema.parse(sizeProps(getSize('webcam-round')));
  const mask = frameSchema.parse(maskFor(camera));
  assert.equal(mask.radius,200);
  assert.equal(frameLayout(mask).outset,0);
  assert.throws(()=>frameSchema.parse({...camera,height:320}),/equal/);
  assert.throws(()=>frameSchema.parse({...camera,fit:'screen'}),/screen/);
  assert.throws(()=>blockSchema.parse({width:88,height:58}),/label/);
  assert.throws(()=>chatSchema.parse({height:94}),/tape/);
  const {header,content}=chatLayout(chatSchema.parse(sizeProps(getSize('layout-chat-lg'))));
  assert.ok(header && header.y+header.height<content.y);
  assert.ok(content.height >= 620);
});

test('Late Signal: the shared browser feed stays periodic and both receiver backgrounds animate', () => {
  assert.equal(pitch,18);
  assert.equal(advance(0),0);
  assert.equal(advance(1),1);
  assert.equal(advance(0.25),1/3);
  assert.equal(advance(0.6),2/3);
  assert.ok(advance(1e-6)/1e-6<0.001);
  assert.equal(advance(1-1e-6),1);
  for (const [f,n] of [[0,0],[20,6],[40,12],[60,0]]) assert.equal(transport(timed(f)).shift,n);
  for (const scene of ['desk','station']) {
    const p = lateSignalLoopSchema.parse({scene});
    const art = (frame:number) => receiverArt(p.scene,getLateSignalScene(p,frame,720)[0]!,p.backgroundColor);
    assert.equal(art(0),art(720));
    assert.notEqual(art(0),art(150));
    assert.doesNotMatch(art(63),/NaN|undefined|Infinity/);
  }
  const kinds=['follower','subscriber','gifted','tip','cheer','raid'] as const;
  assert.equal(new Set(kinds.map(k=>seal(k,45))).size,6);
});
