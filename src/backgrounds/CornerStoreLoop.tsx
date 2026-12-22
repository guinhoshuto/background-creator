import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {DEFAULT_SIZE, baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {getCornerStoreScene} from './corner-store/scene';

export const CORNER_STORE_SCENES = ['store', 'waiting'] as const;

/** The palette is the shop's own, so there is no `colors`. */
export const cornerStoreLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(21),
  transparent: z.literal(false).describe('The shop is an opaque scene, wall to wall; choose a different background for alpha').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#FFC631'),
  scene: z.enum(CORNER_STORE_SCENES)
    .describe('store is the shop behind a game, with its counter moving; waiting is the starting or break screen, with a blank receipt for your text')
    .default('store'),
});

export type CornerStoreLoopProps = z.infer<typeof cornerStoreLoopSchema>;

/** One frame of the shop; pure, so the tests can render it with renderToStaticMarkup. Placeholder drawing: the shelves. */
export const CornerStoreLoopFrame = ({props, frame, durationInFrames}: {
  props: CornerStoreLoopProps; frame: number; durationInFrames: number;
}) => (
  <Canvas {...props}>
    <svg key={frame} width={DEFAULT_SIZE.width} height={DEFAULT_SIZE.height} viewBox={`0 0 ${DEFAULT_SIZE.width} ${DEFAULT_SIZE.height}`}
      aria-hidden="true" style={{display: 'block'}}>
      {getCornerStoreScene(props, frame, durationInFrames).filter((element) => element.type === 'shelf').map((shelf) => (
        <rect key={shelf.y} x={shelf.x} y={shelf.y} width={2000} height={18} fill="#FFF4D9" stroke="#1D37A6" strokeWidth={5} />
      ))}
    </svg>
  </Canvas>
);

export const CornerStoreLoop = (props: CornerStoreLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CornerStoreLoopFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};
