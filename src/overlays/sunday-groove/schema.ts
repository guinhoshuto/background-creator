import {z} from 'zod';
import {kindPolicies, type AssetKind} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {FRAME_FITS, guidesField, overlayBoxFields, radiusField, shapeField} from '../shared';
import {SCHEMES, TONES} from './palette';

/**
 * The fields of the Sunday Groove overlays. The rules that need the drawing (what fits, what is refused) live next to
 * each kind's geometry: layout-chat.ts, layout-block.ts and layout-frame.ts.
 */

export const schemeField = () => z.enum(SCHEMES)
  .describe('Color scheme, by the name of the Groove backgrounds it matches')
  .default('orange-teal');

/** Nothing is drawn at random and `scheme` picks the palette, so no overlay has a seed or colors. */
const timingFields = {
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  // What an MP4 or a GIF shows behind the piece: a mustard that both the ink and the cream stand out on.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#F1AE2B'),
  scheme: schemeField(),
};

export const SUNDAY_GROOVE_ORNAMENTS = ['groove', 'none'] as const;

/** Named sizes turn these off by id; the flat print has none of them, so any other value is refused. */
const flatOnly = (field: string, thing: string) => z.literal(0, `Sunday Groove pieces are flat print and draw no ${thing}: use ${field} 0.`)
  .describe(`Always 0: flat print draws no ${thing}`)
  .default(0);

const sizedFields = (kind: AssetKind) => {
  const {width, height, bleed} = getSize(kindPolicies[kind].defaultSizeId!);
  return {
    ...timingFields,
    ...overlayBoxFields({width, height, bleed}),
    guides: guidesField(),
    ornaments: z.enum(SUNDAY_GROOVE_ORNAMENTS)
      .describe('Loose pieces on the box: the flowers, and the record behind a chat or out of a sleeve; none leaves the box alone')
      .default('groove'),
    ornamentOpenSides: z.array(z.enum(['left', 'top', 'right', 'bottom'])).max(4)
      .describe('Sides that face the scene\'s outer margin. A stream layout size sets them; with any, the piece takes its layout grid version, whose flowers grow to those sides only')
      .default([]),
    glow: flatOnly('glow', 'glow'),
    halo: flatOnly('halo', 'halo'),
    depth: flatOnly('depth', 'side'),
  };
};

export const sundayGrooveChatFields = z.object(sizedFields('chat'));

export const SUNDAY_GROOVE_TONES = ['auto', ...TONES] as const;

export const sundayGrooveBlockFields = z.object({
  ...sizedFields('block'),
  shape: shapeField('Rectangle (a record sleeve when at least twice as wide as tall, a card otherwise) or circle, a record with a big label'),
  tone: z.enum(SUNDAY_GROOVE_TONES)
    .describe('Main color and art of the box. auto picks it by named size')
    .default('auto'),
  alert: z.boolean()
    .describe('Alert play, lower-third and layout-bar only: the sleeve pops in, its record rolls out and the banner opens, once per file, empty at both ends')
    .default(false),
});

export const sundayGrooveFrameFields = z.object({
  ...sizedFields('border'),
  fit: z.enum(FRAME_FITS).describe('window frames a camera or a game outwards; screen draws inwards from the edge of the whole screen').default('window'),
  shape: shapeField('Shape of the window: rectangle, or circle for a round camera (a square box)'),
  mask: z.boolean()
    .describe('Exports the window in white on transparency instead of the frame, for the OBS Image Mask: PNG only, bleed 0')
    .default(false),
  radius: radiusField(30, 'Corner radius of the mask, in px; the frame itself ignores it (its windows have their own corners)'),
});

export const SUNDAY_GROOVE_ITEMS = ['flower', 'flower-cool', 'record', 'sleeve'] as const;

/** One loose sticker on the kind's fixed 304×304 canvas: no box, no guides and no ornaments. */
export const sundayGrooveStickerSchema = z.object({
  ...timingFields,
  item: z.enum(SUNDAY_GROOVE_ITEMS).describe('Drawing on the sticker: a flower, a flower in the cool color, a record or a sleeve with its record').default('flower'),
});

export type SundayGrooveChatProps = z.infer<typeof sundayGrooveChatFields>;
export type SundayGrooveBlockProps = z.infer<typeof sundayGrooveBlockFields>;
export type SundayGrooveFrameProps = z.infer<typeof sundayGrooveFrameFields>;
export type SundayGrooveStickerProps = z.infer<typeof sundayGrooveStickerSchema>;
