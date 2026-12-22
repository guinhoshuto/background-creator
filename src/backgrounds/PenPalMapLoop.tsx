// The Pen Pal Post waiting screens (starting soon, be right back, ending): the approved maps (TE-01 to
// TE-03) with a light motion, unlike the crowd behind the game, which stands still. Nothing is written on
// them: TITLE_AREAS (pen-pal/map-mail.ts) is the room each one keeps for the streamer's own title.
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {loopPhase} from '../loop';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {mapMarkup} from './pen-pal/map';
import {SCREENS} from './pen-pal/map-mail';
import {mapMotionAt} from './pen-pal/map-motion';
import {C} from './pen-pal/stamps';

export const penPalMapLoopSchema = baseBackgroundSchema.omit({colors: true, seed: true}).extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(C.bg!),
  screen: z.enum(SCREENS)
    .describe('The mail in the middle: a stamped envelope (starting), a sealed one (brb) or a letter coming out of its envelope (ending); none has text')
    .default('starting'),
});

export type PenPalMapLoopProps = z.infer<typeof penPalMapLoopSchema>;

/** The whole picture at a frame, as the content of one 1920×1080 SVG. */
export const penPalMapMarkup = ({screen}: Pick<PenPalMapLoopProps, 'screen'>, frame: number, durationInFrames: number) =>
  mapMarkup(screen, mapMotionAt(loopPhase(frame, durationInFrames)));

export const PenPalMapLoop = (props: PenPalMapLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return (
    <Canvas {...props}>
      <AbsoluteFill>
        {/* A new <svg> every frame, so no tile is kept from the frame before (README, Known pitfalls). */}
        <svg
          key={frame} width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true"
          dangerouslySetInnerHTML={{__html: penPalMapMarkup(props, frame, durationInFrames)}}
        />
      </AbsoluteFill>
    </Canvas>
  );
};
