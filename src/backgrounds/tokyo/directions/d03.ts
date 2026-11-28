// Direction study D-03 "Holographic layer" (QA only, raw on purpose): translucent columns of abstract glyphs
// hanging beside the tall facades, holographic data bands around the central tower and drones as points of
// light with a trail, between the buildings and over the roofs. A navy-to-cobalt sky, quieter than the one of
// D-01. No LED screen, no new street light, nothing on the avenue at street level.
// Plain Three.js by coordinate (numbers from the city generator); every motion is a whole number of cycles of
// `phase`. Nothing here is tuned, tested by mutation or meant to ship: the picked direction is rebuilt.
// No additive blending: columns, bands and drones use normal transparency over colours above 1 for the bloom.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor, type Rgb} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';

/**
 * Glyph columns: a plane facing the camera (+z) over the pavement, between the kerb (|x| 7.04) and the facade
 * (|x| 10), above the signs (up to y 12.9) and the balconies (up to y 14.8). `role` is the palette role of its
 * colour, `cols` the glyph columns side by side, `streams` the runs of the bright head per loop.
 */
export const TOKYO_D03_COLUMNS = [
  {name: 'E1', side: -1, z: -13, bottom: 15.5, top: 31, role: 0, cols: 2, rows: 12, streams: 2, gain: 1.15},
  {name: 'D1', side: 1, z: -14.5, bottom: 15.5, top: 24.5, role: 1, cols: 2, rows: 7, streams: 3, gain: 1.15},
  {name: 'D2', side: 1, z: -27, bottom: 18, top: 35, role: 0, cols: 2, rows: 13, streams: 2, gain: 1.05},
  {name: 'E3', side: -1, z: -42.5, bottom: 21.5, top: 38, role: 1, cols: 2, rows: 12, streams: 3, gain: 1},
  {name: 'D4', side: 1, z: -57, bottom: 27, top: 41, role: 0, cols: 1, rows: 8, streams: 2, gain: 0.95},
  {name: 'E5', side: -1, z: -72, bottom: 30, top: 42.5, role: 0, cols: 1, rows: 7, streams: 3, gain: 0.9},
] as const;
/** Centre of a column from the avenue axis and its width: from |x| 7.7 to 9.4, with a bracket to the wall at 10. */
export const TOKYO_D03_COLUMN = {x: 8.55, width: 1.7, wall: 10} as const;

/**
 * Data bands around the central tower (x -2, z -110; the model's own rings sit at y 55.8 and 63.2): open
 * cylinders, tilted a little, their pattern turning a whole number of times per loop. All above y 37, where
 * the tower leaves the calm centre of the frame.
 */
export const TOKYO_D03_TOWER = {x: -2, z: -110} as const;
export const TOKYO_D03_BANDS = [
  {y: 44, radius: 9.5, height: 2.4, tilt: 0.1, turns: 1, role: 0, segments: 26, gain: 1.2},
  {y: 51.5, radius: 7.2, height: 1.7, tilt: -0.14, turns: -2, role: 1, segments: 20, gain: 1.2},
  {y: 59.6, radius: 6, height: 2.1, tilt: 0.08, turns: 1, role: 0, segments: 18, gain: 1.3},
  {y: 68.6, radius: 3.6, height: 1.3, tilt: -0.1, turns: -1, role: 0, segments: 12, gain: 1.4},
] as const;

/**
 * Drone routes: closed ellipses (centre, half sizes in x and z, a rise of `bob` metres along the lap), a whole
 * number of laps per loop. `corridor` flies between the facades (|x| under 10); the others pass over the roofs
 * and behind the buildings, so only the stretch over the avenue shows.
 */
export const TOKYO_D03_ROUTES = [
  {name: 'corridor', centre: [0, 38, -62], halfX: 8.6, halfZ: 16, bob: 3, turns: 2, drones: 5, role: 0},
  {name: 'roofs', centre: [0, 47, -88], halfX: 17, halfZ: 20, bob: 4, turns: 1, drones: 6, role: 0},
  {name: 'tower', centre: [-1, 56, -104], halfX: 22, halfZ: 14, bob: 5, turns: -1, drones: 6, role: 1},
  {name: 'far', centre: [2, 64, -130], halfX: 30, halfZ: 18, bob: 6, turns: 1, drones: 7, role: 0},
] as const;
/** A trail: this many points behind the head, over this many metres of the route. */
export const TOKYO_D03_TRAIL = {points: 40, metres: 8} as const;

/** A fixed pseudo-random share in [0, 1) from three integers: no clock and no `Math.random()`. */
const share = (a: number, b: number, c: number) => {
  let h = (Math.imul(a + 11, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 3, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith; uniform vec3 uCobalt; uniform vec3 uGlowCool; uniform vec3 uGlowWarm; uniform float uPhase;
  varying vec3 vDir;
  float d03Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float d03Noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(d03Hash(i), d03Hash(i + vec2(1.0, 0.0)), f.x), mix(d03Hash(i + vec2(0.0, 1.0)), d03Hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float d03Fbm(vec2 p) {
    float amplitude = 0.5; float sum = 0.0;
    for (int octave = 0; octave < 5; octave++) { sum += amplitude * d03Noise(p); p = p * 2.03 + vec2(17.3, 9.1); amplitude *= 0.5; }
    return sum;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float e = max(dir.y, 0.0);
    // Navy overhead (the background colour prop, lifted a little by the cobalt) down to a dim cobalt at the roofs.
    vec3 sky = mix(uCobalt * 0.4, uZenith + uCobalt * 0.1, smoothstep(0.02, 0.5, e));
    // City glow, held back: the holograms are the light of this direction, not the sky.
    vec3 glowColor = mix(uGlowWarm, uGlowCool, smoothstep(0.0, 0.2, e));
    vec3 glow = glowColor * 0.13 * exp(-e / 0.14);
    // Low clouds drifting on a closed circle, barely lit from below.
    float cloud = smoothstep(0.42, 0.76, d03Fbm(dir.xz / (e + 0.12) * 7.0 + 0.3 * vec2(cos(uPhase), sin(uPhase))));
    vec3 cloudColor = sky * 0.6 + mix(uGlowWarm, uGlowCool, 0.6) * (0.02 + 0.1 * exp(-e / 0.28));
    vec3 color = mix(sky + glow, cloudColor + glow * 0.6, cloud * 0.8);
    // The slot of sky that reaches the street beside the tower crosses the calm centre of the frame: dim it.
    color *= mix(0.18, 1.0, smoothstep(0.12, 0.42, e));
    // Stay under the bloom threshold: the sky is a field, not a light.
    gl_FragColor = vec4(min(color, vec3(0.9)), 1.0);
  }
`;

// An abstract block glyph: a 4 x 6 grid of squares, on or off by the id of its cell. No real character.
const GLYPH = /* glsl */ `
  const float TAU = 6.28318530718;
  float d03Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float d03Glyph(vec2 cell, vec2 id) {
    vec2 block = floor(cell * vec2(4.0, 6.0));
    float inside = step(0.2, cell.x) * step(cell.x, 0.8) * step(0.16, cell.y) * step(cell.y, 0.84);
    return step(0.5, d03Hash(block + id * 13.7)) * inside;
  }
`;
const UV_VERTEX = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const COLUMN_FRAGMENT = /* glsl */ `
  uniform float uPhase; uniform vec2 uGrid; uniform float uStreams; uniform float uSeed; uniform float uGain;
  uniform vec3 uColor; uniform vec3 uWhite;
  varying vec2 vUv;
  ${GLYPH}
  void main() {
    float turn = uPhase / TAU;
    vec2 grid = vUv * uGrid;
    vec2 id = floor(grid); vec2 cell = fract(grid);
    // Each cell swaps its glyph four times per loop, on its own beat.
    float beat = mod(floor(4.0 * turn + 4.0 * d03Hash(id + uSeed)), 4.0);
    float glyph = d03Glyph(cell, id + vec2(uSeed, beat * 7.0));
    // A bright head runs down each glyph column a whole number of times per loop, with a fading tail above it.
    float run = fract(id.y / uGrid.y + uStreams * turn + d03Hash(vec2(id.x, uSeed)));
    float tail = pow(run, 3.0);
    float head = smoothstep(0.9, 1.0, run) * glyph;
    // The translucent sheet: scan lines climbing twice per loop and a thin frame on both edges.
    float scan = 0.7 + 0.3 * sin(TAU * (vUv.y * uGrid.y * 3.0 - 2.0 * turn));
    float frame = step(vUv.x, 0.03) + step(0.97, vUv.x);
    float fade = smoothstep(0.0, 0.07, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
    // Away from the head a glyph is a ghost: the wall behind the sheet stays readable.
    float alpha = (glyph * (0.07 + 0.8 * tail) + 0.035 * scan + 0.16 * frame) * fade;
    vec3 color = mix(uColor, uWhite, head * 0.7) * (1.0 + 0.3 * head);
    gl_FragColor = vec4(color * uGain, clamp(alpha, 0.0, 1.0));
  }
`;

const BAND_FRAGMENT = /* glsl */ `
  uniform float uPhase; uniform float uTurns; uniform float uSegments; uniform float uSeed; uniform float uGain;
  uniform vec3 uColor; uniform vec3 uWhite;
  varying vec2 vUv;
  ${GLYPH}
  void main() {
    // The pattern turns around the tower a whole number of times per loop.
    float around = fract(vUv.x + uTurns * uPhase / TAU);
    float segment = floor(around * uSegments);
    float along = fract(around * uSegments);
    // Two segments in three carry a glyph; a ruler of ticks runs along the lower edge, a solid line on each rim.
    float lit = step(0.34, d03Hash(vec2(segment, uSeed)));
    float glyph = lit * d03Glyph(vec2(along, (vUv.y - 0.28) / 0.5), vec2(segment, uSeed)) * step(0.28, vUv.y) * step(vUv.y, 0.78);
    float ticks = step(0.5, fract(around * uSegments * 4.0)) * step(0.08, vUv.y) * step(vUv.y, 0.2);
    float rim = step(0.93, vUv.y) + step(vUv.y, 0.05);
    float marker = step(0.86, d03Hash(vec2(segment, uSeed + 3.0))) * step(0.28, vUv.y) * step(vUv.y, 0.78);
    float alpha = glyph * 0.85 + ticks * 0.45 + rim * 0.9 + marker * 0.5 + 0.07;
    // The far half is seen from inside, through the near one: dimmer.
    alpha *= gl_FrontFacing ? 1.0 : 0.4;
    vec3 color = mix(uColor, uWhite, max(rim * 0.35, marker * 0.6));
    gl_FragColor = vec4(color * uGain, clamp(alpha, 0.0, 1.0));
  }
`;

const DRONE_VERTEX = /* glsl */ `
  // orbit: centre and half size in x; shape: half size in z, rise, laps per loop, place on the lap (0..1);
  // trail: 0 at the head to 1 at the end of the trail, and the angle the whole trail spans.
  attribute vec4 orbit; attribute vec4 shape; attribute vec2 trail; attribute vec3 tint;
  uniform float uPhase; uniform vec3 uWhite;
  varying vec3 vColor; varying float vAlpha;
  const float TAU = 6.28318530718;
  void main() {
    float angle = shape.z * uPhase + TAU * shape.w - sign(shape.z) * trail.x * trail.y;
    vec3 place = vec3(orbit.x + orbit.w * cos(angle), orbit.y + shape.y * sin(angle), orbit.z + shape.x * sin(angle));
    float head = step(trail.x, 0.001);
    vColor = mix(tint * 1.5, uWhite * 2.2, head);
    vAlpha = mix(0.75 * pow(1.0 - trail.x, 1.6), 1.0, head);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
    gl_PointSize = mix(mix(3.6, 1.8, trail.x), 6.0, head);
  }
`;
const DRONE_FRAGMENT = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float alpha = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(vColor, alpha * vAlpha);
  }
`;

export const createTokyoDirectionD03 = ({scene, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d03';
  const roles = palette.colors.map(linearRole);
  const cool = roles[0]!;
  const warm = roles[2]!;
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const cobalt = linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT));
  const phase = {value: 0};
  const vector = (rgb: Rgb, gain = 1) => new THREE.Vector3(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);
  const hologram = {transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false} as const;

  // Sky: a dome around the camera, drawn first and behind everything; the haze does not touch it.
  const zenith = new THREE.Color();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    uniforms: {
      uZenith: {value: zenith}, uCobalt: {value: vector(cobalt)}, uGlowCool: {value: vector(cool)}, uGlowWarm: {value: vector(warm)},
      uPhase: phase,
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.renderOrder = -1000; dome.frustumCulled = false;
  group.add(dome);

  // Glyph columns, each on a dark bracket from the wall with a lit emitter strip under the sheet.
  const column = TOKYO_D03_COLUMN;
  const brackets = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    // Not a light: a fifth of the haze colour, and the haze still covers it.
    new THREE.MeshBasicMaterial({color: new THREE.Color(palette.fog).multiplyScalar(0.2)}),
    TOKYO_D03_COLUMNS.length * 2,
  );
  const emitters = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({fog: false}), TOKYO_D03_COLUMNS.length * 2);
  const matrix = new THREE.Matrix4();
  const tone = new THREE.Color();
  const box = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    matrix.makeScale(sx, sy, sz).setPosition(x, y, z);
    mesh.setMatrixAt(index, matrix);
  };
  TOKYO_D03_COLUMNS.forEach((item, index) => {
    const color = roles[item.role]!;
    const height = item.top - item.bottom;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(column.width, height), new THREE.ShaderMaterial({
      uniforms: {
        uPhase: phase, uGrid: {value: new THREE.Vector2(item.cols, item.rows)}, uStreams: {value: item.streams},
        uSeed: {value: 1 + index * 5}, uGain: {value: item.gain}, uColor: {value: vector(color)}, uWhite: {value: vector(white)},
      },
      vertexShader: UV_VERTEX, fragmentShader: COLUMN_FRAGMENT, ...hologram,
    }));
    sheet.position.set(item.side * column.x, (item.bottom + item.top) / 2, item.z);
    group.add(sheet);
    // Brackets from the wall to the outer edge of the sheet, under and over it.
    const reach = column.wall - (column.x - column.width / 2);
    const middle = item.side * (column.wall - reach / 2);
    [item.bottom - 0.2, item.top + 0.2].forEach((y, end) => {
      box(brackets, index * 2 + end, middle, y, item.z, reach, 0.3, 0.4);
      box(emitters, index * 2 + end, item.side * column.x, y + (end === 0 ? 0.17 : -0.17), item.z + 0.05, column.width, 0.06, 0.34);
      emitters.setColorAt(index * 2 + end, tone.setRGB(color[0] * 1.5 * item.gain, color[1] * 1.5 * item.gain, color[2] * 1.5 * item.gain));
    });
  });
  group.add(brackets, emitters);

  // Data bands around the central tower.
  TOKYO_D03_BANDS.forEach((band, index) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(band.radius, band.radius, band.height, 96, 1, true), new THREE.ShaderMaterial({
      uniforms: {
        uPhase: phase, uTurns: {value: band.turns}, uSegments: {value: band.segments}, uSeed: {value: 2 + index * 3},
        uGain: {value: band.gain}, uColor: {value: vector(roles[band.role]!)}, uWhite: {value: vector(white)},
      },
      vertexShader: UV_VERTEX, fragmentShader: BAND_FRAGMENT, ...hologram,
    }));
    mesh.position.set(TOKYO_D03_TOWER.x, band.y, TOKYO_D03_TOWER.z);
    mesh.rotation.set(band.tilt * 0.5, 0, band.tilt);
    group.add(mesh);
  });

  // Drones: a head and a trail of points per drone, placed on its route in the vertex shader.
  const orbits: number[] = [];
  const shapes: number[] = [];
  const trails: number[] = [];
  const tints: number[] = [];
  TOKYO_D03_ROUTES.forEach((route, index) => {
    const span = TOKYO_D03_TRAIL.metres / ((route.halfX + route.halfZ) / 2);
    const color = roles[route.role]!;
    for (let drone = 0; drone < route.drones; drone++) {
      const place = (drone + 0.7 * share(index, drone, 31)) / route.drones;
      for (let point = 0; point <= TOKYO_D03_TRAIL.points; point++) {
        orbits.push(route.centre[0], route.centre[1], route.centre[2], route.halfX);
        shapes.push(route.halfZ, route.bob, route.turns, place);
        trails.push(point / TOKYO_D03_TRAIL.points, span);
        tints.push(color[0], color[1], color[2]);
      }
    }
  });
  const droneGeometry = new THREE.BufferGeometry();
  droneGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(trails.length / 2 * 3), 3));
  droneGeometry.setAttribute('orbit', new THREE.Float32BufferAttribute(orbits, 4));
  droneGeometry.setAttribute('shape', new THREE.Float32BufferAttribute(shapes, 4));
  droneGeometry.setAttribute('trail', new THREE.Float32BufferAttribute(trails, 2));
  droneGeometry.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
  const drones = new THREE.Points(droneGeometry, new THREE.ShaderMaterial({
    uniforms: {uPhase: phase, uWhite: {value: vector(white)}},
    vertexShader: DRONE_VERTEX, fragmentShader: DRONE_FRAGMENT, transparent: true, depthWrite: false, fog: false,
  }));
  drones.frustumCulled = false;
  group.add(drones);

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
