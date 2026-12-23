import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {alertAt} from './alert';
import {cardAt} from './card';
import {blockPiece} from './geometry-block';
import {labelAt} from './label';
import {blockTone, getSundayGrooveBlockLayout, getSundayGrooveBlockMotion, sundayGrooveBlockSchema} from './layout-block';
import type {SundayGrooveBlockProps} from './schema';
import {sleeveAt} from './sleeve';

const DRAW = {sleeve: sleeveAt, card: cardAt, label: labelAt} as const;

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveBlockFrame = ({props, frame, durationInFrames}: {props: SundayGrooveBlockProps; frame: number; durationInFrames: number}) => {
  const layout = getSundayGrooveBlockLayout(props), piece = {...props, tone: blockTone(props)};
  const clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  const drawing = props.alert ? alertAt(piece, clock) : DRAW[blockPiece(props)](piece, clock);
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="sunday-groove-block">
      <g transform={`translate(${layout.box.x} ${layout.box.y})`} dangerouslySetInnerHTML={{__html: drawing}} />
    </OverlayCanvas>
  );
};

export const SundayGrooveBlock = (props: SundayGrooveBlockProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <SundayGrooveBlockFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const sundayGrooveBlockCatalogEntry = {
  id: 'SundayGrooveBlock',
  kind: 'block',
  component: SundayGrooveBlock,
  schema: sundayGrooveBlockSchema,
  defaultProps: sundayGrooveBlockSchema.parse({}),
  getLayout: getSundayGrooveBlockLayout,
  getMotion: getSundayGrooveBlockMotion,
} as const;
