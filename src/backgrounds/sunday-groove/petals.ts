// The petals that fall on the screens: in front of the room, but for the ones whose way down crosses the blank face
// that holds the text. Those fall behind all the furniture, from the top of the screen to the bottom.
import {fallingPetals, petalPose, type Clock, type FallingPetal} from '../../overlays/sunday-groove/motion';
import {PETAL_REACH, petal, petalAt} from '../../overlays/sunday-groove/parts';
import type {Box} from '../../overlays/sunday-groove/ink';
import type {SundayGrooveLoopProps} from '../SundayGrooveLoop';
import {readScene, type SundayGrooveElement} from './screen';

export const PETALS = 22;
/** The petals of a seed: 10 past it, so the default seed 1 falls as in the approved motion test. */
export const petalsOf = (seed: number) => fallingPetals(seed + 10, PETALS);
export const petalScene = (seed: number, clock: Clock): SundayGrooveElement[] =>
  petalsOf(seed).map((one) => ({type: 'petal', ...petalPose(one, clock), scale: one.scale, opacity: 1}));

/** Its shadow falls this far to the right. */
const SHADOW = 3;
/** Whether the petal's sway ever takes it over the face, at any height: true for the whole loop, so no petal changes layer in sight. */
export const fallsBehind = ({x, sway, scale}: Pick<FallingPetal, 'x' | 'sway' | 'scale'>, face: Box) => {
  const reach = sway + PETAL_REACH * scale;
  return x + reach + SHADOW > face.x && x - reach < face.x + face.width;
};

/** The petals of one frame, as SVG text: `behind` the furniture and `ahead` of it. */
export const petalLayers = ({scheme, seed}: SundayGrooveLoopProps, scene: readonly SundayGrooveElement[], face: Box) => {
  const xs = readScene(scene, 'petal', 'x'), ys = readScene(scene, 'petal', 'y'), angles = readScene(scene, 'petal', 'angle');
  let behind = '', ahead = '';
  petalsOf(seed).forEach((one, i) => {
    const drawn = petalAt(petal(scheme, one.outer, one.inner), xs[i]!, ys[i]!, one.scale, angles[i]!);
    if (fallsBehind(one, face)) behind += drawn;
    else ahead += drawn;
  });
  return {behind, ahead};
};
