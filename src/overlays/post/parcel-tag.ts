// The still parcel tag of the Pen Pal Post kit, as SVG markup: a port of the labels of the approved scene
// (review PP-01) for rectangular boxes and of the wax seal (review RD-03), filled, for round ones, both of
// 2026-12-21. Every measure is in px and none grows with the box. Our own drawing, in code.
import {getBoxCanvas, type AssetLayout} from '../shared/box';
import {inscribedRect, roundRect} from '../shared/geometry';
import type {PanelShape} from '../shared/shape';
import {C, SHADES, at, ell, grainDefs, line, liveGrain, num, path, type Box} from './art';
import {waxEdge} from './stamp-frame';
import {alertReach, type AlertPose} from './tag-alert';

export const TAG_TONES = ['paper', 'gold', 'sky'] as const;
export const TAG_POSTMARKS = ['heart', 'star', 'drop', 'none'] as const;
type Tone = (typeof TAG_TONES)[number];
type Icon = Exclude<(typeof TAG_POSTMARKS)[number], 'none'>;
export type ParcelTagInput = {
  width: number; height: number; bleed: number; shape: PanelShape; tone: Tone; postmark: Icon | 'none'; thread: boolean;
};

/** Each tone's paper, its grain and the ink of its postmark, as the three bars of the scene pair them. */
const TONES: Record<Tone, {fill: string; shade: string; tint: string}> = {
  paper: {fill: C.paper!, shade: SHADES.paper!, tint: C.coral!},
  gold: {fill: C.gold!, shade: SHADES.gold!, tint: C.brick!},
  sky: {fill: C.sky!, shade: SHADES.sky!, tint: C.night!},
};

const radians = (degrees: number) => degrees * Math.PI / 180;

/** How far the paper passes the box on the right and at the bottom: what the layout grid keeps for a bar (GRID_REACH). */
export const PAPER_REACH = 8;
const SHADOW = {x: 8, y: 10, stroke: 5} as const;
const OUTLINE = 6;
const CORNER = 8;
/** The cut corners beside the eyelet: the scene's on a lying tag; a hanging one is wide, so its cut ends where the frame line starts. */
const CUT = {lying: 26, hanging: 60} as const;
const EYELET = {inset: 32, radius: 17, stroke: 5, core: 7, coreStroke: 4} as const;
/** The thin line inside the edge, open at the eyelet's end. */
const RULE = {start: 60, inset: 14, stroke: 3} as const;
/** What the text area keeps from the eyelet's end, from the other edges and from the postmark. */
const TEXT = {start: 66, inset: 22, postmark: 8} as const;
/** `inset`: from its centre to the edges it sits by; `air`: from its ring to the frame line, above and below. */
export const POSTMARK = {scale: 0.92, inset: 58, air: 1.5, minScale: 0.6, ring: 44, ringStroke: 5, inner: 34, innerStroke: 2.5} as const;
const POSTMARK_RADIUS = POSTMARK.ring + POSTMARK.ringStroke / 2;
const TILT: Record<Icon, number> = {heart: -12, star: 8, drop: -12};
export const ICON: Record<Icon, string> = {
  heart: 'M0 20C-30 0 -26 -22 -11 -22C-4 -22 0 -16 0 -12C0 -16 4 -22 11 -22C26 -22 30 0 0 20z',
  star: 'M0 -24L7 -8L24 -6L11 6L15 23L0 14L-15 23L-11 6L-24 -6L-7 -8z',
  drop: 'M0 -26C14 -8 19 0 19 8A19 19 0 0 1 -19 8C-19 0 -14 -8 0 -26z',
};
/** The worn ink of a postmark: a shaky edge and a few bald specks. */
export const INK_FILTER = '<filter id="ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="4" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="2"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 0 0 0 2.75" result="h"/><feComposite in="d" in2="h" operator="in"/></filter>';

/**
 * The loop of thread, from the eyelet's centre: first px towards the tag's cut end (negative) or away
 * from it, then px across. `front` is the scene's; `tail` turns back and ends hidden behind the paper.
 */
const THREAD = {
  ink: 13, paper: 6, turn: [-43, 32], front: [[-43, 4], [-22, -8], [0, 0]], tail: [[-43, 52], [-26, 56], [12, 36]], cover: 0.2,
} as const;
const THREAD_REACH = -(EYELET.inset + THREAD.turn[0]) + THREAD.ink / 2;

/** The wax seal: from its pressed face to the middle of its edge (as in waxEdge), the edge's bend, its lines and shadow. */
const SEAL = {rim: 27, bend: 6.5, outline: 6, shadowX: 9, shadowY: 11, textInset: 4} as const;

type Reach = {left: number; top: number; right: number; bottom: number};
/** How far the drawing passes the paper (or the seal's middle edge) on each side. */
const reachOf = ({shape, thread}: Pick<ParcelTagInput, 'shape' | 'thread'>, hanging: boolean): Reach => {
  if (shape === 'circle') {
    const edge = SEAL.bend + SEAL.outline / 2;
    return {left: edge, top: edge, right: Math.max(edge, SEAL.bend + SEAL.shadowX), bottom: Math.max(edge, SEAL.bend + SEAL.shadowY)};
  }
  const ink = OUTLINE / 2, loop = thread ? THREAD_REACH : ink;
  return {left: hanging ? ink : loop, top: hanging ? loop : ink, right: SHADOW.x + SHADOW.stroke / 2, bottom: SHADOW.y + SHADOW.stroke / 2};
};

export type Postmark = {x: number; y: number; scale: number};

/**
 * Where everything stands, in canvas px. A box more than half as tall as it is wide hangs from an
 * eyelet at the top; a wider one lies with the eyelet on the left. Without a bleed all is drawn inside the box.
 */
export const getParcelTag = (props: Omit<ParcelTagInput, 'tone'>) => {
  const {width, height, bleed, shape} = props, {canvas, box} = getBoxCanvas(props);
  const hanging = shape !== 'circle' && height > width / 2, reach = reachOf(props, hanging), inward = bleed === 0;
  const extra = inward || shape === 'circle' ? 0 : PAPER_REACH;
  const left = inward ? Math.ceil(reach.left) : 0, top = inward ? Math.ceil(reach.top) : 0;
  const paper: Box = {
    x: box.x + left, y: box.y + top,
    width: width + extra - left - (inward ? Math.ceil(reach.right) : 0), height: height + extra - top - (inward ? Math.ceil(reach.bottom) : 0),
  };
  const outset = inward ? 0 : Math.max(reach.left, reach.top, reach.right + extra, reach.bottom + extra);
  if (shape === 'circle') {
    const side = Math.min(paper.width, paper.height), face = side / 2 - SEAL.rim, centre = {x: paper.x + side / 2, y: paper.y + side / 2};
    const text = Math.max(0, face - SEAL.textInset);
    const content = inscribedRect(roundRect({x: centre.x - text, y: centre.y - text, width: 2 * text, height: 2 * text}, text));
    return {canvas, box, paper, content, outset, hanging, head: 1, eyelet: null, postmark: null, seal: {...centre, face}};
  }
  const {width: w, height: h} = paper, cut = hanging ? CUT.hanging : CUT.lying;
  // The cuts and the eyelet share the tag's end; on a shorter one they shrink together, just enough to fit.
  const head = Math.min(1, Math.floor(100 * (hanging ? w : h) / (2 * cut + 2 * EYELET.radius + EYELET.stroke)) / 100);
  const eyelet = hanging ? {x: w / 2, y: num(EYELET.inset * head)} : {x: num(EYELET.inset * head), y: h / 2};
  const room = (hanging ? w : h) - 2 * RULE.inset * head - RULE.stroke - 2 * POSTMARK.air;
  const scale = Math.min(POSTMARK.scale, Math.floor(100 * room / (2 * POSTMARK_RADIUS)) / 100);
  const inset = POSTMARK.inset - POSTMARK_RADIUS * (POSTMARK.scale - scale);
  const postmark: Postmark | null = props.postmark === 'none' || scale < POSTMARK.minScale ? null
    : {x: Math.round(w - inset), y: hanging ? Math.round(h - inset) : h / 2, scale};
  const start = Math.ceil(TEXT.start * head), side = Math.ceil(TEXT.inset * head);
  const end = (length: number, centre?: number) => (centre === undefined ? length - side : Math.floor(centre - POSTMARK_RADIUS * scale) - TEXT.postmark);
  const text = hanging ? {x: side, y: start, right: w - side, bottom: end(h, postmark?.y)} : {x: start, y: side, right: end(w, postmark?.x), bottom: h - side};
  const content: Box = {x: paper.x + text.x, y: paper.y + text.y, width: text.right - text.x, height: text.bottom - text.y};
  return {canvas, box, paper, content, outset, hanging, head, eyelet, postmark, seal: null};
};

export const getParcelTagLayout = (props: ParcelTagInput): AssetLayout => {
  const {canvas, box, content, outset} = getParcelTag(props);
  return {canvas, box, content, outset};
};

/** The postmark alone, in its own group: `x` and `y` are its centre, so a later step can move it. */
export const postmarkMarkup = (icon: Icon, tint: string, {x, y, scale}: Postmark) => at(x, y, TILT[icon], scale, `<g filter="url(#ink)">${
  path(ell(0, 0, POSTMARK.ring), 'none', tint, POSTMARK.ringStroke) + path(ell(0, 0, POSTMARK.inner), 'none', tint, POSTMARK.innerStroke) + path(ICON[icon], tint)}</g>`);

/** The strokes round the postmark on the step it hits the paper: from and to, in px of the postmark's own scale. */
const RAYS = {count: 8, from: 55, to: 69, stroke: 5, turn: 22.5} as const;
const raysMarkup = (tint: string, {x, y, scale}: Postmark) => at(x, y, 0, scale, line(Array.from({length: RAYS.count}, (_, i) => {
  const a = radians(RAYS.turn + i * 360 / RAYS.count), [cos, sin] = [Math.cos(a), Math.sin(a)];
  return `M${num(RAYS.from * cos)} ${num(RAYS.from * sin)}L${num(RAYS.to * cos)} ${num(RAYS.to * sin)}`;
}).join(''), RAYS.stroke, tint));

/** The postmark as the alert poses it: not there yet, coming down, or on the paper. */
const posedPostmark = (icon: Icon, tint: string, spot: Postmark, mark: AlertPose['mark']) => {
  if (!mark) return '';
  const posed = {...spot, scale: num(spot.scale * mark.scale)}, drawn = postmarkMarkup(icon, tint, posed);
  return (mark.ink < 1 ? `<g opacity="${mark.ink}">${drawn}</g>` : drawn) + (mark.rays ? raysMarkup(tint, spot) : '');
};

/** The largest px past the box that the alert takes the tag to, or null for a drawing with no postmark to slam. */
export const getAlertOutset = (props: Omit<ParcelTagInput, 'tone'>) => {
  const {box, paper, hanging, eyelet, postmark} = getParcelTag(props);
  if (!eyelet || !postmark) return null;
  const x = paper.x + eyelet.x, y = paper.y + eyelet.y, past = reachOf(props, hanging);
  const reach = alertReach({
    left: eyelet.x + past.left, top: eyelet.y + past.top, right: paper.width - eyelet.x + past.right, bottom: paper.height - eyelet.y + past.bottom,
  });
  return Math.max(box.x - (x - reach.left), box.y - (y - reach.top), x + reach.right - box.x - box.width, y + reach.bottom - box.y - box.height);
};

type Pair = readonly [number, number];
/** The control points of a curve's first part, up to `t` (de Casteljau). */
const startOfCurve = (points: readonly Pair[], t: number): Pair[] => (points.length === 0 ? [] : [points[0]!,
  ...startOfCurve(points.slice(1).map(([x, y], i) => [points[i]![0] + (x - points[i]![0]) * t, points[i]![1] + (y - points[i]![1]) * t]), t)]);

const tagMarkup = (props: ParcelTagInput, pose?: AlertPose) => {
  const {paper, hanging, head, eyelet, postmark} = getParcelTag(props), {width: w, height: h} = paper, {fill, shade, tint} = TONES[props.tone];
  const cut = num((hanging ? CUT.hanging : CUT.lying) * head), start = num(RULE.start * head), inset = num(RULE.inset * head), r = CORNER;
  const edge = hanging ? `M${cut} 0H${w - cut}L${w} ${cut}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${cut}z`
    : `M0 ${cut}L${cut} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}H${cut}L0 ${h - cut}z`;
  const rule = hanging ? `M${inset} ${start}V${h - inset}H${w - inset}V${start}` : `M${start} ${inset}H${w - inset}V${h - inset}H${start}`;
  const spot = ([along, across]: Pair) => (hanging ? `${num(eyelet!.x + across * head)} ${num(eyelet!.y + along * head)}`
    : `${num(eyelet!.x + along * head)} ${num(eyelet!.y + across * head)}`);
  const curve = (points: readonly Pair[]) => `M${spot(THREAD.turn)}C${points.map(spot).join(' ')}`;
  const thread = (d: string) => line(d, num(THREAD.ink * head)) + line(d, num(THREAD.paper * head), C.paper);
  // The first stretch of the tail, on the very same curve.
  const cover = curve(startOfCurve([THREAD.turn, ...THREAD.tail], THREAD.cover).slice(1));
  const hole = (radius: number, colour: string, stroke: number) => path(ell(eyelet!.x, eyelet!.y, num(radius * head)), colour, C.ink, num(stroke * head));
  // The alert turns and scales the whole tag, its thread too, round the eyelet that holds it.
  const posed = (body: string) => (pose ? at(eyelet!.x, eyelet!.y, pose.tag.turn, pose.tag.scale, at(-eyelet!.x, -eyelet!.y, 0, 1, body)) : body);
  return grainDefs('gd', shade) + (postmark ? `<defs>${INK_FILTER}</defs>` : '') + at(paper.x, paper.y, 0, 1, posed(
    at(SHADOW.x, SHADOW.y, 0, 1, path(edge, C.bgDark, C.bgDark, SHADOW.stroke)) + (props.thread ? thread(curve(THREAD.tail)) : '')
    + path(edge, fill) + liveGrain(edge, shade, 'gd') + path(edge, 'none', C.ink, OUTLINE) + line(rule, RULE.stroke)
    + (postmark && props.postmark !== 'none' ? (pose ? posedPostmark(props.postmark, tint, postmark, pose.mark) : postmarkMarkup(props.postmark, tint, postmark)) : '')
    + hole(EYELET.radius, C.coral!, EYELET.stroke) + hole(EYELET.core, C.bgDark!, EYELET.coreStroke)
    // The front half goes over the paper; the last stroke covers the round ink cap where it meets the tail.
    + (props.thread ? thread(curve(THREAD.front)) + line(cover, num(THREAD.paper * head), C.paper) : '')));
};

const arc = (radius: number, from: number, to: number) => {
  const on = (degrees: number) => `${num(Math.cos(radians(degrees)) * radius)} ${num(Math.sin(radians(degrees)) * radius)}`;
  return `M${on(from)}A${radius} ${radius} 0 0 1 ${on(to)}`;
};

/** The approved wax ring with its face filled: smooth brick, for an icon, an avatar or a number. */
const sealMarkup = (props: ParcelTagInput) => {
  const {x, y, face} = getParcelTag(props).seal!, edge = waxEdge(face);
  const ring = (offset: number, width: number) => path(ell(0, 0, face + offset), 'none', C.ink, width);
  return grainDefs('gd', C.brick!) + at(x + SEAL.shadowX, y + SEAL.shadowY, 0, 1, path(edge, C.bgDark))
    + at(x, y, 0, 1, path(edge, C.coral) + liveGrain(edge, C.brick!, 'gd') + path(edge, 'none', C.ink, SEAL.outline)
      + path(ell(0, 0, face + 9.5), C.brick) + ring(10, 3.5) + ring(1, 4)
      + line(arc(face + 20, -150, -118), 7, C.blush) + line(arc(face + 20, -110, -105), 7, C.blush));
};

/** The whole tag, in canvas px; with a pose, one step of its alert. */
export const parcelTagMarkup = (props: ParcelTagInput, pose?: AlertPose) => (props.shape === 'circle' ? sealMarkup(props) : tagMarkup(props, pose));
