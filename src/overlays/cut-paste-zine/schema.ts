import {z} from 'zod';
import {kindPolicies, type AssetKind} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {FRAME_FITS, guidesField, overlayBoxFields, radiusField, shapeField} from '../shared';

/**
 * The fields of the Cut and Paste Zine overlays. The rules that need the drawing (what fits, what is
 * refused) live next to each kind's geometry: layout-chat.ts, layout-block.ts and layout-frame.ts.
 */

/** The cutting mat, the one color a buyer may change: what an MP4 or a GIF shows behind a piece. */
export const MAT_COLOR = '#1F4F43';

/** One approved drawing per piece and one palette, so no overlay has a seed or colors. */
const timingFields = {
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(8),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(MAT_COLOR),
};

const sizedFields = (kind: AssetKind) => {
  const {width, height, bleed} = getSize(kindPolicies[kind].defaultSizeId!);
  return {
    ...timingFields,
    ...overlayBoxFields({width, height, bleed}),
    guides: guidesField(),
    // The values of COPY_RATES (motion.ts).
    copies: z.union([z.literal(0), z.literal(4), z.literal(6)])
      .describe('How many times a second the photocopy changes to another print of the same sheet: 4, 6, or 0 for a still print. The paper and the text area never move')
      .default(4),
    ornamentOpenSides: z.array(z.enum(['left', 'top', 'right', 'bottom'])).max(4)
      .describe('Sides that face the scene\'s outer margin. A stream layout size sets them; with any, a frame takes its layout grid version, with thinner paper next to its neighbors')
      .default([]),
  };
};

/** Named sizes turn these off by id; paper has none of them, so any other value is refused. */
const paperOnly = (field: string, thing: string) => z.literal(0, `Cut and Paste Zine pieces are paper and draw no ${thing}: use ${field} 0.`)
  .describe(`Always 0: paper has no ${thing}`)
  .default(0);

export const cutPasteZineChatFields = z.object(sizedFields('chat'));

const CUT_PASTE_ZINE_BUILDS = ['auto', 'news', 'blue', 'xerox', 'label'] as const;

/** The sheets an alert may drop. */
export const CUT_PASTE_ZINE_ALERTS = ['pink', 'blue', 'black'] as const;

export const cutPasteZineBlockFields = z.object({
  ...sizedFields('block'),
  shape: shapeField('Rectangle, or circle for a round cutout'),
  glow: paperOnly('glow', 'glow'),
  halo: paperOnly('halo', 'halo'),
  depth: paperOnly('depth', 'side'),
  build: z.enum(CUT_PASTE_ZINE_BUILDS)
    .describe('Papers the box is pasted from: news (newspaper), blue (folded blue sheet) and xerox (crumpled photocopy) carry two slips, one for a small label and one for the name; label carries one. auto picks news for the layout bar and the banner, and label for the rest')
    .default('auto'),
  alert: z.enum(['none', ...CUT_PASTE_ZINE_ALERTS])
    .describe('Plays once as an alert over a layout bar: a pink, blue or black sheet drops on it, rests and is pulled off. Its first and last drawings are empty, so ship it as webm, with 5 seconds and bleed 48')
    .default('none'),
});

export const cutPasteZineFrameFields = z.object({
  ...sizedFields('border'),
  fit: z.enum(FRAME_FITS).describe('window frames a camera or a game outwards; screen brings the paper in from the edge of the whole screen').default('window'),
  shape: shapeField('Shape of the window: rectangle, or circle for a round camera (a square box)'),
  mask: z.boolean()
    .describe('Exports the window in white on transparency instead of the frame, for the OBS Image Mask: PNG only, bleed 0')
    .default(false),
  radius: radiusField(0, 'Corner radius of the mask, in px; the frame itself ignores it (its windows are cut with square corners)'),
});

export type CutPasteZineChatProps = z.infer<typeof cutPasteZineChatFields>;
export type CutPasteZineBlockProps = z.infer<typeof cutPasteZineBlockFields>;
export type CutPasteZineFrameProps = z.infer<typeof cutPasteZineFrameFields>;
