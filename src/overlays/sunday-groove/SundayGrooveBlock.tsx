import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas} from '../shared';
import {isFlat} from './geometry';
import {CARD_CORNER, alertGeometry, blockOutline, blockPiece, cardFlower, labelFlower, labelGeometry, sleeveGeometry} from './geometry-block';
import {circle, colorOf, group, inkLight, inkOf, keepArt, outline, tidy} from './ink';
import {blockTone, getSundayGrooveBlockLayout, getSundayGrooveBlockMotion, sundayGrooveBlockSchema} from './layout-block';
import {alertAt, flowerAngle, recordAngle, type Clock} from './motion';
import {COOL, CREAM, MAIN, TONE_TINT, WARM, type Scheme, type Tone} from './palette';
import {
  SLEEVE_CORNER, TONE_RECORD, box, flower, flowerAt, lineFor, record, recordAt, recordBody, runningLight, runningLightAt, squareSleeve, squareSleeveAt,
} from './parts';
import type {SundayGrooveBlockProps} from './schema';

/** Silhouettes only: the art comes with sleeve.ts, card.ts, label.ts and alert.ts. */
const round = keepArt('label', (scheme: Scheme, width: number) => {
  const {center, radius, label, line} = labelGeometry({width});
  return group(center, center, 0, 1, recordBody(scheme, radius, label, line) + circle(0, 0, label, colorOf(scheme, CREAM), outline(inkOf(scheme), line)));
});
const blockAt = (props: SundayGrooveBlockProps, tone: Tone, clock: Clock) => {
  const {scheme, width, height} = props, piece = blockPiece(props), shadow = isFlat(props) ? null : undefined;
  const light = runningLightAt(runningLight(blockOutline(props, tone), lineFor(height), inkLight(scheme)), clock);
  if (piece === 'sleeve') {
    const {sleeve, record: disc} = sleeveGeometry(props, tone);
    return (disc ? recordAt(record(scheme, disc.radius, ...TONE_RECORD[tone]), disc.x, disc.y, recordAngle(clock)) : '')
      + box(sleeve, colorOf(scheme, TONE_TINT[tone]), scheme, {radius: SLEEVE_CORNER, ...(shadow === null ? {shadow} : {})}) + light;
  }
  const spot = piece === 'card' ? cardFlower(props) : labelFlower(props);
  return (piece === 'card' ? box({x: 0, y: 0, width, height}, colorOf(scheme, CREAM), scheme, {radius: CARD_CORNER, ...(shadow === null ? {shadow} : {})}) : round(scheme, width))
    + light + (spot ? flowerAt(flower(scheme, {radius: spot.radius, colors: [COOL, CREAM, WARM, MAIN]}), spot.x, spot.y, flowerAngle(clock)) : '');
};
const alertAtFrame = (props: SundayGrooveBlockProps, tone: Tone, clock: Clock) => {
  const pose = alertAt(clock);
  if (!pose) return '';
  const {scheme} = props, {sleeve, record: disc, banner} = alertGeometry(props), width = tidy(banner.width * pose.banner);
  return (width > 60 ? box({...banner, width}, colorOf(scheme, TONE_TINT[tone]), scheme, {radius: banner.radius}) : '')
    + (pose.record > 0.02 ? recordAt(record(scheme, disc.radius, WARM, MAIN), disc.from + (disc.to - disc.from) * pose.record, disc.y, pose.recordAngle) : '')
    + `<g transform="translate(${sleeve.x} ${sleeve.y}) rotate(${tidy(pose.tilt)}) scale(${tidy(Math.max(0.001, pose.sleeve))}) translate(${-sleeve.side / 2} ${-sleeve.side / 2})">`
    + `${squareSleeveAt(squareSleeve(scheme, 'cool', sleeve.side, true), clock)}</g>`;
};

/** One frame of the text box; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveBlockFrame = ({props, frame, durationInFrames}: {props: SundayGrooveBlockProps; frame: number; durationInFrames: number}) => {
  const layout = getSundayGrooveBlockLayout(props), tone = blockTone(props);
  const clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  const drawing = props.alert ? alertAtFrame(props, tone, clock) : blockAt(props, tone, clock);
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
