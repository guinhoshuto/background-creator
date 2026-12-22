import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {STICKER_CANVAS} from '../stickers/StickerLoop';
import {cornerStoreStickerSchema, type CornerStoreStickerProps} from './schema';

const FILLS = {can: '#FF8A1E', onigiri: '#FFF4D9', candy: '#E4391B', orange: '#FF8A1E'} as const;

/** One frame of the sticker; pure, so the tests can render it with renderToStaticMarkup. Placeholder drawing: a disc in the product's color. */
export const CornerStoreStickerFrame = ({props, frame}: {props: CornerStoreStickerProps; frame: number; durationInFrames: number}) => (
  <OverlayCanvas key={frame} props={props} width={STICKER_CANVAS.width} height={STICKER_CANVAS.height} idPrefix="corner-store-sticker">
    <circle cx={STICKER_CANVAS.width / 2} cy={STICKER_CANVAS.height / 2} r={124} fill={FILLS[props.product]} stroke="#1D37A6" strokeWidth={8} />
  </OverlayCanvas>
);

export const CornerStoreSticker = (props: CornerStoreStickerProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreStickerFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

/** The catalog entry: the kind's canvas is fixed, so it has no getLayout. */
export const cornerStoreStickerCatalogEntry = {
  id: 'CornerStoreSticker',
  kind: 'sticker',
  component: CornerStoreSticker,
  schema: cornerStoreStickerSchema,
  defaultProps: cornerStoreStickerSchema.parse({}),
} as const;
