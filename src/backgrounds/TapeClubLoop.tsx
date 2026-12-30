import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {loopPhase, TAU} from '../loop';
import {Canvas} from './Canvas';
import {sceneAt, scenes} from './tape-club/scene';

export const tapeClubLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(721),
  transparent: z.literal(false).describe('Opaque playback screen. Use the matching frame for a transparent window').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#171421'),
  scene: z.enum(scenes).describe('Signal bands for streaming, a feature cassette, or the play, pause and rewind screens').default('signal'),
});

export const TapeClubLoop = ({scene, seed, ...props}: z.infer<typeof tapeClubLoopSchema>) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const t = loopPhase(frame, durationInFrames) / TAU;
  return (
    <Canvas {...props}>
      <svg key={frame} width={1920} height={1080} viewBox="0 0 1920 1080" dangerouslySetInnerHTML={{__html: sceneAt(scene, t, seed)}} />
    </Canvas>
  );
};
