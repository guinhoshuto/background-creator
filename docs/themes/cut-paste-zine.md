# Cut and Paste Zine: scissors, tape and a photocopier

The Cut and Paste Zine kit draws a photocopied fanzine pasted up on a cutting mat: torn newspaper, coloured paper, a black toner sheet, halftone photographs of nothing and strips of tape. It has four compositions of its own, because its boxes are sheets of paper and not a fill with an outline: none of the shared controls for fills, strokes, glow, themes or ornaments ([Overlays](../overlays.md#controls)) exists on them.

| Composition | Kind | What it draws |
| --- | --- | --- |
| `CutPasteZineLoop` | background | The cutting mat with loose paper round its edges, where a sheet falls on a pile now and then; or the waiting screen, with an open zine on it |
| `CutPasteZineChat` | chat | A black toner sheet over pink, blue and newspaper, with its lower right corner torn off |
| `CutPasteZineBlock` | block | A strip with two slips (a small label and the name), a label with one, or a round cutout |
| `CutPasteZineFrame` | border | Paper round a camera, round a game, round a round camera or along the edges of the whole screen |

```sh
npm run render:mp4 -- CutPasteZineLoop --props presets/cut-paste-zine-table.json
npm run render:mp4 -- CutPasteZineLoop --props presets/cut-paste-zine-waiting.json
npm run render:webm -- CutPasteZineChat --size layout-chat-lg
npm run render:webm -- CutPasteZineBlock --size layout-bar
npm run render:webm -- CutPasteZineFrame --size layout-game --bleed 64
```

The code is in `src/overlays/cut-paste-zine/` (the drawing library, one geometry file per kind, one drawing file per piece) and `src/backgrounds/cut-paste-zine/` (the mat, the piles and their falls). Everything is SVG with filters, drawn live: no image files, no `<text>` and no font. The print on the papers is made of blocks of toner that read as columns of text and say nothing. Its letters are drawn by chance, and chance once spelled the start of a slur on the tear of the blue bar: `tame` (`src/overlays/cut-paste-zine/print.ts`) changes one letter of the runs that read as an insult for another as wide. Look at a new print enlarged all the same.

## Twelve drawings a second

The pack moves like animation shot on paper: 12 drawings a second, 96 in the 8-second loop, each held for 5 frames at 60 fps (`src/overlays/cut-paste-zine/motion.ts`). Nothing slides between two drawings, so the seam check of `npm run stills` reports jumps that are the style itself (README, Known pitfalls).

- **Boxes and frames:** only the photocopy moves. Every copied sheet has four prints of the same drawing, which differ in toner alone, and `copies` sets how many times a second the print changes: `4` (default), `6` or `0` (one still print). The same print never comes twice running, across the seam too. The paper, its shadow and the text area never move.
- **Table:** six sheets, two for each of three piles, fall once each in 8 seconds, seven drawings per fall, one sheet in the air at a time. A sheet lands exactly on its twin, which is then hidden and goes, so the last drawing is the first one and nothing leaves in sight. A shorter loop plays fewer piles: all three from 8 s, two from 5.3 s, one from 2 s, and none below that.

## Options

The background takes `durationSeconds` (8), `seed` (1), `backgroundColor` and `outputFormat`, plus `scene`: `table` (default) or `waiting`. It is always opaque: `transparent: true` is refused. Seed 1 is the approved drawing of both; another seed pushes each loose sheet by up to 8 px and 1.5° and draws new knife marks, and leaves the piles and the zine alone.

The overlays have no `seed` and no `colors`: each piece is one approved drawing in the papers' own palette. Besides the size, the bleed, `guides` and the export fields, they take:

- `copies` (all three): see above.
- `ornamentOpenSides` (all three): the layout sizes set it. On a frame, any side in it picks the version made for the stream layout grid (below).
- `build` (block): `news`, `blue`, `xerox`, `label` or `auto` (default). `auto` picks `news` for the sizes of `layout-bar` and `lower-third` and `label` for the rest, whatever the bleed. `blue` and `xerox` need a box at least twice as wide as it is tall, and every strip needs 240 px of width.
- `shape` (block and frame): `circle` is the round cutout or the round camera, in a square box; a round cutout has no `build`.
- `fit` (frame): `window`, or `screen` for the whole screen.
- `mask` and `radius` (frame): the OBS mask, for the round camera only. The other windows are cut with a knife, with square corners, and need none.
- `alert` (block): `none` (default), `pink`, `blue` or `black`; see [The alert](#the-alert).
- `glow`, `halo` and `depth` (block) exist only because the named sizes set them to 0; any other value is refused.

## Where text goes

All measures are in px from the corner of the box; in the file, add the bleed to x and y.

**Chat.** The messages go on flat toner, the same in all four prints. Light text reads best: `#F4F3EF` on it measures 14.9:1 in the worst 1% of the area.

| Size | Box | Text area |
| --- | --- | --- |
| `chat-compact` | 360×480 | 304×330 at (28, 46) |
| `chat-standard` | 400×600 | 344×426 at (28, 49) |
| `chat-tall` | 400×800 | 344×584 at (28, 60) |
| `chat-column` | 448×1016 | 392×800 at (28, 60) |
| `chat-vertical` | 960×640 | 904×456 at (28, 52) |
| `layout-chat` | 364×646 | 308×460 at (28, 53) |
| `layout-chat-lg` | 364×710 | 308×508 at (28, 58) |
| `layout-chat-tall` | 364×990 | 308×774 at (28, 60) |

**Strips.** A strip has two slips. The position file next to an export holds a single text area (`content`), and it is the one of the name; the slip of the label is only written here:

| Build | Colour of the label slip | Label | Name on `layout-bar` (456×112) | Name on `lower-third` (1200×160) |
| --- | --- | --- | --- | --- |
| `news` | pink `#F3A6BC` | 178×21 at (24, 15) | 310×44 at (30, 51) | 816×92 at (30, 51) |
| `blue` | lime `#CBF03E` | 160×21 at (24, 15) | 258×44 at (30, 51) | 678×92 at (30, 51) |
| `xerox` | blue `#A8CFE7` | 134×21 at (24, 15) | 274×44 at (30, 51) | 720×92 at (30, 51) |

The label slip has the same size and place in every strip. Both slips take dark text: 13.1:1 on the white one and 7.9:1 on the pink one.

**Waiting screen.** Dark text goes on the strip taped across the zine, 1070×184 at (430, 440) on the 1920×1080 screen. The strip lies 1.1° crooked, its right end up; text turned by the same angle looks printed on it, and level text fits too.

**Labels and cutouts.** One text area each, the one in the position file: `width − 128` by `height − 46` at (50, 23) on a label, `width − 84` by `height − 30` at (34, 15) on one lower than 80 px, and on a cutout the square inside its white disc (90, 188 and 296 px at `circle-sm`, `circle` and `circle-lg`).

## The waiting screen

`scene: waiting` is for the starting, break and ending screens: an open zine on the same mat, two photocopied pages stapled at the fold, with a blank strip taped across them. Nothing is written on it. The two pages change print four times a second, like the boxes, and the table's six sheets fall round the zine without touching it (`src/backgrounds/cut-paste-zine/waiting.ts`). The headlines and the columns are made of blocks of toner: when a seed in that file changes, look at the headlines enlarged, since chance once gave two letters no product may carry.

## The alert

`alert` turns a bar of the layout grid into an alert that plays once: a sheet drops on the bar from the foot of the screen, rests with its four prints taking turns, and is pulled off the way it came. The pink sheet has a lime label, the blue one a pink label and the black one a blue label, so three kinds of event can each have its own. The blue sheet reads best over the newspaper bar or the photocopied one: over the blue bar the two papers are the same blue. It covers the words of any of the three bars while it rests.

```sh
npm run render:webm -- CutPasteZineBlock --size layout-bar --bleed 48 --props alert.json   # {"alert": "pink", "durationSeconds": 5}
```

It is drawn for the 456×112 bar alone, with a bleed of 48 and at least 1.34 s; the pack gives it 5 s. The first drawing and the last three are empty, so it ships as WebM and never as a still: a PNG of it is blank without `--frame`, and an MP4 or a GIF is opaque and hides the bar. The file cuts the sheet at its foot as it comes and goes: with a bleed of 48, on the grid's first bar at (40, 920), that edge is the foot of the screen. Anywhere else the cut shows.

| Alert | Label | Name |
| --- | --- | --- |
| `pink` | 126×22 at (36, 22) | 282×40 at (37, 60) |
| `blue` | 140×22 at (44, 22) | 282×34 at (35, 53) |
| `black` | 135×24 at (33, 21) | 280×42 at (38, 55) |

## Frames and the layout grid

A frame's window is the whole box and stays empty in every drawing, its shadow included; on the whole screen the paper stops 66 px from the edges. There are two rectangular frames, and the difference matters:

- **Single** (`webcam-*`, `gameplay`): wide paper on the four sides, up to 48 px with its shadow.
- **Grid** (`layout-game`, `layout-cam-16x9`, `layout-cam`): thinner paper next to the neighbours, so the pieces of the stream layout grid ([sizes](../asset-kinds-and-sizes.md)) keep 4 px or more between their papers. A window 1200 px wide or more gets the game's version, the others the camera's.

**The grid frames want a bleed of 64.** Their top sheets and tape go up to 62 px (game) and 59 px (camera) past the window, and a layout size has 48 px of bleed by its id. With 48, the top sheets and the tape come down by the px that are missing, so the piece still fits its file; from 64 on, it is the approved drawing. A pack gives `bleed: 64` to its `layout-game` and `layout-cam-16x9` items.

`twitch-panel` has no bleed: the label is drawn 12 px in on every side, without a shadow.

## Positions in OBS

On a 1920×1080 scene, the file's top left corner is the box's corner minus the bleed. The boxes are the grid's (`STREAM_LAYOUT_16X9` in `src/stream-grid.ts`).

| File | Box | Bleed | File at | File size | Area for text in the scene |
| --- | --- | --- | --- | --- | --- |
| `layout-game` | (52, 82) 1408×792 | 64 | (−12, 18) | 1536×920 | |
| `layout-cam-16x9` | (1518, 82) 340×192 | 64 | (1454, 18) | 468×320 | |
| `layout-chat-lg` | (1506, 320) 364×710 | 32 | (1474, 288) | 428×774 | (1534, 378) 308×508 |
| `layout-chat-tall` | (1506, 40) 364×990 | 32 | (1474, 8) | 428×1054 | (1534, 100) 308×774 |
| `layout-bar`, left | (40, 920) 456×112 | 32 | (8, 888) | 520×176 | (70, 971) 310×44 |
| `layout-bar-blue`, middle | (529, 920) 456×112 | 32 | (497, 888) | 520×176 | (559, 971) 258×44 |
| `layout-bar-xerox`, right | (1018, 920) 456×112 | 32 | (986, 888) | 520×176 | (1048, 971) 274×44 |
| `layout-bar-alert-*`, over a bar | the bar's | 48 | 32 px left and 48 px above the bar's box: (−8, 872), (481, 872) or (970, 872) | 552×208 | |

The game capture and the camera go on the boxes, under their frames. The bars fit any of the three places. The area for text of a bar is the slip of the name; the label's is in [Where text goes](#where-text-goes).

## The pack

`npm run render:pack -- cut-paste-zine --dry-run` lists every file: 74, as 36 WebM, 2 MP4, 35 PNG and the PNG of the round mask.

| Files | Variants |
| --- | --- |
| Backgrounds, MP4 and PNG | `table`, `waiting` |
| Chat, in the five usual sizes, `layout-chat-lg` and `layout-chat-tall` | none |
| Blocks, in the ten usual sizes and `layout-bar` (newspaper) | none |
| `layout-bar` in the other two papers | `blue`, `xerox` |
| Alerts on `layout-bar`, 5 s, WebM only (the first frame is empty, so a still would be too) | `alert-pink`, `alert-blue`, `alert-black` |
| Frames, for the eight `webcam-*` sizes, `gameplay`, `fullscreen`, `fullscreen-vertical`, `layout-game` and `layout-cam-16x9` | none |

The kit has one look, so no piece has a plain twin. The backgrounds have no WebM: they are opaque, and a WebM would carry no alpha. There is no Twitch panel, no 4:3 layout camera and no GIF. In the `qa:kit` scenes the three bars are newspaper, blue paper and photocopy (`PAPER_BAR_SCENES` in `src/stream-grid.ts`).

Three StreamElements widgets (chat, latest events and alerts) ship with the pack and are kept in a repository of their own; they draw the chat sheet, the bars and the alert sheets from this kit's code.

## Changing a drawing

Each piece was approved as a drawing, and the tests hold the code to it as a string: `tests/cut-paste-zine-art.test.ts` and `-background.test.ts` compare a hash of the markup of every piece, in its four prints, with the one of the approved source (`tests/__snapshots__/cut-paste-zine-*.json`). A change on purpose needs a new look from the owner first, then a new snapshot. `tests/cut-paste-zine-alert.test.ts` does the same with the pink alert: its sheet in the first print and every pose of its 5 seconds. The other prints and the other two sheets have no approved source; the snapshot of the files holds them. `tests/cut-paste-zine-components.test.ts` holds the way from those functions to the file: each component shows the drawing its props and frame ask for, and every named size, both scenes of the background and every print of the zine keep the hash they had when they were last looked at (`UPDATE_SNAPSHOTS=1` writes them again). The waiting screen has one other fingerprint, the pack's, in `tests/__snapshots__/markup.json`: a change of its drawing writes both files again. `tests/cut-paste-zine-pieces.test.ts` measures what every named size draws and fails when paper, tape or shadow leaves the file or enters a window, when a text area is off its slip, or when text on it falls below 12:1 (chat) or 7:1 (blocks).
