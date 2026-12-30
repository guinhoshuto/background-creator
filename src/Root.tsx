import {Composition, Folder} from 'remotion';
import {backgroundCatalog, getAsset, getLayoutOf, overlayCatalog} from './catalog';
import {kindPolicies} from './kinds';
import {getBoxCanvas} from './overlays/shared/box';
import {getCompositionMetadata, getExportPreset, type BaseBackgroundProps} from './settings';
import {assetFileStem} from './sizes';
import {STICKER_CANVAS} from './overlays/stickers/StickerLoop';
import {VERTICAL_CANVAS} from './overlays/vertical/zones';

const gradient = backgroundCatalog.GradientLoop;
const particles = backgroundCatalog.ParticleLoop;
const geometry = backgroundCatalog.GeometricLoop;
const halloween = backgroundCatalog.HalloweenLoop;
const hauntedMansion = backgroundCatalog.HauntedMansionLoop;
const hauntedInterior = backgroundCatalog.HauntedInteriorLoop;
const kawaii = backgroundCatalog.KawaiiLoop;
const cobweb = backgroundCatalog.CobwebLoop;
const christmas = backgroundCatalog.ChristmasLoop;
const sunburst = backgroundCatalog.SunburstLoop;
const stickerStage = backgroundCatalog.StickerStageLoop;
const doodleMaze = backgroundCatalog.DoodleMazeLoop;
const penPalCrowd = backgroundCatalog.PenPalCrowdLoop;
const penPalMap = backgroundCatalog.PenPalMapLoop;
const vaporwave = backgroundCatalog.VaporwaveLoop;
const dotGrid = backgroundCatalog.DotGridLoop;
const checkerboard = backgroundCatalog.CheckerboardLoop;
const terminalGrid = backgroundCatalog.TerminalGridLoop;
const webgl = backgroundCatalog.WebGLLoop;
const tokyo = backgroundCatalog.TokyoFutureLoop;
const wildfire = backgroundCatalog.WildfireSmokeLoop;
const wutheringWaves = backgroundCatalog.WutheringWavesLoop;
const watercolor = backgroundCatalog.WatercolorLoop;
const galaxy = backgroundCatalog.GalaxyLoop;
const cornerStore = backgroundCatalog.CornerStoreLoop;
const groove = backgroundCatalog.GrooveLoop;
const tapeClub = backgroundCatalog.TapeClubLoop;
const sundayGroove = backgroundCatalog.SundayGrooveLoop;
const cutPasteZine = backgroundCatalog.CutPasteZineLoop;
const sunSurvey = backgroundCatalog.SunSurveyLoop;
const lateSignal = backgroundCatalog.LateSignalLoop;
const chat = overlayCatalog.ChatLoop;
const block = overlayCatalog.BlockLoop;
const border = overlayCatalog.BorderLoop;
const stampFrame = overlayCatalog.StampFrameLoop;
const airmail = overlayCatalog.AirmailLoop;
const parcelTag = overlayCatalog.ParcelTagLoop;
const liveFrame = overlayCatalog.LiveFrameLoop;
const prismaticPop = overlayCatalog.PrismaticPopLoop;
const safeZoneGuide = overlayCatalog.SafeZoneGuide;
const liveUiMock = overlayCatalog.LiveUiMock;
const feedUiMock = overlayCatalog.FeedUiMock;
const vertical = {...VERTICAL_CANVAS};
const stickerLoop = overlayCatalog.StickerLoop;
const looseStamp = overlayCatalog.LooseStampLoop;
const stickerCanvas = {...STICKER_CANVAS};
const cornerStoreChat = overlayCatalog.CornerStoreChat;
const cornerStoreBlock = overlayCatalog.CornerStoreBlock;
const cornerStoreFrame = overlayCatalog.CornerStoreFrame;
const cornerStoreSticker = overlayCatalog.CornerStoreSticker;
const sundayGrooveChat = overlayCatalog.SundayGrooveChat;
const sundayGrooveBlock = overlayCatalog.SundayGrooveBlock;
const sundayGrooveFrame = overlayCatalog.SundayGrooveFrame;
const sundayGrooveSticker = overlayCatalog.SundayGrooveSticker;
const tapeClubChat = overlayCatalog.TapeClubChat;
const tapeClubBlock = overlayCatalog.TapeClubBlock;
const tapeClubFrame = overlayCatalog.TapeClubFrame;
const tapeClubSticker = overlayCatalog.TapeClubSticker;
const cutPasteZineChat = overlayCatalog.CutPasteZineChat;
const sunSurveyChat = overlayCatalog.SunSurveyChat;
const cutPasteZineBlock = overlayCatalog.CutPasteZineBlock;
const sunSurveyBlock = overlayCatalog.SunSurveyBlock;
const cutPasteZineFrame = overlayCatalog.CutPasteZineFrame;
const sunSurveyFrame = overlayCatalog.SunSurveyFrame;
const lateSignalChat = overlayCatalog.LateSignalChat;
const lateSignalBlock = overlayCatalog.LateSignalBlock;
const lateSignalFrame = overlayCatalog.LateSignalFrame;

type MetadataProps = Pick<BaseBackgroundProps, 'durationSeconds' | 'outputFormat' | 'transparent'>
  & {width?: number; height?: number; bleed?: number};

/** Studio defaults follow the official exporter: same size, codec, pixel format and file name. */
const metadataFor = <Props extends MetadataProps>(id: string, props: Props) => {
  const asset = getAsset(id);
  const preset = getExportPreset(props);
  // The layout is the single source of truth for the file size, so its sidecar can never disagree.
  // Without one, sized kinds fall back to the box plus the bleed on every side. A kind of fixed size
  // gets the 1920×1080 default here: the vertical and sticker Folders spread their own canvas over the result.
  const canvas = getLayoutOf(asset)?.(props).canvas ?? (props.width === undefined || props.height === undefined
    ? undefined
    : getBoxCanvas({width: props.width, height: props.height, bleed: props.bleed ?? 0}).canvas);
  return {
    ...getCompositionMetadata(props, canvas),
    props,
    // A PNG still has no video codec; the Studio keeps its own default there.
    defaultCodec: preset.codec ?? undefined,
    defaultVideoImageFormat: preset.imageFormat,
    defaultPixelFormat: 'pixelFormat' in preset ? preset.pixelFormat : undefined,
    defaultProResProfile: 'proResProfile' in preset ? preset.proResProfile : undefined,
    // Remotion appends the extension of the chosen codec to this name.
    defaultOutName: assetFileStem({id, kind: asset.kind, props}),
  };
};

export const RemotionRoot = () => (
  <>
    <Folder name={kindPolicies.background.folder}>
      <Composition
        id="TokyoFutureLoop"
        component={tokyo.component}
        schema={tokyo.schema}
        defaultProps={tokyo.defaultProps}
        {...getCompositionMetadata(tokyo.defaultProps)}
        calculateMetadata={({props}: {props: typeof tokyo.defaultProps}) => metadataFor(tokyo.id, tokyo.schema.parse(props))}
      />
      <Composition
        id="WildfireSmokeLoop"
        component={wildfire.component}
        schema={wildfire.schema}
        defaultProps={wildfire.defaultProps}
        {...getCompositionMetadata(wildfire.defaultProps)}
        calculateMetadata={({props}: {props: typeof wildfire.defaultProps}) => metadataFor(wildfire.id, wildfire.schema.parse(props))}
      />
      <Composition
        id="WutheringWavesLoop"
        component={wutheringWaves.component}
        schema={wutheringWaves.schema}
        defaultProps={{
          durationSeconds: 16, seed: 1403, transparent: false, backgroundColor: '#1B3E6D',
          colors: ['#ECDCB6', '#48B9C6', '#DBBE8D'], outputFormat: 'webm',
          atmosphere: 0.8, resonance: 0.7, particleCount: 28, motion: 1, centerShade: 0.08,
        }}
        {...getCompositionMetadata(wutheringWaves.defaultProps)}
        calculateMetadata={({props}: {props: typeof wutheringWaves.defaultProps}) => metadataFor(wutheringWaves.id, wutheringWaves.schema.parse(props))}
      />
      <Composition
        id="WatercolorLoop"
        component={watercolor.component}
        schema={watercolor.schema}
        defaultProps={{
          durationSeconds: 16, seed: 11, transparent: false, backgroundColor: '#F6F0E2',
          colors: ['#6C4BA6', '#D65A8E', '#A2479F', '#B49CE0'], outputFormat: 'webm',
          scene: 'flow', speed: 1, granulation: 0.7, paperTexture: 1, centerCalm: 0.3,
        }}
        {...getCompositionMetadata(watercolor.defaultProps)}
        calculateMetadata={({props}: {props: typeof watercolor.defaultProps}) => metadataFor(watercolor.id, watercolor.schema.parse(props))}
      />
      <Composition
        id="GalaxyLoop"
        component={galaxy.component}
        schema={galaxy.schema}
        defaultProps={{
          durationSeconds: 16, seed: 1, transparent: false, backgroundColor: '#07051C',
          colors: ['#29D3FF', '#3767FF', '#7E3BFF', '#FF4FA8'], outputFormat: 'webm',
          speed: 1, clouds: 0.8, stars: 0.8, twinkle: 0.5, centerCalm: 0.25,
        }}
        {...getCompositionMetadata(galaxy.defaultProps)}
        calculateMetadata={({props}: {props: typeof galaxy.defaultProps}) => metadataFor(galaxy.id, galaxy.schema.parse(props))}
      />
      <Composition
        id="GrooveLoop"
        component={groove.component}
        schema={groove.schema}
        defaultProps={{
          durationSeconds: 12, seed: 1, transparent: false, backgroundColor: '#33170C',
          colors: ['#E2611F', '#FBE6BE', '#1E8C86', '#F1AE2B', '#A93A12'], outputFormat: 'webm',
          shades: ['#B8430F', '#EFC27A', '#13625F', '#D98514', '#7C2509'],
          pattern: 'bands', speed: 1, halftone: 1, grain: 0.5,
        }}
        {...getCompositionMetadata(groove.defaultProps)}
        calculateMetadata={({props}: {props: typeof groove.defaultProps}) => metadataFor(groove.id, groove.schema.parse(props))}
      />
      <Composition
        id="KawaiiLoop"
        component={kawaii.component}
        schema={kawaii.schema}
        defaultProps={{
          durationSeconds: 12, seed: 7, transparent: false, backgroundColor: '#FFF7F4',
          colors: ['#F7C8D8', '#FFE6BC', '#BFE3DC'], outputFormat: 'webm',
          familyCount: 5, familyScale: 1, centerClearance: 0.5, drift: 0.55, sparkleTrail: 2,
        }}
        {...getCompositionMetadata(kawaii.defaultProps)}
        calculateMetadata={({props}: {props: typeof kawaii.defaultProps}) => metadataFor(kawaii.id, kawaii.schema.parse(props))}
      />
      <Composition
        id="HalloweenLoop"
        component={halloween.component}
        schema={halloween.schema}
        defaultProps={{
          durationSeconds: 12, seed: 31, transparent: false, backgroundColor: '#120E20',
          colors: ['#9B85C9', '#F7DCA6', '#ED792D'], outputFormat: 'webm',
          batCount: 7, emberCount: 36, fogIntensity: 0.6, moonScale: 1,
        }}
        {...getCompositionMetadata(halloween.defaultProps)}
        calculateMetadata={({props}: {props: typeof halloween.defaultProps}) => metadataFor(halloween.id, halloween.schema.parse(props))}
      />
      <Composition
        id="HauntedMansionLoop"
        component={hauntedMansion.component}
        schema={hauntedMansion.schema}
        defaultProps={{
          durationSeconds: 16, seed: 81, transparent: false, backgroundColor: '#0E1520',
          colors: ['#688789', '#D6DDC7', '#E8AF62'], outputFormat: 'webm',
          batCount: 4, moteCount: 28, fogIntensity: 0.75, windowIntensity: 0.7, moonScale: 1,
        }}
        {...getCompositionMetadata(hauntedMansion.defaultProps)}
        calculateMetadata={({props}: {props: typeof hauntedMansion.defaultProps}) => metadataFor(hauntedMansion.id, hauntedMansion.schema.parse(props))}
      />
      <Composition
        id="HauntedInteriorLoop"
        component={hauntedInterior.component}
        schema={hauntedInterior.schema}
        defaultProps={{
          durationSeconds: 16, seed: 113, transparent: false, backgroundColor: '#080D10',
          colors: ['#536C68', '#A8BDB0', '#CA8A48'], outputFormat: 'webm',
          dustCount: 36, fogIntensity: 0.55, candleIntensity: 0.8, moonlightIntensity: 0.65,
          hauntingIntensity: 0.45, chandelierSway: 0.6, lightningIntensity: 0.7,
        }}
        {...getCompositionMetadata(hauntedInterior.defaultProps)}
        calculateMetadata={({props}: {props: typeof hauntedInterior.defaultProps}) => metadataFor(hauntedInterior.id, hauntedInterior.schema.parse(props))}
      />
      <Composition
        id="CobwebLoop"
        component={cobweb.component}
        schema={cobweb.schema}
        defaultProps={{"durationSeconds":12,"seed":47,"transparent":false,"backgroundColor":"#6630de","colors":["#c7bae7","#e4c769","#7c1b7d"],"outputFormat":"webm" as const,"webCount":4,"strandCount":12,"moteCount":40,"spiderCount":1,"dewIntensity":0.7,"mistIntensity":0.5}}
        {...getCompositionMetadata(cobweb.defaultProps)}
        calculateMetadata={({props}: {props: typeof cobweb.defaultProps}) => metadataFor(cobweb.id, cobweb.schema.parse(props))}
      />
      <Composition
        id="ChristmasLoop"
        component={christmas.component}
        schema={christmas.schema}
        defaultProps={{
          durationSeconds: 20, seed: 1225, transparent: false, backgroundColor: '#0A1712',
          colors: ['#1E5A43', '#8E1F35', '#D8B25A'], outputFormat: 'webm',
          baubleCount: 10, snowCount: 90, bokehCount: 14, sparkleCount: 24,
          sway: 0.6, lightGlow: 0.75, twinkle: 0.5, centerCalm: 0.7,
        }}
        {...getCompositionMetadata(christmas.defaultProps)}
        calculateMetadata={({props}: {props: typeof christmas.defaultProps}) => metadataFor(christmas.id, christmas.schema.parse(props))}
      />
      <Composition
        id="SunburstLoop"
        component={sunburst.component}
        schema={sunburst.schema}
        defaultProps={{
          durationSeconds: 10, seed: 23, transparent: false, backgroundColor: '#5A0F18',
          colors: ['#9E1A26', '#C42A36'], outputFormat: 'webm' as const,
          rayCount: 20, rayWidth: 0.5, swirl: 0.5, spin: 2, coreFade: 0.7, coreShade: 0.6,
        }}
        {...getCompositionMetadata(sunburst.defaultProps)}
        calculateMetadata={({props}: {props: typeof sunburst.defaultProps}) => metadataFor(sunburst.id, sunburst.schema.parse(props))}
      />
      <Composition
        id="StickerStageLoop"
        component={stickerStage.component}
        schema={stickerStage.schema}
        defaultProps={{"durationSeconds":12,"seed":23,"transparent":false,"backgroundColor":"#F5A09E","colors":["#F74CA9","#EF6AA0","#F5A09E"],"outputFormat":"webm" as const,"stageMid":0.45,"stickerColors":["#F4A66C","#F6E2E4","#E9BA67","#9AC7F2","#EE9DE6"],"accent":false,"accentColor":"#F74CA9","ink":"#4A3A69","rim":4,"backdrop":"stage" as const}}
        {...getCompositionMetadata(stickerStage.defaultProps)}
        calculateMetadata={({props}: {props: typeof stickerStage.defaultProps}) => metadataFor(stickerStage.id, stickerStage.schema.parse(props))}
      />
      <Composition
        id="DoodleMazeLoop"
        component={doodleMaze.component}
        schema={doodleMaze.schema}
        defaultProps={{
          durationSeconds: 12, seed: 1, transparent: false, backgroundColor: '#FFFFFF',
          colors: ['#2234B4', '#F7F01E', '#F48BA9'], outputFormat: 'webm' as const, layer: 'maze' as const,
        }}
        {...getCompositionMetadata(doodleMaze.defaultProps)}
        calculateMetadata={({props}: {props: typeof doodleMaze.defaultProps}) => metadataFor(doodleMaze.id, doodleMaze.schema.parse(props))}
      />
      <Composition
        id="PenPalCrowdLoop"
        component={penPalCrowd.component}
        schema={penPalCrowd.schema}
        defaultProps={{"durationSeconds":12,"transparent":false,"backgroundColor":"#0E3F40","outputFormat":"webm" as const,"thread":true}}
        {...getCompositionMetadata(penPalCrowd.defaultProps)}
        calculateMetadata={({props}: {props: typeof penPalCrowd.defaultProps}) => metadataFor(penPalCrowd.id, penPalCrowd.schema.parse(props))}
      />
      <Composition
        id="PenPalMapLoop"
        component={penPalMap.component}
        schema={penPalMap.schema}
        defaultProps={{"durationSeconds":12,"transparent":false,"backgroundColor":"#0E3F40","outputFormat":"webm" as const,"screen":"starting" as const}}
        {...getCompositionMetadata(penPalMap.defaultProps)}
        calculateMetadata={({props}: {props: typeof penPalMap.defaultProps}) => metadataFor(penPalMap.id, penPalMap.schema.parse(props))}
      />
      <Composition
        id="VaporwaveLoop"
        component={vaporwave.component}
        schema={vaporwave.schema}
        defaultProps={{
          durationSeconds: 16, seed: 88, transparent: false, backgroundColor: '#120C2E',
          colors: ['#FF71CE', '#01CDFE', '#FFFB96', '#B967FF'], outputFormat: 'webm' as const,
          speed: 4, sunPosition: 0.9, neonGlow: 0.7, starCount: 90, shootingStars: 1,
          palmCount: 2, shapeCount: 2, centerShade: 0.6,
        }}
        {...getCompositionMetadata(vaporwave.defaultProps)}
        calculateMetadata={({props}: {props: typeof vaporwave.defaultProps}) => metadataFor(vaporwave.id, vaporwave.schema.parse(props))}
      />
      <Composition
        id="WebGLLoop"
        component={webgl.component}
        schema={webgl.schema}
        defaultProps={{"durationSeconds":16,"seed":7,"transparent":false,"backgroundColor":"#385093","colors":["#ed70cb","#818CF8","#F472B6"],"outputFormat":"webm" as const,"experiment":"mesh" as const,"speed":1,"scale":1,"intensity":1,"centerFade":0.5}}
        {...getCompositionMetadata(webgl.defaultProps)}
        calculateMetadata={({props}: {props: typeof webgl.defaultProps}) => metadataFor(webgl.id, webgl.schema.parse(props))}
      />
      <Composition
        id="DotGridLoop"
        component={dotGrid.component}
        schema={dotGrid.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":false,"backgroundColor":"#10162B","outputFormat":"webm" as const,"direction":"down-right" as const,"layout":"alternating" as const,"dotColor":"#7C8CFF","dotSize":10,"spacing":48,"speed":24}}
        {...getCompositionMetadata(dotGrid.defaultProps)}
        calculateMetadata={({props}: {props: typeof dotGrid.defaultProps}) => metadataFor(dotGrid.id, dotGrid.schema.parse(props))}
      />
      <Composition
        id="CheckerboardLoop"
        component={checkerboard.component}
        schema={checkerboard.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":false,"backgroundColor":"#fc0fad","outputFormat":"mp4" as const,"direction":"up-right" as const,"angle":22,"squareColor":"#222C57","squareSize":80,"speed":40}}
        {...getCompositionMetadata(checkerboard.defaultProps)}
        calculateMetadata={({props}: {props: typeof checkerboard.defaultProps}) => metadataFor(checkerboard.id, checkerboard.schema.parse(props))}
      />
      <Composition
        id="TerminalGridLoop"
        component={terminalGrid.component}
        schema={terminalGrid.schema}
        defaultProps={{"durationSeconds":16,"seed":1,"transparent":false,"backgroundColor":"#9D9885","colors":["#C9C4B0","#B8B3A0","#9D9885"],"outputFormat":"webm" as const,"inkColor":"#45423A","gridSize":26,"gridOpacity":0.11,"scanlines":0.026,"grain":0.05,"vignette":1,"dustCount":60,"glitches":3}}
        {...getCompositionMetadata(terminalGrid.defaultProps)}
        calculateMetadata={({props}: {props: typeof terminalGrid.defaultProps}) => metadataFor(terminalGrid.id, terminalGrid.schema.parse(props))}
      />
      <Composition
        id="GradientLoop"
        component={gradient.component}
        schema={gradient.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":false,"backgroundColor":"#0B0F19","colors":["#73baf3","#818CF8","#F472B6"],"outputFormat":"webm" as const,"scale":1,"intensity":1}}
        {...getCompositionMetadata(gradient.defaultProps)}
        calculateMetadata={({props}: {props: typeof gradient.defaultProps}) => metadataFor(gradient.id, gradient.schema.parse(props))}
      />
      <Composition
        id="ParticleLoop"
        component={particles.component}
        schema={particles.schema}
        defaultProps={{
          durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#0B0F19',
          colors: ['#67E8F9', '#818CF8', '#F472B6'], outputFormat: 'webm', count: 100, size: 3, distribution: 'uniform',
        }}
        {...getCompositionMetadata(particles.defaultProps)}
        calculateMetadata={({props}: {props: typeof particles.defaultProps}) => metadataFor(particles.id, particles.schema.parse(props))}
      />
      <Composition
        id="GeometricLoop"
        component={geometry.component}
        schema={geometry.schema}
        defaultProps={{
          durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#0B0F19',
          colors: ['#67E8F9', '#818CF8', '#F472B6'], outputFormat: 'webm', count: 18, scale: 1,
        }}
        {...getCompositionMetadata(geometry.defaultProps)}
        calculateMetadata={({props}: {props: typeof geometry.defaultProps}) => metadataFor(geometry.id, geometry.schema.parse(props))}
      />
      <Composition
        id="CornerStoreLoop"
        component={cornerStore.component}
        schema={cornerStore.schema}
        defaultProps={{
          durationSeconds: 12, seed: 21, transparent: false, backgroundColor: '#FFC631', outputFormat: 'webm', scene: 'store',
        }}
        {...getCompositionMetadata(cornerStore.defaultProps)}
        calculateMetadata={({props}: {props: typeof cornerStore.defaultProps}) => metadataFor(cornerStore.id, cornerStore.schema.parse(props))}
      />
      <Composition
        id="TapeClubLoop"
        component={tapeClub.component}
        schema={tapeClub.schema}
        defaultProps={{
          durationSeconds: 12, seed: 721, transparent: false, backgroundColor: '#171421', outputFormat: 'webm',
          scene: 'signal',
        }}
        {...getCompositionMetadata(tapeClub.defaultProps)}
        calculateMetadata={({props}: {props: typeof tapeClub.defaultProps}) => metadataFor(tapeClub.id, tapeClub.schema.parse(props))}
      />
      <Composition
        id="SundayGrooveLoop"
        component={sundayGroove.component}
        schema={sundayGroove.schema}
        defaultProps={{
          durationSeconds: 12, seed: 1, transparent: false, backgroundColor: '#33170C', outputFormat: 'webm',
          scene: 'waiting', scheme: 'orange-teal', pattern: 'flowers',
        }}
        {...getCompositionMetadata(sundayGroove.defaultProps)}
        calculateMetadata={({props}: {props: typeof sundayGroove.defaultProps}) => metadataFor(sundayGroove.id, sundayGroove.schema.parse(props))}
      />
      <Composition
        id="CutPasteZineLoop"
        component={cutPasteZine.component}
        schema={cutPasteZine.schema}
        defaultProps={{
          durationSeconds: 8, seed: 1, transparent: false, backgroundColor: '#1F4F43', outputFormat: 'webm', scene: 'table',
        }}
        {...getCompositionMetadata(cutPasteZine.defaultProps)}
        calculateMetadata={({props}: {props: typeof cutPasteZine.defaultProps}) => metadataFor(cutPasteZine.id, cutPasteZine.schema.parse(props))}
      />
      <Composition
        id="SunSurveyLoop"
        component={sunSurvey.component}
        schema={sunSurvey.schema}
        defaultProps={{
          durationSeconds: 12, seed: 1, transparent: false, backgroundColor: '#CBC6B3', outputFormat: 'webm', scene: 'field',
        }}
        {...getCompositionMetadata(sunSurvey.defaultProps)}
        calculateMetadata={({props}: {props: typeof sunSurvey.defaultProps}) => metadataFor(sunSurvey.id, sunSurvey.schema.parse(props))}
      />
      <Composition
        id="LateSignalLoop"
        component={lateSignal.component}
        schema={lateSignal.schema}
        defaultProps={{durationSeconds: 12, seed: 7, transparent: false, backgroundColor: '#171A15', outputFormat: 'webm', scene: 'desk'}}
        {...getCompositionMetadata(lateSignal.defaultProps)}
        calculateMetadata={({props}: {props: typeof lateSignal.defaultProps}) => metadataFor(lateSignal.id, lateSignal.schema.parse(props))}
      />
    </Folder>
    {/* Sized overlays: the Studio size is the layout's canvas (box + 2·bleed), as in the export. */}
    <Folder name={kindPolicies.chat.folder}>
      <Composition
        id="ChatLoop"
        component={chat.component}
        schema={chat.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0620","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"radius":16,"padding":16,"fill":"gradient" as const,"fillColors":["#120A38","#26105C","#0A1C4E"],"fillOpacity":0.9,"fillScale":32,"fillSpeed":16,"fillAngle":60,"fillRise":false,"fillLight":0.05,"strokeMotion":"comets" as const,"strokeColors":["#22D3EE","#E879F9","#A78BFA"],"strokeWidth":3,"dashLength":16,"gapLength":12,"cometSpacing":640,"cometTail":320,"gradientLength":480,"strokeSpeed":160,"strokePulses":1,"strokeCore":0.9,"trackOpacity":0.45,"strokeSides":"all" as const,"strokeMargin":0,"strokeMarginColor":"#FFFFFF","glow":20,"glowPulses":1,"glowStrength":3,"halo":24,"haloColor":"#A855F7","depth":0,"depthColor":"#A855F7","rimLight":0,"headerHeight":48,"headerColor":"#E879F9","headerOpacity":0.1,"headerLineWidth":2,"headerLineOpacity":0.9,"titleButtonSize":0,"titleButtonGap":7,"titleButtonInset":12,"titleButtonColors":["#22D3EE","#E879F9","#A78BFA"],"footerHeight":0,"footerLineWidth":1,"footerLineColor":"#E879F9","footerLineOpacity":0.9,"ornaments":"none" as const,"ornamentColors":["#CFC6E4","#F6EFD8","#E8963C"],"ornamentSize":48,"ornamentScale":1,"ornamentReach":0,"ornamentOpenSides":[],"lightning":0}}
        {...getCompositionMetadata(chat.defaultProps, chat.getLayout(chat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof chat.defaultProps}) => metadataFor(chat.id, chat.schema.parse(props))}
      />
      <Composition
        id="AirmailLoop"
        component={airmail.component}
        schema={airmail.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#0E3F40","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"extras":true,"ornamentOpenSides":[]}}
        {...getCompositionMetadata(airmail.defaultProps, airmail.getLayout(airmail.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof airmail.defaultProps}) => metadataFor(airmail.id, airmail.schema.parse(props))}
      />
      <Composition
        id="CornerStoreChat"
        component={cornerStoreChat.component}
        schema={cornerStoreChat.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#FFC631","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"ornaments":"store" as const,"ornamentOpenSides":[]}}
        {...getCompositionMetadata(cornerStoreChat.defaultProps, cornerStoreChat.getLayout(cornerStoreChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cornerStoreChat.defaultProps}) => metadataFor(cornerStoreChat.id, cornerStoreChat.schema.parse(props))}
      />
      <Composition
        id="SundayGrooveChat"
        component={sundayGrooveChat.component}
        schema={sundayGrooveChat.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#F1AE2B","outputFormat":"webm" as const,"scheme":"orange-teal" as const,"width":400,"height":600,"bleed":32,"guides":false,"ornaments":"groove" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const}}
        {...getCompositionMetadata(sundayGrooveChat.defaultProps, sundayGrooveChat.getLayout(sundayGrooveChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sundayGrooveChat.defaultProps}) => metadataFor(sundayGrooveChat.id, sundayGrooveChat.schema.parse(props))}
      />
      <Composition
        id="TapeClubChat"
        component={tapeClubChat.component}
        schema={tapeClubChat.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171421","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"ornaments":"tape" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const}}
        {...getCompositionMetadata(tapeClubChat.defaultProps, tapeClubChat.getLayout(tapeClubChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof tapeClubChat.defaultProps}) => metadataFor(tapeClubChat.id, tapeClubChat.schema.parse(props))}
      />
      <Composition
        id="CutPasteZineChat"
        component={cutPasteZineChat.component}
        schema={cutPasteZineChat.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#1F4F43","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"copies":4 as const,"ornamentOpenSides":[]}}
        {...getCompositionMetadata(cutPasteZineChat.defaultProps, cutPasteZineChat.getLayout(cutPasteZineChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cutPasteZineChat.defaultProps}) => metadataFor(cutPasteZineChat.id, cutPasteZineChat.schema.parse(props))}
      />
      <Composition
        id="SunSurveyChat"
        component={sunSurveyChat.component}
        schema={sunSurveyChat.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#CBC6B3","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"ornaments":true,"ornamentOpenSides":[]}}
        {...getCompositionMetadata(sunSurveyChat.defaultProps, sunSurveyChat.getLayout(sunSurveyChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sunSurveyChat.defaultProps}) => metadataFor(sunSurveyChat.id, sunSurveyChat.schema.parse(props))}
      />
      <Composition
        id="LateSignalChat"
        component={lateSignalChat.component}
        schema={lateSignalChat.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171A15","outputFormat":"webm" as const,"width":400,"height":600,"bleed":32,"guides":false,"ornaments":"radio" as const,"ornamentOpenSides":[]}}
        {...getCompositionMetadata(lateSignalChat.defaultProps, lateSignalChat.getLayout(lateSignalChat.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof lateSignalChat.defaultProps}) => metadataFor(lateSignalChat.id, lateSignalChat.schema.parse(props))}
      />
    </Folder>
    <Folder name={kindPolicies.block.folder}>
      <Composition
        id="BlockLoop"
        component={block.component}
        schema={block.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"shape":"rectangle" as const,"radius":16,"paddingX":24,"paddingY":16,"fill":"gradient" as const,"fillColors":["#120A38","#26105C","#0A1C4E"],"fillOpacity":0.9,"fillScale":32,"fillSpeed":16,"fillAngle":60,"fillRise":false,"fillLight":0.05,"strokeMotion":"comets" as const,"strokeColors":["#22D3EE","#E879F9"],"strokeWidth":4,"dashLength":16,"gapLength":12,"cometSpacing":640,"cometTail":320,"gradientLength":480,"strokeSpeed":160,"strokePulses":1,"strokeCore":0.9,"trackOpacity":0.45,"strokeSides":"all" as const,"strokeMargin":0,"strokeMarginColor":"#FFFFFF","glow":20,"glowPulses":2,"glowStrength":3,"halo":20,"haloColor":"#A855F7","depth":0,"depthColor":"#A855F7","rimLight":0,"accent":"none" as const,"accentColor":"#E879F9","accentSize":6,"accentSheen":0,"accentLineWidth":0,"titleButtonSize":0,"titleButtonGap":7,"titleButtonInset":12,"titleButtonColors":["#22D3EE","#E879F9","#A78BFA"],"ornaments":"none" as const,"ornamentColors":["#CFC6E4","#F6EFD8","#E8963C"],"ornamentSize":48,"ornamentScale":1,"ornamentReach":0,"ornamentOpenSides":[],"lightning":0,"alert":false}}
        {...getCompositionMetadata(block.defaultProps, block.getLayout(block.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof block.defaultProps}) => metadataFor(block.id, block.schema.parse(props))}
      />
      <Composition
        id="ParcelTagLoop"
        component={parcelTag.component}
        schema={parcelTag.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#0E3F40","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"shape":"rectangle" as const,"tone":"paper" as const,"postmark":"heart" as const,"thread":true,"alert":false,"ornamentOpenSides":[],"glow":0,"halo":0,"depth":0}}
        {...getCompositionMetadata(parcelTag.defaultProps, parcelTag.getLayout(parcelTag.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof parcelTag.defaultProps}) => metadataFor(parcelTag.id, parcelTag.schema.parse(props))}
      />
      <Composition
        id="CornerStoreBlock"
        component={cornerStoreBlock.component}
        schema={cornerStoreBlock.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#FFC631","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"ornaments":"store" as const,"ornamentOpenSides":[],"shape":"rectangle" as const,"glow":0 as const,"halo":0 as const,"depth":0 as const,"tone":"auto" as const,"alert":false}}
        {...getCompositionMetadata(cornerStoreBlock.defaultProps, cornerStoreBlock.getLayout(cornerStoreBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cornerStoreBlock.defaultProps}) => metadataFor(cornerStoreBlock.id, cornerStoreBlock.schema.parse(props))}
      />
      <Composition
        id="SundayGrooveBlock"
        component={sundayGrooveBlock.component}
        schema={sundayGrooveBlock.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#F1AE2B","outputFormat":"webm" as const,"scheme":"orange-teal" as const,"width":640,"height":360,"bleed":32,"guides":false,"ornaments":"groove" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const,"shape":"rectangle" as const,"tone":"auto" as const,"alert":false}}
        {...getCompositionMetadata(sundayGrooveBlock.defaultProps, sundayGrooveBlock.getLayout(sundayGrooveBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sundayGrooveBlock.defaultProps}) => metadataFor(sundayGrooveBlock.id, sundayGrooveBlock.schema.parse(props))}
      />
      <Composition
        id="TapeClubBlock"
        component={tapeClubBlock.component}
        schema={tapeClubBlock.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171421","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"ornaments":"tape" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const,"shape":"rectangle" as const,"tone":"pink" as const,"alert":false}}
        {...getCompositionMetadata(tapeClubBlock.defaultProps, tapeClubBlock.getLayout(tapeClubBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof tapeClubBlock.defaultProps}) => metadataFor(tapeClubBlock.id, tapeClubBlock.schema.parse(props))}
      />
      <Composition
        id="CutPasteZineBlock"
        component={cutPasteZineBlock.component}
        schema={cutPasteZineBlock.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#1F4F43","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"copies":4 as const,"ornamentOpenSides":[],"shape":"rectangle" as const,"glow":0 as const,"halo":0 as const,"depth":0 as const,"build":"auto" as const,"alert":"none" as const}}
        {...getCompositionMetadata(cutPasteZineBlock.defaultProps, cutPasteZineBlock.getLayout(cutPasteZineBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cutPasteZineBlock.defaultProps}) => metadataFor(cutPasteZineBlock.id, cutPasteZineBlock.schema.parse(props))}
      />
      <Composition
        id="SunSurveyBlock"
        component={sunSurveyBlock.component}
        schema={sunSurveyBlock.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#CBC6B3","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"ornaments":true,"ornamentOpenSides":[],"shape":"rectangle" as const,"glow":0 as const,"halo":0 as const,"depth":0 as const}}
        {...getCompositionMetadata(sunSurveyBlock.defaultProps, sunSurveyBlock.getLayout(sunSurveyBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sunSurveyBlock.defaultProps}) => metadataFor(sunSurveyBlock.id, sunSurveyBlock.schema.parse(props))}
      />
      <Composition
        id="LateSignalBlock"
        component={lateSignalBlock.component}
        schema={lateSignalBlock.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171A15","outputFormat":"webm" as const,"width":640,"height":360,"bleed":32,"guides":false,"ornaments":"radio" as const,"ornamentOpenSides":[],"shape":"rectangle" as const,"glow":0 as const,"halo":0 as const,"depth":0 as const}}
        {...getCompositionMetadata(lateSignalBlock.defaultProps, lateSignalBlock.getLayout(lateSignalBlock.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof lateSignalBlock.defaultProps}) => metadataFor(lateSignalBlock.id, lateSignalBlock.schema.parse(props))}
      />
    </Folder>
    <Folder name={kindPolicies.border.folder}>
      <Composition
        id="BorderLoop"
        component={border.component}
        schema={border.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0620","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"fit":"window" as const,"shape":"rectangle" as const,"mask":false,"radius":16,"thickness":10,"fill":"solid" as const,"fillColors":["#120A38"],"fillOpacity":0.9,"fillScale":12,"fillSpeed":24,"fillAngle":45,"fillRise":false,"fillLight":0,"strokeMotion":"comets" as const,"strokeColors":["#22D3EE","#E879F9","#A78BFA"],"strokeWidth":4,"dashLength":18,"gapLength":12,"cometSpacing":640,"cometTail":320,"gradientLength":480,"strokeSpeed":160,"strokePulses":1,"strokeCore":0.9,"trackOpacity":0.45,"glow":16,"glowPulses":0,"glowStrength":2.6,"halo":0,"haloColor":"#A78BFA","depth":0,"depthColor":"#A855F7","rimLight":0,"lines":2,"lineGap":4,"outerLineWidth":2,"corners":"brackets" as const,"cornerSize":28,"cornerGap":6,"gemSize":14,"cornerPulses":1,"titleBarHeight":0,"titleBarColor":"#E879F9","titleBarLineWidth":2,"titleButtonSize":0,"titleButtonGap":7,"titleButtonInset":12,"titleButtonColors":["#22D3EE","#E879F9","#A78BFA"],"ornaments":"none" as const,"ornamentColors":["#CFC6E4","#F6EFD8","#E8963C"],"ornamentSize":48,"ornamentScale":1,"ornamentReach":0,"ornamentOpenSides":[],"lightning":0}}
        {...getCompositionMetadata(border.defaultProps, border.getLayout(border.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof border.defaultProps}) => metadataFor(border.id, border.schema.parse(props))}
      />
      <Composition
        id="StampFrameLoop"
        component={stampFrame.component}
        schema={stampFrame.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#0E3F40","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"fit":"window" as const,"shape":"rectangle" as const,"accentColor":"#F2674A","ornamentOpenSides":[]}}
        {...getCompositionMetadata(stampFrame.defaultProps, stampFrame.getLayout(stampFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof stampFrame.defaultProps}) => metadataFor(stampFrame.id, stampFrame.schema.parse(props))}
      />
      <Composition
        id="CornerStoreFrame"
        component={cornerStoreFrame.component}
        schema={cornerStoreFrame.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#FFC631","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"ornaments":"store" as const,"ornamentOpenSides":[],"fit":"window" as const,"shape":"rectangle" as const,"look":"store" as const,"mask":false,"radius":8}}
        {...getCompositionMetadata(cornerStoreFrame.defaultProps, cornerStoreFrame.getLayout(cornerStoreFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cornerStoreFrame.defaultProps}) => metadataFor(cornerStoreFrame.id, cornerStoreFrame.schema.parse(props))}
      />
      <Composition
        id="SundayGrooveFrame"
        component={sundayGrooveFrame.component}
        schema={sundayGrooveFrame.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#F1AE2B","outputFormat":"webm" as const,"scheme":"orange-teal" as const,"width":640,"height":360,"bleed":48,"guides":false,"ornaments":"groove" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const,"fit":"window" as const,"shape":"rectangle" as const,"mask":false,"radius":30}}
        {...getCompositionMetadata(sundayGrooveFrame.defaultProps, sundayGrooveFrame.getLayout(sundayGrooveFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sundayGrooveFrame.defaultProps}) => metadataFor(sundayGrooveFrame.id, sundayGrooveFrame.schema.parse(props))}
      />
      <Composition
        id="TapeClubFrame"
        component={tapeClubFrame.component}
        schema={tapeClubFrame.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171421","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"ornaments":"tape" as const,"ornamentOpenSides":[],"glow":0 as const,"halo":0 as const,"depth":0 as const,"fit":"window" as const,"shape":"rectangle" as const,"mask":false,"radius":0}}
        {...getCompositionMetadata(tapeClubFrame.defaultProps, tapeClubFrame.getLayout(tapeClubFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof tapeClubFrame.defaultProps}) => metadataFor(tapeClubFrame.id, tapeClubFrame.schema.parse(props))}
      />
      <Composition
        id="CutPasteZineFrame"
        component={cutPasteZineFrame.component}
        schema={cutPasteZineFrame.schema}
        defaultProps={{"durationSeconds":8,"transparent":true,"backgroundColor":"#1F4F43","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"copies":4 as const,"ornamentOpenSides":[],"fit":"window" as const,"shape":"rectangle" as const,"mask":false,"radius":0}}
        {...getCompositionMetadata(cutPasteZineFrame.defaultProps, cutPasteZineFrame.getLayout(cutPasteZineFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof cutPasteZineFrame.defaultProps}) => metadataFor(cutPasteZineFrame.id, cutPasteZineFrame.schema.parse(props))}
      />
      <Composition
        id="SunSurveyFrame"
        component={sunSurveyFrame.component}
        schema={sunSurveyFrame.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#CBC6B3","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"ornaments":true,"ornamentOpenSides":[],"fit":"window" as const,"shape":"rectangle" as const,"mask":false,"radius":0}}
        {...getCompositionMetadata(sunSurveyFrame.defaultProps, sunSurveyFrame.getLayout(sunSurveyFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof sunSurveyFrame.defaultProps}) => metadataFor(sunSurveyFrame.id, sunSurveyFrame.schema.parse(props))}
      />
      <Composition
        id="LateSignalFrame"
        component={lateSignalFrame.component}
        schema={lateSignalFrame.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171A15","outputFormat":"webm" as const,"width":640,"height":360,"bleed":48,"guides":false,"ornaments":"radio" as const,"ornamentOpenSides":[],"fit":"window" as const,"shape":"rectangle" as const,"radius":0,"mask":false}}
        {...getCompositionMetadata(lateSignalFrame.defaultProps, lateSignalFrame.getLayout(lateSignalFrame.defaultProps).canvas)}
        calculateMetadata={({props}: {props: typeof lateSignalFrame.defaultProps}) => metadataFor(lateSignalFrame.id, lateSignalFrame.schema.parse(props))}
      />
    </Folder>
    {/* Vertical overlays: the kind's fixed 1080×1920 screen, passed explicitly (the default is 1920×1080). */}
    <Folder name={kindPolicies.vertical.folder}>
      <Composition
        id="LiveFrameLoop"
        component={liveFrame.component}
        schema={liveFrame.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"layout":"three-blocks" as const,"chatMode":"open" as const,"fill":"solid" as const,"fillColors":["#3A3548"],"fillOpacity":1,"fillScale":32,"fillSpeed":16,"fillAngle":45,"fillRise":false,"fillLight":0,"ring":true,"ringColor":"#E9E2EC","ringLineColor":"#FFFFFF","panelColor":"#2A2438","panelOpacity":1}}
        {...getCompositionMetadata(liveFrame.defaultProps, vertical)}
        calculateMetadata={({props}: {props: typeof liveFrame.defaultProps}) => ({...metadataFor(liveFrame.id, liveFrame.schema.parse(props)), ...vertical})}
      />
      <Composition
        id="PrismaticPopLoop"
        component={prismaticPop.component}
        schema={prismaticPop.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"look":"electric-candy" as const,"layout":"three-blocks" as const,"chatMode":"open" as const,"ornaments":true}}
        {...getCompositionMetadata(prismaticPop.defaultProps, vertical)}
        calculateMetadata={({props}: {props: typeof prismaticPop.defaultProps}) => ({...metadataFor(prismaticPop.id, prismaticPop.schema.parse(props)), ...vertical})}
      />
      <Composition
        id="SafeZoneGuide"
        component={safeZoneGuide.component}
        schema={safeZoneGuide.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"layout":"three-blocks" as const,"chatMode":"open" as const,"view":"live" as const}}
        {...getCompositionMetadata(safeZoneGuide.defaultProps, vertical)}
        calculateMetadata={({props}: {props: typeof safeZoneGuide.defaultProps}) => ({...metadataFor(safeZoneGuide.id, safeZoneGuide.schema.parse(props)), ...vertical})}
      />
      <Composition
        id="LiveUiMock"
        component={liveUiMock.component}
        schema={liveUiMock.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"comments":6}}
        {...getCompositionMetadata(liveUiMock.defaultProps, vertical)}
        calculateMetadata={({props}: {props: typeof liveUiMock.defaultProps}) => ({...metadataFor(liveUiMock.id, liveUiMock.schema.parse(props)), ...vertical})}
      />
      <Composition
        id="FeedUiMock"
        component={feedUiMock.component}
        schema={feedUiMock.schema}
        defaultProps={{"durationSeconds":8,"seed":1,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"captionLines":2}}
        {...getCompositionMetadata(feedUiMock.defaultProps, vertical)}
        calculateMetadata={({props}: {props: typeof feedUiMock.defaultProps}) => ({...metadataFor(feedUiMock.id, feedUiMock.schema.parse(props)), ...vertical})}
      />
    </Folder>
    {/* Loose stickers: the kind's fixed 304×304 square, passed explicitly like the vertical canvas. */}
    <Folder name={kindPolicies.sticker.folder}>
      <Composition
        id="StickerLoop"
        component={stickerLoop.component}
        schema={stickerLoop.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"motif":"star" as const,"fill":"#F4A66C","ink":"#4A3A69","rimColor":"#F6E2E4","rim":4,"peel":false}}
        {...getCompositionMetadata(stickerLoop.defaultProps, stickerCanvas)}
        calculateMetadata={({props}: {props: typeof stickerLoop.defaultProps}) => ({...metadataFor(stickerLoop.id, stickerLoop.schema.parse(props)), ...stickerCanvas})}
      />
      <Composition
        id="LooseStampLoop"
        component={looseStamp.component}
        schema={looseStamp.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#0B0F19","outputFormat":"webm" as const,"stamp":"light" as const}}
        {...getCompositionMetadata(looseStamp.defaultProps, stickerCanvas)}
        calculateMetadata={({props}: {props: typeof looseStamp.defaultProps}) => ({...metadataFor(looseStamp.id, looseStamp.schema.parse(props)), ...stickerCanvas})}
      />
      <Composition
        id="CornerStoreSticker"
        component={cornerStoreSticker.component}
        schema={cornerStoreSticker.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#FFC631","outputFormat":"webm" as const,"product":"can" as const}}
        {...getCompositionMetadata(cornerStoreSticker.defaultProps, stickerCanvas)}
        calculateMetadata={({props}: {props: typeof cornerStoreSticker.defaultProps}) => ({...metadataFor(cornerStoreSticker.id, cornerStoreSticker.schema.parse(props)), ...stickerCanvas})}
      />
      <Composition
        id="SundayGrooveSticker"
        component={sundayGrooveSticker.component}
        schema={sundayGrooveSticker.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#F1AE2B","outputFormat":"webm" as const,"scheme":"orange-teal" as const,"item":"flower" as const}}
        {...getCompositionMetadata(sundayGrooveSticker.defaultProps, stickerCanvas)}
        calculateMetadata={({props}: {props: typeof sundayGrooveSticker.defaultProps}) => ({...metadataFor(sundayGrooveSticker.id, sundayGrooveSticker.schema.parse(props)), ...stickerCanvas})}
      />
      <Composition
        id="TapeClubSticker"
        component={tapeClubSticker.component}
        schema={tapeClubSticker.schema}
        defaultProps={{"durationSeconds":12,"transparent":true,"backgroundColor":"#171421","outputFormat":"webm" as const,"item":"cassette" as const}}
        {...getCompositionMetadata(tapeClubSticker.defaultProps, stickerCanvas)}
        calculateMetadata={({props}: {props: typeof tapeClubSticker.defaultProps}) => ({...metadataFor(tapeClubSticker.id, tapeClubSticker.schema.parse(props)), ...stickerCanvas})}
      />
    </Folder>
  </>
);
