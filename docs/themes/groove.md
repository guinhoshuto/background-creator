# Groove: seventies wallpaper

`GrooveLoop` is flat seventies wallpaper that moves: solid colour, ink outlines and a halftone screen, painted whole by a WebGL2 shader with no image assets. `pattern` picks one of two prints, both in the same colours:

- **`bands`**: thick outlined bands are born in a slot where the game window sits and flow outwards, round six more centres. The three small centres stand where the big ones meet: without them the flat ground between two centres grew to a 314 px disc of one colour, which changed all at once.
- **`flowers`**: 18 overlapping flowers from 78 to 380 px in radius, big ones behind and small ones in front. Rings are born behind the eye of each flower and open to the tips of its folded petals while it turns, one way or the other. Sixteen flat flowers, one tone over the ground, fill the gaps behind them.

The drawing is data in `src/backgrounds/groove/layout.ts` (bands, centres, flowers, colour schemes), which the shader (`groove/shader.ts`) reads through uniforms.

## Colours

`colors` holds exactly five colours, by their place in the drawing: main, light, cool, warm and deep. `shades` holds the halftone tone of each, in the same order. `backgroundColor` is the ink: every outline, and the ground behind the flowers.

Three sets ship, the same for both prints: `orange-teal`, `green-mustard` and `tomato-pink` (`presets/groove-<pattern>-<set>.json`).

## The loop

Twelve seconds by default. The bands and the rings advance by whole sets, the nearest to one every 6 seconds; the flowers turn by whole petals and the bands' outline breathes in whole circles, the nearest to one every 12 seconds. So frame N is frame 0 at the same speed for any `speed` and duration. The bands move about 47 px per second.

The first frame of seed 1 is the still the owner approved. Another `seed` moves where the flow starts and where in their cycle the rings of each flower stand; the layout stays.

## Controls and render

- `speed` (0–3, default `1`): pace of the motion; `0` holds the picture still.
- `halftone` (0–1, default `1`): size of the printed dots; `0` leaves flat colour.
- `grain` (0–1, default `0.5`): the still paper grain.

With `transparent`, `flowers` leaves the ground between the flowers see-through. `bands` covers the whole frame, so it refuses `transparent` and says so.

```bash
npm run render:mp4 -- GrooveLoop --props presets/groove-flowers-orange-teal.json
npm run stills -- tests/determinism-groove.json
```

## Pack

`groove-backgrounds` (`packs/groove-backgrounds.json`) sells the two prints alone, each in the three colour sets (`orange-teal`, `green-mustard`, `tomato-pink`): six backgrounds, each as MP4 and a PNG still, 12 files, compressed with the `delivery` profile. There is no WebM (owner, 2026-12-22): the bands never ship alpha, and the grain and the printed dots cost VP9 120 to 150 MB a file at `delivery`, against about 60 MB for the MP4, so the zip would pass 1 GB; at a CRF that brings the WebM under the MP4 the grain and the smaller dots are gone. The [Sunday Groove](sunday-groove.md) kit carries the same six, in the same two formats, next to its overlays. It builds and ships like every pack ([Packs](../packs.md)):

```sh
npm run render:pack -- groove-backgrounds --dry-run
```

## What not to undo

- The outline is measured in pixels, by the slope of the field: with a fixed width in field units, the lines pooled into black blots wherever the field flattens.
- The four samples per pixel are averaged in linear light, and the picture is mixed in sRGB, where the colours were chosen.
- The references (`~/obsidian/Visual Ref/Sunday Groove/`) are technique and measurements only; `sources.txt` there says which have no free licence.
