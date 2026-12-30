import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {isDeepStrictEqual} from 'node:util';
import {getCheckerboardScene, checkerboardLoopSchema} from '../src/backgrounds/CheckerboardLoop';
import {christmasLoopSchema, getChristmasScene} from '../src/backgrounds/ChristmasLoop';
import {getCobwebScene, cobwebLoopSchema} from '../src/backgrounds/CobwebLoop';
import {cornerStoreLoopSchema} from '../src/backgrounds/CornerStoreLoop';
import {getLateSignalScene, lateSignalLoopSchema} from '../src/backgrounds/LateSignalLoop';
import {getCornerStoreScene} from '../src/backgrounds/corner-store/scene';
import {sunSurveyLoopSchema} from '../src/backgrounds/SunSurveyLoop';
import {surveyScene} from '../src/overlays/sun-survey/horizon';
import {cutPasteZineLoopSchema} from '../src/backgrounds/CutPasteZineLoop';
import {getCutPasteZineScene} from '../src/backgrounds/cut-paste-zine/scene';
import {getDotGridScene, dotGridLoopSchema} from '../src/backgrounds/DotGridLoop';
import {getGalaxyScene, galaxyLoopSchema} from '../src/backgrounds/GalaxyLoop';
import {getGrooveScene, grooveLoopSchema} from '../src/backgrounds/GrooveLoop';
import {SUNDAY_GROOVE_SCENES, sundayGrooveLoopSchema} from '../src/backgrounds/SundayGrooveLoop';
import {getSundayGrooveScene} from '../src/backgrounds/sunday-groove/scene';
import {getTerminalGridScene, terminalGridLoopSchema} from '../src/backgrounds/TerminalGridLoop';
import {getGeometricScene, geometricLoopSchema} from '../src/backgrounds/GeometricLoop';
import {getGradientScene, gradientLoopSchema} from '../src/backgrounds/GradientLoop';
import {getHalloweenScene, halloweenLoopSchema} from '../src/backgrounds/HalloweenLoop';
import {getHauntedInteriorScene, hauntedInteriorLoopSchema} from '../src/backgrounds/HauntedInteriorLoop';
import {getHauntedMansionScene, hauntedMansionLoopSchema} from '../src/backgrounds/HauntedMansionLoop';
import {getKawaiiScene, kawaiiLoopSchema} from '../src/backgrounds/KawaiiLoop';
import {getParticleScene, particleLoopSchema} from '../src/backgrounds/ParticleLoop';
import {getStickerStageScene, stickerStageLoopSchema} from '../src/backgrounds/StickerStageLoop';
import {getSunburstScene, sunburstLoopSchema} from '../src/backgrounds/SunburstLoop';
import {getVaporwaveScene, vaporwaveLoopSchema} from '../src/backgrounds/VaporwaveLoop';
import {WATERCOLOR_SCENES, getWatercolorScene, watercolorLoopSchema} from '../src/backgrounds/WatercolorLoop';
import {WEBGL_EXPERIMENTS, getWebGLScene, webglLoopSchema} from '../src/backgrounds/WebGLLoop';
import {getWutheringWavesScene, wutheringWavesLoopSchema} from '../src/backgrounds/WutheringWavesLoop';
import {backgroundCatalog, getBackground} from '../src/catalog';
import {blockLoopSchema, getBlockScene} from '../src/overlays/block';
import {borderLoopSchema, getBorderScene} from '../src/overlays/border';
import {chatLoopSchema, getChatScene} from '../src/overlays/chat';
import {loopPhase} from '../src/loop';
import {getCompositionMetadata} from '../src/settings';
import {getSize, sizeProps} from '../src/sizes';

type Scene = Record<string, string | number>[];
/** Fields a scene checks elsewhere, because the element they belong to is not the thing that lasts. */
type SeamExempt = (element: Record<string, string | number>, key: string) => boolean;

const scenes: {
  id: string; sample: (input: unknown, frame: number, length: number) => Scene; seamExempt?: SeamExempt;
  /** A scene drawn in steps that rests across the seam: its last frame is its first on purpose. */
  restsAtSeam?: true;
  /** Two frames of 480 that show different drawings; 137 and 180 for a scene that never stops. */
  frames?: readonly [number, number];
}[] = [
  {
    id: 'WutheringWavesLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getWutheringWavesScene(wutheringWavesLoopSchema.parse(input), frame, length),
  },
  {
    id: 'WutheringWavesLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getWutheringWavesScene(wutheringWavesLoopSchema.parse({
        atmosphere: 1, resonance: 1, particleCount: 100, motion: 2, centerShade: 1,
        transparent: true, ...(input as object),
      }), frame, length),
  },
  {
    // The belt starts over at the end of a lap; its speed is checked in tests/corner-store-background.test.ts.
    id: 'CornerStoreLoop (store)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCornerStoreScene(cornerStoreLoopSchema.parse({scene: 'store', ...(input as object)}), frame, length),
    seamExempt: (element, key) => element.type === 'belt' && key === 'x',
  },
  {
    id: 'LateSignalLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getLateSignalScene(lateSignalLoopSchema.parse(input), frame, length),
  },
  {
    // The seal turns once a loop, so its angle starts over; its speed is checked with the belt's.
    id: 'CornerStoreLoop (waiting)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCornerStoreScene(cornerStoreLoopSchema.parse({scene: 'waiting', ...(input as object)}), frame, length),
    seamExempt: (element, key) => element.type === 'seal' && key === 'angle',
  },
  {
    id: 'CornerStoreLoop (break)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCornerStoreScene(cornerStoreLoopSchema.parse({scene: 'break', ...(input as object)}), frame, length),
  },
  {
    id: 'CornerStoreLoop (ending)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCornerStoreScene(cornerStoreLoopSchema.parse({scene: 'ending', ...(input as object)}), frame, length),
  },
  {
    id: 'SunSurveyLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      surveyScene(sunSurveyLoopSchema.parse(input), frame, length),
  },
  {
    id: 'CutPasteZineLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCutPasteZineScene(cutPasteZineLoopSchema.parse(input), frame, length),
    restsAtSeam: true,
    frames: [137, 30],
  },
  {
    id: 'GradientLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGradientScene(gradientLoopSchema.parse(input), frame, length),
  },
  {
    id: 'ParticleLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getParticleScene(particleLoopSchema.parse(input), frame, length),
  },
  {
    id: 'GeometricLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGeometricScene(geometricLoopSchema.parse(input), frame, length),
  },
  {
    id: 'HalloweenLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getHalloweenScene(halloweenLoopSchema.parse(input), frame, length),
  },
  {
    id: 'HauntedInteriorLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getHauntedInteriorScene(hauntedInteriorLoopSchema.parse(input), frame, length),
  },
  {
    id: 'HauntedMansionLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getHauntedMansionScene(hauntedMansionLoopSchema.parse(input), frame, length),
  },
  {
    id: 'CobwebLoop',
    // The web geometry is frame-invariant and checked in tests/cobweb.test.ts; the shared
    // scans stay on scalars, so every field of every composition remains covered.
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCobwebScene(cobwebLoopSchema.parse(input), frame, length).map(({geometry, ...element}) => ({
        ...element,
        sheen: geometry?.sheen ?? 0,
        nodeCount: geometry?.nodes.length ?? 0,
      })),
  },
  {
    id: 'ChristmasLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getChristmasScene(christmasLoopSchema.parse(input), frame, length),
  },
  {
    // Every layer at its maximum, the lights and boughs at full swing and the alpha path on.
    id: 'ChristmasLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getChristmasScene(christmasLoopSchema.parse({
        baubleCount: 10, snowCount: 240, bokehCount: 48, sparkleCount: 60,
        sway: 1, lightGlow: 1, twinkle: 1, centerCalm: 1, transparent: true, ...(input as object),
      }), frame, length),
  },
  {
    id: 'SunburstLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getSunburstScene(sunburstLoopSchema.parse(input), frame, length),
    // The fan turns: at the seam a ray takes over the place, and the shape, of its neighbour.
    // The picture is continuous, the ray is not; tests/sunburst.test.ts checks the rotation
    // and the field that gives every place its shape. The layers that stay put keep the scan.
    seamExempt: (element, key) => element.kind === 'ray' && ['angle', 'halfWidth', 'opacity'].includes(key),
  },
  {
    id: 'StickerStageLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getStickerStageScene(stickerStageLoopSchema.parse(input), frame, length),
    // The stickers move on steps, eight poses a second: the pose changes between two whole frames at
    // every step, the seam's as well, so a millionth of the loop on each side of frame 0 measures a
    // step's smoothstep, not a drift. tests/sticker-stage.test.ts checks that the seam is a step like
    // any other (96 changes in 12 s, frame N = frame 0, the half frame the exact mean).
    seamExempt: (element, key) => element.kind === 'sticker' && ['angle', 'scale'].includes(key),
  },
  {
    id: 'KawaiiLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getKawaiiScene(kawaiiLoopSchema.parse(input), frame, length),
  },
  {
    // The floor and the sun cuts scroll, but they are listed by place, not by line: every
    // field of the scene keeps the scan, with no exemption.
    id: 'VaporwaveLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getVaporwaveScene(vaporwaveLoopSchema.parse(input), frame, length),
  },
  {
    // Every layer at its maximum, the sun centred (sunk, with its own cut band) and the alpha
    // path on: the WebM seam scan covers what the defaults leave out, and the periodicity scan,
    // which sets mp4 and gif, still covers the opaque path.
    id: 'VaporwaveLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getVaporwaveScene(vaporwaveLoopSchema.parse({
        speed: 12, starCount: 200, shootingStars: 3, palmCount: 3, shapeCount: 4, centerShade: 1, sunPosition: 0.5,
        transparent: true, ...(input as object),
      }), frame, length),
  },
  {
    // The dots scroll, but they are listed by place, like the vaporwave floor: every field of
    // the scene keeps the scan, with no exemption.
    id: 'DotGridLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getDotGridScene(dotGridLoopSchema.parse(input), frame, length),
  },
  {
    // The alternating rows need two rows to line up, and a diagonal closes both axes at once.
    id: 'DotGridLoop (alternating, diagonal)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getDotGridScene(dotGridLoopSchema.parse({
        layout: 'alternating', direction: 'up-left', speed: 90, dotSize: 20, spacing: 36, ...(input as object),
      }), frame, length),
  },
  {
    // The dust is listed by speck and each respawn is kept off the seam by the seed; the glitches
    // sit inside the cycle, so every field keeps the scan with no exemption.
    id: 'TerminalGridLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getTerminalGridScene(terminalGridLoopSchema.parse(input), frame, length),
  },
  {
    // The most dust and glitches the controls allow.
    id: 'TerminalGridLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getTerminalGridScene(terminalGridLoopSchema.parse({dustCount: 240, glitches: 6, ...(input as object)}), frame, length),
  },
  {
    // The squares scroll, but they are listed by place along the board's diagonals, like the
    // dots: every field of the scene keeps the scan, with no exemption.
    id: 'CheckerboardLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCheckerboardScene(checkerboardLoopSchema.parse(input), frame, length),
  },
  {
    // A tilted board sliding along its rows, whose step is two squares, not one diagonal.
    id: 'CheckerboardLoop (tilted, row)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getCheckerboardScene(checkerboardLoopSchema.parse({
        angle: -30, direction: 'left', speed: 90, squareSize: 48, ...(input as object),
      }), frame, length),
  },
  // A shader scene holds every moving uniform: the shared scans cover each experiment, at its
  // defaults and with every control at its maximum on the alpha path.
  ...WEBGL_EXPERIMENTS.flatMap((experiment) => [
    {
      id: `WebGLLoop (${experiment})`,
      sample: (input: unknown, frame: number, length: number): Scene =>
        getWebGLScene(webglLoopSchema.parse({experiment, ...(input as object)}), frame, length),
    },
    {
      id: `WebGLLoop (${experiment}, maximum controls)`,
      sample: (input: unknown, frame: number, length: number): Scene =>
        getWebGLScene(webglLoopSchema.parse({
          experiment, speed: 3, scale: 2, intensity: 2, centerFade: 1, transparent: true, ...(input as object),
        }), frame, length),
    },
  ]),
  // Each watercolour painting, at its defaults and with every control at its maximum on the alpha path.
  ...WATERCOLOR_SCENES.flatMap((scene) => [
    {
      id: `WatercolorLoop (${scene})`,
      sample: (input: unknown, frame: number, length: number): Scene =>
        getWatercolorScene(watercolorLoopSchema.parse({scene, ...(input as object)}), frame, length),
    },
    {
      id: `WatercolorLoop (${scene}, maximum controls)`,
      sample: (input: unknown, frame: number, length: number): Scene =>
        getWatercolorScene(watercolorLoopSchema.parse({
          scene, speed: 3, granulation: 1, paperTexture: 1, centerCalm: 1, transparent: true, ...(input as object),
        }), frame, length),
    },
  ]),
  // The galaxy print drifts in the shader: its scene holds the gas's circles and the twinkle's
  // cosines and sines, so every field keeps the scans.
  {
    id: 'GalaxyLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGalaxyScene(galaxyLoopSchema.parse(input), frame, length),
  },
  {
    id: 'GalaxyLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGalaxyScene(galaxyLoopSchema.parse({
        speed: 3, clouds: 1, stars: 1, twinkle: 1, centerCalm: 1, transparent: true, ...(input as object),
      }), frame, length),
  },
  // Both prints move by two clocks and a breath, all in the shader's uniforms.
  ...(['bands', 'flowers'] as const).map((pattern) => ({
    id: `GrooveLoop (${pattern})`,
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGrooveScene(grooveLoopSchema.parse({pattern, ...(input as object)}), frame, length),
  })),
  {
    id: 'GrooveLoop (maximum speed)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getGrooveScene(grooveLoopSchema.parse({pattern: 'flowers', speed: 3, transparent: true, ...(input as object)}), frame, length),
  },
  // The three screens of the listening room, over the Groove wallpaper. A petal, a record, a flower and a rainbow start over
  // once a loop on the same drawing (tests/sunday-groove-screens.test.ts).
  ...SUNDAY_GROOVE_SCENES.map((scene) => ({
    id: `SundayGrooveLoop (${scene})`,
    sample: (input: unknown, frame: number, length: number): Scene =>
      getSundayGrooveScene(sundayGrooveLoopSchema.parse({scene, ...(input as object)}), frame, length),
    seamExempt: (element: Record<string, string | number>, key: string) => (['petal', 'record', 'flower'].includes(String(element.type)) && key === 'angle') || (element.type === 'arcs' && key === 'shift'),
  })),
  // The sized overlays list every moving piece by place (dots, dashes, comets, sparks) and wrap
  // their sheens and embers only out of sight, so the scans run with no exemption. Their own
  // tests cover sizes, themes and the hole; here each runs at its defaults and at its busiest.
  {
    id: 'ChatLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getChatScene(chatLoopSchema.parse(input), frame, length),
  },
  {
    // Rising embers over a three-colour base, four colours flowing round the edge, the glow
    // breathing four times (as strong as the title still allows at that reach) and the halo at
    // the edge of the bleed.
    id: 'ChatLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getChatScene(chatLoopSchema.parse({
        fill: 'sparkles', fillRise: true, fillColors: ['#150B24', '#F97316', '#FACC15'],
        strokeMotion: 'gradient', strokeColors: ['#22D3EE', '#E879F9', '#A78BFA', '#FACC15'], strokeWidth: 3,
        glow: 24, glowStrength: 2, glowPulses: 4, halo: 32, ...(input as object),
      }), frame, length),
  },
  {
    id: 'BlockLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBlockScene(blockLoopSchema.parse(input), frame, length),
  },
  {
    // Scrolling stripes, marching ants over the dim track, a left bar with four glints per
    // cycle, the glow breathing four times and the halo filling the bleed.
    id: 'BlockLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBlockScene(blockLoopSchema.parse({
        fill: 'stripes', fillSpeed: 48, strokeMotion: 'dashes', accent: 'left', accentSheen: 4,
        glowPulses: 4, halo: 32, ...(input as object),
      }), frame, length),
  },
  {
    id: 'BorderLoop',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBorderScene(borderLoopSchema.parse(input), frame, length),
  },
  {
    // Scrolling dots in the band, colours flowing along both lines, gems breathing four times
    // and the glow pulsing: every moving part a border has, around the window.
    id: 'BorderLoop (maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBorderScene(borderLoopSchema.parse({
        fill: 'dots', fillColors: ['#0B0620', '#E879F9'], strokeMotion: 'gradient', lines: 2,
        corners: 'jewels', cornerPulses: 4, glowPulses: 4, ...(input as object),
      }), frame, length),
  },
  {
    // The round block: its text square, the accent arc and the glint going round the circle.
    id: 'BlockLoop (circle)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBlockScene(blockLoopSchema.parse({...sizeProps(getSize('circle')), ...(input as object)}), frame, length),
  },
  {
    id: 'BlockLoop (circle, maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBlockScene(blockLoopSchema.parse({
        ...sizeProps(getSize('circle')), fill: 'stripes', fillSpeed: 48, strokeMotion: 'dashes', accent: 'left', accentSheen: 4,
        glowPulses: 4, halo: 32, ...(input as object),
      }), frame, length),
  },
  {
    id: 'BorderLoop (circle)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBorderScene(borderLoopSchema.parse({...sizeProps(getSize('webcam-round')), ...(input as object)}), frame, length),
  },
  {
    id: 'BorderLoop (circle, maximum controls)',
    sample: (input: unknown, frame: number, length: number): Scene =>
      getBorderScene(borderLoopSchema.parse({
        ...sizeProps(getSize('webcam-round')), fill: 'dots', fillColors: ['#0B0620', '#E879F9'], strokeMotion: 'gradient', lines: 2,
        corners: 'jewels', cornerPulses: 4, glowPulses: 4, ...(input as object),
      }), frame, length),
  },
  // BorderLoop's mask mode (mask) is left out on purpose: it is one still PNG, so the scans'
  // "frames differ" and "the seed changes the scene" checks cannot hold. tests/border.test.ts runs
  // the same scans on it as a still (moving: false, seeded: false) instead of faking a motion.
];

for (const {id, sample, seamExempt, restsAtSeam, frames: [one, other] = [137, 180]} of scenes) {
  test(`${id}: seed and frame determine the scene independently of render order`, () => {
    const first = sample({seed: 42}, one, 480);
    sample({seed: -7}, 350, 480);
    assert.deepEqual(sample({seed: 42}, one, 480), first);
    assert.notDeepEqual(sample({seed: 43}, one, 480), first);
    assert.notDeepEqual(sample({seed: 42}, other, 480), first);
  });

  test(`${id}: complete cycles repeat exactly across durations, cadences, and seeds`, () => {
    for (const durationSeconds of [3.7, 8, 12.25]) {
      for (const outputFormat of ['mp4', 'webm', 'gif'] as const) {
        const {durationInFrames: length} = getCompositionMetadata({durationSeconds, outputFormat});
        for (const seed of [-7, 1, 2026]) {
          const props = {durationSeconds, outputFormat, seed};
          assert.deepEqual(sample(props, 0, length), sample(props, length, length));
          assert.deepEqual(sample(props, 17, length), sample(props, length + 17, length));
          assert.deepEqual(sample(props, length - 1, length), sample(props, -1, length));
          if (!restsAtSeam) {
            assert.notDeepEqual(sample(props, 0, length), sample(props, length - 1, length), 'Do not duplicate the first frame at the end');
            continue;
          }
          const first = sample(props, 0, length);
          assert.deepEqual(sample(props, length - 1, length), first, 'The scene rests across the seam');
          assert.ok(Array.from({length}, (_, frame) => frame).some((frame) => !isDeepStrictEqual(sample(props, frame, length), first)), 'Something moves in between');
        }
      }
    }
  });

  test(`${id}: position, size, opacity, and rotation have continuous seam velocity`, () => {
    const normalizedStep = 1e-6;
    for (const length of [185, 480, 735]) {
      for (const seed of [-7, 1, 2026]) {
        const beginning = sample({seed}, 0, length);
        const before = sample({seed}, length * (1 - normalizedStep), length);
        const after = sample({seed}, length * normalizedStep, length);
        assert.equal(before.length, beginning.length);
        assert.equal(after.length, beginning.length);

        for (let i = 0; i < beginning.length; i++) {
          for (const [key, value] of Object.entries(beginning[i]!)) {
            if (typeof value !== 'number' || seamExempt?.(beginning[i]!, key)) continue;
            const previous = before[i]![key];
            const next = after[i]![key];
            assert.equal(typeof previous, 'number');
            assert.equal(typeof next, 'number');
            const leftVelocity = (value - (previous as number)) / normalizedStep;
            const rightVelocity = ((next as number) - value) / normalizedStep;
            const tolerance = 0.1 + Math.max(Math.abs(leftVelocity), Math.abs(rightVelocity)) * 0.001;
            assert.ok(Number.isFinite(leftVelocity) && Number.isFinite(rightVelocity), `${id} ${i}.${key}: finite motion`);
            assert.ok(Math.abs(leftVelocity - rightVelocity) < tolerance, `${id} seed ${seed} ${i}.${key}: seam velocity ${leftVelocity} vs ${rightVelocity}`);
          }
        }
      }
    }
  });

  test(`${id}: elements keep valid dimensions and opacity throughout the cycle`, () => {
    for (const frame of [0, 1, 60, 120, 240, 359, 479]) {
      for (const element of sample({}, frame, 480)) {
        for (const value of Object.values(element)) {
          if (typeof value === 'number') assert.ok(Number.isFinite(value));
        }
        assert.ok(typeof element.opacity === 'number' && element.opacity >= 0 && element.opacity <= 1);
        for (const key of ['radius', 'radiusX', 'radiusY']) {
          if (key in element) assert.ok(typeof element[key] === 'number' && element[key] > 0);
        }
      }
    }
  });
}

test('composition schemas reject invalid custom controls and accept documented boundaries', () => {
  for (const input of [{scale: 0}, {scale: 3.01}, {intensity: -0.1}, {intensity: 2.01}]) {
    assert.equal(gradientLoopSchema.safeParse(input).success, false);
  }
  for (const input of [{count: 0}, {count: 601}, {count: 2.5}, {size: 0}, {size: 25}, {distribution: 'random'}]) {
    assert.equal(particleLoopSchema.safeParse(input).success, false);
  }
  for (const input of [{count: 0}, {count: 101}, {count: 2.5}, {scale: 0.1}, {scale: 3.01}]) {
    assert.equal(geometricLoopSchema.safeParse(input).success, false);
  }
  for (const input of [
    {webCount: -1}, {webCount: 5}, {webCount: 1.5}, {webCount: '4'},
    {strandCount: -1}, {strandCount: 25}, {strandCount: 1.5},
    {moteCount: -1}, {moteCount: 121}, {moteCount: 2.5},
    {spiderCount: -1}, {spiderCount: 4}, {spiderCount: 1.5},
    {dewIntensity: -0.01}, {dewIntensity: 1.01}, {dewIntensity: Number.POSITIVE_INFINITY},
    {mistIntensity: -0.01}, {mistIntensity: 1.01}, {mistIntensity: Number.NaN},
  ]) {
    assert.equal(cobwebLoopSchema.safeParse(input).success, false, JSON.stringify(input));
  }
  for (const input of [
    {rayCount: 5}, {rayCount: 49}, {rayCount: 12.5}, {rayCount: '20'},
    {rayWidth: 0.14}, {rayWidth: 0.81}, {rayWidth: Number.NaN},
    {swirl: -0.01}, {swirl: 1.01}, {spin: 2.5}, {spin: 25}, {spin: -25}, {spin: '3'},
    {coreFade: -0.01}, {coreFade: 1.01}, {coreShade: -0.01}, {coreShade: Number.POSITIVE_INFINITY},
  ]) {
    assert.equal(sunburstLoopSchema.safeParse(input).success, false, JSON.stringify(input));
  }
  for (const input of [
    {speed: -1}, {speed: 13}, {speed: 2.5}, {speed: '4'},
    {sunPosition: 0.09}, {sunPosition: 0.91}, {sunPosition: Number.NaN},
    {neonGlow: -0.01}, {neonGlow: 1.01}, {starCount: -1}, {starCount: 201}, {starCount: 1.5},
    {shootingStars: -1}, {shootingStars: 4}, {shootingStars: 0.5},
    {palmCount: -1}, {palmCount: 4}, {palmCount: 1.5}, {shapeCount: -1}, {shapeCount: 5}, {shapeCount: 2.5},
    {centerShade: -0.01}, {centerShade: 1.01}, {centerShade: Number.POSITIVE_INFINITY},
  ]) {
    assert.equal(vaporwaveLoopSchema.safeParse(input).success, false, JSON.stringify(input));
  }
  for (const input of [
    {direction: 'diagonal'}, {direction: 45}, {layout: 'hex'}, {layout: true},
    {dotSize: 0.99}, {dotSize: 96.01}, {dotSize: Number.NaN}, {dotSize: '10'},
    {spacing: 15.99}, {spacing: 240.01}, {spacing: Number.POSITIVE_INFINITY},
    {speed: -0.01}, {speed: 480.01}, {speed: Number.NaN}, {speed: '24'},
    {dotColor: 12}, {colors: ['#FFFFFF', '#000000']},
    {spacing: 16, speed: 480, direction: 'right'}, {spacing: 16, speed: 480, direction: 'down-left', outputFormat: 'gif'},
    {durationSeconds: 0.03, direction: 'left'},
  ]) {
    assert.equal(dotGridLoopSchema.strict().safeParse(input).success, false, JSON.stringify(input));
  }
  for (const input of [
    {direction: 'diagonal'}, {direction: 45},
    {angle: -45.01}, {angle: 45.01}, {angle: Number.NaN}, {angle: '15'},
    {squareSize: 15.99}, {squareSize: 480.01}, {squareSize: Number.POSITIVE_INFINITY}, {squareSize: '80'},
    {speed: -0.01}, {speed: 960.01}, {speed: Number.NaN}, {speed: '40'},
    {squareColor: 12}, {colors: ['#FFFFFF', '#000000']}, {backgroundColor: 'rgba(0, 0, 0, 0.5)'},
    {squareSize: 16, speed: 960, direction: 'right'}, {squareSize: 16, speed: 500, direction: 'down-left', outputFormat: 'gif'},
    {durationSeconds: 0.03, direction: 'left'},
  ]) {
    assert.equal(checkerboardLoopSchema.strict().safeParse(input).success, false, JSON.stringify(input));
  }
  assert.equal(gradientLoopSchema.safeParse({scale: 0.25, intensity: 2}).success, true);
  assert.equal(particleLoopSchema.safeParse({count: 600, size: 24, distribution: 'center'}).success, true);
  assert.equal(geometricLoopSchema.safeParse({count: 100, scale: 0.15}).success, true);
  for (const input of [
    {webCount: 0, strandCount: 0, moteCount: 0, spiderCount: 0, dewIntensity: 0, mistIntensity: 0},
    {webCount: 4, strandCount: 24, moteCount: 120, spiderCount: 3, dewIntensity: 1, mistIntensity: 1},
  ]) {
    assert.equal(cobwebLoopSchema.safeParse(input).success, true);
  }
  for (const input of [
    {rayCount: 6, rayWidth: 0.15, swirl: 0, spin: -24, coreFade: 0, coreShade: 0},
    {rayCount: 48, rayWidth: 0.8, swirl: 1, spin: 24, coreFade: 1, coreShade: 1},
  ]) {
    assert.equal(sunburstLoopSchema.safeParse(input).success, true);
  }
  for (const input of [
    {direction: 'right', layout: 'aligned', dotColor: 'rgba(255, 255, 255, 0.35)', dotSize: 1, spacing: 16, speed: 0},
    {direction: 'down-left', layout: 'alternating', dotColor: 'red', dotSize: 96, spacing: 240, speed: 480},
  ]) {
    assert.equal(dotGridLoopSchema.strict().safeParse(input).success, true, JSON.stringify(input));
  }
  for (const input of [
    {direction: 'right', angle: -45, squareColor: 'rgba(255, 255, 255, 0.14)', squareSize: 16, speed: 0},
    {direction: 'down-left', angle: 45, squareColor: 'red', squareSize: 480, speed: 960},
  ]) {
    assert.equal(checkerboardLoopSchema.strict().safeParse(input).success, true, JSON.stringify(input));
  }
  for (const input of [
    {speed: 0, sunPosition: 0.1, neonGlow: 0, starCount: 0, shootingStars: 0, palmCount: 0, shapeCount: 0, centerShade: 0},
    {speed: 12, sunPosition: 0.9, neonGlow: 1, starCount: 200, shootingStars: 3, palmCount: 3, shapeCount: 4, centerShade: 1},
  ]) {
    assert.equal(vaporwaveLoopSchema.safeParse(input).success, true);
  }
});

test('particle controls keep their element count and visible opacity for the entire cycle', () => {
  for (const distribution of ['uniform', 'center'] as const) {
    const props = particleLoopSchema.parse({count: 600, size: 24, distribution});
    for (const frame of [0, 120, 240, 479]) {
      const particles = getParticleScene(props, frame, 480);
      assert.equal(particles.length, 600);
      assert.ok(particles.every(({opacity, radius}) => opacity > 0 && opacity <= 1 && radius > 0));
    }
  }
});

test('catalog defaults and shipped presets pass the same schemas used by Studio and export', () => {
  const presets = [
    ['WutheringWavesLoop', 'wuthering-waves-azure-lotus.json'],
    ['WatercolorLoop', 'watercolor-flow.json'],
    ['WatercolorLoop', 'watercolor-valley.json'],
    ['WatercolorLoop', 'watercolor-koi.json'],
    ['GalaxyLoop', 'galaxy-cosmic.json'],
    ['GalaxyLoop', 'galaxy-candy.json'],
    ['GalaxyLoop', 'galaxy-ember.json'],
    ['GrooveLoop', 'groove-bands-orange-teal.json'],
    ['GrooveLoop', 'groove-bands-green-mustard.json'],
    ['GrooveLoop', 'groove-bands-tomato-pink.json'],
    ['GrooveLoop', 'groove-flowers-orange-teal.json'],
    ['GrooveLoop', 'groove-flowers-green-mustard.json'],
    ['GrooveLoop', 'groove-flowers-tomato-pink.json'],
    ['GradientLoop', 'gradient-aurora.json'],
    ['ParticleLoop', 'particles-alpha.json'],
    ['GeometricLoop', 'geometric-orbit.json'],
    ['HalloweenLoop', 'halloween-midnight.json'],
    ['HauntedInteriorLoop', 'halloween-haunted-interior.json'],
    ['HauntedMansionLoop', 'halloween-haunted-mansion.json'],
    ['KawaiiLoop', 'kawaii-constellation.json'],
    ['CobwebLoop', 'halloween-cobweb.json'],
    ['ChristmasLoop', 'christmas-gilded-garland.json'],
    ['SunburstLoop', 'sunburst-crimson.json'],
    ['SunburstLoop', 'sunburst-sand.json'],
    ['SunburstLoop', 'sunburst-ocean.json'],
    ['SunburstLoop', 'sunburst-moss.json'],
    ['VaporwaveLoop', 'vaporwave-horizon.json'],
    ['VaporwaveLoop', 'vaporwave-classic.json'],
    ['VaporwaveLoop', 'vaporwave-alpha.json'],
    ['DotGridLoop', 'dots-classic.json'],
    ['DotGridLoop', 'dots-alternating.json'],
    ['DotGridLoop', 'dots-alpha.json'],
    ['TerminalGridLoop', 'sand-terminal.json'],
    ['CheckerboardLoop', 'checkerboard-classic.json'],
    ['CheckerboardLoop', 'checkerboard-diamonds.json'],
    ['CheckerboardLoop', 'checkerboard-tilted.json'],
    ['CheckerboardLoop', 'checkerboard-alpha.json'],
    ['CheckerboardLoop', 'checker-club-strawberry-milk.json'],
    ['CheckerboardLoop', 'checker-club-matcha-latte.json'],
    ['CheckerboardLoop', 'checker-club-lavender-haze.json'],
    ['CheckerboardLoop', 'checker-club-butter-toast.json'],
    ['CheckerboardLoop', 'checker-club-mint-soda.json'],
    ['CheckerboardLoop', 'checker-club-peach-sunset.json'],
    ['CheckerboardLoop', 'checker-club-midnight.json'],
    ['CheckerboardLoop', 'checker-club-cocoa.json'],
    ['CheckerboardLoop', 'checker-club-grape-soda.json'],
    ['CheckerboardLoop', 'checker-club-ink-and-cream.json'],
    ['CheckerboardLoop', 'checker-club-cherry-cola.json'],
    ['CheckerboardLoop', 'checker-club-electric-lime.json'],
    ['CheckerboardLoop', 'checker-club-cotton-candy.json'],
    ['CheckerboardLoop', 'checker-club-cobalt-tile.json'],
    ['CheckerboardLoop', 'checker-club-punk-bunny.json'],
    ['CheckerboardLoop', 'checker-club-gothic-candy.json'],
    ['CheckerboardLoop', 'checker-club-pink-bonnet.json'],
    ['CheckerboardLoop', 'checker-club-cloud-puppy.json'],
    ['CheckerboardLoop', 'checker-club-pudding-cup.json'],
    ['CheckerboardLoop', 'checker-club-pond-frog.json'],
    ['CheckerboardLoop', 'checker-club-onyx.json'],
    ['CheckerboardLoop', 'checker-club-ruby.json'],
    ['CheckerboardLoop', 'checker-club-grid-ink.json'],
    ['CheckerboardLoop', 'checker-club-grid-paper.json'],
    ['CheckerboardLoop', 'checker-club-grid-blueprint.json'],
    ['CheckerboardLoop', 'checker-club-grid-pink.json'],
    ['CheckerboardLoop', 'checker-club-grid-red.json'],
    ['CheckerboardLoop', 'checker-club-grid-violet.json'],
    ['CheckerboardLoop', 'checker-club-grid-mint.json'],
    ['CheckerboardLoop', 'checker-club-grid-lime.json'],
    ['SunburstLoop', 'burst-01-soft-pink.json'],
    ['SunburstLoop', 'burst-02-bright-yellow.json'],
    ['SunburstLoop', 'burst-03-sky-blue.json'],
    ['SunburstLoop', 'burst-04-lilac.json'],
    ['SunburstLoop', 'burst-05-mint-green.json'],
    ['SunburstLoop', 'burst-06-orange-and-gold.json'],
    ['SunburstLoop', 'burst-07-red-and-yellow.json'],
    ['SunburstLoop', 'burst-08-deep-gold.json'],
    ['SunburstLoop', 'burst-09-multicolor-on-navy.json'],
    ['SunburstLoop', 'burst-10-black-and-white.json'],
    ['SunburstLoop', 'burst-11-neon-on-violet.json'],
    ['SunburstLoop', 'burst-12-pink-on-plum.json'],
    ['SunburstLoop', 'burst-13-hot-pink-and-lilac.json'],
    ['SunburstLoop', 'burst-14-bubblegum-pink.json'],
    ['SunburstLoop', 'burst-15-baby-blue.json'],
    ['SunburstLoop', 'burst-16-custard-yellow.json'],
    ['SunburstLoop', 'burst-17-leaf-green.json'],
    ['SunburstLoop', 'burst-18-red-on-blush.json'],
    ['SunburstLoop', 'sticker-pop.json'],
    ['SunburstLoop', 'sticker-pop-pink-burst.json'],
    ['CheckerboardLoop', 'sticker-pop-cream-grid.json'],
    ['StickerStageLoop', 'sticker-pop-pink-stage.json'],
    ['StickerStageLoop', 'sticker-pop-paper-stickers.json'],
    ['DoodleMazeLoop', 'back-page-doodles.json'],
    ['WildfireSmokeLoop', 'wildfire-smoke.json'],
    ['WildfireSmokeLoop', 'wildfire-smoke-sparks-corner.json'],
    ['WildfireSmokeLoop', 'wildfire-smoke-sparks-bottom.json'],
    ['TokyoFutureLoop', 'tokyo-after-rain.json'],
    ['TapeClubLoop', 'tape-club-signal.json'],
    ['TapeClubLoop', 'tape-club-feature.json'],
    ['TapeClubLoop', 'tape-club-waiting.json'],
    ['TapeClubLoop', 'tape-club-break.json'],
    ['TapeClubLoop', 'tape-club-ending.json'],
    ['CornerStoreLoop', 'corner-store-background.json'],
    ['LateSignalLoop', 'late-signal-desk.json'],
    ['LateSignalLoop', 'late-signal-station.json'],
    ['CornerStoreLoop', 'corner-store-waiting.json'],
    ['CornerStoreLoop', 'corner-store-break.json'],
    ['SundayGrooveLoop', 'sunday-groove-waiting.json'],
    ['SundayGrooveLoop', 'sunday-groove-break.json'],
    ['SundayGrooveLoop', 'sunday-groove-ending.json'],
    ['CornerStoreLoop', 'corner-store-ending.json'],
    ['CutPasteZineLoop', 'cut-paste-zine-table.json'],
    ['CutPasteZineLoop', 'cut-paste-zine-waiting.json'],
    ['SunSurveyLoop', 'paper-dunes-field.json'],
    ['SunSurveyLoop', 'paper-dunes-horizon.json'],
  ];
  for (const entry of Object.values(backgroundCatalog)) {
    assert.deepEqual(entry.schema.parse(entry.defaultProps), entry.defaultProps);
    assert.equal(getBackground(entry.id), entry);
  }
  for (const [id, filename] of presets) {
    const props: unknown = JSON.parse(readFileSync(new URL(`../presets/${filename}`, import.meta.url), 'utf8'));
    assert.equal(getBackground(id!).schema.strict().safeParse(props).success, true, filename);
  }
  assert.throws(() => getBackground('UnknownLoop'), /Unknown background/);
  assert.throws(() => getBackground('__proto__'), /Unknown background/);
});

test('loop helper rejects invalid frame counts instead of propagating NaN', () => {
  for (const length of [0, -1, 1.5, Number.POSITIVE_INFINITY]) {
    assert.throws(() => loopPhase(0, length));
  }
  assert.throws(() => loopPhase(Number.NaN, 480));
  assert.throws(() => loopPhase(Number.POSITIVE_INFINITY, 480));
});

/**
 * A CSS blend mode makes Chrome composite its group apart, so the pixels can depend on the frames
 * rendered before (README, Known pitfalls). Backgrounds and overlays are plain SVG: only the uses
 * listed here may blend, each measured with `npm run stills` and `sequences` (30 frames from one tab
 * against fresh stills, 2026-10-03, BGC-21). Measure a new one the same way before adding it, and
 * drop a line when its blend goes.
 */
const MEASURED_BLENDS: Record<string, number> = {
  // `screen` on the light, opaque exports only (tests/markup-snapshot.test.ts checks transparent).
  // 29 of 30 frames differed by up to 14/255 on a few pixels, with or without the blend: the
  // drift came from Chrome's partial repaint, gone since the <svg> remounts every frame (BGC-24).
  'src/backgrounds/CobwebLoop.tsx': 1,
  // `color-dodge` on the flashes and the candelabra rim, opaque exports only (same check).
  // Identical byte for byte over a lightning strike (frames 165–194).
  'src/backgrounds/HauntedInteriorLoop.tsx': 1,
  // `soft-light` on the paper grain, in every format, transparent included. Up to 24/255 on a few
  // pixels in 27–28 of 30 frames; without the blend, still up to 14/255 in 24–25 of 30.
  'src/backgrounds/WutheringWavesLoop.tsx': 1,
};

const sourceFiles = (directory: string): string[] =>
  readdirSync(new URL(`../${directory}/`, import.meta.url), {withFileTypes: true}).flatMap((entry) => {
    if (entry.isDirectory()) return sourceFiles(`${directory}/${entry.name}`);
    return /\.tsx?$/.test(entry.name) ? [`${directory}/${entry.name}`] : [];
  });

test('backgrounds and overlays use no CSS blend mode beyond the measured ones listed', () => {
  const found: Record<string, number> = {};
  for (const file of sourceFiles('src')) {
    const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    const uses = code.match(/mixBlendMode|mix-blend-mode/g)?.length ?? 0;
    if (uses > 0) found[file] = uses;
  }
  assert.deepEqual(found, MEASURED_BLENDS);
});
