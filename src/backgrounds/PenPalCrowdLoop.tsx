// The Pen Pal Post background: the crowd of stamps of the approved scene (PP-01), with the white thread or
// without it. It stands still (owner, 2026-12-21: no motion behind the game), so every frame draws the same
// picture and the pack ships it as a PNG. The thread has its own switch because it is tied to the labels'
// holes on the stream layout grid: with the labels anywhere else, the plain crowd is the one to use.
import {AbsoluteFill} from 'remotion';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {CROWD_MARKUP, THREAD_MARKUP} from './pen-pal/crowd';
import {C, defs} from './pen-pal/stamps';

export const penPalCrowdLoopSchema = baseBackgroundSchema.omit({colors: true, seed: true}).extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(C.bg!),
  thread: z.boolean()
    .describe('The white thread, tied to the holes of the three labels on the stream layout grid; off for any other layout')
    .default(true),
});

export type PenPalCrowdLoopProps = z.infer<typeof penPalCrowdLoopSchema>;

/** The whole picture, as the content of one 1920×1080 SVG. */
export const penPalMarkup = ({thread}: Pick<PenPalCrowdLoopProps, 'thread'>) =>
  `<defs>${defs}</defs>${CROWD_MARKUP}${thread ? THREAD_MARKUP : ''}`;

export const PenPalCrowdLoop = (props: PenPalCrowdLoopProps) => (
  <Canvas {...props}>
    <AbsoluteFill>
      <svg
        width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true"
        dangerouslySetInnerHTML={{__html: penPalMarkup(props)}}
      />
    </AbsoluteFill>
  </Canvas>
);
