import {createSeededRandom, loopPhase, randomBetween, TAU} from '../../loop';

/**
 * The haunted hall's lightning (HauntedInteriorLoop), in a file of its own so that the kit's
 * overlays (FlashLayer) flash together with the background, with the same seed and duration.
 * Moved unchanged from HauntedInteriorLoop.tsx, which re-exports every name.
 */

/** What the lightning reads from the props: the seed and the cycle's duration. */
export type LightningProps = {seed: number; durationSeconds: number};

/* ------------------------------------------------------------------------------ lightning */

/**
 * Lightning: two strikes per cycle, one in each half, at moments the seed picks and away from the seam
 * (`margin` seconds, or `share` of the cycle, whichever is greater). Each is a quick flash, a second
 * flash 150–250 ms later and a tail that fades out, all within `length` seconds. At least 1.5 s pass
 * between the starts of two strikes, so no 1 s interval has more than two flashes (the
 * photosensitivity limit is three). Cycles too short for that get one strike (from `oneFrom`
 * seconds) or none.
 */
export const LIGHTNING = {length: 0.8, margin: 0.35, share: 0.08, twoFrom: 3, oneFrom: 1.5} as const;

/** The lightning's cold colour: the bolt's glow in the background and the flash of the kit's overlays. */
export const LIGHTNING_COLOR = '#DCE6FF';

export type LightningStrike = {
  /** Start, in seconds from the beginning of the cycle. */
  start: number;
  /** Delay of the second flash, in seconds, and its strength relative to the first. */
  delay: number;
  echo: number;
  /**
   * The window facing the bolt (0: left, 1: right), which sees it and lets its light in; in the
   * other, the glass only brightens, with strength `far`, and little of that light comes in
   * (FAR_WASH, FAR_LIGHT).
   */
  side: 0 | 1;
  far: number;
  /** Seed of the bolt's shape. */
  shape: number;
};

export const getLightningStrikes = (props: LightningProps): LightningStrike[] => {
  const cycle = props.durationSeconds;
  const count = cycle >= LIGHTNING.twoFrom ? 2 : cycle >= LIGHTNING.oneFrom ? 1 : 0;
  const margin = Math.max(LIGHTNING.margin, LIGHTNING.share * cycle);
  const random = createSeededRandom(props.seed + 509);
  const firstSide = random() < 0.5 ? 0 : 1;
  return Array.from({length: count}, (_, index) => {
    const earliest = (index * cycle) / count + margin;
    const latest = ((index + 1) * cycle) / count - margin - LIGHTNING.length;
    return {
      start: randomBetween(random, earliest, Math.max(earliest, latest)),
      delay: randomBetween(random, 0.15, 0.25),
      echo: randomBetween(random, 0.55, 0.8),
      side: ((firstSide + index) % 2) as 0 | 1,
      far: randomBetween(random, 0.7, 0.85),
      shape: Math.floor(random() * 2 ** 31),
    };
  });
};

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** One flash, `t` seconds after it starts: rises over `rise`, holds at full for `hold` and fades with time constant `fall`. */
const pulse = (t: number, rise: number, hold: number, fall: number) =>
  t <= 0 ? 0 : t < rise ? smooth(t / rise) : t < rise + hold ? 1 : Math.exp(-(t - rise - hold) / fall);

/**
 * Flash strength (0–1) and bolt visibility `t` seconds after a strike starts. Outside the strike
 * both are exactly zero, and they come in and go out without a jump. The bolt lights almost at once
 * and the sky, which it lights, grows over 40 ms: on the first frame the white streak appears over
 * clouds that are still dark, and that contrast is what makes it read as a bolt, not just as glass
 * brightening.
 */
export const getStrikeEnvelope = (strike: LightningStrike, t: number) => {
  if (t <= 0 || t >= LIGHTNING.length) return {flash: 0, bolt: 0};
  const fade = 1 - smooth((t - LIGHTNING.length + 0.3) / 0.3);
  const echo = t - strike.delay;
  const main = pulse(t, 0.04, 0.025, 0.06);
  const second = pulse(echo, 0.025, 0.02, 0.07);
  const tail = 0.14 * smooth(echo / 0.06) * Math.exp(-Math.max(0, echo) / 0.28);
  return {
    flash: Math.min(1, main + strike.echo * second + tail) * fade,
    bolt: Math.min(1, pulse(t, 0.006, 0.045, 0.03) + 0.6 * pulse(echo, 0.006, 0.02, 0.035)) * fade,
  };
};

/** Seconds since the start of the cycle, on the same scale the strikes are timed on. */
export const cycleSeconds = (props: Pick<LightningProps, 'durationSeconds'>, frame: number, durationInFrames: number) =>
  (loopPhase(frame, durationInFrames) / TAU) * props.durationSeconds;

/** The strike under way at the frame, if any. */
export const getActiveStrike = (props: LightningProps, frame: number, durationInFrames: number) => {
  const seconds = cycleSeconds(props, frame, durationInFrames);
  return getLightningStrikes(props).find((strike) => seconds > strike.start && seconds < strike.start + LIGHTNING.length);
};

/**
 * The flash strength at each window (0: left, 1: right), from 0 to 1, before multiplying by
 * lightningIntensity: both see the same sky, the one facing the bolt with strength 1, the other with
 * `far`. Exactly 0 away from the strikes (and near the seam), with no jumps.
 */
export const getWindowFlash = (props: LightningProps, frame: number, durationInFrames: number): [number, number] => {
  const seconds = cycleSeconds(props, frame, durationInFrames);
  const strikes = getLightningStrikes(props);
  const level = (side: 0 | 1) => {
    let flash = 0;
    for (const strike of strikes) {
      const envelope = getStrikeEnvelope(strike, seconds - strike.start);
      flash = Math.max(flash, envelope.flash * (strike.side === side ? 1 : strike.far));
    }
    return flash;
  };
  return [level(0), level(1)];
};
