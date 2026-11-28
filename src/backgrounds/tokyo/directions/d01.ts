// Direction study D-01 "Lit district" (QA only, raw on purpose): LED screens on the facades the camera sees,
// a navy-to-cobalt sky with city glow under low clouds, the central tower as a lit landmark and the distant
// towers with window grids and red warning lights. No hologram, no air traffic, nothing on the avenue.
// Plain Three.js by coordinate (numbers from the city generator); every motion is a whole number of cycles of
// `phase`. Nothing here is tuned, tested by mutation or meant to ship: the picked direction is rebuilt.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';

type Vec3 = readonly [number, number, number];
export type TokyoBox = {min: Vec3; max: Vec3};

/** Screens: `facing` is the side the picture looks at (front = towards the camera, +z). Metres, world space. */
export const TOKYO_D01_SCREENS = [
  // Front of the right building next to the camera: the tall screen of the right edge.
  {name: 'front-D0', kind: 0, facing: 'front', centre: [12.3, 9.2, 4.37], width: 4.0, height: 6.5, lamps: 6},
  // High side walls of the second buildings, over the balconies and the air conditioners.
  {name: 'side-E1', kind: 1, facing: 'right', centre: [-9.1, 21.5, -16.25], width: 9.5, height: 11, lamps: 8},
  {name: 'side-D1', kind: 2, facing: 'left', centre: [9.1, 19.75, -16.25], width: 9.5, height: 8.5, lamps: 8},
  // Further in and higher: a smaller panel on the third right building.
  {name: 'side-D2', kind: 3, facing: 'left', centre: [9.1, 27.5, -31], width: 10, height: 11, lamps: 6},
] as const;

/** Central tower (generator `hero_tower`): body 5.2 x 55 x 5.4 at x -2, z -110; glass crown up to 66.5; mast tip. */
export const TOKYO_D01_TOWER = {
  x: -2, z: -110, bodyFront: -107.3, bodyHalf: 2.6, bodyTop: 55, crownFront: -107.95, crownHalf: 1.9, crownTop: 66.5,
  rings: [{y: 55.85, radius: 4.2, tube: 0.16}, {y: 63.25, radius: 2.95, tube: 0.14}], tip: 75.15,
  /** Below this height the tower crosses the calm centre of the frame: the lights stay dim there. */
  calmBelow: 37,
} as const;

/** The 39 distant towers: boxes of 24 vertices in the concrete batches, behind the street and taller than a roof box. */
export const TOKYO_D01_SKYLINE = {behindZ: -135, minHeight: 10, count: 39} as const;

export const tokyoSkylineBoxes = (positions: ArrayLike<number>): TokyoBox[] => {
  const boxes: TokyoBox[] = [];
  for (let vertex = 0; vertex + 24 <= positions.length / 3; vertex += 24) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = vertex * 3; i < (vertex + 24) * 3; i++) {
      min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
      max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
    }
    if (max[2]! < TOKYO_D01_SKYLINE.behindZ && max[1]! - min[1]! > TOKYO_D01_SKYLINE.minHeight) {
      boxes.push({min: [min[0]!, min[1]!, min[2]!], max: [max[0]!, max[1]!, max[2]!]});
    }
  }
  return boxes;
};

/** A fixed pseudo-random share in [0, 1) from three integers: no clock and no `Math.random()`. */
const share = (a: number, b: number, c: number) => {
  let h = (Math.imul(a + 11, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 3, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith; uniform vec3 uCobalt; uniform vec3 uGlowCool; uniform vec3 uGlowWarm; uniform float uPhase;
  varying vec3 vDir;
  float d01Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float d01Noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(d01Hash(i), d01Hash(i + vec2(1.0, 0.0)), f.x), mix(d01Hash(i + vec2(0.0, 1.0)), d01Hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float d01Fbm(vec2 p) {
    float amplitude = 0.5; float sum = 0.0;
    for (int octave = 0; octave < 5; octave++) { sum += amplitude * d01Noise(p); p = p * 2.03 + vec2(17.3, 9.1); amplitude *= 0.5; }
    return sum;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float e = max(dir.y, 0.0);
    // Navy overhead (the background colour prop, lifted by the cobalt) down to cobalt near the roofs.
    vec3 sky = mix(uCobalt * 0.62, uZenith + uCobalt * 0.16, smoothstep(0.02, 0.5, e));
    // City glow: warm at the horizon, cooler just above it.
    vec3 glowColor = mix(uGlowWarm, uGlowCool, smoothstep(0.0, 0.22, e));
    vec3 glow = glowColor * 0.26 * exp(-e / 0.16);
    // Low clouds drifting on a closed circle, lit from below by the glow.
    float cloud = smoothstep(0.4, 0.74, d01Fbm(dir.xz / (e + 0.12) * 7.0 + 0.3 * vec2(cos(uPhase), sin(uPhase))));
    vec3 cloudColor = sky * 0.55 + mix(uGlowWarm, uGlowCool, 0.45) * (0.035 + 0.2 * exp(-e / 0.28));
    vec3 color = mix(sky + glow, cloudColor + glow * 0.6, cloud * 0.85);
    // Stay under the bloom threshold: the sky is a field, not a light.
    gl_FragColor = vec4(min(color, vec3(0.9)), 1.0);
  }
`;

const SCREEN_FRAGMENT = /* glsl */ `
  uniform float uPhase; uniform float uKind; uniform float uGain;
  uniform vec3 uCool; uniform vec3 uHot; uniform vec3 uWarm; uniform vec3 uWhite;
  varying vec2 vUv;
  const float TAU = 6.28318530718;
  float d01Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // An abstract block glyph: a 4 x 6 grid of squares, on or off by the id of its cell. No real character.
  float d01Glyph(vec2 cell, vec2 id) {
    vec2 block = floor(cell * vec2(4.0, 6.0));
    float inside = step(0.1, cell.x) * step(cell.x, 0.9) * step(0.12, cell.y) * step(cell.y, 0.88);
    return step(0.42, d01Hash(block + id * 13.7)) * inside;
  }
  void main() {
    float turn = uPhase / TAU;
    vec2 uv = vUv;
    vec3 color = vec3(0.01, 0.014, 0.026);
    if (uKind < 0.5) {
      // Tall front screen: a hot field with a column of glyphs running down, an equaliser below, a sweep line.
      if (uv.y > 0.42) {
        color = uHot * 0.42;
        vec2 cells = vec2((uv.x - 0.2) / 0.6 * 2.0, (uv.y - 0.42) / 0.58 * 5.0 + 5.0 * turn);
        float inColumn = step(0.2, uv.x) * step(uv.x, 0.8);
        color = mix(color, uWhite * 0.95, d01Glyph(fract(cells), mod(floor(cells), vec2(2.0, 5.0))) * inColumn);
      } else {
        float row = floor(uv.y / 0.42 * 6.0);
        float reach = 0.3 + 0.55 * abs(sin(TAU * 2.0 * turn + row * 1.7));
        float bar = step(uv.x, reach) * step(0.06, uv.x) * step(0.22, fract(uv.y / 0.42 * 6.0));
        color = mix(uCool * 0.07, mix(uCool, uWarm, row / 5.0) * 0.75, bar);
      }
      float sweep = fract(turn + 0.37);
      color += uWhite * 0.35 * smoothstep(0.012, 0.0, abs(uv.y - sweep));
    } else if (uKind < 1.5) {
      // Side ticker: one column of glyphs scrolling down a cool field, hot edge stripes.
      color = uCool * 0.3;
      vec2 cells = vec2(uv.x, uv.y * 6.0 + 6.0 * turn);
      color = mix(color, uWhite * 0.9, d01Glyph(fract(cells), vec2(3.0, mod(floor(cells.y), 6.0))));
      color = mix(color, uHot * 0.8, step(uv.y, 0.05) + step(0.95, uv.y));
    } else if (uKind < 2.5) {
      // Colour bands scrolling down, with one plain white block.
      float band = fract(uv.y * 5.0 + 2.0 * turn);
      color = mix(uWarm * 0.6, uHot * 0.55, step(0.5, band));
      float block = step(0.2, uv.x) * step(uv.x, 0.8) * step(0.4, uv.y) * step(uv.y, 0.62);
      color = mix(color, uWhite * 0.9, block);
    } else {
      // Line sweep: wide scan lines climbing a cool field.
      float line = step(0.5, fract(uv.y * 14.0 - 4.0 * turn));
      color = mix(uCool * 0.22, uWhite * 0.6, line * (0.35 + 0.65 * smoothstep(0.0, 0.5, fract(uv.y - turn))));
    }
    gl_FragColor = vec4(color * uGain, 1.0);
  }
`;

const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const BEACON_VERTEX = /* glsl */ `
  attribute float seed; uniform float uPhase; uniform float uSize; varying float vPulse;
  void main() {
    // Six slow pulses per loop, each light on its own beat; never fully off.
    vPulse = 0.3 + 0.7 * pow(max(0.0, sin(6.0 * uPhase + seed * 6.28318530718)), 6.0);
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

type Bar = {position: Vec3; size: Vec3; color: Rgb; gain: number};

export const createTokyoDirectionD01 = ({scene, city, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d01';
  const cool = linearRole(palette.colors[0]);
  const hot = linearRole(palette.colors[1]);
  const warm = linearRole(palette.colors[2]);
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  const beacon = linearRole(tokyoRoleColor(palette, TOKYO_BEACON));
  const windows = palette.windows.map(linearRole);
  const phase = {value: 0};
  const vector = (rgb: Rgb) => new THREE.Vector3(rgb[0], rgb[1], rgb[2]);

  // Sky: a dome around the camera, drawn first and behind everything; the haze does not touch it.
  const zenith = new THREE.Color();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    uniforms: {uZenith: {value: zenith}, uCobalt: {value: vector(cobalt)}, uGlowCool: {value: vector(cool)}, uGlowWarm: {value: vector(warm)}, uPhase: phase},
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.renderOrder = -1000; dome.frustumCulled = false;
  group.add(dome);

  // Everything that glows as a plain box (tower floors and columns, distant windows, floodlights): one instanced mesh.
  const bars: Bar[] = [];
  // Dark boxes that take the street light and the haze: screen housings, rails and floodlight arms.
  const frames: {position: Vec3; size: Vec3}[] = [];

  // LED screens, each in a dark housing that reaches the wall, with a row of floodlights on arms over it.
  const screenMaterials: THREE.ShaderMaterial[] = [];
  for (const screen of TOKYO_D01_SCREENS) {
    const [x, y, z] = screen.centre;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPhase: phase, uKind: {value: screen.kind}, uGain: {value: screen.facing === 'front' ? 0.85 : 1},
        uCool: {value: vector(cool)}, uHot: {value: vector(hot)}, uWarm: {value: vector(warm)}, uWhite: {value: vector(white)},
      },
      vertexShader: UV_VERTEX, fragmentShader: SCREEN_FRAGMENT, fog: false,
    });
    screenMaterials.push(material);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(screen.width, screen.height), material);
    face.position.set(x, y, z);
    const top = y + screen.height / 2;
    if (screen.facing === 'front') {
      frames.push({position: [x, y, z - 0.17], size: [screen.width + 0.4, screen.height + 0.4, 0.3]});
      frames.push({position: [x, top + 0.35, z], size: [screen.width + 0.4, 0.08, 0.08]});
      for (let lamp = 0; lamp < screen.lamps; lamp++) {
        const lampX = x + ((lamp + 0.5) / screen.lamps - 0.5) * screen.width;
        frames.push({position: [lampX, top + 0.35, z + 0.5], size: [0.06, 0.06, 1.0]});
        // Next to the camera a floodlight is large on screen: less gain, or its bloom swallows the corner.
        bars.push({position: [lampX, top + 0.28, z + 1.0], size: [0.3, 0.16, 0.22], color: white, gain: 1.3});
      }
    } else {
      // The picture looks across the street: +x from the left wall, -x from the right wall.
      const out = screen.facing === 'right' ? 1 : -1;
      face.rotation.y = out * Math.PI / 2;
      frames.push({position: [x - out * 0.45, y, z], size: [0.86, screen.height + 0.4, screen.width + 0.4]});
      frames.push({position: [x, top + 0.35, z], size: [0.08, 0.08, screen.width + 0.4]});
      for (let lamp = 0; lamp < screen.lamps; lamp++) {
        const lampZ = z + ((lamp + 0.5) / screen.lamps - 0.5) * screen.width;
        frames.push({position: [x + out * 0.55, top + 0.35, lampZ], size: [1.1, 0.06, 0.06]});
        bars.push({position: [x + out * 1.1, top + 0.28, lampZ], size: [0.22, 0.16, 0.3], color: white, gain: 2.4});
      }
    }
    group.add(face);
  }
  // Light the screens throw: three steady lights, each in the mean colour of its screen (not following the picture yet).
  const spill = [
    {position: [11, 9, 12], color: [(hot[0] + white[0]) / 2, (hot[1] + white[1]) / 2, (hot[2] + white[2]) / 2], intensity: 30},
    {position: [-1, 21.5, -16.25], color: cool, intensity: 80},
    {position: [1, 19.75, -16.25], color: warm, intensity: 80},
  ] as const;
  for (const light of spill) {
    const point = new THREE.PointLight(new THREE.Color().setRGB(light.color[0], light.color[1], light.color[2], THREE.LinearSRGBColorSpace), light.intensity, 40, 2);
    point.position.set(light.position[0], light.position[1], light.position[2]);
    group.add(point);
  }

  // Central tower as a lit landmark: lit floors and two corner columns on the body, a brighter crown, bright rings.
  const tower = TOKYO_D01_TOWER;
  // Lit floors: sparse and dim where the tower crosses the calm centre, a dense stack above it (two bright rails
  // with spaced rungs read as a ladder, so the floors carry the light and the corner columns stay faint).
  for (let y = 8; y < tower.bodyTop - 0.5; y += y < tower.calmBelow ? 3 : 1.5) {
    const calm = y < tower.calmBelow;
    const floor = Math.round(y * 2);
    if (share(floor, 1, 5) < (calm ? 0.4 : 0.85)) {
      const tone = windows[share(floor, 2, 5) < 0.7 ? 2 : 1]!;
      bars.push({position: [tower.x, y, tower.bodyFront + 0.15], size: [4.7, calm ? 0.55 : 0.8, 0.05], color: tone, gain: calm ? 0.28 : 0.9});
    }
  }
  for (const side of [-1, 1]) {
    const x = tower.x + side * (tower.bodyHalf - 0.15);
    bars.push({position: [x, (6 + tower.calmBelow) / 2, tower.bodyFront + 0.15], size: [0.22, tower.calmBelow - 6, 0.05], color: white, gain: 0.2});
    bars.push({position: [x, (tower.calmBelow + tower.bodyTop) / 2, tower.bodyFront + 0.15], size: [0.22, tower.bodyTop - tower.calmBelow, 0.05], color: white, gain: 0.6});
    const crownX = tower.x + side * (tower.crownHalf - 0.12);
    bars.push({position: [crownX, (tower.bodyTop + tower.crownTop) / 2, tower.crownFront + 0.12], size: [0.2, tower.crownTop - tower.bodyTop, 0.05], color: white, gain: 0.9});
  }
  for (let floor = 0; floor < 9; floor++) {
    bars.push({position: [tower.x, 56.5 + floor * 1.1, tower.crownFront + 0.12], size: [3.4, 0.6, 0.05], color: white, gain: 1.2});
  }
  for (const ring of tower.rings) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(ring.radius, ring.tube, 8, 64),
      new THREE.MeshBasicMaterial({color: new THREE.Color().setRGB(cool[0] * 2.4, cool[1] * 2.4, cool[2] * 2.4, THREE.LinearSRGBColorSpace), fog: false}),
    );
    mesh.position.set(tower.x, ring.y, tower.z); mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
  }

  // Distant towers: a window grid on the face towards the camera and a red light on every top.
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
  const skyline = tokyoSkylineBoxes(corners);
  if (skyline.length !== TOKYO_D01_SKYLINE.count) {
    throw new Error(`Direction d01 expected ${TOKYO_D01_SKYLINE.count} distant towers in the city model and found ${skyline.length}. Run npm run build:tokyo.`);
  }
  const beacons: number[] = [tower.x, tower.tip, tower.z];
  const seeds: number[] = [0.6];
  skyline.forEach((box, index) => {
    const width = box.max[0] - box.min[0];
    const height = box.max[1] - box.min[1];
    const columns = Math.max(2, Math.floor((width - 1) / 1.9));
    const rows = Math.floor((height - 4) / 3);
    // The haze would leave under 3% of a window at this distance: the grid is unfogged and dimmed by hand instead.
    const fade = 0.55 * Math.exp((box.max[2] - TOKYO_D01_SKYLINE.behindZ) / 90);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        if (share(index, row, column) >= 0.6) continue;
        const pick = share(index, row * 31 + 5, column * 17 + 3);
        bars.push({
          position: [box.min[0] + (width - (columns - 1) * 1.9) / 2 + column * 1.9, box.min[1] + 3 + row * 3, box.max[2] + 0.2],
          size: [1.15, 1.5, 0.05], color: windows[pick < 0.5 ? 2 : pick < 0.8 ? 1 : 0]!, gain: fade * (0.6 + 0.4 * share(index, column, row + 97)),
        });
      }
    }
    // Over the roof box and at the front face, or the roof box hides the light.
    beacons.push((box.min[0] + box.max[0]) / 2, box.max[1] + 4, box.max[2] + 0.3);
    seeds.push(share(index, 41, 9));
  });

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const matrix = new THREE.Matrix4();
  const place = (mesh: THREE.InstancedMesh, index: number, position: Vec3, size: Vec3) => {
    matrix.makeScale(size[0], size[1], size[2]).setPosition(position[0], position[1], position[2]);
    mesh.setMatrixAt(index, matrix);
  };
  const glow = new THREE.InstancedMesh(unit, new THREE.MeshBasicMaterial({fog: false}), bars.length);
  const tint = new THREE.Color();
  bars.forEach((bar, index) => {
    place(glow, index, bar.position, bar.size);
    glow.setColorAt(index, tint.setRGB(bar.color[0] * bar.gain, bar.color[1] * bar.gain, bar.color[2] * bar.gain, THREE.LinearSRGBColorSpace));
  });
  glow.frustumCulled = false;
  const housing = new THREE.InstancedMesh(
    unit, new THREE.MeshStandardMaterial({color: new THREE.Color().setRGB(0.02, 0.024, 0.03, THREE.LinearSRGBColorSpace), roughness: 0.7, metalness: 0.3}), frames.length,
  );
  frames.forEach((frame, index) => place(housing, index, frame.position, frame.size));
  housing.frustumCulled = false;
  group.add(glow, housing);

  const beaconGeometry = new THREE.BufferGeometry();
  beaconGeometry.setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3));
  beaconGeometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const beaconPoints = new THREE.Points(beaconGeometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uSize: {value: 6}, uColor: {value: vector([beacon[0] * 2.6, beacon[1] * 2.6, beacon[2] * 2.6])}},
    vertexShader: BEACON_VERTEX, fragmentShader: BEACON_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  beaconPoints.frustumCulled = false;
  group.add(beaconPoints);

  scene.add(group);
  return {
    draw(frame) {
      phase.value = frame.phase;
      zenith.set(frame.backgroundColor);
      dome.position.copy(camera.position);
    },
    dispose() {
      scene.remove(group);
      group.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          (object.geometry as THREE.BufferGeometry).dispose();
          (object.material as THREE.Material).dispose();
        }
      });
    },
  };
};
