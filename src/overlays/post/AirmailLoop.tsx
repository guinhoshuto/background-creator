// The Pen Pal Post letter: the airmail sheet a chat widget writes on. It stands still (owner, 2026-12-21),
// so every frame of a video draws the same picture.
import {z} from 'zod';
import {kindPolicies} from '../../kinds';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {refineCanvas} from '../shared/box';
import {overlayBaseFields} from '../shared/fields';
import {minBleedFor} from '../shared/layout';
import {ornamentFields} from '../shared/ornaments/fields';
import {OverlayCanvas} from '../shared/render';
import {airmailMarkup, getAirmailLayout} from './airmail';
import {C} from './art';

const SIZE = getSize(kindPolicies.chat.defaultSizeId!);
/** The smallest writing area: two short messages, and wide enough for a title to fit beside the stamp. */
export const MIN_WRITING = {width: 160, height: 96} as const;

export const airmailLoopSchema = z.object({
  ...overlayBaseFields({width: SIZE.width, height: SIZE.height, bleed: SIZE.bleed}),
  // MP4 and GIF composite over this colour: the crowd's own ground.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(C.bg!),
  extras: z.boolean()
    .describe('Stamp in the top right corner and wax seal in the bottom right one; the text area goes between them. The seal hangs off the sheet with bleed 44 or more, and moves into it with less')
    .default(true),
  // The layout sizes of src/sizes.ts set it for the kits with ornaments, and an export refuses a key the
  // schema does not know. This letter has no ornament, so it changes nothing here.
  ornamentOpenSides: ornamentFields().ornamentOpenSides,
}).omit({seed: true}).superRefine((props, context) => {
  refineCanvas(props, context);
  const {content, outset} = getAirmailLayout(props);
  if (content.width < MIN_WRITING.width || content.height < MIN_WRITING.height) {
    context.addIssue({
      code: 'custom', path: [content.width < MIN_WRITING.width ? 'width' : 'height'],
      message: `The text area would be ${content.width}×${content.height} px and the letter needs ${MIN_WRITING.width}×${MIN_WRITING.height}: enlarge width or height${props.extras ? ', or turn extras off' : ''}.`,
    });
  }
  if (outset > props.bleed) {
    context.addIssue({code: 'custom', path: ['bleed'], message: `The letter's shadow goes past the margin: use bleed ≥ ${minBleedFor(outset)}.`});
  }
});

export type AirmailLoopProps = z.infer<typeof airmailLoopSchema>;

/** The picture, the same at every frame; pure, so the tests can render it to markup. */
export const Airmail = ({props}: {props: AirmailLoopProps}) => {
  const layout = getAirmailLayout(props);
  return (
    <OverlayCanvas props={props} width={layout.canvas.width} height={layout.canvas.height} layout={layout} guides={props.guides} idPrefix="airmail">
      <g dangerouslySetInnerHTML={{__html: airmailMarkup(props)}} />
    </OverlayCanvas>
  );
};

export const AirmailLoop = (props: AirmailLoopProps) => <Airmail props={props} />;

/** The catalog entry (kind 'chat', Studio folder 'chat'). */
export const airmailCatalogEntry = {
  id: 'AirmailLoop',
  kind: 'chat',
  component: AirmailLoop,
  schema: airmailLoopSchema,
  defaultProps: airmailLoopSchema.parse({}),
  getLayout: getAirmailLayout,
} as const;
