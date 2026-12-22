# Corner Store: a comic-ink convenience store

The `corner-store` kit (`packs/corner-store.json`, `version` 1, `profile` `delivery`) is a convenience store drawn in blue contour and halftone dots. Its chat is a receipt coming out of a cash register, its text boxes are coupons, snack packs and bottle caps, and its frames are a fridge door and a security monitor. It has compositions of its own instead of presets of `ChatLoop`, `BlockLoop` and `BorderLoop`: the overlays are in `src/overlays/corner-store/`, the background in `src/backgrounds/CornerStoreLoop.tsx` and `src/backgrounds/corner-store/`. None of the generic [overlay controls](../overlays.md#controls) (`fill`, `radius`, `glow` and the rest) apply here unless the table below names them.

```sh
npm run render:webm -- CornerStoreLoop --props presets/corner-store-break.json
npm run render:webm -- CornerStoreBlock --props presets/corner-store-block.json --size layout-bar
npm run render:webm -- CornerStoreFrame --props presets/corner-store-frame.json --size layout-game --bleed 84
npm run render:pack -- corner-store --dry-run
```

## Compositions

| Composition | Kind | Draws | Own controls |
| --- | --- | --- | --- |
| `CornerStoreLoop` | background | The shop, or one of three screens with a blank card | `scene` (`store`, `waiting`, `break`, `ending`), `seed` (what is on the shelves, and the price tags) |
| `CornerStoreChat` | chat | A cash register and its receipt | `ornaments` |
| `CornerStoreBlock` | block | A coupon, a snack pack or a bottle cap, by the box | `ornaments`, `shape` (`rectangle`, `circle`), `tone` (`auto`, `red`, `green`, `cream`, `orange`), `alert` |
| `CornerStoreFrame` | border | A fridge door, a security monitor, a convex mirror, a full-screen frame or a checkered band, by the box | `ornaments`, `fit`, `shape`, `look` (`store`, `checker`), `mask`, `radius` (the mask's only, 8 by default) |
| `CornerStoreSticker` | sticker | One product on the kind's 304×304 square | `product` (`can`, `onigiri`, `candy`, `orange`) |

- Every composition starts at 12 s and keeps `backgroundColor` (`#FFC631`, the wall), which an MP4 or a GIF of an overlay shows behind the piece. In the `break` and `ending` scenes it has no effect: they paint their own wall. Nothing takes `colors`, and only the background takes a `seed`.
- `CornerStoreLoop` is opaque: `transparent` accepts only `false`.
- `ornaments` is `store` or `none`; the pack's `plain` files are `none`. `glow`, `halo` and `depth` exist only because the named sizes set them, and accept only 0.
- `ornamentOpenSides` comes from the `layout-*` sizes. With any side in it, a piece takes its grid version: thinner camera frames, no candy on the register, and the coupon's candy on the bottom edge.
- No text is drawn anywhere. The kit prints icons only (a heart, a star, a coin and a bolt on the seals) and invented products, with no real brand.

### Which piece a box gets

| Piece | When | Colors |
| --- | --- | --- |
| Coupon | A rectangular block at least twice as wide as tall: `label-sm`, `label`, `lower-third`, `title`, `layout-bar`. From 1000 px wide it adds a bar code | red, green, cream |
| Snack pack | Any other rectangular block: `card`, `square`, `list` | red, green, orange |
| Bottle cap | `shape: circle`: `circle-sm`, `circle`, `circle-lg` | red, green, orange |
| Fridge door | A window at least 1200 px wide: `gameplay`, `layout-game` | |
| Security monitor | Any other rectangular window | |
| Convex mirror | `shape: circle` | |
| Full screen | `fit: screen`, a 28 px band drawn inwards | |
| Checkered band | `look: checker`, cameras only, rectangular or round | |

`tone: auto` makes `label` and `square` green, `title` cream, `list` orange and every other size red. The schema refuses a tone the piece does not come in, `alert` on anything but a coupon, and a candy that would cover a coupon's text, each with the way out.

### Ornaments

| Piece | With ornaments | On the `layout-*` sizes |
| --- | --- | --- |
| Receipt | A candy on the register and an orange at the foot of the paper | The orange only |
| Coupon | A candy on the top right corner | The candy on the bottom edge |
| Snack pack | A star seal on the top right corner | |
| Bottle cap | A candy on the lower right rim | |
| Fridge door | The awning, 1.5 px above the glass at its lowest | The awning from the scene's ceiling, 32 px into the window, and a round sign |
| Security monitor | A short arm on a red plate, and a star seal | An arm from the scene's ceiling, no seal |
| Convex mirror | A short arm on a red plate, and a star seal | |
| Checkered band | A star seal | A smaller star seal |

The coupon's own star seal is part of the coupon and stays in `plain`. `label-sm` and `circle-sm` have no room for a candy: with `ornaments: store` or `none` they draw the same thing.

## The background's four scenes

| Pack variant | Preset | Seed | Scene | Area for text (x, y, width × height) |
| --- | --- | --- | --- | --- |
| `store` | `corner-store-background` | 21 | The shelves over a conveyor belt, behind a game | None: products fill the frame |
| `waiting` | `corner-store-waiting` | 33 | A blank receipt coming out of the register, for the starting screen | (676, 228) 568 × 221 and (676, 469) 568 × 304 |
| `break` | `corner-store-break` | 41 | The shop with its lights out, lit by the fridge, and a hanging card | (646, 266) 750 × 506 (`BREAK_TEXT_AREA`) |
| `ending` | `corner-store-ending` | 17 | The shutter coming down, with a notice taped to it | (542, 184) 836 × 408 (`ENDING_TEXT`) |

Coordinates are px of the 1920×1080 scene. Nothing is drawn in these areas on any frame.

The `waiting` receipt has two areas because a dashed rule crosses it, and the paper moves 14 px up and back under text that stays still. The rules sit at y 452 and 776 with the paper at its highest and at 466 and 790 at rest, 5 px thick, so they sweep y 449 to 469 and 773 to 793; the dots under the torn edge end at y 218 at rest, so the area starts 10 px below them. Text can cross the upper rule if a line passing behind it is acceptable: then the area is (676, 228) 568 × 545.

## What moves

Every motion runs whole cycles per loop (`src/overlays/corner-store/motion.ts`), so frame N is frame 0 at any duration. The values are for 12 s.

| What | Motion |
| --- | --- |
| Contour of every chat, block and frame | A second blue runs along the first: 24 px dashes every 48 px, at 48 px/s. It is fitted to whole dashes per outline, so the real speed at the sold sizes is 47.3 to 49.9 px/s. On the door and the full screen it is a thin light line inside the frame |
| Receipt, in the chat and in `waiting` | Three feeds that add up to 14 px, then a slow way back, every 4 s |
| Star seals | One whole clockwise turn per loop; the icon stays upright |
| Awning | A wave from left to right, every 4 s: each scallop follows the one on its left by 0.06 of a cycle, leans 3 px to each side and lifts by up to 9% of its height. It never drops below its rest |
| Register's two lights, monitor's red light, the four lights of `waiting` | A soft blink once a second; the register's two take turns |
| Alert (`alert: true`, coupons only) | The shared alert play (`src/overlays/shared/alert-pop.ts`), eight poses a second: hidden on the first step, in at 0.86, 1.08, 0.98 and 1, held, out at 1.06 and 0.55, hidden on the last. The pack's alerts last 5 s |
| Stickers | Drawn poses, eight a second: a turn of up to 7° and a scale from 0.94 to 1. Frame 0, the PNG, is the rest pose |
| `store` | The belt runs right at 44 px/s, one 528 px period per loop; the price tags swing 4° to each side every 4 s |
| `waiting` | The receipt, its two rules (dashes at 47.5 px/s), the awning, the lights and the seal |
| `break` | The steam from the cup and the stars, every 4 s; two windows of the city each go dark for part of the loop, at different times; the fridge's light fails once a loop, for 0.5 s, in two dips |
| `ending` | The pull ring swings 5° to each side and the light in the shutter's holes runs down row by row, both every 4 s; the awning; the rays behind the sign switch between two sizes, one step a second, the only motion that jumps |

## Palette

The colors live in `src/overlays/corner-store/ink.ts` and are not a parameter: the pieces are drawn for them.

| Color | Base | Shades |
| --- | --- | --- |
| Yellow, the wall and the flat shadows | `#FFC631` | light `#FFDC78`, dark `#E09E12` |
| Red | `#E4391B` | light `#F0634A`, dark `#B3250E` |
| Blue, every contour | `#1D37A6` | light `#4B66CF`, dark `#122475` |
| Cream, the paper | `#FFF4D9` | dark `#F1DDAE` |
| Green | `#3E9B4A` | dark `#2C7638` |
| Orange | `#FF8A1E` | dark `#E36A0C` |
| Ice, glass and metal | `#CFE3F2` | |

The second blue of the running line is `#3350C0` over the blue contour and `#7C93E6` over the light one.

**Text over the pieces.** The receipt, the pack's label, the cap's disc, the cream coupon and the cards of the three screens are cream, so they need dark text: dark blue `#122475` has 12.5:1 on it and dark red `#B3250E` 6.0:1, while white has 1.1:1. A chat widget with its default white text cannot be read on the receipt. On the red and green coupons cream text has 3.9:1 and 3.2:1, enough for large text only (24 px, or 19 px bold).

## Halftone and 4:2:0

Shading is a 45° screen of round dots in a second ink of the same color (`halftone` and `DOT_INK` in `ink.ts`), never a gradient, a filter or a blend. The pitch is 6.4 px, or 7.6 and 9 px on products drawn at 1.25 and 2.2 times their size, with 12 dot sizes. The background sets its own on flat areas: 9 px on the walls, the night windows and the pavement, 8 px on the light box and 7 px in the shadow of the slot in `waiting`.

WebM and MP4 store color at half the resolution on each axis (`yuv420p`, `yuva420p`; [Formats](../export.md#formats)), so detail that differs only in color blurs or disappears. Three rules follow, and a new piece keeps them:

- No dot is under 2 px (`MIN_DOT`).
- A dot is a darker shade of its ground, or a lighter one on dark blue `#122475`, so brightness, which is stored whole, carries it.
- The second blue of the running line is lighter than the contour, not only another hue.

Judge the dots at 100%: a reduced view of a halftone shows moiré that is not in the file.

## Positions in OBS

On a 1920×1080 scene, the file's top left corner is the box's corner minus the bleed. The boxes are the grid's (`STREAM_LAYOUT_16X9` in `src/stream-grid.ts`); the text areas are the layouts' `content`.

| File | Box | Bleed | File at | File size | Area for text in the scene |
| --- | --- | --- | --- | --- | --- |
| `layout-game` | (52, 82) 1408×792 | 84 | (−32, −2) | 1576×960 | |
| `layout-game-plain` | (52, 82) 1408×792 | 48 | (4, 34) | 1504×888 | |
| `layout-cam-16x9` | (1518, 82) 340×192 | 84 | (1434, −2) | 508×360 | |
| `layout-cam-16x9-plain`, `-checker`, `-checker-plain` | (1518, 82) 340×192 | 48 | (1470, 34) | 436×288 | |
| `layout-chat-lg` | (1506, 320) 364×710 | 32 | (1474, 288) | 428×774 | (1534, 398) 300×512 |
| `layout-chat-tall` | (1506, 40) 364×990 | 32 | (1474, 8) | 428×1054 | (1534, 122) 300×784 |
| `layout-bar`, left | (40, 920) 456×112 | 32 | (8, 888) | 520×176 | (188, 937) 240×78 |
| `layout-bar`, middle | (529, 920) 456×112 | 32 | (497, 888) | 520×176 | (677, 937) 240×78 |
| `layout-bar`, right | (1018, 920) 456×112 | 32 | (986, 888) | 520×176 | (1166, 937) 240×78 |

The game capture and the camera go on the boxes, under their frames. A bar in another color and an alert take the same place as the red bar. The two files with bleed 84 reach past the top of the scene on purpose, and the game's past the left too: OBS cuts them at the edge, so the awning and the arm come out of the ceiling. Used anywhere but there, they show a cut awning or arm; `gameplay` and the `webcam-*` sizes are whole on every side.

The door's window has 8 px corners and its frame covers what falls outside them, so the game's mask is optional. The rectangular cameras have square corners and no mask. A round camera needs its [mask](../packs.md#masks).

## The awning over the window

A border's window is transparent in every frame ([Overlays](../overlays.md#ornaments)), and this kit has the one exception, with the owner's yes (2026-12-21): `layout-game` with ornaments, at bleed 84, brings the awning up to 32 px into the window (`AWNING_LIMIT`), contour and sway included, so the top 32 px of the game are covered. The awning only lifts from its rest, so it never goes lower. The layout's `hole` starts below it, at 32 px, and the tests hold the rest of the window empty.

- `layout-game-plain` has no awning and leaves the whole window free: it is the one for a game with its HUD at the top.
- At any bleed below 84 (`CEILING_BLEED`), and on `gameplay`, the awning stays above the glass.

## The pack

`npm run render:pack -- corner-store --dry-run` lists every file: 189, as 96 WebM, 90 PNG and 3 mask PNGs.

| Files | Variants |
| --- | --- |
| Backgrounds | `store`, `waiting`, `break`, `ending`, in this order |
| Chat, in the five usual sizes, `layout-chat-lg` and `layout-chat-tall` | with ornaments, and `plain` |
| Blocks, in the ten usual sizes and `layout-bar` | with ornaments, and `plain` |
| `layout-bar` in the other two colors (the unsuffixed bar is red) | `green`, `green-plain`, `cream`, `cream-plain` |
| `layout-bar` as an alert, 5 s, WebM only (its first frame is empty, so a still would be too) | `alert`, `alert-green`, `alert-cream`, each with its `-plain` twin |
| Frames, for the eight `webcam-*` sizes, `gameplay`, `layout-game` and `layout-cam-16x9` | with ornaments (the two `layout-*` at bleed 84), and `plain` |
| `fullscreen` and `fullscreen-vertical` | `plain` only |
| Checkered cameras, for the eight `webcam-*` sizes and `layout-cam-16x9` | `checker`, `checker-plain` |
| Stickers | `can`, `onigiri`, `candy`, `orange` |
| Masks | `webcam-round` (the three round sizes, mirror and checkered), `gameplay`, `layout-game` |

It has no Twitch panel, no 4:3 layout camera (`layout-cam`, `layout-chat`), no MP4 and no GIF. In the `qa:kit` scenes the game and the camera carry ornaments, the receipt is plain and the three plain bars are red, green and cream (`GRID_SCENES_BAR_COLORS` in `src/stream-grid.ts`). The listing is [`listings/corner-store.md`](../../listings/corner-store.md).
