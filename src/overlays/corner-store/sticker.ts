// The loose stickers: one product of the shop per file, on the kind's fixed square. The product rests
// as approved and rocks in drawn poses, eight a second, like the sticker sheets of
// shared/ornaments/sets/sticker-steps.ts, whose steps it reads.
import {stepAt, stepsPerLoop, type StickerPose} from '../shared/ornaments/sets/sticker-steps';
import {BLUE, ORANGE, YELLOW_DARK, group, keepArt, silhouette, tidy} from './ink';
import type {Clock} from './motion';
import {placeCentred, type ProductOptions} from './products';
import type {CornerStoreStickerProps} from './schema';

export type StickerProduct = CornerStoreStickerProps['product'];

type Rest = {x: number; y: number; scale: number; tilt: number; contour: number; options: ProductOptions};
/** Where each product's middle rests on the square, its scale, its tilt and the width of its contour, in px of the file. */
export const STICKER_RESTS: Record<StickerProduct, Rest> = {
  can: {x: 148, y: 150, scale: 1.2, tilt: 0, contour: 7, options: {fill: ORANGE, accent: BLUE, emblem: 'bolt'}},
  onigiri: {x: 148, y: 149, scale: 1.99, tilt: 0, contour: 8, options: {}},
  candy: {x: 148, y: 148, scale: 2.06, tilt: -43, contour: 7, options: {}},
  orange: {x: 148, y: 166, scale: 1.86, tilt: 0, contour: 7, options: {}},
};
/** The flat shadow, in px of the file: it falls the same way in every pose. */
export const STICKER_SHADOW = 8;

/**
 * The poses, a turn over the rest's tilt and a scale, about the product's middle. Each table starts at
 * the rest, which is the pack's PNG, and its length divides 8, so the loop closes on it.
 */
export const PRODUCT_POSES: Record<StickerProduct, readonly StickerPose[]> = {
  can: [
    {turn: 0, scale: 1}, {turn: 5, scale: 0.98}, {turn: -3, scale: 1}, {turn: 6, scale: 0.96},
    {turn: -6, scale: 0.98}, {turn: 2, scale: 1}, {turn: -4, scale: 0.96}, {turn: 3, scale: 0.99},
  ],
  onigiri: [{turn: 0, scale: 1}, {turn: 3, scale: 0.98}, {turn: -1, scale: 0.99}, {turn: -4, scale: 0.97}],
  candy: [
    {turn: 0, scale: 1}, {turn: 7, scale: 0.97}, {turn: -4, scale: 1}, {turn: 5, scale: 0.94},
    {turn: -7, scale: 0.97}, {turn: 3, scale: 1}, {turn: -5, scale: 0.95}, {turn: 4, scale: 0.98},
  ],
  orange: [{turn: 0, scale: 1}, {turn: 6, scale: 0.97}, {turn: -2, scale: 0.99}, {turn: -6, scale: 0.96}],
};

/** The pose at a frame: held for a whole step, and frame N is step 0 again. */
export const productPoseAt = (product: StickerProduct, {frame, frames, seconds}: Clock): StickerPose => {
  const table = PRODUCT_POSES[product];
  return table[stepAt(frame, frames, stepsPerLoop(seconds)) % table.length]!;
};

const stickerArt = keepArt('sticker', (product: StickerProduct) => {
  const {scale, tilt, contour, options} = STICKER_RESTS[product];
  const draw = () => placeCentred(product, 0, 0, scale, tilt, contour, options, null);
  return {shadow: silhouette(YELLOW_DARK, draw), body: draw()};
});

export const stickerAt = (product: StickerProduct, clock: Clock) => {
  const {x, y} = STICKER_RESTS[product], {turn, scale} = productPoseAt(product, clock), art = stickerArt(product);
  return group(x + STICKER_SHADOW, y + STICKER_SHADOW, tidy(turn), tidy(scale), art.shadow) + group(x, y, tidy(turn), tidy(scale), art.body);
};
