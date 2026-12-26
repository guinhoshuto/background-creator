# Formats and export

## Formats

| Format | Official profile | Alpha | Where to use it |
| --- | --- | --- | --- |
| WebM | VP9, 60 fps, CRF 0, `yuv420p` or `yuva420p` | Kept when requested | OBS (media and browser source), StreamElements, Streamlabs, Chrome, Firefox and Edge. Safari does not show VP9 alpha |
| MOV | ProRes 4444, 60 fps, `yuv444p10le` or `yuva444p10le` | Kept when requested | Premiere, After Effects, DaVinci Resolve and Final Cut |
| PNG | One RGBA frame (`--frame`, default 0) | Kept when requested | Still version of the overlay, Twitch panels, image editors |
| MP4 | H.264, 60 fps, CRF 1, `yuv420p`, preset `veryslow` | Composited over `backgroundColor` | Any player and social network |
| GIF | 50 fps, global palette of up to 256 colors, `sierra2_4a` dithering, infinite loop | Composited over `backgroundColor` | Twitch panels and places that only take images |

These are the `master` profile, the default and what every pack has shipped with: near lossless and heavy (the Halloween zips weigh 0.5 to 1.4 GB). `--profile delivery` (or `"profile": "delivery"` in a pack manifest) lowers only the CRF of WebM (VP9 CRF 20) and MP4 (H.264 CRF 16); MOV, PNG and GIF come out the same under both profiles. VP9 CRF 20 was measured and fixed on 2026-10-08 (BGC-7): three Halloween midnight WebMs came out 10 to 22 times smaller (a 1080p 12 s background went from 28.5 to 1.3 MiB) at SSIM 0.997 to 0.999, the only visible difference a slightly harder mist edge in a dark sky with its shadows lifted. H.264 CRF 16 was fixed the same day: the same background as MP4 went from 14.3 to 1.9 MiB at SSIM 0.997, with no visible difference even with the shadows lifted.

Every video (WebM, MP4 and MOV) is converted to BT.709 and tagged so, in both profiles (`scripts/color-space.ts`; owner, 2026-12-25, BGC-60), so OBS, browsers and editors show the colors of the PNG. Until then they came out in BT.601 with no tag, and OBS reads an untagged video as BT.709: in three finished Sunday Groove videos a flat color was up to 10 of 255 away from the PNG of the same piece, the wine `(126, 43, 89)` as `(132, 53, 90)`. Packs sold before stay as they are. `tests/color-space.test.ts` sends flat colors through both encoders, the render's and the master's (`scripts/pack-master.ts`), and refuses more than 2 of 255.

The alpha rule is the same in the preview and the export: `transparent: true` only removes the background in WebM, MOV and PNG. MP4 has no alpha channel, and GIF only has 1-bit transparency, on or off, which would jag glows and soft edges; that is why both are always composited over `backgroundColor`. With `transparent: true` in one of those formats, the terminal warns `Transparency composited over <color>.` What the background docs say about transparent WebM applies equally to MOV and PNG.

ProRes 4444 MOV is for editing, not for streaming: it keeps full color and a 10-bit alpha, and the file is huge. One second of `label` (528×144) is about 5.9 MB, and an 8 s full-screen MOV is around 1 GB. For comparison, one second of WebM on a webcam border is about 1.4 MB. The MOV render turns hardware acceleration off, because the system encoder does not write ProRes with alpha.

## Export

Use the official commands to apply the quality presets:

```sh
npm run render:mp4 -- HalloweenLoop --props presets/halloween-midnight.json
npm run render:mp4 -- HauntedMansionLoop --props presets/halloween-haunted-mansion.json
npm run render:mp4 -- HauntedInteriorLoop --props presets/halloween-haunted-interior.json
npm run render:webm -- CobwebLoop --props presets/halloween-cobweb.json
npm run render:webm -- KawaiiLoop --props presets/kawaii-constellation.json
npm run render:mp4 -- SunburstLoop --props presets/sunburst-crimson.json
npm run render:mp4 -- SunburstLoop --props presets/sunburst-sand.json
npm run render:webm -- SunburstLoop --props presets/sunburst-ocean.json
npm run render:mp4 -- VaporwaveLoop --props presets/vaporwave-horizon.json
npm run render:mp4 -- VaporwaveLoop --props presets/vaporwave-classic.json
npm run render:webm -- VaporwaveLoop --props presets/vaporwave-alpha.json
npm run render:mp4 -- DotGridLoop --props presets/dots-classic.json
npm run render:mp4 -- DotGridLoop --props presets/dots-alternating.json
npm run render:webm -- DotGridLoop --props presets/dots-alpha.json
npm run render:mp4 -- CheckerboardLoop --props presets/checkerboard-classic.json
npm run render:mp4 -- CheckerboardLoop --props presets/checkerboard-diamonds.json
npm run render:mp4 -- CheckerboardLoop --props presets/checkerboard-tilted.json
npm run render:webm -- CheckerboardLoop --props presets/checkerboard-alpha.json
npm run render:mp4 -- WebGLLoop --props presets/webgl-aurora.json
npm run render:webm -- WebGLLoop --props presets/webgl-alpha.json
npm run render:mp4 -- GradientLoop --props presets/gradient-aurora.json
npm run render:webm -- ParticleLoop --props presets/particles-alpha.json
npm run render:gif -- GeometricLoop --props presets/geometric-orbit.json
```

`--dry-run` prints the file, its estimated size and the disk the render takes (the frames kept before the encode plus the file), and says whether the disk floor (`scripts/disk.ts`) would refuse it, exiting with code 1 if so; it renders nothing and does not wait for the render slot. The size comes from the master WebM measured for packs, so under `delivery` it reads as an upper bound; MP4 and MOV have no measured size yet.

```sh
npm run render:webm -- HalloweenLoop --props presets/halloween-midnight.json --profile delivery --dry-run
```

You can choose the destination, duration and seed:

```sh
npm run render:webm -- ParticleLoop --props presets/particles-alpha.json --duration 12 --seed 2026 --out out/particles-12s.webm
```

Overlays use the same commands, with the size in `--size` (the ids in [Sizes](asset-kinds-and-sizes.md#sizes)) or in `--width`, `--height` and `--bleed`, in even pixels. `render:mov` produces ProRes 4444 for video editors and `render:png` produces a still frame, frame 0 or the one in `--frame`:

```sh
npm run render:webm -- ChatLoop --props presets/chat-neon.json --size chat-standard
npm run render:mov -- BlockLoop --props presets/block-glass.json --size lower-third
npm run render:gif -- BlockLoop --props presets/block-halloween.json --size twitch-panel
npm run render:webm -- BorderLoop --props presets/border-halloween-cobweb.json --size webcam-round
npm run render:png -- BorderLoop --props presets/border-pastel.json --size webcam-square --frame 120
npm run render:webm -- BlockLoop --props presets/block-neon.json --width 800 --height 120 --bleed 32
npm run render:webm -- --list
```

`--list` shows the compositions of each kind and the catalog sizes, with the box, the final file and the use; `--help` shows every option. A size of another kind is refused with the valid options (`Size card is for text boxes, not chat backgrounds. Options: …`), and backgrounds refuse `--size`, `--width`, `--height` and `--bleed`, because their size is fixed. `--frame` only applies to PNG and must be inside the cycle, from 0 to N−1.

The command's format replaces `outputFormat` from the JSON; `--duration` and `--seed` replace their respective values. The order of precedence is: the `--props` JSON, then the size from `--size`, then `--width`, `--height` and `--bleed`. Without `--out`, the destination follows the kind:

- Backgrounds: `out/<Composition>.<format>`, for example `out/VaporwaveLoop.webm`; with `--props`, the preset name goes at the end: `out/WebGLLoop-webgl-aurora.mp4`.
- Overlays in a catalog size: `out/<Composition>-<size>.<format>`, for example `out/ChatLoop-chat-standard.webm`. This applies when box, bleed, fit and shape match the size exactly (the same 400×400 box gives `webcam-square` or `webcam-round`, depending on `shape`).
- Overlays in a free size: `out/<Composition>-<W>x<H>.<format>`, with the width and height of the box, not of the file: `out/BlockLoop-800x120.webm`; on a circle outside the catalog, the shape goes into the name: `out/BlockLoop-300x300-circle.webm`.

Existing files are kept; add `--overwrite` to replace them on purpose. Before the render, the terminal reports the file dimensions, the number of frames and the effective duration. For overlays, it also reports the actual motion speed, which may differ a little from the requested one because the cycle must close in whole periods (see [How the loop works](loop.md)):

```text
ChatLoop: 464×664, 60 fps, 480 frames (8.000 s).
Actual speed: stroke 163.6 px/s, fill 16 px/s (rounded to whole periods per cycle).
```

### Several short videos in one turn

Each `render:*` takes its own place in the [render slot](../README.md#known-pitfalls)'s queue: on 2026-12-22 a proof of four short videos waited 24, 70, 50 and 26 minutes, one queue per video. `render:proof` renders a list in one process, with one bundle, and enters the queue once:

```sh
npm run render:proof -- .cache/my-task/proof.json --dry-run
npm run render:proof -- .cache/my-task/proof.json
```

```json
{
  "videos": [
    {"name": "chat", "id": "ChatLoop", "format": "webm", "preset": "chat-neon", "size": "chat-standard", "props": {"durationSeconds": 4}},
    {"name": "night", "id": "HalloweenLoop", "format": "mp4", "preset": "halloween-midnight", "props": {"durationSeconds": 4}, "profile": "delivery"}
  ]
}
```

The fields are those of a `stills` job (`name`, `id`, `preset`, `props`, `size`), plus `format` (`webm` by default, `mp4` or `gif`) and `profile` (`master` by default). Each video is the file `render:<format>` makes from the same parameters, position JSON included. They go to `out/review/<date>-<list>/`, or to `outDir`, relative to the list.

The list is checked before it queues. Above 15 minutes of estimated rendering it is refused, with the time of each video and the ways out: shorter videos, a smaller size, or two lists. So are a wrong parameter, two videos with one name and an existing file (`--overwrite` replaces it). The estimate comes from `scripts/pack-estimate.ts`, and a single video can be off by half or three times: the limit bounds the estimate, not the clock. Stills go in `npm run stills`; MOV has no measured time, so it renders alone. A video that fails does not stop the others: the run goes on, ends with code 1 and names it.

### A motion preview without Chrome

`preview:motion` writes an MP4 of one composition to judge its motion while the render slot is busy. Quick Look (WebKit) draws the frames and ffmpeg joins them, so it opens no Chrome and does not enter the slot's queue. macOS only:

```sh
npm run preview:motion -- ChatLoop --props presets/chat-neon.json --size chat-standard
npm run preview:motion -- BorderLoop --props presets/border-pastel.json --size webcam-16x9 --from 7 --seconds 2 --fps 30
```

It takes the parameters of `render:*` (`--props`, `--size`, `--width`, `--height`, `--bleed`, `--duration`, `--seed`, `--out`, `--overwrite`) plus `--from`, `--seconds` and `--fps`. By default it shows one whole loop at 15 fps; a stretch that passes the end goes on from frame 0, so it can show the seam. The file goes to `out/review/<date>-motion-preview/<name>-preview.mp4`. A drawing takes 1 to 2 s on a loaded machine, and one that is held or comes back is drawn once.

It is a look, not a proof:

- Quick Look interpolates an SVG `feDisplacementMap`, which Chrome moves in whole pixels: jagged thin lines do not show in it. Confirm the lines in Chrome with `render:proof`.
- Canvas, WebGL, video and `<Img>` come out blank in Quick Look, without an error, so those compositions are refused. So is a stretch where nothing moves.
- Like every MP4, it sits on `backgroundColor`.

### Position JSON

Every exported overlay gets, next to it, a position JSON with the same name and `.json` at the end (`out/ChatLoop-chat-standard.webm.json`). It says where each thing is inside the file, in pixels from the top left corner, to place the text, the chat widget or the camera without measuring on screen:

```json
{
  "file": "ChatLoop-chat-standard.webm",
  "kind": "chat",
  "size": "chat-standard",
  "canvas": {"width": 464, "height": 664},
  "box": {"x": 32, "y": 32, "width": 400, "height": 600},
  "content": {"x": 51, "y": 101, "width": 362, "height": 512},
  "hole": null,
  "header": {"x": 51, "y": 47, "width": 362, "height": 24},
  "bleed": 32,
  "fps": 60,
  "frames": 480,
  "format": "webm",
  "alpha": true,
  "motion": {"strokeSpeed": 163.6, "fillSpeed": 16}
}
```

`canvas` is the file; `box`, the box; `content`, the area for the messages or the text; `header`, the chat's title area; and `hole`, on the border, the window that stays transparent in every frame. With this file at (X, Y) in the OBS scene, at 100% scale, the chat widget goes at (X + 51, Y + 101), at 362×512. The JSON also records `bleed`, FPS, frames, the PNG's frame (`frame`), the format, whether there is alpha, the actual speed (`motion`) and, in `props`, every parameter used. The standalone command does not produce the border's window mask nor mention it in the JSON: the pack produces it and points to it in `manifest.json` (see [Masks](packs.md#masks) for how to produce it outside a pack). Backgrounds fill the whole screen and have no such JSON.

`guides: true` is for the Studio only: export refuses it with `Turn guides off to export.`, so no file goes out with the checking lines.

### Notes

In PowerShell, if the `npm.ps1` wrapper reads the options as npm arguments, use `npm.cmd` with the same commands (for example, `npm.cmd run render:mp4 -- GradientLoop --duration 8`).

Backgrounds always come out at 1920×1080; chat, blocks and borders come out at the file's size (box + 2·bleed). No format lowers resolution, FPS or quality, and videos use PNG intermediates. GIF is produced by FFmpeg in two passes: analysis of the whole sequence to build the palette, then applying the palette with dithering. The 50 fps cadence uses regular 20 ms delays.

These profiles favor quality and may lead to long renders and large files. GIF has color limits and does not keep partial transparency. MP4 has no alpha channel. Alpha display in WebM depends on the player; a black background in a player does not prove the alpha is missing. The validation command decodes with `libvpx-vp9` to check that channel.

The Studio's manual export dialog allows different settings. Use the commands above to guarantee the official presets. Save the control changes with **Save default props** so the commands use them too, or copy the values into a JSON passed to `--props`. Unsaved changes stay in the preview only. The command's format and the explicit JSON/CLI options win over the saved defaults.
