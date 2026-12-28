# Late Signal

A shortwave receiver at the night desk. Graph paper, a dark case, warm paper labels and a selector needle. The display belongs to the broadcaster. There are no names or fixed times in the video.

## Files and placement

The two 1920 × 1080 backgrounds are `desk` under the live grid and `station` under the opening, break and closing titles. Use `LateSignalLoop` with `presets/late-signal-station.json` for the full screen, or `presets/late-signal-desk.json` for the desk. Both are opaque.

The 12 second PNG and WebM kit plan pairs seven chats, eleven blocks and eleven borders with their plain versions. Plain keeps the feed and leaves out the station stamp and selectors. The two screen borders only come in plain. In OBS, use the PNG for a still or the WebM with Loop enabled. Position the box with the sidecar coordinates, subtracting the bleed from each position when placing the file.

- Follow `STREAM_LAYOUT_16X9`. The game box at (52, 82) is 1408 × 792. Fit the 16:9 webcam into the 340 × 192 slot at (1518, 82), with the half-pixel rounding centered. The full-height chat replaces the camera and short chat in conversation.
- The window border extends 42 px above the picture, 12 px to its left, and 18 px to its right and below including the hard shadow. It never paints inside the window. Do not add a mask to the rectangular frames. Crop the camera to a square before applying the round mask. Each screen border reserves 12 px *inside* the canvas.
- The browser chat and latest tickets have their own paper. Use them in the same positions as their video counterparts. The goal fits below the chat log. Turn off its space if the goal goes elsewhere. The scene plate works over the live frame, over the camera as a name tag or over the station. A separate browser source keeps each position independent.

## Artwork and verification

Rectangular camera labels carry a short moving splice. The two game frames keep an open label for the live heading. A selector marks the chat header, nameplate and blank tickets. Six monochrome signs share the 44 px ticket grid. Each subscription month turns a dot into a ray until all twelve are full. The amount alongside continues to show the actual count.

The `radio.ts` helpers, `signs.ts` plates and `tape.ts` drawings under `src/overlays/late-signal` are the single source for the kit and the widget art bundle. The station uses the same paper transport. Each pitch travels 18 px in three eased pulls and the tuner moves out and back in six seconds. The mast lamp and the five radio sectors share a phase. No browser clock drives a video export.

`npm run render:pack -- late-signal --dry-run` plans 125 files. Check `tests/late-signal.test.ts` and `tests/late-signal-art.test.ts`, then inspect `npm run qa:kit -- late-signal` at full size. Pay particular attention to the mast feet, the circular glass edge, the reserved text areas on short tickets and the transparent corners.
