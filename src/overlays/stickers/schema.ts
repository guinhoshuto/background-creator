import {zColor} from '@remotion/zod-types';
import {z} from 'zod';
import {baseBackgroundSchema} from '../../settings';

export const STICKER_MOTIFS = ['star', 'sparkle', 'bolt'] as const;

/**
 * One loose sticker: timing, alpha rule and format, without a box (the kind's canvas is fixed at
 * 304×304) and without a seed (it draws nothing at random: frame 0 is the rest pose). `peel` folds
 * a star's upper-right tip back (sticker-peel.ts); on a sparkle or a bolt it is refused.
 */
const stickerFields = z.object({
  ...baseBackgroundSchema.omit({colors: true, seed: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  motif: z.enum(STICKER_MOTIFS).describe('Sticker shape: a five-point star, a four-point sparkle or a lightning bolt').default('star'),
  fill: zColor().default('#F4A66C'),
  ink: zColor().default('#4A3A69'),
  rimColor: zColor().default('#F6E2E4'),
  rim: z.number().int().min(0).max(8)
    .describe('Cream rim round the sticker, in px, inside its 256 px; 0 draws none')
    .default(4),
  peel: z.boolean()
    .describe("Peel the star's upper-right tip back, showing the cream back with a short indigo shadow (star only)")
    .default(false),
});

export const stickerLoopSchema = stickerFields.superRefine((props, context) => {
  if (props.peel && props.motif !== 'star') {
    context.addIssue({
      code: 'custom',
      path: ['peel'],
      message: `Only the star peels (its upper-right tip folds back): use motif star, or peel false for the ${props.motif}.`,
    });
  }
});

export type StickerLoopProps = z.infer<typeof stickerLoopSchema>;
