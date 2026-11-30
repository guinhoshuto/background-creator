// Pure colour roles of the Tokyo street: no THREE, no DOM and no Remotion, so the scene, the
// offline preview and the node tests share it. Only light follows `colors`: neon tubes, street
// lights, haze, steam, rain light and the grade. Painted enamel, lantern paper and prints stay.

export type Rgb = readonly [number, number, number];
export type TokyoRole = 0 | 1 | 2;

/** The three light colours baked into the Blender asset: cool neon, hot neon, warm shop light. */
export const TOKYO_BASE = ['#46D9EB', '#FF6956', '#FFC274'] as const;

/** `sign.color` values written by the generator, by role. */
export const TOKYO_SIGN_ROLES: Record<string, TokyoRole> = {
  '#46d9eb': 0,
  '#ff6956': 1,
  '#ffc274': 2,
};

/** Emissive neon materials of the GLB, by role. */
export const TOKYO_EMISSIVE_ROLES: Record<string, TokyoRole> = {
  emit_cyan: 0,
  emit_coral: 1,
  emit_amber: 2,
};

/** Street point lights, in the order the scene places them. */
export const TOKYO_LIGHTS = [
  {site: '#27B9DD', role: 0},
  {site: '#FF6451', role: 1},
  {site: '#EFAD62', role: 2},
  {site: '#28B5C2', role: 0},
] as const;

/** Distance haze (sRGB hex) and the two ends of the low fog sheets (linear RGB). */
export const TOKYO_FOG = {site: '#233B49', role: 0} as const;
export const TOKYO_FOG_COOL = {site: [0.13, 0.29, 0.34], role: 0} as const;
export const TOKYO_FOG_WARM = {site: [0.38, 0.24, 0.21], role: 1} as const;

/** Steam sprites: the left group, then the right group. */
export const TOKYO_STEAM_COOL = {site: '#53A4AF', role: 0} as const;
export const TOKYO_STEAM_WARM = {site: '#C39A88', role: 1} as const;

/**
 * The body of a steam puff, from its role: most of the saturation gone and lifted towards white, so a
 * puff reads as vapour lit by its side of the street, never as coloured smoke.
 */
export const TOKYO_STEAM_BODY = {desaturate: 0.8, lighten: 0.35} as const;

/** Light caught by falling rain, by the role of the signs that light it (linear RGB). */
export const TOKYO_RAIN_COOL = {site: [0.08, 0.38, 0.48], role: 0} as const;
export const TOKYO_RAIN_HOT = {site: [0.44, 0.17, 0.1], role: 1} as const;
export const TOKYO_RAIN_WARM = {site: [0.32, 0.23, 0.12], role: 2} as const;

/** Output-referred grade offsets: the push on shadows and the push on highlights. */
export const TOKYO_GRADE_SHADOW = {site: [-0.009, 0.008, 0.019], role: 0} as const;
export const TOKYO_GRADE_HIGHLIGHT = {site: [0.026, 0.008, -0.014], role: 2} as const;

/**
 * Roles of the looks (`directions/`): the cold white of the lit towers and of the
 * lettering (named for the LED screens it first lit), the cobalt of a lit night sky and the red of an aircraft
 * warning light.
 */
export const TOKYO_SCREEN_WHITE = {site: '#DCEBFF', role: 0} as const;
export const TOKYO_SKY_COBALT = {site: '#1D3F96', role: 0} as const;
export const TOKYO_BEACON = {site: '#FF3B2F', role: 1} as const;
/** The violet a lit city gives the lower night sky (study d02). */
export const TOKYO_SKY_VIOLET = {site: '#4A2F9E', role: 1} as const;

/** Mid grey that carries a grade offset through the hue and saturation move. */
export const TOKYO_GRADE_CARRIER = 0.5;

const HEX = /^#[0-9a-f]{6}$/i;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export const hexToRgb = (hex: string): Rgb => {
  if (!HEX.test(hex)) throw new Error(`Tokyo colors use the #RRGGBB format; got "${hex}".`);
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

export const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map((channel) => Math.round(clamp01(channel) * 255).toString(16).padStart(2, '0')).join('')}`;

export const srgbToLinear = (channel: number) =>
  (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

export const linearToSrgb = (channel: number) =>
  (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);

/** Hue in turns, saturation and lightness. */
const rgbToHsl = ([r, g, b]: Rgb): Rgb => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return [0, 0, lightness];
  const hue = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [hue / 6, delta / (1 - Math.abs(2 * lightness - 1)), lightness];
};

const hslToRgb = ([hue, saturation, lightness]: Rgb): Rgb => {
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number) => {
    const k = (offset + hue * 12) % 12;
    return lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};

/** A steam role as the body of a puff: same hue, `desaturate` of the saturation gone, `lighten` of the way to white. */
export const tokyoSteamBody = (role: string): string => {
  const [hue, saturation, lightness] = rgbToHsl(hexToRgb(role));
  return rgbToHex(hslToRgb([hue, saturation * (1 - TOKYO_STEAM_BODY.desaturate), lightness + (1 - lightness) * TOKYO_STEAM_BODY.lighten]));
};

/**
 * Lamps of the lit rooms behind the window panes, each from a palette role with `desaturate` of its HSL
 * saturation gone and `lighten` of the way to white: a tungsten room, a paler warm lamp and a cold
 * fluorescent tube, in the order the panes pick them (`TW_PANE.tones`).
 */
export const TOKYO_WINDOW_TONES = [
  {role: 2, desaturate: 0, lighten: 0},
  {role: 2, desaturate: 0.35, lighten: 0.4},
  {role: 0, desaturate: 0.6, lighten: 0.55},
] as const;

/** A role as the lamp of a room: same hue, `desaturate` of the saturation gone, `lighten` of the way to white. */
export const tokyoWindowTone = (role: string, tone: {desaturate: number; lighten: number}): string => {
  const [hue, saturation, lightness] = rgbToHsl(hexToRgb(role));
  return rgbToHex(hslToRgb([hue, saturation * (1 - tone.desaturate), lightness + (1 - lightness) * tone.lighten]));
};

type Shift = {hue: number; saturation: number; lightness: number};

/** How far a role moved from its base: a hue offset in turns and two ratios. */
export const getTokyoShift = (base: string, target: string): Shift => {
  const [baseHue, baseSaturation, baseLightness] = rgbToHsl(hexToRgb(base));
  const [hue, saturation, lightness] = rgbToHsl(hexToRgb(target));
  return {
    hue: hue - baseHue,
    saturation: baseSaturation > 0 ? saturation / baseSaturation : 1,
    lightness: baseLightness > 0 ? lightness / baseLightness : 1,
  };
};

const shiftRgb = (rgb: Rgb, shift: Shift): Rgb => {
  const [h, s, l] = rgbToHsl(rgb);
  return hslToRgb([(((h + shift.hue) % 1) + 1) % 1, clamp01(s * shift.saturation), clamp01(l * shift.lightness)]);
};

/** A role still on its base keeps every site exactly as written: no round trip, no rounding. */
const moved = <T>(site: T, shift: Shift, move: () => T): T =>
  (shift.hue === 0 && shift.saturation === 1 && shift.lightness === 1 ? site : move());

/** Moves an sRGB hex site by the hue, saturation and lightness its role moved from the base. */
export const retint = (site: string, base: string, target: string): string => {
  const shift = getTokyoShift(base, target);
  return moved(site, shift, () => rgbToHex(shiftRgb(hexToRgb(site), shift)));
};

/** The same move for a linear RGB site (shader constants, GLB material colours). */
export const retintLinear = (site: Rgb, base: string, target: string): Rgb => {
  const shift = getTokyoShift(base, target);
  return moved(site, shift, () => {
    const [r, g, b] = shiftRgb([linearToSrgb(site[0]), linearToSrgb(site[1]), linearToSrgb(site[2])], shift);
    return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
  });
};

/**
 * The same move for a grade offset around grey. Lightness stays: a brighter neon must not lift
 * the shadows of the whole frame.
 */
export const retintOffset = (offset: Rgb, base: string, target: string): Rgb => {
  const shift = {...getTokyoShift(base, target), lightness: 1};
  return moved(offset, shift, () => {
    const carrier = TOKYO_GRADE_CARRIER;
    const [r, g, b] = shiftRgb([carrier + offset[0], carrier + offset[1], carrier + offset[2]], shift);
    return [r - carrier, g - carrier, b - carrier];
  });
};

export type TokyoPalette = {
  colors: readonly [string, string, string];
  /** Generator sign colour (lower case) to the colour the sign draws with. */
  signs: Record<string, string>;
  /** Emissive material name to its nominal neon colour. */
  emissives: Record<string, string>;
  lights: readonly [string, string, string, string];
  fog: string;
  fogCool: Rgb;
  fogWarm: Rgb;
  steam: readonly [string, string];
  /** What a steam puff draws with: each steam role, near neutral and lighter. */
  steamBody: readonly [string, string];
  rainTints: readonly [Rgb, Rgb, Rgb];
  gradeShadow: Rgb;
  gradeHighlight: Rgb;
  /** Lamp colours of the lit rooms: tungsten, pale warm and cold fluorescent. */
  windows: readonly [string, string, string];
};

/** Every light colour the scene consumes. `TOKYO_BASE` returns today's literals, one by one. */
export const getTokyoPalette = (colors: readonly string[]): TokyoPalette => {
  if (colors.length !== 3) {
    throw new Error(`Tokyo takes exactly three colors (cool neon, hot neon, warm shop light); got ${colors.length}.`);
  }
  const targets = [colors[0]!, colors[1]!, colors[2]!] as const;
  const hex = ({site, role}: {site: string; role: TokyoRole}) => retint(site, TOKYO_BASE[role], targets[role]);
  const linear = ({site, role}: {site: Rgb; role: TokyoRole}) => retintLinear(site, TOKYO_BASE[role], targets[role]);
  const offset = ({site, role}: {site: Rgb; role: TokyoRole}) => retintOffset(site, TOKYO_BASE[role], targets[role]);
  const byRole = (roles: Record<string, TokyoRole>, site: (key: string, role: TokyoRole) => string) =>
    Object.fromEntries(Object.entries(roles).map(([key, role]) => [key, hex({site: site(key, role), role})]));
  return {
    colors: targets,
    signs: byRole(TOKYO_SIGN_ROLES, (key) => key),
    emissives: byRole(TOKYO_EMISSIVE_ROLES, (_, role) => TOKYO_BASE[role]),
    lights: [hex(TOKYO_LIGHTS[0]), hex(TOKYO_LIGHTS[1]), hex(TOKYO_LIGHTS[2]), hex(TOKYO_LIGHTS[3])],
    fog: hex(TOKYO_FOG),
    fogCool: linear(TOKYO_FOG_COOL),
    fogWarm: linear(TOKYO_FOG_WARM),
    steam: [hex(TOKYO_STEAM_COOL), hex(TOKYO_STEAM_WARM)],
    steamBody: [tokyoSteamBody(hex(TOKYO_STEAM_COOL)), tokyoSteamBody(hex(TOKYO_STEAM_WARM))],
    rainTints: [linear(TOKYO_RAIN_COOL), linear(TOKYO_RAIN_HOT), linear(TOKYO_RAIN_WARM)],
    gradeShadow: offset(TOKYO_GRADE_SHADOW),
    gradeHighlight: offset(TOKYO_GRADE_HIGHLIGHT),
    windows: [
      tokyoWindowTone(targets[TOKYO_WINDOW_TONES[0].role], TOKYO_WINDOW_TONES[0]),
      tokyoWindowTone(targets[TOKYO_WINDOW_TONES[1].role], TOKYO_WINDOW_TONES[1]),
      tokyoWindowTone(targets[TOKYO_WINDOW_TONES[2].role], TOKYO_WINDOW_TONES[2]),
    ],
  };
};

/** One role site moved with its role: for the sites that are not part of `TokyoPalette` (the direction studies). */
export const tokyoRoleColor = (palette: Pick<TokyoPalette, 'colors'>, {site, role}: {site: string; role: TokyoRole}): string =>
  retint(site, TOKYO_BASE[role], palette.colors[role]);

/** The colour a sign draws with. A colour the generator never wrote is refused, never guessed. */
export const getTokyoSignColor = (palette: TokyoPalette, color: string): string => {
  const mapped = palette.signs[color.toLowerCase()];
  if (mapped === undefined) {
    throw new Error(`Sign color ${color} has no palette role. Run npm run build:tokyo to rebuild the signs.`);
  }
  return mapped;
};

/**
 * A GLB material colour (linear RGB) moved with its role, or null for a material that is not
 * neon. Moving the baked value keeps the asset's own colour when the role is on its base.
 */
export const retintTokyoMaterial = (palette: TokyoPalette, material: string, linear: Rgb): Rgb | null => {
  const role = TOKYO_EMISSIVE_ROLES[material];
  return role === undefined ? null : retintLinear(linear, TOKYO_BASE[role], palette.colors[role]);
};

/** A GLSL vec3 literal: shaders are assembled from the palette when the scene is created. */
export const tokyoVec3 = (rgb: Rgb) =>
  `vec3(${rgb.map((channel) => (Number.isInteger(channel) ? channel.toFixed(1) : String(channel))).join(', ')})`;
