import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRectPath} from '../shared';
import {kept, type PieceBox} from './context';
import {drawCameraFrame, drawGameFrame} from './frame-grid';
import {drawScreenFrame} from './frame-screen';
import {drawFrame, drawRoundFrame} from './frame-sheet';
import {PIECE_SEED} from './layout';
import {
  cutPasteZineFrameSchema, framePiece, getCutPasteZineFrameLayout, getCutPasteZineFrameMotion, getCutPasteZineMask,
  getCutPasteZineMaskWindow, topFold, type FramePiece,
} from './layout-frame';
import {copyAt, stepAt, stepsFor} from './motion';
import {SHARED_DEFS} from './print';
import type {CutPasteZineFrameProps} from './schema';

const SEEDS: Readonly<Record<FramePiece, number>> = {
  screen: PIECE_SEED.screen, round: PIECE_SEED.frame, single: PIECE_SEED.frame, game: PIECE_SEED.game, cam: PIECE_SEED.cam,
};

const DRAW: Readonly<Record<FramePiece, (box: PieceBox, fold: number) => string>> = {
  screen: drawScreenFrame, round: drawRoundFrame, single: drawFrame, game: drawGameFrame, cam: drawCameraFrame,
};

/** One frame of the border, or its OBS mask; pure, so the tests can render it with renderToStaticMarkup. */
export const CutPasteZineFrameArt = ({props, frame, durationInFrames}: {props: CutPasteZineFrameProps; frame: number; durationInFrames: number}) => {
  const layout = getCutPasteZineFrameLayout(props);
  const piece = framePiece(props), {width: w, height: h} = props, fold = topFold(props);
  const copy = copyAt(SEEDS[piece], stepAt(frame, durationInFrames, stepsFor(props.durationSeconds)), props.copies, props.durationSeconds);
  const drawing = props.mask ? '' : kept([piece, w, h, copy, fold].join(' '), () => DRAW[piece]({w, h, copy}, fold));
  // The key is the print, not the frame: a frame that repeats a drawing keeps it, and a new print starts from a new root.
  return (
    <OverlayCanvas key={props.mask ? 'mask' : copy} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="cut-paste-zine-frame">
      {props.mask
        ? <path d={roundRectPath(getCutPasteZineMaskWindow(props))} fill="#FFFFFF" data-mask="true" />
        : <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: SHARED_DEFS + drawing}} />}
    </OverlayCanvas>
  );
};

export const CutPasteZineFrame = (props: CutPasteZineFrameProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CutPasteZineFrameArt props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const cutPasteZineFrameCatalogEntry = {
  id: 'CutPasteZineFrame',
  kind: 'border',
  component: CutPasteZineFrame,
  schema: cutPasteZineFrameSchema,
  defaultProps: cutPasteZineFrameSchema.parse({}),
  getLayout: getCutPasteZineFrameLayout,
  getMotion: getCutPasteZineFrameMotion,
  getMask: getCutPasteZineMask,
} as const;
