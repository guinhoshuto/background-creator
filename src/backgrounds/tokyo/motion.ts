import {createSeededRandom, loopPhase, TAU} from '../../loop';

/** The loop the fall speeds were tuned for; a caller with another duration passes its own seconds. */
export const TOKYO_LOOP_SECONDS = 12;
/** Sparse defocused streaks close to the lens. Lower this first if the near field reads as a curtain. */
export const TOKYO_RAIN_HERO_COUNT = 32;
/**
 * Depth range per layer and its shutter: exposure = 1 / (shutter[0] + random * shutter[1]) seconds.
 * No exposure is shorter than 1/60 s, so a streak covers the distance to its next frame.
 * The hero layer comes last: the drops before it keep their seed and trajectory.
 */
export const TOKYO_RAIN_LAYERS = [
  {count: 160, near: 11, far: -12, shutter: [30, 16]},
  {count: 740, near: -12, far: -52, shutter: [45, 15]},
  {count: 900, near: -52, far: -128, shutter: [48, 12]},
  {count: TOKYO_RAIN_HERO_COUNT, near: 13, far: 4, shutter: [22, 10]},
] as const;
export const TOKYO_RAIN_COUNT = TOKYO_RAIN_LAYERS.reduce((sum, {count}) => sum + count, 0);

/** Streak drawing shared by the shader in rain.ts and its pure twin below. */
export const TOKYO_STREAK = {
  nearFrom: 10, nearTo: 32, nearLength: 0.18, nearWidth: 0.16, nearAlpha: 0.12, nearTint: 0.08,
  defocusFrom: 7, defocusTo: 17, defocusGain: 0.8,
  /** Raster floor of the half-width, in pixels, far and near. */
  farFloorPx: 0.8, nearFloorPx: 2.4,
  /** A thin near streak keeps at least this share of its alpha when the floor widens it. */
  minCoverage: 0.5,
  /** Near streaks catch this much more of the street lights; the unlit base stays as it is. */
  lightGain: 2,
  /** Gaussian falloff across the streak: exp(-across^2 * sharpness). */
  sharpness: 5,
  /** A longer exposure spreads the same drop: alpha falls with (referenceExposure / exposure)^dimming. */
  referenceExposure: 1 / 115, dimming: 0.5,
} as const;
/** The short vertical crown at a contact, anywhere on the roadway. */
export const TOKYO_CROWN = {
  life: 0.16, lifeBySize: 0.08, height: 0.07, heightBySize: 0.09, width: 0.05, widthBySize: 0.05,
  spread: 0.4, attack: 0.02, fade: 1.5, peak: 0.8,
  /** Share of the crown that remains on asphalt without standing water. */
  dryFloor: 0.4,
} as const;
/** The flat ring a contact leaves on standing water. */
export const TOKYO_RING = {
  baseRadius: 0.018, radius: 0.3, radiusBySize: 0.22, life: 0.5, lifeBySize: 0.2, attack: 0.035, peak: 0.9,
  /** Stroke in screen pixels, and the fade of rings too small to hold it. */
  strokePx: 2.2, conserve: 0.16, conserveFloor: 0.3,
} as const;
export const TOKYO_ROADWAY = {halfWidth: 5.8, far: -62, near: 11} as const;

const RAIN_HEIGHT = 24;
const BREEZE_DISTANCE = 0.12;
const fraction = (value: number) => value - Math.floor(value);
const smoothstep = (value: number) => {
  const unit = Math.max(0, Math.min(1, value));
  return unit * unit * (3 - 2 * unit);
};

export type TokyoRainDrop = {
  x: number;
  z: number;
  offset: number;
  /** Whole falls per loop keep both position and velocity periodic. */
  turns: number;
  /** World-space streak length and width, in metres. */
  length: number;
  width: number;
  opacity: number;
  /** Horizontal travel in metres during one fall. */
  drift: number;
  windPhase: number;
};

export const getTokyoMotion = (frame: number, duration: number, amount = 1) => {
  const phase = loopPhase(frame, duration);
  return {
    phase,
    cameraX: 1.3 + Math.sin(phase) * 0.12 * amount,
    cameraY: 5 + (Math.cos(phase) - 1) * 0.06 * amount,
    cameraZ: 19 + Math.sin(phase) * 0.16 * amount,
    neon: 1 + 0.025 * Math.sin(phase * 3) * amount,
  };
};

/**
 * Most rain lives inside the street; a sparse near field avoids a curtain in front
 * of the camera. A 12 s loop and 24 m fall give speeds of 6, 8, 10 and 12 m/s.
 */
export const createTokyoRain = (seed: number, loopSeconds = TOKYO_LOOP_SECONDS): TokyoRainDrop[] => {
  const random = createSeededRandom(seed);
  return TOKYO_RAIN_LAYERS.flatMap(({count, near, far, shutter}) => Array.from({length: count}, () => {
    const turns = 3 + Math.floor(random() * 4);
    const speed = (RAIN_HEIGHT * turns) / loopSeconds;
    const exposure = 1 / (shutter[0] + random() * shutter[1]);
    return {
      x: (random() - 0.5) * 34,
      z: near + random() * (far - near),
      offset: random(),
      turns,
      length: speed * exposure,
      width: 0.006 + random() * 0.012,
      opacity: 0.18 + random() * 0.32,
      drift: 0.6 + random() * 0.9,
      windPhase: random() * TAU,
    };
  }));
};

const fallProgress = (offset: number, phase: number, turns: number) =>
  fraction((phase / TAU) * turns - offset);

export const rainHeight = (offset: number, phase: number, turns = 6) =>
  RAIN_HEIGHT * (1 - fallProgress(offset, phase, turns));

/** Seconds of fall the streak of a drop stands for. */
export const tokyoDropExposure = (drop: TokyoRainDrop, loopSeconds = TOKYO_LOOP_SECONDS) =>
  drop.length / ((RAIN_HEIGHT * drop.turns) / loopSeconds);

/** Pure state: arbitrary frame order never moves a previous impact with today's wind. */
export const getTokyoDropState = (drop: TokyoRainDrop, phase: number, loopSeconds = TOKYO_LOOP_SECONDS) => {
  const wrappedPhase = fraction(phase / TAU) * TAU;
  const progress = fallProgress(drop.offset, wrappedPhase, drop.turns);
  const y = rainHeight(drop.offset, wrappedPhase, drop.turns);
  const exposure = tokyoDropExposure(drop, loopSeconds);
  const windVelocity = (drop.drift * drop.turns + BREEZE_DISTANCE * TAU * Math.cos(wrappedPhase + drop.windPhase)) / loopSeconds;
  // At the reset, the preceding fall touched down here. Freeze its wind sample
  // for the whole following fall, including when that interval crosses phase 0.
  const impactPhase = wrappedPhase - (progress * TAU) / drop.turns;
  return {
    x: drop.x + drop.drift * (progress - 0.5) + BREEZE_DISTANCE * Math.sin(wrappedPhase + drop.windPhase),
    y,
    z: drop.z,
    tailX: -windVelocity * exposure,
    tailY: drop.length,
    opacity: drop.opacity * smoothstep((RAIN_HEIGHT - y) / 0.7) * smoothstep(y / 0.12),
    impactX: drop.x + drop.drift * 0.5 + BREEZE_DISTANCE * Math.sin(impactPhase + drop.windPhase),
    impactZ: drop.z,
    impactAge: (progress * loopSeconds) / drop.turns,
  };
};

const dropSize = (drop: TokyoRainDrop) => (drop.width - 0.006) / 0.012;
const onRoadway = (x: number, z: number) =>
  Math.abs(x) < TOKYO_ROADWAY.halfWidth && z > TOKYO_ROADWAY.far && z < TOKYO_ROADWAY.near;

/** A contact grows in real metres and fades before the next seeded fall. */
export const getTokyoImpactState = (drop: TokyoRainDrop, phase: number, loopSeconds = TOKYO_LOOP_SECONDS) => {
  const state = getTokyoDropState(drop, phase, loopSeconds);
  const size = dropSize(drop);
  const age = Math.min(1, state.impactAge / (TOKYO_RING.life + size * TOKYO_RING.lifeBySize));
  return {
    x: state.impactX, z: state.impactZ,
    radius: TOKYO_RING.baseRadius + (TOKYO_RING.radius + size * TOKYO_RING.radiusBySize) * (1 - (1 - age) ** 2),
    opacity: onRoadway(state.impactX, state.impactZ)
      ? smoothstep(state.impactAge / TOKYO_RING.attack) * (1 - age) ** 2 * TOKYO_RING.peak : 0,
    age,
  };
};

/**
 * The crown thrown up by a contact: a ballistic rise and fall, in metres, over a fraction of a second.
 * It is over long before the next fall of the same drop and starts from zero opacity.
 */
export const getTokyoSplashState = (drop: TokyoRainDrop, phase: number, loopSeconds = TOKYO_LOOP_SECONDS) => {
  const state = getTokyoDropState(drop, phase, loopSeconds);
  const size = dropSize(drop);
  const u = Math.min(1, state.impactAge / (TOKYO_CROWN.life + size * TOKYO_CROWN.lifeBySize));
  const alive = u < 1 && onRoadway(state.impactX, state.impactZ);
  return {
    x: state.impactX, z: state.impactZ, u,
    height: alive ? (TOKYO_CROWN.height + size * TOKYO_CROWN.heightBySize) * 4 * u * (1 - u) : 0,
    /** Full width, opening as the crown ages. */
    width: (TOKYO_CROWN.width + size * TOKYO_CROWN.widthBySize) * (1 - TOKYO_CROWN.spread + TOKYO_CROWN.spread * u),
    opacity: alive ? smoothstep(state.impactAge / TOKYO_CROWN.attack) * (1 - u) ** TOKYO_CROWN.fade * TOKYO_CROWN.peak : 0,
  };
};

/** Share of the crown drawn for a puddle mask between 0 (dry asphalt) and 1 (standing water). */
export const tokyoCrownWetness = (water: number) => TOKYO_CROWN.dryFloor + (1 - TOKYO_CROWN.dryFloor) * water;

/**
 * Pure twin of the streak vertex shader: depth, drop width, streak length and the size of one pixel at that
 * depth, all in metres. Returns the drawn length, the half-width and the alpha share kept (coverage).
 */
export const tokyoStreakFootprint = (depth: number, width: number, length: number, pixelSize: number) => {
  const nearPresence = 1 - smoothstep((depth - TOKYO_STREAK.nearFrom) / (TOKYO_STREAK.nearTo - TOKYO_STREAK.nearFrom));
  const defocus = 1 + (1 - smoothstep((depth - TOKYO_STREAK.defocusFrom) / (TOKYO_STREAK.defocusTo - TOKYO_STREAK.defocusFrom)))
    * TOKYO_STREAK.defocusGain;
  const physicalWidth = width * (1 + nearPresence * TOKYO_STREAK.nearWidth);
  const floorPx = TOKYO_STREAK.farFloorPx + (TOKYO_STREAK.nearFloorPx - TOKYO_STREAK.farFloorPx) * nearPresence;
  const halfWidth = Math.max(physicalWidth * defocus, pixelSize * floorPx);
  return {
    nearPresence,
    length: length * (1 + nearPresence * TOKYO_STREAK.nearLength),
    halfWidth,
    coverage: Math.max(Math.min(1, physicalWidth / halfWidth), TOKYO_STREAK.minCoverage * nearPresence),
    /** Gain on the light the street adds to the streak. */
    glow: 1 + nearPresence * (TOKYO_STREAK.lightGain - 1),
    /** Gain on the whole colour of the streak, lit or not. */
    tint: 1 + nearPresence * TOKYO_STREAK.nearTint,
  };
};

/** Full width at half maximum of the Gaussian drawn across a streak of this half-width. */
export const tokyoStreakFwhm = (halfWidth: number) => 2 * Math.sqrt(Math.LN2 / TOKYO_STREAK.sharpness) * halfWidth;

/** Alpha kept by a streak exposed for this long, in seconds. */
export const tokyoStreakDimming = (exposure: number) =>
  (TOKYO_STREAK.referenceExposure / exposure) ** TOKYO_STREAK.dimming;

/** Ring stroke: coverage at a distance from the ring line, in pixels. */
export const tokyoRingCoverage = (distancePx: number) =>
  1 - smoothstep((distancePx - (TOKYO_RING.strokePx - 1) / 2));

/** Rings too small to hold the stroke fade instead of turning into bright dots. */
export const tokyoRingGain = (aa: number) =>
  Math.max(TOKYO_RING.conserveFloor, Math.min(1, TOKYO_RING.conserve / aa));
