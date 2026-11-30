// What the Tokyo looks share (`direction` d01, d02, d03): the sky dome, the distant towers read from the city
// model with their window grid and their warning lights on masts, and the plain boxes that glow. The numbers
// live in pure functions with exported constants; the GLSL is built from the same constants. Every motion is a
// whole number of cycles of `phase`, and nothing here reads the clock or `Math.random()`.
import * as THREE from 'three';
import type {Rgb} from '../palette';

export type Vec3 = readonly [number, number, number];
export type TokyoBox = {min: Vec3; max: Vec3};
/** A plain box in metres, world space: centre and full size. */
export type TokyoBar = {position: Vec3; size: Vec3};
/** A box that glows with one colour (linear), times a gain; drawn without the haze. */
export type TokyoGlowBar = TokyoBar & {color: Rgb; gain: number};

const TAU = Math.PI * 2;
/** A number as a GLSL float literal. */
export const tokyoGlsl = (value: number) => (Number.isInteger(value) ? `${value}.0` : `${value}`);
const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A fixed pseudo-random share in [0, 1) from three integers: no clock and no `Math.random()`. */
export const tokyoShare = (a: number, b: number, c: number) => {
  let h = (Math.imul(a + 11, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 3, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Central tower (generator `hero_tower`): body 5.2 x 55 x 5.4 at x -2, z -110; glass crown up to 66.5; mast tip. */
export const TOKYO_TOWER = {
  x: -2, z: -110, bodyFront: -107.3, bodyHalf: 2.6, bodyTop: 55, crownFront: -107.95, crownHalf: 1.9, crownTop: 66.5,
  rings: [{y: 55.85, radius: 4.2, tube: 0.16}, {y: 63.25, radius: 2.95, tube: 0.14}], tip: 75.15,
} as const;

/** The 39 distant towers: boxes of 24 vertices in the concrete batches, behind the street and taller than a roof box. */
export const TOKYO_SKYLINE = {behindZ: -135, minHeight: 10, count: 39} as const;

export const tokyoSkylineBoxes = (positions: ArrayLike<number>): TokyoBox[] => {
  const boxes: TokyoBox[] = [];
  for (let vertex = 0; vertex + 24 <= positions.length / 3; vertex += 24) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = vertex * 3; i < (vertex + 24) * 3; i++) {
      min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
      max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
    }
    if (max[2]! < TOKYO_SKYLINE.behindZ && max[1]! - min[1]! > TOKYO_SKYLINE.minHeight) {
      boxes.push({min: [min[0]!, min[1]!, min[2]!], max: [max[0]!, max[1]!, max[2]!]});
    }
  }
  return boxes;
};

/**
 * Lit windows of a distant tower: a grid on the face towards the camera, `lit` of the cells on, each with one
 * of the three window tones. The haze would leave under 3% of a window at this distance, so the grid is drawn
 * without it and dimmed by hand instead: `fade` at the first row of towers, falling by e every `fadeLength` m.
 */
export const TOKYO_SKYLINE_WINDOWS = {
  pitch: [1.9, 3], size: [1.15, 1.5], foot: 3, head: 4, side: 1, proud: 0.2, lit: 0.6, tones: [0.5, 0.8], fade: 0.45, fadeLength: 90, dim: 0.4,
} as const;

export type TokyoSkylineWindow = TokyoBar & {tone: 0 | 1 | 2; gain: number};

export const tokyoSkylineWindows = (box: TokyoBox, index: number): TokyoSkylineWindow[] => {
  const grid = TOKYO_SKYLINE_WINDOWS;
  const width = box.max[0] - box.min[0];
  const columns = Math.max(2, Math.floor((width - grid.side) / grid.pitch[0]));
  const rows = Math.floor((box.max[1] - box.min[1] - grid.head) / grid.pitch[1]);
  const left = box.min[0] + (width - (columns - 1) * grid.pitch[0]) / 2;
  const fade = grid.fade * Math.exp((box.max[2] - TOKYO_SKYLINE.behindZ) / grid.fadeLength);
  const windows: TokyoSkylineWindow[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (tokyoShare(index, row, column) >= grid.lit) continue;
      const pick = tokyoShare(index, row * 31 + 5, column * 17 + 3);
      windows.push({
        position: [left + column * grid.pitch[0], box.min[1] + grid.foot + row * grid.pitch[1], box.max[2] + grid.proud],
        size: [grid.size[0], grid.size[1], 0.05],
        tone: pick < grid.tones[0] ? 2 : pick < grid.tones[1] ? 1 : 0,
        gain: fade * (1 - grid.dim + grid.dim * tokyoShare(index, column, row + 97)),
      });
    }
  }
  return windows;
};

/**
 * Warning light of a distant tower, on a mast: the mast stands against the face towards the camera (its back
 * touches the wall and its foot grips the wall below the roof line, so nothing floats), and the light sits on
 * its top, over the roof box that would hide it.
 */
export const TOKYO_BEACON_MAST = {height: 4, grip: 2, width: 0.3, proud: 0.05} as const;

export const tokyoBeaconMast = (box: TokyoBox): {light: Vec3; mast: TokyoBar} => {
  const {height, grip, width, proud} = TOKYO_BEACON_MAST;
  const x = (box.min[0] + box.max[0]) / 2;
  return {
    light: [x, box.max[1] + height, box.max[2] + width + proud],
    mast: {position: [x, box.max[1] + (height - grip) / 2, box.max[2] + width / 2], size: [width, height + grip, width]},
  };
};

/** Warning lights pulse `turns` times per loop, each on its own beat (`seed` in turns), and never go fully off. */
export const TOKYO_BEACON_PULSE = {turns: 6, floor: 0.3, power: 6} as const;

export const tokyoBeaconPulse = (phase: number, seed: number) => {
  const {turns, floor, power} = TOKYO_BEACON_PULSE;
  return floor + (1 - floor) * Math.max(0, Math.sin(turns * phase + seed * TAU)) ** power;
};

/**
 * Night sky of a lit city: cobalt near the roofs up to the background colour (lifted by a little cobalt)
 * overhead, a city glow that is warm at the horizon and cooler above it, and low clouds lit from below that
 * drift on a closed circle. `ceiling` keeps the sky under the bloom threshold: it is a field, not a light.
 */
export const TOKYO_SKY = {
  horizon: 0.36, zenithLift: 0.16, gradient: [0.02, 0.5], glow: 0.09, glowFall: 0.16, coolAbove: 0.22, ceiling: 0.9,
  cloud: {low: 0.4, high: 0.74, scale: 7, pinch: 0.12, drift: 0.3, turns: 1, shade: 0.55, tint: 0.45, base: 0.012, lit: 0.05, fall: 0.28, glowKeep: 0.6, cover: 0.85},
} as const;

export type TokyoSkyInput = {
  /** Sine of the elevation of the view ray (0 at the horizon, 1 overhead). */
  elevation: number;
  /** Cloud amount at this ray, 0 to 1 (the noise itself lives in the shader). */
  cloud: number;
  zenith: Rgb; cobalt: Rgb; glowCool: Rgb; glowWarm: Rgb;
};

export const tokyoSkyColor = ({elevation, cloud, zenith, cobalt, glowCool, glowWarm}: TokyoSkyInput): Rgb => {
  const sky = TOKYO_SKY;
  const e = Math.max(elevation, 0);
  const rise = smooth(sky.gradient[0], sky.gradient[1], e);
  const glowColor = mix3(glowWarm, glowCool, smooth(0, sky.coolAbove, e));
  const glow = sky.glow * Math.exp(-e / sky.glowFall);
  const under = mix3(glowWarm, glowCool, sky.cloud.tint);
  const lit = sky.cloud.base + sky.cloud.lit * Math.exp(-e / sky.cloud.fall);
  const cover = cloud * sky.cloud.cover;
  const channel = (i: 0 | 1 | 2) => {
    const clear = cobalt[i] * sky.horizon * (1 - rise) + (zenith[i] + cobalt[i] * sky.zenithLift) * rise;
    const open = clear + glowColor[i] * glow;
    const clouded = clear * sky.cloud.shade + under[i] * lit + glowColor[i] * glow * sky.cloud.glowKeep;
    return Math.min(open + (clouded - open) * cover, sky.ceiling);
  };
  return [channel(0), channel(1), channel(2)];
};

/** Where the cloud field sits at a phase: a closed circle, so the loop closes in place and in speed. */
export const tokyoSkyDrift = (phase: number): readonly [number, number] => {
  const {drift, turns} = TOKYO_SKY.cloud;
  return [drift * Math.cos(turns * phase), drift * Math.sin(turns * phase)];
};

const g = tokyoGlsl;
export const TOKYO_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith; uniform vec3 uCobalt; uniform vec3 uGlowCool; uniform vec3 uGlowWarm; uniform float uPhase;
  varying vec3 vDir;
  float tokyoSkyHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float tokyoSkyNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(tokyoSkyHash(i), tokyoSkyHash(i + vec2(1.0, 0.0)), f.x), mix(tokyoSkyHash(i + vec2(0.0, 1.0)), tokyoSkyHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float tokyoSkyFbm(vec2 p) {
    float amplitude = 0.5; float sum = 0.0;
    for (int octave = 0; octave < 5; octave++) { sum += amplitude * tokyoSkyNoise(p); p = p * 2.03 + vec2(17.3, 9.1); amplitude *= 0.5; }
    return sum;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float e = max(dir.y, 0.0);
    vec3 clear = mix(uCobalt * ${g(TOKYO_SKY.horizon)}, uZenith + uCobalt * ${g(TOKYO_SKY.zenithLift)}, smoothstep(${g(TOKYO_SKY.gradient[0])}, ${g(TOKYO_SKY.gradient[1])}, e));
    vec3 glow = mix(uGlowWarm, uGlowCool, smoothstep(0.0, ${g(TOKYO_SKY.coolAbove)}, e)) * ${g(TOKYO_SKY.glow)} * exp(-e / ${g(TOKYO_SKY.glowFall)});
    vec2 drift = ${g(TOKYO_SKY.cloud.drift)} * vec2(cos(${g(TOKYO_SKY.cloud.turns)} * uPhase), sin(${g(TOKYO_SKY.cloud.turns)} * uPhase));
    float cloud = smoothstep(${g(TOKYO_SKY.cloud.low)}, ${g(TOKYO_SKY.cloud.high)}, tokyoSkyFbm(dir.xz / (e + ${g(TOKYO_SKY.cloud.pinch)}) * ${g(TOKYO_SKY.cloud.scale)} + drift));
    vec3 clouded = clear * ${g(TOKYO_SKY.cloud.shade)} + mix(uGlowWarm, uGlowCool, ${g(TOKYO_SKY.cloud.tint)}) * (${g(TOKYO_SKY.cloud.base)} + ${g(TOKYO_SKY.cloud.lit)} * exp(-e / ${g(TOKYO_SKY.cloud.fall)})) + glow * ${g(TOKYO_SKY.cloud.glowKeep)};
    vec3 color = mix(clear + glow, clouded, cloud * ${g(TOKYO_SKY.cloud.cover)});
    gl_FragColor = vec4(min(color, vec3(${g(TOKYO_SKY.ceiling)})), 1.0);
  }
`;

export const TOKYO_BEACON_VERTEX = /* glsl */ `
  attribute float seed; uniform float uPhase; uniform float uSize; varying float vPulse;
  void main() {
    vPulse = ${g(TOKYO_BEACON_PULSE.floor)} + ${g(1 - TOKYO_BEACON_PULSE.floor)} * pow(max(0.0, sin(${g(TOKYO_BEACON_PULSE.turns)} * uPhase + seed * 6.28318530718)), ${g(TOKYO_BEACON_PULSE.power)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize;
  }
`;
const BEACON_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; varying float vPulse;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(uColor * vPulse, alpha);
  }
`;

const vector = (rgb: Rgb) => new THREE.Vector3(rgb[0], rgb[1], rgb[2]);

/** The sky dome: a sphere around the camera, drawn first and behind everything; the haze does not touch it. */
export const createTokyoSkyDome = ({phase, cobalt, glowCool, glowWarm}: {phase: {value: number}; cobalt: Rgb; glowCool: Rgb; glowWarm: Rgb}) => {
  const zenith = new THREE.Color();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    uniforms: {uZenith: {value: zenith}, uCobalt: {value: vector(cobalt)}, uGlowCool: {value: vector(glowCool)}, uGlowWarm: {value: vector(glowWarm)}, uPhase: phase},
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: TOKYO_SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  mesh.renderOrder = -1000; mesh.frustumCulled = false;
  return {
    mesh,
    draw(camera: THREE.Camera, backgroundColor: string) {
      zenith.set(backgroundColor);
      mesh.position.copy(camera.position);
    },
  };
};

/** The corners of the concrete boxes of the city model, in world space, for `tokyoSkylineBoxes`. */
export const readTokyoConcreteCorners = (city: THREE.Object3D): number[] => {
  city.updateMatrixWorld(true);
  const corners: number[] = [];
  const corner = new THREE.Vector3();
  city.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.Material)) return;
    if (object.material.name !== 'concrete' && object.material.name !== 'concrete_dark') return;
    const position = (object.geometry as THREE.BufferGeometry).getAttribute('position');
    for (let vertex = 0; vertex < position.count; vertex++) {
      corner.fromBufferAttribute(position, vertex).applyMatrix4(object.matrixWorld);
      corners.push(corner.x, corner.y, corner.z);
    }
  });
  return corners;
};

const place = (mesh: THREE.InstancedMesh, index: number, bar: TokyoBar, matrix: THREE.Matrix4) => {
  matrix.makeScale(bar.size[0], bar.size[1], bar.size[2]).setPosition(bar.position[0], bar.position[1], bar.position[2]);
  mesh.setMatrixAt(index, matrix);
};

/** Everything that glows as a plain box, in one instanced mesh without the haze. */
export const createTokyoGlowBars = (bars: readonly TokyoGlowBar[]) => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({fog: false}), bars.length);
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  bars.forEach((bar, index) => {
    place(mesh, index, bar, matrix);
    mesh.setColorAt(index, tint.setRGB(bar.color[0] * bar.gain, bar.color[1] * bar.gain, bar.color[2] * bar.gain, THREE.LinearSRGBColorSpace));
  });
  mesh.frustumCulled = false;
  return mesh;
};

/** Dark boxes that take the street light and the haze: housings, rails, arms and masts. */
export const createTokyoDarkBars = (bars: readonly TokyoBar[]) => {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({color: new THREE.Color().setRGB(0.02, 0.024, 0.03, THREE.LinearSRGBColorSpace), roughness: 0.7, metalness: 0.3}),
    bars.length,
  );
  const matrix = new THREE.Matrix4();
  bars.forEach((bar, index) => place(mesh, index, bar, matrix));
  mesh.frustumCulled = false;
  return mesh;
};

/** Warning lights as points with a soft edge and plain alpha (no additive blending). */
export const createTokyoBeacons = ({positions, seeds, color, gain, size, phase}: {
  positions: readonly number[]; seeds: readonly number[]; color: Rgb; gain: number; size: number; phase: {value: number};
}) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uSize: {value: size}, uColor: {value: vector([color[0] * gain, color[1] * gain, color[2] * gain])}},
    vertexShader: TOKYO_BEACON_VERTEX, fragmentShader: BEACON_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  points.frustumCulled = false;
  return points;
};

/** Removes a look from the scene and frees what it created. */
export const disposeTokyoLook = (scene: THREE.Scene, group: THREE.Group) => {
  scene.remove(group);
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      (object.geometry as THREE.BufferGeometry).dispose();
      (object.material as THREE.Material).dispose();
    }
  });
};
