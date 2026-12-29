# Paper Dunes

A moving measurement over a stationary edge. The live grid has two inks on chart paper. Only a new event or message gets a rust index. The small channel mark prints a plain disc over a dotted crest. The coloured disc and three contour bands belong to the full screen.

The internal composition IDs remain `SunSurveyLoop`, `SunSurveyChat`, `SunSurveyBlock` and `SunSurveyFrame` because each ID is part of the render's props hash. The companion widgets import the artwork from `src/overlays/sun-survey/`. The pack, presets and delivery files use `paper-dunes`.

## The print

The pack uses the engine's custom composition path. SunSurveyLoop has two opaque backgrounds, field and horizon. SunSurveyChat, SunSurveyBlock and SunSurveyFrame use the standard named sizes, metadata, validation, alpha handling and guide overlay. Use the matching presets in presets/paper-dunes-*.json. One revolution is 720 frames at 60 fps. The speed report gives zero for fill and outline because neither scrolls. The measuring index moves separately on a cosine, the compass index on a circle. Screen borders are plain, inset 12 px. The regular window starts 42 px below the head and has 12 px side and bottom bands. The 4 px offset shadow and exterior rim use ink at 209/255 opacity so the paper edge picks up the backing. The square corners require no OBS mask. Only a round camera takes the white disc.

On the grid, use the field layer under the sources, then fit the game at (52,82) with 1408 × 792, camera at (1518,82) with 340 × 192 and chat at (1506,320) with 364 × 710. Keep 16:9 input aspect and crop the tiny excess in the even camera box. With the main camera alone, choose the tall chat at (1506,40), 364 × 990. The bars are at (40,920), (529,920), (1018,920), 456 × 112 each. These are box positions. Position the file by subtracting its bleed on both axes. Each layout uses the stream grid in src/stream-grid.ts. The plain chat has an empty header and the decorated chat has a fixed title. The bar's left register ends at 72 px with ornaments. Use the exact content area from the export sidecar.

## The widgets

The companion browser sources bundle art.ts and horizon.ts directly, with fixed lettering from type.ts. Use the widget instead of its duplicate empty video panel. The scene source supplies its own full-screen chart and places the disc using the countdown. The clean horizon video accepts independent text. Header rules at y=57 and y=140 sit above the polar cross at y=177. The disc keeps at least 20 px of space inside the first ring at the start of a break and throughout the video loop. The cuts stay fixed to the horizon. The repeated contour strokes are static copies of a cubic with a 12 px vertical pitch.

The event marks, channel identity and four chat seals all use the same dot and capsule drawings in the kit and browser sources. The two rows of six slots register up to twelve subscription months. The text keeps the full count. On rectangular card, square and list boxes the mark is centered at (42,42), beside the title line.

The buyer guide must require **Refresh browser when scene becomes active** for each countdown source in OBS. The widget also detects a hidden-to-visible page transition. That event has not been verified in the StreamElements frame inside OBS.

The fixed words LIVE, CAMERA and Chat are artwork outlined from IBM Plex Mono Medium and SemiBold and IBM Plex Sans Medium. The fonts are available under the SIL Open Font License 1.1 from [IBM Plex](https://github.com/IBM/plex). Font software is not part of the render or the pack. Stream text uses Google Fonts with system fallbacks. All other artwork is original code.

## Checks

Run the Paper Dunes tests, the markup baseline and the standard checks in AGENTS.md. Preview with `npm run qa:kit -- paper-dunes`. Inspect the light and dark sheets, round clearance, camera caption and the contour spacing after broadcast compression.
