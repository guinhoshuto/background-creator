import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {period, sand} from '../overlays/sun-survey/art';
import {background, surveyScene} from '../overlays/sun-survey/horizon';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';

export const sunSurveyLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(period),
  seed: baseBackgroundSchema.shape.seed.default(1),
  transparent: z.literal(false).describe('Opaque chart paper, including the sky').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(sand),
  scene: z.enum(['field', 'horizon']).describe('Field under live sources or a clear horizon for a scene title').default('field'),
});

export const SunSurveyLoop = (props: z.infer<typeof sunSurveyLoopSchema>) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const reading = surveyScene(props, frame, durationInFrames)[0]!;
  return <Canvas key={frame % durationInFrames} {...props}>
    <svg width={1920} height={1080} aria-hidden="true" dangerouslySetInnerHTML={{__html: background(props.scene, reading)}} />
  </Canvas>;
};
