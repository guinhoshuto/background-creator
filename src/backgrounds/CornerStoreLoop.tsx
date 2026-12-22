import {memo} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {DEFAULT_SIZE, baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {getCornerStoreLayers} from './corner-store/scene';

export const CORNER_STORE_SCENES = ['store', 'waiting', 'break', 'ending'] as const;

/** The palette is the shop's own, so there is no `colors`. */
export const cornerStoreLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(21),
  transparent: z.literal(false).describe('The shop is an opaque scene, wall to wall; choose a different background for alpha').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#FFC631'),
  scene: z.enum(CORNER_STORE_SCENES)
    .describe('store is the shop behind a game, with its counter moving. The other three leave a blank card for your text: waiting is the starting screen, break the shop with its lights out, ending the shutter coming down')
    .default('store'),
});

export type CornerStoreLoopProps = z.infer<typeof cornerStoreLoopSchema>;

const LAYER = {
  width: DEFAULT_SIZE.width, height: DEFAULT_SIZE.height, viewBox: `0 0 ${DEFAULT_SIZE.width} ${DEFAULT_SIZE.height}`, 'aria-hidden': true,
} as const;

/**
 * A still drawing, mounted once for the whole render: it holds nearly all the dots. On a compositor layer
 * of its own, so the moving layer never makes Chrome repaint a part of it; measured on 2026-12-21, every
 * frame is identical to a fresh still.
 */
const StillLayer = memo(({svg}: {svg: string}) => (
  <svg {...LAYER} style={{position: 'absolute', left: 0, top: 0, willChange: 'transform'}} dangerouslySetInnerHTML={{__html: svg}} />
));
StillLayer.displayName = 'StillLayer';

/** One frame of the shop; pure, so the tests can render it with renderToStaticMarkup. */
export const CornerStoreLoopFrame = ({props, frame, durationInFrames}: {
  props: CornerStoreLoopProps; frame: number; durationInFrames: number;
}) => {
  const {back, moving, front} = getCornerStoreLayers(props, frame, durationInFrames);
  return (
    <Canvas {...props}>
      <StillLayer key="back" svg={back} />
      <svg key={frame} {...LAYER} style={{position: 'absolute', left: 0, top: 0}} dangerouslySetInnerHTML={{__html: moving}} />
      <StillLayer key="front" svg={front} />
    </Canvas>
  );
};

export const CornerStoreLoop = (props: CornerStoreLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreLoopFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};
