# Packs and delivery

## Packs

A pack is everything a [theme](overlays.md#themes) ships, sold as a zip (see [Delivery](#delivery)): the backgrounds that match it, the chat in every chat size, the blocks in every block size (the round ones included; the Twitch panel as GIF and PNG) and the borders in every border size (the round cameras included), each file as WebM (the loop) and PNG (the still version), plus the masks of the window borders. `npm run render:pack -- <theme> --dry-run` lists every planned file of a pack, so the file count is never written down here. Each pack is described by a manifest in `packs/<theme>.json`, one per theme (`ls packs/`), besides the [background packs](#background-packs). The kits add their own props:

| Pack | Background | Item props |
| --- | --- | --- |
| `halloween-midnight` | `HalloweenLoop` (`halloween-midnight`) | `gameplay` and `webcam-16x9-lg` enlarged |
| `halloween-haunted-mansion` | `HauntedMansionLoop` (`halloween-haunted-mansion`) | `gameplay` and `webcam-16x9-lg` enlarged |
| `halloween-haunted-interior` | `HauntedInteriorLoop` (`halloween-haunted-interior`) | `gameplay` and `webcam-16x9-lg` enlarged |
| `halloween-cobweb` | `CobwebLoop` (`halloween-cobweb`) | `gameplay` and `webcam-16x9-lg` enlarged |
| `vaporwave-horizon` | `VaporwaveLoop` (`vaporwave-horizon`) | `gameplay` and `webcam-16x9-lg` enlarged; `profile` `delivery` |

Each kit ships in two versions. **With ornaments:** the background, the chat in every size, the blocks in every size but the Twitch panel, and the borders of every camera and of `gameplay`; the screen frames are left out, because there the ornaments could only grow by thickening the band over the screen. **Without ornaments:** every size of chat, blocks (the Twitch panel excepted) and borders, the two screens included, with the preset and `"ornaments": "none"`, in the files `<pack>-<size>-plain.<ext>`. The camera masks serve both versions and follow the preset's `radius`. The kits ship no Twitch panel (the owner's call on 2026-10-06). The Halloween kits are documented in [Halloween kits](kits-halloween.md), and `vaporwave-horizon` in its background's page ([Vaporwave](themes/vaporwave.md#overlay-kit)).

The kits after the stream layout grid (2026-11-25; `sticker-pop` the first) also ship its five sizes (`layout-game`, `layout-cam`, `layout-chat`, `layout-chat-tall`, `layout-bar`; [sizes](asset-kinds-and-sizes.md)), with and without ornaments, in every box style; the items with ornaments carry `{"ornamentReach": 12}`, half the grid's gutter, so no sticker of one piece touches its neighbour in the layout; each size opens the sides it has on the scene's margin (`ornamentOpenSides`), where the stickers keep their 36 px, and keeps the others to one small sticker (owner, 2026-11-25). The packs sold before the grid keep their sizes.

On large frames, ornaments in fixed px would look tiny. That is why `gameplay` ships with `{"bleed": 96, "ornamentScale": 2}` and `webcam-16x9-lg` with `{"bleed": 72, "ornamentScale": 1.5}`: the ornaments keep the same proportion as on `webcam-16x9`, and the file gains the margin they need (1632×1002 and 1104×684; the window stays 1440×810 and 960×540). Leave that margin free around the frame in the scene.

An example manifest, smaller than the ones in `packs/` (which ask for every size). `version` names the delivery zip (see [Delivery](#delivery)):

```json
{
  "name": "neon-example",
  "version": 1,
  "items": [
    {"composition": "VaporwaveLoop", "preset": "vaporwave-classic", "formats": ["webm", "png"]},
    {"composition": "ChatLoop", "preset": "chat-neon", "sizes": ["chat-standard", "chat-tall"], "formats": ["webm", "png"]},
    {"composition": "BlockLoop", "preset": "block-neon", "sizes": ["twitch-panel"], "formats": ["gif", "png"]},
    {"composition": "BorderLoop", "preset": "border-neon", "sizes": ["webcam-round"], "formats": ["webm", "png"], "frame": 120}
  ]
}
```

`profile` (optional, `master` by default) sets how hard the pack's WebM and MP4 are compressed (see [Formats](export.md#formats)); a pack switched to `delivery` renders its WebM and MP4 again and keeps its PNG, GIF and MOV. `name` becomes the folder name and the start of every file name (lowercase letters and digits, in words joined by a single hyphen, no hyphen at either end). Each item exports one composition with a preset from `presets/` (without the folder and without `.json`), optional `props` on top of it, the catalog `sizes` (only for chat, blocks and borders; a background with `sizes` is refused) and the `formats`, in the written order. `frame` picks the frame of the item's PNGs and needs `png` in `formats`. `variant` (the same rule as `name`) goes into the item's file names, `<pack>-<size>-<variant>.<ext>`, so the same size can ship twice in the pack (for example, with and without ornaments); in a pack with two or more backgrounds, each background takes its look as the variant (`halloween`, `sticker-pop`; a kit ships one background without a variant unless `tests/helpers/themes.ts` names its variants in `KIT_BACKGROUND_VARIANTS`, with the owner's yes). The variant may not contain the segments `mask`, `background`, `sm` or `lg`, nor make the name pass for another size of the same kind (`fullscreen` with `vertical` would be `fullscreen-vertical`). Parameters merge in this order: preset, item `props`, size and format; only the `bleed` of the item `props` applies above the size, which still fixes the box. Everything is validated before the first render, with the message pointing at the item.

`discardedLayouts` (optional) names the discarded vertical layouts (`single-rect`, `phone-game-bubble`) the pack ships anyway: without it, an item on either one is refused, and it goes in only when the owner asked for that layout by name (see [Vertical overlays](vertical-overlays.md#layouts)).

```sh
npm run render:pack -- neon --dry-run
npm run render:pack -- neon
npm run render:pack -- halloween --only borders/
npm run render:pack -- halloween --only masks/
npm run render:pack -- pastel --only chat-column --overwrite
npm run render:pack -- neon --wait-disk
npm run render:pack -- path/my-pack.json --dry-run
```

`--dry-run` lists every planned file with its dimensions, FPS and frames (or the frame, for PNG), the actual motion speed and whether the file already exists, without rendering anything. `--only <text>` exports only the files whose path contains the text. `--overwrite` replaces finished files. A path ending in `.json` uses that manifest instead of `packs/<name>.json`. For a pack with ornaments, `npm run ornaments:report -- <pack>` lists, also without rendering, each file's motifs with their sizes and the room at their spot, and the motifs a small size drops. The result looks like this: `--wait-disk` makes a run that falls below the [disk floor](../README.md#known-pitfalls), at its start or before a file, wait for space instead of exiting: it writes one `waiting for disk: <free> free, next file needs <need> and 2.0 GiB must stay free` line to its log (standard output; a detached run redirects it to its progress log), gives the render slot back, reads the disk every 5 minutes and, with space again, takes the slot in its queue and goes on where it stopped. Each wait lasts up to 6 hours, then the run exits 1 with the usual message. `ship:pack` always passes it, so its line lands in that pack's step log (`.cache/ship-pack/<pack>-render-pack.log`).

```text
out/packs/neon/
├── manifest.json
├── backgrounds/
│   ├── neon-background.webm
│   └── neon-background.png
├── chat/
│   ├── neon-chat-standard.webm
│   └── neon-chat-standard.png  …
├── text-boxes/
│   └── neon-label.webm  …
├── twitch-panels/
│   ├── neon-twitch-panel.gif
│   └── neon-twitch-panel.png
├── borders/
│   ├── neon-webcam-16x9.webm
│   ├── neon-webcam-16x9.png  …
│   └── neon-fullscreen.webm
├── stickers/            (only kits with loose stickers, e.g. sticker-pop-sticker-star-orange.webm)
└── masks/
    └── neon-webcam-16x9-mask.png  …
```

The folders repeat the Studio's (`stickers/` holds a kit's loose animated stickers, `StickerLoop`), plus `twitch-panels/` for the Twitch panel and `masks/` for the masks. Every file is named `<pack>-<piece>[-<variant>].<ext>`: the piece is `background` for the background, the size id for a catalog overlay (`sticker` for a loose sticker, whose variant is its motif and colour: `sticker-pop-sticker-bolt-yellow.webm`) and `<W>x<H>[-circle]` for a free size; the variant is the item's (`plain`, or the background's look in `halloween`, which has three: `halloween-background-haunted-mansion.webm`). `manifest.json` gathers, for every file, the data of the [position JSON](export.md#position-json) (`canvas`, `box`, `content`, `hole`, `header`, `bleed`, FPS, frames, format, alpha and actual speed), with English keys for tools; each file's standalone JSON is merged into it and removed from the pack folder. Every window border points to its mask in `mask`, and masks have `"role": "mask"`. Each entry also records `propsHash`, the hash of the props the file came from (and of the profile, when it is not `master`): a finished file whose item changed is rendered again. Each entry records the file's `bytes` on disk, and the manifest its `profile`. `manifest.json` stays in the pack folder and never goes to the buyer; each build prunes the entries the full plan no longer has.

### Box styles

A kit may ship its chats, blocks and borders in more than one style, each a full copy of the kit's boxes with presets of its own (`<kind>-<theme>-<style>.json`): the same `sizes` and item `props`, with ornaments and without. The style is a variant, so it goes after the size in the file name, `<pack>-<piece>-<style>.<ext>`, and the twin without ornaments takes `<style>-plain`: `chat/sticker-pop-chat-standard-cream-soda.webm` and `chat/sticker-pop-chat-standard-cream-soda-plain.webm`. The kit's main style keeps the plain names (`<pack>-<piece>` and `<pack>-<piece>-plain`), and there is no folder per style: the buyer folders stay `chat/`, `text-boxes/`, `borders/` and `masks/`. A style name follows the variant rules (a slug that holds no `mask`, `background`, `sm` or `lg` segment and does not make the size read as another one) and should not repeat a background variant of the same kit, or the box would read as that background's. The styles share the masks when their windows keep the main style's radius; a style with another radius adds a mask per window, and then every mask of a size carries its radius in the name (`-mask-radius-<r>`, [Masks](#masks)).

A kit declares its styles in `KIT_BOX_STYLES` (`tests/helpers/themes.ts`), one list of style names per theme, with the owner and the date, like `KIT_BACKGROUND_VARIANTS`; a theme absent from it has one style. `tests/pack.test.ts` then accepts `<style>` and `<style>-plain` as box variants of that kit and holds every style to the main style's items. The only kit with styles so far is `sticker-pop`, with `cream-soda`, `fine-line` and `indigo-pop` (owner, 2026-11-22; [Sticker Pop](themes/sticker-pop.md#four-box-styles)).

### Background packs

Backgrounds also sell alone, apart from the kits, in packs named in one of three ways: `<name>-backgrounds` (a kit series' backgrounds, like `halloween-backgrounds`, or one print in its palettes, like [`galaxy-backgrounds`](themes/galaxy.md#pack)), `background-<name>` (one standalone background, like [`background-wildfire-smoke`](themes/wildfire-smoke.md#pack)) and `series-<name>` (a series of backgrounds). Their items are backgrounds only, with no `sizes`, and the ones shipped so far carry each background as MP4 (it plays anywhere), WebM and a PNG still. The tests find these packs by their names (`BACKGROUND_PACK_FILE` in `tests/helpers/themes.ts`), so a new one is listed nowhere; any other name in `packs/` that is not a theme fails them.

**The background catalog stays at 1920×1080** (owner, 2026-10-24). Every background renders at that size only (the `background` kind's `fixedSize` in `src/kinds.ts`): the standalone background sold on Etsy is a 1080p MP4, 1440p or 4K shows up as an extra in few listings, and 29 files in `src/backgrounds/` write 1920 or 1080 in their code (counted on 2026-10-24), so another output size would be a planned round, not a pack change. `tests/pack.test.ts` checks every file of every background pack at 1920×1080.

### Masks

Window borders come with one mask per window shape, `masks/<pack>-<size>-mask.png`: a PNG the size of the window (640×360 in `webcam-16x9`), with the rounded window in opaque white over transparency. OBS stretches the mask to the camera, so sizes whose windows have the same aspect and the same radius in proportion to the width share one mask, named after the shortest size id and drawn at the widest size. The radius is in fixed px, so in practice only the round cameras share: `webcam-16x9` and `webcam-16x9-lg` keep one each. The border rounds the corners of a rectangular camera on its own up to a radius of about 2.4 times `thickness`; above that, the camera's corners show outside the frame, and the mask solves it. A window with square corners (radius 0) has no mask: it would be one opaque rectangle, which OBS stretches over the whole camera, cutting nothing, so a square-cornered kit ships only the round cameras' (sand-terminal, 2026-10-13). On round cameras the mask is required: `webcam-round-sm`, `webcam-round` and `webcam-round-lg` all use `<pack>-webcam-round-mask.png`, a white disc of 560 px, and it is the mask that turns the rectangular camera round; without it, the camera's corners show outside the ring. In OBS, right-click the camera source, open **Filters**, add **Image Mask/Blend**, choose the **Alpha Mask** type (alpha or color channel; the mask works for both) and point it to the PNG. Place the camera over the border's box (the manifest's `box`, that is, `bleed` px in from the file's corner) and keep the border above it. Since the mask depends only on the window, every theme with the same size and radius uses the same one; if a pack has the same size with different radii, each mask carries the radius in its name (`<pack>-webcam-square-mask-radius-200.png`). Screen frames need no mask. Outside a pack, the mask comes from `mask: true` in a JSON and bleed 0, for example `npm run render:png -- BorderLoop --props mask.json --size webcam-square --bleed 0`, with `{"mask": true, "radius": 24}` in `mask.json`, with the same `radius` as the border (24 is the pastel theme's; neon uses 16, glass 20, halloween and halloween-midnight 12, halloween-haunted-mansion 10, halloween-haunted-interior 8 and halloween-cobweb 38); the file is named `out/BorderLoop-webcam-square-mask.png`. On the round camera the radius does not matter: `npm run render:png -- BorderLoop --props mask.json --size webcam-round --bleed 0`, with `{"mask": true}`, produces the disc `out/BorderLoop-webcam-round-mask.png`.

### Build

The builder uses a single bundle and exports one file at a time. Finished files are skipped (`already exists, skipping.`), and `manifest.json` is rewritten after every file: if the build stops midway, run the same command again and it picks up where it stopped. The pack's in-progress renders go to `out/.scratch/packs/<name>/`, outside the pack folder; the leftovers of an interrupted build (including `.asset-render-*` folders inside the pack, from earlier versions) are deleted at the start of the next build, and `--dry-run` reports how many there are. Before starting, it checks free disk space and refuses below 3 GiB; before each file, it stops below 2 GiB, saying how much there is and how to resume (the floor is the same for every render, in `scripts/disk.ts`).

The manifests ask for `webm` and `png` on every item, except the chat and borders of `halloween-haunted-interior`, which ship as `png` only (the animated ones aliased badly; owner, 2026-10-07), and the Twitch panel, which ships as `gif` and `png` in the classic themes and as `webm` and `png` in the Halloween kits (the owner chose WebM on 2026-10-03, when the ornamented midnight GIF reached 2,972,501 B, over the 2.9 MB Twitch takes; the panel editor itself takes only JPG, PNG and GIF, so the WebM is the OBS overlay and the PNG the profile panel). MOV is optional because the files are huge (see [Formats](export.md#formats)): to deliver the editing version, add `"mov"` to the `formats` of the items that need it, preferably in a separate manifest, and check the total with `--dry-run` before rendering:

```json
{"composition": "BlockLoop", "preset": "block-neon", "sizes": ["lower-third", "title"], "formats": ["webm", "mov", "png"]}
```

## Delivery

The buyer gets one zip per pack, never the pack folder. A pack is ready when `render:pack`, `validate:pack` and `zip:pack` pass:

```sh
npm run validate:pack -- halloween-midnight      # reads every file back against the plan; writes only its report
npm run zip:pack -- halloween-midnight --check   # every check, compared with the existing zip; writes nothing
npm run zip:pack -- halloween-midnight           # writes out/deliveries/halloween-midnight-overlay-pack-v1.zip
```

- **What `validate:pack` proves.** It runs the zip checks below, then reads every planned file back with ffprobe (packets counted, nothing decoded) and decodes its first frame: the codec of its format, the planned width and height, FPS, frame count and duration (half a frame of slack), no audio, alpha where the shared rule asks for it (the VP9 `ALPHA_MODE` tag and at least one transparent pixel) and full opacity elsewhere, a GIF that loops forever, and a Twitch panel in GIF or PNG at most 2,900,000 B (Twitch takes panels up to 2.9 MB, read as decimal megabytes; `scripts/pack-validate.ts`). Every problem is listed at once, with exit 1. It renders nothing, so it does not wait for the render slot. The report, with the bytes of every file and the totals per format, goes to `out/.scratch/validation/<pack>-pack.json`. `validate:exports` samples the compositions; only `validate:pack` reads what is sold.
- **What goes in.** Exactly the files of the whole plan, the same list as `--dry-run`, masks included; the list never comes from the folder or the manifest. `manifest.json`, `preview.html` and any other loose file stay out (loose files are listed as a warning; `.DS_Store` and `._*` pass in silence). There is no root folder: the entries are the pack's folders (`backgrounds/`, `chat/`, `text-boxes/`, `twitch-panels/`, `borders/`, `stickers/`, `masks/`), files only, and "Extract all" makes the folder named after the zip.
- **What it refuses, writing nothing.** A missing, empty or linked planned file (`Missing N planned files in out/packs/<name>: … Run npm run render:pack -- <name> to finish the pack.`); a file whose first bytes are not its format; a manifest that is not the plan's (another name, missing or stale entries, a mask not recorded as one, a props hash missing or other than the plan's); a name outside the buyer rule (`<folder>/<pack>-<piece>[-<variant>].<ext>`, the pack's own name first, at most 100 characters, unique regardless of case; the plan already refuses such a name, so `--dry-run` and `render:pack` stop on it before any render); signs of an interrupted build (sidecars, `.asset-render-*`, `manifest.json.tmp`); a file that changes while the zip is read; a zip of 4 GiB or more (`The pack is over 4 GiB: ZIP64 is not supported; split the formats into another pack.`); and less free disk than the zip plus 1 GiB. The one change a refused run makes is clearing the partial file of an interrupted write (see Safe write); `--check` leaves even that.
- **Same files, same zip.** Entries are stored without compression (WebM, PNG and GIF are compressed already), dated 1980-01-01 00:00, mode 0644 and sorted by the bytes of their path, so the same files give the same zip, byte for byte. A new render does not give the same bytes, so the sha256 names the version that was sold: `Zip: out/deliveries/<pack>-overlay-pack-v<N>.zip, N files, X MiB, sha256 …`, or `Already up to date.` when nothing changed.
- **Safe write.** The zip is written to `out/deliveries/.<pack>-overlay-pack-v<N>.zip.partial`, flushed, read back (name, size, CRC and offset of every entry) and only then renamed over the old one: an interrupted write leaves the old zip as it was, and the next run without `--check` removes the partial file before its checks.
- **`--check`** exits 0 when the zip is up to date, 2 when there is none or it differs, and 1 when a check fails.
- **Size and time, before the render.** `npm run render:pack -- <pack> --dry-run` ends with the estimated MiB and minutes per variant and for the whole plan, and what is left to render, from the halloween-noite render measured on 2026-09-26 (`scripts/pack-estimate.ts`; mp4 and mov are not measured yet). The zip weighs what the files weigh, since it stores them uncompressed. `zip:pack` has no `--dry-run`.
- **Version.** The zip is `<pack>-overlay-pack-v<N>.zip`, N being `version` in the manifest, and the guide is `<pack>-guide-v<N>.pdf`: the Mac, the external drive, R2 and the listing can then be checked to hold the same delivery (decided 2026-10-07). Raise N by hand whenever the zip content changes; `zip:pack` and `ship:pack` refuse a manifest without it.
- **Where it goes.** A kit is about 1 GB and an Etsy listing takes 5 files of 20 MB, so the zip goes to R2 and its link goes into the pack guide, the only file of the listing. `npm run ship:pack -- <pack>` uploads it to `packs/<pack>/<sha8>/<pack>-overlay-pack-v<N>.zip` and requests the public link before recording it, so a link that does not serve the zip stops the run. A version already shipped, with nothing local left, is skipped (the same answer `--dry-run` gives); a raised version ships again; the same version on R2 under another sha8 is refused, since it means the version was not raised; a version below the one shipped is refused too. A zip of the version already on disk that `zip:pack --check` finds up to date skips the machine wait, `render:pack` and `zip:pack`: only `validate:pack` runs before the upload, so a disk below the render's floor never holds back a finished pack ([Known pitfalls](../README.md#known-pitfalls)). Zips already on R2 keep their names: published guides link to them.
- **Archive.** `ship:pack --delete-local` keeps each shipped version before deleting it: after the checked upload and the record in `state.json`, it copies the zip and `out/packs/<pack>/manifest.json` (the only place each file's props hash lives) to `<root>/<archiveFolder>/delivery/` as `<pack>-overlay-pack-v<N>.zip` and `<pack>-overlay-pack-v<N>.manifest.json`, through a temporary name, checks size and sha256 of each copy, and only then deletes the local zip and pack folder. `archiveFolder` in `packs/<pack>.json` is the vault product note's name (the folder the vault's `arquivar.py` uses); the root is `/Volumes/Sandisk/Projects/Cacare.co`, or `PACK_ARCHIVE_ROOT`, and is never created, so an unmounted drive never becomes a folder on the internal disk. A pack without `archiveFolder`, or a missing root, refuses the whole run before any step (also with `--dry-run`, which prints where each pack would be archived). A file already in the archive with the same bytes counts as archived; other content there is never overwritten; less than the file plus 1 GiB free on the drive stops before the copy. Any archive failure keeps the local zip and folder and exits 1; the upload is already recorded, so running `ship:pack --delete-local` again checks R2, archives and deletes.
- **Next version from the archive.** `npm run render:pack -- <pack> --seed <folder|zip>` copies, instead of rendering, each planned file whose props hash matches the seed's manifest (a pack folder with its `manifest.json`, or a zip with `<zip name>.manifest.json` beside it or `manifest.json` inside); a file already on disk wins over the seed, a different or missing hash renders, and a zip entry that fails its CRC renders with a warning. The dry run marks those files `(from seed)` and sums it up as `seed <path>: N files reused, M to render`; the estimate counts only the files left to render. `--seed` with `--overwrite` is refused. For version 3 of a pack whose version 2 was archived: raise `version`, then `npm run render:pack -- <pack> --seed /Volumes/Sandisk/Projects/Cacare.co/<product>/delivery/<pack>-overlay-pack-v2.zip`, then `npm run ship:pack -- <pack>`.

## Listing video

```bash
npm run qa:kit -- halloween-midnight --video mock-chatting   # out/review/<date>-qa-halloween-midnight/mock-chatting.mp4
npm run qa:kit -- halloween-midnight --video all --dry-run   # the scenes and the pieces still to render
```

- **What it is.** The stream mockups of `qa:kit` (`MOCK_LAYOUTS` in `scripts/stills-job.ts`: mock-chatting, mock-gameplay, mock-screen), animated. A pack with the stream layout grid's sizes gets the grid's chatting and gameplay scenes (`GRID_SCENES` in `src/stream-grid.ts`: the big window with ornaments, its star full size on the margin, then the tall chat and the three bars, or the camera, the chat and the bars); a pack without them, every pack sold before 2026-11-25, keeps the earlier scenes (`LEGACY_MOCK_LAYOUTS`, chosen by `mockLayoutsFor`). Either way: the pack's own `.webm` files composited by FFmpeg at the same box positions, each minus its own bleed, one background loop long, as an H.264 MP4 at 1920×1080. Frame 0 is the still mockup, so the listing cover (made from `mock-chatting-0.png` by the thumbnail generator) and its video start on the same image.
- **Still pieces.** A piece the pack ships only as `.png` (the Haunted Interior's chat and frames, from v1) is held on every frame, as the buyer gets it; a piece shipped as both uses its `.webm`. The `.png` is drawn at the item's `frame` (0 by default): at another frame, frame 0 of the video no longer matches the still mockup.
- **Missing pieces** are rendered first, one `render:pack -- <pack> --only <file>` each, into `out/packs/<pack>/`; a piece the pack plans neither as `.webm` nor as `.png`, or a `.webm` whose loop differs from the background's, is refused with the reason.
- **Loops over 14.5 s** (the thumbnail generator's longest listing video; Etsy takes 15 s) also get `<mock>-listing.mp4`: the first 14.5 s, with the last second faded into the loop's own last second, which runs into frame 0, so the replay does not jump (`scripts/mock-video.ts`).
- **Into the listing:** in the generator's `listings/<pack>.json`, `"video": {"image": 0, "seconds": <loop or 14.5>, "override": {"media": {"src": "<the mp4>", "poster": 0}}}`, then `npm run render -- listings/<pack>.json --video-only` there.
- It takes the render slot for the compositing, and `--frames` does not apply.

## Listing page

```bash
npm run listing:page -- halloween-backgrounds                     # out/listings/halloween-backgrounds/index.html
npm run listing:page -- halloween-midnight halloween-cobweb --name halloween --check
npm run listing:page -- halloween-kit-bundle                      # a bundle: the four kits' guides
```

- **What it is.** The page the owner fills Etsy from: per pack, the listing photos and video with citable captions (`<caption>-01`, `<caption>-V`, `<caption>-G` for the guide), title, price, tags and description with copy buttons, the guide and its download link; plus `<pack>/listing.txt` with the same text and the media it names. `npm run clean` never deletes `out/listings`.
- **The text is versioned** in `listings/<pack>.md`: front matter `pack`, `price` (`US$ 12.99`) and `caption`; sections `## Title`, `## Tags` (comma-separated), `## Description` and an optional `## Before publishing`, shown on the page and never pasted into Etsy. `{{ZIP_SIZE}}` becomes the zip's size as the guide prints it (two decimals from 1 GB, whole MB below). Never write the listing text or its page with a script in `.cache`.
- **The media** comes from the thumbnail generator's `out/<pack>/`: `NN-<template>.jpg` in order, `video.mp4`, and the guide of the shipped zip, `<pack>-guide-v<N>.pdf` (`guide.pdf` for a zip shipped before versioning), with its `.png` preview when there is one. `/thumb` may render in a worktree of the generator, so every checkout `git worktree list` gives (Orca's included) is searched, and the one whose `manifest.json` has the newest `rendered` wins (the main checkout on a tie); the run prints `<pack> media: <folder>` and the older folders. `--thumbs <dir>` reads `<dir>/<pack>/` instead, and `--generator <dir>` names another generator.
- **The zip** comes from `ship:pack`'s `.cache/ship-pack/state.json` (`--state` from a worktree, pointing at the main checkout's): its link and bytes, and its version, which must be the manifest's.
- **A bundle** sells packs already shipped, without a zip or a manifest of its own: front matter `bundle: <pack>, <pack>…` (2 to 5, Etsy's limit of digital files). Its photos and video come from the generator's `out/<bundle>/`; its digital files are the guide of each pack, from that pack's `out/<pack>/` and checked against that pack's zip and manifest as above; `{{ZIP_SIZE}}` is the sum of the zips, and the page captions the guides `<caption>-G1`, `-G2`… `tests/listing-page.test.ts` checks that every pack it names has a manifest.
- **What it refuses**, listing every problem at once and writing nothing: a title over 140 characters, other than 13 tags, a tag over 20 characters, with a character Etsy refuses or repeated, an unknown `{{placeholder}}`, a pack never shipped, a manifest past the shipped version, no photos, more than 20, no video or no guide; for a bundle, fewer than 2 or more than 5 packs, a pack named twice or the bundle itself, and two packs whose guides share a name. `tests/listing-page.test.ts` also parses every file in `listings/`.
