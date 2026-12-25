import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {drawAlertSheet} from './alert-sheet';
import {kept} from './context';
import {drawDisc} from './disc';
import {PIECE_SEED} from './layout';
import {ALERT_SHEETS, alertAt, type AlertKind} from './layout-alert';
import {
  blockDrawing, blockPiece, cutPasteZineBlockSchema, discGeometry, getCutPasteZineBlockLayout, getCutPasteZineBlockMotion, isFlat, slipAreas,
} from './layout-block';
import {copyAt, stepAt, stepsFor} from './motion';
import {poseLoose} from './pose';
import {SHARED_DEFS} from './print';
import type {CutPasteZineBlockProps} from './schema';
import {drawStrip} from './strip';

/** One drawing of an alert, and the key it goes by: its print and its pose. */
const alertDrawing = (kind: AlertKind, step: number, {copies, durationSeconds}: CutPasteZineBlockProps) => {
  const at = alertAt(kind, step, durationSeconds);
  if (!at) return {key: 'empty', drawing: ''};
  // In the air the sheet keeps one print: it is the fall that shows there.
  const copy = at.moving ? 0 : copyAt(PIECE_SEED.strip, step, copies, durationSeconds), sheet = kept(`alert ${kind} ${copy}`, () => drawAlertSheet(kind, copy));
  const key = `${copy} ${at.pose.turn} ${at.pose.height}`;
  return {key, drawing: `<defs>${sheet.defs}</defs>` + poseLoose(ALERT_SHEETS[kind], at.pose, sheet, `alert-${kind}-cast${Math.round(at.pose.height * 10)}`)};
};
const boxDrawing = (props: CutPasteZineBlockProps, step: number) => {
  const piece = blockPiece(props), seed = piece === 'disc' ? PIECE_SEED.disc : PIECE_SEED.strip;
  const copy = copyAt(seed, step, props.copies, props.durationSeconds), {width: w, height: h} = blockDrawing(props), flat = isFlat(props);
  return {key: `${copy}`, drawing: kept([piece, w, h, copy, flat].join(' '), () =>
    (piece === 'disc' ? drawDisc({w, copy, flat}, discGeometry(w)) : drawStrip(piece, {w, h, copy, flat}, slipAreas(piece, w, h))))};
};

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. */
export const CutPasteZineBlockFrame = ({props, frame, durationInFrames}: {props: CutPasteZineBlockProps; frame: number; durationInFrames: number}) => {
  const layout = getCutPasteZineBlockLayout(props);
  const step = stepAt(frame, durationInFrames, stepsFor(props.durationSeconds)), {x, y} = blockDrawing(props);
  const {key, drawing} = props.alert === 'none' ? boxDrawing(props, step) : alertDrawing(props.alert, step, props);
  // The key is the drawing, not the frame: a frame that repeats it keeps it, and a new one starts from a new root.
  return (
    <OverlayCanvas key={key} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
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
