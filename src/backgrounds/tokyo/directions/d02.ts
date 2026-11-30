// Look d02 "Megacity in the distance": the street does not change and carries no screen and no new light. The
// future lives in the depth: a navy-to-violet sky with amber and cyan glow under low clouds, the central tower
// as a lit megastructure (a stack of thick rings on spokes, pulsing in sequence, a lamp on the crown and one slow
// beam), megatowers behind the skyline (dark stepped silhouettes with dim windows and a mast), the distant towers
// with window grids and red warning lights on masts, and air traffic on three straight lanes above the roofs.
// No hologram, nothing on the avenue. Plain Three.js by coordinate (numbers from the city generator).
// Layout and animation are the pure functions below; every motion is a whole number of cycles of `phase`.
// No additive blending: the beam, the warning lights and the air traffic use normal transparency.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_VIOLET, tokyoRoleColor, type Rgb} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';
import {
  createTokyoBeacons, createTokyoDarkBars, createTokyoGlowBars, createTokyoSkyDome, disposeTokyoLook, readTokyoConcreteCorners,
  TOKYO_SKYLINE, TOKYO_TOWER, tokyoBeaconMast, tokyoGlsl, tokyoShare, tokyoSkylineBoxes, tokyoSkylineWindows,
  type TokyoBar, type TokyoBox, type TokyoGlowBar, type Vec3,
} from './shared';

const TAU = Math.PI * 2;

/**
 * The shared sky with the colours of this look: the violet takes the place of the cobalt over the roofs, and the
 * cyan and amber glows are stronger, since the sky wedge is all the light this look adds to the top of the frame.
 */
export const TOKYO_D02_SKY = {violet: 2.6, glowCool: 3.2, glowWarm: 3.6} as const;

/**
 * The calm line. The centre third of the frame is where the text or the camera of whoever uses the background
 * goes: seen from the resting camera (`eye`), a point is above that third when it rises more than `slope` metres
 * per metre of ground distance. Under the line this look adds no warning light and no bright window.
 */
export const TOKYO_D02_CALM = {eye: [1.3, 5, 19], slope: 0.27} as const;

export const tokyoD02AboveCalm = (point: Vec3) => {
  const {eye, slope} = TOKYO_D02_CALM;
  return point[1] - eye[1] > slope * Math.hypot(point[0] - eye[0], point[2] - eye[2]);
};

/** Rings of the central tower from the bottom up; the fourth and the fifth sit over the two rings of the model. */
export const TOKYO_D02_RINGS = [
  {y: 42, radius: 5.6, tube: 0.42},
  {y: 46.6, radius: 5.2, tube: 0.41},
  {y: 51.2, radius: 4.8, tube: 0.4},
  {y: 55.85, radius: 4.2, tube: 0.38},
  {y: 63.25, radius: 2.95, tube: 0.34},
  {y: 69.5, radius: 1.5, tube: 0.24},
] as const;
export type TokyoD02Ring = (typeof TOKYO_D02_RINGS)[number];

/**
 * A pulse climbs the stack `turns` times per loop: each ring lights `step` of a cycle after the one below it,
 * from `floor` up to `floor + swing`; `tokyoD02RingLevel` caps it under the bloom threshold.
 */
export const TOKYO_D02_RING_PULSE = {turns: 2, step: 1 / 6, lead: 1 / 3, floor: 0.7, swing: 1.2, power: 2} as const;

export const tokyoD02RingGain = (phase: number, index: number) => {
  const {turns, step, lead, floor, swing, power} = TOKYO_D02_RING_PULSE;
  return floor + swing * Math.max(0, Math.sin(turns * phase + (lead - index * step) * TAU)) ** power;
};

/**
 * The bloom of the scene (UnrealBloomPass in scene.ts, threshold 1 with a 0.01 soft edge) passes a whole texel
 * once its linear luminance (three's Rec. 709 weights) crosses the threshold, not the excess. A ring is one flat
 * colour, so a pulse that crossed it lit the ring's halo in one frame and put it out in one frame (a dry blink
 * every 60 frames, one ring after the other). The pulse is capped at `luma` of the threshold: below the cap the
 * ring is unchanged, and no ring ever blooms, so nothing on the tower lights or goes out at once.
 */
export const TOKYO_D02_RING_CEILING = {luma: 0.95, weights: [0.2126, 0.7152, 0.0722]} as const;

/** The highest gain a ring of this linear colour may take; a black ring (luminance 0) gets the top of the pulse, as luma / 0 is Infinity. */
export const tokyoD02RingCeiling = (color: Rgb) => {
  const {luma, weights} = TOKYO_D02_RING_CEILING;
  const light = weights[0] * color[0] + weights[1] * color[1] + weights[2] * color[2];
  const top = TOKYO_D02_RING_PULSE.floor + TOKYO_D02_RING_PULSE.swing;
  return Math.min(top, luma / light);
};

export const tokyoD02RingLevel = (phase: number, index: number, ceiling: number) => Math.min(tokyoD02RingGain(phase, index), ceiling);

/**
 * Four spokes hold every ring: dark arms from the wall of the tower (or from the mast, over the crown) to the
 * centre line of the tube, each with a strip of light under it, so the ring reads as held from below and from afar.
 */
export const TOKYO_D02_SPOKE = {thick: 0.5, bite: 0.1, strip: 0.2, stripGain: 0.5} as const;

/** Half width (x) and half depth (z) of what the tower offers a spoke at a height: body, crown or mast. */
export const tokyoD02RingSupport = (y: number): readonly [number, number] => {
  if (y < TOKYO_TOWER.bodyTop) return [TOKYO_TOWER.bodyHalf, TOKYO_TOWER.bodyFront - TOKYO_TOWER.z];
  if (y < TOKYO_TOWER.crownTop) return [TOKYO_TOWER.crownHalf, TOKYO_TOWER.crownFront - TOKYO_TOWER.z];
  return [0, 0];
};

export type TokyoD02Spoke = {arm: TokyoBar; strip: TokyoBar};

export const tokyoD02RingSpokes = (ring: {y: number; radius: number}): TokyoD02Spoke[] => {
  const {thick, bite, strip} = TOKYO_D02_SPOKE;
  const [halfX, halfZ] = tokyoD02RingSupport(ring.y);
  const under = ring.y - thick / 2 - strip / 2;
  return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dz]) => {
    const inner = (dx === 0 ? halfZ : halfX) - bite;
    const length = ring.radius - inner;
    const reach = (inner + ring.radius) / 2;
    const x = TOKYO_TOWER.x + dx * reach;
    const z = TOKYO_TOWER.z + dz * reach;
    return {
      arm: {position: [x, ring.y, z], size: [dx === 0 ? thick : length, thick, dz === 0 ? thick : length]},
      strip: {position: [x, under, z], size: [dx === 0 ? strip : length, strip, dz === 0 ? strip : length]},
    };
  });
};

/**
 * Light of the central tower: three columns of panes on the body (most lit above the calm line, few and dim
 * under it), vertical fins on the crown (bars across it read as a ladder) and the lamp on the crown, under the mast.
 */
export const TOKYO_D02_TOWER_LIGHT = {
  paneFrom: 8, paneStep: 1.5, panePitch: 1.55, paneSize: [1.25, 0.9], paneProud: 0.15,
  lit: 0.82, gain: 0.85, calmLit: 0.3, calmGain: 0.15, white: 0.6,
  fins: 3, finPitch: 1.1, finWidth: 0.36, finFoot: 1.2, finHead: 0.5, finProud: 0.12, finGain: 1,
  lampY: 67.6, lampRadius: 0.7, lampGain: 2.6,
} as const;

export type TokyoD02TowerPane = TokyoBar & {part: 'pane' | 'fin'; tone: 'white' | 'cool'; gain: number};

export const tokyoD02TowerPanes = (): TokyoD02TowerPane[] => {
  const light = TOKYO_D02_TOWER_LIGHT;
  const panes: TokyoD02TowerPane[] = [];
  for (let y = light.paneFrom; y < TOKYO_TOWER.bodyTop - 0.6; y += light.paneStep) {
    const floor = Math.round(y * 2);
    for (let column = -1; column <= 1; column++) {
      const position: Vec3 = [TOKYO_TOWER.x + column * light.panePitch, y, TOKYO_TOWER.bodyFront + light.paneProud];
      const bright = tokyoD02AboveCalm(position);
      if (tokyoShare(floor, column, 5) >= (bright ? light.lit : light.calmLit)) continue;
      panes.push({
        part: 'pane', position, size: [light.paneSize[0], light.paneSize[1], 0.05],
        tone: tokyoShare(floor, column, 9) < light.white ? 'white' : 'cool', gain: bright ? light.gain : light.calmGain,
      });
    }
  }
  const foot = TOKYO_TOWER.bodyTop + light.finFoot;
  const head = TOKYO_TOWER.crownTop - light.finHead;
  for (let fin = 0; fin < light.fins; fin++) {
    panes.push({
      part: 'fin', position: [TOKYO_TOWER.x + (fin - (light.fins - 1) / 2) * light.finPitch, (foot + head) / 2, TOKYO_TOWER.crownFront + light.finProud],
      size: [light.finWidth, head - foot, 0.05], tone: 'white', gain: light.finGain,
    });
  }
  return panes;
};

/**
 * The beam of the lamp: two opposite arms, each a vertical and a flat quad that widen from `nearHalf` to
 * `farHalf` over `length`, turning `turns` times per loop in the horizontal plane of the lamp. `offset` puts the
 * strong arm to the right and a little towards the camera at a quarter of the loop.
 */
export const TOKYO_D02_BEAM = {
  turns: 1, offset: -1.04, length: 70, nearHalf: 0.7, farHalf: 6.5, alongPower: 1.4, acrossPower: 1.5, weakArm: 0.55, alpha: 0.5, tint: 0.8,
} as const;

export const tokyoD02BeamAngle = (phase: number) => TOKYO_D02_BEAM.turns * phase + TOKYO_D02_BEAM.offset;

/** A point of the beam (metres from the lamp) turned about the vertical axis of the lamp. */
export const tokyoD02BeamTurn = (point: Vec3, phase: number): Vec3 => {
  const angle = tokyoD02BeamAngle(phase);
  return [point[0] * Math.cos(angle) - point[2] * Math.sin(angle), point[1], point[0] * Math.sin(angle) + point[2] * Math.cos(angle)];
};

/** How opaque the beam is `along` metres down an arm (negative: the weak arm) and `off` metres from its axis. */
export const tokyoD02BeamAlpha = (along: number, off: number) => {
  const beam = TOKYO_D02_BEAM;
  const reach = Math.abs(along) / beam.length;
  const across = Math.max(0, 1 - off / (beam.nearHalf + (beam.farHalf - beam.nearHalf) * reach));
  const fade = Math.max(0, 1 - reach) ** beam.alongPower * (along < 0 ? beam.weakArm : 1);
  return beam.alpha * fade * across ** beam.acrossPower;
};

/** The four quads of the beam, lamp at the origin: 16 corners (x, y, z) and the triangles over them. */
export const tokyoD02BeamQuads = (): {positions: number[]; index: number[]} => {
  const beam = TOKYO_D02_BEAM;
  const positions: number[] = [];
  const index: number[] = [];
  for (const arm of [1, -1]) {
    for (const flat of [false, true]) {
      const start = positions.length / 3;
      for (const [far, side] of [[0, -1], [0, 1], [1, -1], [1, 1]] as const) {
        const half = (far === 1 ? beam.farHalf : beam.nearHalf) * side;
        positions.push(arm * far * beam.length, flat ? 0 : half, flat ? half : 0);
      }
      index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }
  }
  return {positions, index};
};

/**
 * Megatowers behind the skyline: `front` is the face towards the camera, the plan is square. The middle one
 * stands behind the slit of sky that reaches the street inside the calm third and closes it.
 */
export const TOKYO_D02_MEGATOWERS = [
  {x: -29, front: -285, width: 14, height: 148},
  {x: 11, front: -325, width: 17, height: 125},
  {x: 22, front: -300, width: 16, height: 178},
] as const;
export type TokyoD02Megatower = {x: number; front: number; width: number; height: number};

/**
 * A megatower is a lower block, a narrower block from `stepAt` of its height up and a mast with a warning light.
 * Its body is the haze colour times `shade` (darker than the hazed central tower) and its windows are dimmer
 * than the panes of the central tower; none is lit under the calm line.
 */
export const TOKYO_D02_MEGATOWER = {
  shade: 0.55, stepAt: 0.74, stepWidth: 0.62, mastHeight: 14, mastWidth: 1.2, lightProud: 0.2,
  pitch: [2.8, 3.8], pane: [2, 2.3], side: 1, head: 2.5, proud: 0.3, lit: 0.66, gainLow: 0.12, gainHigh: 0.28, tones: [0.5, 0.8],
} as const;

export type TokyoD02MegatowerWindow = TokyoBar & {tone: 0 | 1 | 2; gain: number};
export type TokyoD02MegatowerParts = {blocks: [TokyoBar, TokyoBar]; mast: TokyoBar; light: Vec3; windows: TokyoD02MegatowerWindow[]};

export const tokyoD02MegatowerParts = (tower: TokyoD02Megatower, index: number): TokyoD02MegatowerParts => {
  const mega = TOKYO_D02_MEGATOWER;
  const axis = tower.front - tower.width / 2;
  const step = tower.height * mega.stepAt;
  const narrow = tower.width * mega.stepWidth;
  const blocks: [TokyoBar, TokyoBar] = [
    {position: [tower.x, step / 2, axis], size: [tower.width, step, tower.width]},
    {position: [tower.x, (step + tower.height) / 2, axis], size: [narrow, tower.height - step, narrow]},
  ];
  const windows: TokyoD02MegatowerWindow[] = [];
  blocks.forEach((block, part) => {
    const seed = 100 + index * 2 + part;
    const bottom = block.position[1] - block.size[1] / 2;
    const face = block.position[2] + block.size[2] / 2 + mega.proud;
    const columns = Math.max(1, Math.floor((block.size[0] - 2 * mega.side) / mega.pitch[0]));
    const rows = Math.floor((block.size[1] - mega.head) / mega.pitch[1]);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const position: Vec3 = [tower.x + (column - (columns - 1) / 2) * mega.pitch[0], bottom + (row + 0.5) * mega.pitch[1], face];
        if (!tokyoD02AboveCalm(position)) continue;
        if (tokyoShare(seed, row, column) >= mega.lit) continue;
        const pick = tokyoShare(seed, row * 31 + 5, column * 17 + 3);
        windows.push({
          position, size: [mega.pane[0], mega.pane[1], 0.05],
          tone: pick < mega.tones[0] ? 2 : pick < mega.tones[1] ? 1 : 0,
          gain: mega.gainLow + (mega.gainHigh - mega.gainLow) * tokyoShare(seed, column, row + 97),
        });
      }
    }
  });
  const top = tower.height + mega.mastHeight;
  return {
    blocks, windows,
    mast: {position: [tower.x, tower.height + mega.mastHeight / 2, axis], size: [mega.mastWidth, mega.mastHeight, mega.mastWidth]},
    light: [tower.x, top, axis + mega.mastWidth / 2 + mega.lightProud],
  };
};

/** Warning lights: the look of the points, and which distant towers carry one. */
export const TOKYO_D02_BEACON = {size: 6, gain: 2.6} as const;

/** The mast and the light of a distant tower, or nothing when the light would fall under the calm line. */
export const tokyoD02SkylineBeacon = (box: TokyoBox): {light: Vec3; mast: TokyoBar} | null => {
  const beacon = tokyoBeaconMast(box);
  return tokyoD02AboveCalm(beacon.light) ? beacon : null;
};

/**
 * Air traffic: three straight lanes above the roofs, behind the distant towers and in front of the megatowers.
 * `turns` is whole laps per loop and its sign is the direction (+x or -x); the vehicles of a lane are evenly
 * spaced, the whole lane shifted by `lead` of one gap.
 */
export const TOKYO_D02_LANES = [
  {y: 104, z: -235, turns: 1, vehicles: 10, lead: 0},
  {y: 118, z: -250, turns: -2, vehicles: 10, lead: 0.35},
  {y: 134, z: -265, turns: 1, vehicles: 10, lead: 0.7},
] as const;
export type TokyoD02Lane = {y: number; z: number; turns: number; vehicles: number; lead: number};

/**
 * A lap runs from x `-half` to `+half` and wraps behind the street buildings. Every vehicle is a cold head
 * light and a red tail light `tail` metres behind it; sizes in px.
 */
export const TOKYO_D02_TRAFFIC = {half: 80, tail: 2.6, headSize: 5, headGain: 1.6, rearSize: 3.5, rearGain: 1.8} as const;

/** Where each vehicle of a lane starts, as a share of the lap. */
export const tokyoD02LaneSlots = (lane: Pick<TokyoD02Lane, 'vehicles' | 'lead'>) =>
  Array.from({length: lane.vehicles}, (_, vehicle) => (vehicle + lane.lead) / lane.vehicles);

/** Where a light of a vehicle is at a phase: `rear` 0 is the head light, 1 the tail light. */
export const tokyoD02VehiclePlace = (lane: Pick<TokyoD02Lane, 'y' | 'z' | 'turns'>, slot: number, phase: number, rear: 0 | 1): Vec3 => {
  const {half, tail} = TOKYO_D02_TRAFFIC;
  const lap = (lane.turns * phase) / TAU + slot - Math.sign(lane.turns) * rear * (tail / (2 * half));
  return [-half + 2 * half * (lap - Math.floor(lap)), lane.y, lane.z];
};

const g = tokyoGlsl;
const PULSE = TOKYO_D02_RING_PULSE;
export const TOKYO_D02_RING_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uPhase; uniform float uIndex; uniform float uCeiling;
  void main() {
    float pulse = pow(max(0.0, sin(${g(PULSE.turns)} * uPhase + (${g(PULSE.lead)} - uIndex * ${g(PULSE.step)}) * 6.28318530718)), ${g(PULSE.power)});
    gl_FragColor = vec4(uColor * min(${g(PULSE.floor)} + ${g(PULSE.swing)} * pulse, uCeiling), 1.0);
  }
`;

const BEAM = TOKYO_D02_BEAM;
export const TOKYO_D02_BEAM_VERTEX = /* glsl */ `
  uniform float uPhase;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    float a = ${g(BEAM.turns)} * uPhase + ${g(BEAM.offset)};
    vec3 turned = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(turned, 1.0);
  }
`;
// Read from the local position: a tapering quad interpolates a uv with a ridge along its diagonal.
export const TOKYO_D02_BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vLocal;
  void main() {
    float reach = abs(vLocal.x) / ${g(BEAM.length)};
    float across = max(0.0, 1.0 - length(vLocal.yz) / mix(${g(BEAM.nearHalf)}, ${g(BEAM.farHalf)}, reach));
    float fade = pow(max(0.0, 1.0 - reach), ${g(BEAM.alongPower)}) * (vLocal.x < 0.0 ? ${g(BEAM.weakArm)} : 1.0);
    gl_FragColor = vec4(uColor, ${g(BEAM.alpha)} * fade * pow(across, ${g(BEAM.acrossPower)}));
  }
`;

// route = (height, depth, laps per loop); slot = (share of the lap, 0 head / 1 tail).
const TRAFFIC = TOKYO_D02_TRAFFIC;
export const TOKYO_D02_TRAFFIC_VERTEX = /* glsl */ `
  attribute vec3 route; attribute vec2 slot;
  uniform float uPhase; uniform vec3 uHead; uniform vec3 uRear;
  varying vec3 vColor;
  void main() {
    float lap = route.z * uPhase / 6.28318530718 + slot.x - sign(route.z) * slot.y * ${g(TRAFFIC.tail / (2 * TRAFFIC.half))};
    vec3 place = vec3(${g(-TRAFFIC.half)} + ${g(2 * TRAFFIC.half)} * fract(lap), route.x, route.y);
    vColor = mix(uHead, uRear, slot.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
    gl_PointSize = mix(${g(TRAFFIC.headSize)}, ${g(TRAFFIC.rearSize)}, slot.y);
  }
`;
const TRAFFIC_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vColor, alpha);
  }
`;
const PLAIN_VERTEX = /* glsl */ `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const createTokyoDirectionD02 = ({scene, city, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d02';
  const cool = linearRole(palette.colors[0]);
  const warm = linearRole(palette.colors[2]);
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const violet = linearRole(tokyoRoleColor(palette, TOKYO_SKY_VIOLET));
  const haze = linearRole(palette.fog);
  const windows = palette.windows.map(linearRole);
  const phase = {value: 0};
  const scaled = (rgb: Rgb, gain: number): Rgb => [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
  const vector = (rgb: Rgb, gain = 1) => new THREE.Vector3(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);

  const dome = createTokyoSkyDome({
    phase, cobalt: scaled(violet, TOKYO_D02_SKY.violet), glowCool: scaled(cool, TOKYO_D02_SKY.glowCool), glowWarm: scaled(warm, TOKYO_D02_SKY.glowWarm),
  });
  group.add(dome.mesh);

  const glow: TokyoGlowBar[] = [];
  const dark: TokyoBar[] = [];

  // Megatowers first: they stand behind everything else this look draws.
  const beacons: number[] = [TOKYO_TOWER.x, TOKYO_TOWER.tip, TOKYO_TOWER.z];
  const seeds: number[] = [0.6];
  TOKYO_D02_MEGATOWERS.forEach((tower, index) => {
    const parts = tokyoD02MegatowerParts(tower, index);
    for (const body of [...parts.blocks, parts.mast]) glow.push({...body, color: haze, gain: TOKYO_D02_MEGATOWER.shade});
    for (const pane of parts.windows) glow.push({position: pane.position, size: pane.size, color: windows[pane.tone]!, gain: pane.gain});
    beacons.push(parts.light[0], parts.light[1], parts.light[2]);
    seeds.push(tokyoShare(200 + index, 41, 9));
  });

  // Central tower: panes and fins as plain boxes, the stack of rings on its spokes, the lamp and its beam.
  for (const pane of tokyoD02TowerPanes()) glow.push({position: pane.position, size: pane.size, color: pane.tone === 'white' ? white : cool, gain: pane.gain});
  const ringCeiling = tokyoD02RingCeiling(cool);
  TOKYO_D02_RINGS.forEach((ring, index) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(ring.radius, ring.tube, 8, 64), new THREE.ShaderMaterial({
      uniforms: {uColor: {value: vector(cool)}, uPhase: phase, uIndex: {value: index}, uCeiling: {value: ringCeiling}},
      vertexShader: PLAIN_VERTEX, fragmentShader: TOKYO_D02_RING_FRAGMENT, fog: false,
    }));
    mesh.position.set(TOKYO_TOWER.x, ring.y, TOKYO_TOWER.z); mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
    for (const spoke of tokyoD02RingSpokes(ring)) {
      dark.push(spoke.arm);
      glow.push({...spoke.strip, color: cool, gain: TOKYO_D02_SPOKE.stripGain});
    }
  });
  const light = TOKYO_D02_TOWER_LIGHT;
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(light.lampRadius, 16, 12),
    new THREE.MeshBasicMaterial({color: new THREE.Color().setRGB(white[0] * light.lampGain, white[1] * light.lampGain, white[2] * light.lampGain, THREE.LinearSRGBColorSpace), fog: false}),
  );
  lamp.position.set(TOKYO_TOWER.x, light.lampY, TOKYO_TOWER.z);
  group.add(lamp);
  const quads = tokyoD02BeamQuads();
  const beamGeometry = new THREE.BufferGeometry();
  beamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(quads.positions, 3));
  beamGeometry.setIndex(quads.index);
  const beam = new THREE.Mesh(beamGeometry, new THREE.ShaderMaterial({
    uniforms: {uColor: {value: vector(white, TOKYO_D02_BEAM.tint)}, uPhase: phase},
    vertexShader: TOKYO_D02_BEAM_VERTEX, fragmentShader: TOKYO_D02_BEAM_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  beam.position.set(TOKYO_TOWER.x, light.lampY, TOKYO_TOWER.z); beam.frustumCulled = false;
  group.add(beam);

  // Distant towers: the shared window grid, and a red light on a mast where it stays above the calm line.
  const skyline = tokyoSkylineBoxes(readTokyoConcreteCorners(city));
  if (skyline.length !== TOKYO_SKYLINE.count) {
    throw new Error(`Tokyo look d02 expected ${TOKYO_SKYLINE.count} distant towers in the city model and found ${skyline.length}. Run npm run build:tokyo.`);
  }
  skyline.forEach((box, index) => {
    for (const pane of tokyoSkylineWindows(box, index)) glow.push({position: pane.position, size: pane.size, color: windows[pane.tone]!, gain: pane.gain});
    const beacon = tokyoD02SkylineBeacon(box);
    if (!beacon) return;
    dark.push(beacon.mast);
    beacons.push(beacon.light[0], beacon.light[1], beacon.light[2]);
    seeds.push(tokyoShare(index, 41, 9));
  });

  group.add(createTokyoGlowBars(glow), createTokyoDarkBars(dark));
  group.add(createTokyoBeacons({
    positions: beacons, seeds, color: linearRole(tokyoRoleColor(palette, TOKYO_BEACON)), gain: TOKYO_D02_BEACON.gain, size: TOKYO_D02_BEACON.size, phase,
  }));

  // Air traffic: two points per vehicle, placed by the vertex shader; the depth test hides them behind the towers.
  const routes: number[] = [];
  const slots: number[] = [];
  for (const lane of TOKYO_D02_LANES) {
    for (const slot of tokyoD02LaneSlots(lane)) {
      for (const rear of [0, 1]) { routes.push(lane.y, lane.z, lane.turns); slots.push(slot, rear); }
    }
  }
  const trafficGeometry = new THREE.BufferGeometry();
  trafficGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((slots.length / 2) * 3), 3));
  trafficGeometry.setAttribute('route', new THREE.Float32BufferAttribute(routes, 3));
  trafficGeometry.setAttribute('slot', new THREE.Float32BufferAttribute(slots, 2));
  const traffic = new THREE.Points(trafficGeometry, new THREE.ShaderMaterial({
    uniforms: {
      uPhase: phase, uHead: {value: vector(white, TOKYO_D02_TRAFFIC.headGain)},
      uRear: {value: vector(linearRole(tokyoRoleColor(palette, TOKYO_BEACON)), TOKYO_D02_TRAFFIC.rearGain)},
    },
    vertexShader: TOKYO_D02_TRAFFIC_VERTEX, fragmentShader: TRAFFIC_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  traffic.frustumCulled = false;
  group.add(traffic);

  scene.add(group);
  return {
    draw(frame) {
      phase.value = frame.phase;
      dome.draw(camera, frame.backgroundColor);
    },
    dispose() {
      disposeTokyoLook(scene, group);
    },
  };
};
