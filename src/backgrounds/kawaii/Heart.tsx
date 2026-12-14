/**
 * Heart — the affectionate accent of KawaiiLoop v2. NO FACE.
 *
 * Author's decision: this is a GUMMY SWEET, not the "like" icon. The silhouette was
 * twisted by hand: the left lobe is fatter and rises higher than the right one, the valley
 * between them is wide and round-bottomed — not a gash — and the tip is a soft
 * NODULE that falls some five points right of the centre of mass. No axis of symmetry,
 * no compass: the whole piece leans a touch to the right.
 *
 * The piece is PRINTED, not rendered — the edges are brush, not airbrush:
 *  1. the flat pastel plate, with a very short gouache ramp just so the body does not
 *     look dead at large sizes;
 *  2. the violet plate pushed OFF REGISTER towards the light. Where the two plates
 *     do not meet, the violet prints alone: a HARD-edged crescent on the lower-right
 *     flank. That is the piece's only shadow, and it exists even with `gloss` 0;
 *  3. the same move slipping less, in cream, ON TOP of the dark crescent: it is the light
 *     that went through the gummy and leaked at the opposite rim. It is the thread that
 *     separates a gummy sweet from cut paper, and it is what holds the piece over dark video.
 * On top, ONE white gouache gesture on the upper-left shoulder — never the whole shape
 * in white. No loose round mark in the middle of the body: a stray light dot there
 * would read as an eye, and rule number 1 of the brief is that this piece has no face.
 *
 * `rotation` is the piece's hand tilt, not its orbit: the light travels along with the
 * body, the way a printed pattern turns with the paper.
 */
export interface HeartProps {
  x: number; y: number;   // centre
  size: number;           // half-height in px; ~8 to 120
  rotation: number;       // degrees
  opacity: number;        // 0 to 1, applied on the <g>
  variant: number;        // 0 filled, 1 hollow
  color: string;
  gloss: number;          // 0 to 1
  id: string;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Half-height the silhouette was drawn at; `size` scales the whole group. */
const UNIT = 50;

/** Width of the hollow variant's band, in local units. Thick on purpose: at 8px it still prints. */
const BAND = 14;

/** The second plate's ink. Violet reads as shadow on strawberry, vanilla and matcha. */
const INK = '#5C63A8';

/** The third plate: cream, the light that went through the gummy. Never pure white. */
const BLEED = '#FFF3E4';

/** Giant rectangle: with `evenodd` against the shifted body, "everything but the body" is left. */
const COVER = 'M-200-200H200V200H-200Z';

/**
 * Starts at the valley's left lip, climbs the fat dome, goes down the long flank to the
 * tip and comes back along the right side — lower, shorter and straighter — dropping into the
 * valley along a long ramp. The valley's two lips sit at different heights.
 */
const BODY = [
  'M-7.5-33',
  'C-13-45.5-22-52-33.5-51',
  'C-48-50.5-58-37.5-58-21',
  'C-58-4-51 13-40 26.5',
  'C-29 40-16 48-3 50.6',
  'C1.5 51.8 6 51.5 10.5 48.8',
  'C21.5 41 33 31.5 42.5 18.5',
  'C52 5.5 56-6 55-20',
  'C54.5-32.5 45.5-45 32.5-44.5',
  'C24.5-44 15-41 10.5-35',
  'C8-31.5 3.5-26.5-1.5-28',
  'C-4-28.8-6-30.5-7.5-33Z',
].join('');

/** The gouache gesture: enters thin, thickens mid-flank, leaves thin. */
const GLOSS = 'M-30-47.5C-43.5-43.5-55-32.5-56.5-16C-52-20-49-28-44-35C-40-40.5-34.5-44.8-30-47.5Z';

export const Heart = ({
  x, y, size, rotation, opacity, variant, color, gloss, id,
}: HeartProps) => {
  const hollow = variant === 1;
  const light = clamp01(gloss);
  // The hollow's band spills half its width outside the path: shrinks the group so
  // `size` keeps meaning the same half-height in both variants.
  const fit = hollow ? UNIT / (UNIT + BAND / 2) : 1;
  const cutId = `${id}-heart-cut`;
  const shadeId = `${id}-heart-shade`;

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotation}) scale(${(size / UNIT) * fit})`}
      opacity={opacity}
    >
      <defs>
        {/* The clip of the top plates: on the filled heart it is the silhouette, on the hollow
            one the band ITSELF. That way the paint can run outside the shape as it runs on paper. */}
        <mask id={cutId} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="400">
          <path
            d={BODY}
            fill={hollow ? 'none' : '#FFFFFF'}
            stroke={hollow ? '#FFFFFF' : 'none'}
            strokeWidth={BAND}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </mask>
        {/* Gouache, not render: the light ramp is short and the middle of the body stays flat. */}
        <linearGradient id={shadeId} x1="0.2" y1="0" x2="0.62" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.1" />
          <stop offset="0.3" stopColor="#FFFFFF" stopOpacity="0.02" />
          <stop offset="0.58" stopColor={INK} stopOpacity="0" />
          <stop offset="1" stopColor={INK} stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* PLATE 1 — the pastel. Filled is a fill; hollow is the same path as a thick, round band. */}
      <path
        d={BODY}
        fill={hollow ? 'none' : color}
        stroke={hollow ? color : 'none'}
        strokeWidth={BAND}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      <g mask={`url(#${cutId})`}>
        {!hollow && <path d={BODY} fill={`url(#${shadeId})`} />}

        {/* PLATE 2 — the sweet's weight: a hard-edged crescent on the lower-right flank. */}
        <path
          d={`${COVER} ${BODY}`}
          fillRule="evenodd"
          fill={INK}
          opacity="0.2"
          transform={hollow ? 'translate(-3 -3.3)' : 'translate(-4.1 -4.5)'}
        />
        {/* PLATE 3 — the light that went through the gummy and leaked at the rim away from the light. */}
        <path
          d={`${COVER} ${BODY}`}
          fillRule="evenodd"
          fill={BLEED}
          opacity={0.05 + light * 0.16}
          transform={hollow ? 'translate(-1.5 -1.6)' : 'translate(-1.7 -1.9)'}
        />

        {/* The white gesture. On the filled heart it is the lune on the shoulder; on the hollow
            one the band is too narrow to hold a lune, so it becomes two off-register brushstrokes
            on the edge that catches light — same hand, same vector. */}
        {hollow ? (
          <g stroke="#FFFFFF" fill="none" strokeLinecap="round">
            <path
              d="M-56.5-26C-59.5-17-58.5-5-52.5 8"
              strokeWidth="3.4"
              opacity={0.14 + light * 0.6}
              transform="translate(-2.2 -1.2)"
            />
            <path
              d="M-38-49C-33-50.5-28-50.5-24-48"
              strokeWidth="2.6"
              opacity={0.1 + light * 0.44}
              transform="translate(-0.6 -1.8)"
            />
          </g>
        ) : (
          <path d={GLOSS} fill="#FFFFFF" opacity={0.08 + light * 0.72} />
        )}
      </g>
    </g>
  );
};
