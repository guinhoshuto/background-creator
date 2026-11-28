// Look d01 "Lit district": LED screens in housings on the facades the camera sees, a navy-to-cobalt sky with
// city glow under low clouds, the central tower as a lit landmark and the distant towers with window grids and
// red warning lights on masts. No hologram, no air traffic, no roof billboard (the roofs the camera sees give
// 34 x 70 px at most) and nothing on the avenue. Plain Three.js by coordinate (numbers from the city generator).
// Layout and animation are the pure functions below; every motion is a whole number of cycles of `phase`.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb, type TokyoRole} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';
import {
  createTokyoBeacons, createTokyoDarkBars, createTokyoGlowBars, createTokyoSkyDome, disposeTokyoLook, readTokyoConcreteCorners,
  TOKYO_SKYLINE, TOKYO_TOWER, tokyoBeaconMast, tokyoGlsl, tokyoShare, tokyoSkylineBoxes, tokyoSkylineWindows,
  type TokyoBar, type TokyoGlowBar, type Vec3,
} from './shared';

const TAU = Math.PI * 2;
const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

type ScreenField = {role: TokyoRole; level: number};
export type TokyoD01Screen = {
  name: string;
  /** The side the picture looks at: `front` is towards the camera (+z), `right` is +x, `left` is -x. */
  facing: 'front' | 'right' | 'left';
  centre: Vec3; width: number; height: number;
  /** Floodlights on arms over the screen, and how bright each lamp is. */
  lamps: number; lampGain: number;
  /** The two colour fields of the picture: a palette role and its level. */
  fields: readonly [ScreenField, ScreenField];
  /** The wipe between the two fields: whole cycles per loop and where it starts, in turns. */
  wipe: {turns: number; offset: number};
  /** Whole passes of the bar pattern per loop; positive runs down. */
  scroll: number;
};

/** Three screens on the surfaces the camera sees best. Metres, world space. */
export const TOKYO_D01_SCREENS: readonly TokyoD01Screen[] = [
  // Front of the right building next to the camera: the screen of the right edge.
  {name: 'front-D0', facing: 'front', centre: [12.3, 9.2, 4.37], width: 3.6, height: 5.2, lamps: 5, lampGain: 1,
    fields: [{role: 1, level: 0.17}, {role: 2, level: 0.1}], wipe: {turns: 2, offset: 0.37}, scroll: 1},
  // High side walls of the second buildings, over the balconies and the air conditioners.
  {name: 'side-E1', facing: 'right', centre: [-9.1, 21.5, -16.25], width: 7.5, height: 8, lamps: 6, lampGain: 1.6,
    fields: [{role: 0, level: 0.11}, {role: 1, level: 0.15}], wipe: {turns: 1, offset: 0.12}, scroll: -1},
  {name: 'side-D1', facing: 'left', centre: [9.1, 19.75, -16.25], width: 7.5, height: 6.5, lamps: 6, lampGain: 1.6,
    fields: [{role: 2, level: 0.1}, {role: 0, level: 0.11}], wipe: {turns: 3, offset: 0.61}, scroll: 2},
];

/**
 * The picture of a screen: two colour fields, the second one below a wipe line that rises and falls, and over
 * them abstract white bars, one per row, each as long as its `reach` (a share of the width inside the margins).
 * The rows are 0.87 m or more: wide enough not to shimmer with the camera sway.
 */
export const TOKYO_D01_PICTURE = {
  rows: 6, reach: [0.82, 0.46, 0.68, 0.3, 0.74, 0.54], margin: 0.1, band: [0.34, 0.66], edge: 0.04, bar: 0.5,
  wipe: {mid: 0.5, swing: 0.38, edge: 0.01},
} as const;

export type TokyoD01ScreenState = {share: number; scroll: number};
/** Shares of a pixel, or of a whole screen, that show the first field, the second field and a bar. */
export type TokyoD01Weights = {a: number; b: number; bar: number};

/** What a screen shows at a phase: the share of its height under the wipe line and the pass of the bars, 0 to 1. */
export const tokyoD01ScreenState = (screen: Pick<TokyoD01Screen, 'wipe' | 'scroll'>, phase: number): TokyoD01ScreenState => {
  const {mid, swing} = TOKYO_D01_PICTURE.wipe;
  const pass = (screen.scroll * phase) / TAU;
  return {share: mid - swing * Math.cos(screen.wipe.turns * phase + screen.wipe.offset * TAU), scroll: pass - Math.floor(pass)};
};

/** One pixel of the picture (u to the right, v up, both 0 to 1). The shader draws the same thing. */
export const tokyoD01ScreenPixel = (state: TokyoD01ScreenState, u: number, v: number): TokyoD01Weights => {
  const picture = TOKYO_D01_PICTURE;
  const rows = (v + state.scroll) * picture.rows;
  const row = ((Math.floor(rows) % picture.rows) + picture.rows) % picture.rows;
  const along = rows - Math.floor(rows);
  const inRow = smooth(picture.band[0] - picture.edge, picture.band[0] + picture.edge, along)
    * (1 - smooth(picture.band[1] - picture.edge, picture.band[1] + picture.edge, along));
  const inReach = u >= picture.margin && u <= picture.margin + picture.reach[row]! * (1 - 2 * picture.margin) ? 1 : 0;
  const bar = inRow * inReach;
  const wipe = 1 - smooth(state.share - picture.wipe.edge, state.share + picture.wipe.edge, v);
  return {a: (1 - bar) * (1 - wipe), b: (1 - bar) * wipe, bar};
};

/** The mean of the picture over the screen: what its light on the street follows. */
export const tokyoD01ScreenMean = (state: Pick<TokyoD01ScreenState, 'share'>): TokyoD01Weights => {
  const picture = TOKYO_D01_PICTURE;
  const reach = picture.reach.reduce((sum, value) => sum + value, 0) / picture.reach.length;
  const bar = reach * (1 - 2 * picture.margin) * (picture.band[1] - picture.band[0]);
  return {a: (1 - bar) * (1 - state.share), b: (1 - bar) * state.share, bar};
};

/** The colour (linear) of some weights of a screen: `roles` are the three palette colours, `white` the bar colour. */
export const tokyoD01ScreenColor = (screen: Pick<TokyoD01Screen, 'fields'>, weights: TokyoD01Weights, roles: readonly Rgb[], white: Rgb): Rgb => {
  const [a, b] = screen.fields;
  const channel = (i: 0 | 1 | 2) =>
    weights.a * roles[a.role]![i] * a.level + weights.b * roles[b.role]![i] * b.level + weights.bar * white[i] * TOKYO_D01_PICTURE.bar;
  return [channel(0), channel(1), channel(2)];
};

/**
 * Light the screens throw: two point lights, one in front of the front screen and one between the two side
 * screens (they face each other across the avenue, 8 m from its axis). Each takes the mean colour of its
 * screens at every frame, weighted by their areas, so the light follows the picture.
 */
export const TOKYO_D01_SPILL = [
  {name: 'front', position: [11, 9, 12], screens: [0], intensity: 80, range: 30},
  {name: 'sides', position: [0, 20.6, -16.25], screens: [1, 2], intensity: 150, range: 30},
] as const;

export const tokyoD01SpillColor = (spill: {screens: readonly number[]}, phase: number, roles: readonly Rgb[], white: Rgb): Rgb => {
  const sum = [0, 0, 0];
  let area = 0;
  for (const index of spill.screens) {
    const screen = TOKYO_D01_SCREENS[index]!;
    const color = tokyoD01ScreenColor(screen, tokyoD01ScreenMean(tokyoD01ScreenState(screen, phase)), roles, white);
    const size = screen.width * screen.height;
    sum[0]! += color[0] * size; sum[1]! += color[1] * size; sum[2]! += color[2] * size;
    area += size;
  }
  return [sum[0]! / area, sum[1]! / area, sum[2]! / area];
};

/**
 * How a screen hangs: a dark housing from the wall to just behind the picture, a rail on top of the housing,
 * arms from the rail out over the picture and a lamp hanging at the end of each arm.
 */
export const TOKYO_D01_MOUNT = {
  wall: {front: 4, side: 10}, gap: 0.02, border: 0.2, rail: 0.08,
  arm: {front: 1, side: 1.1, thickness: 0.06}, lamp: {along: 0.3, tall: 0.16, deep: 0.22, drop: 0.07},
} as const;

export type TokyoD01ScreenParts = {rotationY: number; housing: TokyoBar; rail: TokyoBar; arms: TokyoBar[]; lamps: TokyoBar[]};

export const tokyoD01ScreenParts = (screen: Pick<TokyoD01Screen, 'facing' | 'centre' | 'width' | 'height' | 'lamps'>): TokyoD01ScreenParts => {
  const mount = TOKYO_D01_MOUNT;
  const [x, y, z] = screen.centre;
  const wide = screen.width + 2 * mount.border;
  const tall = screen.height + 2 * mount.border;
  const railY = y + tall / 2 + mount.rail / 2;
  const lampY = railY - mount.lamp.drop;
  const offsets = Array.from({length: screen.lamps}, (_, lamp) => ((lamp + 0.5) / screen.lamps - 0.5) * screen.width);
  if (screen.facing === 'front') {
    const near = z - mount.gap;
    const depth = near - mount.wall.front;
    return {
      rotationY: 0,
      housing: {position: [x, y, mount.wall.front + depth / 2], size: [wide, tall, depth]},
      rail: {position: [x, railY, near - mount.rail / 2], size: [wide, mount.rail, mount.rail]},
      arms: offsets.map((offset) => ({position: [x + offset, railY, near + mount.arm.front / 2], size: [mount.arm.thickness, mount.arm.thickness, mount.arm.front]})),
      lamps: offsets.map((offset) => ({position: [x + offset, lampY, near + mount.arm.front], size: [mount.lamp.along, mount.lamp.tall, mount.lamp.deep]})),
    };
  }
  // The picture looks across the street: +x from the left wall, -x from the right wall.
  const out = screen.facing === 'right' ? 1 : -1;
  const wall = -out * mount.wall.side;
  const near = x - out * mount.gap;
  return {
    rotationY: out * Math.PI / 2,
    housing: {position: [(wall + near) / 2, y, z], size: [Math.abs(near - wall), tall, wide]},
    rail: {position: [near - out * mount.rail / 2, railY, z], size: [mount.rail, mount.rail, wide]},
    arms: offsets.map((offset) => ({position: [near + out * mount.arm.side / 2, railY, z + offset], size: [mount.arm.side, mount.arm.thickness, mount.arm.thickness]})),
    lamps: offsets.map((offset) => ({position: [near + out * mount.arm.side, lampY, z + offset], size: [mount.lamp.deep, mount.lamp.tall, mount.lamp.along]})),
  };
};

/**
 * The tower as a lit landmark. Body: lit floors, sparse and dim where the tower crosses the calm centre of the
 * frame (below `calmBelow`), a dense stack above it, with two faint corner columns. Crown: five vertical fins
 * that step up to the middle. Bars across a crown between two rails read as a ladder, so the crown has none.
 */
export const TOKYO_D01_TOWER_LIGHT = {
  calmBelow: 37, proud: 0.15,
  floors: {from: 8, width: 4.7, warm: 0.7, calm: {pitch: 3, share: 0.4, height: 0.55, gain: 0.2}, lit: {pitch: 1.5, share: 0.85, height: 0.8, gain: 0.9}},
  columns: {foot: 6, width: 0.22, inset: 0.15, calm: 0.14, lit: 0.5},
  crown: {offsets: [-1.4, -0.7, 0, 0.7, 1.4], tops: [60.5, 63, 66, 63, 60.5], width: 0.36, proud: 0.12, gain: 1},
  rings: 2.4,
} as const;

/** `tone` is the cold white of the screens or one of the window tones of the palette (1 or 2). */
export type TokyoD01TowerBar = TokyoBar & {part: 'floor' | 'column' | 'fin'; tone: 'white' | 1 | 2; gain: number};

export const tokyoD01TowerBars = (): TokyoD01TowerBar[] => {
  const tower = TOKYO_TOWER;
  const light = TOKYO_D01_TOWER_LIGHT;
  const face = tower.bodyFront + light.proud;
  const bars: TokyoD01TowerBar[] = [];
  for (let y = light.floors.from; y < tower.bodyTop - 0.5; y += y < light.calmBelow ? light.floors.calm.pitch : light.floors.lit.pitch) {
    const zone = y < light.calmBelow ? light.floors.calm : light.floors.lit;
    const floor = Math.round(y * 2);
    if (tokyoShare(floor, 1, 5) >= zone.share) continue;
    bars.push({part: 'floor', position: [tower.x, y, face], size: [light.floors.width, zone.height, 0.05], tone: tokyoShare(floor, 2, 5) < light.floors.warm ? 2 : 1, gain: zone.gain});
  }
  for (const side of [-1, 1]) {
    const x = tower.x + side * (tower.bodyHalf - light.columns.inset);
    bars.push({part: 'column', position: [x, (light.columns.foot + light.calmBelow) / 2, face], size: [light.columns.width, light.calmBelow - light.columns.foot, 0.05], tone: 'white', gain: light.columns.calm});
    bars.push({part: 'column', position: [x, (light.calmBelow + tower.bodyTop) / 2, face], size: [light.columns.width, tower.bodyTop - light.calmBelow, 0.05], tone: 'white', gain: light.columns.lit});
  }
  light.crown.offsets.forEach((offset, fin) => {
    const top = light.crown.tops[fin]!;
    bars.push({part: 'fin', position: [tower.x + offset, (tower.bodyTop + top) / 2, tower.crownFront + light.crown.proud], size: [light.crown.width, top - tower.bodyTop, 0.05], tone: 'white', gain: light.crown.gain});
  });
  return bars;
};

/** Warning lights: 6 px points, bright enough for a small bloom. */
export const TOKYO_D01_BEACON = {size: 6, gain: 2.6} as const;

const g = tokyoGlsl;
const P = TOKYO_D01_PICTURE;
export const TOKYO_D01_SCREEN_FRAGMENT = /* glsl */ `
  uniform float uShare; uniform float uScroll; uniform vec3 uFieldA; uniform vec3 uFieldB; uniform vec3 uBar;
  varying vec2 vUv;
  void main() {
    float rows = (vUv.y + uScroll) * ${g(P.rows)};
    float row = mod(floor(rows), ${g(P.rows)});
    float along = fract(rows);
    float reach = ${P.reach.map((reach, row) => (row < P.reach.length - 1 ? `row < ${row}.5 ? ${g(reach)} : ` : g(reach))).join('')};
    float inRow = smoothstep(${g(P.band[0])} - ${g(P.edge)}, ${g(P.band[0])} + ${g(P.edge)}, along) * (1.0 - smoothstep(${g(P.band[1])} - ${g(P.edge)}, ${g(P.band[1])} + ${g(P.edge)}, along));
    float inReach = step(${g(P.margin)}, vUv.x) * step(vUv.x, ${g(P.margin)} + reach * (1.0 - 2.0 * ${g(P.margin)}));
    float wipe = 1.0 - smoothstep(uShare - ${g(P.wipe.edge)}, uShare + ${g(P.wipe.edge)}, vUv.y);
    gl_FragColor = vec4(mix(mix(uFieldA, uFieldB, wipe), uBar, inRow * inReach), 1.0);
  }
`;
const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const createTokyoDirectionD01 = ({scene, city, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d01';
  const roles = palette.colors.map(linearRole);
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const windows = palette.windows.map(linearRole);
  const phase = {value: 0};
  const vector = (rgb: Rgb, gain = 1) => new THREE.Vector3(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);

  const dome = createTokyoSkyDome({phase, cobalt: linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT)), glowCool: roles[0]!, glowWarm: roles[2]!});
  group.add(dome.mesh);

  const glow: TokyoGlowBar[] = [];
  const dark: TokyoBar[] = [];

  // LED screens, each in a housing that reaches the wall, with a row of floodlights on arms over it.
  const screens = TOKYO_D01_SCREENS.map((screen) => {
    const parts = tokyoD01ScreenParts(screen);
    const uniforms = {
      uShare: {value: 0}, uScroll: {value: 0},
      uFieldA: {value: vector(roles[screen.fields[0].role]!, screen.fields[0].level)},
      uFieldB: {value: vector(roles[screen.fields[1].role]!, screen.fields[1].level)},
      uBar: {value: vector(white, TOKYO_D01_PICTURE.bar)},
    };
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(screen.width, screen.height),
      new THREE.ShaderMaterial({uniforms, vertexShader: UV_VERTEX, fragmentShader: TOKYO_D01_SCREEN_FRAGMENT, fog: false}),
    );
    face.position.set(screen.centre[0], screen.centre[1], screen.centre[2]);
    face.rotation.y = parts.rotationY;
    group.add(face);
    dark.push(parts.housing, parts.rail, ...parts.arms);
    for (const lamp of parts.lamps) glow.push({...lamp, color: white, gain: screen.lampGain});
    return {screen, uniforms};
  });
  const spill = TOKYO_D01_SPILL.map((light) => {
    // Dark until the first frame gives it the colour of its screens.
    const point = new THREE.PointLight(new THREE.Color(0, 0, 0), light.intensity, light.range, 2);
    point.position.set(light.position[0], light.position[1], light.position[2]);
    group.add(point);
    return {light, point};
  });

  // Central tower: lit floors, corner columns and crown fins as plain boxes, and the two rings bright enough to bloom.
  for (const bar of tokyoD01TowerBars()) glow.push({position: bar.position, size: bar.size, color: bar.tone === 'white' ? white : windows[bar.tone]!, gain: bar.gain});
  const ringGain = TOKYO_D01_TOWER_LIGHT.rings;
  for (const ring of TOKYO_TOWER.rings) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(ring.radius, ring.tube, 8, 64),
      new THREE.MeshBasicMaterial({color: new THREE.Color().setRGB(roles[0]![0] * ringGain, roles[0]![1] * ringGain, roles[0]![2] * ringGain, THREE.LinearSRGBColorSpace), fog: false}),
    );
    mesh.position.set(TOKYO_TOWER.x, ring.y, TOKYO_TOWER.z); mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
  }

  // Distant towers: a window grid on the face towards the camera and a red light on a mast over every roof.
  const skyline = tokyoSkylineBoxes(readTokyoConcreteCorners(city));
  if (skyline.length !== TOKYO_SKYLINE.count) {
    throw new Error(`Tokyo look d01 expected ${TOKYO_SKYLINE.count} distant towers in the city model and found ${skyline.length}. Run npm run build:tokyo.`);
  }
  // The tip of the central tower already has its mast in the model.
  const beacons: number[] = [TOKYO_TOWER.x, TOKYO_TOWER.tip, TOKYO_TOWER.z];
  const seeds: number[] = [0.6];
  skyline.forEach((box, index) => {
    for (const pane of tokyoSkylineWindows(box, index)) glow.push({position: pane.position, size: pane.size, color: windows[pane.tone]!, gain: pane.gain});
    const {light, mast} = tokyoBeaconMast(box);
    dark.push(mast);
    beacons.push(light[0], light[1], light[2]);
    seeds.push(tokyoShare(index, 41, 9));
  });

  group.add(createTokyoGlowBars(glow), createTokyoDarkBars(dark));
  group.add(createTokyoBeacons({
    positions: beacons, seeds, color: linearRole(tokyoRoleColor(palette, TOKYO_BEACON)), gain: TOKYO_D01_BEACON.gain, size: TOKYO_D01_BEACON.size, phase,
  }));

  scene.add(group);
  return {
    draw(frame) {
      phase.value = frame.phase;
      dome.draw(camera, frame.backgroundColor);
      for (const {screen, uniforms} of screens) {
        const state = tokyoD01ScreenState(screen, frame.phase);
        uniforms.uShare.value = state.share;
        uniforms.uScroll.value = state.scroll;
      }
      for (const {light, point} of spill) {
        const color = tokyoD01SpillColor(light, frame.phase, roles, white);
        point.color.setRGB(color[0], color[1], color[2], THREE.LinearSRGBColorSpace);
      }
    },
    dispose() {
      disposeTokyoLook(scene, group);
    },
  };
};
