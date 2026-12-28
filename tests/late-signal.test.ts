import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parsePackManifest, planPack, realPackDeps} from '../scripts/pack-plan';
import {buildKitJob, parseJob} from '../scripts/stills-job';
import {getLateSignalScene, lateSignalLoopSchema} from '../src/backgrounds/LateSignalLoop';
import {receiverArt} from '../src/backgrounds/late-signal/art';
import {receiverAt} from '../src/overlays/late-signal';
import {blockLayout, blockSchema, chatLayout, chatSchema, frameLayout, frameSchema, maskFor, motion} from '../src/overlays/late-signal/layout';
import {advance, pitch, transport} from '../src/overlays/late-signal/radio';
import {seal} from '../src/overlays/late-signal/tape';
import {rectContains} from '../src/overlays/shared/geometry';
import {getSize, sizeProps} from '../src/sizes';
import {STREAM_LAYOUT_16X9} from '../src/stream-grid';

const plan = planPack(parsePackManifest(JSON.parse(readFileSync('packs/late-signal.json','utf8'))),realPackDeps);
const timed = (frame: number) => ({frame, frames:720, seconds:12});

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
    const schema = f.kind==='border'?frameSchema:f.kind==='chat'?chatSchema:blockSchema;
    const p = schema.strict().parse(f.exportProps);
    const layout = f.kind === 'border' ? frameLayout(frameSchema.parse(p))
      : f.kind === 'block' ? blockLayout(blockSchema.parse(p)) : chatLayout(p);
    assert.ok(layout.outset<=p.bleed && rectContains(layout.box,layout.content),f.output);
    assert.equal(p.ornaments,f.output.includes('-plain.')?'none':'radio');
    assert.equal(p.transparent,true);
    assert.equal(p.durationSeconds,12);
    assert.ok(Math.abs(motion(p).strokeSpeed-18)<3);
    const draw = (frame:number) => receiverAt(p,timed(frame));
    const zero = draw(0);
    assert.equal(draw(720),zero);
    assert.equal(draw(-1),draw(719));
    assert.notEqual(draw(10),zero);
    assert.doesNotMatch(zero,/NaN|Infinity|undefined|mix-blend-mode/);
  }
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

test('Late Signal: three eased pulls, first derivative zero at the join, same pitch at every rate', () => {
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
