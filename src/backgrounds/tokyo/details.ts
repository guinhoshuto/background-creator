import * as THREE from 'three';
import {createSeededRandom} from '../../loop';

/**
 * Sign wear in metres, so a mark is the same size on every panel whatever its canvas: rain
 * trails 2 to 12 mm wide and 2 to 25 cm long, scratches 4 to 8 mm wide that drop up to 3 cm,
 * and fasteners 6 cm in from each corner.
 */
export const SIGN_WEAR = {
  streaks: 150,
  streakWidth: [0.002, 0.012],
  streakHeight: [0.02, 0.25],
  streakPeak: 0.25,
  scratches: 22,
  scratchWidth: [0.004, 0.008],
  scratchDrop: 0.03,
  boltInset: 0.06,
  boltRadius: 0.016,
} as const;

/**
 * Printed acrylic signs collect scratches, rain trails and dirt around their fasteners.
 * `texelsPerMetre` is the canvas width over the panel width. Each trail fades in from its top
 * and out to its tail: flat rectangles in fixed texels read as bricks on the tall blades.
 * The seeded draws keep their order (position, opacity, width, length), so a trail stays where
 * it was on each sign.
 */
export const ageTokyoSign = (ctx: CanvasRenderingContext2D, width: number, height: number, seed: number, texelsPerMetre: number) => {
  const random = createSeededRandom(seed + 8053);
  const texels = (range: readonly [number, number], t: number) => (range[0] + (range[1] - range[0]) * t) * texelsPerMetre;
  for (let i = 0; i < SIGN_WEAR.streaks; i++) {
    const x = random() * width, y = random() * height;
    const alpha = 0.07 + random() * 0.19;
    const streakWidth = texels(SIGN_WEAR.streakWidth, random());
    const streakHeight = texels(SIGN_WEAR.streakHeight, random());
    const trail = ctx.createLinearGradient(0, y, 0, y + streakHeight);
    trail.addColorStop(0, 'rgba(2,9,13,0)');
    trail.addColorStop(SIGN_WEAR.streakPeak, `rgba(2,9,13,${alpha})`);
    trail.addColorStop(1, 'rgba(2,9,13,0)');
    ctx.fillStyle = trail;
    ctx.fillRect(x, y, streakWidth, streakHeight);
  }
  for (let i = 0; i < SIGN_WEAR.scratches; i++) {
    const startX = random() * width, startY = random() * height;
    ctx.strokeStyle = i % 3 ? '#020a1048' : '#b1c0b22c';
    ctx.lineWidth = texels(SIGN_WEAR.scratchWidth, random()); ctx.beginPath(); ctx.moveTo(startX, startY);
    ctx.lineTo(startX + (random() - 0.5) * width * 0.18, startY + random() * SIGN_WEAR.scratchDrop * texelsPerMetre); ctx.stroke();
  }
  const edge = Math.min(width, height) * 0.13;
  for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
    const grime = ctx.createRadialGradient(x!, y!, 0, x!, y!, edge * 2.7);
    grime.addColorStop(0, '#080907bf'); grime.addColorStop(1, '#08090700');
    ctx.fillStyle = grime; ctx.fillRect(0, 0, width, height);
  }
  const inset = SIGN_WEAR.boltInset * texelsPerMetre, radius = SIGN_WEAR.boltRadius * texelsPerMetre;
  for (const x of [inset, width - inset]) for (const y of [inset, height - inset]) {
    ctx.fillStyle = '#1b2627'; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7c8780'; ctx.lineWidth = radius * 0.3;
    ctx.beginPath(); ctx.moveTo(x - radius * 0.6, y); ctx.lineTo(x + radius * 0.6, y); ctx.stroke();
  }
};

/** A little accumulated paper and grit in the gutters, held against the ground. */
export const addTokyoStreetDebris = (scene: THREE.Scene, seed: number) => {
  const random = createSeededRandom(seed + 9091);
  const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
  const material = new THREE.MeshStandardMaterial({color: '#9c9784', roughness: 0.97, side: THREE.DoubleSide});
  const debris = new THREE.InstancedMesh(geometry, material, 76);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 76; i++) {
    const side = i % 2 ? -1 : 1;
    const paper = i % 5 === 0;
    dummy.position.set(side * (5.7 + random() * 1.05), 0.038 + random() * 0.008, 10 - random() * 80);
    dummy.rotation.set(-Math.PI / 2, 0, random() * Math.PI * 2);
    dummy.scale.set(paper ? 0.15 + random() * 0.18 : 0.03 + random() * 0.08, paper ? 0.21 + random() * 0.18 : 0.06 + random() * 0.10, 1);
    dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix);
    debris.setColorAt(i, new THREE.Color(paper ? '#8a8974' : '#3a3025').multiplyScalar(0.7 + random() * 0.5));
  }
  scene.add(debris);
};
