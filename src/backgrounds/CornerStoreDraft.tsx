// Corner Store draft: the phase 1 motion proof of the pack, one composition with a `piece` field.
// Never for main. The drawing is the approved board's (corner-store-draft/), at its place on the
// 1920x1080 grid, so the transparent pieces stack on one another as they are.
//
// Per frame only transforms, dash offsets and light levels change. The screens of dots are computed
// once per piece (artOf). In `waiting` the ~80 thousand still dots stay mounted in <svg>s of their
// own compositor layer, and only the layers that move are a new <svg> per frame (`key`), so Chrome
// never repaints part of a kept drawing (README, Known pitfalls). The other pieces are light enough
// to be new whole on every frame.
import {memo, type ReactNode} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {baseBackgroundSchema} from '../settings';
import {Canvas} from './Canvas';
import {BLUE, CREAM, YELLOW_DARK} from './corner-store-draft/ink';
import {blinkAt, NUDGE_PX, PAPER_MODES, paperAt, SEAL_MODES, sealAngle, swayAt, travel, type Clock} from './corner-store-draft/motion';
import {artOf, PIECES, type Art, type Awning, type Receipt, type Runner, type Seal} from './corner-store-draft/scenes';

export const cornerStoreDraftSchema = baseBackgroundSchema.extend({
  durationSeconds: baseBackgroundSchema.shape.durationSeconds.default(4),
  seed: baseBackgroundSchema.shape.seed.default(33),
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#FFC631'),
  colors: baseBackgroundSchema.shape.colors.default(['#E4391B', '#1D37A6']),
  piece: z.enum(PIECES)
    .describe('What to draw: receipt (register and receipt), coupon (with its seal), game (door, awning and camera monitor, both windows transparent) or waiting (the whole opaque screen). The first three want transparent on')
    .default('waiting'),
  paper: z.enum(PAPER_MODES)
    .describe('Receipt movement: nudge (comes out a little and goes back), scroll (the print rolls, the paper stays) or single (one entrance, for an alert)')
    .default('nudge'),
  seal: z.enum(SEAL_MODES)
    .describe('Seal movement per loop: turn (one whole turn) or teeth (about 30 degrees a second, in whole teeth)')
    .default('turn'),
  lineSpeed: z.number().finite().min(8).max(160)
    .describe('Speed of the line that runs along the contours, in px/s, rounded to whole dashes per loop')
    .default(48),
  printSpeed: z.number().finite().min(8).max(96)
    .describe('Speed of the print with paper scroll, in px/s, rounded to whole periods per loop')
    .default(24),
});

export type CornerStoreDraftProps = z.infer<typeof cornerStoreDraftSchema>;

const Markup = memo(({html}: {html: string}) => <g dangerouslySetInnerHTML={{__html: html}} />);
Markup.displayName = 'Markup';

const Layer = ({children, kept = false}: {children: ReactNode; kept?: boolean}) => (
  <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-hidden="true"
    style={{position: 'absolute', left: 0, top: 0, willChange: kept ? 'transform' : undefined}}>
    {children}
  </svg>
);
/** A still drawing that stays mounted for the whole render. */
const KeptLayer = memo(({html}: {html: string}) => <Layer kept><Markup html={html} /></Layer>);
KeptLayer.displayName = 'KeptLayer';

/** One dash in this many px, half of it in the second blue. */
export const RUNNER_PERIOD = 48;
const RunnerLine = ({runner, clock, speed}: {runner: Runner; clock: Clock; speed: number}) => {
  // pathLength turns the real length into whole dashes, so its start shows no cut.
  const length = Math.round(runner.length / RUNNER_PERIOD) * RUNNER_PERIOD;
  return (
    <path d={runner.d} fill="none" stroke={runner.color} strokeWidth={runner.width} strokeLinejoin="round" pathLength={length}
      strokeDasharray={`${RUNNER_PERIOD / 2} ${RUNNER_PERIOD / 2}`} strokeDashoffset={-travel(clock, speed, RUNNER_PERIOD).offset} />
  );
};

const Valance = ({awning, clock}: {awning: Awning; clock: Clock}) => (
  <g>
    {awning.scallops.map((html, i) => {
      const {shift, height} = swayAt(clock, i), lean = shift / (awning.bottom - awning.hinge);
      // Sheared and shortened from the hinge line, which never moves.
      return <g key={i} transform={`matrix(1 0 ${lean} ${height} ${-lean * awning.hinge} ${awning.hinge * (1 - height)})`}><Markup html={html} /></g>;
    })}
    <path d={`M${awning.x0} ${awning.hinge}H${awning.x1}`} fill="none" stroke={BLUE} strokeWidth={awning.contour * 1.4} strokeLinecap="round" />
  </g>
);

const SealMark = ({seal, angle}: {seal: Seal; angle: number}) => (
  <g transform={`translate(${seal.x} ${seal.y})`}>
    {seal.shadow ? <g transform={`translate(10 10) rotate(${seal.tilt + angle})`}><Markup html={seal.shadow} /></g> : null}
    <g transform={`rotate(${seal.tilt + angle})`}><Markup html={seal.burst} /></g>
    <g transform={`rotate(${seal.tilt})`}><Markup html={seal.icon} /></g>
  </g>
);

const Paper = ({receipt, clock, props}: {receipt: Receipt; clock: Clock; props: CornerStoreDraftProps}) => {
  const {nudge, out} = paperAt(clock, props.paper);
  // At rest the paper is where the board has it. Out of a slot below, a nudge starts NUDGE_PX lower and rises to the rest.
  const at = receipt.sign === 1 ? nudge : props.paper === 'nudge' ? NUDGE_PX - nudge : 0;
  const y = at - receipt.sign * receipt.hidden * (1 - out);
  const rolling = props.paper === 'scroll';
  const roll = rolling ? receipt.sign * travel(clock, props.printSpeed, receipt.printPeriod).offset : 0;
  const [dash, gap] = receipt.ruleDash;
  const move = `translate(0 ${y})`;
  if (out === 0) return <Markup html={receipt.lip} />;
  return (
    <g>
      <clipPath id="cs-slot"><path d={receipt.slot} /></clipPath>
      <clipPath id="cs-shadow-slot"><path d={receipt.shadowSlot} /></clipPath>
      <clipPath id="cs-paper"><path d={receipt.paper} /></clipPath>
      <clipPath id="cs-paper-now"><path d={receipt.paper} transform={move} /></clipPath>
      <clipPath id="cs-print"><path d={receipt.printWindow} /></clipPath>
      <g clipPath="url(#cs-shadow-slot)"><g transform={move}><path d={receipt.paper} fill={YELLOW_DARK} transform={receipt.shadow} /></g></g>
      <g clipPath="url(#cs-slot)">
        <g transform={move}>
          <path d={receipt.paper} fill={CREAM} />
          <g clipPath="url(#cs-paper)">
            <Markup html={receipt.body} />
            <g transform={`translate(0 ${roll})`}><Markup html={receipt.edge} /></g>
            {rolling
              ? <g clipPath="url(#cs-print)">{[-2, -1, 0, 1, 2].map((copy) => <g key={copy} transform={`translate(0 ${roll + copy * receipt.printPeriod})`}><Markup html={receipt.printColumn} /></g>)}</g>
              : <Markup html={receipt.print} />}
          </g>
          <path d={receipt.rules} fill="none" stroke={BLUE} strokeWidth={receipt.ruleWidth} strokeLinecap="round" strokeDasharray={`${dash} ${gap}`}
            strokeDashoffset={receipt.rulesRun ? -travel(clock, props.lineSpeed, dash + gap).offset : 0} />
        </g>
        <g clipPath="url(#cs-paper-now)"><Markup html={receipt.slotShade} /></g>
        <path d={receipt.contour} fill="none" stroke={BLUE} strokeWidth={receipt.contourWidth} strokeLinejoin="round" transform={move} />
      </g>
      <Markup html={receipt.lip} />
    </g>
  );
};

const Lights = ({lights, clock}: {lights: Art['lights']; clock: Clock}) => (
  <g>
    {lights.map(({x, y, size, shape, on, off, delay}) => {
      const level = blinkAt(clock, delay);
      return shape === 'round'
        ? <g key={x}><circle cx={x} cy={y} r={size} fill={off} stroke={BLUE} strokeWidth={3} /><circle cx={x} cy={y} r={size - 1.5} fill={on} opacity={level} /></g>
        : <g key={x}><rect x={x - size} y={y - size} width={size * 2} height={size * 2} fill="none" stroke={off} strokeWidth={5} strokeLinejoin="round" /><rect x={x - size} y={y - size} width={size * 2} height={size * 2} fill={on} opacity={level} /></g>;
    })}
  </g>
);

/** The piece at a frame, with no Remotion hook: the proof in Node draws frames 0 and N with it. */
export const CornerStoreScene = ({props, frame, durationInFrames}: {props: CornerStoreDraftProps; frame: number; durationInFrames: number}) => {
  const art = artOf(props.piece, props.seed);
  const clock: Clock = {frame, frames: durationInFrames, seconds: props.durationSeconds};
  const valance = art.awning ? <Valance awning={art.awning} clock={clock} /> : null;
  const above = (
    <>
      {art.receipt ? <Paper receipt={art.receipt} clock={clock} props={props} /> : null}
      {art.seal ? <SealMark seal={art.seal} angle={sealAngle(clock, props.seal, art.seal.teeth)} /> : null}
      <Lights lights={art.lights} clock={clock} />
    </>
  );
  if (props.piece === 'waiting') {
    return (
      <>
        <KeptLayer html={art.back} />
        <Layer key={`awning-${frame}`}>{valance}</Layer>
        <KeptLayer html={art.front} />
        <Layer key={`above-${frame}`}>{above}</Layer>
      </>
    );
  }
  const runners = (under: boolean) => art.runners.filter((runner) => runner.under === under).map((runner) => <RunnerLine key={runner.d} runner={runner} clock={clock} speed={props.lineSpeed} />);
  return (
    <Layer key={`piece-${frame}`}>
      <Markup html={art.back} />
      {runners(true)}
      <Markup html={art.middle} />
      {valance}
      <Markup html={art.front} />
      {runners(false)}
      {above}
    </Layer>
  );
};

export const CornerStoreDraft = (props: CornerStoreDraftProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return <Canvas {...props}><CornerStoreScene props={props} frame={frame} durationInFrames={durationInFrames} /></Canvas>;
};
