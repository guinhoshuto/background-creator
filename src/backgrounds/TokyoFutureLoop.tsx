import {useLayoutEffect, useRef, useState} from 'react';
import {cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {zColor} from '@remotion/zod-types';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {createTokyoScene, type TokyoScene} from './tokyo/scene';
import {TOKYO_BASE} from './tokyo/palette';
import {TOKYO_DIRECTIONS} from './tokyo/directions/index';

export const tokyoFutureLoopSchema = baseBackgroundSchema.extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(2089),
  transparent: z.literal(false).describe('This city is an opaque scene; choose a different background for alpha').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#08131D'),
  colors: z.array(zColor().regex(/^#[0-9a-f]{6}$/i, 'Use neon colors in the #RRGGBB format.'))
    .length(3, 'This street takes exactly three colors: cool neon, hot neon and warm shop light.')
    .describe('Light palette: cool neon, hot neon and warm shop light; neon signs, street lights, haze, steam, rain light and grade follow it')
    .default([...TOKYO_BASE]),
  rain: z.number().min(0).max(1).describe('Rain visibility').default(0.55),
  atmosphere: z.number().min(0.2).max(1.5).describe('Depth haze and layered low street fog').default(0.95),
  glow: z.number().min(0).max(1.5).describe('Soft bloom around neon and shop lights').default(0.55),
  cameraMotion: z.number().min(0).max(1).describe('Gentle closed camera drift; zero holds the camera still').default(0.65),
  weathering: z.number().min(0).max(1).describe('Concrete grime, aged metal and broken asphalt reflections').default(0.9),
  cinematic: z.number().min(0).max(1).describe('Cool shadows, warm highlights, lens fringe and vignette').default(0.7),
  filmGrain: z.number().min(0).max(1).describe('Subtle deterministic film grain').default(0.4),
  signFlicker: z.number().min(0).max(1).describe('Slow breathing of the lit signs and short failures of a few nearby neon tubes; zero holds every sign steady').default(0.5),
  wind: z.number().min(0).max(1).describe('Sway of the paper lanterns and the overhead cables; zero holds them still').default(0.5),
  litWindows: z.number().min(0).max(1).describe('Share of the upper windows with a room light on; zero leaves the facades as dark as the model').default(0.3),
  direction: z.enum(TOKYO_DIRECTIONS).describe('Look drawn over the street: district is the lit district (cobalt sky, lit tower, warning lights), megacity the megacity in the distance, hologram the holographic layer; none leaves every pixel as it is').default('none'),
});

export type TokyoFutureLoopProps = z.infer<typeof tokyoFutureLoopSchema>;

export const TokyoFutureLoop = (props: TokyoFutureLoopProps) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TokyoScene | null>(null);
  const frame = useCurrentFrame();
  const {width, height, durationInFrames, fps} = useVideoConfig();
  const latest = useRef({frame, durationInFrames, props});
  latest.current = {frame, durationInFrames, props};
  // The joined string, never the array: a new array with the same colors must not reload the city.
  const colorKey = props.colors.join('|');
  const [handle] = useState(() => delayRender('Loading the Blender Tokyo city', {timeoutInMilliseconds: 180000}));

  useLayoutEffect(() => {
    if (!canvas.current) return;
    let disposed = false;
    createTokyoScene({
      canvas: canvas.current, width, height,
      modelUrl: staticFile('tokyo/organic/tokyo-city.glb'),
      signsUrl: staticFile('tokyo/organic/tokyo-signs.json'),
      detailsUrl: staticFile('tokyo/organic/tokyo-props.json'),
      seed: props.seed, colors: colorKey.split('|'),
      // Fall speeds, flicker steps and pendulum periods are in seconds: the scene needs the length of the loop.
      loopSeconds: durationInFrames / fps,
    }).then((value) => {
      if (disposed) {value.dispose(); return;}
      scene.current = value;
      const current = latest.current;
      value.draw(current.frame, current.durationInFrames, current.props);
      continueRender(handle);
    }).catch((error: unknown) => {
      if (!disposed) cancelRender(new Error(`Tokyo city could not load. Run npm run build:tokyo with the Sandisk connected. ${String(error)}`));
    });
    return () => {
      disposed = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [width, height, durationInFrames, fps, props.seed, colorKey, handle]);

  useLayoutEffect(() => {
    scene.current?.draw(frame, durationInFrames, props);
  }, [frame, durationInFrames, props]);

  return <Canvas {...props}><canvas ref={canvas} width={width} height={height} style={{width: '100%', height: '100%'}} /></Canvas>;
};
