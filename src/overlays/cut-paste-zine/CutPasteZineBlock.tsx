import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {kept} from './context';
import {drawDisc} from './disc';
import {PIECE_SEED} from './layout';
import {
  blockDrawing, blockPiece, cutPasteZineBlockSchema, discGeometry, getCutPasteZineBlockLayout, getCutPasteZineBlockMotion, isFlat, slipAreas,
} from './layout-block';
import {copyAt, stepAt, stepsFor} from './motion';
import {SHARED_DEFS} from './print';
import type {CutPasteZineBlockProps} from './schema';
import {drawStrip} from './strip';

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. */
export const CutPasteZineBlockFrame = ({props, frame, durationInFrames}: {props: CutPasteZineBlockProps; frame: number; durationInFrames: number}) => {
  const layout = getCutPasteZineBlockLayout(props);
  const piece = blockPiece(props), seed = piece === 'disc' ? PIECE_SEED.disc : PIECE_SEED.strip;
  const copy = copyAt(seed, stepAt(frame, durationInFrames, stepsFor(props.durationSeconds)), props.copies, props.durationSeconds);
  const {x, y, width: w, height: h} = blockDrawing(props), flat = isFlat(props);
  const drawing = kept([piece, w, h, copy, flat].join(' '), () =>
    (piece === 'disc' ? drawDisc({w, copy, flat}, discGeometry(w)) : drawStrip(piece, {w, h, copy, flat}, slipAreas(piece, w, h))));
  // The key is the print, not the frame: a frame that repeats a drawing keeps it, and a new print starts from a new root.
  return (
    <OverlayCanvas key={copy} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="cut-paste-zine-block">
      <g transform={`translate(${props.bleed + x} ${props.bleed + y})`} dangerouslySetInnerHTML={{__html: SHARED_DEFS + drawing}} />
    </OverlayCanvas>
  );
};

export const CutPasteZineBlock = (props: CutPasteZineBlockProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CutPasteZineBlockFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cutPasteZineBlockCatalogEntry = {
  id: 'CutPasteZineBlock',
  kind: 'block',
  component: CutPasteZineBlock,
  schema: cutPasteZineBlockSchema,
  defaultProps: cutPasteZineBlockSchema.parse({}),
  getLayout: getCutPasteZineBlockLayout,
  getMotion: getCutPasteZineBlockMotion,
} as const;
