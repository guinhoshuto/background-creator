import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {z} from 'zod';
import type {TokyoFutureLoopProps} from '../TokyoFutureLoop';
import {getTokyoMotion} from './motion';
import {createTokyoRainField} from './rain';
import {createTokyoFilmPass, createTokyoFog, wetRoadShader} from './effects';
import {tokyoReflectionTargetSize} from './road';
import {addTokyoStreetDebris} from './details';
import {createTokyoSignFace} from './signs';
import {createTokyoSignRain} from './sign-rain';
import {addTokyoPropSurfaces} from './prop-art';
import {addTokyoPaperLanterns} from './lanterns';
import {applyTokyoWeathering} from './weathering';
import {getTokyoPalette, getTokyoSignColor, retintTokyoMaterial} from './palette';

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

export type TokyoScene = {
  draw: (frame: number, duration: number, props: Pick<TokyoFutureLoopProps, 'rain' | 'atmosphere' | 'glow' | 'cameraMotion' | 'backgroundColor' | 'weathering' | 'cinematic' | 'filmGrain'>) => void;
  dispose: () => void;
};

export const createTokyoScene = async ({canvas, width, height, modelUrl, signsUrl, detailsUrl, seed, colors}: {
  canvas: HTMLCanvasElement; width: number; height: number;
  modelUrl: string; signsUrl: string; detailsUrl: string; seed: number; colors: readonly string[];
}): Promise<TokyoScene> => {
  // Light colours come from the palette roles; a refused palette fails before any loading.
  const palette = getTokyoPalette(colors);
  // Asset loading happens before GPU allocation, so a missing build cannot leak a renderer.
  const [gltf, signResponse, detailResponse] = await Promise.all([new GLTFLoader().loadAsync(modelUrl), fetch(signsUrl), fetch(detailsUrl)]);
  if (!signResponse.ok) throw new Error(`Sign anchors returned HTTP ${signResponse.status}.`);
  const signs = z.array(signSchema).parse(await signResponse.json())
    .map((sign) => ({...sign, color: getTokyoSignColor(palette, sign.color)}));
  if (!detailResponse.ok) throw new Error(`Street details returned HTTP ${detailResponse.status}.`);
  const details = z.array(propSurfaceSchema).parse(await detailResponse.json());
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
  const weathering = applyTokyoWeathering(gltf.scene);
  addTokyoStreetDebris(scene, seed);
  addTokyoPropSurfaces(scene, details);
  addTokyoPaperLanterns(scene);
  const fog = createTokyoFog(scene, palette);
  scene.add(new THREE.HemisphereLight('#8DAAC8', '#25303B', 1.8));
  const moonlight = new THREE.DirectionalLight('#85AACA', 2.4);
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

  const signRain: ReturnType<typeof createTokyoSignRain>[] = [];
  signs.forEach((sign, i) => {
    const face = createTokyoSignFace(sign, i);
    const material = new THREE.MeshBasicMaterial({map: face.texture, color: new THREE.Color().setScalar(face.brightness)});
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(sign.width, sign.height), material);
    panel.position.fromArray(sign.position); panel.rotation.y = sign.rotationY ?? 0;
    scene.add(panel);
    if (sign.position[2] > -30) signRain.push(createTokyoSignRain(panel, sign, seed + i * 71));
  });
  ([[-7.8, 0], [7.8, -4], [-7.8, -27], [7.8, -48]] as const).forEach(([x, z], i) => {
    const light = new THREE.PointLight(palette.lights[i], 145, 26, 2);
    light.position.set(x, 4.8, z); scene.add(light);
  });

  const mirror = tokyoReflectionTargetSize(width, height);
  const road = new Reflector(new THREE.PlaneGeometry(90, 310), {
    textureWidth: mirror.width, textureHeight: mirror.height, clipBias: 0.003, multisample: 4,
    shader: wetRoadShader,
  });
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.012, -100);
  scene.add(road);
  const roadMaterial = road.material as THREE.ShaderMaterial;

  const rain = createTokyoRainField(scene, seed, height, palette.rainTints);

  const steamMap = vaporTexture();
  const steam = Array.from({length: 12}, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: steamMap, color: palette.steam[i < 6 ? 0 : 1], transparent: true, depthWrite: false}));
    scene.add(sprite); return sprite;
  });

  const target = new THREE.WebGLRenderTarget(width, height, {type: THREE.HalfFloatType, samples: 4});
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.62, 0.7, 1.0);
  const output = new OutputPass();
  const film = createTokyoFilmPass(width, height, palette);
  composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(output); composer.addPass(film);
  return {
    draw(frame, duration, props) {
      const motion = getTokyoMotion(frame, duration, props.cameraMotion);
      camera.position.set(motion.cameraX, motion.cameraY, motion.cameraZ);
      camera.lookAt(0, 10, -40);
      scene.background = new THREE.Color(props.backgroundColor);
      (scene.fog as THREE.FogExp2).density = props.atmosphere * 0.012;
      fog.draw(motion.phase, props.atmosphere);
      weathering.setAmount(props.weathering);
      roadMaterial.uniforms.weathering!.value = props.weathering;
      film.uniforms.phase!.value = motion.phase;
      film.uniforms.amount!.value = props.cinematic;
      film.uniforms.grain!.value = props.filmGrain;
      roadMaterial.uniforms.phase!.value = motion.phase;
      bloom.strength = props.glow;
      rain.draw(motion.phase, props.rain, props.atmosphere);
      signRain.forEach((surface) => surface.draw(motion.phase, props.rain, props.atmosphere));
      emissives.forEach(({material, value}) => {material.emissiveIntensity = value * motion.neon;});
      steam.forEach((sprite, i) => {
        const p = motion.phase + i * Math.PI / 3;
        const side = i < 6 ? -1 : 1;
        sprite.position.set(side * (6.7 + Math.sin(p) * 0.25), 0.65 + (i % 6) * 0.23 + Math.sin(p) * 0.18, (side < 0 ? -8 : -31) + Math.cos(p) * 0.6);
        sprite.scale.set(2.1 + Math.sin(p) * 0.15, 1.9 + (i % 3) * 0.3, 1);
        sprite.material.opacity = (0.19 + 0.05 * Math.cos(p)) * props.atmosphere;
      });
      // Fixed delta: there is no clock, accumulation, temporal blur or frame history.
      composer.render(0);
    },
    dispose() {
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
