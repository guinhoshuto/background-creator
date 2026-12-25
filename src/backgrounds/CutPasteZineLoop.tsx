import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {kept} from '../overlays/cut-paste-zine/context';
import type {Drawing, LooseSheet} from '../overlays/cut-paste-zine/pose';
import {SHARED_DEFS} from '../overlays/cut-paste-zine/print';
import {MAT_COLOR} from '../overlays/cut-paste-zine/schema';
import {DEFAULT_SIZE, baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {PILE_SHEETS, type PileSheet} from './cut-paste-zine/falls';
import {drawMat, drawPileSheet, poseSheet} from './cut-paste-zine/mat';
import {drawingOf, getCutPasteZineScene, type CutPasteZineElement} from './cut-paste-zine/scene';
import {drawWaiting} from './cut-paste-zine/waiting';

const CUT_PASTE_ZINE_SCENES = ['table', 'waiting'] as const;

/** The palette is the papers' own, so there is no `colors`. */
export const cutPasteZineLoopSchema = z.object({
  ...baseBackgroundSchema.omit({colors: true}).shape,
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(8),
  seed: baseBackgroundSchema.shape.seed.default(1),
  transparent: z.literal(false).describe('The table is an opaque scene, edge to edge; choose a different background for alpha').default(false),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default(MAT_COLOR),
  scene: z.enum(CUT_PASTE_ZINE_SCENES)
    .describe('table is the cutting mat with loose paper round its edges, where a sheet falls on a pile now and then; waiting adds an open zine with a blank strip across it, for the words of a starting, break or ending screen')
    .default('table'),
});

export type CutPasteZineLoopProps = z.infer<typeof cutPasteZineLoopSchema>;

const PILE_IDS = Object.keys(PILE_SHEETS) as PileSheet[];
/** The six sheets of the piles, for either scene. */
const pileSheets = () => kept('piles', () => {
  const drawn = PILE_IDS.map((id) => [id, drawPileSheet(id)] as const);
  return {sheets: Object.fromEntries(drawn) as Record<PileSheet, LooseSheet>, defs: drawn.map(([, {defs}]) => defs).join('')};
});
/** What lies still under the piles: the mat with its loose sheets and, while waiting, the zine in the print this drawing shows. */
const groundOf = (seed: number, scene: readonly CutPasteZineElement[]): Drawing => {
  const loose = scene.filter(({kind}) => kind === 'loose'), zine = scene.find(({kind}) => kind === 'zine');
  if (!zine) return kept(`table ${seed}`, () => drawMat(seed, loose));
  const waiting = kept(`waiting ${seed}`, () => drawWaiting(seed, loose)), print = kept(`waiting ${zine.id}`, () => waiting.zine(Number(zine.id.replace('zine-', ''))));
  return {defs: waiting.ground.defs + print.defs, body: waiting.ground.body + print.body};
};
const pictureOf = (seed: number, scene: readonly CutPasteZineElement[]) => {
  const ground = groundOf(seed, scene), {sheets, defs} = pileSheets();
  return `${SHARED_DEFS}<defs>${ground.defs}${defs}</defs>${ground.body}` + scene.filter(({kind}) => kind === 'pile').map(({id, turn, ...pose}) => {
    const sheet = id.replace('-falling', '') as PileSheet;
    return poseSheet(sheet, {...pose, turn: turn - PILE_SHEETS[sheet].angle}, sheets[sheet], `table-${id}-${Math.round(pose.height * 10)}`);
  }).join('');
};

/** One frame of a scene; pure, so the tests can render it with renderToStaticMarkup. */
export const CutPasteZineLoopFrame = ({props, frame, durationInFrames}: {
  props: CutPasteZineLoopProps; frame: number; durationInFrames: number;
}) => {
  const scene = getCutPasteZineScene(props, frame, durationInFrames);
  // The key is the drawing, not the frame: a frame that repeats it keeps it, and a new one starts from a new root.
  return (
    <Canvas key={drawingOf(scene)} {...props}>
      <svg width={DEFAULT_SIZE.width} height={DEFAULT_SIZE.height} viewBox={`0 0 ${DEFAULT_SIZE.width} ${DEFAULT_SIZE.height}`} aria-hidden="true"
        style={{position: 'absolute', left: 0, top: 0}} dangerouslySetInnerHTML={{__html: pictureOf(props.seed, scene)}} />
    </Canvas>
  );
};

export const CutPasteZineLoop = (props: CutPasteZineLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <CutPasteZineLoopFrame props={props} frame={frame} durationInFrames={durationInFrames} />;
};
