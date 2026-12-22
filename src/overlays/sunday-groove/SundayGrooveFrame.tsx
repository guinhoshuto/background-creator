import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRectPath} from '../shared';
import {isFlat, onGrid} from './geometry';
import {
  FRAME_LINE, RECORD_RING, bodySides, frameFlowers, framePiece, frameShadow, frameWindow, lightPaths, plasticShell, shellPath, tvBody, tvPanel, type FrameBox,
} from './geometry-frame';
import {boxPath, circle, colorOf, group, inkOf, keepArt, mix, outline, path, wood} from './ink';
import {getSundayGrooveFrameLayout, getSundayGrooveFrameMotion, getSundayGrooveMask, getSundayGrooveMaskWindow, sundayGrooveFrameSchema} from './layout-frame';
import {flowerAngle, type Clock} from './motion';
import {MAIN, WARM, type Scheme} from './palette';
import {aroundWindow, flower, flowerAt, recordBody, runningLight, runningLightAt, windowPath, windowRing} from './parts';
import type {SundayGrooveFrameProps} from './schema';

/** Silhouettes only: the art comes with tv.ts, shell.ts, record-frame.ts and screen-frame.ts. */
const bodyOf = keepArt('frame', (scheme: Scheme, width: number, height: number, fit: FrameBox['fit'], shape: FrameBox['shape'], grid: boolean, flat: boolean) => {
  const frame = {width, height, fit, shape}, piece = framePiece(frame), window = frameWindow(frame), ink = inkOf(scheme), {x, y} = frameShadow(piece, grid);
  const shaded = (d: string) => (flat ? '' : path(d, ink, ink, FRAME_LINE, `transform="translate(${x} ${y})"`));
  let body = '';
  if (piece === 'screen') {
    body = wood(boxPath(0, 0, width, height) + windowPath(window), {x: 0, y: 0, width, height}, scheme, {line: 0});
  } else if (piece === 'tv') {
    const shell = tvBody(frame);
    body = shaded(shellPath(shell)) + wood(shellPath(shell), shell, scheme, {line: FRAME_LINE});
  } else if (piece === 'plastic') {
    const shell = plasticShell(frame, grid);
    body = shaded(shellPath(shell.body)) + path(shellPath(shell.body), colorOf(scheme, MAIN), ink, FRAME_LINE) + path(shellPath(shell.lip), colorOf(scheme, WARM), ink, 5);
  } else {
    const middle = width / 2;
    body = group(middle, middle, 0, 1, recordBody(scheme, middle + bodySides('record', grid).left, middle, FRAME_LINE)
      + circle(0, 0, middle + RECORD_RING.out, 'none', outline(colorOf(scheme, WARM), RECORD_RING.width)));
  }
  const tints = piece === 'tv' ? tvPanel(width).stripes.tints : null;
  const lights = lightPaths(frame, grid).map((d, i) => runningLight(d, 4, mix(colorOf(scheme, tints ? tints[i]! : WARM), '#FFFFFF', 0.6)));
  return {body: aroundWindow(window, body), lights, ring: windowRing(window, scheme)};
});
const frameAt = (props: SundayGrooveFrameProps, clock: Clock) => {
  const {scheme, width, height, fit, shape} = props, art = bodyOf(scheme, width, height, fit, shape, onGrid(props), isFlat(props));
  return art.body + art.lights.map((light) => runningLightAt(light, clock)).join('') + art.ring
    + frameFlowers(props).map(({x, y, radius, colors, angle, direction}) => flowerAt(flower(scheme, {radius, colors}), x, y, angle + flowerAngle(clock, direction))).join('');
};

/** One frame of the border, or its OBS mask; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveFrameArt = ({props, frame, durationInFrames}: {props: SundayGrooveFrameProps; frame: number; durationInFrames: number}) => {
  const layout = getSundayGrooveFrameLayout(props);
  const clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  return (
    <OverlayCanvas key={frame} props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout}
      guides={props.guides} idPrefix="sunday-groove-frame">
      {props.mask
        ? <path d={roundRectPath(getSundayGrooveMaskWindow(props))} fill="#FFFFFF" data-mask="true" />
        : <g transform={`translate(${props.bleed} ${props.bleed})`} dangerouslySetInnerHTML={{__html: frameAt(props, clock)}} />}
    </OverlayCanvas>
  );
};

export const SundayGrooveFrame = (props: SundayGrooveFrameProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <SundayGrooveFrameArt props={props} frame={frame} durationInFrames={durationInFrames} />;
};

export const sundayGrooveFrameCatalogEntry = {
  id: 'SundayGrooveFrame',
  kind: 'border',
  component: SundayGrooveFrame,
  schema: sundayGrooveFrameSchema,
  defaultProps: sundayGrooveFrameSchema.parse({}),
  getLayout: getSundayGrooveFrameLayout,
  getMotion: getSundayGrooveFrameMotion,
  getMask: getSundayGrooveMask,
} as const;
