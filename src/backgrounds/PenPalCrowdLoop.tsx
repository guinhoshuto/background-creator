// The Pen Pal Post background, phase 0 draft: the crowd of stamps of the approved scene (PP-01), every
// stamp with its own gesture, the front row swaying, and the white thread. `grain` and `pieces` exist for
// the proof only: the first swaps the baked plates for the live filters, the second lays the still frames,
// letter and labels of the approved scene over the loop.
import {useLayoutEffect, useRef, useState} from 'react';
import {AbsoluteFill, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {loopPhase} from '../loop';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {crowdMarkup, getCrowd, threadOver, threadUnder} from './pen-pal/crowd';
import {defs} from './pen-pal/stamps';

export const PIECES_FILE = 'pen-pal/proof-pieces.png';

export const penPalCrowdLoopSchema = baseBackgroundSchema.omit({colors: true}).extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(12),
  seed: baseBackgroundSchema.shape.seed.default(12),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#0E3F40'),
  grain: z.enum(['plates', 'live'])
    .describe('Proof only: the stamps\' grain from the baked plates, or from one live SVG filter per part')
    .default('plates'),
  pieces: z.boolean()
    .describe('Proof only: lays the still frames, letter and labels of the approved scene over the loop')
    .default(false),
});

export type PenPalCrowdLoopProps = z.infer<typeof penPalCrowdLoopSchema>;

/** The whole picture at a frame, as the content of one 1920×1080 SVG. */
export const penPalMarkup = (props: PenPalCrowdLoopProps, frame: number, durationInFrames: number) => {
  const phase = loopPhase(frame, durationInFrames);
  return `<defs>${defs}</defs>${crowdMarkup(getCrowd(props.seed, frame, durationInFrames), props.grain)}${threadUnder(phase)}`
    + (props.pieces ? `<image href="${staticFile(PIECES_FILE)}" width="1920" height="1080"/>` : '')
    + threadOver(phase);
};

// Keeps each plate in the browser's memory while the <svg> remounts around it.
const loaded = new Map<string, HTMLImageElement>();

/** One frame's drawing. It holds the render until every plate in it is decoded. */
const CrowdSvg = ({markup}: {markup: string}) => {
  const root = useRef<SVGSVGElement>(null);
  const [handle] = useState(() => delayRender('Decoding the Pen Pal grain plates'));
  useLayoutEffect(() => {
    const images = Array.from(root.current!.querySelectorAll('image'));
    for (const {href} of images) {
      if (loaded.has(href.baseVal)) continue;
      const keep = new Image();
      keep.src = href.baseVal;
      loaded.set(href.baseVal, keep);
    }
    // An SVG <image> decodes like an <img>, but the DOM types leave its decode() out.
    Promise.all(images.map((image) => (image as unknown as HTMLImageElement).decode()))
      .then(() => continueRender(handle), () => cancelRender(new Error('A Pen Pal plate is missing in public/pen-pal/: run node --import tsx scripts/pen-pal-plates.ts.')));
  }, [handle]);
  return (
    <svg
      ref={root} width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true"
      dangerouslySetInnerHTML={{__html: markup}}
    />
  );
};

export const PenPalCrowdLoop = (props: PenPalCrowdLoopProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return (
    <Canvas {...props}>
      <AbsoluteFill>
        {/* A new <svg> every frame, so no tile is kept from the frame before (README, Known pitfalls). */}
        <CrowdSvg key={frame} markup={penPalMarkup(props, frame, durationInFrames)} />
      </AbsoluteFill>
    </Canvas>
  );
};
