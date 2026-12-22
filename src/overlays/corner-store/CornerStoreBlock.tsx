import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRect, roundRectPath} from '../shared';
import {alertScaleAt} from '../shared/alert-pop';
import {blockTone, cornerStoreBlockSchema, getCornerStoreBlockLayout, getCornerStoreBlockMotion} from './layout-block';
import type {CornerStoreBlockProps} from './schema';

const FILLS = {red: '#E4391B', green: '#3E9B4A', cream: '#FFF4D9', orange: '#FF8A1E'} as const;
const LINE = 6;

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. Placeholder drawing: the box's outline. */
export const CornerStoreBlockFrame = ({props, frame, durationInFrames}: {
  props: CornerStoreBlockProps; frame: number; durationInFrames: number;
}) => {
  const layout = getCornerStoreBlockLayout(props);
  const {box} = layout;
  const scale = props.alert ? alertScaleAt(frame, durationInFrames, props.durationSeconds) : 1;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const outline = {x: box.x + LINE / 2, y: box.y + LINE / 2, width: box.width - LINE, height: box.height - LINE};
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="corner-store-block">
      {scale === null ? null : (
        <path d={roundRectPath(roundRect(outline, props.shape === 'circle' ? box.width / 2 : 0))} fill={FILLS[blockTone(props)]}
          stroke="#1D37A6" strokeWidth={LINE}
          transform={scale === 1 ? undefined : `translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`} />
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
