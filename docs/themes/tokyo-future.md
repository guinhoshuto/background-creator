# Tokyo After Rain

`TokyoFutureLoop` is an original empty futuristic Tokyo street: procedural Blender geometry,
rendered and animated with Three.js inside Remotion. The first direction was presented on 2026-10-15; the owner asked to continue on 2026-10-16.
No people, character art, downloaded models, photographs, HDRIs or generated images appear in the scene.

## Build and preview

The connected Sandisk contains the installed Blender. Generate the geometry once:

```sh
npm run build:tokyo
npm run studio
```

The build enters the machine render queue through the vault's canonical `render-slot.ts` CLI.
It creates `public/tokyo/organic/tokyo-city.blend`, `tokyo-city.glb`, `tokyo-signs.json`
and `tokyo-props.json`. The earlier `public/tokyo/` assets remain available to prior reviews.
Those files are ignored and can be regenerated from `scripts/create-tokyo-city.py`.
The `.blend` remains editable; geometry is batched by material to keep draw calls small.

An offline animated review, using the same Three.js scene and the same preset:

```sh
npm run preview:tokyo -- --out out/review/tokyo-future --label TK-06
```

The review embeds the model, lettering and prop anchors, and renderer. Open its `index.html` in a WebGL2 browser.
Playback has pause, frame seeking and fullscreen. A reduced-motion preference starts paused.
For its static image, use the official `npm run stills` runner with composition `TokyoFutureLoop`
and preset `tokyo-after-rain`, naming the still after the review label (`TK-01` by default) in the same output folder.
The offline review shows only `direction: none`: it reads the preset raw, and the preset draws no look. The looks are
seen in the Studio or with `npm run stills` and props that name a `direction`.

After visual approval, export the complete loop with the official exporter:

```sh
npm run render:mp4 -- TokyoFutureLoop --props presets/tokyo-after-rain.json
```

## Scene and motion

- 1920 × 1080, 12 seconds, 60 fps. This composition is opaque; alpha is rejected explicitly.
- 18 detailed street buildings, 39 distant towers, a central tower with luminous rings,
  cables, shop shutters, vending machines, balconies, tanks and air-conditioning units.
  The avenue remains open overhead; the former central footbridge was removed in TK-06.
- 46 original Japanese shop signs, rendered as canvas textures on the anchored model panels.
  Tall blades, short painted plaques and upper storefront signs vary in height, width and finish.
  Canvases are 256 texels wide for a blade, 1024 for a board and 2048 for a board wider than 4 m (`signCanvasSize`).
- Distinct drinks, coffee and locker cabinets, with selection panels, pickup bays, feet and power cables.
  Sloped fabric awnings, divided door curtains, printed notices, grounded crates, planters and menu stands
  give the shops different silhouettes and signs of use. Original print textures are rasterized on the CPU
  before GPU upload; scene and review use the same validated prop anchors.
- Seven rounded paper lanterns have ribbed envelopes (the ribs are the folds of the paper and a soft band per rib in
  its texture, `ribProfile`; separate thin rings dotted at street distance), printed fibres, dark collars, hanging cords
  and wall-mounted brackets. Cream, vermilion and amber finishes share three original textures.
- A real planar reflection of wet asphalt, rendered at half the frame per side: each light smears down the screen toward
  the viewer, long and faint on rough asphalt and short on the irregular puddles, where three crossing ripples move in
  whole cycles per loop and fade before they get finer than three pixels; the far road mirrors more (Fresnel). The sums
  live in `src/backgrounds/tokyo/road.ts`. Asphalt patches and cracks use turned, bent noise; grain and tire wear remain. Rain uses soft, metre-sized streaks with varied fall speeds, exposure lengths, wind drift and depth attenuation. Small roadway impact rings stay at their contact points; every drop completes an integer number of falls per loop.
- TK-07 raises the preset rain from 0.55 to 0.66 while preserving those trajectories. Short impacts
  vary with drop size and use the reflection's exact world-space puddle mask, keeping dry asphalt quiet.
- The rain is drawn to hold in a single frame without a curtain in front of the lens. Each depth layer has its own
  shutter, never shorter than 1/60 s, so a streak covers the fall to its next frame, and a longer streak gives up alpha
  with the square root of its exposure. Near streaks get a wider, softer raster footprint and catch more of the street
  lights; rain away from the signs stays as dark as it was. 32 defocused hero streaks, 6 to 15 m from the lens, come
  last in the layer list (`TOKYO_RAIN_HERO_COUNT`, the first number to lower), so the 1800 drops before them keep
  their seed and trajectory. A contact throws a short upright crown anywhere on the roadway, at 40% of its strength on
  asphalt without standing water; rings stay on the water, larger and with a stroke measured in screen pixels. The
  numbers live in `TOKYO_RAIN_LAYERS`, `TOKYO_STREAK`, `TOKYO_CROWN` and `TOKYO_RING`
  (`src/backgrounds/tokyo/motion.ts`); the shaders in `rain.ts` are built from them, next to their pure twins. Fall
  speeds are tuned for the 12 s loop (`TOKYO_LOOP_SECONDS`).
  Sparse beads run down nearby sign margins, with one occasional lower-edge drip per panel. The water
  inherits each actual panel transform, preserves its runoff velocity when gravity takes over, and stays
  depth-tested. Lettering, lighting, atmosphere, camera and film treatment remain unchanged.
- World-space procedural concrete stains, worn plaster edges, mineral deposits, ledge runoff,
  sparse cracks, oxidized metal and chipped paint, plus scratched signs and gutter debris.
  Every mask that meets a threshold (chips, plaster, rust, mottling, glass haze and room shade) uses patch noise,
  turned off the street's axes and bent, so worn patches are not squares; runoff and glass trails stay vertical.
  Its TypeScript twin and constants live in `src/backgrounds/tokyo/weather-noise.ts`. Sign wear is sized in metres
  (`SIGN_WEAR`), with rain trails that fade in and out.
  Near windows vary in blinds, curtains, mullions and repairs. Static glass haze and water trails
  modulate both the surface and interior light; shop signs retain their separate illumination.
- Depth-tested low fog layers, cool shadows, warm highlights, saturated wet-road colour,
  soft highlight scatter, a vignette, restrained lens fringe and periodic film grain.
- The street moves on its own, apart from the camera. Lit signs (neon and lightbox) breathe a few percent in whole
  turns per loop, and three of the nearby neon signs are drawn to fail in one or two short bursts of 24 steps a second,
  each burst kept away from the loop seam; a failed sign dims and never goes dark, and its luminous frame in the city
  model follows the panel. The nearest of those tubes, the largest on screen, only breathes
  (`TOKYO_SIGN_LIFE.steadyNearest`): a draw that lands on it is spent and no other sign takes its turn, so two or
  three signs fail, and on the preset seed the two further down the street do. Paper, collars, cord and light of each
  lantern hang from a pivot where the cord meets the
  bracket and swing in whole swings per loop, neighbours out of step. The two bundles of overhead cables sway in the
  vertex shader of the metal batch, inside the boxes that hold only cables, with a weight that is zero where the box
  ends. Steam leaves the three manhole covers and a shop vent on each side in puffs that rise, widen and fade, and
  start again at zero opacity; the eight puffs of a source start an eighth of a rise apart, and their colour is the
  palette's steam role times `TOKYO_STEAM.gain`. `signFlicker` scales the signs and `wind` the lanterns and cables; at 0 they stand as
  they did before. The numbers live in `TOKYO_SIGN_LIFE`, `TOKYO_LANTERN_SWAY`, `TOKYO_CABLES` and `TOKYO_STEAM`
  (`src/backgrounds/tokyo/motion.ts`); bursts and pendulum periods are in seconds, so both callers of the scene pass
  the loop length (`loopSeconds`: frames divided by fps), which the rain uses too.
- Lit rooms: `litWindows` (0 to 1, default 0.3) is the share of the window panes above the shops with a room light
  on; at 0 the facades stay as dark as the model. Each glass mesh carries the centre and half-height of its panes
  (`tokyoPaneAttribute`), and a hash of that centre picks the lit rooms, one of three lamps (`palette.windows`:
  tungsten, pale warm and cold fluorescent, derived from the warm and cool palette roles) and a brightness; the
  light is brighter under the ceiling, shaded at the sill, capped under the bloom threshold and faded where a pane
  is smaller than a pixel. It is static, sits behind the dirt of the glass and does not depend on `weathering`;
  blinds, curtains and frames stay in front of it. Shop fronts and the tower's curtain wall are left out by height
  and size. The numbers live in `TW_PANE` (`src/backgrounds/tokyo/windows.ts`), which also builds the shader text.
- Every animated value derives from the requested frame. Camera, neon, signs, lanterns, cables, water and steam preserve the loop seam.
- `rain`, `atmosphere`, `glow`, `cameraMotion`, `weathering`, `cinematic`, `filmGrain`, `signFlicker`, `wind` and `litWindows` control the scene. `seed` changes the rain distribution, which signs fail and the steam.
  Architecture uses its fixed generation seed.
- `colors` takes exactly three `#RRGGBB` light colours: cool neon, hot neon and warm shop light. The default and the
  preset are the colours baked into the asset (`TOKYO_BASE` in `src/backgrounds/tokyo/palette.ts`), which draw the
  scene exactly as built. Another triple moves each role by its hue, saturation and lightness relative to that base
  and recolours only light: the three emissive neon materials of the model, the tubes, pictograms and tiles of the
  neon, wayfinding and tile signs, the water tint on every sign, the street lights of the signs, the distance haze, the low
  fog sheets, the steam, the light caught by the rain and the shadow and highlight offsets of the grade. Painted
  enamel and lightbox faces, lantern paper and lantern light, prints, `glass_*` window glass, moonlight, concrete
  and metal keep their colours (the far towers' amber neon window panels follow the warm light). A light colour added to the scene takes a role from `palette.ts`, never a new hex literal.
- Street light comes from the signs (`src/backgrounds/tokyo/lights.ts`, `pickTokyoStreetLights`): the luminous signs in front of z -50 (neon, lightbox and tile faces; painted and wayfinding boards give none) group by side of the street and by 15 m of depth into eight point lights, each weighted by face area, brightness and finish (its power is the share of the full weight of 5.5 m² that its faces sum, so one small lightbox tints its wall and does not wash the street colour off it), coloured by the palette roles of its signs (the shares cubed, so the strongest role of a group keeps its colour where a plain mean turns brown) and hung by their wall: 2 m off its signs towards the road, never from behind the facade line, no higher than 4.8 m, in front of the faces. Sky and moon sit 15% under their old level (`TOKYO_AMBIENT`) so that colour shows on the walls. The same list tints the dry asphalt, the low fog sheets and the falling rain, and a soft haze sprite in normal blending sits by each luminous sign in front of z -30, with the face masked out of it so the panel keeps its black (`TOKYO_SIGN_HALO`, by finish). Around a lightbox or a tile sign it is a thin haze. By a tube sign it is the wash of the sign colour on the wall beside it: the sprite passes the face by 1.4 short sides, sits 0.8 of that margin towards the road, where the camera sees that wall, is denser (0.42) and stronger (gain 2), and comes back 0.3 m outside the face so it never lifts the luminous frame. That wash used to be bloom from the frame burning out; now it has a source of its own. All of them follow the level of their signs: a wall dims while its tube sign fails. The number of lights is fixed (twelve with the fill lights below); only the intensity changes. Neon faces draw at 3.2 times their texture (`TOKYO_SIGN_BRIGHTNESS`), so the three tube colours pass the bloom threshold. The luminous frames of the signs keep 0.08 of their body colour under these lights (`TOKYO_NEON_BODY`, applied in the shader of the neon batches of the city model to the vertices tagged as a sign frame): a tube gives light and returns next to none, and at its full body colour the street-side edge of a sign frame burned out to white under the light of its own group. The rest of those `emit_*` batches (awning strips, facade trims, lamp heads, tower rings) keeps its whole body: dimmed with the frames, the awning strips went out and the frame lost 5.8% of its luma. The glare of the two street luminaires the frame shows (the warm one of the mid left and the hot one of the front right) was bloom from a burnt frame too; each is now a soft disc of lit air by its fill light, in the colour of that light, in normal blending and without a depth test (`TOKYO_LAMP_HALO`: place, diameter, opacity and gain per glare). A glare is light on the picture, not a board in front of it: it is thin (opacity 0.7 and 0.3, with the gain making up for it), and the face of every sign within 5 m of its depth that its disc reaches is cut out of its texture as the resting camera sees it, so a sign under a glare stays legible. At its densest a haze or a glare adds opacity x gain of its colour, under the bloom threshold: neither has a burnt core, and neither blinks on its own (a haze follows its sign, a glare is steady).
- Under the sign lights, four steady fill lights keep the street cool on the left and warm on the right (`TOKYO_STREET_FILL` and `tokyoFillLights` in `lights.ts`): they hang where the street lights of the first look hung (x ±7.8 at 4.8 m; z 0, -4, -27 and -48), take the four `lights` of the palette (cool, hot, warm, cool) and never flicker. The front left one leads at intensity 125, where no luminous sign lights the front; the front right one runs at 0.24 of that, so the wall beside the tube of that corner still follows its level; the warm one of the mid left at 0.9, just under the leader, since it alone keeps that stretch amber now that no sign frame burns there (the old amber glare of that stretch was the frame of a sign burning under the street light, not the wall); the far one at 0.15. The sign lights stay local (cut-off 9 m) for the tint near a sign and the flicker. `tokyoStreetLights` joins both lists for the point lights, the asphalt, the low fog sheets and the rain, where a fill light hands over 0.15 of its gain (`spill`).
- Steam draws with the body of its steam role (`steamBody` in `palette.ts`: 80% of the saturation gone, 35% of the way to white), and the three manholes in the middle of the road peak at 0.35 of the shop vents.
- The composition uses ANGLE, linear HDR postprocessing and a restrained bloom before output tone mapping. The film treatment runs after tone mapping; its grain is seeded spatially and varies on a closed cycle, with no frame history.
- Looks (`direction`, default `none`, which builds nothing and changes no pixel): each look is a file in `src/backgrounds/tokyo/directions/` drawn over the finished street, and what two looks share (the sky dome, the distant towers with their window grid and their warning lights on masts, the boxes that glow) lives in `directions/shared.ts`. The preset `tokyo-after-rain` carries `direction: none` and no look; a look comes in through props (a props file with `direction`). The values of the prop are the ids of the table below, and the files keep the numbers of the studies they came from. `district`, the lit district, is finished: no screen and no light of its own on the street (the owner took the three LED screens out on 2026-11-30, with their housings, floodlights and the light they threw); a navy-to-cobalt sky with a low city glow and slow clouds; the central tower with a dense stack of lit floors and a crown of five vertical fins (bars across the crown read as a ladder); the 39 distant towers with 60% of their windows lit and a red light on a mast. There is no roof billboard: the roofs the camera sees give 34 x 70 px at most. `megacity`, the megacity in the distance, is finished: the street gets no screen and no new light; the shared sky takes a violet over the roofs and stronger cyan and amber glows (`TOKYO_D02_SKY`); the central tower carries six thick rings, each held by four spokes (a dark arm with a strip of light under it), a pulse that climbs the stack twice per loop, capped under the bloom threshold (`TOKYO_D02_RING_CEILING`) so no ring lights or loses a halo in one frame, panes on the body, three vertical fins on the crown, a lamp kept under the bloom threshold and one soft beam that turns once per loop (faint, flat on its axis and fading out to its rim, rising from nothing over its first 6 m: `TOKYO_D02_BEAM`, softened at the owner's request on 2026-11-30); three stepped megatowers stand behind the skyline, darker than the central tower, with dim windows and a mast with a warning light, the middle one closing the slit of sky that reaches the street. There is no air traffic (taken out at the owner's request on 2026-11-30). The calm line (`tokyoD02AboveCalm`) keeps warning lights and bright windows out of the centre third of the frame: a distant tower whose light would fall under it gets no light and no mast. `hologram`, the holographic layer, is finished: no screen, no new street light and no lit window in the distance; the shared sky is held back (`TOKYO_D03_SKY`); six translucent sheets of lettering hang over the pavement beside the tall facades, each thrown by an emitter (a dark arm on a plate bolted to the wall, with a lit strip where the sheet starts) whose thickness grows with the distance from the camera so the far ones still read as held (`tokyoD03ColumnRig`); a bright head runs down each column of letters a whole number of times per loop, over letters that stay readable; four bands of lettering turn around the central tower, each thrown by a projector collar on the tower through a cone of light (`tokyoD03BandProjector`, `tokyoD03BandMesh`); there are no drones (taken out at the owner's request on 2026-11-30). The lettering is a 5 x 7 dot font of generic words (`TOKYO_D03_GLYPHS`, `TOKYO_D03_WORDS`: whole words only, never a cut one), written once into a small texture at creation (`tokyoD03Atlas`); nothing blends additively. `tests/tokyo-direction-d01.test.ts` covers the layout, the loop and the rules of `district`, the shared parts and which look each value builds; `tests/tokyo-direction-d02.test.ts` covers `megacity`; `tests/tokyo-direction-d03.test.ts` covers `hologram`.

  | Name for the buyer | `direction` | File | Test |
  |---|---|---|---|
  | Neon District | `district` | `directions/d01.ts` | `tests/tokyo-direction-d01.test.ts` |
  | Megacity | `megacity` | `directions/d02.ts` | `tests/tokyo-direction-d02.test.ts` |
  | Hologram | `hologram` | `directions/d03.ts` | `tests/tokyo-direction-d03.test.ts` |

  The study numbers `d01`, `d02` and `d03` were the values until 2026-11-28 and are refused now: the schema answers with the four values to use.

## Provenance

Geometry and shaders were authored as code for this project. Research photographs informed only
street density, the hierarchy of signs and the wet-road lighting; no reference pixels or branding
are included: [Shai Pal, Shinjuku](https://unsplash.com/photos/tokyo-crosswalk-i0Hh5-BPzy0),
[Pema G. Lama, Tokyo at night](https://unsplash.com/it/foto/persone-che-camminano-per-strada-durante-la-notte-995jo39qpI0).
The reference note is in the vault's `Visual Ref/Future Tokyo/`.
Four owner-supplied references from 2026-10-19 informed the denser signs, warm shop lighting,
paper lanterns and everyday street objects in TK-05. They remain in that reference folder;
their pixels, characters and brands are not included in the scene.

Three.js uses its official [Reflector](https://threejs.org/docs/pages/Reflector.html)
and [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html).
