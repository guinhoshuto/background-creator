import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRect, roundRectPath, type RoundRect} from '../shared';
import {
  cornerStoreFrameSchema, frameBody, frameWindow, getCornerStoreFrameLayout, getCornerStoreFrameMotion, getCornerStoreMask, getCornerStoreMaskWindow,
} from './layout-frame';
import type {CornerStoreFrameProps} from './schema';

const moved = (shape: RoundRect, bleed: number): RoundRect => ({...shape, x: shape.x + bleed, y: shape.y + bleed});

/** One frame of the border, or its OBS mask; pure, so the tests can render it with renderToStaticMarkup. Placeholder drawing: the frame's body. */
export const CornerStoreFrameArt = ({props, frame}: {props: CornerStoreFrameProps; frame: number; durationInFrames: number}) => {
  const layout = getCornerStoreFrameLayout(props);
  const window = moved(frameWindow(props), props.bleed);
  const {left, top, right, bottom} = frameBody(props);
  const {box} = layout;
  const body = roundRect({x: box.x - left, y: box.y - top, width: box.width + left + right, height: box.height + top + bottom},
    props.shape === 'circle' ? box.width / 2 + left : props.fit === 'screen' ? 0 : 20);
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-frame">
      {props.mask
        ? <path d={roundRectPath(getCornerStoreMaskWindow(props))} fill="#FFFFFF" data-mask="true" />
        : <path d={`${roundRectPath(body)}${roundRectPath(window)}`} fillRule="evenodd" fill="#1D37A6" />}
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
