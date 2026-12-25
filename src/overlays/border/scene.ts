import {zColor} from '@remotion/zod-types';
import {z} from 'zod';
import {createSeededRandom, TAU} from '../../loop';
import {baseBackgroundSchema} from '../../settings';
import {getSize} from '../../sizes';
import {kindPolicies} from '../../kinds';
import {
  FRAME_FITS, buildFillScene, buildGlowScene, buildHaloScene, buildRimScene, buildStrokeScene, clampRadius, colorRepeatsOf, cycleOf,
  fillFields, getBoxCanvas, glowFields, haloFields, rimLightField, getFillMotion, getStrokeMotion, isCircle, layoutFrame, minBleedFor, offsetRoundRect, overlayBaseFields, radiusField, refineCanvas, roundRect,
  refineFill, refineHole, refineOutset, refineShape, refineStroke, reportSpeed, roundRectSdf, shapeField, shapeRadius, strokeFields,
  trackOpacityField, type AssetLayout, type FillElement,
  type AssetMotion, type FillOptions, type FrameLayout, type GlowElement, type HaloElement, type Rect, type RimElement, type RoundRect,
  strokeBandOf, type StrokeElement, type StrokeMotionName, type StrokeOptions,
  buildFlashScene, buildOrnamentScene, frameOrnamentFrame, layoutOrnaments, layoutOutset, ornamentFields, refineLightning, refineOrnaments,
  type FlashElement, type OrnamentElement, type OrnamentLayout,
  buildTitleButtonScene, growTop, refineTitleButtons, titleBarElement, titleButtonFields, titleButtonRow, type TitleBarElement, type TitleButtonElement,
  buildSideScene, depthFields, refineSideFill, refineSideHole, refineSideOutset, sideBackOutset, sideOutset, type SideElement,
} from '../shared';

/**
 * BorderLoop: a border around a transparent window (a webcam, a game capture) or a frame around
 * the whole screen. The band is painted by the shared fills, the stroke motions run along its
 * centreline, an optional thin second line runs outside it, and the corners may carry brackets
 * or gems. A rectangular window may wear a title bar: a taller top side holding a bar, a line under
 * it and three buttons. Everything is drawn inside the shared FrameGroup, which masks the hole out of every
 * layer, so the window stays alpha 0 whatever the props.
 */

const SIZE = getSize(kindPolicies.border.defaultSizeId!);

/** The round window sizes, for the refusal of a circle in a box that is not square. */
const ROUND_SIZES = 'webcam-round-sm, webcam-round or webcam-round-lg';

export const CORNER_STYLES = ['none', 'brackets', 'jewels'] as const;

const borderFields = z.object({
  ...overlayBaseFields({width: SIZE.width, height: SIZE.height, bleed: SIZE.bleed}),
  // MP4 and GIF composite over this colour, the window included: a dark violet suits the neon look.
  backgroundColor: baseBackgroundSchema.shape.backgroundColor.default('#0B0620'),
  fit: z.enum(FRAME_FITS)
    .describe('window: the box is the transparent window and the border goes outside, in the bleed; screen: the box is the whole file (use bleed 0) and the border is drawn inward')
    .default('window'),
  shape: shapeField('Window shape: rectangle (corners with radius) or circle, for a round camera (the box must be square: use --size webcam-round-sm, webcam-round or webcam-round-lg; only with fit window)'),
  mask: z.boolean()
    .describe('Exports only the window mask (white PNG) for the OBS Image Mask filter')
    .default(false),
  radius: radiusField(16, 'Corner radius of the window, in px; capped at half the shorter side; with shape circle it is ignored, the radius is half the side'),
  thickness: z.number().finite().min(2).max(256)
    .describe('Thickness of the border band, in px; the outline runs along its middle')
    .default(10),
  ...fillFields({
    fill: 'solid', fillColors: ['#120A38'], fillOpacity: 0.9, fillScale: 12, fillSpeed: 24, fillAngle: 45,
  }),
  ...strokeFields({
    strokeMotion: 'comets', strokeColors: ['#22D3EE', '#E879F9', '#A78BFA'], strokeWidth: 4, strokeWidthMin: 0,
    dashLength: 18, gapLength: 12, cometSpacing: 640, cometTail: 320, strokeSpeed: 160, strokePulses: 1, strokeCore: 0.9,
  }),
  trackOpacity: trackOpacityField(0.45),
  ...glowFields({glow: 16, glowPulses: 0, glowStrength: 2.6}),
  ...haloFields({halo: 0, haloColor: '#A78BFA'}),
  ...depthFields('; ignored with fit screen'),
  rimLight: rimLightField(0),
  lines: z.number().int().min(1).max(2)
    .describe('1: the band only; 2: plus a thin line outside it, separated by lineGap (with dashes and comets it stays still)')
    .default(2),
  lineGap: z.number().finite().min(1).max(64)
    .describe('Space between the band and the second line, in px')
    .default(4),
  outerLineWidth: z.number().finite().min(1).max(32)
    .describe('Thickness of the second line, in px; 2 or more avoids color loss in WebM')
    .default(2),
  corners: z.enum(CORNER_STYLES)
    .describe('Corner ornament: none, brackets (around the border) or jewels (diamonds on the band)')
    .default('brackets'),
  cornerSize: z.number().finite().min(4).max(512)
    .describe('brackets: length of each arm after the corner curve, in px; in the circle, each bracket is an arc of 4×cornerSize px')
    .default(28),
  cornerGap: z.number().finite().min(0).max(128)
    .describe('brackets: distance from the outer edge of the border, in px; with screen they sit inward, from the edge of the file')
    .default(6),
  gemSize: z.number().finite().min(4).max(128)
    .describe('jewels: width of each diamond, in px')
    .default(14),
  cornerPulses: z.number().int().min(0).max(16)
    .describe('How many times the corners pulse per cycle, lighting up one after another; 0 keeps them steady')
    .default(1),
  titleBarHeight: z.number().int().min(0).max(128)
    .describe('Height of a title bar on top of the frame, between the outline and the window, in px; 0 = no title bar; ignored with shape circle and with fit screen')
    .default(0),
  titleBarColor: zColor().default('#E879F9'),
  titleBarLineWidth: z.number().finite().min(0).max(16)
    .describe('Thickness of the line under the title bar, in px, in the first outline color; 0 = no line')
    .default(2),
  ...titleButtonFields('the title bar'),
  ...ornamentFields(),
});

export type BorderLoopProps = z.infer<typeof borderFields>;

/** The shared engine's name for each track index a border draws on. */
export const TRACK_MAIN = 0;
export const TRACK_SECOND = 1;
export const TRACK_BRACKETS = 2;

/** Corners in the order the arc length meets them: top-right, bottom-right, bottom-left, top-left. */
const CORNER_SIGNS = [[1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

export type BorderGeometry = {
  /** The shared frame layout; its outset also holds the corner ornaments. */
  layout: FrameLayout;
  /** Band, gap and second line together: what layoutFrame lays out. */
  totalThickness: number;
  /** The outer edge of the band itself (the second line lies beyond it). */
  band: RoundRect;
  /** Main line, second line, brackets: the `track` index of every element names one. */
  tracks: [RoundRect, RoundRect, RoundRect];
  /** The rect the fill is built over; the band clip keeps only the frame. */
  fillArea: Rect;
  /** Width of the brackets. */
  cornerWidth: number;
  /** Centre and half-length (arc length) of each bracket, on the bracket track. */
  brackets: {s: number; half: number}[];
  /** Centre of each gem. */
  gems: {x: number; y: number}[];
  /** How far the corner ornaments reach beyond the box, glow excluded ('window'). */
  cornerOutset: number;
  /**
   * The title bar on the taller top side: the bar from the main line's middle down to the middle
   * of the line under it (the layer clips it to the main track), that line, and the buttons. Null
   * without a bar, and always on a round window and on a screen.
   */
  titleBar: {bar: Rect; line: Rect | null; buttons: Rect[]} | null;
  /**
   * Where the themed ornaments go (none with ornaments 'none'), on the frame's outer edge; around
   * a window their reach beyond the box is folded into the layout's outset (a screen keeps 0).
   */
  ornamentLayout: OrnamentLayout;
};

/** Where the arc length of a track meets the middle of each round (or square) corner. */
const cornerArcs = (track: RoundRect) => {
  const r = clampRadius(track.radius, track.width, track.height);
  const a = track.width - 2 * r;
  const b = track.height - 2 * r;
  const q = (Math.PI / 2) * r;
  const first = a / 2 + q / 2;
  return {a, b, q, mids: [first, first + q + b, first + 2 * q + b + a, first + 3 * q + 2 * b + a]};
};

/** The middle of a corner of the track, and the diagonal pointing out of it. */
const cornerPoint = (track: RoundRect, index: number) => {
  const [sx, sy] = CORNER_SIGNS[index]!;
  const r = clampRadius(track.radius, track.width, track.height);
  const d = {x: sx * Math.SQRT1_2, y: sy * Math.SQRT1_2};
  const cx = track.x + track.width / 2 + sx * (track.width / 2 - r);
  const cy = track.y + track.height / 2 + sy * (track.height / 2 - r);
  return {x: cx + r * d.x, y: cy + r * d.y, d};
};

/**
 * A title bar belongs on a rectangular window: a round frame would stop being a circle, and on a
 * screen the bar would take its height from the game. Elsewhere the bar and its buttons are ignored.
 */
const titleBarApplies = (props: Pick<BorderLoopProps, 'fit' | 'shape'>) => props.fit !== 'screen' && props.shape !== 'circle';

/** How much taller the top side of the band is: the bar plus the line under it; 0 without a bar. */
export const titleBarExtra = (props: Pick<BorderLoopProps, 'fit' | 'shape' | 'titleBarHeight' | 'titleBarLineWidth'>) =>
  (props.titleBarHeight > 0 && titleBarApplies(props) ? props.titleBarHeight + props.titleBarLineWidth : 0);

/**
 * The depth of the frame's side: the side goes out into the bleed, down and to the right, and a
 * screen frame has none to go into, so there it is ignored, like the halo.
 */
export const sideDepth = (props: Pick<BorderLoopProps, 'fit' | 'depth'>) => (props.fit === 'screen' ? 0 : props.depth);

/**
 * The single source of truth for a border's geometry. The band hugs the window, the second line
 * lies `lineGap` beyond it, and layoutFrame lays out the three as one band, so a full-screen
 * frame keeps them all inside the file. Brackets are pieces of a rounded rect concentric with the
 * frame, so they follow its corners (an L on a square corner; on a circle, four arcs centred on
 * the diagonals, each 4·cornerSize px long and at most 70% of a quarter so they never close into
 * a ring). Gems sit on the band's corners, moved along the diagonal just enough never to touch the
 * hole (nor, on a screen, to leave the file). With a title bar the band's top side is taller by
 * the bar and its line: band, lines and outer edge are the same offsets of the window as without
 * it, grown upwards afterwards, so the window, the hole and the other three sides never move.
 * The side of a frame with depth copies the finished outer edge, title bar included; its reach,
 * measured from the box, is folded into the outset.
 */
export const getBorderGeometry = (props: BorderLoopProps): BorderGeometry => {
  const second = props.lines === 2 ? props.lineGap + props.outerLineWidth : 0;
  const totalThickness = props.thickness + second;
  const extraTop = titleBarExtra(props);
  const depth = sideDepth(props);
  // The side leaves the band down and to the right; one shallower than its own growth and line
  // also peeks out above and on the left, where a title bar has already taken its height.
  const sideReach = depth > 0
    ? Math.max(totalThickness + sideOutset(depth), totalThickness + extraTop + sideBackOutset(depth))
    : 0;
  const base = layoutFrame({
    width: props.width, height: props.height, bleed: props.bleed, radius: props.radius, shape: props.shape,
    thickness: totalThickness, glow: props.glow, fit: props.fit, extraTop, extraOutset: sideReach,
  });
  const window = base.window;
  const raise = (shape: RoundRect) => (extraTop > 0 ? growTop(shape, extraTop) : shape);
  const band = raise(offsetRoundRect(window, props.thickness));
  const main = raise(offsetRoundRect(window, props.thickness / 2));
  const outerLine = raise(offsetRoundRect(window, props.thickness + props.lineGap + props.outerLineWidth / 2));
  const cornerWidth = Math.max(2, props.strokeWidth);
  const bracketOffset = props.cornerGap + cornerWidth / 2;
  // Brackets go out into the bleed around a window, and in from the file's edge on a screen.
  const bracketTrack = offsetRoundRect(base.outer, props.fit === 'window' ? bracketOffset : -bracketOffset);

  const arcs = cornerArcs(bracketTrack);
  // A bracket covers its corner and cornerSize px of each side. A circle has no corner to cover,
  // so there each bracket is an arc of 4·cornerSize px: the same length on every round size, set
  // by the prop like the arms it stands for. Either way it never runs more than 70% of the way to
  // the next corner: four quarter arcs of a circle would close into a plain ring.
  const wanted = isCircle(bracketTrack) ? 2 * props.cornerSize : arcs.q / 2 + props.cornerSize;
  const half = Math.min(wanted, 0.35 * (arcs.q + Math.min(arcs.a, arcs.b)));
  const brackets = arcs.mids.map((s) => ({s, half}));

  const box = base.box;
  const reach = props.gemSize / 2;
  const gems = CORNER_SIGNS.map(([sx, sy], index) => {
    const point = cornerPoint(main, index);
    // Along the corner's diagonal the distance to the hole grows one to one (every shape shares
    // that diagonal), so the push that clears the gem's circumcircle is exact.
    const push = Math.max(0, reach - roundRectSdf(base.holeShape, point.x, point.y));
    let x = point.x + point.d.x * push;
    let y = point.y + point.d.y * push;
    if (props.fit === 'screen') {
      // On a screen the file's edge is a wall too: a gem wider than the band slides back along the
      // diagonal into the glow's margin (the schema refuses it when there is no room for both).
      const room = Math.min(sx > 0 ? box.x + box.width - x : x - box.x, sy > 0 ? box.y + box.height - y : y - box.y);
      const pull = Math.max(0, reach - room);
      x -= sx * pull;
      y -= sy * pull;
    }
    return {x, y};
  });

  // How far a gem's tips reach past the box, on the side where they reach furthest.
  const beyond = ({x, y}: {x: number; y: number}) => Math.max(
    box.x - (x - reach), (x + reach) - (box.x + box.width), box.y - (y - reach), (y + reach) - (box.y + box.height), 0,
  );
  const cornerOutset = props.corners === 'brackets'
    ? totalThickness + props.cornerGap + cornerWidth
    : props.corners === 'jewels' ? Math.max(...gems.map(beyond)) : 0;
  // Around a window the halo spreads out from the frame's outer edge, and the corners carry the
  // glow further out; on a screen nothing leaves the box.
  // The themed ornaments hang on the base frame (its outer edge includes the second line) and
  // never feed back into it: seed- and frame-free, like everything above.
  const ornamentFrame = frameOrnamentFrame({layout: base, track: main, glow: props.glow});
  const ornamentLayout = layoutOrnaments(ornamentFrame, props);
  const layout: FrameLayout = props.fit === 'window'
    ? {
      ...base,
      outset: Math.max(
        base.outset, totalThickness + extraTop + props.halo, props.corners === 'none' ? 0 : cornerOutset + props.glow,
        layoutOutset(ornamentLayout),
      ),
    }
    : base;
  const fillArea = props.fit === 'window'
    ? {x: band.x, y: band.y, width: band.width, height: band.height}
    : {...box};
  // Measured from the main line: its inner face is strokeWidth / 2 below and beside its middle.
  const face = props.strokeWidth / 2;
  const titleBar = extraTop > 0
    ? {
      bar: {x: main.x, y: main.y, width: main.width, height: face + props.titleBarHeight + props.titleBarLineWidth / 2},
      line: props.titleBarLineWidth > 0
        ? {x: main.x, y: main.y + face + props.titleBarHeight, width: main.width, height: props.titleBarLineWidth}
        : null,
      buttons: props.titleButtonSize > 0
        ? titleButtonRow({
          right: main.x + main.width - face - props.titleButtonInset, cy: main.y + face + props.titleBarHeight / 2,
          size: props.titleButtonSize, gap: props.titleButtonGap,
        })
        : [],
    }
    : null;

  return {
    layout, totalThickness, band, tracks: [main, outerLine, bracketTrack], fillArea, cornerWidth, brackets, gems, cornerOutset,
    titleBar, ornamentLayout,
  };
};

/**
 * Whether the band covers the box's corners, so an opaque matte there rounds off a rectangular
 * camera as big as the box: true up to a window radius of (1 + √2)·thickness. Past it (a round
 * webcam) the camera's corners stick out of the band whatever is painted, and the window's mask
 * (mask) is what rounds it; a matte would only turn most of a round band opaque.
 */
export const bandCoversCorners = ({band, layout}: Pick<BorderGeometry, 'band' | 'layout'>) =>
  layout.fit === 'window' && roundRectSdf(band, layout.box.x, layout.box.y) <= 1e-9;

/** The engine's cap on sparkles for a fill whose whole area shows (a panel). */
const PANEL_SPARKS = 400;
/** However large the frame, a border never lists more sparkles than this (tens of thousands would slow every frame). */
const MAX_BORDER_SPARKS = 6000;

const roundRectArea = (shape: RoundRect) => {
  const r = clampRadius(shape.radius, shape.width, shape.height);
  return shape.width * shape.height - (4 - Math.PI) * r * r;
};

/**
 * How the band's fill is built. It is laid out over the band's bounding box (fillArea), but only
 * the band and the corners show, so the engine's sparkle cap is scaled by how much of that box is
 * hidden: the band keeps the density fillScale promises at every size, not a fixed count spread
 * thin over the window. Sparkles in place that could never reach the painted part are dropped
 * (embers rise across the whole box, so all of them can). Around a window only the band shows (a
 * round window's box corners lie beyond it, clipped away); on a screen, the file's corners too.
 */
export const borderFillOptions = (geometry: BorderGeometry): FillOptions => {
  const {band, fillArea, layout} = geometry;
  const painted = Math.max(1, roundRectArea(band) - roundRectArea(layout.window));
  const hidden = (fillArea.width * fillArea.height) / painted;
  const box = {...layout.box, radius: 0};
  return {
    maxSparks: Math.min(MAX_BORDER_SPARKS, Math.ceil(PANEL_SPARKS * Math.max(1, hidden))),
    keepSpark: (x, y, reach) => roundRectSdf(layout.window, x, y) >= -reach
      && (roundRectSdf(band, x, y) <= reach || (layout.fit === 'screen' && roundRectSdf(box, x, y) <= reach)),
  };
};

/**
 * The OBS mask of a border's window: in mask mode the file is exactly the box (the camera's size)
 * and holds one opaque white shape, the rounded window, on transparency. OBS's Image Mask filter
 * reads either its alpha or its colour, and both say the same. Nothing moves: it is one PNG.
 */
export type MaskWindowElement = {
  type: 'mask-window'; x: number; y: number; width: number; height: number; corner: number; color: string; opacity: number;
};

/** The window a mask cuts out: the box at (0, 0) with the clamped radius (a disc for a circle). */
const maskWindow = (props: BorderLoopProps) => roundRect(getBoxCanvas(props).box, shapeRadius(props));

export const getBorderMaskElement = (props: BorderLoopProps): MaskWindowElement => {
  const window = maskWindow(props);
  return {
    type: 'mask-window', x: window.x, y: window.y, width: window.width, height: window.height, corner: window.radius,
    color: '#FFFFFF', opacity: 1,
  };
};

/**
 * The props of the mask that goes with a window border, or null when there is none (a screen
 * frame, a mask already, or a window with square corners: its mask would be one opaque rectangle,
 * which OBS stretches over the whole camera, cutting nothing). Only the window's box and clamped
 * radius decide the mask, so every theme of one size and radius shares it; the rest are the mask
 * mode's own requirements. The shape travels with it so the mask is named after its own size: a
 * round webcam's white disc is not the square webcam's mask, though both are 400×400.
 */
export const getBorderMask = (props: BorderLoopProps): Record<string, unknown> | null => {
  if (props.fit !== 'window' || props.mask) return null;
  const {radius} = maskWindow(props);
  if (radius === 0) return null;
  return {
    width: props.width, height: props.height, shape: props.shape, radius, fit: 'window',
    mask: true, bleed: 0, outputFormat: 'png', transparent: true,
  };
};

/** The speeds the border actually shows along its main line and over its band (see AssetMotion). */
export const getBorderMotion = (props: BorderLoopProps): AssetMotion => {
  if (props.mask) return {strokeSpeed: 0, fillSpeed: 0};
  const geometry = getBorderGeometry(props);
  return {
    strokeSpeed: reportSpeed(getStrokeMotion(props, geometry.tracks[TRACK_MAIN]).speed),
    fillSpeed: reportSpeed(getFillMotion(props, geometry.fillArea, borderFillOptions(geometry)).speed),
  };
};

/** The pure layout the exporter's sidecar and the Studio's metadata read. */
export const getBorderLayout = (props: BorderLoopProps): AssetLayout => {
  if (props.mask) {
    // The file is the window itself; there is no hole to keep empty, the window is what is drawn.
    const {canvas, box} = getBoxCanvas(props);
    return {canvas, box, content: {...box}, outset: 0};
  }
  const {canvas, box, content, hole, outset} = getBorderGeometry(props).layout;
  return {canvas, box, content, hole, outset};
};

/**
 * Whatever is drawn beyond the box must fit in the bleed ('window'), and on a screen the corner
 * ornaments must stay between the hole and the file's edge ('screen'); refused with the way out.
 */
const refineReach = (props: BorderLoopProps, geometry: BorderGeometry, context: z.RefinementCtx) => {
  if (props.fit === 'window') {
    const extraTop = titleBarExtra(props);
    const frameOutset = geometry.totalThickness + extraTop + Math.max(props.glow, props.halo);
    // The band and its glow come first, with the shared message; it names the bleed that holds
    // the corners too, so following it is enough. A title bar makes the top side the tall one.
    if (frameOutset > props.bleed + 1e-9) {
      if (extraTop > 0) {
        context.addIssue({
          code: 'custom',
          path: ['bleed'],
          message: `The title bar goes past the margin: use bleed ≥ ${minBleedFor(geometry.layout.outset)} or reduce titleBarHeight or the glow.`,
        });
      } else {
        refineOutset(props, geometry.layout.outset, context);
      }
      return;
    }
    if (geometry.layout.outset <= props.bleed + 1e-9) return;
    context.addIssue({
      code: 'custom',
      path: ['bleed'],
      message: props.corners === 'brackets'
        ? `The brackets go past the margin: use bleed ≥ ${minBleedFor(geometry.layout.outset)} or reduce cornerGap or the glow.`
        : `The gems go past the margin: use bleed ≥ ${minBleedFor(geometry.layout.outset)} or reduce gemSize or the glow.`,
    });
    return;
  }
  if (props.corners === 'brackets' && props.cornerGap + geometry.cornerWidth > geometry.totalThickness + props.glow + 1e-9) {
    context.addIssue({
      code: 'custom',
      path: ['cornerGap'],
      message: `The brackets would enter the window: on a screen border use cornerGap ≤ ${Math.max(0, geometry.totalThickness + props.glow - geometry.cornerWidth)} or increase thickness or the glow.`,
    });
  }
  if (props.corners === 'jewels') {
    const {box, holeShape} = geometry.layout;
    const reach = props.gemSize / 2;
    const fits = geometry.gems.every((gem) => gem.x - reach >= box.x - 1e-9 && gem.x + reach <= box.x + box.width + 1e-9
      && gem.y - reach >= box.y - 1e-9 && gem.y + reach <= box.y + box.height + 1e-9
      && roundRectSdf(holeShape, gem.x, gem.y) >= reach - 1e-9);
    if (!fits) {
      context.addIssue({
        code: 'custom',
        path: ['gemSize'],
        message: 'The gems do not fit between the window and the edge of the file: reduce gemSize or increase thickness or the glow.',
      });
    }
  }
};

/** What the second line draws: it never carries travelling pieces, only the colours and the breath. */
const secondMotion = (motion: StrokeMotionName): StrokeMotionName =>
  (motion === 'dashes' || motion === 'comets' || motion === 'tremble' ? 'still' : motion);

/**
 * A mask is only the window, as big as the camera: it needs a window ('window'), no bleed, a PNG
 * and transparency. The frame's own refusals (glow, corners, speeds) do not apply: none of it is
 * drawn.
 */
const refineMask = (props: BorderLoopProps, context: z.RefinementCtx) => {
  const issue = (path: string, message: string) => context.addIssue({code: 'custom', path: [path], message});
  if (props.fit !== 'window') issue('fit', 'The mask only applies to fit window: in a screen border the window fills the whole screen and needs no mask.');
  if (props.bleed !== 0) issue('bleed', 'In the mask the file is the window itself, the size of the camera: use bleed 0 (with --size, add --bleed 0).');
  if (props.outputFormat !== 'png') issue('outputFormat', 'The mask is a still image: export it as PNG (--format png).');
  if (!props.transparent) issue('transparent', 'The mask needs a transparent background: use transparent true.');
};

export const borderLoopSchema = borderFields.superRefine((props, context) => {
  refineCanvas(props, context);
  // A full-screen frame follows the screen, which is a rectangle: a round window is a camera's.
  // Checked before the square box, so a round screen frame is not first sent to square its box
  // only to be refused again here.
  if (props.shape === 'circle' && props.fit === 'screen') {
    context.addIssue({
      code: 'custom',
      path: ['shape'],
      message: 'A screen border follows the screen, which is rectangular: use shape rectangle with fit screen, or fit window for a round camera (--size webcam-round).',
    });
    return;
  }
  if (!refineShape(props, ROUND_SIZES, context)) return;
  if (props.mask) {
    refineMask(props, context);
    return;
  }
  // A screen frame draws nothing outside the box, so a bleed would only pad the file with an empty
  // margin and the file would no longer be the screen's size.
  if (props.fit === 'screen' && props.bleed !== 0) {
    context.addIssue({
      code: 'custom',
      path: ['bleed'],
      message: 'On a screen border the box is the whole file: use bleed 0 (or --size fullscreen / fullscreen-vertical).',
    });
    return;
  }
  if (props.strokeWidth > props.thickness) {
    context.addIssue({
      code: 'custom',
      path: ['strokeWidth'],
      message: `The stroke is wider than the band: use strokeWidth ≤ ${props.thickness} or increase thickness.`,
    });
    return;
  }
  const needed = strokeBandOf(props);
  if (props.thickness < needed) {
    context.addIssue({
      code: 'custom',
      path: ['thickness'],
      message: `The trembling line needs a band of ${needed} px, so it never enters the window: use thickness ≥ ${Math.ceil(needed)} or reduce strokeWidth.`,
    });
    return;
  }
  if (props.strokeMotion === 'tremble' && titleBarExtra(props) > 0) {
    context.addIssue({
      code: 'custom', path: ['titleBarHeight'], message: 'The title bar needs a ruled outline: use titleBarHeight 0, or another strokeMotion.',
    });
    return;
  }
  // The bar is a plain top side: brackets and gems are laid out for an even band, and a second
  // line would run through the bar's place.
  if (titleBarExtra(props) > 0 && (props.corners !== 'none' || props.lines !== 1)) {
    context.addIssue({
      code: 'custom',
      path: ['titleBarHeight'],
      message: 'The title bar needs a plain frame: use corners none and lines 1, or titleBarHeight 0.',
    });
    return;
  }
  const depth = sideDepth(props);
  if (!refineSideFill({depth, fillOpacity: props.fillOpacity}, context)) return;
  // The side is whole behind the frame and ends under its band: a gap before a second line would
  // show it, and a band thinner than the side's own hole grows would leave that hole's edge bare.
  if (depth > 0 && (props.lines !== 1 || props.thickness < 3)) {
    context.addIssue({
      code: 'custom',
      path: ['depth'],
      message: 'The side needs one band of 3 px or more: use lines 1 and thickness ≥ 3, or depth 0.',
    });
    return;
  }
  const geometry = getBorderGeometry(props);
  if (props.fit === 'screen') refineHole(geometry.layout, context);
  // The side's own hole stays inside its moved copy (side.ts), before the copy is measured against the bleed.
  if (!refineSideHole({depth, thickness: props.thickness, bleed: props.bleed}, context, geometry.layout.window, titleBarExtra(props))) return;
  // Before the frame's own reach, whose messages speak of the glow and the corners.
  if (!refineSideOutset({depth, bleed: props.bleed}, context, geometry.totalThickness, titleBarExtra(props))) return;
  refineReach(props, geometry, context);
  if (props.titleButtonSize > 0 && titleBarApplies(props)) {
    if (!(props.titleBarHeight > 0)) {
      context.addIssue({
        code: 'custom',
        path: ['titleButtonSize'],
        message: `The title buttons need a title bar: use titleBarHeight ≥ ${props.titleButtonSize}, or titleButtonSize 0.`,
      });
    } else {
      refineTitleButtons({
        size: props.titleButtonSize, bar: props.titleBarHeight, barName: 'titleBarHeight', row: geometry.titleBar?.buttons ?? [],
        inside: offsetRoundRect(geometry.tracks[TRACK_MAIN], -props.strokeWidth / 2),
      }, context);
    }
  }
  // Only the main line is checked: the second line is an outward offset of it, so it is longer,
  // travels no more colour periods per cycle and covers no larger share of one per frame. Checking
  // it too would only add a second refusal whose suggested speed the main line still refuses.
  refineStroke(props, geometry.tracks[TRACK_MAIN], context);
  refineFill(props, geometry.fillArea, context, borderFillOptions(geometry));
  refineLightning(props, context);
  refineOrnaments(geometry.ornamentLayout, props, context);
}, {when: (payload) => payload.issues.length === 0});

/** A piece of the bracket track, from `s` to `s + length`, drawn with butt ends. */
export type BracketElement = {
  type: 'bracket'; track: number; s: number; length: number; width: number; color: string; opacity: number;
};

/** A diamond `size` px wide centred on (x, y), with a small highlight. */
export type GemElement = {type: 'gem'; x: number; y: number; size: number; color: string; opacity: number};

export type CornerElement = BracketElement | GemElement;

/**
 * The corner ornaments: fixed in place, so the seed never moves them; only their opacity (and
 * a gem's size) breathes, `cornerPulses` whole times per cycle, one corner after the other.
 */
export const buildCornerScene = (
  props: BorderLoopProps, geometry: BorderGeometry, frame: number, durationInFrames: number,
): CornerElement[] => {
  if (props.corners === 'none') return [];
  const cycle = cycleOf(frame, durationInFrames);
  const phase = createSeededRandom(props.seed + 401)() * TAU;
  const colors = props.strokeColors;
  const level = (index: number) => (props.cornerPulses > 0
    ? 0.5 + 0.5 * Math.cos(props.cornerPulses * cycle * TAU + phase - (index * TAU) / 4)
    : 1);
  if (props.corners === 'brackets') {
    return geometry.brackets.map(({s, half}, index): BracketElement => ({
      type: 'bracket', track: TRACK_BRACKETS, s: s - half, length: 2 * half, width: geometry.cornerWidth,
      color: colors[index % colors.length]!, opacity: 0.5 + 0.5 * level(index),
    }));
  }
  return geometry.gems.map(({x, y}, index): GemElement => ({
    type: 'gem', x, y, size: props.gemSize * (0.8 + 0.2 * level(index)),
    color: colors[index % colors.length]!, opacity: 0.55 + 0.45 * level(index),
  }));
};

export type BorderSceneParts = {
  geometry: BorderGeometry;
  halo: HaloElement[];
  /** The side of a frame with depth, whole behind it; empty while it is flat, and always on a screen. */
  side: SideElement[];
  /** Ornaments tucked under the band (see OrnamentLayer). */
  ornamentBack: OrnamentElement[];
  fill: FillElement[];
  /** The title bar and the line under it, then its buttons; all empty without a bar. */
  titleBar: TitleBarElement[];
  titleButtons: TitleButtonElement[];
  rim: RimElement[];
  stroke: StrokeElement[];
  corners: CornerElement[];
  glow: GlowElement[];
  /** Ornaments over the lines, then the lightning flash over everything. */
  ornamentFront: OrnamentElement[];
  flash: FlashElement[];
};

/**
 * What the second line of a double line takes from the main one: its colour repeats and its laps
 * (see StrokeOptions), so the two flow in step.
 */
export const secondLineOptions = (props: BorderLoopProps, geometry: BorderGeometry): StrokeOptions => {
  const main = geometry.tracks[TRACK_MAIN];
  return {colorRepeats: colorRepeatsOf(props, main), laps: getStrokeMotion(props, main).laps};
};

/** The scene split by layer, for the component; getBorderScene flattens it for the scans. */
export const getBorderSceneParts = (props: BorderLoopProps, frame: number, durationInFrames: number): BorderSceneParts => {
  const geometry = getBorderGeometry(props);
  const fill = buildFillScene(props, geometry.fillArea, frame, durationInFrames, borderFillOptions(geometry));
  const main = buildStrokeScene(props, geometry.tracks[TRACK_MAIN], frame, durationInFrames, {
    track: TRACK_MAIN, trackOpacity: props.trackOpacity,
  });
  // Same seed stream, as many colour repeats and as many laps as the main line, so a breath or a
  // colour flow stays in step on both. The longer second line then covers the same share of a
  // repeat per frame as the main one, which refineStroke already checked.
  const second = props.lines === 2
    ? buildStrokeScene({...props, strokeMotion: secondMotion(props.strokeMotion)}, geometry.tracks[TRACK_SECOND], frame, durationInFrames, {
      track: TRACK_SECOND, width: props.outerLineWidth, ...secondLineOptions(props, geometry),
    })
    : [];
  const ornaments = buildOrnamentScene(geometry.ornamentLayout, props, frame, durationInFrames);
  const bar = geometry.titleBar;
  return {
    geometry,
    // The halo spreads outwards from the frame, into the bleed: a screen frame has none to spread into.
    halo: props.fit === 'window' ? buildHaloScene(props, frame, durationInFrames) : [],
    side: buildSideScene({...props, depth: sideDepth(props)}),
    ornamentBack: ornaments.back,
    fill,
    titleBar: bar
      ? [
        titleBarElement('title-bar', bar.bar, props.titleBarColor),
        ...(bar.line ? [titleBarElement('title-line', bar.line, props.strokeColors[0]!)] : []),
      ]
      : [],
    titleButtons: bar ? buildTitleButtonScene(bar.buttons, props) : [],
    // Along the band's outer edge, half a pixel in, so the 1 px line stays on the band.
    rim: buildRimScene(props, offsetRoundRect(geometry.band, -0.5)),
    stroke: [...main, ...second],
    corners: buildCornerScene(props, geometry, frame, durationInFrames),
    glow: buildGlowScene(props, frame, durationInFrames),
    ornamentFront: ornaments.front,
    flash: buildFlashScene(props, frame, durationInFrames),
  };
};

/**
 * Every animated value of the border as a flat list listed by place: the halo, the side, the back ornaments,
 * the band's fill, the title bar with its buttons, the rim light, the lines, the corners, the glow, the front ornaments and the
 * lightning flash. Pure: the frame, the props and the seed decide it all; nothing jumps
 * at the seam, so no field needs an exemption. A mask is its single still window.
 */
export const getBorderScene = (props: BorderLoopProps, frame: number, durationInFrames: number) => {
  if (props.mask) return [getBorderMaskElement(props)];
  const {halo, side, ornamentBack, fill, titleBar, titleButtons, rim, stroke, corners, glow, ornamentFront, flash} = getBorderSceneParts(props, frame, durationInFrames);
  return [...halo, ...side, ...ornamentBack, ...fill, ...titleBar, ...titleButtons, ...rim, ...stroke, ...corners, ...glow, ...ornamentFront, ...flash];
};
