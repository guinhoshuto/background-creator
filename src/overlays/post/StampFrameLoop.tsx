// The Pen Pal Post frame: a perforated sheet of stamp paper around a rectangular window, or a wax seal with
// the camera pressed into it around a round one. It stands still (owner, 2026-12-21), so every frame of a
// video draws the same picture. The OBS mask of a round window is BorderLoop's (`mask`), not this one's.
import {zColor} from '@remotion/zod-types';
import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {borderCatalogEntry, getBorderMask} from '../border';
import {refineCanvas} from '../shared/box';
import {overlayBaseFields} from '../shared/fields';
import {FRAME_FITS, minBleedFor} from '../shared/layout';
import {ornamentFields} from '../shared/ornaments/fields';
import {OverlayCanvas} from '../shared/render';
import {refineShape, shapeField} from '../shared/shape';
import {C} from './art';
import {getStampFrame, getStampFrameLayout, stampFrameMarkup} from './stamp-frame';

const SIZE = getSize(kindPolicies.border.defaultSizeId!);
/** Below this the marks above the window would meet the value dots. */
export const MIN_WINDOW = 160;

export const stampFrameLoopSchema = z.object({
  ...overlayBaseFields({width: SIZE.width, height: SIZE.height, bleed: SIZE.bleed}),
  // MP4 and GIF composite over this colour, the window included: the crowd's own ground.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(C.bg!),
  fit: z.enum(FRAME_FITS)
    .describe('window: the box is the transparent window and the frame goes outside, in the bleed; screen: the box is the whole file (use bleed 0) and the frame is drawn inward')
    .default('window'),
  shape: shapeField('Window shape: rectangle (a perforated stamp) or circle (a wax seal, for a round camera; the box must be square, only with fit window)'),
  // The line around a rectangular window; the wax seal has none.
  accentColor: zColor().default(C.coral!),
  // The layout sizes of src/sizes.ts set it for the kits with ornaments, and an export refuses a key the
  // schema does not know. This frame has no ornament, so it changes nothing here.
  ornamentOpenSides: ornamentFields().ornamentOpenSides,
}).omit({seed: true}).superRefine((props, context) => {
  refineCanvas(props, context);
  if (!refineShape({...props, radius: 0}, 'webcam-round-sm, webcam-round or webcam-round-lg', context)) return;
  if (props.shape === 'circle' && props.fit === 'screen') {
    context.addIssue({code: 'custom', path: ['shape'], message: 'A full-screen frame is a rectangle: use shape rectangle, or fit window for a round camera.'});
    return;
  }
  const {window, outset} = getStampFrame(props);
  if (window.width < MIN_WINDOW || window.height < MIN_WINDOW) {
    context.addIssue({
      code: 'custom', path: [window.width < MIN_WINDOW ? 'width' : 'height'],
      message: `The window would be ${window.width}×${window.height} px and the frame needs ${MIN_WINDOW} px on each side: enlarge width or height.`,
    });
  }
  if (outset > props.bleed) {
    context.addIssue({code: 'custom', path: ['bleed'], message: `The frame goes past the margin: use bleed ≥ ${minBleedFor(outset)}.`});
  }
});

export type StampFrameLoopProps = z.infer<typeof stampFrameLoopSchema>;

/** The picture, the same at every frame; pure, so the tests can render it to markup. */
export const StampFrame = ({props}: {props: StampFrameLoopProps}) => {
  const layout = getStampFrameLayout(props);
  return (
    <OverlayCanvas props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout} guides={props.guides} idPrefix="stamp-frame">
      <g dangerouslySetInnerHTML={{__html: stampFrameMarkup(props)}} />
    </OverlayCanvas>
  );
};

export const StampFrameLoop = (props: StampFrameLoopProps) => <StampFrame props={props} />;

/**
 * The OBS mask of a round camera is the white disc every kit ships, so BorderLoop draws it; a rectangular window
 * has square corners and needs none.
 */
const getStampFrameMask = ({width, height, fit, shape}: StampFrameLoopProps) =>
  getBorderMask({...borderCatalogEntry.defaultProps, width, height, fit, shape, radius: 0});

/** The catalog entry (kind 'border', Studio folder 'borders'). */
export const stampFrameCatalogEntry = {
  id: 'StampFrameLoop',
  kind: 'border',
  component: StampFrameLoop,
  schema: stampFrameLoopSchema,
  defaultProps: stampFrameLoopSchema.parse({}),
  getLayout: getStampFrameLayout,
  getMask: getStampFrameMask,
  maskComposition: 'BorderLoop',
} as const;
