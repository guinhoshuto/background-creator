import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {STICKER_CANVAS} from '../stickers/StickerLoop';
import {sundayGrooveStickerSchema, type SundayGrooveStickerProps} from './schema';
import {stickerAt} from './sticker';

/** One frame of the sticker; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveStickerFrame = ({props, frame, durationInFrames}: {props: SundayGrooveStickerProps; frame: number; durationInFrames: number}) => (
  <OverlayCanvas key={frame} props={props} width={STICKER_CANVAS.width} height={STICKER_CANVAS.height} idPrefix="sunday-groove-sticker">
    <g dangerouslySetInnerHTML={{__html: stickerAt(props, {frame, frames: durationInFrames, seconds: props.durationSeconds})}} />
  </OverlayCanvas>
);

export const SundayGrooveSticker = (props: SundayGrooveStickerProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <SundayGrooveStickerFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

/** The catalog entry: the kind's canvas is fixed, so it has no getLayout. */
export const sundayGrooveStickerCatalogEntry = {
  id: 'SundayGrooveSticker',
  kind: 'sticker',
  component: SundayGrooveSticker,
  schema: sundayGrooveStickerSchema,
  defaultProps: sundayGrooveStickerSchema.parse({}),
} as const;
