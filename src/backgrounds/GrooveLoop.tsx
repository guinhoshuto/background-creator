import {zColor} from '@remotion/zod-types';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {createSeededRandom, loopPhase, TAU} from '../loop';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {GROOVE_BACK_FLOWERS, GROOVE_BANDS, GROOVE_FLOWERS, GROOVE_SCHEMES, GROOVE_SLOT, GROOVE_WELLS} from './groove/layout';
import {GROOVE_GLSL} from './groove/shader';
import {getShaderSeed, WEBGL_PLATE} from './WebGLLoop';
import {buildFragmentShader} from './webgl/glsl';
import {pack, parseColor, srgbToLinear, wholeTurns, type WebGLElement} from './webgl/scene';
import {ShaderCanvas, type Uniforms} from './webgl/ShaderCanvas';

export const GROOVE_PATTERNS = ['bands', 'flowers'] as const;
/** Seconds at speed 1 for the bands to move out by one whole set, and for the flowers to open one whole set of rings. */
export const GROOVE_FLOW_SECONDS = 6;
/** Seconds at speed 1 of one breath of the bands' outline, and of one petal's turn of the flowers. */
export const GROOVE_SWAY_SECONDS = 12;
/** The seed whose first frame is the still the owner approved (2026-12-21). */
const APPROVED_SEED = 1;
/** Where the clocks stand at frame 0, so that they never wrap on the seam; the uniforms take it off again. */
const CLOCK_START = 0.25;

/** What an alpha export of the bands would be: an opaque file, with nothing said. */
export const BANDS_ALPHA_MESSAGE = 'The bands cover the whole frame, so there is nothing to see through: turn transparent off, or choose the flowers.';

const fragmentShader = buildFragmentShader(GROOVE_GLSL);

// Descriptions go before the defaults so the Studio shows them; colours stay undescribed,
// because a description replaces the Studio colour picker with a text field.
const grooveFields = baseBackgroundSchema.extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(APPROVED_SEED),
  // The ink: the outlines, and the ground behind the flowers.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#33170C'),
  // Main, light, cool, warm and deep, in this order; `shades` holds the halftone tone of each.
  colors: z.array(zColor()).length(5).default(['#E2611F', '#FBE6BE', '#1E8C86', '#F1AE2B', '#A93A12']),
  shades: z.array(zColor()).length(5).default(['#B8430F', '#EFC27A', '#13625F', '#D98514', '#7C2509']),
  pattern: z.enum(GROOVE_PATTERNS)
    .describe('The print: bands (thick outlined bands flowing outwards) or flowers (overlapping blooms whose rings open)')
    .default('bands'),
  speed: z.number().finite().min(0).max(3)
    .describe('Pace of the motion: 1 is the base pace and 0 holds the picture still')
    .default(1),
  halftone: z.number().finite().min(0).max(1)
    .describe('Size of the printed dots that shade each colour; 0 leaves flat colour')
    .default(1),
  grain: z.number().finite().min(0).max(1)
    .describe('Strength of the still paper grain')
    .default(0.5),
});

export const grooveLoopSchema = grooveFields.superRefine((props, context) => {
  if (props.transparent && props.pattern === 'bands') context.addIssue({code: 'custom', path: ['transparent'], message: BANDS_ALPHA_MESSAGE});
});

export type GrooveLoopProps = z.infer<typeof grooveLoopSchema>;

/** Sets of bands, or of rings, that go by in a cycle: the nearest to one every 6 seconds, at least one while it moves. */
export const getGrooveFlowTurns = (props: Pick<GrooveLoopProps, 'speed' | 'durationSeconds'>) =>
  wholeTurns((props.speed * props.durationSeconds) / GROOVE_FLOW_SECONDS);

/** Breaths of the bands, or petals each flower turns by, in a cycle: the nearest to one every 12 seconds. */
export const getGrooveSwayTurns = (props: Pick<GrooveLoopProps, 'speed' | 'durationSeconds'>) =>
  wholeTurns((props.speed * props.durationSeconds) / GROOVE_SWAY_SECONDS);

/** A clock in turns that crosses whole turns per cycle and wraps after the last one, away from the seam. */
const clockAt = (turns: number, turn: number) => (turns * turn + CLOCK_START) % Math.max(turns, 1);

/**
 * Every animated value of the print, from the props and the frame only. The bands and the rings
 * advance by whole sets, a flower turns by whole petals and the breath makes whole circles, so
 * frame N is frame 0 at the same speed. The seed moves where the flow starts and where in their
 * cycle the flowers' rings stand; the approved seed leaves both as drawn.
 */
export const getGrooveScene = (props: GrooveLoopProps, frame: number, durationInFrames: number): WebGLElement[] => {
  const turn = loopPhase(frame, durationInFrames) / TAU;
  const sway = getGrooveSwayTurns(props);
  const random = createSeededRandom(props.seed + 4211);
  const approved = createSeededRandom(APPROVED_SEED + 4211);
  const shift = () => random() - approved();
  const start = shift();
  return [
    {
      kind: 'clock',
      flow: clockAt(getGrooveFlowTurns(props), turn),
      petals: clockAt(sway, turn),
      breathCos: Math.cos(sway * turn * TAU),
      breathSin: Math.sin(sway * turn * TAU),
      start,
      opacity: 1,
    },
    ...[...GROOVE_FLOWERS, ...GROOVE_BACK_FLOWERS].map(({x, y, radius, petals, scheme, turn: direction, phase}) =>
      ({kind: 'flower', x, y, radius, petals, scheme, direction, phase: phase + shift(), opacity: 1})),
  ];
};

const channels = (color: string) => parseColor(color).slice(0, 3);

/** The prelude's shared uniforms and the print's own. */
export const getGrooveUniforms = (props: GrooveLoopProps, scene: WebGLElement[], width: number, height: number): Uniforms => {
  const [flow, petals, breathCos, breathSin, start] = pack(scene, 'clock', ['flow', 'petals', 'breathCos', 'breathSin', 'start']);
  const palette = Array.from({length: 6}, (_, index) => parseColor(props.colors[index % props.colors.length]!));
  return {
    uResolution: [width, height],
    uPalette: palette.flatMap(([r, g, b, a]) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), a]),
    uPaletteSize: props.colors.length,
    uScale: 1,
    uIntensity: 1,
    uCenterFade: 0,
    uPlateInner: [WEBGL_PLATE.inner.left, WEBGL_PLATE.inner.top, WEBGL_PLATE.inner.right, WEBGL_PLATE.inner.bottom],
    uPlateOuter: [WEBGL_PLATE.outer.left, WEBGL_PLATE.outer.top, WEBGL_PLATE.outer.right, WEBGL_PLATE.outer.bottom],
    uSeed: getShaderSeed(props.seed),
    uBackground: channels(props.backgroundColor).map(srgbToLinear),
    uPattern: GROOVE_PATTERNS.indexOf(props.pattern),
    // Each colour followed by its shade; the sixth pair is never drawn.
    uTones: Array.from({length: 6}, (_, index) => index % props.colors.length)
      .flatMap((index) => [...channels(props.colors[index]!), ...channels(props.shades[index]!)]),
    uClock: [flow! - CLOCK_START + start!, petals! - CLOCK_START, breathCos!, breathSin!],
    uFinish: [props.halftone, props.grain],
    uSlot: [GROOVE_SLOT.x, GROOVE_SLOT.y, GROOVE_SLOT.spine, GROOVE_SLOT.radius],
    uWells: GROOVE_WELLS.flatMap(({x, y, radius, squeeze}) => [x, y, radius, squeeze]),
    uBands: GROOVE_BANDS.flatMap(({width: band, color}) => [band, color]),
    uFlowers: pack(scene, 'flower', ['x', 'y', 'radius', 'petals']),
    uFlowerLook: pack(scene, 'flower', ['scheme', 'direction', 'phase']),
    uSchemes: GROOVE_SCHEMES.flat(),
  };
};

export const getGrooveFragmentShader = () => fragmentShader;

export const GrooveLoop = (props: GrooveLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames, width, height} = useVideoConfig();
  const scene = getGrooveScene(props, frame, durationInFrames);

  return (
    <Canvas {...props}>
      <ShaderCanvas
        fragmentShader={fragmentShader}
        uniforms={getGrooveUniforms(props, scene, width, height)}
        width={width}
        height={height}
      />
    </Canvas>
  );
};
