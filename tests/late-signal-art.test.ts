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

test('Late Signal: inspect the carrier, the glass, the stamp matrix and every roll of stock', () => {
  assert.deepEqual([head,rail,rim,pitch,rate,beat],[42,12,22,18,18,100]);
  const signatures = [0,7,63,137,191,323].map(frame => {
    const clock = {frame,frames:720,seconds:12};
    const signal = receiverSignal(clock,7);
    assert.equal(transport(clock).speed,18);
    assert.equal(signal.opacity,1);
    return digest(
      receiverArt('desk',signal,'#171A15'),receiverArt('desk',signal,sand),receiverArt('station',signal,'#1E201C'),
      holeRow(4,3,6,sand),slashes(8,3,3,12,amber),line(2,3,41,8,sand),wheel(43,false,clock),wheel(212,false,clock),
      ...(['follower','subscriber','gifted','tip','cheer','raid'] as const).map(kind=>seal(kind,44,amber)),
      ...[false,true].flatMap(extras=>[
        wheel(80,extras,clock),wheel(222,extras,clock),screenArt(1920,1080,clock),
        windowArt(1408,792,extras,clock),windowArt(340,192,extras,clock),windowArt(224,192,extras,clock),
        chatArt(364,710,extras,clock),ticketArt(320,64,extras,clock),ticketArt(456,112,extras,clock),
        ticketArt(1200,160,extras,clock),ticketArt(480,720,extras,clock),ticketArt(320,160,extras,clock,undefined,true),
        ticketArt(456,112,extras,clock,'raid'),
      ]),
    );
  });
  assert.deepEqual(signatures,[
    'd3fc9faf0a5b02bf8e7c5f354be918276d68f857ae424b54e561aab98d4064e2',
    '8d91aa213bd5cdaba22c863e0c8908fc489fad10edd9f75d01a8325899f8d504',
    'ec7682668ba3bd33ebe5c0aa02d057b4ce64eea51312805220b15e4394edbb3e',
    '2bb7f642521792000430a4951eacc916bf632aa440a2b41fed03e07eee11c7d5',
    'eca114d47d013fe91191f06a2f4bfa3ea29084f36f272368d305027e92767ee1',
    '131568bac70149f6b31f9b25fa287f8528852ed164a9013533c2c0f4f1634492',
  ]);
});
