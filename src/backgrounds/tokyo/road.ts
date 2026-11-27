// Pure sums of the wet road: no THREE, no DOM and no Remotion. The road shader in `effects.ts` is
// assembled from these constants, and `tests/tokyo-road.test.ts` runs the same sums on the CPU.
// Wet asphalt mirrors a light as a soft streak that runs down the screen toward the viewer, long on
// rough asphalt and short on standing water; only the water carries ripples.

const TAU = Math.PI * 2;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
const smoothstep = (low: number, high: number, value: number) => {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};

/** A GLSL float literal, rounded to six decimals. */
export const glslFloat = (value: number) => {
  const rounded = Number(value.toFixed(6));
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
};

/** The mirror pass draws the whole street again: half the frame per side is a quarter of the pixels and a free blur. */
export const REFLECTION_TARGET_SCALE = 0.5;
export const tokyoReflectionTargetSize = (width: number, height: number) => ({
  width: Math.max(1, Math.round(width * REFLECTION_TARGET_SCALE)),
  height: Math.max(1, Math.round(height * REFLECTION_TARGET_SCALE)),
});

/** Roughness of the surface: 1 on dry asphalt, a near mirror on standing water (`tokyoPuddle`). */
export const ROAD_ROUGHNESS = {dry: 1, pool: 0.1} as const;
export const tokyoRoadRoughness = (pool: number) => mix(ROAD_ROUGHNESS.dry, ROAD_ROUGHNESS.pool, clamp01(pool));

/** Samples of the mirror image along one screen axis. */
export const REFLECTION_TAPS = 11;
/** Reach of the streak toward the viewer on dry asphalt next to the camera, as a share of the frame height. */
export const REFLECTION_STRETCH = 0.045;
/** Share of that reach that also runs away from the viewer. */
export const REFLECTION_BACK = 0.35;
/** Gaussian falloff of the sample weights along the streak. */
export const REFLECTION_FALLOFF = 2.5;
/** View depth in metres up to which the streak keeps its full reach; farther away it shrinks with perspective. */
export const REFLECTION_FULL_DEPTH = 14;
/** The streak follows the vertical of the screen: the camera never rolls. */
export const REFLECTION_AXIS = [0, 1] as const;
/** Share of the gap between two samples that the per-pixel jitter covers; the bilinear mirror texels cover the rest. */
export const REFLECTION_JITTER = 0.5;

/** Positions along the streak (1 = full reach toward the viewer) and their normalized weights. */
export const tokyoReflectionKernel = () => {
  const taps = Array.from({length: REFLECTION_TAPS}, (_, index) => {
    const t = mix(-REFLECTION_BACK, 1, index / (REFLECTION_TAPS - 1));
    return {t, weight: Math.exp(-REFLECTION_FALLOFF * t * t)};
  });
  const total = taps.reduce((sum, tap) => sum + tap.weight, 0);
  return taps.map(({t, weight}) => ({t, weight: weight / total}));
};

/** Gap between two samples, in kernel units. */
export const tokyoReflectionStep = () => (1 + REFLECTION_BACK) / (REFLECTION_TAPS - 1);

/** 1 next to the camera, falling with perspective past `REFLECTION_FULL_DEPTH` metres of view depth. */
export const tokyoReflectionNearness = (depth: number) => Math.min(1, REFLECTION_FULL_DEPTH / depth);

/** Reach of the streak in reflection uv for a roughness and a view depth in metres. */
export const tokyoReflectionReach = (roughness: number, depth: number) =>
  REFLECTION_STRETCH * roughness * tokyoReflectionNearness(depth);

/** Offsets in reflection uv and weights of every sample; `jitter` in 0…1 is the per-pixel hash. */
export const tokyoReflectionTaps = (roughness: number, depth: number, jitter = 0.5) => {
  const reach = tokyoReflectionReach(roughness, depth);
  const shift = (jitter - 0.5) * REFLECTION_JITTER * tokyoReflectionStep();
  return tokyoReflectionKernel().map(({t, weight}) => ({
    x: REFLECTION_AXIS[0] * reach * (t + shift),
    y: REFLECTION_AXIS[1] * reach * (t + shift),
    weight,
  }));
};

/**
 * Ripples on standing water: `direction` is a unit vector on the road (x, z), `frequency` in radians
 * per metre, `turns` in whole cycles per loop and `amplitude` in reflection uv next to the camera.
 * Seen at a grazing angle a ripple slides the mirror image along the streak axis, so the edges of a
 * reflected sign stay straight: a sideways shift drew them as a sawtooth.
 */
export const ROAD_RIPPLES = [
  {direction: [0.28, 0.96], frequency: 9, turns: 4, amplitude: 0.0016},
  {direction: [-0.6, 0.8], frequency: 13, turns: -3, amplitude: 0.0011},
  {direction: [0.96, -0.28], frequency: 6, turns: 2, amplitude: 0.0013},
] as const;

/** A ripple is whole while its period spans `full` pixels and gone at `gone` pixels, before it can alias. */
export const RIPPLE_FADE_PERIOD = {full: 8, gone: 3} as const;
export const tokyoRippleFade = (radiansPerPixel: number) =>
  1 - smoothstep(TAU / RIPPLE_FADE_PERIOD.full, TAU / RIPPLE_FADE_PERIOD.gone, radiansPerPixel);

/**
 * Shift of the reflection uv at a road point: `metresPerPixel` is the road covered by one pixel there
 * and `depth` its view depth in metres.
 */
export const tokyoRoadRipple = ({x, z, phase, pool, metresPerPixel, depth}: {x: number; z: number; phase: number; pool: number; metresPerPixel: number; depth: number}) => {
  let swell = 0;
  for (const {direction, frequency, turns, amplitude} of ROAD_RIPPLES) {
    const wave = (x * direction[0] + z * direction[1]) * frequency;
    swell += Math.sin(wave + phase * turns) * amplitude * tokyoRippleFade(frequency * metresPerPixel);
  }
  const shift = swell * pool * tokyoReflectionNearness(depth);
  return [REFLECTION_AXIS[0] * shift, REFLECTION_AXIS[1] * shift] as const;
};

/** Schlick's Fresnel term for water, and how far it lifts the mirror share at a grazing view. */
export const ROAD_FRESNEL = {f0: 0.04, power: 5, gain: 1.6} as const;
export const tokyoRoadFresnel = (cosine: number) =>
  ROAD_FRESNEL.f0 + (1 - ROAD_FRESNEL.f0) * (1 - clamp01(cosine)) ** ROAD_FRESNEL.power;
export const tokyoRoadFresnelGain = (cosine: number) => mix(1, ROAD_FRESNEL.gain, tokyoRoadFresnel(cosine));

/**
 * Asphalt patches and cracks: every octave is turned by `turn` (cosine, sine) and the lookup is bent by
 * `warpAmplitude` metres of noise at `warpFrequency` cells per metre, so the lattice of the value noise
 * no longer shows as rounded blocks. Standing water keeps the unturned `tokyoFbm`.
 */
export const ROAD_GRAIN = {turn: [0.8, 0.6], warpFrequency: 0.45, warpAmplitude: 0.9} as const;

/** GLSL: `tokyoAsphaltFbm` and `tokyoAsphaltWarp`, after `tokyoSurfaceNoise`. */
export const tokyoAsphaltGlsl = () => {
  const [cosine, sine] = ROAD_GRAIN.turn;
  return /* glsl */ `
float tokyoAsphaltFbm(vec2 p) {
  mat2 turn = mat2(${glslFloat(cosine)}, ${glslFloat(-sine)}, ${glslFloat(sine)}, ${glslFloat(cosine)});
  vec2 a = turn * p, b = turn * a, c = turn * b;
  return tokyoNoise(a) * 0.57 + tokyoNoise(b * 2.07 + 31.2) * 0.28
    + tokyoNoise(c * 4.13 + 73.1) * 0.15;
}
vec2 tokyoAsphaltWarp(vec2 p) {
  vec2 bend = vec2(tokyoNoise(p * ${glslFloat(ROAD_GRAIN.warpFrequency)} + 17.3), tokyoNoise(p * ${glslFloat(ROAD_GRAIN.warpFrequency)} + 51.9)) - 0.5;
  return p + bend * ${glslFloat(ROAD_GRAIN.warpAmplitude)};
}
`;
};

const axisGlsl = () => `vec2(${glslFloat(REFLECTION_AXIS[0])}, ${glslFloat(REFLECTION_AXIS[1])})`;

/** GLSL: declares `nearness` and shifts `uv` by the ripples; expects `p` (road x, z), `phase`, `pool` and `reflectionUv`. */
export const tokyoRoadRippleGlsl = () => /* glsl */ `
      float nearness = min(1.0, ${glslFloat(REFLECTION_FULL_DEPTH)} / reflectionUv.w);
      float swell = 0.0;${ROAD_RIPPLES.map(({direction, frequency, turns, amplitude}, index) => /* glsl */ `
      float wave${index} = dot(p, vec2(${glslFloat(direction[0])}, ${glslFloat(direction[1])})) * ${glslFloat(frequency)};
      swell += sin(wave${index} + phase * ${glslFloat(turns)}) * ${glslFloat(amplitude)} * (1.0 - smoothstep(${glslFloat(TAU / RIPPLE_FADE_PERIOD.full)}, ${glslFloat(TAU / RIPPLE_FADE_PERIOD.gone)}, fwidth(wave${index})));`).join('')}
      uv += ${axisGlsl()} * (swell * pool * nearness);`;

/** GLSL: declares `rough` and `reflection`; expects `uv`, `pool`, `nearness` and `tDiffuse`. */
export const tokyoRoadReflectionGlsl = () => /* glsl */ `
      float rough = mix(${glslFloat(ROAD_ROUGHNESS.dry)}, ${glslFloat(ROAD_ROUGHNESS.pool)}, pool);
      float reach = ${glslFloat(REFLECTION_STRETCH)} * rough * nearness;
      vec2 along = ${axisGlsl()} * reach;
      float jitter = (tokyoRandom(gl_FragCoord.xy) - 0.5) * ${glslFloat(REFLECTION_JITTER * tokyoReflectionStep())};
      vec3 reflection = vec3(0.0);${tokyoReflectionKernel().map(({t, weight}) => /* glsl */ `
      reflection += texture2D(tDiffuse, clamp(uv + along * (${glslFloat(t)} + jitter), 0.001, 0.999)).rgb * ${glslFloat(weight)};`).join('')}`;

/** GLSL: lifts `wetness` toward a mirror at grazing angles; expects `worldPosition`. */
export const tokyoRoadFresnelGlsl = () => /* glsl */ `
      float facing = clamp(normalize(cameraPosition - worldPosition).y, 0.0, 1.0);
      float fresnel = ${glslFloat(ROAD_FRESNEL.f0)} + ${glslFloat(1 - ROAD_FRESNEL.f0)} * pow(1.0 - facing, ${glslFloat(ROAD_FRESNEL.power)});
      wetness = min(wetness * mix(1.0, ${glslFloat(ROAD_FRESNEL.gain)}, fresnel), 1.0);`;
