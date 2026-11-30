import {glslFloat} from './road';

/**
 * TypeScript twin of the weathering shader's noise (`weathering.ts`): the same integer hash, value
 * noise and patch noise, so the masks can be measured without a GPU. The shader text of the patch
 * noise is assembled from the constants below. The twin leaves out one thing the shader does: the
 * pixel-footprint filter, which only exists on screen.
 */
type Vec3 = readonly [number, number, number];

/**
 * A fixed orthonormal turn, in GLSL's column order (`mat3(...)`). The street, the crossing and the
 * facades follow the world axes, and so did the noise lattice: thresholded value noise then draws
 * square chips. Turned, no lattice plane is parallel to a wall or to the road.
 */
export const TW_TURN = [0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64] as const;
/** The bend is sampled this many times coarser than the field it bends, so it stays resolved longer. */
export const TW_BEND_FREQUENCY = 0.45;
/** Peak-to-peak bend, in lattice cells: a patch boundary moves by at most half of it. */
export const TW_BEND_AMPLITUDE = 0.9;
/** One independent offset per bent axis; equal offsets would push every boundary along one diagonal. */
export const TW_BEND_OFFSETS = [[31.7, 3.1, 11.9], [71.3, 29.4, 3.2], [7.3, 19.4, 53.2]] as const;

/** The metre-scale wash every surface shares; it stays on the world axes and anchors the runoff. */
export const TW_WASH = {scale: [0.36, 0.23, 0.31], offset: [13.2, 4.8, 31.7]} as const;
/** Chipped paint (crossing, tactile strips, cloth, blinds): cells of 8.7 cm, biased by the wash. */
export const TW_CHIPS = {frequency: 11.5, offset: [5.4, 72.6, 91.7], wash: 0.3, low: 0.58, high: 0.74} as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/** PCG on 32-bit unsigned integers, bit for bit the shader's `twPcg`. */
export const twPcg = (value: number): number => {
  const state = (Math.imul(value, 747796405) + 2891336453) >>> 0;
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
};

/** Hash of a signed integer cell, in [0, 1) with 24 bits. */
export const twHash = (x: number, y: number, z: number): number => {
  const mixed = (Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ Math.imul(z, 958282347) ^ 1847) >>> 0;
  return (twPcg(mixed) >>> 8) / 16777216;
};

/** Value noise with a quintic fade, one octave, on the integer lattice. */
export const twNoise = (x: number, y: number, z: number): number => {
  const cellX = Math.floor(x), cellY = Math.floor(y), cellZ = Math.floor(z);
  const fade = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
  const fx = fade(x - cellX), fy = fade(y - cellY), fz = fade(z - cellZ);
  const corner = (i: number, j: number, k: number) => twHash(cellX + i, cellY + j, cellZ + k);
  return mix(
    mix(mix(corner(0, 0, 0), corner(1, 0, 0), fx), mix(corner(0, 1, 0), corner(1, 1, 0), fx), fy),
    mix(mix(corner(0, 0, 1), corner(1, 0, 1), fx), mix(corner(0, 1, 1), corner(1, 1, 1), fx), fy), fz);
};

/** `TW_TURN * p`, with the matrix in column order. */
export const twTurn = (x: number, y: number, z: number): Vec3 => [
  TW_TURN[0] * x + TW_TURN[3] * y + TW_TURN[6] * z,
  TW_TURN[1] * x + TW_TURN[4] * y + TW_TURN[7] * z,
  TW_TURN[2] * x + TW_TURN[5] * y + TW_TURN[8] * z,
];

/** Low-frequency displacement of a turned position, in cells, centred on zero. */
export const twBend = (x: number, y: number, z: number): Vec3 => {
  const lowX = x * TW_BEND_FREQUENCY, lowY = y * TW_BEND_FREQUENCY, lowZ = z * TW_BEND_FREQUENCY;
  const axis = (offset: Vec3) => (twNoise(lowX + offset[0], lowY + offset[1], lowZ + offset[2]) - 0.5) * TW_BEND_AMPLITUDE;
  return [axis(TW_BEND_OFFSETS[0]), axis(TW_BEND_OFFSETS[1]), axis(TW_BEND_OFFSETS[2])];
};

/**
 * Noise for every field that goes through a threshold: the turn takes the cell borders off the
 * street's axes and the bend curves them. One octave, so the value keeps the distribution of
 * `twNoise` and the old thresholds keep their coverage.
 */
export const twPatchNoise = (x: number, y: number, z: number): number => {
  const [qx, qy, qz] = twTurn(x, y, z);
  const [bx, by, bz] = twBend(qx, qy, qz);
  return twNoise(qx + bx, qy + by, qz + bz);
};

/** Share of paint chipped away at a world position in metres (0 intact, 1 down to the substrate). */
export const tokyoPaintChips = (x: number, y: number, z: number): number => {
  const wash = twNoise(
    x * TW_WASH.scale[0] + TW_WASH.offset[0], y * TW_WASH.scale[1] + TW_WASH.offset[1], z * TW_WASH.scale[2] + TW_WASH.offset[2]);
  const chipField = twPatchNoise(
    x * TW_CHIPS.frequency + TW_CHIPS.offset[0], y * TW_CHIPS.frequency + TW_CHIPS.offset[1], z * TW_CHIPS.frequency + TW_CHIPS.offset[2]);
  return smoothstep(TW_CHIPS.low, TW_CHIPS.high, chipField * (1 - TW_CHIPS.wash) + wash * TW_CHIPS.wash);
};

const glslVec3 = (value: Vec3) => `vec3(${value.map(glslFloat).join(', ')})`;

/** Declared after `twFilteredNoise`, which both functions call. */
export const TW_PATCH_GLSL = /* glsl */ `
// A fixed orthonormal turn takes the lattice off the street's axes, so a threshold no
// longer draws squares; the low-frequency bend curves the borders and, being coarser
// than the field, stays resolved at a distance. A rotation keeps lengths, so the
// footprint filter still sees the true cell size.
const mat3 TW_TURN = mat3(${TW_TURN.map(glslFloat).join(', ')});

vec3 twBend(vec3 q) {
  vec3 low = q * ${glslFloat(TW_BEND_FREQUENCY)};
  return (vec3(
    twFilteredNoise(low + ${glslVec3(TW_BEND_OFFSETS[0])}),
    twFilteredNoise(low + ${glslVec3(TW_BEND_OFFSETS[1])}),
    twFilteredNoise(low + ${glslVec3(TW_BEND_OFFSETS[2])})) - 0.5) * ${glslFloat(TW_BEND_AMPLITUDE)};
}

float twPatchNoise(vec3 p) {
  vec3 q = TW_TURN * p;
  return twFilteredNoise(q + twBend(q));
}
`;

export const TW_WASH_GLSL = `twFilteredNoise(p * ${glslVec3(TW_WASH.scale)} + ${glslVec3(TW_WASH.offset)})`;
export const TW_CHIP_FIELD_GLSL = `twPatchNoise(p * ${glslFloat(TW_CHIPS.frequency)} + ${glslVec3(TW_CHIPS.offset)})`;
export const TW_CHIPS_GLSL = `smoothstep(${glslFloat(TW_CHIPS.low)}, ${glslFloat(TW_CHIPS.high)}, chipField * ${glslFloat(1 - TW_CHIPS.wash)} + wash * ${glslFloat(TW_CHIPS.wash)})`;
