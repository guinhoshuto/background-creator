// What moves in the Pen Pal Post stamps, and how: a Pose is every gesture's value at one moment, REST the
// approved drawing. Each value depends on the loop's phase through whole turns only, so frame N is frame 0.
import {TAU} from '../../loop';
import type {StampName} from './stamps';

export type Pose = {
  /** Lighthouse: how open each beam is (1: the drawing's), and the px the waves and their crests are shifted. */
  beamRight: number; beamLeft: number; seaBack: number; seaFront: number; crest: number;
  /** Fruit: px the drops are lowered, and degrees the leaves turn at their stems. */
  dropNear: number; dropFar: number; leafLeft: number; leafRight: number;
  /** Yarn: degrees of each needle at the ball, and of the two small balls. */
  needleLeft: number; needleRight: number; roll: number;
  /** Cactus: the sun's scale, and the share of the flower's spread. */
  sun: number; petals: number;
  /** Bloom: degrees of the ring of back petals, and of the whole head. */
  backPetals: number; head: number;
  /** Mountain: px of the pennant's belly and tip, and the smoke's place in the cycle (null: no smoke). */
  flagBow: number; flagTip: number; smoke: number | null;
  /** Comet: the phase of the tail's wave (null: straight), and the scale of each spark. */
  tail: number | null; sparks: readonly [number, number, number];
  /** Radio: px of the dial's needle, and the speaker's scale. */
  dial: number; speaker: number;
};

export const REST: Pose = {
  beamRight: 1, beamLeft: 1, seaBack: 0, seaFront: 0, crest: 0,
  dropNear: 0, dropFar: 0, leafLeft: 0, leafRight: 0,
  needleLeft: 0, needleRight: 0, roll: 0,
  sun: 1, petals: 1,
  backPetals: 0, head: 0,
  flagBow: 0, flagTip: 0, smoke: null,
  tail: null, sparks: [1, 1, 1],
  dial: 0, speaker: 1,
};

/** The period of both waves, in the stamp's units: a shift by it draws the same sea. */
export const WAVE_PERIOD = 44;
/** A steady drift folded into one period around zero, where the drawn sea still covers the stamp. */
const drift = (periods: number, cycle: number) => {
  const turns = periods * cycle + 0.5;
  return WAVE_PERIOD * (turns - Math.floor(turns) - 0.5);
};

/** The sparks take turns, two rounds a cycle: each dims and comes back inside its own third. */
const spark = (index: number, cycle: number) => {
  const place = (cycle * 2 % 1) * 3 - index;
  return place > 0 && place < 1 ? 1 - 0.75 * Math.sin(Math.PI * place) ** 2 : 1;
};

/** A stamp's pose at phase t, in radians: any t, and t + 2π gives the same picture. */
export const poseAt = (name: StampName, t: number): Pose => {
  const turns = t / TAU;
  const cycle = turns - Math.floor(turns);
  const wave = (times: number, amount: number, lag = 0) => amount * Math.sin(times * t - lag);
  switch (name) {
    case 'light':
      return {...REST, beamRight: 0.55 + 0.45 * Math.cos(2 * t), beamLeft: 0.55 + 0.45 * Math.cos(2 * t - 0.7),
        seaBack: drift(2, cycle), seaFront: drift(-3, cycle), crest: wave(2, 6)};
    case 'fruit':
      return {...REST, dropNear: wave(3, 7), dropFar: wave(3, 6, 2.2), leafLeft: wave(2, 3), leafRight: wave(2, 3, 1.9)};
    case 'yarn':
      return {...REST, needleLeft: wave(4, 3), needleRight: wave(4, 3, Math.PI), roll: wave(2, 18)};
    case 'cactus':
      return {...REST, sun: 1 + wave(2, 0.04), petals: 0.8 + 0.25 * Math.cos(2 * t)};
    case 'bloom':
      return {...REST, backPetals: 45 * cycle, head: wave(2, 4)};
    case 'peak':
      return {...REST, flagBow: wave(6, 4), flagTip: wave(6, 3, 1.3), smoke: cycle};
    case 'comet':
      return {...REST, tail: 4 * t, sparks: [spark(0, cycle), spark(1, cycle), spark(2, cycle)]};
    case 'radio':
      return {...REST, dial: wave(1, 20) + wave(3, 4), speaker: 1.02 - 0.02 * Math.cos(6 * t)};
  }
};
