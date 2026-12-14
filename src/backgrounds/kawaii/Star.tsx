/**
 * Star — the luminous punctuation of KawaiiLoop v2. NO FACE.
 *
 * Author's decision: the star is PRINTED, a sibling of the Heart's gummy sweet — same print
 * shop, same three plates, same light vector. It is not a lit body nor a 3D render:
 *  1. the flat pastel plate, with a very short gouache ramp just so the body does not
 *     look dead at 110px;
 *  2. the violet plate pushed OFF REGISTER towards the light. Where the two plates
 *     do not meet, the violet prints alone: a HARD-edged crescent on the lower-right
 *     flank. It is the piece's only shadow, and it exists even with `gloss` 0;
 *  3. the same move slipping less, in cream, ON TOP of the dark crescent — the light
 *     that leaked at the opposite rim. It is what holds the piece over dark video.
 * On top, the white gouache: ONE lune on the upper-left flank of the top arm, plus a
 * short wisp on the top edge of the left arm. Both marks stay on the SAME side —
 * two light marks on opposite sides of the upper half would become a pair of eyes, and
 * rule number 1 of the brief is that this piece has no face. For the same reason there is
 * no loose round mark in the middle of the body.
 *
 * The silhouette is twisted by hand: five arms of unequal lengths, angles and
 * thicknesses, round-bottomed valleys (not gashes) and blunt tips with a different radius
 * on each. No axis of symmetry, no compass: the top tip falls some three
 * degrees right of the axis and no pair of arms shares the same angle or the same radius.
 *
 * `rotation` is the piece's hand tilt, not its orbit: the light travels along with the
 * body, the way a printed pattern turns with the paper. Use small angles.
 */
export interface StarProps {
  x: number; y: number;   // centre
  size: number;           // half-height in px; ~6 to 110
  rotation: number;       // degrees
  opacity: number;        // 0 to 1, applied on the <g>
  variant: number;        // 0 filled, 1 twinkle, 2 hollow
  color: string;
  gloss: number;          // 0 to 1
  id: string;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Half-height the silhouettes were drawn at; `size` scales the whole group. */
const UNIT = 50;

/** Width of the hollow variant's band, in local units. Thick on purpose: at 8px it still prints. */
const BAND = 9.4;

/** The second plate's ink. Violet reads as shadow on strawberry, vanilla and matcha. */
const INK = '#5C63A8';

/** The third plate: cream, the light that leaked. Never pure white. */
const BLEED = '#FFF3E4';

/** Giant rectangle: plates 2 and 3 are painted on it, clipped by the mask. */
const COVER = 'M-200-200H200V200H-200Z';

/**
 * Variant 0 — the body. A 10-vertex polygon with a cubic fillet per vertex, frozen:
 * asymmetric in a way that can be repeated.
 */
const BODY = [
  'M-2.2-46C0.6-50.3 4.9-50.4 7.5-45.9',
  'L12.4-37.1C18.4-26.6 25.1-21.3 36.2-17.9',
  'L46.4-14.8C50.7-13.6 51.7-10 48.7-6.7',
  'L41.5 1.3C33.2 10.6 30.6 19 32.2 31.3',
  'L33.8 43.9C34.4 48.8 31.3 51.2 26.7 49.4',
  'L14.9 44.7C4.3 40.4-4.1 40.2-14.9 43.9',
  'L-24 47.1C-28.1 48.5-31.1 46.2-31 42',
  'L-30.5 31.5C-30.1 19.4-32.8 11.1-40.5 1.8',
  'L-48.8-8.4C-51.8-12.1-50.5-15.8-45.8-16.8',
  'L-36.3-18.9C-24.4-21.5-17.2-26.5-10.7-36.8',
  'L-2.2-46Z',
].join('');

/** The gouache lune: enters thin at the tip, thickens mid-flank, leaves thin at the valley. */
const GLOSS = [
  'M-8.9-36',
  'C-12.2-30.8-16.8-25-22.6-20.7',
  'C-25.8-18.3-28.6-17-31.6-16.3',
  'C-29.2-13.2-23.8-13.2-18.4-15.8',
  'C-14-18-10.4-26.4-8.9-36Z',
].join('');

/** The answering wisp, on the top edge of the left arm: same hand, same vector. */
const GLINT = 'M-44.6-14.5C-42.2-15.1-39.6-15.7-37.2-16.1C-39.4-14.6-41.6-13.3-43.4-12.8C-44.4-12.5-44.9-13.4-44.6-14.5Z';

/** Variant 2 — the same family, thinner, drawn to be TRACED by a stroke. */
const HOLLOW = [
  'M-3.1-43.2C-1.1-46.6 2-46.5 3.9-43.2',
  'L9.9-32.7C15.3-23.3 22.2-18.2 32.8-15.7',
  'L43.2-13.3C46.6-12.5 47.4-9.9 45.1-7.4',
  'L36.4 2.2C29.6 9.7 27.4 17.2 28.9 27.2',
  'L31 41.1C31.5 44.9 29.2 46.6 25.8 45.2',
  'L14.6 40.6C4.7 36.5-3.9 36.3-13.9 39.9',
  'L-23.9 43.6C-27 44.7-29.2 43-29 39.7',
  'L-27.9 28.1C-27 17.7-29.6 9.8-36.6 2',
  'L-45.1-7.5C-47.5-10.2-46.6-12.9-43.1-13.7',
  'L-32.5-16C-21.6-18.4-14.5-23.6-8.8-33.2',
  'L-3.1-43.2Z',
].join('');

/** Half-height the hollow reaches with its band, measured on the render: the group shrinks by it. */
const HOLLOW_REACH = 50.6;

/** On the hollow the band is too narrow for a lune: the gouache becomes two threads on the same edge. */
const HOLLOW_GLOSS = 'M-32.8-17.3C-22.4-19.8-15.3-24.8-9.4-34.3';
const HOLLOW_GLINT = 'M-41.4-13.9C-39.4-14.5-37-15.1-34.8-15.5';

/**
 * Variant 1 — the twinkle. Each quarter is a cubic whose controls fall almost on top of the
 * crossing: that is what makes the concave waist. Long top needle, a smaller bottom one,
 * the two side ones short and unequal.
 */
const kira = (up: number, right: number, down: number, left: number, waist: number) =>
  `M0 ${-up}`
  + `C0 ${-up * waist} ${right * waist} 0 ${right} 0`
  + `C${right * waist} 0 0 ${down * waist} 0 ${down}`
  + `C0 ${down * waist} ${-left * waist} 0 ${-left} 0`
  + `C${-left * waist} 0 0 ${-up * waist} 0 ${-up}Z`;

const KIRA_UP = 55.6;
const KIRA_DOWN = 44.4;
const KIRA = kira(KIRA_UP, 23.9, KIRA_DOWN, 19.4, 0.15);
const KIRA_CORE = kira(29.4, 12.9, 22.8, 10, 0.16);

/** The top needle is longer than the bottom one: moves the drawing down so `y` falls in the middle. */
const KIRA_DROP = (KIRA_UP - KIRA_DOWN) / 2;

export const Star = ({
  x, y, size, rotation, opacity, variant, color, gloss, id,
}: StarProps) => {
  const light = clamp01(gloss);
  const v = ((Math.round(variant) % 3) + 3) % 3;

  // The twinkle: two passes and no defs. The palette pass carries the piece over the
  // milk; the white core, pushed up-left, carries it over dark video.
  if (v === 1) {
    return (
      <g
        transform={
          `translate(${x} ${y}) rotate(${rotation}) scale(${size / UNIT}) translate(0 ${KIRA_DROP})`
        }
        opacity={opacity}
      >
        <path d={KIRA} fill={color} />
        <path
          d={KIRA_CORE}
          fill="#FFFFFF"
          opacity={0.3 + light * 0.7}
          transform="translate(-1.2 -1.9)"
        />
      </g>
    );
  }

  const hollow = v === 2;
  // The band spills half its width outside the path: shrinks the group so `size`
  // keeps meaning the same half-height in all three variants (measured on the render).
  const fit = hollow ? UNIT / HOLLOW_REACH : 1;
  const path = hollow ? HOLLOW : BODY;
  // The register slip. On the hollow it is smaller: the band is 9.4 wide, and a plate
  // slipping 5.7 as on the filled body would paint half the band violet.
  const inkOff = hollow ? 'translate(-2.1 -2.3)' : 'translate(-3.8 -4.2)';
  const bleedOff = hollow ? 'translate(-0.9 -1)' : 'translate(-1.6 -1.8)';
  const cutId = `${id}-star-cut`;
  const inkId = `${id}-star-ink`;
  const bleedId = `${id}-star-bleed`;
  const shadeId = `${id}-star-shade`;

  /** The same silhouette in any ink: filled is a fill, hollow is the same curve as a band. */
  const plate = (paint: string, shift?: string) => (
    <path
      d={path}
      fill={hollow ? 'none' : paint}
      stroke={hollow ? paint : 'none'}
      strokeWidth={BAND}
      strokeLinejoin="round"
      strokeLinecap="round"
      transform={shift}
    />
  );

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotation}) scale(${(size / UNIT) * fit})`}
      opacity={opacity}
    >
      <defs>
        {/* The gouache clip: the paint can run up to the rim as it runs on paper. */}
        <mask id={cutId} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="400">
          {plate('#FFFFFF')}
        </mask>
        {/* The MISREGISTRATION, built as a subtraction: the top plate is the piece minus itself
            pushed towards the light. What is left is a HARD-edged crescent on the lower-right
            flank — and it is left with the SAME thickness on the filled body and on the band. */}
        <mask id={inkId} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="400">
          {plate('#FFFFFF')}
          {plate('#000000', inkOff)}
        </mask>
        <mask id={bleedId} maskUnits="userSpaceOnUse" x="-200" y="-200" width="400" height="400">
          {plate('#FFFFFF')}
          {plate('#000000', bleedOff)}
        </mask>
        {/* Gouache, not render: the light ramp is short and the middle of the body stays flat. */}
        <linearGradient id={shadeId} x1="0.24" y1="0" x2="0.66" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.1" />
          <stop offset="0.3" stopColor="#FFFFFF" stopOpacity="0.02" />
          <stop offset="0.58" stopColor={INK} stopOpacity="0" />
          <stop offset="1" stopColor={INK} stopOpacity="0.09" />
        </linearGradient>
      </defs>

      {/* PLATE 1 — the pastel. */}
      {plate(color)}
      {!hollow && <path d={BODY} fill={`url(#${shadeId})`} />}

      {/* PLATE 2 — the weight: a hard-edged crescent on the lower-right flank. */}
      <path d={COVER} fill={INK} opacity="0.21" mask={`url(#${inkId})`} />
      {/* PLATE 3 — the light that leaked at the rim away from the light, on top of the crescent. */}
      <path
        d={COVER}
        fill={BLEED}
        opacity={0.05 + light * 0.16}
        mask={`url(#${bleedId})`}
      />

      {/* The white gouache, always in the same upper-left quadrant. */}
      <g mask={`url(#${cutId})`}>
        {hollow ? (
          <g stroke="#FFFFFF" fill="none" strokeLinecap="round">
            <path
              d={HOLLOW_GLOSS}
              strokeWidth="3.4"
              opacity={0.12 + light * 0.62}
              transform="translate(-1.6 -1.4)"
            />
            <path
              d={HOLLOW_GLINT}
              strokeWidth="2.4"
              opacity={0.08 + light * 0.44}
              transform="translate(-0.8 -1.2)"
            />
          </g>
        ) : (
          <g fill="#FFFFFF">
            <path d={GLOSS} opacity={0.08 + light * 0.72} />
            <path d={GLINT} opacity={0.05 + light * 0.46} />
          </g>
        )}
      </g>
    </g>
  );
};
