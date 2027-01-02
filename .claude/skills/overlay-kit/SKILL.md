---
name: overlay-kit
description: >
  Builds an overlay kit (chat boxes, text blocks, webcam and screen frames, with themed ornaments)
  for a background that already exists in this repo, the way the four Halloween kits were built:
  the files a kit needs, the numeric rules every kit keeps, the checks, the owner's checkpoint and
  the delivery chain up to the listing page. Use when the owner asks for a kit, an overlay pack or
  ornaments for a background ("faz o kit do fundo de Natal", "kit de overlay para o <fundo>",
  "ornaments for <background>"), or before planning or estimating one. It does not make the
  background itself, does not upload to Etsy, and does not merge or push without the owner's yes.
---

# Overlay kit for a background

A kit is one background plus matching overlays: `ChatLoop`, `BlockLoop` and `BorderLoop` with a theme preset each and an ornament set drawn from the background's own art, shipped as one pack. The Halloween round spent 2.6M tokens mapping the engine before the first line of code; this skill and `references/engine.md` are that map. What still costs a round per kit is looking at the background's art, which no recipe replaces.

## Before anything

1. Read, in this order: `references/engine.md` (the engine, the invariants and where each thing lives), `docs/kits-halloween.md` (the worked example: deliverables, presets table, phase decisions), the background's own page in `docs/themes/`, and `docs/overlays.md` (Ornaments, Themes). The code wins over every doc: check an id, a symbol or a preset value in `src/`, `presets/` and `packs/` before copying it (README, Known pitfalls).
2. Visual reference first: `~/obsidian/Visual Ref/<theme>/`, built if missing, and the background's stills (`npm run stills`). Pick the motifs from the background's artwork; product art is code only. Licensed photos for the reference come from `npm run reference -- search <query...>` and `npm run reference -- fetch <list.json> --out ~/obsidian/Visual Ref/<theme>/` (Wikimedia Commons and Openverse, with the licence, creator and page of each file in `sources.json`), never from a script of your own: it sends the store's contact in the User-Agent, never a personal e-mail, and refuses a file without an allowed licence and a folder git would track. When Openverse blocks this machine, the command says until when and goes on with Commons (`--source both`, the default): work with what Commons has, never retry by hand. Both need the network, which the Codex sandbox blocks. In Codex, write the command plain, as `node --import tsx <main checkout>/scripts/reference-search.ts …`, with no environment prefix, redirect or `&&`: a session that added `TSX_DISABLE_CACHE=1` got `fetch failed` in the sandbox, and approving it saved a literal `/bin/zsh -lc` rule good only for that query. When Codex has to ask for permission, propose that command by its absolute path, once, or run the search in Claude Code instead: a permanent rule (`prefix_rule`) with the relative `scripts/reference-search.ts` allows that path in any folder, and a worktree's path dies with the worktree. Say that the session will wait for the answer, in the conversation before asking or in the request's own text: a session that did neither sat waiting for 53 minutes without saying so (HAR-107).
3. Widgets in the composition (owner, 2026-12-22): every overlay, horizontal or vertical, includes widgets in its composition where they fit the concept: chat, alerts, last events, particles, custom blocks and the like. For each widget the overlay implies, ask the owner whether to build a new one or use an existing Cacare.co widget, naming the existing ones that fit (the `se-*` repos in `~/dev/firulas/`); if the owner already decided this for that widget in the session, do not ask again. The exception is "now listening": suggest a popular free third-party widget instead of building one.
4. Show the plan with an estimate (hours, agents, tokens) before starting, by the rulers in `~/obsidian/AI/Harness/Workflows.md` ("Estimativa"). A workflow follows that file, and the owner's yes to run it.
5. Work on a `wip/<theme>-kit` branch, in a worktree when the checkout holds someone else's work.
6. Before the ornament set, show the owner a direction sheet: 2 to 4 directions for the motifs (which pieces of the background's art, palette, density) as captioned stills on one review page, and wait for the pick (AGENTS.md, Art direction before polish). Keep the sheet's job in the main checkout's `.cache/<task>/`, with `outDir` relative to the job (`../../out/review/<date>-directions`): the sheet lands in the main checkout's `out/review/` and outlives the worktree, where the galaxy board of 2026-10-14 was lost with its worktree, and a folder named `<date>-directions` captions the stills D-01 onwards; a draft composition needs the catalog (README, Known pitfalls). Then show a mock of the chosen motifs alone at the kit's size (30 to 60 px, on `chat-standard`, `label` and `webcam-16x9`, real size, on the background and on dark): pastel-cloud failed its first `qa:kit` on clouds that did not read at that size (2026-10-11). When the kit remakes an older pack (an HTML pack, a design file), survey it first, measured from its CSS and code, and draw the mock from that survey: sand-terminal spent two mock rounds on motifs of its own before the owner asked for the old pack's (2026-10-11). Search each name you propose for the pack before the sheet goes out (`"<name>" stream overlay OR OBS OR Twitch`, and the same on Etsy): the caption says the name is free, or brings another one. On 2026-12-28 the owner picked «Night Relay» from the sheet, an OBS scene pack already on sale had that name, and the pack became Late Signal after its branch, worktree, ids and review folder were named.

## Naming

One string is the theme, the pack, the preset suffix and the `KIT_THEMES` entry: `<theme>` (e.g. `halloween-midnight`). The ornament set has its own short id (`midnight`). Ids reach buyers through file names, so they are English and final before the first render.

The name of the pack stays on the cover, the listing, the guide and the file names. It never appears in a piece that goes on air (frame, label, sticker, full screen, background, the plain version included), nor as the default value of a widget field: the stream is the buyer's (owner, 2026-12-29). The first round of Tape Club printed it on the game frame and the full screen piece and used it as the default channel name; the art, the widgets, the proofs and the page were made again.

## Files of a kit

| What | Where |
| --- | --- |
| Ornament set | `src/overlays/shared/ornaments/sets/<set>.tsx`, helpers `<set>-*.ts(x)`; header comment with ratios, caps and slots |
| Registration | the id in `ORNAMENT_CHOICES` (`src/overlays/shared/ornaments/types.ts`), the motifs in the `ornaments` description (`fields.ts:ornamentFields`), the set in `ORNAMENT_REGISTRY` (`registry.ts`) and its name in the harness `REFUSAL` regex (`tests/helpers/ornament-harness.ts`); no set id starts with another one plus `-` |
| Presets | `presets/chat-<theme>.json`, `presets/block-<theme>.json`, `presets/border-<theme>.json` |
| Pack | `packs/<theme>.json`, with `"version": 1` |
| Theme list | `KIT_THEMES` and `KIT_SETS` (theme → set) in `tests/helpers/themes.ts` (and `STATIC_ONLY` if a composition ships as PNG only; a kit without ornaments goes in `BARE_KITS` instead of `KIT_SETS`, with the owner's yes, and extra layout bar colours in `KIT_BAR_COLOURS`) |
| Tests | `tests/ornaments-<set>.test.ts` and `tests/ornaments-harness-<set>.test.ts` (`registerOrnamentHarness`) |
| Docs | the kit's rows in `docs/overlays.md`, the background's page in `docs/themes/` (buyer margin, OBS notes) |
| Listing | `listings/<theme>.md` (`docs/packs.md`, Listing page) |

`references/engine.md` has the exact contract of each one. The tests find a set's kit through `KIT_SETS` (`kitThemeOf`), so a kit theme may have any name; shipped ids are never renamed (engine.md, §2).

## Rules every kit keeps

- The overlay presets take the background's `durationSeconds` and `seed`, so they loop in step (`tests/pack.test.ts` pins them).
- A preset holds no `width`, `height`, `bleed`, `fit` or `guides`, and parses strictly at every size of its kind, alone and merged with each pack item's props.
- A `stills` job that shows kit pieces outside `qa:kit` (a style sheet, a before/after) passes each piece's pack item props too (`ornamentSize` on the labels, `bleed` and `ornamentScale` on the large frames), as `qa:kit` does: the preset alone draws a piece the pack does not ship. On 2026-11-23 the final page of the Sticker Pop box styles showed 36 px ornaments on the labels, against the 24 the pack ships, until the art review diffed it against the approved sheet.
- The stream layout grid is the kit's default scene (`src/stream-grid.ts`: margin 40, gutter 24, the biggest 16:9 game window, a right column with a 16:9 camera over the chat or a tall chat alone, three 120 px bars under the game; owner, 2026-11-25). The camera window is always 16:9 in a new kit (owner, 2026-11-26): the 4:3 pair, `layout-cam` and `layout-chat`, is only for the packs already sold with it (`sticker-pop`). A new kit ships `layout-game`, `layout-cam-16x9`, `layout-chat-lg`, `layout-chat-tall` and `layout-bar` with and without ornaments in every box style, the ornamented items with `{"ornamentReach": 12}` (half the gutter; full-size stickers only on the sides the size has on the margin, `ornamentOpenSides`), and its `qa:kit` and listing scenes are the grid's (`GRID_SCENES_16X9`). The tokens and the sizes live only in `src/stream-grid.ts`; never place a scene by hand.
- Every kind × size has a travelling stroke or a moving fill within ±35 % of the preset's speed (`tests/speed-consistency.test.ts`); `DOCUMENTED_MINIMUMS` stays empty.
- A word drawn as outlines (a font's letters as a `<path>`) says what it reads: `data-text="ON AIR"` on its element or on the group around it. Nothing else can read it, so `test:kit` refuses an outlined word without it, and a path per letter or a word of two letters, which it cannot recognise, needs it all the same.
- Decorative measures are fixed px; ornaments live in the bleed, never over the text area or the window; a motif that does not fit is left out, a hero that fits nowhere refuses the combination with the way out.
- `place()` is pure and returns fresh arrays; `build()` is cheap per frame (the harness runs every frame and half frame).
- The set must also place its hero on sizes the kit does not sell: the harness runs the Twitch panel and both screen frames.
- `lightning` flashes in step only with `HauntedInteriorLoop`, whatever the kit's background.
- Only the numbers in `references/engine.md` (stroke speed floors, caps, bleed per size) are trusted; a new number is measured, then written there.

## Checks

While working, after each step:

```bash
npm run typecheck && npm run lint
npm run test:quick
npm run test:kit -- <set> --sparse          # seconds; narrow with --kind, --radii, --sizes
npx tsx --test tests/ornaments-<set>.test.ts tests/pack.test.ts tests/speed-consistency.test.ts
```

At the end of each phase, its mutation plan follows AGENTS.md, Test (a phase's mutation plan): one mutation that flips or drops each drawing constant or visual parameter the set creates or ports (motif points, tilts, poses, phases, colours, gradient order, signs), listed in the phase SPEC before the implementer starts, run with `npm run mutate -- --plan .cache/<task>/mutations.json`. On 2026-11-22 the Sticker Pop plans were killed in full and the review still blocked three times on an untested tilt, point or sign.

Before showing the owner:

```bash
npm run test:kit -- <set>                    # the whole harness of the set, and the pack's name in no piece
npm run test:kit -- <theme>                  # a kit without an ornament set: the name check alone
npm run render:pack -- <theme> --dry-run     # every file, estimated MiB and minutes
npm run qa:kit -- <theme>                    # stills, contact sheets, light sheet, stream mockups, index.html
```

The name check reads the text of every piece of `packs/<theme>.json` and fails with the piece and the text. A name that is a common word used in another sense goes in `PACK_NAME_EXCEPTIONS` (`tests/helpers/themes.ts`), with the text and the reason. A canvas, a WebGL shader or an image has no text to read: the run lists those pieces as NOT READ, to look at on the sheets. It does not read the widgets, which live in the `se-*` repos: check their field defaults by hand.

Review the sheets on enlarged crops, not by coordinates (AGENTS.md, Visual review). Before a merge: the full `npm test` and `npx tsx --test tests/markup-snapshot.test.ts` (a new pack changes the baseline: `UPDATE_SNAPSHOTS=1` in the same commit).

## Motion proof

When the owner has to judge a motion (a stroke, an ornament, a pace), the first thing they get is a preview made without Chrome, which waits for no render slot:

```bash
npm run preview:motion -- ChatLoop --props presets/chat-<theme>.json --size chat-standard
npm run preview:motion -- BorderLoop --props presets/border-<theme>.json --size webcam-16x9 --from 7 --seconds 2
```

1. Send it named as a preview, in the message as in the file name (`…-preview.mp4`): it settles whether the motion stays, not whether the line is good. It takes 1 to 2 s per drawing, even on a loaded machine; on 2026-12-21 the Chrome proof of a kit waited an hour and a half behind 16 jobs, the preview took five minutes, and the owner dropped the motion on it.
2. Queue the Chrome proof (`npm run render:proof`, `docs/export.md`) only for the motion the owner kept, and check the lines there on an enlarged crop before calling them good.

The limit: Quick Look interpolates `feDisplacementMap`, which Chrome moves in whole pixels, so **jagged thin lines do not show in the preview**. Say so when a piece uses that filter. The command refuses what Quick Look leaves blank (canvas, WebGL, `<Img>`); those pieces go straight to `render:proof`. A preset alone draws a piece the pack does not ship (Rules, above): put the pack item's props in the `--props` file.

## Owner's checkpoint

After the first green `qa:kit`, stop: open the review page it wrote (`index.html` in the review folder, titled with the pack), send the notification and show the mockups and the contact sheets with their captions. No full render, no second round of automated critique and no next phase until the owner answers; without an answer, at most one round. The ship is the owner's. When the owner answers with the board's notes and they ask for one line per item, reply with that list (the item and what changes; a rejection without a comment gets a question) before editing anything.

The ok on the mockups does not release the full render. Before `render:pack` and the listing photos, the owner tests a sample in OBS: one scene, the game frame and one alert, as stills or as a render of those pieces alone, with the widgets saved in the overlay. The same question confirms the name the pack sells under. On 2026-12-29 the owner found Late Signal too busy in OBS after the whole pack, the zip and the photos were done, and 124 of its 125 files were rendered again.

## Delivery, once approved

```bash
npm run ship:pack -- <theme>                 # render:pack, validate:pack, zip:pack, R2 upload, link in state; resumes
npm run qa:kit -- <theme> --video mock-chatting
```

Then, outside this repo: the buyer's guide (`/guia`, from the zip link) and the listing images and video (`/thumb`). Last, write `listings/<theme>.md` and build the page the owner fills Etsy from:

```bash
npm run listing:page -- <theme> --check
npm run listing:page -- <theme>              # out/listings/<theme>/index.html
```

The product note in the vault records the version, the zip bytes and the link; this repo records the code, the listing text and the docs.
