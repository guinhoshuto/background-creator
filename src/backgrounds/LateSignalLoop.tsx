import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {receiverArt, receiverSignal} from './late-signal/art';

export const lateSignalLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(7),
  transparent: z.literal(false).describe('The receiver fills the screen. Use the frames for alpha').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#171A15'),
  scene: z.enum(['desk', 'station']).describe('Desk behind the live grid or the full station with space for titles on the left').default('desk'),
});
export type LateSignalProps = z.infer<typeof lateSignalLoopSchema>;

export const getLateSignalScene = (props: LateSignalProps, frame: number, frames: number) =>
  [receiverSignal({frame, frames, seconds: props.durationSeconds}, props.seed)];

export const LateSignalLoop = (props: LateSignalProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const signal = getLateSignalScene(props, frame, durationInFrames)[0]!;
  return (
    <Canvas {...props}>
      <svg key={frame} width={1920} height={1080} viewBox="0 0 1920 1080" aria-hidden
        dangerouslySetInnerHTML={{__html: receiverArt(props.scene, signal, props.backgroundColor)}} />
    </Canvas>
  );
};
