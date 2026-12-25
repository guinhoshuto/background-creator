import {memo} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {schemeField} from '../overlays/sunday-groove/schema';
import {DEFAULT_SIZE, baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {GROOVE_PATTERNS} from './GrooveLoop';
import {getSundayGrooveLayers} from './sunday-groove/scene';
import {getWallpaper} from './sunday-groove/wallpaper';
import {ShaderCanvas} from './webgl/ShaderCanvas';

export const SUNDAY_GROOVE_SCENES = ['waiting', 'break', 'ending'] as const;

/** `scheme` picks the palette, so there is no `colors`. */
export const sundayGrooveLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  transparent: z.literal(false).describe('The room is an opaque scene, wall to wall; choose the Groove flowers for a background with alpha').default(false),
  // Behind the wallpaper, which covers it whole.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#33170C'),
  scene: z.enum(SUNDAY_GROOVE_SCENES)
    .describe('Screen of the listening room, each with a blank place for your text: waiting is the TV on the sideboard, break a record sleeve, ending a rainbow round a record')
    .default('waiting'),
  scheme: schemeField(),
  pattern: z.enum(GROOVE_PATTERNS).describe('Wallpaper: the Groove background\'s bands or its flowers, in the same scheme').default('flowers'),
});

export type SundayGrooveLoopProps = z.infer<typeof sundayGrooveLoopSchema>;

const LAYER = {
  width: DEFAULT_SIZE.width, height: DEFAULT_SIZE.height, viewBox: `0 0 ${DEFAULT_SIZE.width} ${DEFAULT_SIZE.height}`, 'aria-hidden': true,
} as const;

const MOVING_STYLE = {position: 'absolute', left: 0, top: 0} as const;

/**
 * A still drawing, mounted once for the whole render on a compositor layer of its own, as in CornerStoreLoop. That one was
 * measured without ANGLE; under it, tests/determinism-sunday-groove.json says how far two renders of a frame may differ.
 */
const StillLayer = memo(({svg}: {svg: string}) => (
  <svg {...LAYER} style={{position: 'absolute', left: 0, top: 0, willChange: 'transform'}} dangerouslySetInnerHTML={{__html: svg}} />
));
StillLayer.displayName = 'StillLayer';

/** One frame of the room; pure, so the tests can render it with renderToStaticMarkup. */
export const SundayGrooveLoopFrame = ({props, frame, durationInFrames}: {props: SundayGrooveLoopProps; frame: number; durationInFrames: number}) => {
  const {back, moving, front, over} = getSundayGrooveLayers(props, frame, durationInFrames);
  return (
    <Canvas {...props}>
      <ShaderCanvas key="wallpaper" {...getWallpaper(props, frame, durationInFrames)} width={DEFAULT_SIZE.width} height={DEFAULT_SIZE.height} />
      <StillLayer key="back" svg={back} />
      <svg key={`moving ${frame}`} {...LAYER} style={MOVING_STYLE} dangerouslySetInnerHTML={{__html: moving}} />
      <StillLayer key="front" svg={front} />
      <svg key={`over ${frame}`} {...LAYER} style={MOVING_STYLE} dangerouslySetInnerHTML={{__html: over}} />
    </Canvas>
  );
};

export const SundayGrooveLoop = (props: SundayGrooveLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <SundayGrooveLoopFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};
