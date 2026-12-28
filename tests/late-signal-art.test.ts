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
    for(const frame of [screenArt(1920,1080,clock),screenArt(1080,1920,clock)]){
      assert.equal(frame.match(/opacity="0\.86"/g)?.length,4);
    }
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
    'ee9f0d94c72a253b4ae0dbcbb245d033cec7bd5a033b77a80b47fa7439f67483',
    '925d2881792d12685e5ff12c1864c65a031ab351dc224a0a04c1c7482175e6d3',
    '00ea4967e02c6f177691e714a3da49b6e3055474a0c1387d16ca12ab4a3b08a1',
    '59c5f26dccf43524e6aa43635f2b31a73d8a841123f7fbdbb80b6035caed7866',
    '7416ccf15e9d5ad866e5dfed908c195e835b25e45e003c798a5557adf178287a',
    'e24d5d047af538abbcd9be08e7926680a7f1bed34125757b5cf7fc49fa776464',
  ]);
});
