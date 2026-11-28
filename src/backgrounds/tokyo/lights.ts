// Street light of Tokyo, as pure arithmetic: no THREE and no DOM, so the scene, the shaders and the
// node tests share it. Two lists make it: the lights of the luminous signs (`pickTokyoStreetLights`),
// which tint what is near a sign and follow the sign levels, and under them four steady fill lights
// (`tokyoFillLights`) that keep the street cool on the left and warm on the right. The point lights on
// walls and pavement, the light rain catches and the tint of the asphalt and of the low mist read both
// through `tokyoStreetLights`; the haze around a sign comes from its sign alone.
import type {TokyoSignFinish} from './motion';
import {hexToRgb, srgbToLinear, TOKYO_LIGHTS, TOKYO_SIGN_ROLES, type Rgb, type TokyoRole} from './palette';

type Vec3 = readonly [number, number, number];

/**
 * Brightness of a sign face over its texture. The tube colour of a neon sign has to pass the bloom
 * threshold (linear luma 1) in the three palette roles; the hot role is the darkest, at 0.32.
 */
export const TOKYO_SIGN_BRIGHTNESS: Record<TokyoSignFinish, number> = {
  neon: 3.2, lightbox: 0.85, paint: 0.85, tiles: 1.05, wayfinding: 1.05,
};

/**
 * Share of a sign face that gives off light: tubes cover about a third of a neon face, a lightbox
 * glows whole, lit tiles by half; painted and wayfinding boards are lit from outside and give none.
 */
export const TOKYO_SIGN_GLOW: Record<TokyoSignFinish, number> = {
  neon: 0.35, lightbox: 1, tiles: 0.5, paint: 0, wayfinding: 0,
};

export const TOKYO_STREET_LIGHT = {
  /** Sign lights in the scene. The count is fixed: a light changes its intensity, never its visibility. */
  count: 8,
  /** Signs at or behind this z give no street light: past it the haze hides a wall tint. */
  nearZ: -50,
  /** Signs of one side group by bands of z this long, the first one starting at `bandFrom`. */
  band: 15, bandFrom: 10,
  /**
   * A light hangs by the wall of its signs: `toStreet` metres off its signs towards the road, never from behind the
   * facade line (the wide fascias sit in set-back shop fronts), no higher than `maxHeight` so it reaches the
   * pavement, and `forward` metres in front of the sign faces (they face +z).
   */
  toStreet: 2, facade: 9.4, maxHeight: 4.8, forward: 0.6,
  /**
   * Summed light weight (m² of face x brightness x glow) at which a group reaches full power. Under it the power is
   * the share of that weight: half the lit face gives half the light, so one small lightbox tints its wall and
   * never washes the colour of the street fill off it.
   */
  fullWeight: 5.5,
  /**
   * How far the strongest palette role of a group takes the colour of its light: the role shares are raised to
   * this power, so a mixed group keeps a sign colour where the plain mean of its signs turns brown.
   */
  roleFocus: 3,
  /** THREE.PointLight intensity at full power, its cut-off distance in metres and its decay. */
  intensity: 92, range: 9, decay: 2,
} as const;

/**
 * The street's own light, under the sign lights: four steady point lights that keep the night cool on the left
 * front and warm on the right, also where no luminous sign hangs. They never flicker.
 */
export const TOKYO_STREET_FILL = {
  /**
   * Where each hangs (x and z, in metres) and its share of `intensity`, in the order of `TOKYO_LIGHTS` in
   * `palette.ts`, which gives each its colour and its role. The front left one leads: no luminous sign lights
   * that front. The front right one stays low, since the tube sign beside it lights that wall and the wall has
   * to dim when the tube fails. The warm one of the mid left runs just under the leader: since the sign frames
   * stopped burning under their own lights, it alone keeps that stretch amber (measured: at 0.5 the stretch read
   * grey, at 0.9 it is back near its old level). The far one stays low under the sign lights of its stretch.
   */
  sites: [
    {x: -7.8, z: 0, gain: 1},
    {x: 7.8, z: -4, gain: 0.24},
    {x: -7.8, z: -27, gain: 0.9},
    {x: 7.8, z: -48, gain: 0.15},
  ],
  /** Height of the four, in metres. */
  height: 4.8,
  /** THREE.PointLight intensity at gain 1 and the cut-off distance in metres; the decay is the one of the sign lights. */
  intensity: 125, range: 26,
  /** What a fill light at gain 1 hands to rain, asphalt and mist, against a sign light at full power. */
  spill: 0.15,
} as const;

/**
 * Share of its baked body colour that the luminous frame of a sign keeps under the street lights. A lit tube gives
 * light and returns next to none: at its full body colour a frame took the point light of its own group, little
 * over a metre off, as a white wall would, and its street-side edge burned out to white over the panel. Only the
 * frames: the other neon parts of the city model (awning strips, facade trims, lamp heads, tower rings) hang far
 * from every light and keep their whole body, the colour the street shows between the signs.
 */
export const TOKYO_NEON_BODY = 0.08;

/** Lights the scene makes and the shaders compile: the sign lights and the fill lights. */
export const TOKYO_STREET_LIGHT_TOTAL = 12;

/**
 * Sky and moon, 15% under what they were before the signs lit the street: at the old level the ambient
 * washed the colour of the sign light off the walls.
 */
export const TOKYO_AMBIENT = {sky: 1.53, moon: 2.04} as const;

/** What the street light hands to surfaces that no point light reaches. Distances in metres. */
export const TOKYO_LIGHT_SPILL = {
  /** Asphalt: colour * roadGain / (1 + d² * roadFalloff), over the dry patches. */
  roadGain: 0.01, roadFalloff: 0.05,
  /** Low mist sheets: colour * fogGain * exp(-d * fogFalloff), added to the sheet tint. */
  fogGain: 0.06, fogFalloff: 0.1,
  /** Falling rain: tint * rainGain * exp(-d * rainFalloff), added to the rain base. */
  rainGain: 0.8, rainFalloff: 0.12,
} as const;

/** The finishes that give off light, and so have a haze. */
export type TokyoHaloFinish = 'neon' | 'lightbox' | 'tiles';

/**
 * Haze around a luminous sign near the camera: a soft sprite in the sign colour, in normal blending, by finish.
 * The haze of a tube sign is the wash of its colour on the wall beside it: it reaches further, is denser and
 * moves off the face towards the road, which is where the camera sees that wall. That wash used to be the bloom
 * of the sign frame burning out; the haze follows the sign level and never lifts the frame. A lightbox and a
 * tile sign keep a thin haze around the face.
 */
export const TOKYO_SIGN_HALO = {
  /** Only signs in front of this z get one. */
  nearZ: -30,
  /** The sprite passes the face by this share of its short side, on every side. */
  reach: {neon: 1.4, lightbox: 0.9, tiles: 0.9},
  /**
   * Share of that margin by which the sprite moves off the sign towards the road axis: the dense centre of the
   * sprite lands on the wall beside the sign instead of under the masked face.
   */
  aside: {neon: 0.8, lightbox: 0, tiles: 0},
  /** Metres in front of the face. */
  offset: 0.3,
  /** Sprite opacity at atmosphere 1 and sign level 1, and the gain on the sign colour. */
  opacity: {neon: 0.42, lightbox: 0.2, tiles: 0.2},
  gain: {neon: 2, lightbox: 1.5, tiles: 1.5},
  /**
   * The haze leaves the face alone: it comes back over `cut` metres outside it, wider on a tube sign, whose
   * luminous frame it must not lift. The mask has `mask` texels a side.
   */
  cut: {neon: 0.3, lightbox: 0.12, tiles: 0.12},
  mask: 64,
} as const;

/**
 * Glare of the two street luminaires the frame shows: a soft disc of lit air by the warm fill light of the mid
 * left and by the hot one of the front right, each in the colour of its fill light, in normal blending. The old
 * glare was the bloom of a sign frame burning out beside the light; this one has a source of its own and no
 * burnt core: at its densest it adds `opacity` x `gain` of the light colour, under the bloom threshold. It is
 * light on the picture, not a board in front of it: it is thin, and a sign in its disc keeps its face clear.
 */
export const TOKYO_LAMP_HALO = {
  /**
   * Per glare: its fill light (the index in `TOKYO_STREET_FILL.sites`, which gives the place and the palette
   * light), where it sits from that light in metres (x, y, z), its diameter in metres, its opacity at
   * atmosphere 1 and the gain on the light colour.
   */
  lamps: [
    {fill: 2, offset: [-1.05, -0.25, 0], size: 4.3, opacity: 0.7, gain: 0.95},
    {fill: 1, offset: [1.5, 0.2, 1.2], size: 2.4, opacity: 0.3, gain: 2},
  ],
  /** Falloff of the disc: 1 - r² to this power, with r from 0 at the centre to 1 at the rim. */
  soft: 1.5,
  /** Texels a side of its texture. */
  mask: 64,
  /**
   * A glare takes no depth test, so it spares the signs itself: the face of each sign within `near` metres of
   * its depth that its disc reaches, as the camera sees it from its resting place (`eye`, the centre of the sway
   * in `motion.ts`). None of the glare shows over such a face and all of it from `cut` metres outside it.
   */
  eye: [1.3, 5, 19],
  near: 5,
  cut: 0.12,
} as const;

export type TokyoLightSign = {
  position: Vec3; width: number; height: number; finish: TokyoSignFinish; role: TokyoRole;
};

export type TokyoStreetLight = {
  position: Vec3;
  /** Summed weight of its signs, and what it makes of the full intensity (0 to 1). */
  weight: number; power: number; intensity: number;
  /** Cut-off distance of its point light, in metres. */
  range: number;
  /** A fill light: its place in `TOKYO_STREET_FILL.sites` and in the `lights` of the palette. A sign light has none. */
  fill?: number;
  /** Share of the weight by palette role: cool, hot, warm. */
  shares: readonly [number, number, number];
  /** Its signs, by index in the sign list, with their share of the weight. */
  members: readonly {index: number; share: number}[];
};

/** Light a sign gives off: its face area, by how bright and how luminous its finish is. */
export const tokyoSignLightWeight = (sign: Pick<TokyoLightSign, 'width' | 'height' | 'finish'>) =>
  sign.width * sign.height * TOKYO_SIGN_BRIGHTNESS[sign.finish] * TOKYO_SIGN_GLOW[sign.finish];

/** A sign anchor of the asset as the light reads it: its box, the finish of its lettering and the role of its asset colour. */
export const tokyoLightSign = (
  anchor: {position: Vec3; width: number; height: number; color: string}, finish: TokyoSignFinish,
): TokyoLightSign => ({
  position: anchor.position, width: anchor.width, height: anchor.height, finish,
  role: TOKYO_SIGN_ROLES[anchor.color.toLowerCase()]!,
});

/** A palette role colour (sRGB hex) as the linear RGB a light takes. */
export const linearRole = (hex: string): Rgb => {
  const [r, g, b] = hexToRgb(hex);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
};

const DARK: TokyoStreetLight = {position: [0, 0, 0], weight: 0, power: 0, intensity: 0, range: TOKYO_STREET_LIGHT.range, shares: [0, 0, 0], members: []};

/**
 * The street lights of a sign list: nearby luminous signs grouped by side and by band of z, the
 * strongest `count` groups kept, ordered from the camera into the street and left before right.
 * Always returns `count` lights; a street with fewer groups gets dark ones at the end.
 */
export const pickTokyoStreetLights = (signs: readonly TokyoLightSign[], count: number = TOKYO_STREET_LIGHT.count): TokyoStreetLight[] => {
  if (!Number.isInteger(count) || count < 1) throw new Error(`Tokyo street lights take a whole count of 1 or more; got ${count}.`);
  const groups = new Map<string, {side: number; members: {index: number; weight: number}[]}>();
  signs.forEach((sign, index) => {
    const weight = tokyoSignLightWeight(sign);
    if (weight <= 0 || sign.position[2] <= TOKYO_STREET_LIGHT.nearZ) return;
    const side = sign.position[0] < 0 ? -1 : 1;
    const band = Math.max(0, Math.floor((TOKYO_STREET_LIGHT.bandFrom - sign.position[2]) / TOKYO_STREET_LIGHT.band));
    const key = `${side}:${band}`;
    const group = groups.get(key) ?? {side, members: []};
    group.members.push({index, weight});
    groups.set(key, group);
  });
  const lights = [...groups.values()].map(({side, members}): TokyoStreetLight => {
    const weight = members.reduce((sum, member) => sum + member.weight, 0);
    const mean = (axis: 0 | 1 | 2) => members.reduce((sum, member) => sum + member.weight * signs[member.index]!.position[axis], 0) / weight;
    const share = (role: TokyoRole) => members.reduce((sum, member) => sum + (signs[member.index]!.role === role ? member.weight : 0), 0) / weight;
    const power = Math.min(1, weight / TOKYO_STREET_LIGHT.fullWeight);
    return {
      position: [
        side * (Math.min(Math.abs(mean(0)), TOKYO_STREET_LIGHT.facade) - TOKYO_STREET_LIGHT.toStreet),
        Math.min(mean(1), TOKYO_STREET_LIGHT.maxHeight),
        mean(2) + TOKYO_STREET_LIGHT.forward,
      ],
      weight, power, intensity: TOKYO_STREET_LIGHT.intensity * power,
      range: TOKYO_STREET_LIGHT.range,
      shares: [share(0), share(1), share(2)],
      members: members.map((member) => ({index: member.index, share: member.weight / weight})),
    };
  });
  lights.sort((a, b) => b.weight - a.weight || b.position[2] - a.position[2] || a.position[0] - b.position[0]);
  const picked = lights.slice(0, count).sort((a, b) => b.position[2] - a.position[2] || a.position[0] - b.position[0]);
  while (picked.length < count) picked.push(DARK);
  return picked;
};

const ROLE_SHARES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;

/**
 * The fill lights, as street lights with no sign: each at its site, at its share of the fill intensity and wholly
 * of the palette role of its `TOKYO_LIGHTS` entry. What one hands to rain, asphalt and mist is `spill` by its gain.
 */
export const tokyoFillLights = (): TokyoStreetLight[] => TOKYO_STREET_FILL.sites.map((site, index) => {
  const intensity = TOKYO_STREET_FILL.intensity * site.gain;
  return {
    position: [site.x, TOKYO_STREET_FILL.height, site.z],
    weight: 0, power: TOKYO_STREET_FILL.spill * site.gain, intensity,
    range: TOKYO_STREET_FILL.range,
    shares: ROLE_SHARES[TOKYO_LIGHTS[index]!.role],
    members: [], fill: index,
  };
});

/**
 * Every street light: the sign lights first, then the fill lights. The total is fixed, so the compiled
 * shaders and the uniform that carries the levels never change size.
 */
export const tokyoStreetLights = (signs: readonly TokyoLightSign[]): TokyoStreetLight[] => {
  const lights = [...pickTokyoStreetLights(signs), ...tokyoFillLights()];
  if (lights.length !== TOKYO_STREET_LIGHT_TOTAL) throw new Error(`The Tokyo street takes ${TOKYO_STREET_LIGHT_TOTAL} lights; got ${lights.length}.`);
  return lights;
};

/** Level of a street light: the levels of its signs, by their share; a fill light is steady. A wall dims with the sign that fails. */
export const getTokyoStreetLightLevel = (light: Pick<TokyoStreetLight, 'members' | 'fill'>, signLevels: readonly number[]) =>
  light.fill !== undefined ? 1 : light.members.reduce((sum, {index, share}) => sum + share * signLevels[index]!, 0);

/**
 * Colour of a street light in linear RGB: the role colours, by the share of each role raised to `roleFocus`.
 * A dark light, with no shares, has no colour.
 */
export const tokyoStreetLightColor = (light: Pick<TokyoStreetLight, 'shares'>, roles: readonly [Rgb, Rgb, Rgb]): Rgb => {
  const lift = [light.shares[0] ** TOKYO_STREET_LIGHT.roleFocus, light.shares[1] ** TOKYO_STREET_LIGHT.roleFocus, light.shares[2] ** TOKYO_STREET_LIGHT.roleFocus] as const;
  const sum = lift[0] + lift[1] + lift[2];
  if (sum === 0) return [0, 0, 0];
  return [
    (lift[0] * roles[0][0] + lift[1] * roles[1][0] + lift[2] * roles[2][0]) / sum,
    (lift[0] * roles[0][1] + lift[1] * roles[1][1] + lift[2] * roles[2][1]) / sum,
    (lift[0] * roles[0][2] + lift[1] * roles[1][2] + lift[2] * roles[2][2]) / sum,
  ];
};

/** Colour of every street light in linear RGB: a sign light by its roles, a fill light the palette light of its site. */
export const tokyoStreetLightColors = (lights: readonly TokyoStreetLight[], roles: readonly [Rgb, Rgb, Rgb], fills: readonly Rgb[]): Rgb[] =>
  lights.map((light) => (light.fill === undefined ? tokyoStreetLightColor(light, roles) : fills[light.fill]!));

/** Irradiance a full-power light leaves at a distance: THREE's inverse power with its smooth cut-off. */
export const tokyoStreetIrradiance = (distance: number) =>
  (TOKYO_STREET_LIGHT.intensity / Math.max(distance ** TOKYO_STREET_LIGHT.decay, 0.01))
  * Math.min(1, Math.max(0, 1 - (distance / TOKYO_STREET_LIGHT.range) ** 4)) ** 2;

export const tokyoRoadSpill = (distance: number) =>
  TOKYO_LIGHT_SPILL.roadGain / (1 + distance * distance * TOKYO_LIGHT_SPILL.roadFalloff);
export const tokyoFogSpill = (distance: number) => TOKYO_LIGHT_SPILL.fogGain * Math.exp(-distance * TOKYO_LIGHT_SPILL.fogFalloff);
export const tokyoRainSpill = (distance: number) => TOKYO_LIGHT_SPILL.rainGain * Math.exp(-distance * TOKYO_LIGHT_SPILL.rainFalloff);

/** A GLSL float literal: always with a decimal point, without binary rounding tails. */
const f = (value: number) => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
};
const vec3 = (value: Vec3) => `vec3(${value.map(f).join(', ')})`;

/** The three spills above, written for a GLSL float `d`. */
const SPILL_GLSL = {
  road: () => `${f(TOKYO_LIGHT_SPILL.roadGain)} / (1.0 + d * d * ${f(TOKYO_LIGHT_SPILL.roadFalloff)})`,
  fog: () => `${f(TOKYO_LIGHT_SPILL.fogGain)} * exp(-d * ${f(TOKYO_LIGHT_SPILL.fogFalloff)})`,
  rain: () => `${f(TOKYO_LIGHT_SPILL.rainGain)} * exp(-d * ${f(TOKYO_LIGHT_SPILL.rainFalloff)})`,
} as const;

export type TokyoLightSpill = keyof typeof SPILL_GLSL;
/** One street light as a shader reads it: where it is and the colour it hands over at full level. */
export type TokyoShaderLight = {position: Vec3; color: Rgb};

/**
 * `vec3 <name>(vec3 p)`: what the street lights add at a world position, one line per light. The
 * positions and colours are constants of the scene; the level of each light is the uniform
 * `uTokyoStreetLevel`, which the scene writes every frame. A dark light writes no line.
 */
export const tokyoStreetLightGlsl = (name: string, lights: readonly TokyoShaderLight[], spill: TokyoLightSpill) => {
  const lines = lights
    .map((light, index) => ({light, index}))
    .filter(({light}) => light.color.some((channel) => channel !== 0))
    .map(({light, index}) => `      d = distance(p, ${vec3(light.position)}); sum += ${vec3(light.color)} * (uTokyoStreetLevel[${index}] * (${SPILL_GLSL[spill]()}));`);
  return `${lines.length > 0 ? `\n    uniform float uTokyoStreetLevel[${lights.length}];` : ''}
    vec3 ${name}(vec3 p) {
      vec3 sum = vec3(0.0);
      float d;
${lines.join('\n')}
      return sum;
    }
  `;
};

/** What a shader takes from the scene: the lights and the uniform that carries their levels. */
export type TokyoStreetSpill = {lights: readonly TokyoShaderLight[]; levels: {value: number[]}};

/** A light scaled by its power, with the colour a consumer gives it. */
export const tokyoShaderLights = (lights: readonly TokyoStreetLight[], colors: readonly Rgb[]): TokyoShaderLight[] =>
  lights.map((light, index) => ({
    position: light.position,
    color: [colors[index]![0] * light.power, colors[index]![1] * light.power, colors[index]![2] * light.power],
  }));

/**
 * A haze sprite: its box, the `margin` by which it passes the face on every side, and where the centre of the
 * face sits on it (`face`, metres from the sprite centre along x). By the finish of its sign: its opacity at
 * atmosphere 1 and level 1, the gain on the sign colour and the width of the mask edge in metres.
 */
export type TokyoSignHalo = {
  index: number; position: Vec3; width: number; height: number; margin: number; face: number;
  opacity: number; gain: number; cut: number;
};

/**
 * The haze sprites: one per luminous sign near the camera, wider than the face by `reach` short sides and
 * `aside` of that margin off the sign towards the road axis.
 */
export const pickTokyoSignHalos = (signs: readonly TokyoLightSign[]): TokyoSignHalo[] => signs.flatMap((sign, index) => {
  if (TOKYO_SIGN_GLOW[sign.finish] <= 0 || sign.position[2] <= TOKYO_SIGN_HALO.nearZ) return [];
  const finish = sign.finish as TokyoHaloFinish;
  const margin = Math.min(sign.width, sign.height) * TOKYO_SIGN_HALO.reach[finish];
  const wall = Math.sign(sign.position[0]) || 1;
  const face = wall * margin * TOKYO_SIGN_HALO.aside[finish];
  return [{
    index,
    position: [sign.position[0] - face, sign.position[1], sign.position[2] + TOKYO_SIGN_HALO.offset],
    width: sign.width + 2 * margin, height: sign.height + 2 * margin, margin, face,
    opacity: TOKYO_SIGN_HALO.opacity[finish], gain: TOKYO_SIGN_HALO.gain[finish], cut: TOKYO_SIGN_HALO.cut[finish],
  }];
});

/** Opacity of a halo: it follows the air and the level of its sign. */
export const tokyoSignHaloOpacity = (halo: Pick<TokyoSignHalo, 'opacity'>, atmosphere: number, level: number) =>
  halo.opacity * atmosphere * level;

type TokyoSignHaloBox = Pick<TokyoSignHalo, 'width' | 'height' | 'margin' | 'face' | 'cut'>;

/**
 * How much of the haze shows at a point of its sprite, in metres from the sprite centre: none over the face,
 * so the panel keeps its black, and all of it from `cut` metres outside the face.
 */
export const tokyoSignHaloMask = (halo: TokyoSignHaloBox, x: number, y: number) => {
  const outside = Math.hypot(
    Math.max(0, Math.abs(x - halo.face) - (halo.width / 2 - halo.margin)), Math.max(0, Math.abs(y) - (halo.height / 2 - halo.margin)),
  );
  const t = Math.min(1, outside / halo.cut);
  return t * t * (3 - 2 * t);
};

/** The mask as the RGBA texels of a `mask` by `mask` texture: row by row from the bottom left, each read at its centre. */
export const tokyoSignHaloTexels = (halo: TokyoSignHaloBox) => {
  const size = TOKYO_SIGN_HALO.mask;
  const texels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const value = Math.round(255 * tokyoSignHaloMask(halo, ((column + 0.5) / size - 0.5) * halo.width, ((row + 0.5) / size - 0.5) * halo.height));
      texels.set([value, value, value, 255], (row * size + column) * 4);
    }
  }
  return texels;
};

/** A sign face on the plane of a glare disc: its centre in metres from the disc centre, and its size there. */
export type TokyoLampHaloFace = {x: number; y: number; width: number; height: number};

/**
 * A glare disc of a street luminaire: its fill light, its centre, its diameter in metres, its opacity at
 * atmosphere 1, its gain and the sign faces it spares.
 */
export type TokyoLampHalo = {fill: number; position: Vec3; size: number; opacity: number; gain: number; spared: TokyoLampHaloFace[]};

/**
 * The sign faces a glare disc spares: each sign within `near` metres of the depth of the disc, projected from the
 * eye onto the plane of the disc (the z of its centre), and kept when the disc reaches it.
 */
export const tokyoLampHaloFaces = (
  position: Vec3, size: number, signs: readonly Pick<TokyoLightSign, 'position' | 'width' | 'height'>[],
): TokyoLampHaloFace[] => signs.flatMap((sign) => {
  if (Math.abs(sign.position[2] - position[2]) > TOKYO_LAMP_HALO.near) return [];
  const [eyeX, eyeY, eyeZ] = TOKYO_LAMP_HALO.eye;
  const t = (position[2] - eyeZ) / (sign.position[2] - eyeZ);
  const face = {
    x: eyeX + (sign.position[0] - eyeX) * t - position[0], y: eyeY + (sign.position[1] - eyeY) * t - position[1],
    width: sign.width * t, height: sign.height * t,
  };
  const reach = Math.hypot(Math.max(0, Math.abs(face.x) - face.width / 2), Math.max(0, Math.abs(face.y) - face.height / 2));
  return reach < size / 2 ? [face] : [];
});

/** The glare discs: each by its fill light, at the height of the fill lights, moved by its own offset, with the sign faces it spares. */
export const tokyoLampHalos = (signs: readonly Pick<TokyoLightSign, 'position' | 'width' | 'height'>[]): TokyoLampHalo[] => TOKYO_LAMP_HALO.lamps.map((lamp) => {
  const site = TOKYO_STREET_FILL.sites[lamp.fill];
  const position: Vec3 = [site.x + lamp.offset[0], TOKYO_STREET_FILL.height + lamp.offset[1], site.z + lamp.offset[2]];
  return {
    fill: lamp.fill, position,
    size: lamp.size, opacity: lamp.opacity, gain: lamp.gain, spared: tokyoLampHaloFaces(position, lamp.size, signs),
  };
});

/** Opacity of a glare disc: it follows the air. A street luminaire is steady. */
export const tokyoLampHaloOpacity = (halo: Pick<TokyoLampHalo, 'opacity'>, atmosphere: number) => halo.opacity * atmosphere;

/** How much of the glare shows at `r` of its radius: whole at the centre, none from the rim on, with no step between. */
export const tokyoLampHaloProfile = (r: number) => Math.max(0, 1 - r * r) ** TOKYO_LAMP_HALO.soft;

/**
 * How much of a glare shows at a point of its disc, in metres from the disc centre, past the faces it spares:
 * none over a face, all of it from `cut` metres outside every face.
 */
export const tokyoLampHaloMask = (halo: Pick<TokyoLampHalo, 'spared'>, x: number, y: number) => halo.spared.reduce((shown, face) => {
  const outside = Math.hypot(Math.max(0, Math.abs(x - face.x) - face.width / 2), Math.max(0, Math.abs(y - face.y) - face.height / 2));
  const t = Math.min(1, outside / TOKYO_LAMP_HALO.cut);
  return shown * t * t * (3 - 2 * t);
}, 1);

/**
 * A disc as the RGBA texels of a `mask` by `mask` texture: white, with the profile times the mask of its spared
 * faces as alpha, row by row from the bottom left, each texel read at its centre.
 */
export const tokyoLampHaloTexels = (halo: Pick<TokyoLampHalo, 'size' | 'spared'>) => {
  const size = TOKYO_LAMP_HALO.mask;
  const texels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = ((column + 0.5) / size - 0.5) * halo.size, y = ((row + 0.5) / size - 0.5) * halo.size;
      const r = Math.hypot(x, y) / (halo.size / 2);
      texels.set([255, 255, 255, Math.round(255 * tokyoLampHaloProfile(r) * tokyoLampHaloMask(halo, x, y))], (row * size + column) * 4);
    }
  }
  return texels;
};
