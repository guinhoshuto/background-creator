import type {ReactNode} from 'react';
import {z} from 'zod';
import {OverlayCanvas} from '../shared/render';
import {bandPath, getLiveFrameScene, LiveFrameFrame} from './LiveFrameLoop';
import {liveFrameLoopSchema, verticalBaseFields} from './schema';

/**
 * Static, unshipped directions: the owner chooses the art before a product theme is built.
 * Original SVG plants; the photographs in docs/themes/floral-vertical.md informed anatomy
 * and palette only. All layers use the engine's window cutout, including stems and shadows.
 */
export const floralDirectionDraftSchema = z.object({
  ...verticalBaseFields(),
  direction: z.enum(['rose-garden', 'botanical', 'daisy-paper'])
    .describe('Static floral direction to compare before building the final vertical theme')
    .default('rose-garden'),
});
type DraftProps = z.infer<typeof floralDirectionDraftSchema>;
type Direction = DraftProps['direction'];

const PALETTES = {
  'rose-garden': {surface: '#F1DCDD', footer: '#D9C1C8', band: '#BA7C8C', line: '#FFF0E8'},
  botanical: {surface: '#F0EDE2', footer: '#D6DDD0', band: '#8EAA93', line: '#FCF9E9'},
  'daisy-paper': {surface: '#DDD4ED', footer: '#C7BDD9', band: '#A497BE', line: '#FFF8DB'},
} as const;

const OutsideWindow = ({holes, prefix, children}: {holes: string[]; prefix: string; children: ReactNode}) =>
  holes.reduceRight<ReactNode>((content, hole, index) => (
    <g>
      <defs>
        <clipPath id={`${prefix}-hole-${index}`} clipPathUnits="userSpaceOnUse">
          <path d={hole} clipRule="evenodd" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${prefix}-hole-${index})`}>{content}</g>
    </g>
  ), children);

/** A leaf grows from (x,y); its vein and the silhouette meet the parent stem at that point. */
const Leaf = ({x, y, angle, length = 64, width = 22, color = '#627E64', vein = '#A7B99A'}: {
  x: number; y: number; angle: number; length?: number; width?: number; color?: string; vein?: string;
}) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d={`M0 0 C${-width} ${-length * 0.22} ${-width * 1.06} ${-length * 0.72} 0 ${-length} C${width * 0.84} ${-length * 0.78} ${width * 1.05} ${-length * 0.34} 0 0Z`} fill={color} />
    <path d={`M0 -2 Q${width * 0.14} ${-length * 0.48} 0 ${-length * 0.86}`} fill="none" stroke={vein} strokeWidth={1.4} />
  </g>
);

const ROSE_PETAL = 'M-9 13 C-30 11 -51 -5 -53 -25 C-61 -40 -52 -62 -36 -66 C-24 -81 -8 -79 1 -68 C17 -79 35 -69 36 -53 C53 -44 46 -21 31 -8 C25 4 10 13 -9 13Z';
const ROSE_INNER = 'M-9 15 C-26 6 -34 -9 -27 -24 C-32 -38 -17 -48 -4 -40 C9 -52 27 -41 24 -27 C41 -14 26 5 9 12Z';

/** Broad scalloped petals overlap in staggered whorls; the curled inner cups close the bloom. */
const Peony = ({x, y, scale = 1, angle = 0, pale = false}: {
  x: number; y: number; scale?: number; angle?: number; pale?: boolean;
}) => {
  const petals = pale ? ['#F5DCD3', '#EBC5C2', '#FFEAE0', '#E4B3B6'] : ['#DFA0AA', '#EFBBC1', '#F4CED0', '#D58F9E'];
  const shade = pale ? '#BD7D88' : '#AC6276';
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
      {[9, 61, 109, 162, 211, 263, 313].map((rotation, index) => (
        <g key={rotation} transform={`rotate(${rotation}) scale(${index % 2 === 0 ? 1 : 0.94} 1)`}>
          <path d={ROSE_PETAL} fill={petals[index % petals.length]} stroke={shade} strokeWidth={1.25} />
          <path d="M-3 5 Q-26 -20 -25 -57 M3 2 Q17 -23 22 -49" fill="none" stroke={shade} strokeWidth={1.3} opacity={0.36} />
          <path d="M-35 -64 Q-20 -75 -10 -67" fill="none" stroke="#FFF0E7" strokeWidth={3} opacity={0.72} />
        </g>
      ))}
      {[28, 98, 172, 244, 314].map((rotation, index) => (
        <g key={rotation} transform={`rotate(${rotation})`}>
          <path d={ROSE_INNER} fill={petals[(index + 2) % petals.length]} stroke={shade} strokeWidth={1.4} />
          <path d="M-15 -30 Q-8 -36 1 -29" fill="none" stroke="#FFE9E1" strokeWidth={2.4} />
        </g>
      ))}
      <path d="M-20 6 C-30 -12 -10 -24 6 -17 C19 -23 29 -6 17 8 C9 23 -12 21 -20 6Z" fill={shade} />
      <path d="M-19 -3 Q-5 -19 12 -10 Q-1 -6 -2 8 Q-12 11 -19 -3Z" fill="#F4BDC1" />
      <path d="M-3 8 Q11 13 17 0 Q5 -5 -3 8Z" fill="#E29AA8" />
      <path d="M-8 -4 Q2 -10 9 -4" fill="none" stroke="#FFE1D7" strokeWidth={2} />
    </g>
  );
};

const RoseGarden = () => (
  <g>
    {/* Shoulder bouquets: branching stems end beneath the flower centers, never in midair. */}
    <g fill="none" stroke="#688267" strokeWidth={4} strokeLinecap="round">
      <path d="M54 892 Q62 844 60 798 Q62 766 60 736 Q54 693 53 650 Q52 602 57 566 Q62 513 75 465 Q87 423 90 386" />
      <path d="M75 465 Q93 408 127 383 Q165 347 206 315" />
      <path d="M1012 767 Q1008 744 1007 721 Q1007 674 1015 630 Q1024 590 1022 558 Q1029 475 1000 408 Q982 365 966 333" />
      <path d="M1022 558 Q1043 514 1015 479" />
      <path d="M1024 1484 L1024 1460 Q1024 1435 1021 1417 L1020 1392 Q1017 1358 1006 1330" />
      <path d="M1021 1417 Q978 1421 953 1401" />
    </g>
    <Leaf x={60} y={798} angle={-35} length={62} width={19} />
    <Leaf x={60} y={736} angle={29} length={61} width={20} color="#8D9F7E" />
    <Leaf x={53} y={650} angle={-31} length={75} width={20} />
    <Leaf x={57} y={566} angle={32} length={60} width={21} color="#8D9F7E" />
    <Leaf x={75} y={465} angle={-50} length={65} width={23} />
    <Leaf x={127} y={383} angle={31} length={65} width={21} />
    <Leaf x={1000} y={408} angle={-38} length={61} width={24} />
    <Leaf x={1022} y={558} angle={42} length={66} width={22} />
    <Leaf x={1015} y={630} angle={-33} length={60} width={19} color="#8D9F7E" />
    <Leaf x={1007} y={721} angle={34} length={54} width={16} />
    <Leaf x={1024} y={1460} angle={33} length={62} width={20} />
    <Leaf x={1020} y={1392} angle={-38} length={61} width={21} />
    <Peony x={90} y={386} scale={0.96} angle={-15} />
    <Peony x={206} y={315} scale={0.43} angle={26} pale />
    <Peony x={966} y={333} scale={1.02} angle={24} pale />
    <Peony x={1015} y={479} scale={0.5} angle={-28} />
    <Peony x={1006} y={1330} scale={0.65} angle={-12} />
    <Peony x={953} y={1401} scale={0.34} pale />
  </g>
);

const COSMOS_PETAL = 'M-5 8 C-16 -3 -31 -23 -26 -43 L-20 -46 L-18 -53 L-10 -50 L-5 -56 L2 -51 L8 -54 C25 -41 18 -14 5 7Z';
const Cosmos = ({x, y, scale = 1, angle = 0}: {x: number; y: number; scale?: number; angle?: number}) => (
  <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    {[0, 46, 89, 135, 183, 228, 273, 318].map((rotation, index) => (
      <g key={rotation} transform={`rotate(${rotation})`}>
        <path d={COSMOS_PETAL} fill={index % 3 === 0 ? '#E7E5D4' : '#FFFCED'} stroke="#98A58B" strokeWidth={1.1} />
        <path d="M-1 -6 Q-6 -24 -7 -42 M3 -5 Q10 -23 8 -39" fill="none" stroke="#BBC1A5" strokeWidth={0.9} />
      </g>
    ))}
    <path d="M-13 -5 Q-8 -17 3 -13 Q16 -12 14 1 Q14 14 0 14 Q-15 14 -13 -5Z" fill="#AF8E42" />
    {[-6, 0, 6].flatMap((xOffset, row) => [-5, 1, 7].map((yOffset, col) => (
      <circle key={`${row}-${col}`} cx={xOffset + (col % 2) * 2} cy={yOffset} r={1.7} fill="#E2C66D" />
    )))}
  </g>
);

const Bud = ({x, y, angle = 0}: {x: number; y: number; angle?: number}) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d="M0 8 C-18 1 -19 -18 -6 -24 C7 -31 22 -18 16 -4 Q12 6 0 8Z" fill="#E9E7D4" stroke="#7B947C" strokeWidth={1.4} />
    <path d="M0 12 Q-14 9 -16 -3 Q-6 1 0 3 Q8 -2 16 -5 Q12 8 0 12Z" fill="#69876E" />
    <path d="M-2 0 Q-8 -10 -4 -21 M5 0 Q12 -11 9 -20" fill="none" stroke="#BEC5AA" strokeWidth={1.3} />
  </g>
);

const Botanical = () => (
  <g>
    {/* An open herbarium composition with long, asymmetric stems and small flower heads. */}
    <g fill="none" stroke="#56745D" strokeWidth={3} strokeLinecap="round">
      <path d="M53 1174 Q58 1144 57 1115 Q62 1074 59 1030 Q56 982 50 943 Q44 899 44 858 Q40 806 47 752 Q54 692 61 645 Q66 596 61 549 Q57 450 106 380" />
      <path d="M61 549 Q71 483 98 440 Q121 388 141 358 Q163 331 190 315" />
      <path d="M44 858 Q16 758 27 680" />
      <path d="M1017 973 Q1005 926 1008 882 Q1008 821 1016 767 Q1027 702 1024 644 Q1029 592 1025 541 Q1021 495 1018 453 Q1011 410 984 365" />
      <path d="M1018 453 Q1033 344 961 281" />
      <path d="M1007 1454 Q1014 1427 1017 1399 Q1024 1355 1020 1318 Q1018 1270 1011 1227 Q1007 1197 1000 1170" />
    </g>
    <Leaf x={57} y={1115} angle={-28} length={74} width={16} color="#719276" />
    <Leaf x={59} y={1030} angle={30} length={69} width={17} color="#8CA58A" />
    <Leaf x={50} y={943} angle={-29} length={85} width={18} color="#607F66" />
    <Leaf x={44} y={858} angle={31} length={76} width={19} color="#96AB90" />
    <Leaf x={47} y={752} angle={25} length={76} width={19} color="#719276" />
    <Leaf x={61} y={645} angle={-36} length={73} width={21} color="#8CA58A" />
    <Leaf x={61} y={549} angle={28} length={77} width={17} color="#607F66" />
    <Leaf x={98} y={440} angle={-46} length={65} width={18} color="#96AB90" />
    <Leaf x={141} y={358} angle={4} length={42} width={12} color="#719276" />
    <Leaf x={1008} y={882} angle={-26} length={79} width={17} color="#8CA58A" />
    <Leaf x={1016} y={767} angle={34} length={76} width={19} color="#607F66" />
    <Leaf x={1024} y={644} angle={-25} length={74} width={18} color="#96AB90" />
    <Leaf x={1025} y={541} angle={34} length={78} width={18} color="#719276" />
    <Leaf x={1018} y={453} angle={-25} length={56} width={16} color="#8CA58A" />
    <Leaf x={1017} y={1399} angle={-36} length={80} width={19} color="#8CA58A" />
    <Leaf x={1020} y={1318} angle={31} length={71} width={17} color="#607F66" />
    <Leaf x={1011} y={1227} angle={-32} length={63} width={16} color="#96AB90" />
    <Cosmos x={106} y={380} scale={1.13} angle={-13} />
    <Cosmos x={984} y={365} scale={0.82} angle={22} />
    <Bud x={190} y={315} angle={23} />
    <Bud x={27} y={680} angle={-19} />
    <Bud x={961} y={281} angle={-24} />
    <Bud x={1000} y={1170} angle={-14} />
  </g>
);

const DAISY_PETAL = 'M-9 -14 C-13 -31 -19 -61 -12 -74 Q-7 -84 2 -81 Q16 -84 19 -72 C23 -56 12 -29 9 -14Z';
const Daisy = ({x, y, scale = 1, angle = 0}: {x: number; y: number; scale?: number; angle?: number}) => (
  <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    {[0, 29, 60, 90, 119, 151, 180, 209, 241, 270, 300, 330].map((rotation, index) => (
      <g key={rotation} transform={`rotate(${rotation})`}>
        <path d={DAISY_PETAL} transform="translate(2 3)" fill="#AC9CB6" />
        <path d={DAISY_PETAL} fill={index % 3 === 0 ? '#F2E8CD' : '#FFF8E0'} stroke="#DCD3B9" strokeWidth={1.2} />
        <path d="M1 -25 Q-2 -49 1 -65" fill="none" stroke="#E6DCC4" strokeWidth={1.6} />
      </g>
    ))}
    <path d="M-27 4 C-31 -14 -17 -28 1 -27 C18 -28 29 -13 27 5 C28 24 11 31 -7 28 C-19 28 -29 18 -27 4Z" fill="#AD8740" transform="translate(2 3)" />
    <path d="M-27 4 C-31 -14 -17 -28 1 -27 C18 -28 29 -13 27 5 C28 24 11 31 -7 28 C-19 28 -29 18 -27 4Z" fill="#D8AB42" />
    <path d="M-21 -4 Q-17 -24 3 -21 Q20 -19 22 -3 Q1 -14 -21 -4Z" fill="#E7BF59" />
    {[[-13, -8], [0, -13], [13, -7], [-17, 5], [-4, 1], [9, 7], [-9, 15], [6, 19], [18, 4]].map(([cx, cy], index) => (
      <circle key={index} cx={cx} cy={cy} r={2.2} fill="#9C7C3E" opacity={0.64} />
    ))}
  </g>
);

const DaisyPaper = () => (
  <g>
    <g fill="none" stroke="#758F6A" strokeWidth={6} strokeLinecap="round">
      <path d="M49 656 Q42 619 47 581 Q50 518 67 460 Q82 418 99 377" />
      <path d="M1016 702 Q1020 676 1019 649 Q1031 598 1021 549 Q1013 500 1003 455 Q959 374 951 297" />
      <path d="M1021 549 Q1020 523 1004 499" />
      <path d="M57 1013 Q49 982 50 954 Q45 899 59 855" />
      <path d="M1026 1518 Q1025 1498 1020 1479 Q1012 1431 993 1390" />
    </g>
    <Leaf x={47} y={581} angle={34} length={82} width={27} color="#8DA27A" vein="#D2D6B0" />
    <Leaf x={67} y={460} angle={-38} length={58} width={26} color="#758F6A" vein="#D2D6B0" />
    <Leaf x={1019} y={649} angle={-30} length={77} width={26} color="#8DA27A" vein="#D2D6B0" />
    <Leaf x={1003} y={455} angle={40} length={72} width={27} color="#758F6A" vein="#D2D6B0" />
    <Leaf x={50} y={954} angle={31} length={63} width={24} color="#8DA27A" vein="#D2D6B0" />
    <Leaf x={1020} y={1479} angle={-31} length={65} width={27} color="#758F6A" vein="#D2D6B0" />
    <Daisy x={99} y={377} scale={0.94} angle={-9} />
    <Daisy x={951} y={297} scale={0.82} angle={13} />
    <Daisy x={1004} y={499} scale={0.51} angle={-15} />
    <Daisy x={59} y={855} scale={0.48} angle={18} />
    <Daisy x={993} y={1390} scale={0.75} angle={-7} />
  </g>
);

const MOTIFS: Record<Direction, typeof RoseGarden> = {
  'rose-garden': RoseGarden,
  botanical: Botanical,
  'daisy-paper': DaisyPaper,
};

export const FloralDirectionDraft = (props: DraftProps) => {
  const palette = PALETTES[props.direction];
  const prefix = `floral-${props.direction}`;
  const frameProps = liveFrameLoopSchema.parse({
    ...props, layout: 'single-stadium', chatMode: 'open', fillColors: [palette.footer], ring: false,
  });
  const scene = getLiveFrameScene(frameProps, 0, 480);
  const Motifs = MOTIFS[props.direction];
  return (
    <>
      <LiveFrameFrame props={frameProps} frame={0} durationInFrames={480} />
      <OverlayCanvas props={props} width={1080} height={1920} idPrefix={prefix}>
        <defs>
          <linearGradient id={`${prefix}-surface`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={palette.surface} />
            <stop offset="0.56" stopColor={palette.surface} />
            <stop offset="0.85" stopColor={palette.footer} />
            <stop offset="1" stopColor={palette.footer} />
          </linearGradient>
          <linearGradient id={`${prefix}-ring`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={palette.band} />
            <stop offset="0.68" stopColor={palette.band} />
            <stop offset="0.85" stopColor={palette.footer} />
            <stop offset="1" stopColor={palette.footer} />
          </linearGradient>
          <linearGradient id={`${prefix}-line`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={palette.line} />
            <stop offset="0.65" stopColor={palette.line} />
            <stop offset="0.9" stopColor={palette.footer} />
          </linearGradient>
        </defs>
        <OutsideWindow holes={scene.holes} prefix={prefix}>
          <rect width={1080} height={1920} fill={`url(#${prefix}-surface)`} />
          {/* The lower ring softens into the quiet comments field; no motifs cross x < 780 there. */}
          {scene.windows.map((window) => (
            <g key={window.id}>
              <path d={bandPath(window, 0, 11)} fill={`url(#${prefix}-ring)`} fillRule="evenodd" />
              <path d={bandPath(window, 0, 3)} fill={`url(#${prefix}-line)`} fillRule="evenodd" />
              <path d={bandPath(window, 8, 10)} fill={`url(#${prefix}-line)`} fillRule="evenodd" opacity={0.55} />
            </g>
          ))}
          <Motifs />
        </OutsideWindow>
      </OverlayCanvas>
    </>
  );
};

export const floralDirectionDraftCatalogEntry = {
  id: 'FloralDirectionDraft',
  kind: 'vertical',
  component: FloralDirectionDraft,
  schema: floralDirectionDraftSchema,
  defaultProps: floralDirectionDraftSchema.parse({}),
  qaOnly: true,
} as const;
