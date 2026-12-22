/**
 * The text boxes' geometry: a sleeve with its record coming out, a card, a record with a big label, and the alert. In px from
 * the box's corner.
 */
import {hasOrnaments, isFlat, roomOn, type FlowerSpot, type Room, type Sides} from './geometry';
import {bloomReach} from './geometry-chat';
import {circlePath, type Box} from './ink';
import {ALERT_POP, ALERT_SWAY, ALERT_TILT} from './motion';
import type {Tone} from './palette';
import {boxOutline, boxShadow, lineFor, recordReach} from './parts';

export type BlockBox = {width: number; height: number; shape: 'rectangle' | 'circle'};
export type BlockProps = BlockBox & Room;

export type BlockPiece = 'sleeve' | 'card' | 'label';
export const blockPiece = ({width, height, shape}: BlockBox): BlockPiece => {
  if (shape === 'circle') return 'label';
  return width >= 2 * height ? 'sleeve' : 'card';
};

// ---- the sleeve

/** The record of a sleeve, in shares of the box's height: how much of the width it takes, how far its middle is out, its radius. */
export const SLEEVE_RECORD = {takes: 0.69, out: 0.15, radius: 0.485} as const;
/** Under this height a sleeve has no art, only its record. */
export const ART_FROM = 80;
/** Between the text and the art or the end of the sleeve. */
const TEXT_GAP = 10;

/** The art at the right end of a sleeve: the middle and the radius of the round shape it lies in. */
export type SleeveArt = {x: number; y: number; radius: number; unit: number};
/** Cool, arcs from the bottom right corner; main, a disc of rays; warm, a big flower. `unit` is the height the art is drawn for. */
export const sleeveArt = (tone: Tone, width: number, height: number): SleeveArt | null => {
  if (height < ART_FROM) return null;
  // On a stubby sleeve the art follows the width, so the text keeps more than half of it.
  const unit = Math.min(height, width * 0.3), round = (value: number) => Number(value.toFixed(1));
  if (tone === 'cool') return {x: width + 8, y: height + 6, radius: round(unit * 1.02), unit};
  if (tone === 'main') return {x: round(width - unit * 0.24), y: height / 2, radius: round(unit * 1.05), unit};
  return {x: round(width - unit * 0.16), y: round(height * 0.7), radius: round(unit * 0.76), unit};
};

/** The sleeve, narrower than the box when its record comes out of it, the record, the art and the text area up to the art. */
export const sleeveGeometry = (props: BlockProps, tone: Tone) => {
  const {width, height} = props, loose = hasOrnaments(props), line = lineFor(height);
  const sleeve = {x: 0, y: 0, width: loose ? Math.round(width - height * SLEEVE_RECORD.takes) : width, height};
  const art = sleeveArt(tone, sleeve.width, height), left = height < 100 ? 16 : 22, margin = height < ART_FROM ? 9 : 14;
  // The thinnest contour of a record is 3 px: on the lowest box the disc gives way, so that it ends inside the box.
  const disc = Math.min(height * SLEEVE_RECORD.radius, height / 2 - 1.5);
  const right = art ? Math.floor(art.x - art.radius - TEXT_GAP) : sleeve.width - line - TEXT_GAP;
  return {
    line, sleeve, art,
    record: loose ? {x: Number((sleeve.width + height * SLEEVE_RECORD.out).toFixed(1)), y: height / 2, radius: Number(disc.toFixed(1))} : null,
    text: {x: left, y: margin, width: right - left, height: height - 2 * margin},
  };
};

// ---- the card

export const CARD_CORNER = 12;
/** The arcs of a card: the bottom right ones and the top left ones, by the outer edge; `gap` is what the text keeps from them. */
const CARD_ARCS = {most: 130, share: 0.33, small: 0.62, gap: 12} as const;
/** The text area has the box's own proportions, inset until its corners clear the arcs. */
export const cardGeometry = ({width, height}: {width: number; height: number}) => {
  const big = Math.round(Math.min(CARD_ARCS.most, Math.min(width, height) * CARD_ARCS.share)), diagonal = Math.hypot(width, height);
  const x = Math.ceil(((big + CARD_ARCS.gap) * width) / diagonal), y = Math.ceil(((big + CARD_ARCS.gap) * height) / diagonal);
  return {
    line: lineFor(height), big: {x: width, y: height, radius: big}, small: {x: 0, y: 0, radius: Math.round(big * CARD_ARCS.small)},
    text: {x, y, width: width - 2 * x, height: height - 2 * y},
  };
};
/** The flower on the card's top right corner, which has no arcs. */
export const cardFlower = (props: BlockProps): FlowerSpot | null => {
  if (!hasOrnaments(props)) return null;
  const {text} = cardGeometry(props), room = {right: roomOn(props, 'right'), top: roomOn(props, 'top')};
  for (let radius = 34; radius > 0; radius--) {
    const reach = bloomReach(radius), x = Math.floor(props.width + room.right - reach.right), y = Math.ceil(reach.top - room.top);
    if (x - reach.left >= text.x + text.width + 4 || y + reach.bottom + 4 <= text.y) return {x, y, radius};
  }
  return null;
};

// ---- the round label

/** The cream label, as a share of the record's radius. */
export const LABEL_SHARE = 0.66;
export const labelGeometry = ({width}: {width: number}) => {
  const line = lineFor(width), center = width / 2, radius = center - line / 2, label = Number((center * LABEL_SHARE).toFixed(1));
  const half = Math.floor((label - line / 2) * Math.SQRT1_2);
  return {line, center, radius, label, text: {x: center - half, y: center - half, width: 2 * half, height: 2 * half}};
};
/** The ring of the tone's colour round the label: the middle of its stroke, and its width in shares of the record's radius. */
export const RING = 0.05;
export const labelRing = (box: {width: number}) => {
  const {line, center, label} = labelGeometry(box), width = Math.max(5, center * RING);
  return {width, radius: label + (line + width) / 2};
};
/** The ring as path data; the light of a plain round box runs on it. */
export const ringPath = (box: {width: number}) => circlePath(box.width / 2, box.width / 2, labelRing(box).radius);
/** The flower on the record's lower right rim, off the label. */
export const labelFlower = (props: BlockProps): FlowerSpot | null => {
  if (!hasOrnaments(props)) return null;
  const {center, label, line} = labelGeometry(props), radius = Math.round(Math.min(46, center * 0.24)), turn = (42.5 * Math.PI) / 180;
  const out = label + line / 2 + bloomReach(radius).left + 2;
  return {x: Math.round(center + out * Math.cos(turn)), y: Math.round(center + out * Math.sin(turn)), radius};
};

// ---- any block

export const blockText = (props: BlockProps, tone: Tone): Box => {
  const piece = blockPiece(props);
  if (piece === 'sleeve') return sleeveGeometry(props, tone).text;
  return piece === 'card' ? cardGeometry(props).text : labelGeometry(props).text;
};
/** How far the box is drawn past itself, per side. The record of a sleeve ends inside the box. */
export const blockReach = (props: BlockProps): Sides => {
  const none = {left: 0, top: 0, right: 0, bottom: 0}, piece = blockPiece(props);
  if (isFlat(props)) return none;
  const shadow = boxShadow(props.height);
  if (piece === 'sleeve') {
    const {sleeve} = sleeveGeometry(props, 'main');
    return {...none, right: Math.max(0, sleeve.width + shadow.x - props.width), bottom: shadow.y};
  }
  const flower = piece === 'card' ? cardFlower(props) : labelFlower(props), body = piece === 'card' ? {...none, right: shadow.x, bottom: shadow.y} : none;
  if (!flower) return body;
  const reach = bloomReach(flower.radius);
  return {
    left: 0, top: Math.max(0, reach.top - flower.y),
    right: Math.max(body.right, flower.x + reach.right - props.width), bottom: Math.max(body.bottom, flower.y + reach.bottom - props.height),
  };
};

// ---- the alert

/**
 * The alert in shares of its square sleeve's side, which is 1.1 of the box's height; on the low box, a bar right under the game of
 * the stream layout grid, the box's height itself: any more and the pop of the sleeve goes over the frame of the game.
 */
const ALERT = {side: 1.1, lowSide: 1, banner: 1.071, record: 1.286, radius: 0.436, text: 1.8, height: 0.75} as const;
/** The square sleeve on the left, the record that comes out of it, and the banner it opens, which holds the text. `closed` is how far
 * right of the record's middle the banner ends before it opens. */
export const alertGeometry = ({width, height}: {width: number; height: number}) => {
  const tall = Math.round(height * ALERT.height), top = Math.round((height - tall) / 2), line = lineFor(tall), corner = 22;
  const side = Math.round(height * (line < 7 ? ALERT.lowSide : ALERT.side)), left = Math.round(side * ALERT.banner);
  const text = Math.round(side * ALERT.text), radius = Math.round(side * ALERT.radius);
  // The cream line inside the banner's contour, and the text inside that line.
  const [gap, thin, air] = line < 7 ? [2.5, 2.5, 2] : [5, 3, 3], pad = line + gap + thin + air;
  // Closed, the banner ends so close to the record's middle that its round corner and its shadow are still behind the record.
  const shadow = boxShadow(tall), low = tall / 2 - line / 2 - corner + shadow.y, room = recordReach(radius) - 1 - corner - line / 2;
  return {
    sleeve: {x: side / 2, y: height / 2, side},
    record: {from: side / 2, to: Math.round(side * ALERT.record), y: height / 2, radius},
    banner: {x: left, y: top, width: width - left, height: tall, radius: corner, line, closed: Math.floor(Math.sqrt(room * room - low * low) - shadow.x + corner + line / 2)},
    rim: {inset: line + gap, width: thin},
    text: {x: text, y: top + pad, width: width - text - 22, height: tall - 2 * pad},
  };
};
/** The cream thread inside the banner's contour, which the light runs on. */
export const alertThread = (box: {width: number; height: number}) => {
  const {banner: {x, y, width, height, radius, line}, rim} = alertGeometry(box);
  return boxOutline({x: x + rim.inset, y: y + rim.inset, width: width - 2 * rim.inset, height: height - 2 * rim.inset}, radius - rim.inset + line / 2, rim.width);
};
/** The square sleeve's shadow (parts.ts, squareSleeve). */
const SQUARE_SHADOW = 7;
/** How far the alert goes past its box, at the top of the sleeve's overshoot and the end of its sway. */
export const alertReach = (props: {width: number; height: number}): Sides => {
  const {sleeve, banner, record} = alertGeometry(props), most = ((Math.abs(ALERT_TILT) + ALERT_SWAY) * Math.PI) / 180;
  const half = (sleeve.side / 2) * ALERT_POP * (Math.cos(most) + Math.sin(most)), shadow = boxShadow(banner.height);
  return {
    left: Math.max(0, half - sleeve.x), top: Math.max(0, half - sleeve.y), right: shadow.x,
    bottom: Math.max(half + SQUARE_SHADOW * ALERT_POP * 1.1 - props.height / 2, recordReach(record.radius) - props.height / 2, banner.y + banner.height + shadow.y - props.height),
  };
};
