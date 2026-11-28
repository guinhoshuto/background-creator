import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {z} from 'zod';
import type {TokyoFutureLoopProps} from '../TokyoFutureLoop';
import {
  createTokyoSignLife, createTokyoSteam, getTokyoCableSway, getTokyoMotion, getTokyoSignLevel, getTokyoSteamState,
  TOKYO_CABLE_VERTEX, TOKYO_CABLES, TOKYO_LOOP_SECONDS, TOKYO_STEAM, tokyoSignFrameIndex,
} from './motion';
import {createTokyoRainField} from './rain';
import {createTokyoFilmPass, createTokyoFog, createWetRoadShader} from './effects';
import {tokyoReflectionTargetSize} from './road';
import {addTokyoStreetDebris} from './details';
import {createTokyoSignFace, tokyoSignFinish} from './signs';
import {createTokyoSignRain} from './sign-rain';
import {addTokyoPropSurfaces} from './prop-art';
import {addTokyoPaperLanterns} from './lanterns';
import {applyTokyoWeathering} from './weathering';
import {getTokyoPalette, getTokyoSignColor, retintTokyoMaterial} from './palette';
import {
  getTokyoStreetLightLevel, linearRole, pickTokyoSignHalos, TOKYO_AMBIENT, TOKYO_LAMP_HALO, TOKYO_NEON_BODY, TOKYO_SIGN_HALO, TOKYO_STREET_LIGHT,
  tokyoLampHaloOpacity, tokyoLampHalos, tokyoLampHaloTexels, tokyoLightSign, tokyoShaderLights, tokyoSignHaloOpacity, tokyoSignHaloTexels,
  tokyoStreetLightColors, tokyoStreetLights,
} from './lights';
import {createTokyoDirections} from './directions/index';

const signSchema = z.object({
  position: z.tuple([z.number(), z.number(), z.number()]),
  width: z.number().positive(), height: z.number().positive(),
  text: z.string(), color: z.string(), vertical: z.boolean(),
  rotationY: z.number().optional(),
});
const propSurfaceSchema = z.object({
  kind: z.enum(['drinks', 'coffee', 'locker', 'poster', 'menu', 'awning']),
  position: z.tuple([z.number(), z.number(), z.number()]),
  width: z.number().positive(), height: z.number().positive(),
  variant: z.number().int(), rotationY: z.number().optional(),
});
const vaporTexture = () => {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#a4bbc480'); gradient.addColorStop(0.4, '#92adb432'); gradient.addColorStop(1, '#92adb400');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
};

/** Adds a patch to a material's shader after any hook it already has (the weathering), with its own program key. */
const hookTokyoMaterial = (
  material: THREE.Material, key: string, patch: (shader: Parameters<THREE.Material['onBeforeCompile']>[0]) => void,
) => {
  const previousCompile = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    patch(shader);
  };
  material.customProgramCacheKey = () => `${baseKey}|${key}`;
  material.needsUpdate = true;
};
const replaceOnce = (source: string, chunk: string, replacement: string) => {
  if (source.split(chunk).length !== 2) throw new Error(`Tokyo street motion expected one ${chunk} in the shader.`);
  return source.replace(chunk, replacement);
};

export type TokyoScene = {
  // `direction` is QA only and never in a preset: the offline preview sends none, and a missing value is `none`.
  draw: (frame: number, duration: number, props: Partial<Pick<TokyoFutureLoopProps, 'direction'>> & Pick<TokyoFutureLoopProps, 'rain' | 'atmosphere' | 'glow' | 'cameraMotion' | 'backgroundColor' | 'weathering' | 'cinematic' | 'filmGrain' | 'signFlicker' | 'wind' | 'litWindows'>) => void;
  dispose: () => void;
};

export const createTokyoScene = async ({canvas, width, height, modelUrl, signsUrl, detailsUrl, seed, colors, loopSeconds = TOKYO_LOOP_SECONDS}: {
  canvas: HTMLCanvasElement; width: number; height: number;
  modelUrl: string; signsUrl: string; detailsUrl: string; seed: number; colors: readonly string[];
  /** Length of the loop the scene is drawn for: frames divided by fps. */
  loopSeconds?: number;
}): Promise<TokyoScene> => {
  // Light colours come from the palette roles; a refused palette fails before any loading.
  const palette = getTokyoPalette(colors);
  // Asset loading happens before GPU allocation, so a missing build cannot leak a renderer.
  const [gltf, signResponse, detailResponse] = await Promise.all([new GLTFLoader().loadAsync(modelUrl), fetch(signsUrl), fetch(detailsUrl)]);
  if (!signResponse.ok) throw new Error(`Sign anchors returned HTTP ${signResponse.status}.`);
  const anchors = z.array(signSchema).parse(await signResponse.json());
  const signs = anchors
    .map((sign) => ({...sign, color: getTokyoSignColor(palette, sign.color)}));
  if (!detailResponse.ok) throw new Error(`Street details returned HTTP ${detailResponse.status}.`);
  const details = z.array(propSurfaceSchema).parse(await detailResponse.json());
  // Street light: the lights of the luminous signs and, under them, the four steady fill lights. One list feeds walls, rain, asphalt and mist.
  const lightSigns = anchors.map((anchor) => tokyoLightSign(anchor, tokyoSignFinish(anchor.text)));
  const streetLights = tokyoStreetLights(lightSigns);
  const streetLevels = {value: streetLights.map(() => 1)};
  const roleColors = [linearRole(palette.colors[0]), linearRole(palette.colors[1]), linearRole(palette.colors[2])] as const;
  const fillColors = palette.lights.map(linearRole);
  const streetColors = tokyoStreetLightColors(streetLights, roleColors, fillColors);
  const streetSpill = {lights: tokyoShaderLights(streetLights, streetColors), levels: streetLevels};
  await document.fonts.ready;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: false, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1); renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  // Fail on compilation errors instead of silently exporting a black scene.
  renderer.debug.onShaderError = (gl, program) => {throw new Error(gl.getProgramInfoLog(program) || 'Tokyo shader compilation failed.');};
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#08131D');
  scene.fog = new THREE.FogExp2(palette.fog, 0.011);
  const camera = new THREE.PerspectiveCamera(52, width / height, 0.15, 420);
  scene.add(gltf.scene);
  const weathering = applyTokyoWeathering(gltf.scene, palette.windows.map(linearRole));
  addTokyoStreetDebris(scene, seed);
  addTokyoPropSurfaces(scene, details);
  const lanterns = addTokyoPaperLanterns(scene, loopSeconds);
  const fog = createTokyoFog(scene, palette, streetSpill);
  scene.add(new THREE.HemisphereLight('#8DAAC8', '#25303B', TOKYO_AMBIENT.sky));
  const moonlight = new THREE.DirectionalLight('#85AACA', TOKYO_AMBIENT.moon);
  moonlight.position.set(-30, 65, 25); scene.add(moonlight);
  const fill = new THREE.DirectionalLight('#5C919D', 0.8);
  fill.position.set(20, 16, -75); scene.add(fill);

  const emissives: {material: THREE.MeshStandardMaterial; value: number}[] = [];
  const neonMaterials = new Set<string>();
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material instanceof THREE.MeshStandardMaterial && !emissives.some((item) => item.material === material)) {
        material.roughness = Math.max(0.4, material.roughness);
        // Neon tubes move with their role; on the base palette the baked colours stay untouched.
        const emissive = retintTokyoMaterial(palette, material.name, [material.emissive.r, material.emissive.g, material.emissive.b]);
        const body = retintTokyoMaterial(palette, material.name, [material.color.r, material.color.g, material.color.b]);
        if (emissive && body) {
          material.emissive.setRGB(emissive[0], emissive[1], emissive[2], THREE.LinearSRGBColorSpace);
          material.color.setRGB(body[0], body[1], body[2], THREE.LinearSRGBColorSpace);
          neonMaterials.add(material.name);
        }
        if (material.emissiveIntensity > 0 && material.emissive.getHex() !== 0) {
          emissives.push({material, value: material.emissiveIntensity});
        }
      }
    }
  });
  for (const name of Object.keys(palette.emissives)) {
    if (!neonMaterials.has(name)) throw new Error(`The city model has no ${name} material. Run npm run build:tokyo.`);
  }

  // The luminous frame of a sign is part of a neon batch of the city model, not of its panel: tag the frame
  // vertices with their sign, so a frame breathes and fails with the face it surrounds. The same tag dims the body
  // of a frame under the street lights; the rest of the batch (awning strips, facade trims, lamp heads) keeps its own.
  const signLevels = {value: signs.map(() => 1)};
  const cableSway = {value: TOKYO_CABLES.bundles.map(() => new THREE.Vector2())};
  let framedSigns = 0;
  let cableBatches = 0;
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (object.material.name.startsWith('emit_')) {
      const position = object.geometry.getAttribute('position');
      const tags = new Float32Array(position.count);
      const tagged = new Set<number>();
      for (let vertex = 0; vertex < position.count; vertex++) {
        tags[vertex] = tokyoSignFrameIndex([position.getX(vertex), position.getY(vertex), position.getZ(vertex)], signs);
        if (tags[vertex]! >= 0) tagged.add(tags[vertex]!);
      }
      framedSigns += tagged.size;
      object.geometry.setAttribute('tokyoSign', new THREE.BufferAttribute(tags, 1));
      hookTokyoMaterial(object.material, 'tokyo-sign-frame', (shader) => {
        shader.uniforms.uTokyoSignLevel = signLevels;
        shader.uniforms.uTokyoFrameBody = {value: TOKYO_NEON_BODY};
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\nattribute float tokyoSign;\nvarying float vTokyoSign;');
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvTokyoSign = tokyoSign;');
        shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', `#include <common>\nuniform float uTokyoSignLevel[${signs.length}];\nuniform float uTokyoFrameBody;\nvarying float vTokyoSign;`);
        shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (vTokyoSign > -0.5) totalEmissiveRadiance *= uTokyoSignLevel[int(vTokyoSign + 0.5)];
          if (vTokyoSign > -0.5) diffuseColor.rgb *= uTokyoFrameBody;`);
      });
    }
    if (object.material.name === 'metal') {
      // The overhead cables are the only metal inside their boxes (counted in the model): sway them in place.
      cableBatches++;
      hookTokyoMaterial(object.material, 'tokyo-cable-sway', (shader) => {
        shader.uniforms.uTokyoCableSway = cableSway;
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', `#include <common>\n${TOKYO_CABLE_VERTEX}`);
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\ntransformed += tokyoCableOffset(position);');
      });
    }
  });
  if (framedSigns === 0 || cableBatches !== 1) throw new Error('The city model has no sign frames or no metal batch for the cables. Run npm run build:tokyo.');

  const signRain: ReturnType<typeof createTokyoSignRain>[] = [];
  const signLife = createTokyoSignLife(
    signs.map((sign) => ({z: sign.position[2], finish: tokyoSignFinish(sign.text)})), seed, loopSeconds,
  );
  const panels = signs.map((sign, i) => {
    const face = createTokyoSignFace(sign, i);
    const material = new THREE.MeshBasicMaterial({map: face.texture, color: new THREE.Color().setScalar(face.brightness)});
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(sign.width, sign.height), material);
    panel.position.fromArray(sign.position); panel.rotation.y = sign.rotationY ?? 0;
    scene.add(panel);
    if (sign.position[2] > -30) signRain.push(createTokyoSignRain(panel, sign, seed + i * 71));
    return {material, brightness: face.brightness};
  });
  // One point light per street light: the sign lights and the four fills. The count never changes: a failing sign dims its light.
  const pointLights = streetLights.map((street, i) => {
    const color = new THREE.Color().setRGB(streetColors[i]![0], streetColors[i]![1], streetColors[i]![2], THREE.LinearSRGBColorSpace);
    const light = new THREE.PointLight(color, street.intensity, street.range, TOKYO_STREET_LIGHT.decay);
    light.position.fromArray(street.position); scene.add(light);
    return light;
  });

  const mirror = tokyoReflectionTargetSize(width, height);
  const road = new Reflector(new THREE.PlaneGeometry(90, 310), {
    textureWidth: mirror.width, textureHeight: mirror.height, clipBias: 0.003, multisample: 4,
    shader: createWetRoadShader(streetSpill.lights),
  });
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.012, -100);
  scene.add(road);
  const roadMaterial = road.material as THREE.ShaderMaterial;
  // The Reflector clones its uniforms: hand it the array the scene writes.
  roadMaterial.uniforms.uTokyoStreetLevel = streetLevels;

  const rain = createTokyoRainField(scene, seed, height, palette.rainTints, loopSeconds, {lights: streetLights, levels: streetLevels});

  const steamMap = vaporTexture();
  const steam = createTokyoSteam(seed).map((puff) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: steamMap, color: new THREE.Color(palette.steamBody[puff.tint]).multiplyScalar(TOKYO_STEAM.gain), transparent: true, depthWrite: false,
    }));
    scene.add(sprite); return {puff, sprite};
  });
  // Haze around the luminous signs near the camera: the same soft sprite, in the sign colour, in normal blending.
  // A mask cuts the face out of it: the haze shows past the frame and the panel keeps its black. The haze of a tube
  // sign sits towards the road and is dense enough to wash the wall beside the sign in its colour.
  const halos = pickTokyoSignHalos(lightSigns).map((halo) => {
    const mask = new THREE.DataTexture(tokyoSignHaloTexels(halo), TOKYO_SIGN_HALO.mask, TOKYO_SIGN_HALO.mask);
    mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: steamMap, color: new THREE.Color(signs[halo.index]!.color).multiplyScalar(halo.gain), transparent: true, depthWrite: false,
      alphaMap: mask,
    }));
    sprite.position.fromArray(halo.position); sprite.scale.set(halo.width, halo.height, 1);
    scene.add(sprite); return {halo, sprite};
  });
  // Glare of the street luminaires: a soft disc by each, in the colour of its fill light, in normal blending. It veils
  // the picture as the bloom it replaces did, so it takes no depth test and no wall cuts an edge into it; the faces of
  // the signs in its disc are cut out of its texture instead, and those signs stay legible.
  const lampHalos = tokyoLampHalos(lightSigns).map((halo) => {
    const lampMap = new THREE.DataTexture(tokyoLampHaloTexels(halo), TOKYO_LAMP_HALO.mask, TOKYO_LAMP_HALO.mask);
    lampMap.magFilter = THREE.LinearFilter; lampMap.minFilter = THREE.LinearFilter; lampMap.needsUpdate = true;
    const glare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: lampMap, color: new THREE.Color().setRGB(...fillColors[halo.fill]!, THREE.LinearSRGBColorSpace).multiplyScalar(halo.gain), transparent: true, depthWrite: false, depthTest: false,
    }));
    glare.position.fromArray(halo.position); glare.scale.set(halo.size, halo.size, 1);
    scene.add(glare); return {halo, glare};
  });

  const target = new THREE.WebGLRenderTarget(width, height, {type: THREE.HalfFloatType, samples: 4});
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.62, 0.7, 1.0);
  const output = new OutputPass();
  const film = createTokyoFilmPass(width, height, palette);
  composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(output); composer.addPass(film);
  // Art-direction studies (QA only): nothing is built until a frame asks for a direction other than none.
  const directions = createTokyoDirections({scene, city: gltf.scene, camera, palette});
  return {
    draw(frame, duration, props) {
      const motion = getTokyoMotion(frame, duration, props.cameraMotion);
      camera.position.set(motion.cameraX, motion.cameraY, motion.cameraZ);
      camera.lookAt(0, 10, -40);
      scene.background = new THREE.Color(props.backgroundColor);
      (scene.fog as THREE.FogExp2).density = props.atmosphere * 0.012;
      fog.draw(motion.phase, props.atmosphere);
      weathering.setAmount(props.weathering);
      weathering.setLitWindows(props.litWindows);
      roadMaterial.uniforms.weathering!.value = props.weathering;
      film.uniforms.phase!.value = motion.phase;
      film.uniforms.amount!.value = props.cinematic;
      film.uniforms.grain!.value = props.filmGrain;
      roadMaterial.uniforms.phase!.value = motion.phase;
      bloom.strength = props.glow;
      rain.draw(motion.phase, props.rain, props.atmosphere);
      signRain.forEach((surface) => surface.draw(motion.phase, props.rain, props.atmosphere));
      emissives.forEach(({material, value}) => {material.emissiveIntensity = value * motion.neon;});
      signLife.forEach((life, i) => {
        const level = getTokyoSignLevel(life, motion.phase, props.signFlicker);
        signLevels.value[i] = level;
        panels[i]!.material.color.setScalar(panels[i]!.brightness * level);
      });
      streetLights.forEach((street, i) => {
        const level = getTokyoStreetLightLevel(street, signLevels.value);
        streetLevels.value[i] = level;
        pointLights[i]!.intensity = street.intensity * level;
      });
      halos.forEach(({halo, sprite}) => {
        sprite.material.opacity = tokyoSignHaloOpacity(halo, props.atmosphere, signLevels.value[halo.index]!);
      });
      lampHalos.forEach(({halo, glare}) => {glare.material.opacity = tokyoLampHaloOpacity(halo, props.atmosphere);});
      lanterns.draw(motion.phase, props.wind);
      cableSway.value.forEach((uniform, bundle) => {
        const sway = getTokyoCableSway(bundle, motion.phase, props.wind);
        uniform.set(sway.z, sway.y);
      });
      steam.forEach(({puff, sprite}) => {
        const state = getTokyoSteamState(puff, motion.phase);
        sprite.position.set(state.x, state.y, state.z);
        sprite.scale.set(state.scale, state.scale, 1);
        sprite.material.opacity = state.opacity * props.atmosphere;
      });
      directions.draw(props.direction ?? 'none', {phase: motion.phase, backgroundColor: props.backgroundColor});
      // Fixed delta: there is no clock, accumulation, temporal blur or frame history.
      composer.render(0);
    },
    dispose() {
      directions.dispose();
      const textures = new Set<THREE.Texture>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments || object instanceof THREE.Sprite) {
          if ('geometry' in object) object.geometry.dispose();
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            materials.add(material);
            for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
          }
        }
      });
      textures.forEach((texture) => texture.dispose()); materials.forEach((material) => material.dispose());
      weathering.dispose(); road.dispose(); bloom.dispose(); output.dispose(); film.dispose(); composer.dispose(); renderer.dispose();
      renderer.forceContextLoss();
    },
  };
};
