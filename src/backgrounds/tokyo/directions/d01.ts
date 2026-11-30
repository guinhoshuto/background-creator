// Look d01 "Lit district": a navy-to-cobalt sky with city glow under low clouds, the central tower as a lit
// landmark and the distant towers with window grids and red warning lights on masts. No screen, no hologram, no
// air traffic, no roof billboard and nothing on the avenue: the street keeps its own signs and light. Plain
// Three.js by coordinate (numbers from the city generator). Layout and animation are the pure functions below;
// every motion is a whole number of cycles of `phase`.
import * as THREE from 'three';
import {linearRole} from '../lights';
import {TOKYO_BEACON, TOKYO_SCREEN_WHITE, TOKYO_SKY_COBALT, tokyoRoleColor} from '../palette';
import type {TokyoDirectionContext, TokyoDirectionLayer} from './index';
import {
  createTokyoBeacons, createTokyoDarkBars, createTokyoGlowBars, createTokyoSkyDome, disposeTokyoLook, readTokyoConcreteCorners,
  TOKYO_SKYLINE, TOKYO_TOWER, tokyoBeaconMast, tokyoShare, tokyoSkylineBoxes, tokyoSkylineWindows,
  type TokyoBar, type TokyoGlowBar,
} from './shared';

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

/** `tone` is the cold white role of the palette (`TOKYO_SCREEN_WHITE`) or one of its window tones (1 or 2). */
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

export const createTokyoDirectionD01 = ({scene, city, camera, palette}: TokyoDirectionContext): TokyoDirectionLayer => {
  const group = new THREE.Group();
  group.name = 'tokyo-direction-d01';
  const roles = palette.colors.map(linearRole);
  const white = linearRole(tokyoRoleColor(palette, TOKYO_SCREEN_WHITE));
  const windows = palette.windows.map(linearRole);
  const phase = {value: 0};
  const dome = createTokyoSkyDome({phase, cobalt: linearRole(tokyoRoleColor(palette, TOKYO_SKY_COBALT)), glowCool: roles[0]!, glowWarm: roles[2]!});
  group.add(dome.mesh);

  const glow: TokyoGlowBar[] = [];
  const dark: TokyoBar[] = [];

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
    },
    dispose() {
      disposeTokyoLook(scene, group);
    },
  };
};
