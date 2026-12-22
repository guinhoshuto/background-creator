// The Pen Pal Post text box: a parcel tag with cut corners, an eyelet and a postmark, or a filled wax seal
// on the round sizes. It stands still and carries no text; its postmark sits in a group of its own.
import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {refineCanvas} from '../shared/box';
import {overlayBaseFields} from '../shared/fields';
import {minBleedFor} from '../shared/layout';
import {ornamentFields} from '../shared/ornaments/fields';
import {OverlayCanvas} from '../shared/render';
import {refineShape, shapeField} from '../shared/shape';
import {C} from './art';
import {TAG_POSTMARKS, TAG_TONES, getParcelTag, getParcelTagLayout, parcelTagMarkup} from './parcel-tag';

const SIZE = getSize(kindPolicies.block.defaultSizeId!);
/** The smallest text area worth a tag: one short word. */
export const MIN_TEXT = {width: 60, height: 24} as const;

/** The twitch-panel size of src/sizes.ts turns these three off by name, and an export refuses a key the schema does not know. */
const alwaysOff = (what: string) => z.number().min(0).max(0).describe(`Always 0: the parcel tag has no ${what}`).default(0);

export const parcelTagLoopSchema = z.object({
  ...overlayBaseFields({width: SIZE.width, height: SIZE.height, bleed: SIZE.bleed}),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(C.bg!),
  shape: shapeField('Shape: rectangle (a parcel tag: it hangs from the top when the box is more than half as tall as it is wide, and lies on its side otherwise) or circle (a wax seal with a smooth face; the box must be square: use --size circle-sm, circle or circle-lg)'),
  tone: z.enum(TAG_TONES).describe('Paper of the tag, with its own grain and postmark ink: paper, gold or sky; ignored in the circle').default('paper'),
  postmark: z.enum(TAG_POSTMARKS)
    .describe('Picture in the postmark: heart, star, drop or none (the text area takes its room); left out where the tag is too thin for it; ignored in the circle')
    .default('heart'),
  thread: z.boolean()
    .describe('Loop of thread tied through the eyelet; turn it off over a background that already draws the thread; ignored in the circle')
    .default(true),
  // Set by named sizes of src/sizes.ts for the other text boxes; they change nothing here.
  ornamentOpenSides: ornamentFields().ornamentOpenSides,
  glow: alwaysOff('glow'),
  halo: alwaysOff('halo'),
  depth: alwaysOff('depth to set; its shadow is fixed'),
}).omit({seed: true}).superRefine((props, context) => {
  refineCanvas(props, context);
  if (!refineShape({...props, radius: 0}, 'circle-sm, circle or circle-lg', context)) return;
  const {content, outset, postmark} = getParcelTag(props);
  if (content.width < MIN_TEXT.width || content.height < MIN_TEXT.height) {
    context.addIssue({
      code: 'custom', path: [content.width < MIN_TEXT.width ? 'width' : 'height'],
      message: `The text area would be ${Math.max(0, content.width)}×${Math.max(0, content.height)} px and the tag needs ${MIN_TEXT.width}×${MIN_TEXT.height}: enlarge width or height${postmark ? ', or use postmark none' : ''}.`,
    });
  }
  if (outset > props.bleed) {
    context.addIssue({code: 'custom', path: ['bleed'], message: `The tag goes past the margin: use bleed ≥ ${minBleedFor(outset)}, or 0 to draw it inside the box.`});
  }
});

export type ParcelTagLoopProps = z.infer<typeof parcelTagLoopSchema>;

/** The picture, the same at every frame; pure, so the tests can render it to markup. */
export const ParcelTag = ({props}: {props: ParcelTagLoopProps}) => {
  const layout = getParcelTagLayout(props);
  return (
    <OverlayCanvas props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout} guides={props.guides} idPrefix="parcel-tag">
      <g dangerouslySetInnerHTML={{__html: parcelTagMarkup(props)}} />
    </OverlayCanvas>
  );
};

export const ParcelTagLoop = (props: ParcelTagLoopProps) => <ParcelTag props={props} />;

/** The catalog entry (kind 'block', Studio folder 'text-boxes'). */
export const parcelTagCatalogEntry = {
  id: 'ParcelTagLoop',
  kind: 'block',
  component: ParcelTagLoop,
  schema: parcelTagLoopSchema,
  defaultProps: parcelTagLoopSchema.parse({}),
  getLayout: getParcelTagLayout,
} as const;
