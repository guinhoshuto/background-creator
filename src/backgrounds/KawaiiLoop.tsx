import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {createSeededRandom, loopPhase, TAU} from '../loop';
import {baseBackgroundSchema, hasTransparentBackground} from '../settings';
import {Canvas} from './Canvas';
import {Cloud, Heart, Star} from './kawaii/KawaiiArtwork';

export const kawaiiLoopSchema = baseBackgroundSchema.extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(7),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#FFF7F4'),
  colors: baseBackgroundSchema.shape.colors.unwrap()
    .describe('Palette: strawberry, vanilla and matcha; the third color is optional')
    .default(['#F7C8D8', '#FFE6BC', '#BFE3DC']),
  familyCount: z.number().int().min(2).max(6).describe('How many clusters make up the picture').default(5),
  familyScale: z.number().finite().min(0.7).max(1.4).describe('Overall size of the composition').default(1),
  centerClearance: z.number().finite().min(0).max(1).describe('Size of the empty center reserved for content').default(0.5),
  drift: z.number().finite().min(0).max(1).describe('Float amplitude').default(0.55),
  sparkleTrail: z.number().int().min(0).max(4).describe('Sparkles that go with each cluster').default(2),
});

export type KawaiiLoopProps = z.infer<typeof kawaiiLoopSchema>;

export type KawaiiElement = {
  kind: 'cloud' | 'heart' | 'star';
  x: number;
  y: number;
  /** Cloud sizing; 1 is roughly 230px wide. */
  scale: number;
  /** Heart and star sizing, as a half-height in pixels. */
  size: number;
  squashX: number;
  squashY: number;
  rotation: number;
  opacity: number;
  gloss: number;
  variant: number;
  /** Which voice of the family chord this piece sings, so colour follows the arrangement. */
  voice: number;
  /** Which family it belongs to, so the colour chord can rotate per group. */
  group: number;
};

const element = (kind: KawaiiElement['kind'], values: Partial<KawaiiElement>): KawaiiElement => ({
  kind, x: 0, y: 0, scale: 1, size: 1, squashX: 1, squashY: 1, rotation: 0,
  opacity: 1, gloss: 0.6, variant: 0, voice: 0, group: 0, ...values,
});

// ---------------------------------------------------------------------------
// The arrangement
//
// The previous version drew each piece's angle and distance at random. That is distribution, not
// composition: it reads as a generator. Here the arrangement is AUTHORED — a hand-written table —
// and the seed moves nothing from its place. Changing the seed changes the dance, never the
// arrangement.
// ---------------------------------------------------------------------------

type Member = {
  piece: KawaiiElement['kind'];
  /** Along the family axis, which runs tangent to the ring. */
  along: number;
  /** Across it. */
  across: number;
  size: number;
  variant: number;
  voice: number;
};

/**
 * Three chords, not one repeated stamp: a group is never a copy of its neighbour.
 * The size ladder is golden — 1 : 0.618 : 0.382 : 0.236 — and the internal distances and angles
 * all differ, so the group reads as a single object and not as loose dots.
 */
const CHORDS: Record<'denso' | 'aberto' | 'duo', Member[]> = {
  denso: [
    {piece: 'cloud', along: 0, across: 0, size: 1, variant: 0, voice: 0},
    {piece: 'heart', along: 2.08, across: -0.5, size: 0.5, variant: 0, voice: 1},
    {piece: 'star', along: 2.86, across: 0.42, size: 0.34, variant: 0, voice: 1},
    {piece: 'star', along: -1.82, across: 0.66, size: 0.22, variant: 1, voice: 0},
  ],
  aberto: [
    {piece: 'cloud', along: 0, across: 0, size: 1, variant: 1, voice: 0},
    {piece: 'star', along: 2.16, across: 0.58, size: 0.46, variant: 0, voice: 1},
    {piece: 'heart', along: -1.88, across: -0.54, size: 0.3, variant: 1, voice: 1},
  ],
  duo: [
    {piece: 'cloud', along: 0, across: 0, size: 1, variant: 2, voice: 0},
    {piece: 'heart', along: 1.98, across: -0.46, size: 0.36, variant: 0, voice: 1},
  ],
};

/**
 * Each group belongs to a distance plane. The bands do not touch: the back is larger,
 * paler and almost still; the front is smaller, sharp and drifts much more. It is the parallax
 * that gives depth without needing blur.
 */
const PLANES = [
  {scale: 1.28, opacity: 0.52, parallax: 0.5, gloss: 0.34},
  {scale: 1, opacity: 0.86, parallax: 1, gloss: 0.62},
  {scale: 0.72, opacity: 1, parallax: 1.7, gloss: 0.88},
] as const;

/**
 * The anchors, written by hand. `angle` is the heading from the centre of the screen (0° to the
 * right, 90° below) and `depth` the depth in the free band between the reserved centre and the edge.
 * The left flank gets the largest angular gap on purpose: it is the composition's pause.
 *
 * The balance is a lever's: the heaviest group has a short arm, near the centre, and the
 * light ones have a long arm, almost at the edge.
 */
const FAMILIES = [
  {chord: 'denso', angle: 186, depth: 0.24, tilt: 0, mirror: -1, plane: 1},
  {chord: 'aberto', angle: 16, depth: 0.34, tilt: 12, mirror: 1, plane: 1},
  {chord: 'denso', angle: 300, depth: 0.5, tilt: 8, mirror: 1, plane: 0},
  {chord: 'aberto', angle: 110, depth: 0.5, tilt: -8, mirror: -1, plane: 0},
  {chord: 'duo', angle: 240, depth: 0.62, tilt: 14, mirror: -1, plane: 2},
  {chord: 'duo', angle: 60, depth: 0.6, tilt: -14, mirror: 1, plane: 2},
] as const;

/** Nominal radius of the heaviest group, in pixels. Everything else is a fraction of this number. */
const FAMILY_RADIUS = 150;

/**
 * The gap before a group decides its weight: a big silence announces a big note.
 * It is the rule that turns negative space into hierarchy instead of leftover — and it runs
 * before any time computation, so it does not touch the loop seam.
 */
export const getFamilyWeights = (familyCount: number): number[] => {
  const byAngle = FAMILIES.map((family, index) => ({index, angle: family.angle}))
    .sort((a, b) => a.angle - b.angle);
  const gaps = byAngle.map((entry, position) => {
    const previous = byAngle[(position - 1 + byAngle.length) % byAngle.length]!;
    const raw = ((entry.angle - previous.angle) % 360 + 360) % 360;
    return {index: entry.index, gap: raw === 0 ? 360 : raw};
  });
  const widest = Math.max(...gaps.map((entry) => entry.gap));
  const narrowest = Math.min(...gaps.map((entry) => entry.gap));
  const span = widest - narrowest;
  const weights = FAMILIES.map(() => 1);
  for (const {index, gap} of gaps) {
    weights[index] = 0.54 + 0.46 * (span === 0 ? 1 : (gap - narrowest) / span);
  }
  return weights.slice(0, familyCount);
};

/** The content box the scene promises to leave empty, in pixels around the centre. */
export const getContentBox = (centerClearance: number) => ({
  halfWidth: 430 + centerClearance * 210,
  halfHeight: 250 + centerClearance * 95,
});

/**
 * Drawn half-extent of each piece, per unit of size, measured from the artwork.
 * Anisotropic on purpose: a cloud of 1.42 by 0.78 is not a circle, and treating it as
 * a single radius would waste half a screen of clearance.
 */
export const DRAWN = {
  cloud: {x: 1.42, y: 0.78},
  heart: {x: 1.08, y: 1.04},
  star: {x: 1.14, y: 1.14},
} as const;

/** Maximum breathing of each piece, already built into the clearance budget. */
const BREATH = 1.05;
/**
 * Maximum drift in pixels: the frontmost plane (1.7) times the largest amplitude written
 * below (15 in x, 10 in y) times `drift` at its ceiling. It goes into the reach, so the centre
 * stays clear without needing any clamp that depends on the phase.
 */
const MAX_DRIFT = {x: 15 * 1.7, y: 10 * 1.7};

/**
 * The largest group radius that still fits in the corridor between the reserved centre and the edge.
 * It is what makes `centerClearance` trade size for space instead of pushing pieces out of
 * the frame: asking for a larger centre shrinks the composition, and the promise still holds.
 */
export const maxFamilyRadius = (centerClearance: number) => {
  const box = getContentBox(centerClearance);
  const byWidth = ((960 - box.halfWidth) / 2 - MAX_DRIFT.x) / (DRAWN.cloud.x * BREATH);
  const byHeight = ((540 - box.halfHeight) / 2 - MAX_DRIFT.y) / (DRAWN.cloud.y * BREATH);
  return Math.max(12, Math.min(byWidth, byHeight));
};

export const reachOf = (kind: KawaiiElement['kind'], radius: number) => ({
  x: DRAWN[kind].x * radius * BREATH + MAX_DRIFT.x,
  y: DRAWN[kind].y * radius * BREATH + MAX_DRIFT.y,
});

/**
 * Projects a heading onto the free band between the reserved centre and the frame edge, minus
 * the piece's own reach on both axes. Rectangular because content is rectangular: an
 * elliptical void would leave the corners of a text block uncovered.
 */
const ringPoint = (
  angleDegrees: number,
  depth: number,
  reach: {x: number; y: number},
  centerClearance: number,
) => {
  const box = getContentBox(centerClearance);
  const angle = angleDegrees * Math.PI / 180;
  const toX = Math.abs(Math.cos(angle));
  const toY = Math.abs(Math.sin(angle));
  const inner = 1 / Math.max(toX / (box.halfWidth + reach.x), toY / (box.halfHeight + reach.y));
  const outer = 1 / Math.max(toX / (960 - reach.x), toY / (540 - reach.y));
  const distance = inner + Math.max(0, outer - inner) * depth;
  return {x: 960 + Math.cos(angle) * distance, y: 540 + Math.sin(angle) * distance};
};

/**
 * Pushes a piece's HOME out of the reserved centre, along its own heading.
 * It runs only on arrangement coordinates, never on the animated position: the phase does not
 * enter here, so there is no time-dependent clamp to break the loop seam.
 * The orbit fits in the reach, so the animated piece never enters the box either.
 */
const clearCentre = (
  home: {x: number; y: number},
  reach: {x: number; y: number},
  centerClearance: number,
) => {
  const angle = Math.atan2(home.y - 540, home.x - 960) * 180 / Math.PI;
  const floor = ringPoint(angle, 0, reach, centerClearance);
  const outward = Math.hypot(home.x - 960, home.y - 540);
  const minimum = Math.hypot(floor.x - 960, floor.y - 540);
  if (outward >= minimum) return home;
  const push = minimum / Math.max(outward, 1e-6);
  return {x: 960 + (home.x - 960) * push, y: 540 + (home.y - 540) * push};
};

/** Pulls the home back inside the frame, with the drawn reach already subtracted. */
const keepInFrame = (home: {x: number; y: number}, reach: {x: number; y: number}) => ({
  x: Math.min(1920 - reach.x, Math.max(reach.x, home.x)),
  y: Math.min(1080 - reach.y, Math.max(reach.y, home.y)),
});

/**
 * The wave that crosses the composition: a point's phase offset comes from WHERE it is, not
 * from a draw. That way the breathing travels across the frame instead of each piece blinking
 * on its own — the animation agrees with the arrangement instead of contradicting it.
 */
const travel = (x: number, y: number) => (x / 1920 * 0.72 + y / 1080 * 0.28) * TAU;

/** Every animated property lives here, so the seam tests cover the entire scene. */
export const getKawaiiScene = (
  props: KawaiiLoopProps,
  frame: number,
  durationInFrames: number,
): KawaiiElement[] => {
  const phase = loopPhase(frame, durationInFrames);
  // The seed only shifts the dance. No piece changes place because of it.
  const danceRandom = createSeededRandom(props.seed + 419);
  const weights = getFamilyWeights(props.familyCount);
  const scene: KawaiiElement[] = [];

  for (let index = 0; index < props.familyCount; index++) {
    const family = FAMILIES[index]!;
    const plane = PLANES[family.plane]!;
    const dance = danceRandom() * TAU;
    // Each group twinkles on its own whole harmonic: the cadence is composed too.
    const harmonic = 2 + index;
    const radius = Math.min(
      FAMILY_RADIUS * weights[index]! * plane.scale * props.familyScale,
      maxFamilyRadius(props.centerClearance) * weights[index]! * plane.scale / 1.08,
    );
    const anchor = ringPoint(
      family.angle, family.depth, reachOf('cloud', radius * 1.08), props.centerClearance,
    );
    const axis = (family.angle + 90 + family.tilt) * Math.PI / 180;
    const alongX = Math.cos(axis) * family.mirror;
    const alongY = Math.sin(axis) * family.mirror;
    const swing = plane.parallax * props.drift;
    const chord = CHORDS[family.chord];

    for (let member = 0; member < chord.length; member++) {
      const part = chord[member]!;
      const memberRadius = radius * part.size;
      const reach = reachOf(part.piece, memberRadius);
      const home = clearCentre(keepInFrame({
        x: anchor.x + (part.along * alongX - part.across * alongY) * radius,
        y: anchor.y + (part.along * alongY + part.across * alongX) * radius,
      }, reach), reach, props.centerClearance);
      // The phase comes from the piece's home, so the group breathes together and the wave
      // walks across the frame.
      const offset = travel(home.x, home.y) + dance + member * 0.42;
      const breath = Math.sin(2 * phase + offset) * 0.045;

      scene.push(element(part.piece, {
        x: home.x + Math.cos(phase + offset) * 15 * swing,
        y: home.y + Math.sin(phase + offset) * 10 * swing,
        scale: part.piece === 'cloud' ? memberRadius / 100 : 1,
        size: part.piece === 'cloud' ? 1 : memberRadius,
        squashX: 1 + breath,
        squashY: 1 - breath,
        rotation: family.tilt * 0.3 + Math.sin(phase + offset) * 2.4 * plane.parallax,
        opacity: plane.opacity * (0.93 + Math.sin(phase + offset) * 0.07),
        gloss: plane.gloss * (0.86 + Math.sin(harmonic * phase + offset) * 0.14),
        variant: part.variant,
        voice: part.voice,
        group: index,
      }));
    }

    // The trail: twinkles following the group's axis, at a golden-ratio cadence.
    for (let trail = 0; trail < props.sparkleTrail; trail++) {
      const step = -1.5 - trail * 0.82;
      const sway = 0.62 + trail * 0.36;
      const sparkleRadius = radius * 0.22 * Math.pow(0.78, trail);
      const trailReach = reachOf('star', sparkleRadius);
      const home = clearCentre(keepInFrame({
        x: anchor.x + (step * alongX - sway * alongY) * radius,
        y: anchor.y + (step * alongY + sway * alongX) * radius,
      }, trailReach), trailReach, props.centerClearance);
      const offset = travel(home.x, home.y) + dance;

      scene.push(element('star', {
        x: home.x + Math.cos(phase + offset) * 12 * swing,
        y: home.y + Math.sin(phase + offset) * 8 * swing,
        size: sparkleRadius,
        rotation: Math.sin(phase + offset) * 14,
        // Own harmonic per group: the trails blink out of sync with each other.
        opacity: plane.opacity * (0.56 + Math.sin(harmonic * phase + offset) * 0.3),
        gloss: plane.gloss,
        variant: 1,
        voice: (trail + 1) % 2,
        group: index,
      }));
    }
  }

  return scene;
};

export const KawaiiLoop = (props: KawaiiLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const scene = getKawaiiScene(props, frame, durationInFrames);
  const strawberry = props.colors[0]!;
  const butter = props.colors[1] ?? strawberry;
  const matcha = props.colors[2] ?? butter;
  const transparent = hasTransparentBackground(props);
  // Each group is a two-voice chord, and the chord turns one step per group: the motif
  // comes back without repeating, and the rule holds for any palette of 2 to 6 colours.
  const colorFor = (item: KawaiiElement) =>
    props.colors[(item.group + item.voice) % props.colors.length]!;

  return (
    <Canvas {...props}>
      <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true">
        <defs>
          {/* Low alpha along the whole ramp, so a dark backgroundColor still shows through. */}
          <linearGradient id="kawaii-sky" x2="0" y2="1">
            <stop stopColor={butter} stopOpacity="0.24" />
            <stop offset="0.46" stopColor={matcha} stopOpacity="0.09" />
            <stop offset="1" stopColor={strawberry} stopOpacity="0.28" />
          </linearGradient>
          <radialGradient id="kawaii-halo">
            <stop stopColor={butter} stopOpacity="0.18" />
            <stop offset="1" stopColor={butter} stopOpacity="0" />
          </radialGradient>
        </defs>

        {!transparent && (
          <>
            <rect width="1920" height="1080" fill="url(#kawaii-sky)" />
            <ellipse cx="960" cy="470" rx="880" ry="500" fill="url(#kawaii-halo)" />
          </>
        )}

        {scene.map((item, index) => {
          const color = colorFor(item);
          if (item.kind === 'cloud') {
            return (
              <Cloud key={index} x={item.x} y={item.y} scale={item.scale}
                squashX={item.squashX} squashY={item.squashY} rotation={item.rotation}
                opacity={item.opacity} variant={item.variant} color={color}
                gloss={item.gloss} id={`kawaii-cloud-${index}`} />
            );
          }
          if (item.kind === 'heart') {
            return (
              <Heart key={index} x={item.x} y={item.y} size={item.size}
                rotation={item.rotation} opacity={item.opacity} variant={item.variant}
                color={color} gloss={item.gloss} id={`kawaii-heart-${index}`} />
            );
          }
          return (
            <Star key={index} x={item.x} y={item.y} size={item.size}
              rotation={item.rotation} opacity={item.opacity} variant={item.variant}
              color={color} gloss={item.gloss} id={`kawaii-star-${index}`} />
          );
        })}
      </svg>
    </Canvas>
  );
};
