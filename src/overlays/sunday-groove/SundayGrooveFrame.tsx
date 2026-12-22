import {useCurrentFrame, useVideoConfig} from 'remotion';
import {OverlayCanvas, roundRectPath} from '../shared';
import {onGrid} from './geometry';
import {frameFlowers, framePiece, frameWindow, type FrameBox} from './geometry-frame';
import {keepArt} from './ink';
import {getSundayGrooveFrameLayout, getSundayGrooveFrameMotion, getSundayGrooveMask, getSundayGrooveMaskWindow, sundayGrooveFrameSchema} from './layout-frame';
import {flowerAngle, lightOn, type Clock} from './motion';
import type {Scheme} from './palette';
import {aroundWindow, flower, flowerAt, runningLightAt, windowRing, type RunningLight} from './parts';
import {recordArt, recordLights} from './record-frame';
import type {SundayGrooveFrameProps} from './schema';
import {screenArt, screenLights} from './screen-frame';
import {shellArt, shellLights, shellOver} from './shell';
import {tvArt, tvLights} from './tv';

/** `over` is what the piece draws over its lights. */
const pieceOf = (scheme: Scheme, frame: FrameBox, grid: boolean): {body: string; lights: RunningLight[]; over?: string} => {
  switch (framePiece(frame)) {
    case 'screen': return {body: screenArt(scheme, frame), lights: screenLights(scheme, frame)};
    case 'tv': return {body: tvArt(scheme, frame), lights: tvLights(scheme, frame)};
    case 'plastic': return {body: shellArt(scheme, frame, grid), lights: shellLights(scheme, frame, grid), over: shellOver(scheme, frame, grid)};
    case 'record': return {body: recordArt(scheme, frame), lights: recordLights(scheme, frame)};
  }
};

/** Everything that stands still, once per measure and scheme. `open` and `close` keep the flowers and their shadows out of the window too. */
const stillOf = keepArt('frame', (scheme: Scheme, width: number, height: number, fit: FrameBox['fit'], shape: FrameBox['shape'], grid: boolean) => {
  const frame = {width, height, fit, shape}, window = frameWindow(frame), {body, lights, over = ''} = pieceOf(scheme, frame, grid);
  const [open, close] = aroundWindow(window, '|').split('|') as [string, string];
  return {body: aroundWindow(window, body), lights, ring: (over && aroundWindow(window, over)) + windowRing(window, scheme), open, close};
});

/** The lights of stripes side by side go one after the other, spread evenly over a period. */
const lightsAt = (lights: readonly RunningLight[], clock: Clock) => lights.map((light, i) => {
  const {lights: count, speed} = lightOn(clock, light.length), cycles = Math.round((speed * clock.seconds * count) / light.length);
  return runningLightAt(light, {...clock, frame: clock.frame + (clock.frames * i) / (lights.length * cycles)});
}).join('');

const frameAt = (props: SundayGrooveFrameProps, clock: Clock) => {
  const {scheme, width, height, fit, shape} = props, {body, lights, ring, open, close} = stillOf(scheme, width, height, fit, shape, onGrid(props));
  const flowers = frameFlowers(props).map(({x, y, radius, sticker, colors, angle, direction}) =>
    flowerAt(flower(scheme, {radius, sticker, colors}), x, y, angle + flowerAngle(clock, direction))).join('');
  return body + lightsAt(lights, clock) + ring + (flowers && open + flowers + close);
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
