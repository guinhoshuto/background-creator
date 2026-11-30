import * as THREE from 'three';
import {
  createTokyoRain, getTokyoDropState, getTokyoImpactState, getTokyoSplashState, tokyoDropExposure, tokyoStreakDimming,
  TOKYO_CROWN, TOKYO_LOOP_SECONDS, TOKYO_RING, TOKYO_STREAK,
} from './motion';
import {tokyoPuddleMask, tokyoSurfaceNoise} from './effects';
import {tokyoShaderLights, tokyoStreetLightColor, tokyoStreetLightGlsl, type TokyoStreetLight} from './lights';
import type {TokyoPalette} from './palette';

const RAIN_BASE = 'vec3(0.16, 0.22, 0.28)';
/** A GLSL float literal: always with a decimal point, without binary rounding tails. */
const f = (value: number) => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
};

/**
 * Rain is seen mostly where the street lighting catches it. No luminous white overlay. The lights are
 * the street lights (`lights.ts`: the sign lights and the fill lights), each with the rain tints of its palette roles.
 */
export const tokyoRainLight = (tints: TokyoPalette['rainTints'], lights: readonly TokyoStreetLight[] = []) => /* glsl */ `${
  tokyoStreetLightGlsl('tokyoStreetRain', tokyoShaderLights(lights, lights.map((light) => tokyoStreetLightColor(light, tints))), 'rain')}
    vec3 rainLight(vec3 p) {
      return ${RAIN_BASE} + tokyoStreetRain(p);
    }
    // Only what the street lights add: a gain on it leaves rain away from the signs as dark as it was.
    vec3 rainGlow(vec3 p) {
      return rainLight(p) - ${RAIN_BASE};
    }
  `;

/**
 * The three rain shaders. Their numbers come from TOKYO_STREAK, TOKYO_RING and TOKYO_CROWN in motion.ts,
 * where tokyoStreakFootprint, tokyoRingCoverage, tokyoRingGain and tokyoCrownWetness repeat the arithmetic.
 */
export const tokyoRainShaders = (tints: TokyoPalette['rainTints'], lights: readonly TokyoStreetLight[] = []) => {
  const light = tokyoRainLight(tints, lights);
  const ringLine = (radius: string) =>
    `(1.0 - smoothstep(${f((TOKYO_RING.strokePx - 1) / 2)}, ${f((TOKYO_RING.strokePx + 1) / 2)}, abs(r - ${radius}) / slope))`;
  return {
    streakVertex: /* glsl */ `
      attribute vec3 dropCenter;
      attribute vec2 dropTail;
      attribute float dropWidth, dropAlpha;
      uniform float viewportHeight, fogDensity;
      varying vec2 streakUv;
      varying float visibility;
      varying vec3 tint;
      ${light}
      void main() {
        vec4 head = modelViewMatrix * vec4(dropCenter, 1.0);
        vec3 trail = (modelViewMatrix * vec4(dropTail, 0.0, 0.0)).xyz;
        vec2 across = normalize(vec2(trail.y, -trail.x));
        float depth = max(0.1, -head.z);
        float nearPresence = 1.0 - smoothstep(${f(TOKYO_STREAK.nearFrom)}, ${f(TOKYO_STREAK.nearTo)}, depth);
        // A slightly longer exposure follows the same fall/wind vector in the sparse near field.
        trail *= 1.0 + nearPresence * ${f(TOKYO_STREAK.nearLength)};
        float pixelSize = 2.0 * depth / (projectionMatrix[1][1] * viewportHeight);
        float defocus = 1.0 + (1.0 - smoothstep(${f(TOKYO_STREAK.defocusFrom)}, ${f(TOKYO_STREAK.defocusTo)}, depth)) * ${f(TOKYO_STREAK.defocusGain)};
        float physicalWidth = dropWidth * (1.0 + nearPresence * ${f(TOKYO_STREAK.nearWidth)});
        // Near streaks get a wider, softer raster footprint; distant ones stay thin.
        float width = max(physicalWidth * defocus, pixelSize * mix(${f(TOKYO_STREAK.farFloorPx)}, ${f(TOKYO_STREAK.nearFloorPx)}, nearPresence));
        // Conserve coverage for subpixel drops, without losing the thin ones close to the lens.
        float coverage = max(min(1.0, physicalWidth / width), ${f(TOKYO_STREAK.minCoverage)} * nearPresence);
        visibility = dropAlpha * (1.0 + nearPresence * ${f(TOKYO_STREAK.nearAlpha)}) * coverage
          * exp(-fogDensity * fogDensity * depth * depth);
        vec3 point = head.xyz + trail * uv.y;
        point.xy += across * position.x * width;
        gl_Position = projectionMatrix * vec4(point, 1.0);
        streakUv = uv;
        tint = (rainLight(dropCenter) + rainGlow(dropCenter) * nearPresence * ${f(TOKYO_STREAK.lightGain - 1)})
          * (1.0 + nearPresence * ${f(TOKYO_STREAK.nearTint)});
      }
    `,
    streakFragment: /* glsl */ `
      uniform float amount;
      varying vec2 streakUv;
      varying float visibility;
      varying vec3 tint;
      void main() {
        float across = streakUv.x * 2.0 - 1.0;
        float core = exp(-across * across * ${f(TOKYO_STREAK.sharpness)});
        float taper = smoothstep(0.0, 0.12, streakUv.y)
          * (1.0 - smoothstep(0.42, 1.0, streakUv.y));
        gl_FragColor = vec4(tint, core * taper * visibility * amount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    ringVertex: /* glsl */ `
      attribute vec3 impactCenter;
      attribute float impactRadius, impactAlpha, impactAge;
      uniform float fogDensity;
      varying vec2 rippleUv;
      varying vec2 waterPosition;
      varying float visibility, age;
      varying vec3 tint;
      ${light}
      void main() {
        rippleUv = uv * 2.0 - 1.0;
        vec3 p = impactCenter + vec3(rippleUv.x, 0.0, rippleUv.y) * impactRadius;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        waterPosition = p.xz;
        visibility = impactAlpha * exp(-fogDensity * fogDensity * view.z * view.z);
        age = impactAge;
        tint = rainLight(p);
      }
    `,
    ringFragment: /* glsl */ `
      uniform float amount;
      varying vec2 rippleUv;
      varying vec2 waterPosition;
      varying float visibility, age;
      varying vec3 tint;
      ${tokyoSurfaceNoise}
      ${tokyoPuddleMask}
      void main() {
        float r = length(rippleUv);
        float aa = max(fwidth(r), 0.018);
        // Distance to the ring line in screen pixels: the stroke keeps its width at a grazing angle.
        float slope = max(length(vec2(dFdx(r), dFdy(r))), 0.0001);
        // A ring too small for its stroke fades instead of becoming a bright dot.
        float gain = clamp(${f(TOKYO_RING.conserve)} / aa, ${f(TOKYO_RING.conserveFloor)}, 1.0);
        float ring = ${ringLine('0.76')} * gain;
        float inner = ${ringLine('0.43')} * gain * smoothstep(0.12, 0.35, age) * 0.3;
        // Side lighting catches one rim more strongly; the water is not a uniformly luminous circle.
        float crestLight = 0.82 + 0.36 * smoothstep(-0.6, 0.6, rippleUv.x);
        // A short central dimple accompanies the first expanding wave.
        float dimple = exp(-r * r * 70.0) * (1.0 - smoothstep(0.0, 0.22, age)) * 0.55;
        float water = smoothstep(0.28, 0.76, tokyoPuddle(waterPosition));
        gl_FragColor = vec4(tint, ((ring + inner) * crestLight + dimple) * visibility * amount * water);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    crownVertex: /* glsl */ `
      attribute vec3 crownCenter;
      attribute vec2 crownSize;
      attribute float crownAlpha;
      uniform float fogDensity;
      varying vec2 crownUv;
      varying vec2 waterPosition;
      varying float visibility;
      varying vec3 tint;
      ${light}
      void main() {
        // Upright in the world and turned to the camera: it keeps its height at a grazing angle.
        vec4 base = modelViewMatrix * vec4(crownCenter, 1.0);
        vec3 up = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        vec3 point = base.xyz + vec3(position.x * 0.5 * crownSize.x, 0.0, 0.0) + up * uv.y * crownSize.y;
        gl_Position = projectionMatrix * vec4(point, 1.0);
        crownUv = vec2(position.x, uv.y);
        waterPosition = crownCenter.xz;
        visibility = crownAlpha * exp(-fogDensity * fogDensity * base.z * base.z);
        tint = rainLight(crownCenter) + rainGlow(crownCenter) * ${f(TOKYO_STREAK.lightGain - 1)};
      }
    `,
    crownFragment: /* glsl */ `
      uniform float amount;
      varying vec2 crownUv;
      varying vec2 waterPosition;
      varying float visibility;
      varying vec3 tint;
      ${tokyoSurfaceNoise}
      ${tokyoPuddleMask}
      void main() {
        float side = abs(crownUv.x);
        float rise = crownUv.y;
        // Two soft arms opening upward, and a glint where the drop met the road.
        float arm = (side - 0.55 * rise) * 4.0;
        float arms = exp(-arm * arm) * (1.0 - rise * 0.5)
          * smoothstep(0.0, 0.1, rise) * (1.0 - smoothstep(0.8, 1.0, rise));
        float glint = exp(-(crownUv.x * crownUv.x * 6.0 + rise * rise * 30.0));
        float edge = 1.0 - smoothstep(0.75, 1.0, side);
        float water = smoothstep(0.28, 0.76, tokyoPuddle(waterPosition));
        // Dry asphalt still throws a weaker crown; rings stay on standing water only.
        gl_FragColor = vec4(tint, (arms + glint) * edge * visibility * amount * mix(${f(TOKYO_CROWN.dryFloor)}, 1.0, water));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };
};

/** Soft, metre-sized streaks: distant rain gets thinner instead of staying one pixel wide. */
export const createTokyoRainField = (
  scene: THREE.Scene, seed: number, height: number, tints: TokyoPalette['rainTints'], loopSeconds = TOKYO_LOOP_SECONDS,
  street: {lights: readonly TokyoStreetLight[]; levels: {value: number[]}} = {lights: [], levels: {value: []}},
) => {
  const drops = createTokyoRain(seed, loopSeconds);
  // The alpha a longer exposure costs is a property of the drop, not of the frame.
  const dimming = drops.map((drop) => tokyoStreakDimming(tokyoDropExposure(drop, loopSeconds)));
  const centers = new Float32Array(drops.length * 3);
  const tails = new Float32Array(drops.length * 2);
  const alphas = new Float32Array(drops.length);
  const impacts = new Float32Array(drops.length * 3);
  const impactAlphas = new Float32Array(drops.length);
  const radii = new Float32Array(drops.length);
  const ages = new Float32Array(drops.length);
  const crownSizes = new Float32Array(drops.length * 2);
  const crownAlphas = new Float32Array(drops.length);

  const quad = () => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.instanceCount = drops.length;
    return geometry;
  };
  const dynamic = (array: Float32Array, itemSize: number) =>
    new THREE.InstancedBufferAttribute(array, itemSize).setUsage(THREE.DynamicDrawUsage);
  const shaders = tokyoRainShaders(tints, street.lights);
  const add = (name: string, geometry: THREE.InstancedBufferGeometry, material: THREE.ShaderMaterial) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    scene.add(mesh);
  };

  const geometry = quad();
  geometry.setAttribute('dropCenter', dynamic(centers, 3));
  geometry.setAttribute('dropTail', dynamic(tails, 2));
  geometry.setAttribute('dropAlpha', dynamic(alphas, 1));
  geometry.setAttribute('dropWidth', new THREE.InstancedBufferAttribute(new Float32Array(drops.map((drop) => drop.width)), 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {amount: {value: 0.55}, viewportHeight: {value: height}, fogDensity: {value: 0.011}, uTokyoStreetLevel: street.levels},
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: shaders.streakVertex, fragmentShader: shaders.streakFragment,
  });
  add('tokyo-rain-streaks', geometry, material);

  const impactGeometry = quad();
  impactGeometry.setAttribute('impactCenter', dynamic(impacts, 3));
  impactGeometry.setAttribute('impactRadius', dynamic(radii, 1));
  impactGeometry.setAttribute('impactAlpha', dynamic(impactAlphas, 1));
  impactGeometry.setAttribute('impactAge', dynamic(ages, 1));
  const impactMaterial = new THREE.ShaderMaterial({
    uniforms: {amount: {value: 0.55}, fogDensity: {value: 0.011}, uTokyoStreetLevel: street.levels},
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: shaders.ringVertex, fragmentShader: shaders.ringFragment,
  });
  add('tokyo-rain-rings', impactGeometry, impactMaterial);

  const crownGeometry = quad();
  crownGeometry.setAttribute('crownCenter', dynamic(impacts, 3));
  crownGeometry.setAttribute('crownSize', dynamic(crownSizes, 2));
  crownGeometry.setAttribute('crownAlpha', dynamic(crownAlphas, 1));
  const crownMaterial = new THREE.ShaderMaterial({
    uniforms: {amount: {value: 0.55}, fogDensity: {value: 0.011}, uTokyoStreetLevel: street.levels},
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: shaders.crownVertex, fragmentShader: shaders.crownFragment,
  });
  add('tokyo-rain-crowns', crownGeometry, crownMaterial);

  return {
    draw(phase: number, amount: number, atmosphere: number) {
      for (const each of [material, impactMaterial, crownMaterial]) {
        each.uniforms.amount!.value = amount;
        each.uniforms.fogDensity!.value = atmosphere * 0.012;
      }
      for (let i = 0; i < drops.length; i++) {
        const state = getTokyoDropState(drops[i]!, phase, loopSeconds);
        centers.set([state.x, state.y, state.z], i * 3);
        tails.set([state.tailX, state.tailY], i * 2);
        alphas[i] = state.opacity * dimming[i]!;
        const impact = getTokyoImpactState(drops[i]!, phase, loopSeconds);
        impacts.set([impact.x, 0.025, impact.z], i * 3);
        radii[i] = impact.radius;
        impactAlphas[i] = impact.opacity;
        ages[i] = impact.age;
        const crown = getTokyoSplashState(drops[i]!, phase, loopSeconds);
        crownSizes.set([crown.width, crown.height], i * 2);
        crownAlphas[i] = crown.opacity;
      }
      for (const name of ['dropCenter', 'dropTail', 'dropAlpha']) geometry.attributes[name]!.needsUpdate = true;
      for (const name of ['impactCenter', 'impactRadius', 'impactAlpha', 'impactAge']) impactGeometry.attributes[name]!.needsUpdate = true;
      for (const name of ['crownCenter', 'crownSize', 'crownAlpha']) crownGeometry.attributes[name]!.needsUpdate = true;
    },
  };
};
