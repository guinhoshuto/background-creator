// The back page of a school notebook: one isometric maze in blue pen from edge to edge, a walk under
// the marker with a small ball on it, and flags on the towers. The drawing stands still: the only
// thing that moves in the pack is the pen line of the frames (src/overlays/shared/tremble.ts). The
// `towers` layer is the three tall towers alone, for a sheet that goes over the frames.
import {useMemo} from 'react';
import {AbsoluteFill, Img} from 'remotion';
import {zColor} from '@remotion/zod-types';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {mazePlate, plateUri, towersPlate} from './doodle-maze/plates';
import {DOODLE_PALETTE, type Palette} from './doodle-maze/pen';

export const doodleMazeLoopSchema = baseBackgroundSchema.extend({
  seed: baseBackgroundSchema.shape.seed.unwrap()
    .describe('Changes nothing here: the maze is one approved drawing')
    .default(1),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(DOODLE_PALETTE.paper),
  colors: z.array(zColor()).length(3)
    .describe('The pen, the marker, and the pink of the ball and the flags; the paper is backgroundColor')
    .default([DOODLE_PALETTE.ink, DOODLE_PALETTE.marker, DOODLE_PALETTE.accent]),
  layer: z.enum(['maze', 'towers'])
    .describe('What the file holds: maze (the whole sheet, always opaque) or towers (the three front towers alone, for a transparent file over the frames)')
    .default('maze'),
});

export type DoodleMazeLoopProps = z.infer<typeof doodleMazeLoopSchema>;

export const doodlePalette = ({colors, backgroundColor}: Pick<DoodleMazeLoopProps, 'colors' | 'backgroundColor'>): Palette => ({
  ink: colors[0]!, marker: colors[1]!, accent: colors[2]!, paper: backgroundColor,
});

/** The drawing these props ask for, as one SVG file. */
export const plateOf = ({layer, ...props}: Pick<DoodleMazeLoopProps, 'layer' | 'colors' | 'backgroundColor'>) =>
  (layer === 'maze' ? mazePlate : towersPlate)(doodlePalette(props));

export const DoodleMazeLoop = (props: DoodleMazeLoopProps) => {
  const {layer, colors, backgroundColor} = props;
  const plate = useMemo(() => plateUri(plateOf({layer, colors, backgroundColor})), [layer, colors, backgroundColor]);
  return (
    <Canvas {...props}>
      <AbsoluteFill><Img src={plate} style={{width: '100%', height: '100%'}} /></AbsoluteFill>
    </Canvas>
  );
};
