import {glslFloat} from './road';
import {twHash} from './weather-noise';

/**
 * Lit rooms behind the window panes of the city model. A share of the panes above the shops gets a
 * room light: a lamp tone, a brightness of its own and a ceiling-to-sill falloff. The choice is a
 * hash of the pane's centre in world metres, so it never changes with the frame and the wet road
 * mirrors the same rooms. This file is the TypeScript twin of the shader text it builds: the
 * numbers below are the only source of both.
 */
type Vec3 = readonly [number, number, number];

export const TW_PANE = {
  /** Hash cells per metre: pane centres are at least 0.9 m apart, so no two panes share a cell. */
  cells: 4,
  /**
   * Cell offset of the hash that lights a room. Picked among 96 offsets by the unobstructed pane area each one lights in
   * the two upper corners of the frame, so the default share shows rooms on both near facades instead of on one.
   */
  litSalt: [1047, 1489, 1991],
  /** Cell offsets of the two hashes that pick the lamp and its brightness, apart from the one that lights the room. */
  toneSalt: [57, 113, 29],
  levelSalt: [131, 71, 211],
  /** Panes centred below this height (metres) are shop fronts and keep their own light. */
  minHeight: 4,
  /** A face longer than this (metres) on any axis is a curtain wall or a shop front, not the window of a room. */
  maxSize: 2,
  /** Upper bounds of the first two lamps on the tone hash: tungsten, pale warm, then cold fluorescent. */
  tones: [0.62, 0.86],
  /** Emitted light of a room, as a multiple of its lamp tone, from the dimmest to the brightest room. */
  level: [0.3, 0.8],
  /** Gain per unit of height inside the pane (-1 sill, 1 head): the lamp hangs from the ceiling. */
  gradient: 0.35,
  /** Furniture shades the foot of the pane: `sillShade` of the light at the sill, all of it above the band. */
  sill: [-0.8, -0.45],
  sillShade: 0.6,
  /** Cap on the multiple of the tone: a pane stays under the bloom threshold instead of blowing the facade out. */
  ceiling: 0.9,
  /** World metres per pixel over which a room fades out: a pane the frame cannot resolve would sparkle. */
  footprint: [0.5, 1],
} as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smoothstep = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * One vec4 per vertex for the glass meshes: the centre of the pane the vertex belongs to and half
 * its height, or a zero half-height where the face is not the window of a room. The pane is the
 * box around each triangle: both triangles of an upright rectangle span the same box, so the four
 * vertices of a pane agree. Faces must not share vertices (the city model gives each pane its own).
 */
export const tokyoPaneAttribute = (positions: ArrayLike<number>, index: ArrayLike<number> | null): Float32Array => {
  const corners = index ? index.length : positions.length / 3;
  if (positions.length % 3 !== 0 || corners % 3 !== 0) {
    throw new Error(`Tokyo window panes need whole triangles; got ${positions.length} coordinates and ${corners} corners.`);
  }
  const panes = new Float32Array((positions.length / 3) * 4);
  for (let triangle = 0; triangle < corners; triangle += 3) {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    const vertices = [0, 1, 2].map((corner) => (index ? index[triangle + corner]! : triangle + corner));
    for (const vertex of vertices) {
      for (let axis = 0; axis < 3; axis++) {
        const value = positions[vertex * 3 + axis]!;
        low[axis] = Math.min(low[axis]!, value);
        high[axis] = Math.max(high[axis]!, value);
      }
    }
    const size = [high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!];
    const room = Math.max(size[0]!, size[1]!, size[2]!) <= TW_PANE.maxSize;
    for (const vertex of vertices) {
      panes.set([(low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2, (low[2]! + high[2]!) / 2, room ? size[1]! / 2 : 0], vertex * 4);
    }
  }
  return panes;
};

/** The hash cell of a pane centre in world metres. */
export const tokyoPaneCell = (x: number, y: number, z: number): Vec3 => [
  Math.floor(x * TW_PANE.cells + 0.5), Math.floor(y * TW_PANE.cells + 0.5), Math.floor(z * TW_PANE.cells + 0.5),
];

export type TokyoPaneRoom = {
  /** Whether the room has its light on at this `litWindows`. */
  lit: boolean;
  /** Index of the lamp in the palette's window tones. */
  tone: 0 | 1 | 2;
  /** Emitted light as a multiple of the tone, before the falloff across the pane. */
  level: number;
};

/** The room behind the pane centred at `centre`: lit or not, which lamp and how bright. */
export const tokyoPaneRoom = (centre: Vec3, litWindows: number): TokyoPaneRoom => {
  const [x, y, z] = tokyoPaneCell(centre[0], centre[1], centre[2]);
  const toneHash = twHash(x + TW_PANE.toneSalt[0], y + TW_PANE.toneSalt[1], z + TW_PANE.toneSalt[2]);
  const levelHash = twHash(x + TW_PANE.levelSalt[0], y + TW_PANE.levelSalt[1], z + TW_PANE.levelSalt[2]);
  return {
    lit: centre[1] > TW_PANE.minHeight && twHash(x + TW_PANE.litSalt[0], y + TW_PANE.litSalt[1], z + TW_PANE.litSalt[2]) < litWindows,
    tone: toneHash < TW_PANE.tones[0] ? 0 : toneHash < TW_PANE.tones[1] ? 1 : 2,
    level: mix(TW_PANE.level[0], TW_PANE.level[1], levelHash),
  };
};

/** Light across the height of a lit pane, from -1 at the sill to 1 at the head: brighter under the ceiling, shaded at the foot. */
export const tokyoPaneProfile = (height: number): number => {
  const v = clamp(height, -1, 1);
  return (1 + TW_PANE.gradient * v) * mix(TW_PANE.sillShade, 1, smoothstep(TW_PANE.sill[0], TW_PANE.sill[1], v));
};

/**
 * Room light at world height `y` of a pane (`[centre x, y, z, half-height]`, as `tokyoPaneAttribute`
 * writes it), as the lamp it uses and the multiple of that lamp's tone. `footprint` is the size of a
 * pixel on the pane, in world metres.
 */
export const tokyoPaneLight = (
  pane: readonly [number, number, number, number], y: number, litWindows: number, footprint = 0,
): {tone: 0 | 1 | 2; value: number} => {
  const room = tokyoPaneRoom([pane[0], pane[1], pane[2]], litWindows);
  if (!(pane[3] > 0) || !room.lit) return {tone: room.tone, value: 0};
  const resolved = 1 - smoothstep(TW_PANE.footprint[0], TW_PANE.footprint[1], footprint);
  return {tone: room.tone, value: Math.min(room.level * tokyoPaneProfile((y - pane[1]) / pane[3]), TW_PANE.ceiling) * resolved};
};

const glslIvec3 = (value: Vec3) => `ivec3(${value.join(', ')})`;

/** Declared with the weathering uniforms; `flat` keeps one pane on one hash cell, with no interpolation error. */
export const TW_PANE_VARYING_GLSL = 'flat varying vec4 vTokyoPane;';
export const TW_PANE_UNIFORMS_GLSL = /* glsl */ `
uniform float uTokyoPaneLit;
uniform vec3 uTokyoPaneTones[3];
`;

/** Runs after the weathering branch and outside it: room light is not ageing, and stays at weathering 0. */
export const TW_PANE_GLSL = /* glsl */ `
vec3 twPaneLight = vec3(0.0);
float paneFootprint = max(length(dFdx(vTokyoWeatherPosition)), length(dFdy(vTokyoWeatherPosition)));
if (uTokyoWeatherProfile.x > 2.5 && vTokyoPane.w > 0.0 && vTokyoPane.y > ${glslFloat(TW_PANE.minHeight)}) {
  ivec3 paneCell = ivec3(floor(vTokyoPane.xyz * ${glslFloat(TW_PANE.cells)} + 0.5));
  if (twHash(paneCell + ${glslIvec3(TW_PANE.litSalt)}) < uTokyoPaneLit) {
    float paneTone = twHash(paneCell + ${glslIvec3(TW_PANE.toneSalt)});
    float paneLevel = mix(${glslFloat(TW_PANE.level[0])}, ${glslFloat(TW_PANE.level[1])}, twHash(paneCell + ${glslIvec3(TW_PANE.levelSalt)}));
    float paneHeight = clamp((vTokyoWeatherPosition.y - vTokyoPane.y) / vTokyoPane.w, -1.0, 1.0);
    float paneProfile = (1.0 + ${glslFloat(TW_PANE.gradient)} * paneHeight)
      * mix(${glslFloat(TW_PANE.sillShade)}, 1.0, smoothstep(${glslFloat(TW_PANE.sill[0])}, ${glslFloat(TW_PANE.sill[1])}, paneHeight));
    float paneResolved = 1.0 - smoothstep(${glslFloat(TW_PANE.footprint[0])}, ${glslFloat(TW_PANE.footprint[1])}, paneFootprint);
    vec3 paneLamp = paneTone < ${glslFloat(TW_PANE.tones[0])} ? uTokyoPaneTones[0]
      : (paneTone < ${glslFloat(TW_PANE.tones[1])} ? uTokyoPaneTones[1] : uTokyoPaneTones[2]);
    twPaneLight = paneLamp * min(paneLevel * paneProfile, ${glslFloat(TW_PANE.ceiling)}) * paneResolved;
  }
}
`;

/** Rec. 709 weights, to tell which of two lights is the brighter one. */
export const TW_PANE_LUMA = [0.2126, 0.7152, 0.0722] as const;

/** What a pane emits: its own emission or the room light, whichever is brighter. Never a blend of the two, so a lamp keeps its hue. */
export const tokyoPaneEmission = (existing: Vec3, room: Vec3): Vec3 => {
  const gain = TW_PANE_LUMA.reduce((sum, weight, channel) => sum + weight * (room[channel]! - existing[channel]!), 0);
  return gain > 0 ? room : existing;
};

/** The brighter one shows, behind the same dirt; with no room light the pane emits what it always did. */
export const TW_PANE_EMISSION_GLSL = `totalEmissiveRadiance = (dot(twPaneLight - totalEmissiveRadiance, vec3(${TW_PANE_LUMA.map(glslFloat).join(', ')})) > 0.0 ? twPaneLight : totalEmissiveRadiance) * twGlassTransmission;`;
