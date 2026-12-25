# Sunday Groove: a seventies listening room

The `sunday-groove` kit (`packs/sunday-groove.json`, `version` 1, `profile` `delivery`) is a living room on a Sunday with records on: ink outlines, printed dots and the wallpaper of the [Groove](groove.md) backgrounds. Its chat is the back cover of a record, its text boxes are record sleeves, cards and record labels, and its frames are a wooden TV, molded plastic and a record. It has compositions of its own instead of presets of `ChatLoop`, `BlockLoop` and `BorderLoop`: the overlays are in `src/overlays/sunday-groove/`, the screens in `src/backgrounds/SundayGrooveLoop.tsx` and `src/backgrounds/sunday-groove/`. None of the generic [overlay controls](../overlays.md#controls) (`fill`, `radius`, `glow` and the rest) apply here unless the table below names them.

```sh
npm run render:mp4 -- SundayGrooveLoop --props presets/sunday-groove-break.json
npm run render:webm -- SundayGrooveBlock --props presets/sunday-groove-block.json --size layout-bar
npm run render:webm -- SundayGrooveFrame --props presets/sunday-groove-frame.json --size layout-game --bleed 84
npm run render:pack -- sunday-groove --dry-run
```

## Compositions

| Composition | Kind | Draws | Own controls |
| --- | --- | --- | --- |
| `SundayGrooveLoop` | background | One of three screens of the room, each with a blank place for text | `scene` (`waiting`, `break`, `ending`), `scheme`, `pattern` (`flowers`, `bands`: the wallpaper), `seed` (the falling petals) |
| `SundayGrooveChat` | chat | The back cover of a record, with the record behind it | `scheme`, `ornaments` |
| `SundayGrooveBlock` | block | A record sleeve, a card or a record with a big label, by the box | `scheme`, `ornaments`, `shape` (`rectangle`, `circle`), `tone` (`auto`, `main`, `cool`, `warm`), `alert` |
| `SundayGrooveFrame` | border | A wooden TV, molded plastic, a record or a full-screen frame, by the box | `scheme`, `ornaments`, `fit`, `shape`, `mask`, `radius` (the mask's only) |
| `SundayGrooveSticker` | sticker | One drawing on the kind's 304×304 square | `scheme`, `item` (`flower`, `flower-cool`, `record`, `sleeve`) |

- `scheme` is `orange-teal`, `green-mustard` or `tomato-pink`, the names and the colors of the Groove backgrounds. Nothing takes `colors`, and only the screens take a `seed`.
- Every composition starts at 12 s. An overlay's `backgroundColor` (`#F1AE2B`) is what an MP4 or a GIF shows behind the piece; the wallpaper covers the screens' whole.
- `SundayGrooveLoop` is opaque: `transparent` accepts only `false`.
- `ornaments` is `groove` or `none`; the pack's `plain` files are `none`. `glow`, `halo` and `depth` exist only because the named sizes set them, and accept only 0.
- `ornamentOpenSides` comes from the `layout-*` sizes. With any side in it, a frame takes its grid version, whose flowers grow only towards the scene's margin.
- No text is drawn anywhere.

The drawing modules import neither React, zod nor remotion, so a StreamElements widget can bundle the art.

### Which piece a box gets

| Piece | When | Print |
| --- | --- | --- |
| Record sleeve | A rectangular block at least twice as wide as tall: `label-sm`, `label`, `lower-third`, `title`, `layout-bar` | `main`: rays and a flower; `cool`: a rainbow from the lower corner; `warm`: a big flower. `label-sm`, under 80 px tall, has only the dots at its foot |
| Card | Any other rectangular block: `card`, `square`, `list` | Cream, with a rainbow in two opposite corners |
| Record with a big label | `shape: circle`: `circle-sm`, `circle`, `circle-lg` | Cream label, with a ring in the tone's color |
| Wooden TV | A window at least 1200 px wide: `gameplay`, `layout-game` | Three stripes, speaker cloth, three knobs and a small light on the top band |
| Molded plastic | Any other rectangular window | Main color and a warm lip; cool color and a cream lip when it is not wider than tall (`webcam-square`, `webcam-vertical`) |
| Record | A round window | Three grooves and a warm ring |
| Full screen | `fit: screen`, a 28 px band drawn inwards | Wood, with three stripes on top |

`tone: auto` makes `label` warm, `lower-third` cool and every other size main. An alert is main on both of its sizes. On a card or a record, the tone changes the colors of the print, never the paper.

### Ornaments

| Piece | With ornaments | `plain` |
| --- | --- | --- |
| Chat | A record behind the cover, on the right, and a flower on the lower corner | The cover alone |
| Record sleeve | The record coming out on the right; the text area is narrower | The sleeve takes the whole box |
| Card | A flower on the top right corner | The card alone |
| Record with a big label | A flower on the lower right rim | A light runs on the ring |
| TV | Three flowers: top left, top right and lower left | The TV alone |
| Plastic | Two flowers, top right and lower left; the top right one only on `layout-cam-16x9` | The shell alone |
| Record frame | One flower on the lower right | The record alone |

A full-screen frame and an alert draw the same thing with `groove` and with `none`.

A frame's flowers grow with the bleed, and never enter the window:

| Frame | Flower radius at bleed 48 | At bleed 84 |
| --- | --- | --- |
| `gameplay`, `layout-game` | 25, 22 and 19 | 42, 34 and 26 |
| Plastic cameras | 26 and 26 | 44 and 34 |
| `layout-cam-16x9` | 26 | 44 |
| `webcam-round-sm` | 40 | 44 |
| `webcam-round`, `webcam-round-lg` | 44 | 44, so the pack keeps them at 48 |

The window of every frame is empty on every frame of the loop, in both versions.

## Text areas

In px, from the box's own corner (without the bleed). No ornament covers one; the dots printed at the foot of a sleeve may run under it.

| Size | x, y | Width × height | `plain`, where it changes |
| --- | --- | --- | --- |
| `chat-compact` | 24, 107 | 312×292 | |
| `chat-standard` | 24, 134 | 352×365 | |
| `chat-tall` | 24, 156 | 352×526 | |
| `chat-column` | 24, 156 | 400×742 | |
| `chat-vertical` | 24, 143 | 912×389 | |
| `layout-chat-lg` | 24, 156 | 316×436 | |
| `layout-chat-tall` | 24, 156 | 316×716 | |
| `label-sm` | 16, 9 | 245×46 | 289×46 |
| `label` | 16, 14 | 299×68 | 365×68 |
| `lower-third` | 22, 14 | 902×132 | 1012×132 |
| `title` | 22, 14 | 692×212 | 858×212 |
| `layout-bar` | 22, 14 | 202×84 main, 240×84 cool, 244×84 warm | 279, 317 and 321 wide |
| `card` | 115, 65 | 410×230 | |
| `square` | 101, 101 | 278×278 | |
| `list` | 79, 119 | 322×482 | |
| `circle-sm`, `circle`, `circle-lg` | 46, 88 and 131, both ways | 68, 144 and 218, square | |
| Alert, `layout-bar` | 202, 26 | 232×60 | |
| Alert, `lower-third` | 317, 38 | 861×84 | |

## Text colors

The chat, the cards, the record labels and the `break` and `ending` screens are cream paper: they need dark text. A chat widget with its default white text cannot be read on it (1.2:1). The `waiting` screen is dark glass: cream or white text.

| Scheme | Ink, for text on cream | Contrast on the paper |
| --- | --- | --- |
| `orange-teal` | `#33170C` | 13.5:1 |
| `green-mustard` | `#262310` | 13.3:1 |
| `tomato-pink` | `#34102A` | 13.7:1 |

On a colored sleeve and on an alert's banner, `toneTextColor` (`src/overlays/sunday-groove/sleeve.ts`) picks cream or ink. The second number is over the dots at the sleeve's foot:

| Scheme | `main` | `cool` | `warm` |
| --- | --- | --- | --- |
| `orange-teal` | ink `#33170C`, 4.7:1 and 3.0:1 | cream `#FBE6BE`, 3.3:1 and 5.8:1 | ink, 8.5:1 and 5.8:1 |
| `green-mustard` | ink `#262310`, 5.1:1 and 3.1:1 | cream `#F7EBCB`, 6.4:1 and 9.1:1 | ink, 7.5:1 and 4.8:1 |
| `tomato-pink` | cream `#FCE4D4`, 3.2:1 and 4.9:1 | cream, 7.2:1 and 10.3:1 | ink `#34102A`, 8.5:1 and 6.0:1 |

Under 4.5:1 is for large text only (24 px, or 19 px bold): the main sleeves of the three schemes and the cool one of `orange-teal`.

## The three screens

| Pack variant | Preset | Scene | Area for text (x, y, width × height) | Text |
| --- | --- | --- | --- | --- |
| `waiting` | `sunday-groove-waiting` | A TV on the sideboard, on the flowers | (612, 398) 548×342, inside the glass (589, 375) 594×388 | light |
| `break` | `sunday-groove-break` | A big sleeve with a blank card, its record coming out, and a mug, on the bands | (560, 206) 640×470 | dark |
| `ending` | `sunday-groove-ending` | A rainbow sun behind the sideboard, with a blank disc, on the flowers | (730, 409) 460×270, inside the disc of radius 287.5 at (960, 544) | dark |

Coordinates are px of the 1920×1080 scene. Nothing is drawn in these areas on any frame: a petal whose way down would cross one falls behind the furniture instead, for the whole loop. The presets are in `orange-teal`; the pack sets `scheme` for the other two.

## What moves

Every motion runs whole cycles per loop (`src/overlays/sunday-groove/motion.ts`), so frame N is frame 0 at any duration. The values are for 12 s.

| What | Motion |
| --- | --- |
| Records behind a chat, out of a sleeve, on the screens and in the stickers | 6 turns; the light on them stays still. The record round a camera does not turn: a light runs on its ring |
| Flowers | One petal, 45°, some one way and some the other |
| Rainbows (chat, cool sleeves, cards, the sun and the doors) | One whole set of colors outwards; the outer edge stays |
| Rays of the main sleeves | 2 periods |
| Dots at the foot of a plain `label-sm` | 12 meshes of 11.3 px to the right |
| Light on a frame's stripes, lip or ring, and on the ring of a plain record label | About 72 px/s, fitted to whole turns: 62.7 to 80.2 px/s on the sold sizes |
| Light on the thread of an alert's banner | 49.4 px/s on `layout-bar`, 94.8 px/s on `lower-third` |
| Speaker (screens) | 22 beats |
| Steam of the mug (`break`) | 3 waves, up to 9 px to each side |
| Petals (screens) | 22 petals, one or two falls each |
| Sticker `sleeve` | The record slides in and out once, and the sleeve sways 1.5° twice |
| Alert (`alert: true`, `lower-third` and `layout-bar` only) | Plays once: the sleeve pops in, its record rolls out and the banner slides from behind it, all in 1.25 s; the way back takes 0.8 s. Empty for 0.125 s at each end. It needs at least 3 s; the pack's last 5 s |

## Palette

The colors live in `src/overlays/sunday-groove/palette.ts`, and a test holds them to `presets/groove-flowers-<scheme>.json`.

| Scheme | Ink | Main | Cream | Cool | Warm | Deep |
| --- | --- | --- | --- | --- | --- | --- |
| `orange-teal` | `#33170C` | `#E2611F` | `#FBE6BE` | `#1E8C86` | `#F1AE2B` | `#A93A12` |
| `green-mustard` | `#262310` | `#8A9A35` | `#F7EBCB` | `#4A5A2A` | `#E3A92B` | `#B4552A` |
| `tomato-pink` | `#34102A` | `#E8492F` | `#FCE4D4` | `#7E2B59` | `#F6A84E` | `#F08BA8` |

Shading is a screen of round dots of at least 2 px in the `shades` of the same color, never a gradient, a filter or a blend: WebM and MP4 store color at half the resolution ([Formats](../export.md#formats)), so brightness has to carry the dot. The wood is drawn grain. Judge the dots at 100%.

## Positions in OBS

On a 1920×1080 scene, the file's top left corner is the box's corner minus the bleed. The boxes are the grid's (`STREAM_LAYOUT_16X9` in `src/stream-grid.ts`); every file name ends with its scheme.

| File | Box | Bleed | File at | File size | Area for text in the scene |
| --- | --- | --- | --- | --- | --- |
| `layout-game` | (52, 82) 1408×792 | 84 | (−32, −2) | 1576×960 | |
| `layout-game-plain` | (52, 82) 1408×792 | 48 | (4, 34) | 1504×888 | |
| `layout-cam-16x9` | (1518, 82) 340×192 | 84 | (1434, −2) | 508×360 | |
| `layout-cam-16x9-plain` | (1518, 82) 340×192 | 48 | (1470, 34) | 436×288 | |
| `layout-chat-lg` | (1506, 320) 364×710 | 32 | (1474, 288) | 428×774 | (1530, 476) 316×436 |
| `layout-chat-tall` | (1506, 40) 364×990 | 32 | (1474, 8) | 428×1054 | (1530, 196) 316×716 |
| `layout-bar-cool`, left | (40, 920) 456×112 | 32 | (8, 888) | 520×176 | (62, 934) 240×84 |
| `layout-bar`, middle | (529, 920) 456×112 | 32 | (497, 888) | 520×176 | (551, 934) 202×84 |
| `layout-bar-warm`, right | (1018, 920) 456×112 | 32 | (986, 888) | 520×176 | (1040, 934) 244×84 |

The game capture and the camera go on the boxes, under their frames. The bars fit any of the three places, and an alert bar takes the place of the bar under it.

The scene's edge cuts two flowers on purpose, as in the approved art: 30 px of the TV's top left one and 22 px of the camera's. `gameplay` and the `webcam-*` frames with bleed 84 need that margin free around them to show whole.

The TV's window has 22 px corners and the plastic's 30 px. Each rectangular window has its own [mask](../packs.md#masks), and the round cameras share one, which they need.

## The pack

`npm run render:pack -- sunday-groove --dry-run` lists every file: 459, as 216 WebM, 15 MP4, 219 PNG and 9 mask PNGs. Each scheme has 150 of them, and the masks serve the three. The scheme is the end of every name (`sunday-groove-layout-game-plain-green-mustard.webm`).

| Files, per scheme | Variants, before the scheme |
| --- | --- |
| Backgrounds, MP4 and PNG | `flowers`, `bands` (the Groove backgrounds of the scheme), `waiting`, `break`, `ending` |
| Chat, in the five usual sizes, `layout-chat-lg` and `layout-chat-tall` | none (with ornaments), and `plain` |
| Blocks, in the ten usual sizes and `layout-bar` | none, and `plain` |
| `layout-bar` in the other two tones (the one without a tone is main) | `cool`, `cool-plain`, `warm`, `warm-plain` |
| Alerts, 5 s, WebM only (the first frame is empty, so a still would be too) | `alert` on `lower-third` and `layout-bar`, `alert-cool` and `alert-warm` on `layout-bar` |
| Frames, for the eight `webcam-*` sizes, `gameplay`, `layout-game` and `layout-cam-16x9` | none (at bleed 84, except `webcam-round` and `webcam-round-lg`), and `plain` |
| `fullscreen` and `fullscreen-vertical` | `plain` only |
| Stickers | `flower`, `flower-cool`, `record`, `sleeve` |

The backgrounds have no WebM (owner, 2026-12-22), as in [`groove-backgrounds`](groove.md#pack): they are opaque, and the wallpaper's WebM weighs more than twice its MP4. The kit has no Twitch panel, no 4:3 layout camera and no GIF.

In the `qa:kit` scenes, on the `orange-teal` flowers, the game, the camera and the chat carry ornaments, and the three bars are cool, main and warm (`SCHEME_SCENES` in `src/stream-grid.ts`). The listing is [`listings/sunday-groove.md`](../../listings/sunday-groove.md).
