// Direction study D-02 "Megacity in the distance" (QA only, raw on purpose): the street does not change and
// carries no screen. The future lives in the depth: a navy-to-violet sky with amber and cyan glow on the low
// clouds, the central tower as a lit megastructure (a stack of thick rings pulsing in sequence, a lamp on the
// crown and one slow beam), the distant towers with dense window grids and red warning lights, and distant air
// traffic as points of light on closed routes above the roofs. No hologram, nothing on the avenue.
// Plain Three.js by coordinate (numbers from the city generator); every motion is a whole number of cycles of
// `phase`. Nothing here is tuned, tested by mutation or meant to ship: the picked direction is rebuilt.
// No additive blending: the beam, the warning lights and the air traffic use normal transparency.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, TOKYO_SKY_VIOLET, tokyoRoleColor, type Rgb} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';

type Vec3 = readonly [number, number, number];
type Box = {min: Vec3; max: Vec3};

/** Central tower (generator `hero_tower`): body 5.2 x 55 x 5.4 at x -2, z -110; glass crown up to 66.5; mast to 74.9. */
export const TOKYO_D02_TOWER = {
  x: -2, z: -110, bodyFront: -107.3, bodyTop: 55, crownFront: -107.95, crownTop: 66.5, tip: 75.15,
  /** Rings from the bottom up; the fourth and the fifth sit over the two rings of the model. */
  rings: [
    {y: 42, radius: 5.6, tube: 0.42}, {y: 46.6, radius: 5.2, tube: 0.42}, {y: 51.2, radius: 4.8, tube: 0.42},
    {y: 55.85, radius: 4.2, tube: 0.4}, {y: 63.25, radius: 2.95, tube: 0.34}, {y: 69.5, radius: 1.5, tube: 0.24},
  ],
  /** The lamp and the pivot of the beam: on the crown, under the mast. */
  lamp: 67.6,
  /** Below this height the tower crosses the calm centre of the frame: the lights stay dim there. */
  calmBelow: 37,
} as const;

/** The 39 distant towers: boxes of 24 vertices in the concrete batches, behind the street and taller than a roof box. */
export const TOKYO_D02_SKYLINE = {behindZ: -135, minHeight: 10, count: 39} as const;

/**
 * Air traffic. Lanes cross the sky wedge from x -80 to +80 and wrap behind the street buildings; the orbit
 * circles the tower. `turns` is whole laps per loop (the sign is the direction).
 */
export const TOKYO_D02_LANES = [
  {y: 62, z: -150, turns: 1, vehicles: 10},
  {y: 82, z: -175, turns: -1, vehicles: 10},
  {y: 105, z: -205, turns: 1, vehicles: 12},
] as const;
export const TOKYO_D02_ORBIT = {y: 50, tilt: 4, radius: 16, turns: 1, vehicles: 8} as const;

const skylineBoxes = (positions: ArrayLike<number>): Box[] => {
  const boxes: Box[] = [];
  for (let vertex = 0; vertex + 24 <= positions.length / 3; vertex += 24) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = vertex * 3; i < (vertex + 24) * 3; i++) {
      min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
      max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
    }
    if (max[2]! < TOKYO_D02_SKYLINE.behindZ && max[1]! - min[1]! > TOKYO_D02_SKYLINE.minHeight) {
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

// The sky wedge the street leaves open spans elevations of about 0.29 to 0.51 (sine): the gradient and the glow
// are spread over that range, not over the horizon the buildings hide.
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith; uniform vec3 uCobalt; uniform vec3 uViolet; uniform vec3 uGlowCool; uniform vec3 uGlowWarm; uniform float uPhase;
  varying vec3 vDir;
  float d02Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float d02Noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(d02Hash(i), d02Hash(i + vec2(1.0, 0.0)), f.x), mix(d02Hash(i + vec2(0.0, 1.0)), d02Hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float d02Fbm(vec2 p) {
    float amplitude = 0.5; float sum = 0.0;
    for (int octave = 0; octave < 5; octave++) { sum += amplitude * d02Noise(p); p = p * 2.03 + vec2(17.3, 9.1); amplitude *= 0.5; }
    return sum;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float e = max(dir.y, 0.0);
    // Navy overhead (the background colour prop, lifted by the cobalt) down to violet over the roofs.
    vec3 sky = mix(uViolet * 0.5 + uCobalt * 0.12, uZenith + uCobalt * 0.2, smoothstep(0.2, 0.52, e));
    // City glow rising from behind the distant towers: amber low, a little cyan above it.
    vec3 glow = uGlowWarm * 0.24 * exp(-max(e - 0.22, 0.0) / 0.1) + uGlowCool * 0.05 * exp(-e / 0.4);
    // Low clouds drifting on a closed circle; each is lit from below in amber or in cyan.
    vec2 plane = dir.xz / (e + 0.12);
    vec2 drift = 0.3 * vec2(cos(uPhase), sin(uPhase));
    float cloud = smoothstep(0.4, 0.72, d02Fbm(plane * 6.0 + drift));
    // Cyan on the left of the avenue and amber on the right, as the street signs fall; the noise breaks the line.
    float pick = smoothstep(0.3, 0.7, d02Noise(plane * 1.7 + vec2(4.1, 8.3) + 0.5 * drift) - (dir.x + 0.015) * 6.0);
    vec3 under = mix(uGlowWarm, uGlowCool * 1.5, pick) * (0.07 + 0.3 * exp(-e / 0.3));
    vec3 color = mix(sky + glow, sky * 0.45 + under + glow * 0.5, cloud * 0.85);
    // The slit of sky that reaches the street crosses the calm centre of the frame: it stays dim down there.
    color *= mix(0.5, 1.0, smoothstep(0.0, 0.25, e));
    // Stay under the bloom threshold: the sky is a field, not a light.
    gl_FragColor = vec4(min(color, vec3(0.9)), 1.0);
  }
`;

// One ring of the stack: a pulse climbs the tower twice per loop, each ring a sixth of a cycle after the one below.
const RING_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uPhase; uniform float uIndex;
  void main() {
    float pulse = pow(max(0.0, sin(2.0 * uPhase - uIndex * 1.0471975512 + 2.0943951024)), 2.0);
    gl_FragColor = vec4(uColor * (0.7 + 1.2 * pulse), 1.0);
  }
`;

// The beam: two crossed tapering quads per arm, turning once per loop around the lamp.
const BEAM_VERTEX = /* glsl */ `
  uniform float uPhase; uniform float uOffset;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    float a = uPhase + uOffset;
    vec3 turned = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(turned, 1.0);
  }
`;
const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uLength; uniform vec2 uHalf;
  varying vec3 vLocal;
  void main() {
    // Read from the local position: a tapering quad interpolates a uv with a ridge along its diagonal.
    float reach = abs(vLocal.x) / uLength;
    float across = max(0.0, 1.0 - length(vLocal.yz) / mix(uHalf.x, uHalf.y, reach));
    // The far arm (local -x) is the dimmer one.
    float along = pow(1.0 - reach, 1.4) * (vLocal.x < 0.0 ? 0.55 : 1.0);
    gl_FragColor = vec4(uColor, uAlpha * along * pow(across, 1.5));
  }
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
const DOT_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; varying float vPulse;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(uColor * vPulse, alpha);
  }
`;

// Air traffic: every vehicle is a cold head light and a red tail light; the place comes from the phase alone.
// route = (height, depth or tilt, laps per loop, 0 lane / 1 orbit); slot = (share of the lap, 0 head / 1 tail).
const TRAFFIC_VERTEX = /* glsl */ `
  attribute vec4 route; attribute vec2 slot;
  uniform float uPhase; uniform vec3 uCentre; uniform float uRadius; uniform vec3 uHead; uniform vec3 uTail;
  varying vec3 vColor;
  const float TAU = 6.28318530718;
  void main() {
    float lap = route.z * uPhase / TAU + slot.x;
    vec3 place;
    if (route.w < 0.5) {
      // The tail trails 2.2 m behind on a lap of 160 m.
      float along = fract(lap - sign(route.z) * slot.y * 0.01375);
      place = vec3(-80.0 + 160.0 * along, route.x, route.y);
    } else {
      float angle = TAU * lap - sign(route.z) * slot.y * 0.13;
      place = vec3(uCentre.x + uRadius * cos(angle), route.x + route.y * sin(angle), uCentre.z + uRadius * sin(angle));
    }
    vColor = mix(uHead, uTail, slot.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
    gl_PointSize = mix(4.0, 3.0, slot.y);
  }
`;
const TRAFFIC_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vColor, alpha);
  }
`;

type Bar = {position: Vec3; size: Vec3; color: Rgb; gain: number};

export const createTokyoDirectionD02 = ({scene, city, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d02';
  const cool = linearRole(palette.colors[0]);
  const warm = linearRole(palette.colors[2]);
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  const violet = linearRole(tokyoRoleColor(palette, TOKYO_SKY_VIOLET));
  const beacon = linearRole(tokyoRoleColor(palette, TOKYO_BEACON));
  const windows = palette.windows.map(linearRole);
  const phase = {value: 0};
  const vector = (rgb: Rgb, gain = 1) => new THREE.Vector3(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);

  // Sky: a dome around the camera, drawn first and behind everything; the haze does not touch it.
  const zenith = new THREE.Color();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    uniforms: {
      uZenith: {value: zenith}, uCobalt: {value: vector(cobalt)}, uViolet: {value: vector(violet)},
      uGlowCool: {value: vector(cool)}, uGlowWarm: {value: vector(warm)}, uPhase: phase,
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.renderOrder = -1000; dome.frustumCulled = false;
  group.add(dome);

  // Everything that glows as a plain box (tower windows, distant windows): one instanced mesh without haze.
  const bars: Bar[] = [];
  // Dark struts that hold the rings to the tower: they take the haze, like the tower itself.
  const struts: {position: Vec3; size: Vec3}[] = [];

  // Central tower as a megastructure: three columns of lit windows on the body, two on the crown.
  const tower = TOKYO_D02_TOWER;
  for (let y = 8; y < tower.bodyTop - 0.6; y += 1.5) {
    const calm = y < tower.calmBelow;
    const floor = Math.round(y * 2);
    for (let column = -1; column <= 1; column++) {
      if (share(floor, column, 5) >= (calm ? 0.3 : 0.82)) continue;
      const tone = share(floor, column, 9) < 0.6 ? white : cool;
      bars.push({position: [tower.x + column * 1.55, y, tower.bodyFront + 0.15], size: [1.25, 0.9, 0.05], color: tone, gain: calm ? 0.15 : 0.85});
    }
  }
  for (let y = tower.bodyTop + 1.2; y < tower.crownTop - 0.4; y += 1.1) {
    for (const side of [-1, 1]) {
      bars.push({position: [tower.x + side * 0.9, y, tower.crownFront + 0.12], size: [1.3, 0.62, 0.05], color: white, gain: 1.1});
    }
  }
  // The stack of rings, each on two crossed struts through the tower.
  tower.rings.forEach((ring, index) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(ring.radius, ring.tube, 8, 64), new THREE.ShaderMaterial({
      uniforms: {uColor: {value: vector(cool)}, uPhase: phase, uIndex: {value: index}},
      vertexShader: /* glsl */ `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: RING_FRAGMENT, fog: false,
    }));
    mesh.position.set(tower.x, ring.y, tower.z); mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
    struts.push({position: [tower.x, ring.y, tower.z], size: [ring.radius * 2, 0.3, 0.3]});
    struts.push({position: [tower.x, ring.y, tower.z], size: [0.3, 0.3, ring.radius * 2]});
  });
  // The lamp on the crown: bright enough to bloom.
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 16, 12),
    new THREE.MeshBasicMaterial({color: new THREE.Color().setRGB(white[0] * 2.6, white[1] * 2.6, white[2] * 2.6, THREE.LinearSRGBColorSpace), fog: false}),
  );
  lamp.position.set(tower.x, tower.lamp, tower.z);
  group.add(lamp);
  // The beam: two arms from the lamp, each a vertical and a horizontal quad from 1.4 m to 13 m wide over 70 m.
  const beamLength = 70;
  const beamHalf = [0.7, 6.5] as const;
  const beamPositions: number[] = [];
  const beamIndex: number[] = [];
  for (const arm of [1, -1]) {
    for (const flat of [false, true]) {
      const start = beamPositions.length / 3;
      for (const [along, across] of [[0, -1], [0, 1], [1, -1], [1, 1]] as const) {
        const half = beamHalf[along] * across;
        beamPositions.push(arm * along * beamLength, flat ? 0 : half, flat ? half : 0);
      }
      beamIndex.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }
  }
  const beamGeometry = new THREE.BufferGeometry();
  beamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(beamPositions, 3));
  beamGeometry.setIndex(beamIndex);
  const beam = new THREE.Mesh(beamGeometry, new THREE.ShaderMaterial({
    // At frame 180 of 720 (phase pi / 2) the near arm points right and a little towards the camera.
    uniforms: {
      uColor: {value: vector(white, 0.8)}, uAlpha: {value: 0.5}, uPhase: phase, uOffset: {value: 0.53 - Math.PI / 2},
      uLength: {value: beamLength}, uHalf: {value: new THREE.Vector2(beamHalf[0], beamHalf[1])},
    },
    vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  beam.position.set(tower.x, tower.lamp, tower.z); beam.frustumCulled = false;
  group.add(beam);

  // Distant towers: a dense window grid on the face towards the camera and a red light on every top.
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
  const skyline = skylineBoxes(corners);
  if (skyline.length !== TOKYO_D02_SKYLINE.count) {
    throw new Error(`Direction d02 expected ${TOKYO_D02_SKYLINE.count} distant towers in the city model and found ${skyline.length}. Run npm run build:tokyo.`);
  }
  const beacons: number[] = [tower.x, tower.tip, tower.z];
  const seeds: number[] = [0.6];
  skyline.forEach((box, index) => {
    const width = box.max[0] - box.min[0];
    const height = box.max[1] - box.min[1];
    const columns = Math.max(3, Math.floor((width - 0.8) / 1.3));
    const rows = Math.floor((height - 3) / 2);
    // The haze would leave under 3% of a window at this distance: the grid is unfogged and dimmed by hand instead.
    const fade = 0.6 * Math.exp((box.max[2] - TOKYO_D02_SKYLINE.behindZ) / 90);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        if (share(index, row, column) >= 0.72) continue;
        const pick = share(index, row * 31 + 5, column * 17 + 3);
        bars.push({
          position: [box.min[0] + (width - (columns - 1) * 1.3) / 2 + column * 1.3, box.min[1] + 2.5 + row * 2, box.max[2] + 0.2],
          size: [0.8, 1.05, 0.05], color: windows[pick < 0.5 ? 2 : pick < 0.8 ? 1 : 0]!, gain: fade * (0.55 + 0.45 * share(index, column, row + 97)),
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
  const supports = new THREE.InstancedMesh(
    unit, new THREE.MeshStandardMaterial({color: new THREE.Color().setRGB(0.02, 0.024, 0.03, THREE.LinearSRGBColorSpace), roughness: 0.7, metalness: 0.3}), struts.length,
  );
  struts.forEach((strut, index) => place(supports, index, strut.position, strut.size));
  supports.frustumCulled = false;
  group.add(glow, supports);

  const beaconGeometry = new THREE.BufferGeometry();
  beaconGeometry.setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3));
  beaconGeometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const beaconPoints = new THREE.Points(beaconGeometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uSize: {value: 6}, uColor: {value: vector(beacon, 2.6)}},
    vertexShader: BEACON_VERTEX, fragmentShader: DOT_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  beaconPoints.frustumCulled = false;
  group.add(beaconPoints);

  // Air traffic: two points per vehicle, placed by the vertex shader; the depth test hides them behind the towers.
  const routes: number[] = [];
  const slots: number[] = [];
  const vehicle = (route: readonly [number, number, number, number], lap: number) => {
    for (const tail of [0, 1]) { routes.push(...route); slots.push(lap, tail); }
  };
  TOKYO_D02_LANES.forEach((lane, index) => {
    for (let i = 0; i < lane.vehicles; i++) vehicle([lane.y, lane.z, lane.turns, 0], (i + 0.7 * share(index, i, 23)) / lane.vehicles);
  });
  for (let i = 0; i < TOKYO_D02_ORBIT.vehicles; i++) {
    vehicle([TOKYO_D02_ORBIT.y, TOKYO_D02_ORBIT.tilt, TOKYO_D02_ORBIT.turns, 1], (i + 0.6 * share(7, i, 29)) / TOKYO_D02_ORBIT.vehicles);
  }
  const trafficGeometry = new THREE.BufferGeometry();
  trafficGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(slots.length / 2 * 3), 3));
  trafficGeometry.setAttribute('route', new THREE.Float32BufferAttribute(routes, 4));
  trafficGeometry.setAttribute('slot', new THREE.Float32BufferAttribute(slots, 2));
  const traffic = new THREE.Points(trafficGeometry, new THREE.ShaderMaterial({
    uniforms: {
      uPhase: phase, uCentre: {value: new THREE.Vector3(tower.x, 0, tower.z)}, uRadius: {value: TOKYO_D02_ORBIT.radius},
      uHead: {value: vector(white, 1.6)}, uTail: {value: vector(beacon, 1.8)},
    },
    vertexShader: TRAFFIC_VERTEX, fragmentShader: TRAFFIC_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  traffic.frustumCulled = false;
  group.add(traffic);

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
