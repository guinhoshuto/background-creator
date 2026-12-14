/**
 * CLOUD — the mass of KawaiiLoop v2.
 *
 * POINT OF VIEW
 * A kawaii cloud is not vapour and not a weather-forecast icon: it is MASS that has settled.
 * So the silhouette has two subjects, and they are drawn with opposite rules:
 *
 *   ON TOP, the air. Lobes with frankly unequal spans (60 / 98 / 50 / 25 at the base),
 *   each with a horizontal tangent at the top and at the bottom of the joint — it is the
 *   ROUNDED floor of the valley that trades the scissor V for a cloud joint. One deep pinch
 *   per silhouette, always in a different place: it is the piece's signature.
 *
 *   BELOW, the weight. A calm line, almost without concavity, BROKEN IN ONE PLACE ONLY —
 *   the bulge, which swells well below the baseline, off centre. The weight lives at one
 *   point; spread over the whole foot it becomes a plate's lip, and the cloud becomes a puddle.
 *
 * The PAINT follows the same split, and it is gouache, not render:
 *   - a flat pastel plate, plus a very short gradient (milk on the shoulder, plum at the foot);
 *   - the belly is the SAME plate reprinted off register, three hard-edged coats.
 *     Where the two plates do not meet the plum prints alone: it thickens where the
 *     underside is horizontal, vanishes where it turns upward, and is left INSIDE the notches —
 *     that is where the seam between lobes comes from, of shadow, never of outline;
 *   - one more coat only inside the bulge, with the edge starting and ending exactly
 *     at the two folds: it is what makes the bulge read as hanging mass and not as shadow;
 *   - the light comes in two passes, in the order the hand paints: the LUNE, wide and washed,
 *     painted spilling over the shoulder (the silhouette is what cuts it, so it touches the
 *     edge without becoming an outline); and the CORE, narrow and strong, inside it, touching
 *     nothing. Plus two dry touches and a speck on the smaller lobes.
 *
 * All of this is paint plate, opacity and edge: no <filter>, no blur, no
 * varnish — the piece stays matte over a light background and stays saturated over video.
 */

export interface CloudProps {
  x: number; y: number;   // centre
  scale: number;          // 1 ~= 230px wide
  squashX: number;        // breathing, ~0.94 to 1.06
  squashY: number;
  rotation: number;       // degrees, small
  opacity: number;        // 0 to 1, applied on the <g>
  variant: number;        // 0, 1 or 2 — three different silhouettes
  color: string;
  gloss: number;          // 0 to 1 — strength of the white highlight
  id: string;
}

/** The second plate's ink. Cool plum: reads as shadow on mint, pink and vanilla. */
const INK = '#463A72';

/**
 * The belly's coats: dx, dy, opacity. The two vertical ones thicken the ink along
 * the whole bottom edge — that is what holds the silhouette when the video underneath lightens.
 * The third slides diagonally, against the light, and is left alone on each lower-right
 * flank and inside each notch: the seam.
 */
const PLATES: readonly (readonly [number, number, number])[] = [
  [0, -17, 0.05],
  [0, -9, 0.07],
  [-4, -5, 0.105],
];

/** The two seam passes: wide and almost nothing, then narrow and a touch stronger. */
const SEAM_PASS: readonly (readonly [number, number])[] = [
  [8.5, 0.022],
  [3.6, 0.032],
];

/** Giant rectangle: with evenodd against the shifted body, "everything but the body" is left. */
const COVER = 'M-300-300H300V300H-300Z';

interface Silhouette {
  /** The whole silhouette, centred on the origin. */
  body: string;
  /** The bulge's extra coat: a hard edge starting and ending at the folds. */
  bellyCoat: string;
  /** The lune: wide, washed, spilling over the shoulder that catches the light. */
  lune: string;
  /** The core: the second pass, narrow and strong, inside the lune. */
  core: string;
  /** Dry touches that answer, on secondary lobes. */
  touches: readonly string[];
  /** Little shadow tails running down from the notches. */
  seams: readonly string[];
  /** The speck: cx, cy, rx, ry, turn. */
  speck: readonly [number, number, number, number, number];
}

/* --------------------------------------------------------------- variant 0 */

/**
 * THE LOAF — 233 x 130, the cloud that carries a frame. Medium shoulder on the left (span 60),
 * the DOME right after it taking 98, the deep pinch dropping 36 at once, a medium lobe
 * (50) and a small stern knot tapering to the right. The bulge hangs in the centre,
 * 24 below the baseline, with the soft fold on the right and the crisp one on the left.
 */
const SHAPE_0: Silhouette = {
  body: [
    'M-116 8',
    'C-121-10-114-30-100-33',
    'C-92-35-80-34-72-31',     // shoulder crown: low, long, falling to the right
    'C-66-29-62-26-56-26',     // shallow scale, wide floor
    'C-48-26-50-46-42-56',     // the wall leaves with a touch of belly outward
    'C-32-70 4-74 18-58',      // THE DOME: span 98, crown 60
    'C26-46 30-32 42-32',      // the PINCH: drops 36, with a floor of 22
    'C52-32 56-46 62-52',
    'C70-56 84-52 92-44',      // medium lobe
    'C98-36 106-34 110-28',    // stern knot, so the flank does not become a straight chamfer
    'C118-18 121-8 117 3',     // right tip, round
    'C119 20 108 31 92 34',
    'C74 38 58 40 44 42',
    'C38 54 24 66 2 66',       // THE BULGE, soft fold on the right
    'C-20 66-36 58-44 44',     // crisp fold on the left
    'C-56 48-70 47-80 42',
    'C-90 38-98 38-102 32',
    'C-110 28-117 20-116 8Z',
  ].join(' '),
  bellyCoat: 'M-44 44C-28 54-6 56 16 52C29 49 39 46 44 42L64 130L-64 130Z',
  lune: 'M-57-30C-55-42-47-58-29-68C-35-50-41-38-43-26Z',
  core: 'M-47-30C-45-42-38-55-23-63C-30-50-35-40-38-28Z',
  touches: [
    'M-110 0C-108-16-102-30-92-34',
    'M58-36C62-48 68-54 76-53',
  ],
  seams: [
    'M-56-23C-53-16-54-10-57-5',
    'M42-29C45-18 44-8 40-2',
  ],
  speck: [100, -38, 4.2, 2.8, -34],
};

/* --------------------------------------------------------------- variant 1 */

/**
 * THE DRIFT — 247 x 104, two and a half times wider than tall. Four lobes, and the
 * first 51 of span are a lazy shoulder that only rises, with no crown at all. The mass
 * gathers to the RIGHT of centre, the pinch comes after it, and the bulge drops on the
 * OPPOSITE side: no vertical cuts this cloud into two similar halves.
 */
const SHAPE_1: Silhouette = {
  body: [
    'M-125 6',
    'C-130-10-122-25-110-27',
    'C-100-29-90-27-84-24',    // lazy shoulder, almost flat crown
    'C-80-22-79-20-74-20',
    'C-68-20-68-32-62-36',
    'C-56-40-44-39-36-33',     // medium lobe
    'C-30-29-27-27-21-27',
    'C-13-27-6-42 2-50',
    'C14-62 40-62 50-44',      // THE DOME, right of centre
    'C56-36 58-26 66-26',      // the PINCH, floor of 18
    'C76-26 78-36 84-40',
    'C92-45 104-42 110-33',    // stern lobe
    'C116-22 124-10 122 2',
    'C122 16 112 23 98 25',
    'C80 27 54 29 36 30',      // the calm line, very long
    'C22 31 8 33-4 35',
    'C-16 46-30 52-46 51',     // THE BULGE, on the flank opposite the dome: crisp fold here...
    'C-62 52-80 42-92 32',     // ...and melting back into the baseline here
    'C-104 26-120 18-125 6Z',
  ].join(' '),
  bellyCoat: 'M-4 35C-20 45-38 49-56 48C-72 47-84 41-92 32L-108 120L10 120Z',
  lune: 'M-18-30C-16-42-8-54 10-62C4-44-2-36-6-26Z',
  core: 'M-12-30C-10-40-2-50 14-57C7-43 2-36-1-27Z',
  touches: [
    'M-120-4C-118-16-110-25-100-27',
    'M-64-24C-60-33-53-39-46-38',
  ],
  seams: [
    'M-74-17C-72-11-73-5-75-1',
    'M-21-24C-19-18-20-12-22-8',
    'M66-23C69-14 68-5 65 0',
  ],
  speck: [100, -36, 4.6, 3, -30],
};

/* --------------------------------------------------------------- variant 2 */

/**
 * THE BUN — 172 x 132, square enough to stand in a corner of the frame. It is the
 * only one with the DOME at middle-right and with the pinch right after it, short and crisp. The
 * bulge sits right under the dome and is the deepest of the three: the piece weighs in the middle
 * instead of tipping to one side.
 */
const SHAPE_2: Silhouette = {
  body: [
    'M-84 14',
    'C-90-4-82-28-70-30',
    'C-62-32-56-30-50-26',     // shoulder with a short, tilted crown
    'C-46-24-44-21-40-21',
    'C-34-21-30-46-22-56',
    'C-10-72 22-72 34-52',     // THE DOME, the tallest of the three
    'C40-42 44-34 52-34',      // the PINCH, short and crisp
    'C62-34 63-42 70-46',
    'C78-50 84-46 87-38',      // stern lobe, well below the dome
    'C90-28 90-14 88 6',
    'C86 20 78 29 66 32',
    'C54 35 44 37 34 38',
    'C28 56 12 70-8 70',       // THE BULGE, the deepest, right under the dome
    'C-26 70-40 60-48 44',
    'C-58 47-72 41-78 31',
    'C-83 26-86 21-84 14Z',
  ].join(' '),
  bellyCoat: 'M34 38C23 53 7 60-11 59C-29 58-41 52-48 44L-68 130L58 130Z',
  lune: 'M-40-25C-38-37-31-53-12-65C-18-47-24-35-26-23Z',
  core: 'M-33-25C-31-37-24-51-8-60C-14-45-19-35-21-24Z',
  touches: [
    'M-86 4C-84-12-78-24-68-27',
    'M64-36C68-44 74-48 80-46',
  ],
  seams: [
    'M-40-18C-38-12-39-6-41-2',
    'M52-31C55-22 54-13 51-8',
  ],
  speck: [86, -28, 4.2, 2.8, -38],
};

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

export const Cloud = ({
  x,
  y,
  scale,
  squashX,
  squashY,
  rotation,
  opacity,
  variant,
  color,
  gloss,
  id,
}: CloudProps) => {
  // A ternary and not a raw index: any variant picks a shape (below 0.5, or NaN, the LOAF; from 1.5, the BUN).
  const s = variant >= 1.5 ? SHAPE_2 : variant >= 0.5 ? SHAPE_1 : SHAPE_0;
  const g = clamp01(gloss);
  const cutId = `${id}-cloud-cut`;
  const shadeId = `${id}-cloud-shade`;

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotation}) scale(${scale * squashX}, ${scale * squashY})`}
      opacity={opacity}
    >
      <defs>
        <mask id={cutId} maskUnits="userSpaceOnUse" x="-300" y="-300" width="600" height="600">
          <path d={s.body} fill="#FFFFFF" />
        </mask>
        {/* One gradient only, and a short one: a breath of milk on the shoulder, a thread of
            plum at the foot. The middle stays flat on purpose — gouache, not render. */}
        <linearGradient id={shadeId} x1="0.24" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.13" />
          <stop offset="0.2" stopColor="#FFFFFF" stopOpacity="0.035" />
          <stop offset="0.48" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="0.74" stopColor={INK} stopOpacity="0" />
          <stop offset="1" stopColor={INK} stopOpacity="0.1" />
        </linearGradient>
      </defs>

      <path d={s.body} fill={color} />
      <path d={s.body} fill={`url(#${shadeId})`} />

      {/* From here down the silhouette clips everything: the paint can run outside the
          shape as it runs on paper, and the edge is what trims it. */}
      <g mask={`url(#${cutId})`}>
        {PLATES.map(([dx, dy, o]) => (
          <path
            key={`${dx}:${dy}`}
            d={`${COVER} ${s.body}`}
            fillRule="evenodd"
            fill={INK}
            opacity={o}
            transform={`translate(${dx} ${dy})`}
          />
        ))}
        <path d={s.bellyCoat} fill={INK} opacity="0.075" />

        <g fill="none" stroke={INK} strokeLinecap="round">
          {SEAM_PASS.map(([w, o]) =>
            s.seams.map((d, i) => <path key={`${w}-${i}`} d={d} strokeWidth={w} opacity={o} />),
          )}
        </g>

        {/* The light, in the hand's order: wide lune, core inside it, dry touches, speck. */}
        <path d={s.lune} fill="#FFFFFF" opacity={0.035 + g * 0.24} />
        <path d={s.core} fill="#FFFFFF" opacity={0.045 + g * 0.42} />
        <g fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeWidth="3.4">
          {s.touches.map((d, i) => (
            <path key={i} d={d} opacity={0.03 + g * 0.22} />
          ))}
        </g>
        <ellipse
          cx={s.speck[0]}
          cy={s.speck[1]}
          rx={s.speck[2]}
          ry={s.speck[3]}
          transform={`rotate(${s.speck[4]} ${s.speck[0]} ${s.speck[1]})`}
          fill="#FFFFFF"
          opacity={0.03 + g * 0.3}
        />
      </g>
    </g>
  );
};

/* ======================= PREVIEW (not part of the piece) ======================= */
