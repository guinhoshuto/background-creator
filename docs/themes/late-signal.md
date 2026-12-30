# Late Signal

A shortwave receiver at the night desk. Graph paper, a dark case, warm paper labels and a selector needle. The display belongs to the broadcaster. There are no names or fixed times in the video.

## Files and placement

The two 1920 × 1080 backgrounds are `desk` under the live grid and `station` under the opening, break and closing titles. Use `LateSignalLoop` with `presets/late-signal-station.json` for the full screen, or `presets/late-signal-desk.json` for the desk. Both are opaque.

Each 12-second WebM has a matching PNG. Seven chats, eleven blocks and eleven borders come with a plain version that omits the radio details. The two screen borders only come in plain. In OBS, use the PNG for a still or the WebM with Loop enabled. Position the box with the sidecar coordinates, subtracting the bleed from each position when placing the file.

- Follow `STREAM_LAYOUT_16X9`. The game box at (52, 82) is 1408 × 792. Fit the 16:9 webcam into the 340 × 192 slot at (1518, 82), with the half-pixel rounding centered. The full-height chat replaces the camera and short chat in conversation.
- The window border extends 42 px above the picture, 12 px to its left, and 18 px to its right and below including the hard shadow. It never paints inside the window. Do not add a mask to the rectangular frames. Crop the camera to a square before applying the round mask. Each screen border reserves 12 px *inside* the canvas.
- The browser chat and latest tickets have their own paper. Use them in the same positions as their video counterparts. The goal fits below the chat log. Turn off its space if the goal goes elsewhere. The scene plate works over the live frame, over the camera as a name tag or over the station. A separate browser source keeps each position independent.

## Artwork and verification

The live desk is graph paper. The station keeps its mast and circular tuning scale. Rectangular frames have a paper label, tuning scale and lamp. Round pieces keep just the top selector. The chat header carries a station mark and lamp. Tickets carry the same mark, with a dial on wide or tall sizes. Leave the bottom rails and screen margins clear. The six event signs share the 44 px ticket grid.

The `radio.ts` helpers, `signs.ts` plates and `tape.ts` drawings under `src/overlays/late-signal` also supply the widget art bundle. No kit export draws a perforated strip. The tuner moves out and back in six seconds. The desk grid and plain edges vary their ink opacity with this cycle. Stroke and fill travel are both zero. The mast lamp and the five radio sectors share a phase. No browser clock drives a video export.

`npm run render:pack -- late-signal --dry-run` plans 125 files. Check `tests/late-signal.test.ts` and `tests/late-signal-art.test.ts`, then inspect `npm run qa:kit -- late-signal` at full size. Pay particular attention to the mast feet, the circular glass edge, the reserved text areas on short tickets and the transparent corners.
