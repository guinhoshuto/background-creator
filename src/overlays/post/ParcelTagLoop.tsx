// The Pen Pal Post text box: a parcel tag with cut corners, an eyelet and a postmark, or a filled wax seal
// on the round sizes. It carries no text and stands still, but for the alert, which plays once: the tag
// swings in from its eyelet and the postmark slams down on it (tag-alert.ts).
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {refineCanvas} from '../shared/box';
import {overlayBaseFields} from '../shared/fields';
import {minBleedFor} from '../shared/layout';
import {ornamentFields} from '../shared/ornaments/fields';
import {OverlayCanvas} from '../shared/render';
import {alertSteps} from '../shared/alert-pop';
import {refineShape, shapeField} from '../shared/shape';
import {C} from './art';
import {TAG_POSTMARKS, TAG_TONES, getAlertOutset, getParcelTag, getParcelTagLayout, parcelTagMarkup} from './parcel-tag';
import {TAG_ALERT_MIN_SECONDS, alertPoseAt, alertStepAt} from './tag-alert';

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
  alert: z.boolean()
    .describe('Play once as an alert: empty on the first and last step, the tag swings in from its eyelet, the postmark slams down one second in, holds, and leaves (for an alerts widget; ship it as webm)')
    .default(false),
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
  if (!props.alert) return;
  const reach = getAlertOutset(props);
  if (reach === null) {
    context.addIssue({code: 'custom', path: ['alert'], message: 'The alert slams a postmark and this tag has none: choose postmark heart, star or drop, on a rectangle at least 90 px tall, or turn alert off.'});
  } else if (reach > props.bleed) {
    context.addIssue({code: 'custom', path: ['alert'], message: `At its widest pose the alert reaches ${Math.ceil(reach)} px past the box and the bleed is ${props.bleed} px: use bleed ≥ ${minBleedFor(reach)}, or turn alert off.`});
  }
  if (props.durationSeconds < TAG_ALERT_MIN_SECONDS) {
    context.addIssue({code: 'custom', path: ['durationSeconds'], message: `An alert needs at least ${TAG_ALERT_MIN_SECONDS} s for its entrance, its slam and its exit: use durationSeconds ${TAG_ALERT_MIN_SECONDS} or more.`});
  }
});

export type ParcelTagLoopProps = z.infer<typeof parcelTagLoopSchema>;

/** The picture at a frame, the same at every one without the alert; pure, so the tests can render it to markup. */
export const ParcelTag = ({props, frame = 0, durationInFrames = 1}: {props: ParcelTagLoopProps; frame?: number; durationInFrames?: number}) => {
  const layout = getParcelTagLayout(props), step = props.alert ? alertStepAt(frame, durationInFrames, props.durationSeconds) : 0;
  const pose = props.alert ? alertPoseAt(step, alertSteps(props.durationSeconds)) : undefined;
  return (
    <OverlayCanvas props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout} guides={props.guides} idPrefix="parcel-tag">
      {/* A new group per step: Chrome may keep a filtered drawing across frames (README, Known pitfalls). */}
      {pose === null ? null : <g key={step} dangerouslySetInnerHTML={{__html: parcelTagMarkup(props, pose)}} />}
    </OverlayCanvas>
  );
};

export const ParcelTagLoop = (props: ParcelTagLoopProps) => {
  const frame = useCurrentFrame(), {durationInFrames} = useVideoConfig();
  return <ParcelTag props={props} frame={frame} durationInFrames={durationInFrames} />;
};

/** The catalog entry (kind 'block', Studio folder 'text-boxes'). */
export const parcelTagCatalogEntry = {
  id: 'ParcelTagLoop',
  kind: 'block',
  component: ParcelTagLoop,
  schema: parcelTagLoopSchema,
  defaultProps: parcelTagLoopSchema.parse({}),
  getLayout: getParcelTagLayout,
} as const;
