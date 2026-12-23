import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {alertScaleAt} from '../shared/alert-pop';
import {capArt, type CapTone} from './cap';
import {couponArt, type CouponTone} from './coupon';
import {isGrid} from './layout';
import {
  blockPiece, blockTone, cornerStoreBlockSchema, getCornerStoreBlockLayout, getCornerStoreBlockMotion, isFlat, type BlockArt,
} from './layout-block';
import {sealAngle} from './motion';
import {runningLineAt, sealAt} from './parts';
import type {CornerStoreBlockProps} from './schema';
import {packArt, type PackTone} from './snack';

const artOf = (props: CornerStoreBlockProps): BlockArt => {
  const {width, height, bleed} = props, tone = blockTone(props), loose = props.ornaments === 'store' && !isFlat(props);
  // The schema refuses the tones a piece does not come in.
  switch (blockPiece(props)) {
    case 'coupon': return couponArt(width, height, bleed, tone as CouponTone, loose, isGrid(props));
    case 'pack': return packArt(width, height, bleed, tone as PackTone, loose);
    case 'cap': return capArt(width, bleed, tone as CapTone, loose);
  }
};

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. */
export const CornerStoreBlockFrame = ({props, frame, durationInFrames}: {
  props: CornerStoreBlockProps; frame: number; durationInFrames: number;
}) => {
  const layout = getCornerStoreBlockLayout(props);
  const {box} = layout;
  const clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  const scale = props.alert ? alertScaleAt(frame, durationInFrames, props.durationSeconds) : 1;
  const art = artOf(props);
  const halfWidth = box.width / 2, halfHeight = box.height / 2;
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-block">
      {scale === null ? null : (
        <g transform={scale === 1 ? `translate(${box.x} ${box.y})`
          : `translate(${box.x + halfWidth} ${box.y + halfHeight}) scale(${scale}) translate(${-halfWidth} ${-halfHeight})`}
          dangerouslySetInnerHTML={{
            __html: art.still + runningLineAt(art.line, clock) + (art.seal ? sealAt(art.seal, sealAngle(clock)) : '') + art.loose,
          }} />
      )}
    </OverlayCanvas>
  );
};

export const CornerStoreBlock = (props: CornerStoreBlockProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreBlockFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cornerStoreBlockCatalogEntry = {
  id: 'CornerStoreBlock',
  kind: 'block',
  component: CornerStoreBlock,
  schema: cornerStoreBlockSchema,
  defaultProps: cornerStoreBlockSchema.parse({}),
  getLayout: getCornerStoreBlockLayout,
  getMotion: getCornerStoreBlockMotion,
} as const;
