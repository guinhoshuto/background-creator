import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRectPath} from '../shared';
import {checkerAt} from './checker-frame';
import {doorAt} from './door';
import {
  cornerStoreFrameSchema, framePiece, getCornerStoreFrameLayout, getCornerStoreFrameMotion, getCornerStoreMask, getCornerStoreMaskWindow,
  type FramePiece,
} from './layout-frame';
import {mirrorAt} from './mirror';
import {monitorAt} from './monitor';
import type {Clock} from './motion';
import type {CornerStoreFrameProps} from './schema';
import {screenAt} from './screen-frame';

const PIECES: Record<FramePiece, (props: CornerStoreFrameProps, clock: Clock) => string> = {
  screen: screenAt, door: doorAt, monitor: monitorAt, mirror: mirrorAt, checker: checkerAt, 'round-checker': checkerAt,
};

/** One frame of the border, or its OBS mask; pure, so the tests can render it with renderToStaticMarkup. */
export const CornerStoreFrameArt = ({props, frame, durationInFrames}: {props: CornerStoreFrameProps; frame: number; durationInFrames: number}) => {
  const layout = getCornerStoreFrameLayout(props);
  const clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-frame">
      {props.mask
        ? <path d={roundRectPath(getCornerStoreMaskWindow(props))} fill="#FFFFFF" data-mask="true" />
        : <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: PIECES[framePiece(props)](props, clock)}} />}
    </OverlayCanvas>
  );
};

export const CornerStoreFrame = (props: CornerStoreFrameProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreFrameArt props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cornerStoreFrameCatalogEntry = {
  id: 'CornerStoreFrame',
  kind: 'border',
  component: CornerStoreFrame,
  schema: cornerStoreFrameSchema,
  defaultProps: cornerStoreFrameSchema.parse({}),
  getLayout: getCornerStoreFrameLayout,
  getMotion: getCornerStoreFrameMotion,
  getMask: getCornerStoreMask,
} as const;
