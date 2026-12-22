import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {STICKER_CANVAS} from '../stickers/StickerLoop';
import {cornerStoreStickerSchema, type CornerStoreStickerProps} from './schema';
import {stickerAt} from './sticker';

/** One frame of the sticker; pure, so the tests can render it with renderToStaticMarkup. */
export const CornerStoreStickerFrame = ({props, frame, durationInFrames}: {props: CornerStoreStickerProps; frame: number; durationInFrames: number}) => (
  <OverlayCanvas key={frame} props={props} width={STICKER_CANVAS.width} height={STICKER_CANVAS.height} idPrefix="corner-store-sticker">
    <g dangerouslySetInnerHTML={{__html: stickerAt(props.product, {frame, frames: durationInFrames, seconds: props.durationSeconds})}} />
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
