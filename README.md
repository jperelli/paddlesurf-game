# Paddle Surf

A small 3D stand-up paddle surfing game (TypeScript + Vite + Three.js) built around the breaks and people we actually surf with.

Play it at https://paddlesurf.coffee.jperelli.com.ar (deployed from `main` via Coolify).

## Play

```sh
npm install
npm run dev
```

Open the printed URL. The UI is in English or Spanish, following the browser language (`?lang=es` or `?lang=en` forces one; strings live in `src/i18n.ts`). The start screen shows your surfer idling on the board: pick a face (Alfredo, Julian, Ferchu or el Tano, each a real photo laid over a head shaped a little like it), a board and a paddle, type the name for the high scores, then pick the spot from the photo tiles and paddle out. Settings > "Back to the start screen" brings it back.

## Online with friends

On the spot step, **Play online with friends** opens a room at that spot, conditions and session code and
gives a link (`?room=CODE`). Whoever opens it lands in that room, picks surfer, board and paddle and says
**Ready**; everyone sees who is in the lobby and who is still choosing. The one who opened the room starts
it: **Start now**, or **Start when all are ready**. Up to 10 surfers; the link keeps working once the
session is under way, and latecomers are run ahead to where the waves are.

Everyone gets the same waves at the same time: they are deterministic from the session code and follow the
server's clock. Each client simulates its own board and sends its pose 15 times a second over a WebSocket
(`/api/room`, `server/rooms.mjs`); the others are drawn between poses (`src/remotes.ts`). Rooms live in
memory only.

## The game loop

There is one motion model for sitting, paddling, catching and riding: a board of 3.2 m with a person on it, floating on moving water. Nothing decides that a wave is "caught"; the slope of the water pushes, and the board either keeps up or is left behind.

1. **Waiting for the wave.** Waves come in sets: some small ones, then a set that grows and shrinks again. Each set wave breaks first at its **peak** and peels away from there. `←`/`→` turn the board (always to the rider's own left and right, whichever way the board faces), `↑` paddles, `Space` paddles hard and tires you. Wait just outside the break, near the peak.
2. **Catching it.** The wave pushes anywhere on its face, along the arrow drawn on the water: green when the board points along it, red when the push is wasted sideways. Face the beach and paddle until your speed matches the wave's. Near the peak the drop is steep and fast (weight back, or the nose digs in); on the shoulder there is less push. Too slow and it rolls under you.
3. **Riding.** Straight ahead you outrun the wave and lose the ramp, so carve along it and stay on the steep part, ahead of the foam. `↑` puts the weight forward (faster, turns wider), `↓` back (slower, turns tighter), `Space` paddles, `Space`+`↓` drags the paddle as a brake.
4. **End of the wave.** It fades, you ride it to the shore, you slip over the back, or you fall: nose dive, caught rail, hit by the lip, lost balance. A fall ends the run. Points depend on wave size, time on the face, turns and how close to the breaking edge you ride; whitewater pays little.

At Nazaré the waves are too fast to paddle into, so there is a **jet ski**. Tap (`T`, a click, or the ROPE button on a touch screen) to take its rope: it tows you out, waits for a wave and brings you up to its speed. Tap again (`Space` works too) to let go when "NOW: let go!" lights up; too early and the wave rolls under you, too late and the lip lands on you.

Far inside with nothing coming, `R` (or the "Back out" button) takes you back to the lineup.

The instruments:

- **Speed** (bottom): your speed against the wave's while catching it, against the breaking edge's while riding. Keep the needle in the green.
- **Safe / risk ring**: how near a fall is, and which kind.
- **Ramp** (right edge): how high on the wave you are. Green is the part steep enough to carry you.
- **Tips and the push arrow** are part of the hints (`H`).

On phones and tablets an on-screen joystick (drag the knob, diagonals work), POWER button and Hints/Settings buttons replace the keyboard; tap the screen to paddle back out.

The peak hint (two translucent blue arrows above the peak, pointing the ways it peels), the push arrow and the tips are on by default; Settings > Gameplay or `H` hides them. `Esc` opens settings.

## Physics and detail

The simulation (`sim.ts`, `wave.ts`, `bed.ts`, `board.ts`) runs in fixed steps of 1/60 s, two board steps each, and knows nothing about graphics: the same keys give the same ride at every frame rate and quality. What it is based on is written up in `docs/physics`:

- `wave-body.md`: how waves shoal, break and roll on, and the shape of their cross-section
- `floating-board.md`, `planing-board.md`: the board with a person on it, afloat and planing
- `surfing-dynamics.md`: the reference for the mechanics, from catching to falling
- `tow-in.md`: the jet ski at Nazaré, its rope and its pilot
- `water-detail.md`: how the water is drawn, and the quality levels

The water is drawn from a small table with the state of the waves; the graphics card builds the surface, foam and ripples from it. Quality (Settings > Graphics, or `?q=low|medium|high|ultra`) sets the grid, texture layers, spray and pixels. "Auto" picks a level by device, and starts one lower next time if this one turned out too much. While playing, resolution and then spray are turned down when frames run long (`adaptive.ts`).

## Look

The colours and the player are taken from Julian's reference photo and baked in: olive-green wave face, grey-blue deep water, a paddler in a black full wetsuit crouched side-on to the wave, and a red SUP with an orange striped nose and a yellow-green tail. `src/palette.ts` holds the sampled colours and `src/hull.ts` and `src/surfer.ts` build the board and the paddler from them. The paddler is a skinned mesh in real proportions (`src/body-data.ts`) with ready-made textures for the wetsuit, skin and hair (`public/body`, 250 KB, loaded with the game), all baked from MakeHuman (CC0) by `tools/bake-body.py`; `docs/body.md` has the measurements and sources.

It is always golden hour: a session is early in the morning or late in the afternoon, with the sun low over the sea. Every picture is treated like film (`src/film.ts`): grain, darker corners and a warm veil towards the sun. Grain can be switched off in Settings > Graphics.

## Conditions

Every session rolls the day's conditions, shown in the first HUD message: swell arriving straight or at an angle (the crest line is rotated, so one end of the wave arrives first), a longshore current that slowly drifts you sideways while you wait, and wind. Offshore wind tears a plume of spindrift off the crest of a wave that is standing up and carries it out to sea; onshore or cross wind blows the spray the other way. The whitewater edge is ragged and wanders, and the foam behind it thins into patches. `src/conditions.ts` holds the rolls.

## Spots (levels)

Pick the spot on the start screen (photo tiles; `public/spots`) or in settings:

- **San Clemente del Tuyú**: colours from the first photo (olive face, grey-blue water), small waves (0.9–1.3 m), lulls of 3–7 small waves then sets of 4–5. 60% of set waves are A-frames with both pockets, 20% are rights only, 20% lefts only.
- **Chicama, Peru**: colours from the second photo (teal water, blue sky), waves twice the size (1.8–2.6 m), lulls of 1–2 small waves then long sets of 8–10. Every wave peels right only: everything on the left of the peak is whitewater, the only pocket is on the right.
- **Praia do Rosa, Brazil** (Imbituba, Santa Catarina): characteristics from surf guides (brazilsurftravel.com, wannasurf.com, wavemasterai.com.br): sandy beach break, rights and lefts, 0.5–2.5 m, fast and powerful with quick sections and barrel potential, very consistent; the lefts at Rosa Norte are the longer, hollower ones. In the game: 1.2–2.0 m, lulls of 3–6 then sets of 4–7, peels fast, more sections/closeouts, 30% A-frames / 30% rights only / 40% lefts only. Water colours sampled from the Wikimedia Commons photo "Praia do Rosa Norte.jpg" (grey-teal water, clear blue sky, pale sand).
- **Nazaré, Portugal** (Praia do Norte): the submarine canyon focuses the swell into huge A-frame peaks, mostly ridden as rights, thick and fast, with sets stacking up with little rest. In the game: 5–8 m, lulls of 2–4 then sets of 3–5, 35% A-frames / 50% rights only / 15% lefts only, grey-blue Atlantic water, and a jet ski that tows you in (`tow` in `src/roster.ts`). Tile photo: Wikimedia Commons "Nazaré Praia Do Norte Big Wave (133367589).jpeg" (CC BY 3.0).
- **Castelldefels, Spain**: Mediterranean beach break with knee-to-waist windswell, slow and crumbly, closes out a lot; the smallest waves in the game (0.7–1 m), lulls of 4–8 then sets of 3–4, 40% A-frames / 30% rights / 30% lefts, teal water over golden sand. Tile photo: Wikimedia Commons "Castelldefels beach (38517684145).jpg" (CC BY-SA 2.0).

A run is everything you catch until you fall. When you fall, the run (waves and points) is sent under the name from the start screen to the leaderboard, which has Today / This week / This month / All time tabs (also behind "High scores" on the start screen). Scores are stored in SQLite by `server/index.mjs`, a small Node server (no dependencies, `node:sqlite`) that also serves the built game: `npm run build && npm start` (env `PORT`, `DB_PATH`, default `./data/scores.db`); in development `npm run server` next to `npm run dev`, Vite proxies `/api`. The Dockerfile runs it on port 80 with the database on a `/data` volume.

The start screen (`src/start.ts`) picks the surfer (the face photos in `public/faces` are mapped onto the head), board and paddle; settings add three drawn faces, a photo of your own face, and three body shapes (`src/looks.ts`). Surfers (name + colours) and spots (name, wave height range, its peel angle, how often it closes out, rights/lefts share, waves per set, water colours) are editable and saved in the browser (`localStorage`). "Reset to defaults" restores the built-in roster in `src/roster.ts`.

## Code map

- `src/sim.ts`: the game without its pictures: waves, board, what counts as a ride and how it ends
- `src/wave.ts`, `src/bed.ts`: wave model, its cross-section and lip, the water a board feels, sets; the sea floor of a spot
- `src/board.ts`: the board and its rider: floating, planing, turning, paddling, balance
- `src/jetski.ts`: the jet ski at Nazaré: its pilot and the tow rope; `src/skirig.ts` draws them
- `src/conditions.ts`: swell angle, current, wind and time of day for the session
- `src/sea.ts`, `src/foam.ts`, `src/wake.ts`: the drawn sea and its shaders, drifting foam, the board's wake
- `src/spray.ts`: spray off the lip, the whitewater, the board and the paddle, wind-blown spindrift
- `src/quality.ts`, `src/adaptive.ts`: levels of detail, and keeping the frame rate up
- `src/hull.ts`: the boards, built from outlines, rocker and fins of real ones (`docs/boards.md`), and their paint
- `src/surfer.ts`: paddler rig: paddling and riding poses, arms and hands on the paddle
- `src/paddle.ts`: the paddles, their shape and their carbon, wood and aluminium
- `src/body.ts`, `src/body-data.ts`: the skinned body, its wetsuit, skin and hair materials
- `src/body-paint.ts`: colours the baked textures for one surfer: suit, skin, eyes, brows, beard, photo face
- `src/face.ts`: fits a photo of a face to the head: where its features are, the shape of the head, the light in the photo
- `src/sky.ts`, `src/film.ts`: sky, sun and clouds; film grain, vignette and the veil of light around the sun
- `src/game.ts`: the four phases, controls, camera, readings for the instruments
- `src/hud.ts`, `src/settings.ts`: UI; `src/scores.ts`: leaderboard client; `server/index.mjs`: static files + `/api/scores` on SQLite
- `src/palette.ts`, `src/roster.ts`, `src/looks.ts`: colours, the surfer/spot roster and the face/body/board/paddle options

`npm run build` runs `tsc` and produces a static `dist/` you can host anywhere.
