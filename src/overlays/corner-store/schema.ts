import {z} from 'zod';
import {kindPolicies, type AssetKind} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {FRAME_FITS, guidesField, overlayBoxFields, radiusField, shapeField} from '../shared';

/**
 * The fields of the Corner Store overlays. The rules that need the drawing (what fits, what is
 * refused) live next to each kind's geometry: layout-chat.ts, layout-block.ts and layout-frame.ts.
 */

/** Nothing is drawn at random and the palette is the shop's, so no overlay has a seed or colors. */
const timingFields = {
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  // What an MP4 or a GIF shows behind the piece: the shop's yellow wall.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#FFC631'),
};

export const CORNER_STORE_ORNAMENTS = ['store', 'none'] as const;

const sizedFields = (kind: AssetKind) => {
  const {width, height, bleed} = getSize(kindPolicies[kind].defaultSizeId!);
  return {
    ...timingFields,
    ...overlayBoxFields({width, height, bleed}),
    guides: guidesField(),
    ornaments: z.enum(CORNER_STORE_ORNAMENTS)
      .describe('Loose pieces on the box: candy, an orange, a seal, the awning or the camera arm; none leaves the box alone')
      .default('store'),
    ornamentOpenSides: z.array(z.enum(['left', 'top', 'right', 'bottom'])).max(4)
      .describe('Sides that face the scene\'s outer margin. A stream layout size sets them; with any, the piece takes its layout grid version, with thinner edges')
      .default([]),
  };
};

/** Named sizes turn these off by id; the flat print has none of them, so any other value is refused. */
const flatOnly = (field: string, thing: string) => z.literal(0, `Corner Store pieces are flat print and draw no ${thing}: use ${field} 0.`)
  .describe(`Always 0: flat print draws no ${thing}`)
  .default(0);

export const cornerStoreChatFields = z.object(sizedFields('chat'));

export const CORNER_STORE_TONES = ['auto', 'red', 'green', 'cream', 'orange'] as const;

export const cornerStoreBlockFields = z.object({
  ...sizedFields('block'),
  shape: shapeField('Rectangle (a coupon when at least twice as wide as tall, a snack pack otherwise) or circle, a bottle cap'),
  glow: flatOnly('glow', 'glow'),
  halo: flatOnly('halo', 'halo'),
  depth: flatOnly('depth', 'side'),
  tone: z.enum(CORNER_STORE_TONES)
    .describe('Main color. auto picks it by named size; cream is for coupons only and orange for packs and caps only')
    .default('auto'),
  alert: z.boolean()
    .describe('Alert play, coupons only: the coupon pops in, holds and pops out once per file, hidden on the first and last steps')
    .default(false),
});

export const CORNER_STORE_LOOKS = ['store', 'checker'] as const;

export const cornerStoreFrameFields = z.object({
  ...sizedFields('border'),
  fit: z.enum(FRAME_FITS).describe('window frames a camera or a game outwards; screen draws inwards from the edge of the whole screen').default('window'),
  shape: shapeField('Shape of the window: rectangle, or circle for a round camera (a square box)'),
  look: z.enum(CORNER_STORE_LOOKS)
    .describe('store draws the shop\'s own frame (door, monitor, mirror or screen, by size); checker draws a checkered one, cameras only')
    .default('store'),
  mask: z.boolean()
    .describe('Exports the window in white on transparency instead of the frame, for the OBS Image Mask: PNG only, bleed 0')
    .default(false),
  radius: radiusField(8, 'Corner radius of the mask, in px; the frame itself ignores it (its windows have their own corners)'),
});

export const CORNER_STORE_PRODUCTS = ['can', 'onigiri', 'candy', 'orange'] as const;

/** One loose sticker on the kind's fixed 304×304 canvas: no box, no guides and no ornaments. */
export const cornerStoreStickerSchema = z.object({
  ...timingFields,
  product: z.enum(CORNER_STORE_PRODUCTS).describe('Product on the sticker: a soda can, an onigiri, a wrapped candy or an orange').default('can'),
});

export type CornerStoreChatProps = z.infer<typeof cornerStoreChatFields>;
export type CornerStoreBlockProps = z.infer<typeof cornerStoreBlockFields>;
export type CornerStoreFrameProps = z.infer<typeof cornerStoreFrameFields>;
export type CornerStoreStickerProps = z.infer<typeof cornerStoreStickerSchema>;
