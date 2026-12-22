// The Corner Store background's scene: what stands still but changes with the seed, and everything that
// moves, as pure functions of the frame. Frame N gives frame 0 again: every motion runs whole cycles.
import {TAU, createSeededRandom, randomBetween} from '../../loop';
import {NUDGE_PX, SWAY_SECONDS, blinkAt, nudgeAt, sealAngle, travel, turnOf, wholeCycles, type Clock} from '../../overlays/corner-store/motion';
import type {PriceTag} from '../../overlays/corner-store/products';
import type {CornerStoreLoopProps} from '../CornerStoreLoop';
import {BELT_FRONT, BELT_PERIOD, BELT_SPEED, STORE_SHELVES, storeArt, storeAt} from './store';
import {WAITING_SHELVES, waitingArt, waitingAt} from './waiting';

export type CornerStoreElement = Record<string, string | number> & {type: string; opacity: number};

const clockOf = (props: CornerStoreLoopProps, frame: number, frames: number): Clock => ({frame, frames, seconds: props.durationSeconds});

const shelvesOf = (rows: readonly number[]) => rows.map((y): CornerStoreElement => ({type: 'shelf', x: -10, y, opacity: 1}));
const tagsOf = (tags: readonly PriceTag[], angle: (index: number) => number) =>
  tags.map(({x, y}, index): CornerStoreElement => ({type: 'tag', x, y, angle: angle(index), opacity: 1}));

/** How far a price tag swings to each side, in degrees. */
export const TAG_SWING = 4;

const storeScene = (props: CornerStoreLoopProps, clock: Clock): CornerStoreElement[] => {
  const {tags} = storeArt(props.seed), sway = TAU * turnOf(clock, wholeCycles(clock, SWAY_SECONDS));
  // A stream of its own: the art's is spent once per seed, not per frame.
  const random = createSeededRandom(props.seed), lags = tags.map(() => randomBetween(random, 0, TAU));
  return [
    ...shelvesOf(STORE_SHELVES),
    ...tagsOf(tags, (index) => TAG_SWING * Math.sin(sway + lags[index]!)),
    {type: 'belt', x: travel(clock, BELT_SPEED, BELT_PERIOD).offset, y: BELT_FRONT, opacity: 1},
  ];
};

const waitingScene = (props: CornerStoreLoopProps, clock: Clock): CornerStoreElement[] => {
  const {tags, lights} = waitingArt(props.seed);
  return [
    ...shelvesOf(WAITING_SHELVES),
    ...tagsOf(tags, () => 0),
    // The slot points up: the sheet rests NUDGE_PX below its highest and comes up from there.
    {type: 'paper', y: NUDGE_PX - nudgeAt(clock), opacity: 1},
    {type: 'seal', angle: sealAngle(clock), opacity: 1},
    ...lights.map(({x}, i): CornerStoreElement => ({type: 'light', x, opacity: blinkAt(clock, i / lights.length)})),
  ];
};

/** One frame of the scene, in drawing order. The belt's `x` and the seal's `angle` start over at the end of a lap. */
export const getCornerStoreScene = (props: CornerStoreLoopProps, frame: number, durationInFrames: number): CornerStoreElement[] =>
  (props.scene === 'waiting' ? waitingScene : storeScene)(props, clockOf(props, frame, durationInFrames));

/** One frame as SVG text: `back` and `front` are the same strings on every frame, `moving` goes between them. */
export type CornerStoreLayers = {back: string; moving: string; front: string};
export const getCornerStoreLayers = (props: CornerStoreLoopProps, frame: number, durationInFrames: number): CornerStoreLayers => {
  const scene = getCornerStoreScene(props, frame, durationInFrames);
  const read = (type: string, key: string) => scene.filter((element) => element.type === type).map((element) => Number(element[key]));
  if (props.scene === 'waiting') {
    const art = waitingArt(props.seed), pose = {paper: read('paper', 'y')[0]!, seal: read('seal', 'angle')[0]!, lights: read('light', 'opacity')};
    return {back: art.back, moving: waitingAt(art, pose, clockOf(props, frame, durationInFrames)), front: art.front};
  }
  const art = storeArt(props.seed);
  return {back: art.back, moving: storeAt(art, read('tag', 'angle'), read('belt', 'x')[0]!), front: art.front};
};
