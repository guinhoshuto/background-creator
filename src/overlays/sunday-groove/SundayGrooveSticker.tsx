import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {STICKER_CANVAS} from '../stickers/StickerLoop';
import {group} from './ink';
import {flowerAngle, recordAngle, type Clock} from './motion';
import {COOL, CREAM, DEEP, MAIN, WARM} from './palette';
import {flower, flowerAt, record, recordAt, squareSleeve, squareSleeveAt} from './parts';
import {sundayGrooveStickerSchema, type SundayGrooveStickerProps} from './schema';

const CENTER = STICKER_CANVAS.width / 2;
/** Silhouettes at about the size they rest at: sticker.ts sets the approved poses. */
const stickerAt = ({scheme, item}: SundayGrooveStickerProps, clock: Clock) => {
  switch (item) {
    case 'flower': return flowerAt(flower(scheme, {radius: 116, colors: [MAIN, CREAM, WARM, DEEP], sticker: 10}), CENTER, CENTER, flowerAngle(clock));
    case 'flower-cool': return flowerAt(flower(scheme, {radius: 116, colors: [COOL, CREAM, MAIN, WARM], sticker: 10}), CENTER, CENTER, flowerAngle(clock, -1));
    case 'record': return recordAt(record(scheme, 125, MAIN, WARM), CENTER, CENTER, recordAngle(clock));
    case 'sleeve': return recordAt(record(scheme, 100, WARM, MAIN), 180, CENTER, recordAngle(clock))
      + group(20, 48, 0, 1, squareSleeveAt(squareSleeve(scheme, 'cool', 208, true), clock));
  }
};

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
