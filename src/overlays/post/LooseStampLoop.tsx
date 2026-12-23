// One loose Pen Pal Post stamp per file, for the buyer to lay anywhere in OBS: one of the eight stamps of the
// approved scene with its own hard shadow, straight and centred on the sticker kind's 304×304 transparent
// square. The eight share one scale, the tall ones 256 px high, so two of them side by side are printed at the
// same size. It stands still (owner, 2026-12-21): every frame draws the same picture and the pack ships a PNG.
import {z} from 'zod';
import {STAMPS, at, defs, liveGrain, num, shadow, stamp, type StampName} from '../../backgrounds/pen-pal/stamps';
import {baseBackgroundSchema} from '../../settings';
import {OverlayCanvas} from '../shared/render';
import {STICKER_CANVAS, STICKER_SIZE} from '../stickers/StickerLoop';

export const STAMP_NAMES = Object.keys(STAMPS) as [StampName, ...StampName[]];

export const looseStampLoopSchema = baseBackgroundSchema.omit({colors: true, seed: true}).extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.boolean().describe('Alpha in WebM, MOV and PNG').default(true),
  stamp: z.enum(STAMP_NAMES)
    .describe('Which stamp: the lighthouse, the fruit, the yarn, the cactus, the peak, the radio, the bloom or the comet')
    .default('light'),
});

export type LooseStampLoopProps = z.infer<typeof looseStampLoopSchema>;

/** The one scale of the eight: the tallest stamp stands at the kind's 256 px. */
export const LOOSE_STAMP_SCALE = STICKER_SIZE / Math.max(...STAMP_NAMES.map((name) => STAMPS[name].h));

/** The stamp on its shadow, as the content of the square: the stamp is centred, so it turns in OBS round its own middle. */
export const looseStampMarkup = (name: StampName) => {
  const {w, h} = STAMPS[name];
  const {width, height} = STICKER_CANVAS;
  return `<defs>${defs}</defs>`
    + at(width / 2, height / 2, 0, num(LOOSE_STAMP_SCALE), at(-w / 2, -h / 2, 0, 1, shadow(name) + stamp(name, {grain: liveGrain, id: 'loose-stamp'})));
};

/** One frame of the stamp, pure, so the tests can render it to markup. */
export const LooseStamp = ({props}: {props: LooseStampLoopProps}) => (
  <OverlayCanvas props={props} width={STICKER_CANVAS.width} height={STICKER_CANVAS.height} idPrefix="loose-stamp">
    <g dangerouslySetInnerHTML={{__html: looseStampMarkup(props.stamp)}} />
  </OverlayCanvas>
);

export const LooseStampLoop = (props: LooseStampLoopProps) => <LooseStamp props={props} />;

/** The catalog entry: the kind's canvas is fixed, so it has no getLayout. */
export const looseStampCatalogEntry = {
  id: 'LooseStampLoop',
  kind: 'sticker',
  component: LooseStampLoop,
  schema: looseStampLoopSchema,
  defaultProps: looseStampLoopSchema.parse({}),
} as const;
