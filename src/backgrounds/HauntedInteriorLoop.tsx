import {interpolateColors, useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {createSeededRandom, loopPhase, randomBetween, TAU} from '../loop';
import {baseBackgroundSchema, hasTransparentBackground} from '../settings';
import {Canvas} from './Canvas';
import {
  cycleSeconds, getActiveStrike, getLightningStrikes, getStrikeEnvelope, getWindowFlash, LIGHTNING_COLOR, type LightningStrike,
} from './halloween/lightning';
import {
  CANDELABRA_PATHS, CEILING, CURTAIN_SHAPES, CURTAIN_TIEBACKS, FLOOR_VISIBLE, HauntedInteriorArchitecture, LANCET, MARBLE, MOON_POOL_AXIS,
  MOON_POOL_LAYERS, MOON_POOL_PANES, MOON_POOL_SAMPLES, MOON_SHAFT_AXIS, MOON_SHAFT_RAYS, RETAINED, RETAINED_CORE, SIDE_WALLS, SILL_TOPS,
  TRACERY_PLATE, WALLS_CORE,
} from './halloween/HauntedInteriorArtwork';
import {
  BACK_Z, CANDELABRA, CANDELABRA_FOOT, CANDELABRA_SCALE, CANDLE_ANCHORS, CHANDELIER, CHANDELIER_MAX_SWING, CHANDELIER_PARTS,
  CHANDELIER_PIVOT, CONTENT_BOX, EYES_ANCHORS, flameCorePathOf, flamePathOf, flattenPath, HALL, leftWall, LIGHTNING_ANCHORS, MOON_ANCHORS, MOON_DIRECTION, MOON_SIDE, MOONLIGHT_DEFAULT, pathOf,
  type Point, pointInPolygon, PORTRAIT_EYE_POINTS, PORTRAIT_SQUASH, project, WINDOW,
} from './halloween/hauntedInteriorGeometry';

export {
  CANDLE_ANCHORS, CHANDELIER_LOWEST_Y, CHANDELIER_PIVOT, CONTENT_BOX, EYES_ANCHORS, LIGHTNING_ANCHORS, MOON_ANCHORS,
  PORTRAIT_EYE_POINTS, PORTRAIT_OVAL, TITLE_ZONE, VP,
} from './halloween/hauntedInteriorGeometry';

/**
 * The lancet that does not see the moon (MOON_SIDE is the one that does): only the sky's diffuse light
 * comes in through it (SKYLIGHT, SKY_GLOW), without direct moonlight.
 */
const SKY_SIDE = (1 - MOON_SIDE) as 0 | 1;
/** The name of each side of the hall, for the Studio: 0 is left, 1 is right. */
const SIDE_NAMES = ['left', 'right'] as const;

export const hauntedInteriorLoopSchema = baseBackgroundSchema.extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(16),
  seed: baseBackgroundSchema.shape.seed.default(113),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#080D10'),
  colors: baseBackgroundSchema.shape.colors.unwrap()
    .describe('Palette: fog, moonlight and candles; the third color is optional')
    .default(['#536C68', '#A8BDB0', '#CA8A48']),
  dustCount: z.number().int().min(0).max(100).describe('Dust particles along the sides').default(36),
  fogIntensity: z.number().finite().min(0).max(1).describe('Fog along the floor').default(0.55),
  candleIntensity: z.number().finite().min(0).max(1).describe('Candle light and flames').default(0.8),
  moonlightIntensity: z.number().finite().min(0).max(1)
    .describe(`Moonlight through the ${SIDE_NAMES[MOON_SIDE]} window and diffuse skylight on the ${SIDE_NAMES[SKY_SIDE]}`)
    .default(MOONLIGHT_DEFAULT),
  hauntingIntensity: z.number().finite().min(0).max(1).describe('Eyes appearing in the portraits').default(0.45),
  chandelierSway: z.number().finite().min(0).max(1).describe('Gentle sway of the chandelier').default(0.6),
  lightningIntensity: z.number().finite().min(0).max(1).describe('Lightning in the windows and in the reflection; 0 turns the flashes off').default(0.7),
});

export type HauntedInteriorLoopProps = z.infer<typeof hauntedInteriorLoopSchema>;
export type HauntedInteriorElement = {
  kind: 'dust' | 'fog' | 'candle' | 'chandelier' | 'moonlight' | 'eyes' | 'lightning';
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  glow: number;
  lean: number;
};

const element = (kind: HauntedInteriorElement['kind'], values: Partial<HauntedInteriorElement>): HauntedInteriorElement => ({
  kind, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, glow: 1, lean: 0, ...values,
});

/**
 * Dust floats in the side bands, in the light of the windows and the candles: centres and orbits keep
 * each particle left of CONTENT_BOX.left (or right of its mirror).
 */
export const DUST_BAND = {left: 60, right: 380, top: 120, bottom: 960, radius: 24} as const;
/**
 * Dust only shines where light catches it. In the band of the lancet that sees the moon, moonlight
 * lights it; in the other one's, which gets only the diffuse sky, it keeps this fraction of the
 * brightness.
 */
const DUST_AWAY = 0.5;
/** The fog banks sit on the floor, below the content area. */
export const FOG_Y = 976;
/** Half height of a fog bank at scale 1: its top stays below the content area. */
export const FOG_RY = 58;

/**
 * There is a single moon, outside the right wall (MOON_SIDE): only that wall's lancet sees it and lets
 * in direct moonlight (the pool, the shaft and the cool light around it). The left one (SKY_SIDE), on
 * the opposite wall, faces the other half of the sky and gets only the light the moon scatters in it,
 * diffuse: SKYLIGHT of the direct moonlight, breathing along with it. The corridor, beyond the arch,
 * also gets moonlight from the right.
 */
const SKYLIGHT = 0.2;

/* ------------------------------------------------------------------------------- lightning */

// The lightning lives in halloween/lightning.ts (the kit's overlays flash along with it); the names are
// still exported from here, with the same API.
export {
  getActiveStrike, getLightningStrikes, getStrikeEnvelope, getWindowFlash, LIGHTNING, type LightningStrike,
} from './halloween/lightning';

/** Whole-number frequencies: position, light and speed repeat without cuts. */
export const getHauntedInteriorScene = (
  props: HauntedInteriorLoopProps,
  frame: number,
  durationInFrames: number,
): HauntedInteriorElement[] => {
  const phase = loopPhase(frame, durationInFrames);
  const dustRandom = createSeededRandom(props.seed + 103);
  const lightRandom = createSeededRandom(props.seed + 211);
  const dust = Array.from({length: props.dustCount}, (_, index) => {
    const offset = dustRandom() * TAU;
    const side = index % 2;
    const centerX = randomBetween(dustRandom, DUST_BAND.left, DUST_BAND.right - DUST_BAND.radius);
    const centerY = randomBetween(dustRandom, DUST_BAND.top, DUST_BAND.bottom);
    const radius = randomBetween(dustRandom, 7, DUST_BAND.radius);
    return element('dust', {
      x: (side ? 1920 - centerX : centerX) + Math.sin(phase + offset) * radius,
      y: centerY + Math.cos(phase + offset) * radius * 1.6,
      scale: randomBetween(dustRandom, 0.5, 1.6),
      opacity: (side === MOON_SIDE ? 1 : DUST_AWAY) * (0.06 + (1 + Math.sin(phase * 2 + offset)) * 0.11),
    });
  });
  const fog = Array.from({length: 5}, (_, index) => {
    const offset = index * TAU / 5;
    return element('fog', {
      x: -140 + index * 550 + Math.sin(phase + offset) * 130,
      y: FOG_Y + (index % 2) * 54 + Math.cos(phase + offset) * 14,
      scale: 1 + Math.sin(phase + offset) * 0.065,
      opacity: props.fogIntensity * (0.17 + Math.sin(phase + offset) * 0.035),
    });
  });
  const candles = CANDLE_ANCHORS.map(([x, y]) => {
    const offset = lightRandom() * TAU;
    return element('candle', {
      x, y,
      glow: props.candleIntensity * (0.7 + Math.sin(phase * 7 + offset) * 0.12 + Math.cos(phase * 19 + offset) * 0.06),
      scale: 0.88 + Math.sin(phase * 11 + offset) * 0.11,
      lean: Math.sin(phase * 5 + offset) * 2.8 + Math.cos(phase * 13 + offset),
    });
  });
  const chandelier = element('chandelier', {
    x: CHANDELIER_PIVOT[0], y: CHANDELIER_PIVOT[1], rotation: props.chandelierSway * Math.sin(phase * 2) * CHANDELIER_MAX_SWING,
    glow: props.candleIntensity * (0.72 + Math.sin(phase * 5 + 0.7) * 0.1 + Math.sin(phase * 13) * 0.035),
    scale: 0.92 + Math.sin(phase * 9) * 0.06,
    lean: Math.sin(phase * 7) * 2,
  });
  // Moonlight only breathes in opacity: standing still, the shaft stays aligned with the glass and the
  // pool, which do not move. The lancet that sees the moon (MOON_SIDE) gets direct moonlight; the other,
  // only the diffuse light of the sky the moon lights (SKYLIGHT), which breathes along with it.
  const moon = props.moonlightIntensity * (0.1 + Math.sin(phase) * 0.02);
  const moonlight = MOON_ANCHORS.map(([x, y], side) => element('moonlight', {
    x, y,
    opacity: side === MOON_SIDE ? moon : SKYLIGHT * moon,
  }));
  const eyes = EYES_ANCHORS.map(([x, y], index) => element('eyes', {
    x, y,
    opacity: props.hauntingIntensity * Math.pow((1 + Math.sin(phase + index * 2.6 - 0.8)) / 2, 6) * 0.6,
  }));
  // Both windows see the same stormy sky: they brighten together, more strongly the one facing the bolt,
  // and only that one shows the bolt (glow) and lets its light into the hall (see FAR_LIGHT).
  const seconds = cycleSeconds(props, frame, durationInFrames);
  const strikes = getLightningStrikes(props);
  const flashes = getWindowFlash(props, frame, durationInFrames);
  const lightning = LIGHTNING_ANCHORS.map(([x, y], side) => {
    let bolt = 0;
    for (const strike of strikes) {
      if (strike.side === side) bolt = Math.max(bolt, getStrikeEnvelope(strike, seconds - strike.start).bolt);
    }
    return element('lightning', {x, y, opacity: props.lightningIntensity * flashes[side]!, glow: bolt});
  });
  return [...dust, ...fog, ...candles, chandelier, ...moonlight, ...eyes, ...lightning];
};

/**
 * Flame: the halo follows the glow and the body stays almost solid while the candle is lit. Over the
 * game (`solid`), the body is opaque at any usual intensity and never turns ghostly; only a very low
 * candleIntensity dims it.
 */
const Flame = ({glow, scale, lean, size = 1, halo = true, solid = false}: Pick<HauntedInteriorElement, 'glow' | 'scale' | 'lean'> & {size?: number; halo?: boolean; solid?: boolean}) => (
  <g transform={`scale(${size})`}>
    {halo && <ellipse cy="-10" rx="46" ry="58" fill="url(#hi-warm-halo)" opacity={glow * 0.6} />}
    <g transform={`scale(1 ${scale})`} opacity={Math.min(1, glow * (solid ? 4 : 1.6))}>
      <path d={flamePathOf(lean)} fill="url(#hi-flame)" />
      <path d={flameCorePathOf(lean)} fill="#FBEBC8" />
    </g>
  </g>
);

/* ------------------------------------------------------------------------------ chandelier */

/** Chain links, alternately face-on and edge-on, from `from` to `to`. */
const Chain = ({x, from, to}: {x: number; from: number; to: number}) => {
  const links = Math.max(2, Math.round((to - from) / 6.5));
  const pitch = (to - from) / links;
  return (
    <g fill="none" stroke="#6a6250" strokeWidth="1.3">
      {Array.from({length: links}, (_, i) => i % 2
        ? <path key={i} d={`M${x} ${(from + i * pitch).toFixed(1)}v${pitch.toFixed(1)}`} strokeWidth="2.2" stroke="#3a3326" />
        : <ellipse key={i} cx={x} cy={from + (i + 0.5) * pitch} rx="2.4" ry={pitch * 0.62} />)}
    </g>
  );
};

/**
 * Chandelier in the hall's perspective (CHANDELIER_PARTS): a ring of eight candles seen from below, hung
 * by a short chain from the ceiling rose, on the centre line. The whole piece swings around
 * CHANDELIER_PIVOT; every part is opaque, so it stays solid over the game.
 */
const Chandelier = ({rotation, glow, scale, lean, transparent}: HauntedInteriorElement & {transparent: boolean}) => {
  const [px, py] = CHANDELIER_PIVOT;
  const {arms, ring, hub, chainBottom} = CHANDELIER_PARTS;
  const armLayer = (front: boolean) => arms.filter((arm) => arm.front === front).map((arm, i) => (
    <g key={`${front}-${i}`}>
      <path d={arm.arm} fill="none" stroke="url(#hi-bronze)" strokeWidth={3.2 * arm.size} strokeLinecap="round" />
      <path d={arm.pan} fill="#5e5238" />
      <path d={arm.cup} fill="#4a4230" />
      <path d={arm.candle} fill="url(#hi-wax-warm)" />
      <g transform={`translate(${arm.top[0].toFixed(1)} ${arm.top[1].toFixed(1)})`}>
        {/* Well above the content area; over the game the halo goes and only the flame stays. */}
        {!transparent && <ellipse cy="-8" rx={30 * arm.size} ry={38 * arm.size} fill="url(#hi-warm-halo)" opacity={glow * 0.6} />}
        <Flame glow={glow} scale={scale} lean={i % 2 ? -lean : lean} size={0.8 * arm.size} halo={false} solid={transparent} />
      </g>
    </g>
  ));
  return (
    <g>
      {/* Over the game there is no ceiling: the chain runs up to the edge of the frame. */}
      {transparent && <Chain x={px} from={0} to={py} />}
      <g transform={`rotate(${rotation} ${px} ${py})`}>
        <Chain x={px} from={py} to={chainBottom} />
        <path d={ring.back} fill="none" stroke="url(#hi-bronze)" strokeWidth="3.4" />
        {armLayer(false)}
        <path d={hub} fill="url(#hi-bronze)" stroke="#6a5c43" strokeWidth="1" />
        {arms.map((arm, i) => <path key={i} d={arm.drop} fill="#4c5750" stroke="#7d8b7f" strokeWidth="0.6" />)}
        <path d={ring.front} fill="none" stroke="url(#hi-bronze)" strokeWidth="4.2" />
        {armLayer(true)}
      </g>
    </g>
  );
};
const ROSE_TOP = project(0, HALL.height, CHANDELIER.z)[1];

/* ------------------------------------------------------------------------------ candelabra */

/**
 * The candelabra's bronze where the flash reaches it: the body (foot, dome, shaft and knots) and the
 * thin pieces (pans and cups), which, like the arms (stroke), light only at the edge
 * (hi-candelabra-edge). The candles stay out: the wax, already lit by the flames, must not jump to white
 * at every lightning strike.
 */
const CANDELABRA_BODY = [CANDELABRA_PATHS.feet, CANDELABRA_PATHS.dome, CANDELABRA_PATHS.shaft, CANDELABRA_PATHS.knops].join('');
const CANDELABRA_THIN = CANDELABRA_PATHS.pans + CANDELABRA_PATHS.cups;
const ARM_WIDTH = 0.036 * CANDELABRA_SCALE;
/**
 * Pans, cups and arms are thin, and the window light comes from above and from the right (on the left
 * half; the right is the mirror): in it, they light only at the edge facing the window, not whole, which
 * made the pan next to the window read as a flat bright disc. The mask hi-candelabra-edge is each piece
 * minus itself shifted away from the window (`x` px to the left and `y` down): what remains is the top
 * and the right tip of the pans and cups, and the top and right sides of the arms. The inner edge of
 * that band is soft (`soft`, the blur of the shifted copy); the outer one is the piece's.
 */
const RIM_EDGE = {x: 3, y: 2, soft: 0.8} as const;
/** How far the candelabra reaches on screen, from left to right (left half). */
const CANDELABRA_SPAN = (() => {
  const xs = flattenPath(CANDELABRA_PATHS.pans + CANDELABRA_PATHS.feet).flatMap(({points}) => points.map(([x]) => x));
  return [Math.min(...xs), Math.max(...xs)] as const;
})();

/**
 * The candelabra. In the flash, `rim` (a gain, in the opaque hall) gently lights the side facing the
 * window, as it lights the wall behind it: the bronze does not stay still while everything around
 * brightens. On the thin pieces, only the edge facing the window (hi-candelabra-edge). The arms' gain
 * comes right after them, before the knots, cups and pans that cover their tips: that way those pieces
 * hide the lit tips too and take only their own gain, once. Painted last, it went over them and lit them
 * again, two bright discs on the middle pan and a patch on the cup next to the window.
 */
const Candelabra = ({rim}: {rim?: string}) => (
  <g>
    {/* The contact shadow stays on the floor only: it never climbs the skirting. */}
    <g clipPath="url(#hi-floor-visible)">
      <path d={CANDELABRA_PATHS.shadow} fill="#020505" opacity="0.55" filter="url(#hi-contact-soft)" />
    </g>
    <path d={CANDELABRA_PATHS.feet} fill="url(#hi-bronze)" stroke="#2a2519" strokeWidth="1" />
    <path d={CANDELABRA_PATHS.dome} fill="url(#hi-bronze)" stroke="#6a5a42" strokeWidth="1" />
    <path d={CANDELABRA_PATHS.shaft} fill="url(#hi-bronze)" />
    <path d={CANDELABRA_PATHS.arms} fill="none" stroke="#5e4f36" strokeWidth={ARM_WIDTH} strokeLinecap="round" />
    <path d={CANDELABRA_PATHS.arms} fill="none" stroke="#b1946a" strokeWidth={0.01 * CANDELABRA_SCALE} strokeLinecap="round" opacity="0.4" />
    {rim && (
      <path d={CANDELABRA_PATHS.arms} fill="none" stroke={rim} strokeWidth={ARM_WIDTH} strokeLinecap="round"
        clipPath="url(#hi-outside-box)" mask="url(#hi-candelabra-edge)" style={DODGE} />
    )}
    <path d={CANDELABRA_PATHS.knops} fill="url(#hi-bronze)" stroke="#7a6a4f" strokeWidth="1" />
    <path d={CANDELABRA_PATHS.cups} fill="#43392a" />
    <path d={CANDELABRA_PATHS.pans} fill="#6a5d45" stroke="#2a251b" strokeWidth="1" />
    {CANDELABRA_PATHS.candles.map((d, i) => <path key={i} d={d} fill="url(#hi-wax-warm)" />)}
    <path d={CANDELABRA_PATHS.drips} fill="#d8c9a4" opacity="0.5" />
    {rim && <path d={CANDELABRA_BODY} fill={rim} clipPath="url(#hi-outside-box)" style={DODGE} />}
    {rim && <path d={CANDELABRA_THIN} fill={rim} clipPath="url(#hi-outside-box)" mask="url(#hi-candelabra-edge)" style={DODGE} />}
  </g>
);

const CandleFlame = ({x, y, glow, scale, lean, solid}: HauntedInteriorElement & {solid: boolean}) => (
  <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
    <path d="M0 2L1-4" stroke="#241A12" strokeWidth="2" />
    <Flame glow={glow} scale={scale} lean={lean} size={0.9} solid={solid} />
  </g>
);

const MIRROR = 'translate(1920 0) scale(-1 1)';
/**
 * Candlelight, the strongest in the hall: a pool on the floor at the candelabra's foot and a reflection
 * that climbs the wall, the velvet and the portrait behind it, at the candelabra's own depth.
 */
const CANDLE_POOL = project(CANDELABRA.x + 0.25, 0, CANDELABRA.z + 0.2);
const CANDLE_WASH = [CANDELABRA_FOOT[0] - 10, CANDELABRA_FOOT[1] - 1.75 * CANDELABRA_SCALE] as const;
const CHANDELIER_FLOOR = project(0, 0, CHANDELIER.z);
/**
 * Centre of the cool light on the wall around each lancet (left half): moonlight, on the one that sees
 * the moon, and the sky's diffuse light, much weaker (SKYLIGHT), on the other.
 */
const MOON_WASH = leftWall()(WINDOW.u, (WINDOW.sill + WINDOW.spring) / 2);
/**
 * The diffuse light of the moonlit sky, which comes in through both lancets and settles on the floor: a
 * wide, faint brightness at the foot of the wall, under the window, with no panes, bar shadows or
 * direction, that does not read as a pool. It is the same in both (the sky on the moon's side is no
 * darker than on the other); at the moon's lancet, it surrounds the pool of direct moonlight, which has
 * its own gain, and at the other it is all the light that comes in outside a lightning strike. It is an
 * ellipse on the floor plane (in metres): the centre sits `from` the wall, level with the lancet, and
 * the radii are `out`, into the hall, and `along`, along the wall. On screen, it and its gradient take
 * the floor's foreshortening at the centre (the derivative of the projection there), which lays it flat
 * against the wall. Drawn on the left half and mirrored, like the pool.
 */
const SKY_GLOW = {from: 0.7, out: 1.4, along: 1.6} as const;
/**
 * An ellipse on the floor plane, on screen: the centre (x, z, in metres), the radius `a` along `axis` (a
 * unit direction on the floor) and the radius `b` perpendicular to it. The outline and the matrix that
 * takes the unit circle of a radial gradient to it use the floor's foreshortening at the centre (the
 * derivative of the projection there); `radius` gives, for a screen point, the distance to the centre at
 * that circle's scale.
 */
const floorEllipse = ([x, z]: readonly [number, number], [ux, uz]: readonly [number, number], a: number, b: number) => {
  const [cx, cy] = project(x, 0, z);
  const step = 1e-4;
  const axis = ([dx, dz]: readonly [number, number], radius: number) =>
    project(x + dx * step, 0, z + dz * step).map((value, k) => ((value - [cx, cy][k]!) / step) * radius);
  const [[ax, ay], [bx, by]] = [axis([ux, uz], a), axis([-uz, ux], b)] as [[number, number], [number, number]];
  const det = ax * by - ay * bx;
  return {
    transform: `matrix(${[ax, ay, bx, by, cx, cy].map((value) => value.toFixed(3)).join(' ')})`,
    outline: pathOf(Array.from({length: 64}, (_, k): Point => {
      const angle = (k / 64) * TAU;
      return [cx + ax * Math.cos(angle) + bx * Math.sin(angle), cy + ay * Math.cos(angle) + by * Math.sin(angle)];
    })),
    radius: ([px, py]: Point) => Math.hypot((by * (px - cx) - bx * (py - cy)) / det, (ax * (py - cy) - ay * (px - cx)) / det),
  };
};
const SKY_GLOW_MAP = floorEllipse([-HALL.halfWidth + SKY_GLOW.from, BACK_Z - WINDOW.u / 100], [1, 0], SKY_GLOW.out, SKY_GLOW.along);
/**
 * The falloff of the sky's diffuse light, from the centre to the edge of the ellipse (SKY_GLOW): wide,
 * with no marked core.
 */
const SKY_FALLOFF = [[0, 1], [0.4, 0.6], [0.75, 0.2], [1, 0]] as const;

/** The frame without the content area: the glows are clipped to it, so nothing lights the capture. */
const OUTSIDE_BOX = `M0 0H1920V1080H0Z M${CONTENT_BOX.left} ${CONTENT_BOX.top}V${CONTENT_BOX.bottom}H${CONTENT_BOX.right}V${CONTENT_BOX.top}Z`;

/**
 * The pool's layers overlap with 1/N opacity each: where all of them cover, they add up to
 * 1 − (1 − 1/N)^N. This factor, applied to the alpha in the pool's filter, brings the core back to 1.
 */
const POOL_NORMAL = 1 / (1 - (1 - 1 / MOON_POOL_SAMPLES) ** MOON_POOL_SAMPLES);

/* ---------------------------------------------------------------------------- light as gain */

type Rgb = readonly [number, number, number];
/** Channels (0–1) of a CSS colour that Remotion reads (hex, names, rgb(), hsl()…); undefined if it does not. */
const channelsOf = (color: string): Rgb | undefined => {
  try {
    const match = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(interpolateColors(0, [0, 1], [color.trim(), color.trim()]));
    return match ? [Number(match[1]) / 255, Number(match[2]) / 255, Number(match[3]) / 255] : undefined;
  } catch {
    return undefined;
  }
};
/** Luma (0–1) of 0–1 channels; the corridor's lumaOf is another: it reads a CSS colour and gives 0–255. */
const lumaOfRgb = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const REFERENCE_MOON = channelsOf('#A8BDB0')!;
const rgb = (map: (channel: number, index: number) => number, from: Rgb): Rgb => [map(from[0], 0), map(from[1], 1), map(from[2], 2)];
/**
 * Moonlight as light: the palette colour's hue, softened (the square root of the channels), with its
 * brightness relative to the default moonlight. A dark colour gives faint moonlight; black, none.
 */
const moonTint = (color: string): Rgb => {
  const channels = channelsOf(color) ?? REFERENCE_MOON;
  const luma = lumaOfRgb(channels);
  if (luma <= 0) return [0, 0, 0];
  const soft = rgb((channel) => Math.sqrt(channel / luma), channels);
  const scale = luma / lumaOfRgb(REFERENCE_MOON) / lumaOfRgb(soft);
  return rgb((channel) => channel * scale, soft);
};
/** Lightning is a cool white, slightly bluish. */
const FLASH_TINT: Rgb = [0.93, 1, 1.1];
/**
 * On brass, the flash is a pale gold (BRASS_LIGHT). The gain multiplies the painted metal: neutral, it
 * would add the brass's own gold, saturated, and the candelabra would seem to burn along with the
 * candles; cool, as on the wall, it added grey, and the brass faded to a light pewter. This tint makes
 * what the flash adds on the lightest tone of the bronze (BRASS, in hi-bronze) take the colour of
 * BRASS_LIGHT, with the brightness a neutral gain would add there: the metal brightens like light gold.
 */
const BRASS = '#86724e';
const BRASS_LIGHT = '#E8D6A8';
const RIM_TINT: Rgb = (() => {
  const [metal, light] = [channelsOf(BRASS)!, channelsOf(BRASS_LIGHT)!];
  const tint = rgb((channel, c) => light[c]! / channel, metal);
  const lit = rgb((channel, c) => channel * tint[c]!, metal);
  return rgb((value) => (value * lumaOfRgb(metal)) / lumaOfRgb(lit), tint);
})();
/**
 * The pool multiplies the marble, which is grey-green: under strong light, its green would grow too and
 * the pool would read as cyan paint. Half of that tint comes out of the light falling on the floor (the
 * square root of the inverse of the marble's colour, at the same brightness), so the pool reads as cool
 * light on stone.
 */
const MARBLE_BALANCE: Rgb = (() => {
  const marble = channelsOf(MARBLE.light)!;
  const soft = rgb((channel) => Math.sqrt(lumaOfRgb(marble) / channel), marble);
  return rgb((channel) => channel / lumaOfRgb(soft), soft);
})();
/**
 * Light falling on a surface does not repaint it: it multiplies what is painted. With mix-blend-mode
 * color-dodge, a layer of colour Cs and alpha α gives Cb·(1 + α·Cs/(1 − Cs)) until it saturates: a gain
 * linear in α, so the joints, the checkerboard and the veins of the marble, and the red of the velvet,
 * are still there, only lighter. `dodge` is the colour that adds `gain` (per channel) where α = 1. The
 * blend only reaches what was painted before it in a non-isolated group: clip, filter and opacity stay
 * on the element itself, never on a group around it.
 */
const dodge = (gain: Rgb) =>
  `rgb(${gain.map((value) => ((255 * Math.max(0, value)) / (1 + Math.max(0, value))).toFixed(2)).join(', ')})`;
const DODGE = {mixBlendMode: 'color-dodge'} as const;
/** A falloff: [offset, fraction] pairs, joined by straight lines. */
type Profile = readonly (readonly [number, number])[];
/** The fraction a falloff gives at `t` (0–1). */
const shareAt = (profile: Profile, t: number) => {
  const next = profile.findIndex(([offset]) => offset >= t);
  if (next < 0) return profile[profile.length - 1]![1];
  const [a, b] = [profile[Math.max(0, next - 1)]!, profile[next]!];
  return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
};
/**
 * The stops of a gain gradient: at each one, the colour that adds `gain` × the fraction that `profile`
 * ([offset, fraction] pairs, joined by straight lines) gives there. The falloff goes in the colour, and
 * the layer stays opaque: with α < 1 the blend is (1 − α)·Cb + α·min(1, Cb·(1 + g)), and the full gain g
 * saturates early on a light surface (the gold of a tassel), which then goes to white like paint, not
 * like light, and loses its colour. This way, only what the light really blows out saturates. Since the
 * colour is not linear in the gain, the stops are close together, every tenth.
 */
const gainStops = (gain: Rgb, profile: Profile) =>
  Array.from({length: 11}, (_, k) => {
    const share = shareAt(profile, k / 10);
    return <stop key={k} offset={k / 10} stopColor={dodge(rgb((value) => value * share, gain))} />;
  });
/**
 * The stops, every tenth, of a mask that lets through `pass(t)` of a layer's light: black at opacity
 * 1 − pass over its white. `layer` maps that opacity to the opacity of each layer that draws it (in the
 * pool, layerAlpha).
 */
const passStops = (pass: (t: number) => number, layer = (alpha: number) => alpha) =>
  Array.from({length: 11}, (_, k) => (
    <stop key={k} offset={k / 10} stopColor="black" stopOpacity={layer(1 - Math.min(1, Math.max(0, pass(k / 10)))).toFixed(4)} />
  ));
/**
 * The flash's falloff, from the centre to the edge of the ellipse: around the lancet (FLASH_WASH) and
 * where it settles (FLASH_ROOM).
 */
const FLASH_FALLOFF = [[0, 1], [0.45, 0.36], [1, 0]] as const;
const ROOM_FALLOFF = [[0, 1], [0.5, 0.45], [1, 0]] as const;
/** On the candelabra, from the side facing the window to the opposite side. */
const RIM_FALLOFF = [[0, 1], [0.45, 0.3], [1, 0]] as const;
/**
 * Gains, the light added at the core of each surface per unit of scene intensity: the pool by moonlight
 * (`moon`, per unit of moonlight opacity); the part of it the marble scatters around (`glow`); what is
 * left at its end (`far`, the falloff along its length); the sky's diffuse light on the floor next to
 * each lancet (`sky`, per unit of opacity of the moonlit sky, the moonlight of the moonless lancet,
 * SKY_GLOW); and, in the flash, the light it brings through the lancet facing it (`flash`, with the
 * lightning sky covering the whole glass: that of a sharp pool next to the wall, spread into the wide
 * brightness, STORM_POOL), the wall around the lancet (`wash`), the floor and the foot of the wall where
 * its light settles (`room`) and the candelabra's side facing the window (`rim`). The flash gains apply
 * to what is painted before any warm light: multiplying the candles' warmth would make them burn
 * brighter at every lightning strike. That is why `wash` is high: it multiplies only the dark stone of
 * the wall, without the moonlight and the candles on top, and at the defaults takes the moulding next to
 * the jamb to ≈ 2× at sill height and to ≈ 1.6× at impost height, below the glass; the wainscot, with
 * only the reflection, stays at ≈ 1.3×.
 * Lights add; gains on top of each other multiply, Cb·(1 + g₁)·(1 + g₂). That is why, where two settle
 * on the same floor, one passes under the other divided by 1 + the other's gain, and the two add,
 * Cb·(1 + g₁ + g₂): the reflection and the diffuse sky under the moonlight pool (hi-room-floor) and, in
 * lightning, under its brightness (hi-storm-hole). The lightning brightness adds to the moonlight pool
 * up to a ceiling (FLASH_CEILING, hi-storm-under-pool): added without it, the two gains took the pool,
 * with moonlight and lightning at full, to a spotlight as bright as the glass that lights it.
 * Measured on the frame (seed 113, 60 fps; added luma, mean and p90, against the same frame without
 * moonlight or without lightning): in the dark (790), the moonlight pool adds ≈ +21 (p90 +36) and, with
 * moonlight 1, ≈ +31 (p90 +54); next to the moonless lancet the diffuse sky adds < +1 (at most ≈ +6 to
 * +9), and its glass sits at ≈ 3/4 of the moon's (≈ 44 against ≈ 59). At the lightning peak through the
 * moon's lancet (173), the brightness adds ≈ +20 over the pool (≈ +25 without moonlight: near the
 * ceiling it adds less; this is the mean over the area, and at the core of each lit pane it adds
 * only ≈ 1/3 of what it would add without moonlight, so that, at the peak, the panes keep ≈ half of
 * their contrast against the floor around them: the pool fades for an instant, without lighting up or
 * getting sharper) and the p90 of the floor there sits at ≈ 105 against the median ≈ 131 of the lit
 * glass; with moonlight and lightning at full, ≈ 127 against ≈ 156. Through the moonless lancet (803),
 * the brightness adds ≈ +25 where the pool would fall (at most ≈ +44), ≈ 67 against ≈ 125 for the glass;
 * at full, ≈ 78 against ≈ 150. Nothing saturates.
 */
const GAIN = {moon: 30, flash: 4.2, glow: 0.25, far: 0.35, wash: 5, room: 0.9, rim: 0.6, sky: 30} as const;
/**
 * The light the flash brings through a lancet with its sky covering the whole glass, as the gain (per
 * channel, in the flash's tint over the marble) of a sharp pool next to the wall. The lightning
 * brightness (STORM_POOL) is that light, spread out; exported for the tests.
 */
export const FLASH_POOL_GAIN: Rgb = rgb((flash, c) => GAIN.flash * flash * MARBLE_BALANCE[c]!, FLASH_TINT);
/**
 * The ceiling of the light a lancet brings to the floor, in luma: FLASH_POOL_GAIN, that of a pool as
 * bright as the whole glass lit. The lightning brightness adds to the moonlight pool by the same law by
 * which the flash used to add to it: g + h·(1 − g/FLASH_CEILING), which grows with both and never goes
 * past the ceiling (hi-storm-under-pool).
 */
const FLASH_CEILING = lumaOfRgb(FLASH_POOL_GAIN);
/**
 * In a lightning strike, the lancet facing it gets the light of the bolt and of the lit clouds next to
 * it, which comes into the hall wide and soft (STORM_POOL) on the floor, on the wall around, at its foot
 * and on the candelabra. The one on the opposite wall sees only the sky brighten: the glass brightens
 * (with the lightning's `far` strength), but only FAR_LIGHT of that light comes into the hall, diffuse,
 * at the foot of the wall and on the candelabra, without the brightness on the floor. In neither one
 * does the flash change the moonlight pool, which stays at the moon's level.
 */
const FAR_LIGHT = 0.2;
/**
 * The stone against the glass of the opposite lancet (jamb, sill and the moulding around it, FLASH_WASH)
 * gets a little more than the hall: it is the first thing the light of the lit sky crossing the glass
 * meets. With FAR_LIGHT, the glass rose ≈ 2/3 of what the glass of the window facing the bolt rises, and
 * the stone next to it, ≈ 1/6: for an instant, the glass read as a panel lit from behind, stuck on the
 * wall. This way, the stone follows the flash seen in the glass, still well below the window facing the
 * bolt.
 */
const FAR_WASH = 0.35;

/**
 * The light of a lightning strike does not come from a point, like the moon's (half a degree of sky),
 * but from the bolt and the lit clouds around it, tens of degrees of sky. Through the lancet, a source
 * like that draws no panes, bars or window edge on the floor: each point of the lit sky sends its light
 * to a different place, and the whole is a wide, soft brightness. That is the flash's light on the
 * floor, through both lancets: an ellipse on the floor plane, centred on the lancet's footprint (that of
 * the moonlight pool, drawn on the left half and mirrored like it) and larger than it by `spread` m on
 * each side, along the light and sideways. Sharp, through the moonless lancet, it repeated the moonlight
 * pool mirrored, with the same panes and bars: the image of two moons; through the moon's, the pool went
 * from moonlight to a brighter drawing of the same panes, and the moon seemed to light up. Now, at the
 * moon's lancet, the brightness adds to the moonlight pool, which does not change (hi-storm-under-pool).
 */
const STORM_POOL = {spread: 0.55} as const;
/**
 * The falloff of the lightning brightness, from the centre to the edge of the ellipse (STORM_POOL): wide
 * and soft, with no edge.
 */
const STORM_FALLOFF = [[0, 1], [0.3, 0.85], [0.6, 0.45], [0.85, 0.12], [1, 0]] as const;
/**
 * The ellipse of the lightning brightness (on the left half, mirrored like the pool) and the gain at its
 * centre, as a fraction of the flash gain (GAIN.flash) in a sharp pool next to the wall (`peak`): the
 * one that gives it, summed over the floor, the same light a sharp flash pool would add, with the
 * falloff along it (GAIN.far), on the lit panes. It is the flash's light through the lancet, only spread
 * out: at the centre, ≈ 0.36 of the gain the sharp pool would have next to the wall.
 */
const STORM_POOL_MAP = (() => {
  const run = Math.hypot(MOON_DIRECTION.x, MOON_DIRECTION.z);
  const [hx, hz] = [MOON_DIRECTION.x / run, MOON_DIRECTION.z / run];
  const points = MOON_POOL_PANES.flat();
  const [along, across] = [points.map(([x, z]) => x * hx + z * hz), points.map(([x, z]) => z * hx - x * hz)];
  const [mid, half] = [(values: number[]) => (Math.min(...values) + Math.max(...values)) / 2,
    (values: number[]) => (Math.max(...values) - Math.min(...values)) / 2];
  const [s, t] = [mid(along), mid(across)];
  const [a, b] = [half(along) + STORM_POOL.spread, half(across) + STORM_POOL.spread];
  const centre = [s * hx - t * hz, s * hz + t * hx] as const;
  const ellipse = floorEllipse(centre, [hx, hz], a, b);
  // The light of each one, summed on the floor in squares of `cell` m: that of the sharp pool, its
  // falloff (from 1 to GAIN.far along MOON_POOL_AXIS, on screen) over the lit panes; that of the
  // ellipse, its radial falloff (STORM_FALLOFF) where it falls on the floor, through the projection.
  const {from, to} = MOON_POOL_AXIS;
  const fade = ([x, y]: Point) => 1 + (GAIN.far - 1) * Math.min(1, Math.max(0,
    ((x - from[0]) * (to[0] - from[0]) + (y - from[1]) * (to[1] - from[1])) / ((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2)));
  const falloff = (r: number) => {
    const next = STORM_FALLOFF.findIndex(([offset]) => offset >= r);
    if (next < 0) return 0;
    const [[r0, f0], [r1, f1]] = [STORM_FALLOFF[Math.max(0, next - 1)]!, STORM_FALLOFF[next]!];
    return r1 === r0 ? f1 : f0 + ((f1 - f0) * (r - r0)) / (r1 - r0);
  };
  const sum = (x0: number, x1: number, z0: number, z1: number, cell: number, value: (x: number, z: number) => number) => {
    let total = 0;
    for (let x = x0 + cell / 2; x < x1; x += cell) for (let z = z0 + cell / 2; z < z1; z += cell) total += value(x, z) * cell * cell;
    return total;
  };
  const pool = MOON_POOL_PANES.reduce((total, pane) => {
    const [xs, zs] = [pane.map(([x]) => x), pane.map(([, z]) => z)];
    return total + sum(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 0.01,
      (x, z) => (pointInPolygon([x, z], pane) ? fade(project(x, 0, z)) : 0));
  }, 0);
  const reach = Math.max(a, b) * 1.5;
  const patch = sum(centre[0] - reach, centre[0] + reach, centre[1] - reach, centre[1] + reach, 0.02,
    (x, z) => falloff(ellipse.radius(project(x, 0, z))));
  return {...ellipse, peak: pool / patch};
})();

/**
 * The shaft in the air is the moon's own rays (MOON_SHAFT_RAYS), each from the glass to the floor point
 * where it lands: thin (`width`, in px) and faint (`ray`) strokes, one over the other, which the blur
 * (hi-beam-soft) joins. That way it brightens in step with the lit air the eye crosses: more in the
 * middle, where the rays of all the panes cross, and nothing at the edge, without the flat,
 * straight-edged wedge of light that an evenly filled outline left lying on the floor. Only the lancet
 * that sees the moon has the shaft, and lightning does not light it: the moon's rays have its direction,
 * and the flash's light, which comes from a wide patch of sky, draws no shaft at all (it settles wide on
 * the floor, STORM_POOL, and in the reflection, FLASH_ROOM). Lit in the flash, the moon's shaft read as
 * the moon lighting up, and that of a moonless lancet, as a second moon. `moon` is the opacity of the
 * whole per unit of moonlight opacity. Measured at the defaults (seed 113, frame 803, with the moon on
 * the other side, the same drawing mirrored), on the floor under the shaft and outside the pool:
 * moonlight adds ≈ +3 luma (median) against ≈ +31 in the pool; at the shaft's edge the light rises from
 * 0 in ≈ 40 px.
 */
const SHAFT = {width: 3, ray: 0.18, moon: 7} as const;
/**
 * The shaft along the axis (MOON_SHAFT_AXIS, from the glass to the floor point): [offset, opacity]
 * pairs. Almost nothing over the glass, full in the air under the lancet and in front of the wainscot
 * (≈ 0.3–0.6) and low over the floor: there, the fog would read as settled light, and what lights the
 * floor is the pool.
 */
const BEAM_PROFILE = [[0, 0.03], [0.25, 0.35], [0.45, 0.55], [0.6, 0.32], [0.8, 0.12], [1, 0.1]] as const;
/**
 * The shaft in the air fades as it nears the content area, with no straight edge: the mask (hi-box-fade)
 * grows from 0, at the box's edge, to 1 at SHAFT_FADE px from it. Left of the box this erases it before
 * x 410; below it, where the air over the floor covers nothing, it runs down to the pool. The flash's
 * reflection in the hall (FLASH_ROOM) fades through the same mask.
 */
export const SHAFT_FADE = 100;
/**
 * How much of the shaft the mask lets show at a screen point (left half; the right is the mirror): the
 * distance to the box, from the left, from below or through the corner between the two, over SHAFT_FADE.
 * Greater than zero at every point outside the box on those sides; zero inside it.
 */
export const shaftVisibility = ([x, y]: Point) =>
  Math.min(1, Math.hypot(Math.max(0, CONTENT_BOX.left - x), Math.max(0, y - CONTENT_BOX.bottom)) / SHAFT_FADE);
/**
 * Where each lancet's flash lights the wall around it (left half), and the ellipse's radii. The sky
 * comes in from top to bottom: the brightest part is on the sill and the lower part of the jamb, which
 * the light crosses, and it fades along the moulding up to the tip of the arch, which still takes a
 * share. The glass and its stone stay out (hi-lit-walls). The ellipse is narrow: it ends before the
 * candles, which keep their own light.
 */
const FLASH_WASH = leftWall()(WINDOW.u, WINDOW.sill + 40);
const FLASH_WASH_RADII = [120, 335] as const;
/**
 * Below the sill, the light coming down through the lancet does not reach the wall: the stone of the
 * sill shades it, and the wainscot keeps only what the hall gives back. The mask hi-wash-fade gives the
 * flash's weight on the wall by height ([height in cm, weight] pairs): full until just below the sill,
 * about a third on the wainscot and a little less at the foot of the wall. On screen, the heights are
 * taken on the lancet's axis.
 */
const WASH_FADE = [[WINDOW.sill + 10, 1], [WINDOW.sill - 60, 0.4], [0, 0.35]] as const;
const WASH_FADE_Y = WASH_FADE.map(([v]) => leftWall()(WINDOW.u, v)[1]);
/**
 * Lightning comes in through the lancets towards the camera and the centre, like moonlight, and settles
 * on the floor between the foot of the wall, under the lancet, and the pool: that is where the hall
 * gives it back, a cool reflection on the floor and at the foot of the wall around it, far from the
 * candelabra. The mask hi-box-fade erases it before the edges of the content area, where the background,
 * which does not brighten, would mark a cut. On the floor, it adds to the moonlight pool and to the
 * lightning brightness (hi-room-floor, hi-storm-hole).
 */
const FLASH_ROOM = {x: 400, y: 945, rx: 320, ry: 200} as const;
/**
 * Over the game, the flash is painted on top, with no blending: the opacity that, at the core, brightens
 * the dark wall roughly as much as the opaque hall's gain does, a little below it, because covering
 * erases the texture. On the stone, the colour (WALL_LIGHT) is a light aqua: covering adds
 * α·(colour − wall), and the opaque hall adds wall × gain × FLASH_TINT, which, over the grey-green of
 * the stone, gives R:G:B ≈ 0.77:1:1. With this colour, what it adds has that tint across the whole wall,
 * from the wainscot to the jamb; a bluish white added a neutral grey, and the flash read as fog in front
 * of the wall, not as the hall's cool light. Covering also flattens what is lighter: the sill top, just
 * below the glass, which the opaque hall's gain takes almost to white, stayed at the wall's tone. It
 * gets a cover of its own, only there (SILL_TOPS), of a cool white (SILL_LIGHT), strong along its whole
 * length (SILL_STRENGTH), so that the lit edge under the window is still there. Measured at the defaults
 * (seed 113, frame 803, left window): on the jamb, the cover adds ≈ (39, 51, 52) RGB against ≈ (44, 59,
 * 61) in the opaque hall; the top goes from ≈ 93 to ≈ 189 luma (≈ 206 in the opaque hall).
 * The velvet gets a cover of its own, a light red (VELVET_LIGHT): cool light on it lightens the red
 * rather than fading it to a greyish pink. The old gold on it (cord, tassel and rings) takes neither the
 * red of the velvet nor the cool of the wall, but a light gold (TIEBACK_LIGHT), with twice the strength
 * in the gradient (TIEBACK_STRENGTH): light multiplies what is painted, and the gold, being light, gains
 * much more than the dark velvet, as in the opaque hall.
 */
const FLASH_COVER = {wash: 0.7, room: 0.1, velvet: 1, sill: 1} as const;
const WALL_LIGHT = '#B9FFFF';
const SILL_LIGHT = '#DCFAF0';
const SILL_STRENGTH = 2.5;
const VELVET_LIGHT = '#DC6D65';
const TIEBACK_LIGHT = '#FFD98A';
const TIEBACK_STRENGTH = 2;
/** A flash cover over the game: the colour at the centre of the ellipse, with the same falloff as FLASH_FALLOFF. */
const coverStops = (color: string, strength = 1) => (
  <>
    <stop stopColor={color} stopOpacity={Math.min(1, strength)} />
    <stop offset="0.45" stopColor={color} stopOpacity={Math.min(1, 0.36 * strength)} />
    <stop offset="1" stopColor={color} stopOpacity="0" />
  </>
);
/** Height of the glass on screen, for the sky gradient in the flash. */
const GLASS_SPAN = [leftWall(-WINDOW.reveal)(WINDOW.u, WINDOW.spring + 90)[1], leftWall(-WINDOW.reveal)(WINDOW.u, WINDOW.sill)[1]] as const;
const WASH_SHAPE = {cx: FLASH_WASH[0], cy: FLASH_WASH[1], rx: FLASH_WASH_RADII[0], ry: FLASH_WASH_RADII[1]} as const;
const ROOM_SHAPE = {cx: FLASH_ROOM.x, cy: FLASH_ROOM.y, rx: FLASH_ROOM.rx, ry: FLASH_ROOM.ry} as const;
/**
 * shaftVisibility, drawn (the content of the mask hi-box-fade): ramps left of and below the box and, at
 * the corner between them, the radial distance to the corner; the three meet without a step at the lines
 * x 410 and y 850.
 */
const BOX_FADE = (
  <>
    <rect width={CONTENT_BOX.left} height={CONTENT_BOX.bottom} fill="url(#hi-box-fade-x)" />
    <rect x={CONTENT_BOX.left} y={CONTENT_BOX.bottom} width={1920 - CONTENT_BOX.left} height={1080 - CONTENT_BOX.bottom} fill="url(#hi-box-fade-y)" />
    <rect y={CONTENT_BOX.bottom} width={CONTENT_BOX.left} height={1080 - CONTENT_BOX.bottom} fill="url(#hi-box-fade-corner)" />
  </>
);

/**
 * Each lancet's flash on the walls (left half, the right mirrored), with the light that comes in through
 * it (full in the one facing the bolt; in the other, FAR_WASH and FAR_LIGHT): around the lancet (`wash`,
 * WASH_SHAPE) and at the foot of the wall, where the light settles (`room`, ROOM_SHAPE; the floor under
 * it is lit next to the pool, before the warm lights of the floor). Drawn right after the architecture,
 * before the candles' warmth and the moonlight, because a gain over the candlelight would make the
 * candles burn at every lightning strike.
 * In the opaque hall, it is gain over what is painted (the velvet gets redder, not pinker); the layers
 * stay in the frame outside the flash too, with zero gain (black colour: Cb·(1 + 0) = Cb, since
 * everything there is opaque), because a blend that appeared only in the flash would make the browser
 * composite the frame differently and change the anti-aliased edges in exactly those frames. Over the
 * game there is no blending at all: the mere presence of a color-dodge layer changes the alpha of the
 * clipped edges (and not stably between renders). There the flash is plain light, painted only while it
 * lasts, at the core of the kept surfaces, where alpha is already 1 and cannot change: cool on the wall,
 * light red on the velvet and golden on the gold of the tiebacks (each light masked out of the other
 * lights' surfaces).
 */
const FlashOnWalls = ({wash, room, transparent}: {wash: readonly number[]; room: readonly number[]; transparent: boolean}) => (
  <>
    {wash.map((flash, i) => (
      <g key={i} transform={i ? MIRROR : undefined}>
        {!transparent && <>
          <ellipse {...WASH_SHAPE} fill={`url(#hi-flash-wash-${i})`} clipPath="url(#hi-lit-walls)" mask="url(#hi-wash-fade)" style={DODGE} />
          <ellipse {...ROOM_SHAPE} fill={`url(#hi-flash-room-${i})`} clipPath="url(#hi-lit-walls)" mask="url(#hi-box-fade)" style={DODGE} />
        </>}
        {transparent && flash > 0 && <>
          <ellipse {...WASH_SHAPE} fill="url(#hi-flash-cover)" opacity={flash * FLASH_COVER.wash}
            clipPath="url(#hi-lit-walls-core)" mask="url(#hi-bare-walls)" />
          <g clipPath="url(#hi-lit-walls-core)">
            <ellipse {...WASH_SHAPE} fill="url(#hi-flash-sill)" opacity={flash * FLASH_COVER.sill}
              clipPath="url(#hi-sill-tops)" mask="url(#hi-bare-walls)" />
          </g>
          <ellipse {...ROOM_SHAPE} fill="url(#hi-flash-cover)" opacity={room[i]! * FLASH_COVER.room}
            clipPath="url(#hi-lit-core)" mask="url(#hi-bare-room)" />
          <ellipse {...WASH_SHAPE} fill="url(#hi-flash-velvet)" opacity={flash * FLASH_COVER.velvet}
            clipPath="url(#hi-velvet)" mask="url(#hi-no-tieback)" />
          <ellipse {...ROOM_SHAPE} fill="url(#hi-flash-velvet)" opacity={room[i]! * FLASH_COVER.velvet * (FLASH_COVER.room / FLASH_COVER.wash)}
            clipPath="url(#hi-velvet)" mask="url(#hi-no-tieback-room)" />
          <ellipse {...WASH_SHAPE} fill="url(#hi-flash-tieback)" opacity={flash * FLASH_COVER.velvet} clipPath="url(#hi-tieback)"
            mask="url(#hi-wash-fade)" />
          <ellipse {...ROOM_SHAPE} fill="url(#hi-flash-tieback)" opacity={room[i]! * FLASH_COVER.velvet * (FLASH_COVER.room / FLASH_COVER.wash)}
            clipPath="url(#hi-tieback)" mask="url(#hi-box-fade)" />
        </>}
      </g>
    ))}
  </>
);

/** Half width of the visible part of each light (LANCET.spans), with 3 px of clearance from the stone. */
const LIGHT_REACH = LANCET.spans.map(([left, right]) => (right - left) / 2 - 3);
/**
 * The top of the trees in each light, on screen: the smallest height of their outline across the whole
 * visible part of the light, up to the stone, where the bolt's glow reaches. The crowns are pine tips,
 * in both lights, and, at the edges of the light, they rise steeply.
 */
const TREE_TOPS = LANCET.spans.map(([left, right]) => {
  const outlines = flattenPath(LANCET.trees).map(({points}) => points);
  let top = Infinity;
  for (let x = left; x <= right; x += 0.5) {
    for (const outline of outlines) {
      outline.forEach((a, k) => {
        const b = outline[(k + 1) % outline.length]!;
        if (a[0] !== b[0] && (a[0] - x) * (b[0] - x) <= 0) top = Math.min(top, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
      });
    }
  }
  return top;
});
/**
 * Where the bolt fades, in px above the top of the trees of its light: from `from` to `to` the channel
 * and the glow around it go to zero. The channel runs on behind the trees, but a stretch that came down
 * close along the outline of a crown would leave the glow clipped against it, a smooth white arc that
 * reads as the tree lit along its outline, not as a bolt vanishing behind it. This way it is lost in the
 * brightness of the horizon before it reaches the crowns.
 */
const BOLT_FADE = {from: 32, to: 2} as const;
/**
 * The steps of a branch: outwards (`out`, in rad from vertical, towards the branch's side) and nearly
 * vertical (`back`, positive outwards, negative back), each with at most `step` of the light's half
 * width sideways; within `edge` px of the edge, the branch ends. The back steps, of at most ≈ 3 px, only
 * kink the channel: in a light 20 to 25 px wide, branches that went from one edge to the other and back,
 * in jumps of 7 to 14 px, stacked brackets (⊏⊐) that read as a scribble, not as a channel that branches.
 */
const BRANCH = {out: [0.55, 0.95], back: [-0.35, 0.1], step: 0.4, edge: 1} as const;

/**
 * A bolt seen through the lancet, behind the visible part of one of the lights (LANCET.spans: the front
 * one is partly hidden by the jamb). The channel comes down from the top of the sky in two kinds of
 * stretch: long straight runs, 15 to 34 px, nearly vertical, and short, steep jumps. Where one kind
 * gives way to the other, the heading changes at a sharp angle, and never more than two of the same kind
 * come in a row: the kinks are there in every seed. The jumps lean towards a point of the light that
 * changes from time to time (the channel meanders slowly), but the side of each one is drawn at random,
 * with no rhythm, and no stretch crosses the light from one edge to the other: in a light 20 to 25 px
 * wide, long diagonals going back and forth between the edges would read as a drawn zigzag, not as a
 * bolt. Everything is measured in the light itself (`reach`), and the kinks are the same in both lights.
 * One or two branches leave the top of the trunk and come down in short stretches (BRANCH), now leaning
 * towards the more open side of the light, now nearly vertical (the first three are leaning, vertical,
 * leaning: two sharp kinks in any seed). They always drift to the same side, thin out and fade towards
 * the tip, and end where the light ends, as if they went on behind the stone. The bolt is far away,
 * outside: it is drawn on screen, not on the glass plane, which would flatten it with the wall's
 * foreshortening. The drawing depends only on the lightning's seed; the panes clip it, and the lead, the
 * trees and the tracery pass in front of it. It fades just above the crowns of its light (BOLT_FADE).
 */
const lightningBolt = (shape: number) => {
  const random = createSeededRandom(shape);
  const light = random() < 0.5 ? 0 : 1;
  const [left, right] = LANCET.spans[light];
  const centre = (left + right) / 2;
  const reach = LIGHT_REACH[light]!;
  // Around the centre of the light: the room up to its edge, to the right (+1) or to the left (−1) of x.
  const room = (x: number, side: number) => Math.max(0, reach - side * x);
  const glass = leftWall(-WINDOW.reveal);
  const bottom = glass(WINDOW.u, WINDOW.sill + 10)[1];
  const trunk: Point[] = [[randomBetween(random, -0.6, 0.6) * reach, glass(WINDOW.u, WINDOW.spring + 120)[1]]];
  let target = randomBetween(random, -0.8, 0.8) * reach;
  let retarget = trunk[0]![1] + randomBetween(random, 50, 130);
  let [run, repeats] = [false, 0];
  while (trunk[trunk.length - 1]![1] < bottom) {
    const [x, y] = trunk[trunk.length - 1]!;
    if (y > retarget) {
      target = randomBetween(random, -0.8, 0.8) * reach;
      retarget = y + randomBetween(random, 50, 130);
    }
    const next = repeats >= 2 ? !run : random() < 0.45;
    [run, repeats] = [next, next === run ? repeats + 1 : 1];
    // The side is drawn at random, more likely towards the target the farther away it is.
    let side = random() < Math.min(0.85, Math.max(0.15, 0.5 + (0.45 * (target - x)) / reach)) ? 1 : -1;
    if (run) {
      // Straight run: up to 0.25 rad from vertical; with no room on one side, it leans to the other.
      const [length, heading] = [randomBetween(random, 15, 34), randomBetween(random, 0.03, 0.25)];
      if (room(x, side) < length * Math.sin(heading)) side = -side;
      trunk.push([x + side * length * Math.sin(heading), y + length * Math.cos(heading)]);
    } else {
      // Jump: 30 to 90% of the half width, 0.62 to 1.15 rad from vertical, without passing the edge.
      if (room(x, side) < 0.3 * reach) side = -side;
      const dx = Math.min(randomBetween(random, 0.3, 0.9) * reach, room(x, side));
      trunk.push([x + side * dx, y + dx / Math.tan(randomBetween(random, 0.62, 1.15))]);
    }
  }
  const branches = Array.from({length: 1 + Math.floor(random() * 2)}, () => {
    const start = trunk[Math.floor(randomBetween(random, 0.15, 0.55) * trunk.length)]!;
    // The branch drifts to the more open side of the light and never comes back: a channel moving away
    // from the trunk.
    const away = room(start[0], 1) >= room(start[0], -1) ? 1 : -1;
    const length = randomBetween(random, 35, 85);
    const branch: Point[] = [start];
    let [out, repeats] = [false, 0];
    while (branch[branch.length - 1]![1] - start[1] < length || branch.length < 7) {
      const [x, y] = branch[branch.length - 1]!;
      const index = branch.length - 1;
      let next = index < 3 ? index !== 1 : repeats >= 2 ? !out : random() < 0.5;
      // At the edge of the light, the branch passes behind the stone: it ends there, without bouncing to
      // the other side.
      if (next && room(x, away) < BRANCH.edge) {
        if (branch.length >= 7) break;
        next = false;
      }
      [out, repeats] = [next, next === out ? repeats + 1 : 1];
      const dy = randomBetween(random, 3, 8);
      if (out) {
        // One step outwards, steep, and short sideways (at most `step` of the half width); against the
        // edge, it shortens and keeps its angle.
        const slope = Math.tan(randomBetween(random, ...BRANCH.out));
        const dx = Math.min(dy * slope, BRANCH.step * reach, room(x, away));
        branch.push([x + away * dx, y + dx / slope]);
      } else {
        // One nearly vertical step, sometimes a little back: the sharp kink between two outward steps.
        const dx = dy * Math.tan(randomBetween(random, ...BRANCH.back));
        branch.push([Math.max(-reach, Math.min(reach, x + away * dx)), y + dy]);
      }
    }
    return branch;
  });
  const onScreen = (line: readonly Point[]) => line.map(([x, y]): Point => [centre + x, y]);
  const [points, branchPoints] = [onScreen(trunk), branches.map(onScreen)];
  // Each branch in stretches, from 0 (at the trunk) to 1 (at the tip), to thin it and fade it.
  const twigs = branchPoints.flatMap((branch) => branch.slice(1).map((point, i) => ({
    d: pathOf([branch[i]!, point], false), t: i / Math.max(1, branch.length - 2),
  })));
  return {
    trunk: pathOf(points, false),
    branches: branchPoints.map((branch) => pathOf(branch, false)).join(''),
    twigs,
    points,
    branchPoints,
    glow: points[Math.floor(points.length / 2)]!,
    fade: [TREE_TOPS[light]! - BOLT_FADE.from, TREE_TOPS[light]! - BOLT_FADE.to] as const,
  };
};
/** The path of each lightning strike, for the tests: the trunk of the bolt, on screen (left lancet). */
export const getLightningBoltPoints = (strike: LightningStrike): readonly Point[] => lightningBolt(strike.shape).points;
/** The branches of each lightning strike, for the tests, each from the trunk point it leaves from. */
export const getLightningBoltBranches = (strike: LightningStrike): readonly (readonly Point[])[] => lightningBolt(strike.shape).branchPoints;
/**
 * For the tests: where the bolt starts to fade and where it vanishes entirely (y on screen), and the top
 * of the trees of its light.
 */
export const getLightningBoltFade = (strike: LightningStrike) => {
  const bolt = lightningBolt(strike.shape);
  const light = LANCET.spans.findIndex(([left, right]) => bolt.points.every(([x]) => x >= left && x <= right));
  return {from: bolt.fade[0], to: bolt.fade[1], trees: TREE_TOPS[light]!};
};

/**
 * How much the lightning sky covers a lancet's moonlit glass (0–1): it grows with the flash up to the
 * end of the scale (no ceiling before 1), faster at the start. The lightning brightness on the floor,
 * which is the light of that glass, follows the same measure.
 */
const skyOf = (light: HauntedInteriorElement) => light.opacity ** 0.7;
/**
 * The moonlight pool is MOON_POOL_SAMPLES layers, each with 1/N of the opacity, and its filter
 * multiplies the alpha by POOL_NORMAL: where all of them cover, layers of alpha `layer` add up to
 * poolAlpha. layerAlpha is the inverse: the alpha of each layer for them to add up to `alpha`.
 */
const poolAlpha = (layer: number) => Math.min(1, POOL_NORMAL * (1 - (1 - layer / MOON_POOL_SAMPLES) ** MOON_POOL_SAMPLES));
const layerAlpha = (alpha: number) => MOON_POOL_SAMPLES * (1 - (1 - Math.min(1, alpha) / POOL_NORMAL) ** (1 / MOON_POOL_SAMPLES));
/** The falloff of the pool along its length (MOON_POOL_AXIS): the opacity of its gradient. */
const POOL_FADE: Profile = [[0, 1], [1, GAIN.far]];

export type HauntedInteriorPictureProps = {
  props: HauntedInteriorLoopProps;
  scene: HauntedInteriorElement[];
  /** The lightning strike in progress, if any: it gives the drawing of the bolt. */
  strike?: LightningStrike;
};

/** The whole frame, a pure function of the scene and the lightning in progress: without hooks, the tests render it. */
export const HauntedInteriorPicture = ({props, scene, strike}: HauntedInteriorPictureProps) => {
  const ofKind = (kind: HauntedInteriorElement['kind']) => scene.filter((item) => item.kind === kind);
  const atmosphere = props.colors[0];
  const moonlight = props.colors[1];
  const candle = props.colors[2] ?? atmosphere;
  const transparent = hasTransparentBackground(props);
  const candles = ofKind('candle');
  const chandelier = ofKind('chandelier')[0]!;
  const sideGlow = [candles.slice(0, 3), candles.slice(3)].map((group) => group.reduce((sum, light) => sum + light.glow, 0) / 3);
  const moons = ofKind('moonlight');
  const lightning = ofKind('lightning');
  const bolt = strike && props.lightningIntensity > 0 ? lightningBolt(strike.shape) : undefined;
  const tint = moonTint(moonlight);
  // The window facing the lightning in progress, if it really brightens (with lightningIntensity 0 the
  // frame is the same as one without lightning), and its light that comes in through each lancet: full
  // through the one facing it; through the other, FAR_WASH on the stone next to the glass and only
  // FAR_LIGHT, diffuse, in the hall.
  const facing = strike && lightning[strike.side]!.opacity > 0 ? strike.side : undefined;
  const flashIn = (share: number) => lightning.map((light, i) => light.opacity * (i === facing ? 1 : share));
  const [washIn, roomIn] = [flashIn(FAR_WASH), flashIn(FAR_LIGHT)];
  // The light that settles on the floor around the pool (the flash's reflection and the diffuse sky)
  // passes under the moonlight pool, at the moon's lancet (hi-room-floor), and, in lightning, under its
  // brightness, at the lancet facing it (hi-storm-hole), only as much as the lights add. Outside
  // lightning, cutting there would leave on the floor the hole of a light that does not exist.
  const floorMask = (i: number) => (i === MOON_SIDE
    ? (i === facing ? 'url(#hi-room-floor-both)' : 'url(#hi-room-floor)')
    : (i === facing ? 'url(#hi-room-floor-storm)' : 'url(#hi-box-fade)'));
  // The moonlight pool is the direct light of the glass on the floor, only at the lancet that sees the
  // moon, and lightning does not change it: its light does not come from the moon. Part of the light
  // spreads around (glow) and the rest stays in the sharp drawing of the panes, so that the two gains
  // together give the total at the core.
  const moonPool = (() => {
    const total = rgb((moon, c) => moons[MOON_SIDE]!.opacity * GAIN.moon * moon * MARBLE_BALANCE[c]!, tint);
    const glow = rgb((value) => GAIN.glow * value, total);
    return {total, glow, sharp: rgb((value, c) => (1 + value) / (1 + glow[c]!) - 1, total)};
  })();
  // The lightning brightness on the floor (STORM_POOL), at each lancet: only at the one facing it, as
  // far as its sky covers the glass (skyOf), and zero outside it. At the centre, `peak` of the flash
  // gain.
  const storms = lightning.map((light, i) => rgb((gain) => (i === facing ? STORM_POOL_MAP.peak * skyOf(light) * gain : 0), FLASH_POOL_GAIN));
  const storm = storms[facing ?? MOON_SIDE]!;
  // What the masks let through, along each gradient (t, 0–1). Under a gain g, a light that passes
  // divided by 1 + g adds to it: that way the reflection and the diffuse sky pass under the lightning
  // brightness and under the moonlight pool (`add`). The brightness passes under the pool by
  // (1 − g/FLASH_CEILING)/(1 + g) (`cap`): it adds up to the ceiling. The pool draws two layers, the
  // halo (glow) and the sharp panes (sharp), one over the other, with the effective opacity poolAlpha;
  // each mask repeats them, and the panes' mask takes what the halo's lacks to reach the total,
  // (1 + glow)·(1 + sharp) − 1.
  const stormPass = (t: number) => 1 / (1 + lumaOfRgb(storm) * shareAt(STORM_FALLOFF, t));
  const poolGainAt = (gain: Rgb) => (t: number) => lumaOfRgb(gain) * poolAlpha(shareAt(POOL_FADE, t));
  const [glowAt, sharpAt] = [poolGainAt(moonPool.glow), poolGainAt(moonPool.sharp)];
  const underPool = (law: (g: number) => number) => ({
    glow: (t: number) => law(glowAt(t)),
    sharp: (t: number) => law((1 + glowAt(t)) * (1 + sharpAt(t)) - 1) / Math.max(1e-9, law(glowAt(t))),
  });
  const poolPass = {
    add: underPool((g) => 1 / (1 + g)),
    cap: underPool((g) => Math.max(0, 1 - g / FLASH_CEILING) / (1 + g)),
  };
  // The lightning sky in each lancet: storm clouds lit behind the glass and, in front of them, the bolt,
  // much brighter; trees, lead and broken glass stay in silhouette against the flash. The bolt passes
  // behind them (the mask hi-bolt-behind cuts it where they are), so they keep their own tone and only
  // darken with the sky: nothing jumps more than the intensity asks.
  const lancet = (light: HauntedInteriorElement, side: 0 | 1) => {
    if (light.opacity <= 0) return false;
    const sky = skyOf(light);
    // The bolt grows with the intensity up to the end of the scale; the halo and glow around it fade
    // before the channel (proportional to glow²), so that the decay does not leave a trail of smoke.
    const boltOpacity = bolt ? light.glow * Math.sqrt(props.lightningIntensity) : 0;
    const broken = LANCET.broken[side];
    return (
      <g>
        <g opacity={sky}>
          <path d={LANCET.lights} fill="url(#hi-flash-sky)" />
          {/* With no glass in the way, the sky shows sharper and brighter through the hole in the pane. */}
          <path d={broken.hole} fill="#E4EBF4" opacity="0.55" />
        </g>
        {bolt && boltOpacity > 0 && (
          <g opacity={boltOpacity} mask={`url(#hi-bolt-behind-${side})`}>
            <ellipse cx={bolt.glow[0]} cy={bolt.glow[1]} rx="24" ry="140" fill="url(#hi-bolt-sky)" opacity={0.35 * light.glow} />
            <g mask="url(#hi-bolt-fade)">
              <path d={bolt.trunk + bolt.branches} fill="none" stroke="#A9C2FF" strokeWidth="9" strokeLinejoin="bevel" opacity={0.4 * light.glow} filter="url(#hi-bolt-glow)" />
              <path d={bolt.trunk} fill="none" stroke="#EAF0FF" strokeWidth="4" strokeLinejoin="bevel" opacity={0.7 * light.glow} filter="url(#hi-bolt-core)" />
              <g opacity={0.5 * light.glow} filter="url(#hi-bolt-core)">
                {bolt.twigs.map(({d, t}, k) => <path key={k} d={d} fill="none" stroke="#EAF0FF" strokeWidth={3 - 1.2 * t} strokeLinecap="round" opacity={1 - 0.7 * t} />)}
              </g>
              <path d={bolt.trunk} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="miter" strokeMiterlimit="3" />
              {bolt.twigs.map(({d, t}, k) => <path key={k} d={d} fill="none" stroke="#F4F7FF" strokeWidth={1.4 - 0.6 * t} strokeLinecap="round" opacity={1 - 0.65 * t} />)}
            </g>
          </g>
        )}
        <g opacity={sky}>
          <path d={LANCET.trees} fill="#030707" />
          <path d={LANCET.leading} fill="none" stroke="#050909" strokeWidth="1" opacity="0.7" />
        </g>
        {/* The edge of the hole and the cracks stay sharp while the flash fades: when the hole, bright in the
            flash and dark in moonlight, passes through the tone of the glass, they are what shows it. */}
        <g opacity={Math.min(1, sky * 2.5)}>
          <path d={broken.hole} fill="none" stroke="#070B0B" strokeWidth="1" opacity="0.8" />
          <path d={broken.cracks} fill="none" stroke="#070B0B" strokeWidth="0.9" opacity="0.8" />
        </g>
      </g>
    );
  };
  return (
    <svg viewBox="0 0 1920 1080" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="hi-warm-halo">
          <stop stopColor={candle} stopOpacity="0.7" />
          <stop offset="0.22" stopColor={candle} stopOpacity="0.22" />
          <stop offset="1" stopColor={candle} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hi-warm-wash">
          <stop stopColor={candle} stopOpacity="0.55" />
          <stop offset="0.35" stopColor={candle} stopOpacity="0.24" />
          <stop offset="1" stopColor={candle} stopOpacity="0" />
        </radialGradient>
        {/* Candlelight on the wall, the velvet and the floor: it outshines the moonlit glass. */}
        <radialGradient id="hi-warm-spill">
          <stop stopColor={candle} stopOpacity="0.55" />
          <stop offset="0.4" stopColor={candle} stopOpacity="0.2" />
          <stop offset="1" stopColor={candle} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hi-flame" x2="0" y2="1">
          <stop stopColor={candle} /><stop offset="0.75" stopColor="#F6D69D" /><stop offset="1" stopColor="#E2A652" />
        </linearGradient>
        <linearGradient id="hi-wax-warm">
          <stop stopColor="#77694f" /><stop offset="0.45" stopColor="#d1bd93" /><stop offset="1" stopColor="#5e5441" />
        </linearGradient>
        <linearGradient id="hi-bronze">
          <stop stopColor="#141813" /><stop offset="0.42" stopColor={BRASS} /><stop offset="0.6" stopColor="#473f2c" /><stop offset="1" stopColor="#141813" />
        </linearGradient>
        <radialGradient id="hi-fog">
          <stop stopColor={atmosphere} stopOpacity="0.64" /><stop offset="0.45" stopColor={atmosphere} stopOpacity="0.22" /><stop offset="1" stopColor={atmosphere} stopOpacity="0" />
        </radialGradient>
        {/* The shaft shows in the dusty air: faint next to the glass, fuller in the air under the lancet and
            low over the floor, where it would read as settled light; still visible just above the pool
            (BEAM_PROFILE). */}
        <linearGradient id="hi-beam" gradientUnits="userSpaceOnUse"
          x1={MOON_SHAFT_AXIS.from[0]} y1={MOON_SHAFT_AXIS.from[1]} x2={MOON_SHAFT_AXIS.to[0]} y2={MOON_SHAFT_AXIS.to[1]}>
          {BEAM_PROFILE.map(([offset, opacity]) => <stop key={offset} offset={offset} stopColor={moonlight} stopOpacity={opacity} />)}
        </linearGradient>
        {/* The shaft: the moon's rays, thin and faint, one over the other (see SHAFT). */}
        <g id="hi-shaft" fill="none" strokeWidth={SHAFT.width} strokeLinecap="round">
          {MOON_SHAFT_RAYS.map(([from, to], k) => <path key={k} d={pathOf([from, to], false)} opacity={SHAFT.ray} />)}
        </g>
        <radialGradient id="hi-cool-wash">
          <stop stopColor={moonlight} stopOpacity="0.5" /><stop offset="0.5" stopColor={moonlight} stopOpacity="0.18" /><stop offset="1" stopColor={moonlight} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hi-vignette" cx="50%" cy="50%" r="75%">
          <stop offset="0.6" stopColor="#020505" stopOpacity="0" /><stop offset="1" stopColor="#020505" stopOpacity="0.38" />
        </radialGradient>
        <radialGradient id="hi-eye-glow">
          <stop stopColor={candle} stopOpacity="0.55" /><stop offset="1" stopColor={candle} stopOpacity="0" />
        </radialGradient>
        <filter id="hi-beam-soft" x="-30%" y="-10%" width="160%" height="120%"><feGaussianBlur stdDeviation="9" /></filter>
        <filter id="hi-contact-soft" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="5" /></filter>
        {/* The pool: the lancet projected along each direction of the moon's cone. The filters bring the core
            back to alpha 1 (POOL_NORMAL); the gradient on each side carries the gain's colour and the falloff
            along the length, the same in the sharp drawing and in the halo. */}
        <g id="hi-pool">{MOON_POOL_LAYERS.map((d, i) => <path key={i} d={d} opacity={1 / MOON_POOL_SAMPLES} />)}</g>
        <filter id="hi-pool-edge" x="-5%" y="-10%" width="110%" height="120%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="0.9" />
          <feComponentTransfer><feFuncA type="linear" slope={POOL_NORMAL} /></feComponentTransfer>
        </filter>
        <filter id="hi-pool-glow" x="-40%" y="-60%" width="180%" height="220%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="8" />
          <feComponentTransfer><feFuncA type="linear" slope={POOL_NORMAL} /></feComponentTransfer>
        </filter>
        {/* The floor lights are gains, and one over the other would multiply, Cb·(1 + g₁)·(1 + g₂), instead of
            adding. The flash's reflection (FLASH_ROOM) and the diffuse sky pass under the moonlight pool
            (hi-room-floor, with the same layers and filters as the pool) and under the lightning brightness, at
            the lancet facing it (hi-storm-hole), divided by 1 + the gain of each: added, they give
            Cb·(1 + g₁ + g₂). With no moonlight or flash, the masks let everything through: the floor is not
            left with the hole of an unlit pool. The brightness passes under the pool up to the ceiling
            (hi-storm-under-pool, FLASH_CEILING). With hi-box-fade, the reflection still fades before the
            content area. */}
        {!transparent && <>
          {(['add', 'cap'] as const).flatMap((law) => (['glow', 'sharp'] as const).map((name) => (
            <linearGradient key={`${law}-${name}`} id={`hi-pool-${law}-${name}`} gradientUnits="userSpaceOnUse"
              x1={MOON_POOL_AXIS.from[0]} y1={MOON_POOL_AXIS.from[1]} x2={MOON_POOL_AXIS.to[0]} y2={MOON_POOL_AXIS.to[1]}>
              {passStops(poolPass[law][name], layerAlpha)}
            </linearGradient>
          )))}
          <mask id="hi-room-floor" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            {BOX_FADE}
            <use href="#hi-pool" fill="url(#hi-pool-add-glow)" filter="url(#hi-pool-glow)" />
            <use href="#hi-pool" fill="url(#hi-pool-add-sharp)" filter="url(#hi-pool-edge)" />
          </mask>
          <radialGradient id="hi-storm-hole" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform={STORM_POOL_MAP.transform}>
            {passStops(stormPass)}
          </radialGradient>
          <mask id="hi-room-floor-storm" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            {BOX_FADE}
            <path d={STORM_POOL_MAP.outline} fill="url(#hi-storm-hole)" />
          </mask>
          <mask id="hi-room-floor-both" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            {BOX_FADE}
            <use href="#hi-pool" fill="url(#hi-pool-add-glow)" filter="url(#hi-pool-glow)" />
            <use href="#hi-pool" fill="url(#hi-pool-add-sharp)" filter="url(#hi-pool-edge)" />
            <path d={STORM_POOL_MAP.outline} fill="url(#hi-storm-hole)" />
          </mask>
          <mask id="hi-storm-under-pool" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <rect width="1920" height="1080" fill="white" />
            <use href="#hi-pool" fill="url(#hi-pool-cap-glow)" filter="url(#hi-pool-glow)" />
            <use href="#hi-pool" fill="url(#hi-pool-cap-sharp)" filter="url(#hi-pool-edge)" />
          </mask>
        </>}
        {(['sharp', 'glow'] as const).map((name) => (
          <linearGradient key={name} id={`hi-pool-${name}-${MOON_SIDE}`} gradientUnits="userSpaceOnUse"
            x1={MOON_POOL_AXIS.from[0]} y1={MOON_POOL_AXIS.from[1]} x2={MOON_POOL_AXIS.to[0]} y2={MOON_POOL_AXIS.to[1]}>
            <stop stopColor={dodge(moonPool[name])} /><stop offset="1" stopColor={dodge(moonPool[name])} stopOpacity={GAIN.far} />
          </linearGradient>
        ))}
        {/* The lightning brightness on the floor at each lancet (STORM_POOL), with the floor's foreshortening. */}
        {storms.map((gain, i) => (
          <radialGradient key={i} id={`hi-storm-pool-${i}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform={STORM_POOL_MAP.transform}>
            {gainStops(gain, STORM_FALLOFF)}
          </radialGradient>
        ))}
        {/* The ramps of hi-box-fade (BOX_FADE). */}
        <linearGradient id="hi-box-fade-x" gradientUnits="userSpaceOnUse" x1={CONTENT_BOX.left} y1="0" x2={CONTENT_BOX.left - SHAFT_FADE} y2="0">
          <stop stopColor="white" stopOpacity="0" /><stop offset="1" stopColor="white" />
        </linearGradient>
        <linearGradient id="hi-box-fade-y" gradientUnits="userSpaceOnUse" x1="0" y1={CONTENT_BOX.bottom} x2="0" y2={CONTENT_BOX.bottom + SHAFT_FADE}>
          <stop stopColor="white" stopOpacity="0" /><stop offset="1" stopColor="white" />
        </linearGradient>
        <radialGradient id="hi-box-fade-corner" gradientUnits="userSpaceOnUse" cx={CONTENT_BOX.left} cy={CONTENT_BOX.bottom} r={SHAFT_FADE}>
          <stop stopColor="white" stopOpacity="0" /><stop offset="1" stopColor="white" />
        </radialGradient>
        <mask id="hi-box-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">{BOX_FADE}</mask>
        {/* Lightning: storm clouds in the panes, dark at the top and bright at the horizon, the bolt and the cool flash around it. */}
        <linearGradient id="hi-flash-sky" gradientUnits="userSpaceOnUse" x1="0" y1={GLASS_SPAN[0]} x2="0" y2={GLASS_SPAN[1]}>
          <stop stopColor="#5A6E8A" /><stop offset="0.5" stopColor="#8AA1BE" /><stop offset="0.85" stopColor="#B8CEE6" /><stop offset="1" stopColor={moonlight} />
        </linearGradient>
        <radialGradient id="hi-bolt-sky">
          <stop stopColor={LIGHTNING_COLOR} stopOpacity="0.6" /><stop offset="1" stopColor={LIGHTNING_COLOR} stopOpacity="0" />
        </radialGradient>
        {/* The flash's weight on the wall, which drops below the sill (WASH_FADE). */}
        <linearGradient id="hi-wash-fade-y" gradientUnits="userSpaceOnUse" x1="0" y1={WASH_FADE_Y[0]} x2="0" y2={WASH_FADE_Y[WASH_FADE_Y.length - 1]}>
          {WASH_FADE.map(([, weight], k) => (
            <stop key={k} offset={(WASH_FADE_Y[k]! - WASH_FADE_Y[0]!) / (WASH_FADE_Y[WASH_FADE_Y.length - 1]! - WASH_FADE_Y[0]!)}
              stopColor="white" stopOpacity={weight} />
          ))}
        </linearGradient>
        <mask id="hi-wash-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
          <rect width="1920" height="1080" fill="url(#hi-wash-fade-y)" />
        </mask>
        {washIn.map((flash, i) => (
          <radialGradient key={i} id={`hi-flash-wash-${i}`}>
            {gainStops(rgb((c) => flash * GAIN.wash * c, FLASH_TINT), FLASH_FALLOFF)}
          </radialGradient>
        ))}
        {/* Over the game, the same light, painted on top (no blending): cool on the wall, a light red on the
            velvet (hi-velvet) and a light gold on the gold of the tiebacks (hi-tieback). Each light stays off
            the other lights' surfaces: the cool one does not pass over the velvet or the gold (hi-bare-*), and
            the red one does not pass over the gold (hi-no-tieback*). Around the lancet, these masks also carry
            the drop below the sill (hi-wash-fade-y). */}
        {transparent && <>
          <radialGradient id="hi-flash-cover">{coverStops(WALL_LIGHT)}</radialGradient>
          <radialGradient id="hi-flash-sill">{coverStops(SILL_LIGHT, SILL_STRENGTH)}</radialGradient>
          <clipPath id="hi-sill-tops"><path d={SILL_TOPS} /></clipPath>
          <radialGradient id="hi-flash-velvet">{coverStops(VELVET_LIGHT)}</radialGradient>
          <radialGradient id="hi-flash-tieback">{coverStops(TIEBACK_LIGHT, TIEBACK_STRENGTH)}</radialGradient>
          <clipPath id="hi-velvet"><path d={CURTAIN_SHAPES} /></clipPath>
          <clipPath id="hi-tieback"><path d={CURTAIN_TIEBACKS} /></clipPath>
          <mask id="hi-bare-walls" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <rect width="1920" height="1080" fill="url(#hi-wash-fade-y)" /><path d={CURTAIN_SHAPES} fill="black" /><path d={CURTAIN_TIEBACKS} fill="black" />
          </mask>
          <mask id="hi-bare-room" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            {BOX_FADE}<path d={CURTAIN_SHAPES} fill="black" /><path d={CURTAIN_TIEBACKS} fill="black" />
          </mask>
          <mask id="hi-no-tieback" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <rect width="1920" height="1080" fill="url(#hi-wash-fade-y)" /><path d={CURTAIN_TIEBACKS} fill="black" />
          </mask>
          <mask id="hi-no-tieback-room" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            {BOX_FADE}<path d={CURTAIN_TIEBACKS} fill="black" />
          </mask>
        </>}
        {roomIn.map((flash, i) => (
          <linearGradient key={i} id={`hi-candelabra-rim-${i}`} gradientUnits="userSpaceOnUse" x1={CANDELABRA_SPAN[1]} y1="0" x2={CANDELABRA_SPAN[0]} y2="0">
            {gainStops(rgb((c) => flash * GAIN.rim * c, RIM_TINT), RIM_FALLOFF)}
          </linearGradient>
        ))}
        {/* The edge of the candelabra's thin pieces facing the window (RIM_EDGE). */}
        {!transparent && <>
          <filter id="hi-candelabra-edge-soft" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation={RIM_EDGE.soft} /></filter>
          <mask id="hi-candelabra-edge" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <path d={CANDELABRA_THIN} fill="white" />
            <path d={CANDELABRA_PATHS.arms} fill="none" stroke="white" strokeWidth={ARM_WIDTH} strokeLinecap="round" />
            <g transform={`translate(${-RIM_EDGE.x} ${RIM_EDGE.y})`} filter="url(#hi-candelabra-edge-soft)">
              <path d={CANDELABRA_THIN} fill="black" />
              <path d={CANDELABRA_PATHS.arms} fill="none" stroke="black" strokeWidth={ARM_WIDTH} strokeLinecap="round" />
            </g>
          </mask>
        </>}
        {roomIn.map((flash, i) => (
          <radialGradient key={i} id={`hi-flash-room-${i}`}>
            {gainStops(rgb((c) => flash * GAIN.room * c, FLASH_TINT), ROOM_FALLOFF)}
          </radialGradient>
        ))}
        {/* The sky's diffuse light on the floor next to each lancet (SKY_GLOW), with the floor's
            foreshortening: that of the moonlit sky, which is the moonless lancet's (SKY_SIDE), the same in
            both. */}
        {!transparent && moons.map((_, i) => (
          <radialGradient key={i} id={`hi-sky-glow-${i}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform={SKY_GLOW_MAP.transform}>
            {gainStops(rgb((moon, c) => moons[SKY_SIDE]!.opacity * GAIN.sky * moon * MARBLE_BALANCE[c]!, tint), SKY_FALLOFF)}
          </radialGradient>
        ))}
        {/* The bolt is out there: the trees, lead, hole edge and cracks of each window cut it. */}
        {LANCET.broken.map((broken, side) => (
          <mask key={side} id={`hi-bolt-behind-${side}`} maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <path d={LANCET.lights} fill="white" />
            <path d={LANCET.trees} fill="black" />
            <path d={LANCET.leading + broken.hole + broken.cracks} fill="none" stroke="black" strokeWidth="1.2" />
          </mask>
        ))}
        {/* The bolt fades before the crowns (BOLT_FADE). */}
        {bolt && <>
          <linearGradient id="hi-bolt-fade-y" gradientUnits="userSpaceOnUse" x1="0" y1={bolt.fade[0]} x2="0" y2={bolt.fade[1]}>
            <stop stopColor="white" /><stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="hi-bolt-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <rect width="1920" height="1080" fill="url(#hi-bolt-fade-y)" />
          </mask>
        </>}
        <filter id="hi-bolt-glow" x="-100%" y="-10%" width="300%" height="120%"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id="hi-bolt-core" x="-60%" y="-10%" width="220%" height="120%"><feGaussianBlur stdDeviation="0.8" /></filter>
        {/* Over the game, moonlight and flashes stay at the core of the kept surfaces: the alpha of the edges
            does not change. */}
        <clipPath id="hi-retained-core"><path d={RETAINED_CORE} /></clipPath>
        <clipPath id="hi-floor-visible"><path d={transparent ? FLOOR_VISIBLE.transparent : FLOOR_VISIBLE.opaque} /></clipPath>
        <clipPath id="hi-side-walls"><path d={SIDE_WALLS} /></clipPath>
        <clipPath id="hi-ceiling"><path d={CEILING} /></clipPath>
        <clipPath id="hi-retained"><path d={RETAINED} /></clipPath>
        <clipPath id="hi-outside-box"><path d={OUTSIDE_BOX} clipRule="evenodd" /></clipPath>
        {/* What the flash lights on the walls: the walls and the velvet that passes in front of the lancets,
            but never the glass plane: neither the sky, which is the source of the light, nor the stone around
            it (plate, mullion and transoms), seen against the flash, in silhouette. The jamb and the sill,
            which the light crosses, brighten. On the floor, which does not touch the glass, hi-floor-visible is
            enough. */}
        <clipPath id="hi-lit-walls"><path d={SIDE_WALLS + TRACERY_PLATE} clipRule="evenodd" /><path d={CURTAIN_SHAPES} /></clipPath>
        <clipPath id="hi-lit-walls-core"><path d={WALLS_CORE + TRACERY_PLATE} clipRule="evenodd" /><path d={CURTAIN_SHAPES} /></clipPath>
        <clipPath id="hi-lit-core"><path d={RETAINED_CORE + TRACERY_PLATE} clipRule="evenodd" /><path d={CURTAIN_SHAPES} /></clipPath>
        {/* The light fades before it reaches the content area: the box stays still and calm. */}
        <filter id="hi-mask-soft" x="-10%" y="-15%" width="120%" height="130%"><feGaussianBlur stdDeviation="10" /></filter>
        <mask id="hi-outside-content" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
          <rect width="1920" height="1080" fill="white" />
          <rect x={CONTENT_BOX.left - 32} y={CONTENT_BOX.top - 32} width={CONTENT_BOX.right - CONTENT_BOX.left + 64}
            height={CONTENT_BOX.bottom - CONTENT_BOX.top + 64} fill="black" filter="url(#hi-mask-soft)" />
        </mask>
      </defs>

      {/* Over the game, the whole frame is cut out at the content area, which stays fully transparent. */}
      <g clipPath={transparent ? 'url(#hi-outside-box)' : undefined}>
        <HauntedInteriorArchitecture atmosphere={atmosphere} moonlight={moonlight} candle={candle} transparent={transparent}
          candleIntensity={props.candleIntensity} moonlightIntensity={props.moonlightIntensity}
          lancets={[lancet(lightning[0]!, 0), lancet(lightning[1]!, 1)]}>
          {/* Light on the floor, under the velvet and the candelabras: the lightning's reflection, the sky's
              diffuse light next to the lancets, the warmth of the chandelier and the candles, the lit panes the
              moon's lancet stretches across the hall and, in a lightning strike, its wide brightness next to
              the lancet facing it. The reflection and the sky come first, as gain over the marble and the band
              still without warm light (see FlashOnWalls), and pass under the pool and the brightness in the
              right measure (floorMask). The sky is a faint, wide brightness at the foot of the wall (SKY_GLOW);
              at the moonless lancet, it is all the light that comes in outside a lightning strike. */}
          {!transparent && lightning.map((_, i) => (
            <g key={i} transform={i ? MIRROR : undefined}>
              <ellipse {...ROOM_SHAPE} fill={`url(#hi-flash-room-${i})`} clipPath="url(#hi-floor-visible)" mask={floorMask(i)} style={DODGE} />
              <path d={SKY_GLOW_MAP.outline} fill={`url(#hi-sky-glow-${i})`} clipPath="url(#hi-floor-visible)" mask={floorMask(i)} style={DODGE} />
            </g>
          ))}
          <g clipPath="url(#hi-floor-visible)">
            {!transparent && (
              <ellipse cx={CHANDELIER_FLOOR[0]} cy={CHANDELIER_FLOOR[1]} rx="560" ry="120" fill="url(#hi-warm-wash)" opacity={chandelier.glow * 0.2} />
            )}
            {sideGlow.map((glow, i) => (
              <g key={i} transform={i ? MIRROR : undefined}>
                <ellipse cx={CANDLE_POOL[0]} cy={CANDLE_POOL[1]} rx="330" ry="92" fill="url(#hi-warm-spill)" opacity={glow} />
              </g>
            ))}
          </g>
          {/* The pool falls on the marble field, outside the bands: over the game it has nowhere to land. It
              lights the floor (gain), it does not cover it: joints and checkerboard stay visible inside it, in
              the flash too. The halo around it is the pool itself blurred (the marble scatters a little of the
              light): only the lit panes produce it, so the band the sill shades, the stone around the oculus
              and the shadow of the bars stay darker. Lightning does not draw panes: through both lancets, its
              light on the floor is the wide brightness (STORM_POOL), which, at the moon's lancet, passes under
              the pool as far as the two add (hi-storm-under-pool). It stays in the frame also without light,
              with zero gain, like the flash layers (see FlashOnWalls): it only lights up in a lightning strike
              facing the lancet. */}
          {!transparent && moons.map((_, i) => (
            <g key={i} transform={i ? MIRROR : undefined}>
              {i === MOON_SIDE && <>
                <use href="#hi-pool" fill={`url(#hi-pool-glow-${i})`} filter="url(#hi-pool-glow)" clipPath="url(#hi-floor-visible)" style={DODGE} />
                <use href="#hi-pool" fill={`url(#hi-pool-sharp-${i})`} filter="url(#hi-pool-edge)" clipPath="url(#hi-floor-visible)" style={DODGE} />
              </>}
              <path d={STORM_POOL_MAP.outline} fill={`url(#hi-storm-pool-${i})`} clipPath="url(#hi-floor-visible)"
                mask={i === MOON_SIDE ? 'url(#hi-storm-under-pool)' : undefined} style={DODGE} />
            </g>
          ))}
        </HauntedInteriorArchitecture>

        {/* Lightning: the wall around each lancet and its foot, where the light settles, brighten, always
            outside the content area and never on the glass plane. Before the candles' warmth and the moonlight:
            the flash multiplies the painted wall, not the light already on it. */}
        <FlashOnWalls wash={washIn} room={roomIn} transparent={transparent} />

        {/* The chandelier warms the ceiling around it; the ceiling stays still while the chandelier swings. */}
        {!transparent && (
          <g clipPath="url(#hi-ceiling)">
            <ellipse cx={CHANDELIER_PARTS.glow[0]} cy={CHANDELIER_PARTS.glow[1] - 50} rx="460" ry="170" fill="url(#hi-warm-wash)" opacity={chandelier.glow * 0.75} />
          </g>
        )}

        {/* Candle warmth on the wall, the velvet and the portrait, following the flames on each side. */}
        <g clipPath="url(#hi-side-walls)">
          {sideGlow.map((glow, i) => (
            <g key={i} transform={i ? MIRROR : undefined}>
              <ellipse cx={CANDLE_WASH[0]} cy={CANDLE_WASH[1]} rx="340" ry="480" fill="url(#hi-warm-spill)" opacity={Math.min(1, glow * 1.2)} />
            </g>
          ))}
        </g>

        {/* Moonlight: the wall around each lancet gets the cool light (on the moonless one, only the sky's,
            faint). The shaft comes down only from the one that sees the moon, and lightning does not light it
            (see SHAFT). */}
        {moons.map((light, i) => (
          <g key={i} transform={i ? MIRROR : undefined}>
            {/* Drawn on the left half and mirrored. */}
            <g clipPath="url(#hi-side-walls)">
              <ellipse cx={MOON_WASH[0]} cy={MOON_WASH[1]} rx="130" ry="330" fill="url(#hi-cool-wash)" opacity={Math.min(1, light.opacity * 1.3)} />
            </g>
            {/* The shaft fades before the content area and, below it, reaches the pool. */}
            {i === MOON_SIDE && (
              <g mask="url(#hi-box-fade)">
                <g clipPath={transparent ? 'url(#hi-retained-core)' : 'url(#hi-outside-box)'}>
                  <g filter="url(#hi-beam-soft)">
                    <use href="#hi-shaft" stroke="url(#hi-beam)" opacity={light.opacity * SHAFT.moon} />
                  </g>
                </g>
              </g>
            )}
          </g>
        ))}

        {/* The eyes of the portraits: painted on the canvas, they share the same foreshortening. */}
        {ofKind('eyes').map((eyes, index) => (
          <g key={index} opacity={eyes.opacity}>
            {PORTRAIT_EYE_POINTS[index]!.map(([x, y], k) => (
              <g key={k} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${PORTRAIT_SQUASH.toFixed(3)} 1)`}>
                <ellipse rx="13" ry="9" fill="url(#hi-eye-glow)" />
                <path d="M-3 -1 Q0 1 3 -1" stroke={candle} strokeWidth="1.5" fill="none" />
              </g>
            ))}
          </g>
        ))}

        <Chandelier {...chandelier} transparent={transparent} />
        {!transparent && <circle cx={CHANDELIER_PIVOT[0]} cy={ROSE_TOP} r="3" fill="#4a4735" />}
        {/* In the opaque hall, the side of each candelabra facing the window catches the flash (zero gain in
            the dark, like the layers above); over the game, where there is no blending, it stays as it is. */}
        {[false, true].map((right) => (
          <g key={String(right)} transform={right ? MIRROR : undefined}>
            <Candelabra rim={transparent ? undefined : `url(#hi-candelabra-rim-${right ? 1 : 0})`} />
          </g>
        ))}
        <g mask="url(#hi-outside-content)" clipPath="url(#hi-outside-box)">
          {candles.map((light, i) => (
            <ellipse key={i} cx={light.x} cy={light.y + 10} rx="96" ry="130" fill="url(#hi-warm-halo)" opacity={light.glow * 0.28} />
          ))}
        </g>
        {candles.map((light, i) => <CandleFlame key={i} {...light} solid={transparent} />)}

        {/* Over the game, fog and dust stay in what is left of the hall: walls and floor bands. */}
        <g clipPath={transparent ? 'url(#hi-retained)' : undefined}>
          {ofKind('fog').map((fog, i) => <g key={i} opacity={fog.opacity}>
            <ellipse cx={fog.x} cy={fog.y} rx={660 * fog.scale} ry={FOG_RY * fog.scale} fill="url(#hi-fog)" />
            <ellipse cx={fog.x + 190} cy={fog.y + 34} rx={510 * fog.scale} ry="32" fill="url(#hi-fog)" />
          </g>)}
          {ofKind('dust').map((dust, i) => <circle key={i} cx={dust.x} cy={dust.y} r={dust.scale} fill={moonlight} opacity={dust.opacity} />)}
        </g>
        {!transparent && <rect width="1920" height="1080" fill="url(#hi-vignette)" />}
      </g>
    </svg>
  );
};

export const HauntedInteriorLoop = (props: HauntedInteriorLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return (
    <Canvas {...props}>
      <HauntedInteriorPicture props={props} scene={getHauntedInteriorScene(props, frame, durationInFrames)}
        strike={getActiveStrike(props, frame, durationInFrames)} />
    </Canvas>
  );
};
