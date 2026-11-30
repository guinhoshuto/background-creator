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

// Street life: signs, lanterns, cables and steam. Each is a pure function of the loop phase and its own
// amount; none of them follows `cameraMotion`.

export type TokyoSignFinish = 'paint' | 'neon' | 'lightbox' | 'tiles' | 'wayfinding';

export const TOKYO_SIGN_LIFE = {
  /** Finishes that give off light breathe; only tube signs fail. */
  breathing: ['neon', 'lightbox'], failing: ['neon'],
  /** Breathing depth at signFlicker 1, base and seeded spread, and its whole turns per loop. */
  depth: 0.08, depthSpread: 0.12, turns: 2, turnsSpread: 4,
  /** How many nearby tube signs are drawn to fail, and how near: z above this. */
  failCount: 3, nearZ: -30,
  /** The nearest of those tubes fills the most of the frame: it only breathes, and a draw that lands on it is spent. */
  steadyNearest: 1,
  /** Bursts per loop of a failing sign, base and spread. */
  bursts: 1, burstsSpread: 2,
  /** A burst starts inside this share of the loop, so none crosses the seam. */
  windowFrom: 0.08, windowTo: 0.88,
  /** Burst length in seconds, and the most it takes of a short loop. */
  seconds: 0.3, secondsSpread: 0.3, maxShare: 0.05,
  /** Steps per second inside a burst: 2.5 frames at 60 fps. */
  rate: 24,
  /** Share of the steps after the first that fail: half of them, so a burst stutters instead of holding dark. */
  failShare: 0.5,
  /** Level of a failed step at signFlicker 0.5. The level is low ** (2 * amount): never zero. */
  low: 0.15, lowSpread: 0.25,
} as const;

export type TokyoSignLife = {
  /** Zero on painted, tiled and wayfinding boards: they hold their level. */
  depth: number;
  turns: number;
  phase: number;
  /** Start and length in shares of the loop; a true step is a failed one. */
  bursts: {start: number; length: number; low: number; steps: boolean[]}[];
};

const hasFinish = (list: readonly string[], finish: TokyoSignFinish) => list.includes(finish);

/** Seeded by sign index, never by traversal order: the same sign breathes the same way in every render. */
export const createTokyoSignLife = (
  signs: readonly {z: number; finish: TokyoSignFinish}[], seed: number, loopSeconds = TOKYO_LOOP_SECONDS,
): TokyoSignLife[] => {
  const life: TokyoSignLife[] = signs.map((sign, index) => {
    const random = createSeededRandom(seed + index * 131 + 977);
    return {
      depth: hasFinish(TOKYO_SIGN_LIFE.breathing, sign.finish) ? TOKYO_SIGN_LIFE.depth + random() * TOKYO_SIGN_LIFE.depthSpread : 0,
      turns: TOKYO_SIGN_LIFE.turns + Math.floor(random() * TOKYO_SIGN_LIFE.turnsSpread),
      phase: random() * TAU,
      bursts: [],
    };
  });
  const candidates = signs.map((sign, index) => ({sign, index}))
    .filter(({sign}) => hasFinish(TOKYO_SIGN_LIFE.failing, sign.finish))
    .filter(({sign}) => sign.z > TOKYO_SIGN_LIFE.nearZ)
    .map(({index}) => index);
  // Nearest first; two tubes at one depth keep their order in the list.
  const steady = [...candidates].sort((a, b) => signs[b]!.z - signs[a]!.z).slice(0, TOKYO_SIGN_LIFE.steadyNearest);
  const pick = createSeededRandom(seed + 5381);
  for (let n = 0; n < TOKYO_SIGN_LIFE.failCount && candidates.length > 0; n++) {
    const index = candidates.splice(Math.floor(pick() * candidates.length), 1)[0]!;
    // The draw stays as it was, so the other signs keep their turn and their bursts.
    if (steady.includes(index)) continue;
    const random = createSeededRandom(seed + index * 197 + 3301);
    const count = TOKYO_SIGN_LIFE.bursts + Math.floor(random() * TOKYO_SIGN_LIFE.burstsSpread);
    const slot = (TOKYO_SIGN_LIFE.windowTo - TOKYO_SIGN_LIFE.windowFrom) / count;
    for (let burst = 0; burst < count; burst++) {
      const seconds = TOKYO_SIGN_LIFE.seconds + random() * TOKYO_SIGN_LIFE.secondsSpread;
      const length = Math.min(seconds / loopSeconds, TOKYO_SIGN_LIFE.maxShare);
      const stepCount = Math.max(2, Math.round(length * loopSeconds * TOKYO_SIGN_LIFE.rate));
      life[index]!.bursts.push({
        start: TOKYO_SIGN_LIFE.windowFrom + (burst + random()) * slot,
        length,
        low: TOKYO_SIGN_LIFE.low + random() * TOKYO_SIGN_LIFE.lowSpread,
        // The first step always fails, so every burst shows.
        steps: Array.from({length: stepCount}, (_, step) => step === 0 || random() < TOKYO_SIGN_LIFE.failShare),
      });
    }
  }
  return life;
};

/** Brightness factor of a sign: 1 is the level it is drawn at today. A failure is a step, held away from the seam. */
export const getTokyoSignLevel = (life: TokyoSignLife, phase: number, amount = 0.5) => {
  const unit = fraction(phase / TAU);
  const breath = 1 + life.depth * amount * Math.sin(life.turns * phase + life.phase);
  const burst = life.bursts.find(({start, length}) => unit >= start && unit < start + length);
  if (!burst) return breath;
  const step = Math.min(burst.steps.length - 1, Math.floor(((unit - burst.start) / burst.length) * burst.steps.length));
  return burst.steps[step] ? breath * burst.low ** (2 * amount) : breath;
};

/** The luminous frame of a sign in the city model: a box around the panel, in metres, set back from its face. */
export const TOKYO_SIGN_FRAME = {margin: 0.2, depth: 0.055, back: 0.013, tolerance: 0.005} as const;

/** Index of the sign whose frame holds this model vertex, or -1. Panels face +z; none is turned. */
export const tokyoSignFrameIndex = (
  point: readonly [number, number, number],
  signs: readonly {position: readonly [number, number, number]; width: number; height: number}[],
) => signs.findIndex((sign) =>
  Math.abs(point[0] - sign.position[0]) <= (sign.width + TOKYO_SIGN_FRAME.margin) / 2 + TOKYO_SIGN_FRAME.tolerance
  && Math.abs(point[1] - sign.position[1]) <= (sign.height + TOKYO_SIGN_FRAME.margin) / 2 + TOKYO_SIGN_FRAME.tolerance
  && Math.abs(point[2] - (sign.position[2] - TOKYO_SIGN_FRAME.back)) <= TOKYO_SIGN_FRAME.depth / 2 + TOKYO_SIGN_FRAME.tolerance);

export const TOKYO_LANTERN_SWAY = {
  /** Swing at wind 1, in radians: the base of a lantern, 1.7 m under its pivot, travels about 29 cm. */
  amplitude: 0.17,
  /** Pendulum periods in seconds, alternating so neighbours never lock; each makes whole swings per loop. */
  periods: [2.4, 2],
  /** Phase added per lantern to the swing and to the gust. */
  phaseStep: 2.4, gustStep: 1.7,
  /** The gust: a floor plus one swell per loop. */
  gustFloor: 0.6, gustSwell: 0.4,
  /** The swing along the street: its share of the amplitude and its lag behind the swing across. */
  pitchShare: 0.5, pitchLag: 1.3,
} as const;

export const tokyoLanternTurns = (index: number, loopSeconds = TOKYO_LOOP_SECONDS) =>
  Math.max(1, Math.round(loopSeconds / TOKYO_LANTERN_SWAY.periods[index % TOKYO_LANTERN_SWAY.periods.length]!));

/** Rotation of a lantern about its bracket, in radians: roll swings it across the street, pitch along it. */
export const getTokyoLanternSway = (index: number, phase: number, amount = 0.5, loopSeconds = TOKYO_LOOP_SECONDS) => {
  const swing = tokyoLanternTurns(index, loopSeconds) * phase + index * TOKYO_LANTERN_SWAY.phaseStep;
  const amplitude = TOKYO_LANTERN_SWAY.amplitude * amount;
  return {
    roll: amplitude * Math.sin(swing)
      * (TOKYO_LANTERN_SWAY.gustFloor + TOKYO_LANTERN_SWAY.gustSwell * Math.sin(phase + index * TOKYO_LANTERN_SWAY.gustStep)),
    pitch: amplitude * TOKYO_LANTERN_SWAY.pitchShare * Math.sin(swing + TOKYO_LANTERN_SWAY.pitchLag),
  };
};

export const TOKYO_CABLES = {
  /** Half span of the sway weight and of both boxes: the pole crossbars start at |x| = 7.42. */
  halfSpan: 7.4,
  /** One box per bundle of five catenaries in the metal batch: y and z ranges in world metres. */
  bundles: [{y: [8, 10.6], z: [-12.1, -11.2]}, {y: [11, 13.6], z: [-33.1, -32.2]}],
  /** Sway at wind 1, in metres, along the street and up and down, with its whole turns per loop. */
  swayZ: 0.28, swayY: 0.16, turnsZ: 2, turnsY: 4,
  /** Phase added per bundle to the sway and to the gust, and the gust itself: a floor plus one swell per loop. */
  phaseStep: 1.9, gustStep: 0.8, gustFloor: 0.6, gustSwell: 0.4,
} as const;

/** Offset of the middle of a cable bundle, in metres; the vertex chunk scales it by the weight below. */
export const getTokyoCableSway = (bundle: number, phase: number, amount = 0.5) => {
  const lag = bundle * TOKYO_CABLES.phaseStep;
  return {
    z: TOKYO_CABLES.swayZ * amount * Math.sin(TOKYO_CABLES.turnsZ * phase + lag)
      * (TOKYO_CABLES.gustFloor + TOKYO_CABLES.gustSwell * Math.sin(phase + bundle * TOKYO_CABLES.gustStep)),
    y: TOKYO_CABLES.swayY * amount * Math.sin(TOKYO_CABLES.turnsY * phase + 2 * lag),
  };
};

/** Pure twin of the vertex chunk: the bundle a metal vertex belongs to, or -1. */
export const tokyoCableBundle = (x: number, y: number, z: number) => Math.abs(x) < TOKYO_CABLES.halfSpan
  ? TOKYO_CABLES.bundles.findIndex((box) => y > box.y[0] && y < box.y[1] && z > box.z[0] && z < box.z[1]) : -1;

/** How much of the sway a cable vertex takes: all of it mid-span, none where the box ends, so the cable never tears. */
export const tokyoCableWeight = (x: number) =>
  Math.cos((Math.PI / 2) * Math.min(1, Math.abs(x) / TOKYO_CABLES.halfSpan));

const metres = (value: number) => value.toFixed(3);
/** Vertex chunk for the metal batch; `uTokyoCableSway[bundle]` holds (z, y) of getTokyoCableSway. */
export const TOKYO_CABLE_VERTEX = `
uniform vec2 uTokyoCableSway[${TOKYO_CABLES.bundles.length}];
vec3 tokyoCableOffset(vec3 p) {
  if (abs(p.x) >= ${metres(TOKYO_CABLES.halfSpan)}) return vec3(0.0);
  float weight = cos(1.5707963 * abs(p.x) / ${metres(TOKYO_CABLES.halfSpan)});
${TOKYO_CABLES.bundles.map((box, bundle) => `  if (p.y > ${metres(box.y[0])} && p.y < ${metres(box.y[1])} && p.z > ${metres(box.z[0])} && p.z < ${metres(box.z[1])})
    return vec3(0.0, uTokyoCableSway[${bundle}].y, uTokyoCableSway[${bundle}].x) * weight;`).join('\n')}
  return vec3(0.0);
}`;

export const TOKYO_STEAM = {
  /**
   * Where the street already vents: three manhole covers, then a shop vent on each side. `tint` picks the steam role.
   * `strength` scales the peak: the manholes sit in the middle of the frame, where the streamer is, and stay discreet.
   */
  sources: [
    {x: 2.8, y: 0.05, z: 0, tint: 0, strength: 0.35}, {x: 2.8, y: 0.05, z: -21, tint: 0, strength: 0.35}, {x: 2.8, y: 0.05, z: -58, tint: 0, strength: 0.35},
    {x: -6.7, y: 0.65, z: -8, tint: 0, strength: 1}, {x: 6.7, y: 0.65, z: -31, tint: 1, strength: 1},
  ],
  /** Puffs per source, each starting in its own share of the rise so a source never puffs all at once. */
  puffs: 8,
  /** Seeded scatter of a puff around its source, in metres. */
  scatter: 0.3,
  /** Whole rises per loop, base and spread. */
  turns: 2, turnsSpread: 3,
  /** Metres a puff climbs, base and spread, and how far it may lean and waver sideways by the top. */
  rise: 3, riseSpread: 1.5, drift: 0.5, sway: 0.25,
  /** Sprite size in metres, from the source to the top. */
  scaleFrom: 1, scaleTo: 3.4,
  /** Opacity: peak * smoothstep(progress / attack) * (1 - progress) ** fade, times `atmosphere` in the scene. */
  attack: 0.3, fade: 2, peak: 0.5, peakSpread: 0.2,
  /** Brightness of a puff over its body colour (the palette's `steamBody`), which is already lifted towards white. */
  gain: 1.1,
} as const;

export type TokyoSteamPuff = {
  x: number; y: number; z: number; tint: number;
  turns: number; offset: number; rise: number; drift: number; swayPhase: number; peak: number;
};

export const createTokyoSteam = (seed: number): TokyoSteamPuff[] => {
  const random = createSeededRandom(seed + 7919);
  return TOKYO_STEAM.sources.flatMap((source) => Array.from({length: TOKYO_STEAM.puffs}, (_, index) => ({
    x: source.x + (random() - 0.5) * TOKYO_STEAM.scatter,
    y: source.y,
    z: source.z + (random() - 0.5) * TOKYO_STEAM.scatter,
    tint: source.tint,
    turns: TOKYO_STEAM.turns + Math.floor(random() * TOKYO_STEAM.turnsSpread),
    offset: (index + random()) / TOKYO_STEAM.puffs,
    rise: TOKYO_STEAM.rise + random() * TOKYO_STEAM.riseSpread,
    drift: (random() - 0.5) * 2 * TOKYO_STEAM.drift,
    swayPhase: random() * TAU,
    peak: (TOKYO_STEAM.peak + random() * TOKYO_STEAM.peakSpread) * source.strength,
  })));
};

/** A puff leaves its source at zero opacity and zero opacity speed, and is gone before it starts again. */
export const getTokyoSteamState = (puff: TokyoSteamPuff, phase: number) => {
  const progress = fraction((phase / TAU) * puff.turns + puff.offset);
  return {
    progress,
    x: puff.x + progress * (puff.drift + TOKYO_STEAM.sway * Math.sin(phase + puff.swayPhase)),
    y: puff.y + puff.rise * progress,
    z: puff.z,
    scale: TOKYO_STEAM.scaleFrom + (TOKYO_STEAM.scaleTo - TOKYO_STEAM.scaleFrom) * progress,
    opacity: puff.peak * smoothstep(progress / TOKYO_STEAM.attack) * (1 - progress) ** TOKYO_STEAM.fade,
  };
};
