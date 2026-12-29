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
      const sides = [...frame.matchAll(/opacity="([0-9.]+)"/g)].map(m=>Number(m[1]));
      assert.equal(sides.length,4);
      assert.ok(sides.every(a=>a===sides[0] && a>=0.688 && a<=0.86));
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
    '318f685d7e5cf661b5af18a3064ff96fa3b7748dee35f27eecca0f2b98be6fdb',
    '3fbaef0b86577376ff2e02d343b3a091f91cb639fcd8d215a95918832eab7c71',
    'bd2b4128e4f98ccf2f775f9ad4173b7c375e101c9bcc15b91869f94f689e0318',
    'aa2c4fe695d4927e6b158fccd56e9b182b1976a01534a039c87ea890d4050c03',
    '94013600c0f82c098ef5f9707fc9d62459185f5cba9120c01f0d2a5807a7d38d',
    'e23518b7eaa57ab92f44868616ae2ef33125367f0e9f307bf5a79e00df7e23a8',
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

test('The camera label and the wider game label keep only the printed tag, dial and lamp', () => {
  const clock={frame:7,frames:720,seconds:12};
  for(const width of [340,360,400,480,640,960,1198,1200,1408,1440]){
    const art=windowArt(width,360,true,clock);
    assert.ok(art.includes('x="-8" y="-38" width="'+(width<1200?109:210)+'" height="30" fill="#E4D3A9"'));
    assert.equal(art.match(/l15 -15/g)?.length,4);
    assert.doesNotMatch(art,/<svg|l16 -16|width="4" height="24"/);
    assert.match(art,/M0 0v13M6 0v6/);
    assert.ok(art.includes('cx="'+(width-16)+'" cy="-23" r="6" fill="#FFB341"'));
    assert.doesNotMatch(windowArt(width,360,false,clock),/<circle|<svg|l15 -15|M0 0v13/);
  }
  const chat=chatArt(364,710,true,'live');
  assert.doesNotMatch(chat,/data-(needle|feed)/);
  assert.match(chat,/data-lamp=/);
  assert.doesNotMatch(ticketArt(456,112,true,'live','subscriber'),/data-feed=|l10 -10/);
  assert.doesNotMatch(chatArt(364,710,true,clock),/data-(needle|feed|lamp)/);
});
