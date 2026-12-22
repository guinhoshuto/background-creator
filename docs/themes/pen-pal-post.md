# Pen Pal Post: stamps, letters and parcel tags

The `pen-pal-post` kit (`packs/pen-pal-post.json`, `profile` `delivery`) is drawn in one look by compositions of its own, not by presets of `ChatLoop`, `BlockLoop` and `BorderLoop`: eight stamps of invented places, a letter for the chat, parcel tags for the labels and alerts, and frames of perforated stamp paper. Every piece uses the colours `C` of `src/backgrounds/pen-pal/stamps.ts` and the same live grain, in darker tones of each fill. No piece carries text: the buyer writes over it in OBS.

| Piece | Composition | Kind | Moves |
| --- | --- | --- | --- |
| Game scene | `PenPalCrowdLoop` | `background` | no |
| Waiting screens | `PenPalMapLoop` | `background` | lightly |
| Chat | `AirmailLoop` | `chat` | no |
| Text boxes and alerts | `ParcelTagLoop` | `block` | only the alert |
| Cameras, game and screen frames | `StampFrameLoop` | `border` | no |
| Loose stamps | `LooseStampLoop` | `sticker` | no |

The scene behind the game stands still, and so do the pieces on top of it (owner, 2026-12-21): only the waiting screens, where no game asks for attention, and the alerts move. A still piece ships as a PNG only.

```sh
npm run render:png -- StampFrameLoop --size layout-game
npm run render:png -- ParcelTagLoop --size layout-bar
npm run render:pack -- pen-pal-post --dry-run
```

## The scene and its thread

`PenPalCrowdLoop` is the crowd of stamps, 1920×1080, in three rows (`BACK`, `FRONT` and `MIDDLE` in `src/backgrounds/pen-pal/crowd.ts`). `MIDDLE` lies under the game, the camera and the letter on the 16:9 layout grid, so it only shows in another layout.

`thread` (on by default) draws the white thread that starts at the letter's stamp, goes round the screen and is tied to the holes of the three bars at x 40, 529 and 1018. It only makes sense with the bars on the grid; the pack ships `scene` with it and `scene-no-thread` for any other layout.

## Waiting screens

`PenPalMapLoop` draws a map of islands with the eight stamps on it and an envelope in the middle, for the streamer's title. `screen` picks the envelope: `starting` (closed, with a stamp and a postmark), `brb` (its back, with the wax seal) or `ending` (open, with the letter coming out). The loop is 12 s: the stamps play small gestures, each in its own phase, the paper plane glides along the route, the compass needle hesitates and the sea marks drift. Nothing that moves enters the title area (`TITLE_AREAS`).

## What each piece carries

- **Letter** (`AirmailLoop`): airmail stripes, a fold and, with `extras`, a stamp in the top right corner and a wax seal in the bottom right one. The text area goes between them. The seal hangs off the sheet with a `bleed` of 44 px or more, so the pack ships the dressed letter with 48; `chat-column` keeps 32, because its file is exactly as tall as the screen, and the seal moves into the sheet. `plain` is the letter without the extras.
- **Tag** (`ParcelTagLoop`): hangs from the top when the box is more than half as tall as it is wide, and lies on its side otherwise. `tone` is the paper (`paper`, `gold`, `sky`), `postmark` the picture stamped on it (`heart`, `star`, `drop`, `none`), and `thread` the loop tied through the eyelet. Round sizes are a filled wax seal, which takes **paper-coloured text only** (`#FBF7EE`, contrast 4.54; the ink gives 2.44).
- **Alert** (`alert: true`, `src/overlays/post/tag-alert.ts`): empty at the first and the last step, the tag swings in from its eyelet, the postmark slams down one second in, holds and leaves. It plays once, so it goes in an alerts widget and ships as a 5 s WebM. It needs a postmark and at least 4 s.
- **Frame** (`StampFrameLoop`): perforated paper round a transparent window, with the four marks and the cancellation above it from 560 px of width on, and two marks below that. `accentColor` paints the line against the window: gold (`#F6AE2D`) on the cameras, coral on the game and the full screens. `shape: circle` is a ring of wax, for a round camera.
- **Loose stamps** (`LooseStampLoop`): one stamp with its shadow on the sticker kind's 304×304 square, all eight at one scale, the tall ones 256 px high.

## Masks

A rectangular window of this kit has square corners and needs no mask. The three round cameras share `masks/pen-pal-post-webcam-round-mask.png`, the white disc every kit ships: `StampFrameLoop` has no mask mode, so its catalog entry names `BorderLoop` as the composition that draws it (`maskComposition` in `src/catalog.tsx`). See [Masks](../packs.md#masks).

## In the tests

The kit is in `ONE_LOOK_PACKS` (`tests/helpers/themes.ts`), not in `KIT_THEMES`: it has no theme presets, no ornament set and no plain twin of every piece, so `tests/pen-pal-pack.test.ts` checks its files one by one in place of the theme packs' matrix. `qa:kit` lays it on the grid with `ONE_LOOK_SCENES` (`src/stream-grid.ts`), one bar of each paper.
