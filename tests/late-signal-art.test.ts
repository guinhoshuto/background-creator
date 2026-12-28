// Fingerprints cover all actual layers at rest and in transit, including tiny and tall
// templates. Check the drawing alongside the QA sheet before changing these references.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {receiverArt, receiverSignal} from '../src/backgrounds/late-signal/art';
import {amber, pitch, rate, sand, beat, transport, holeRow, slashes, line} from '../src/overlays/late-signal/radio';
import {
  chatArt, head, rail, rim, screenArt, seal, ticketArt, wheel, windowArt,
} from '../src/overlays/late-signal/tape';

const digest = (...layers: string[]) => createHash('sha256').update(layers.join('|')).digest('hex');

test('Late Signal: inspect the carrier, the glass, the station signs and every roll of stock', () => {
  assert.deepEqual([head,rail,rim,pitch,rate,beat],[42,12,22,18,18,100]);
  const signatures = [0,7,63,137,191,323].map(frame => {
    const clock = {frame,frames:720,seconds:12};
    const signal = receiverSignal(clock,7);
    assert.equal(transport(clock).speed,18);
    assert.equal(signal.opacity,1);
    for(const frame of [screenArt(1920,1080,clock),screenArt(1080,1920,clock)]){
      assert.equal(frame.match(/opacity="0\.86"/g)?.length,4);
    }
    return digest(
      receiverArt('desk',signal,'#171A15'),receiverArt('desk',signal,sand),receiverArt('station',signal,'#1E201C'),
      holeRow(4,3,6,sand),slashes(8,3,3,12,amber),line(2,3,41,8,sand),wheel(43,false,clock),wheel(212,false,clock),
      ...(['follower','subscriber','gifted','tip','cheer','raid'] as const).map(kind=>seal(kind,44,amber)),
      ...[false,true].flatMap(extras=>[
        wheel(80,extras,clock),wheel(222,extras,clock),screenArt(1920,1080,clock),
        windowArt(1408,792,extras,clock),windowArt(960,540,extras,clock),windowArt(340,192,extras,clock),windowArt(224,192,extras,clock),
        chatArt(364,710,extras,clock),ticketArt(320,64,extras,clock),ticketArt(456,112,extras,clock),
        ticketArt(1200,160,extras,clock),ticketArt(480,720,extras,clock),ticketArt(320,160,extras,clock,undefined,true),
        ticketArt(456,112,extras,clock,'raid'),
        ticketArt(720,224,extras,'live','subscriber'),chatArt(364,710,extras,'live'),
      ]),
    );
  });
  assert.deepEqual(signatures,[
    '0fa419f957ee88360342b49b151491e59819285fc2e6ca579a52c853103b98c5',
    '61694d5435481db1efe6b7fe256095553d2b86396100c3691d57ae7bc8bd6947',
    'b3362c76eacba55610f67697c84aec1238f0aebc73cb0812a73a42a64ee80161',
    'c395ec72de46242891cf3c0f81072b5e5b254675fed551ba1dd72ce9eb543f77',
    '93e127504f976f23f49b9bbb1d0542aa537229d4a48d053fa22359556f0f6ebe',
    '471be1f4ac931631efb52192f18cf8b4c46d95d1ec84c81133ead49da52ebee2',
  ]);
});

test('The ticket and receipt use the same one-ink signs and count a year without wrapping', () => {
  const rays = (n:number) => seal('subscriber',44,'#777777',n);
  const signs = (['follower','subscriber','gifted','tip','cheer','raid'] as const)
    .map(kind=>seal(kind,44,'#777777'));
  assert.equal(new Set(signs).size,6);
  for(const sign of signs) assert.doesNotMatch(sign,/<text|<image|h1v1h-1/);
  for(const n of [0,1,6,12,13,120]) {
    const plate = rays(n);
    assert.equal(plate.split('M22 1V10').length-1,Math.min(n,12));
    assert.equal(plate.split('r="1.55"').length-1,Math.max(0,12-n));
  }
  assert.equal(rays(12),rays(13));
  assert.ok(ticketArt(456,112,true,'live','subscriber').includes(seal('subscriber',44,amber,0)));
});

test('The camera label is self contained and leaves the game heading clear', () => {
  const clock={frame:7,frames:720,seconds:12};
  const splice='<svg x="40" y="-28" width="51"';
  for(const width of [340,360,400,480,640,960,1198,1200,1408,1440]){
    assert.equal(windowArt(width,360,true,clock).includes(splice),width<1200);
    assert.equal(windowArt(width,360,false,clock).includes(splice),false);
  }
  const chat=chatArt(364,710,true,'live');
  assert.match(chat,/data-needle="12"/);
  assert.match(chat,/data-feed=/);
  assert.match(chat,/data-lamp=/);
  assert.doesNotMatch(chatArt(364,710,true,clock),/data-(needle|feed|lamp)/);
});
