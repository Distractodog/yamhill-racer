# AGENTS.md — Yamhill Racer

**Work only in T3 Code** (owner, 2026-12-23): helper agents are T3 agents. The per-tool briefs in `docs/agents/` and `docs/HANDOFF.md` are history.

Read this file first. It is written so you can work without reading the whole codebase. Your task
message names the files to open and the checks to run.

## 1. The game

Yamhill Racer is a low-poly, open-world driving/flying game in the browser, set on the real Delphian School campus
(Sheridan, Oregon) and surrounding Yamhill County roads (Willamina → Sheridan → Bellevue → McMinnville, Hwy 18).
Vehicles: car, dirt bike, jet; a glider wing (key G) for the car and bike. Timed races with checkpoint arches and
low solid barriers (out of bounds ends the race); a map with zoom and a pin.

- Live: https://distractodog.github.io/yamhill-racer/ (GitHub Pages) — repo: https://github.com/Distractodog/yamhill-racer
- Tech: **three.js 0.170 in the browser, plain ES modules, no bundler, no build step** for the game (`game/`).
  World data is baked offline by **Python tools** in `tools/` (virtualenv `.venv`, git-ignored). Tests are Node scripts
  using `puppeteer-core` and headless Chrome (`npm install` once).
- The map is a set of **2 km tiles** (468 today, ~560 MB of assets). The project owner does not write code; everything
  is done by agents. Handling feel and "does it look right" are judged by the owner's playtests, not by you.

### Run it
```bash
npm install                              # once (puppeteer-core, three)
python3 tools/serve.py 8173 game         # no-cache static server for game/  -> http://127.0.0.1:8173
```
(`tools/serve.py [port] [root]`; root defaults to the current directory, so pass `game` or run it from `game/`.
Use `127.0.0.1`, not `localhost`: `localhost` can serve stale cached files.) Any static server works, but this one
sends `Cache-Control: no-store` so edits always load.

### Tests (all must keep passing; none needs a build)
| Command | Needs server? | What it checks |
|---|---|---|
| `npm run drive` (= `node tools/drive.mjs`) | no | Headless physics on the real world data (no rendering). Sections: accel, turn, slalom, drift, drop, hills, slope, water, **ramps**, **walls**, **glider**, **bike**, **jet**, **bikeglider**, and race bots finishing every race. Prints numbers; look for 0 flips, no NaN, bots finish. |
| `node tools/drive.mjs <section>` | no | One section only, e.g. `walls`, `ramps`, `glider`, `bike`, `bikeglider`, `jet`. `V=1` prints per-step numbers; `TUNE='{"grip":1.6}'` tries settings; `NO_CAMPUS=1` runs without campus buildings. |
| `node tools/steep_terrain_test.mjs` | no | Bare-terrain traction, hill hold, upward spring limits and swept face collisions; every car/bike at 20/60/150 km/h head-on and oblique, scanned real road banks/cliffs, 25° climb and 40–55° slide, authored-surface exclusions and ordinary-hill trajectory parity. Use the heavy gate; `--unit` skips real tiles. |
| `node tools/wet_grip_test.mjs` | no | All car/bike types: dry/half-wet/wet corners at 100/200 km/h, braking, straight stability, surface classes, aircraft runway isolation, 75 s drying and host moisture follow. Run through the heavy gate. `tools/wet_grip_shots.mjs --out <dir>` (server needed): dry/rain/drying views, help notes, frame times and page errors; review PNGs. |
| `node tools/winter_race_test.mjs` | no | Winter races: same car, same course, same time as in summer (three real courses); free roam as slippery as before; rain unchanged; guests as their host. ~15 s. |
| `node tools/water_test.mjs [words]` | no | Car + bike into a campus pond and the South Yamhill at 30/80/150 km/h, sitting/driving out of shallow water, drop-in, glider splashdown, a flat test pool: every run really enters the water; no NaN, oscillation < 0.1 m over ≥ 1.5 s of settled samples, deep → back on a dry bank, above skimSpeed tyres plane ≥ 0.5 s, glider closes as 'water'. `V=1` prints timelines. |
| `node tools/water_shots.mjs --out <dir>` (`--sites` = no browser) | yes | Car + bike into the same pond and river in the real game: screenshots of entry spray, floating, sinking, bank respawn, skimming, wading, with HUD text, frame times and page errors; requires visual review. |
| `node tools/campus_test.mjs` | no | Campus building geometry, collision heights, road clearance, road colours. |
| `node tools/campus_solid_test.mjs [words] [--table]` | no | Car, bike and tank driven at everything in front of the campus buildings (low walls, piers, beds, hedge, trees, steps, Gym canopy) and set down on top of it, a helicopter landing there: nothing is driven through, nobody gets stuck. Run `"car "`, `"bike "`, `"tank "`, `"heli "` side by side. |
| `node tools/campus_look_test.mjs` | no | Campus buildings and grounds: triangle budgets, no overlapping faces, new things clear of roads, race lines, the start and props. `campus_look_shots.mjs --out <dir>` (pictures; `--level low`) and `campus_look_bench.mjs --before <url>` (frame time against another build) need a server. |
| `python tools/roadnet_taper_test.py`, `python tools/ground_seams_test.py` | no | Short/curved ramp fits and safe rejection; ground-colour feathering, including three-tile corners and unchanged interiors. |
| `python tools/race_graph_test.py` | no | Race planner joins strip ends only to drawn junction surfaces at the same height; rejects nearby trails inside a junction's bounding radius. |
| `python tools/ground_seam_audit.py game/assets --report report.json`, `python tools/fixed_ramp_test.py` | no | Decoded RGB jumps across every ground-picture border (heavy gate); fixed jump-ramp footprints avoid bridges, tapers and gores. |
| `node tools/rebuild_stream_test.mjs report.json [kmh]` | yes | Rebuilt 468-tile map: full playable west–east diameter at 1000 km/h by default, no missing-ground frames or page/asset errors, frame-time report. Heavy gate; director runs browser checks. |
| `node tools/bridge_rail_test.mjs --part 0/40` (0 to 39; `--only "<words of a run's name>" --trace`, `--off` = without rails) | no | Every bridge of the map: race car, truck, tank and dirt bike into both rails at 12/45/90°, 60–1000 km/h, into the piers, and every lane near a bridge free. About 10 s a part, heavy gate. Known: 21_-5 #0, a dirt bike stuck between a mound of earth on the deck and the rail. |
| `node tools/bridge_vehicles_test.mjs [truss air under spots races]` | no | Solid bridges for the rest: truss frame, planes, helicopter, gliders and jumps into and over a rail, driving underneath, spawn and respawn spots, race courses, fixed ramps. ~30 s, heavy gate. |
| `node tools/bridge_solid_shots.mjs --url <server> --out <dir> [--only shots,races,frames]` | yes | Car against a concrete rail, a truss and a pier in the real game, four race starts, frame times on two bridges, page errors. |
| `node tools/roof_test.mjs [words]` (`--v`, `--trace=<s>`, `--src=<dir>/game/src`) | no | Car, bike, fighter/prop and helicopter on real roofs (McMinnville flat + pitched houses, campus Gym/Barn/Heron/Main, Space Museum): landing, resting, edges, roof-to-roof jump, driving off, steep slide, low pass. Reference = the drawn building meshes ray-cast from above: contacts within 5 cm, no NaN, no > 2 m step, never inside a building. ~1 min, 3 tiles: use the heavy gate. `node tools/roof_landing_test.mjs`: flat-world unit checks. `node tools/roof_rules_test.mjs`: aircraft ledge rules on made-up worlds (roof edges only; terrain step, ramp side, ramp jump and bridge-deck edge keep the old behaviour; helicopter slide-off direction independent of position). |
| `node tools/roof_shots.mjs --out <dir>` | yes | Car parked on a flat roof, car on a pitched roof, helicopter landed on a roof, car jumping roof to roof: screenshots + state checks (wheels on the drawn roof, chase camera above the roof); requires visual review. |
| `node tools/air_brake_test.mjs` / `node tools/air_brake_shots.mjs --out <dir>` | shots only | Fixed-wing air-brake deceleration, stall margin, spoiler landing roll, moving model panels and multiplayer flag; browser shots require visual review. |
| `node tools/autoland_test.mjs [--quick] [--only words] [--v]` | no | Autoland (K, `autoland.js`) on real tiles streamed like the game, the map's road graph as candidates: fighter / prop / jumbo / Blackbird from 8 starts at 1,000–2,200 m and 400–900 km/h, realism on and off; each run lands (sink < 3 m/s, stopped on asphalt, or on open ground when no road qualifies and it picked a field; no tree crown clipped) or says 'No runway nearby', never crashes; each type lands from ≥ 7 of 8 starts; prints the median time to a stop per type; player input cancels. ~40 s: heavy gate. `node tools/autoland_browser_test.mjs` (server, heavy gate): fighter in the real game, K, screenshots `/tmp/yr-autoland-*.png`. |
| `node tools/jet_camera_test.mjs`, `jet_boundary_test.mjs`, `jet_wreck_test.mjs` | no | Jet camera follow at 600–1750 km/h, flight at tile/map edges, crash tumble + respawn. |
| `node tools/crash_view_test.mjs [words]` | no | First person while an aircraft crashes (`crashview.js`): 7 aircraft into ground, hill, wood, house, water and shot down, at 30/60/144 fps: eye over the ground and outside houses, turn and step limits, seat again on the first frame back, flight unchanged; C, R, shake off. ~3 s. |
| `YR_URL=… node tools/crash_view_shots.mjs --out <dir> [--types fighter,heli] [--kinds ground,tree] [--extra] [--report]` | yes | The same in the game, with a strip of pictures per crash; `--extra`: race respawn, photo mode, replay, map, looking round. Requires visual review. |
| `node tools/seat_clear_test.mjs [race dirt …]` | no | The seat's eye in cars and bikes that roll over or fall (`keepSeatClear`): every type on flat, road, hill, deck, pond, roof, high and low wall, realistic physics on and off, plus 600 random poses each: over the ground, in no wall, no jumps; ordinary driving and the first frame after F and R exactly the usual view. ~30 s. |
| `YR_URL=… node tools/seat_clear_shots.mjs --out <file.jpg> [--types race,dirt]` | yes | The same in the game: one picture sheet, without the correction above with it. |
| `node tools/stream_test.mjs [km/h,km/h…] [--line salem] [--kind jet:stealth] [--height m] [--fly] [--phone] [--slow 1.7] [--trace] [--json]` | yes | Carries a vehicle along a line at speed (default: car, 1000 km/h, west → east near the campus). Counts frames **with no ground under it** (must be 0), below 150 m frames where a tile within 300 m ahead or beside had no roads and houses yet (must be 0), knocked frames (the carried car hits houses, which turns its velocity), slow frames, memory. Exits 1 on a failure or page error. Dense lines: `salem salem-mid south-salem keizer mcminnville woodburn forest-grove canby`, or `x0,z0,x1,z1`. `--fly`: the aircraft's own engine sets the speed. `--slow`: tile workers that many times slower, as on a weaker computer. `--trace`: when each tile was asked for (and how often), fetched, decoded, built, and how far ahead it arrived. Run it over a dense line too: the default one has no town. |
| `node tools/tile_cost.mjs [how many] [report.json]` | no | Which tiles are slowest to build, measured with the workers' own code (17_9 in Salem ~1.4 s, median 0.15 s). ~1 min for 120: heavy gate. |
| `node tools/map_lag_test.mjs [--before <url>] [--scale 5] [--only pan,pinch] [--out dir] [--dpr 2] [--scenarios spawn,game]` | yes | `--dpr 2` = a Retina screen. `spawn`: a fresh load, the same gestures on the "Where do you want to start?" map the moment it shows (game still starting), and how long it took to show. `game`: the full map (M) in the real game: 20 wheel notches in / out, a 5 s drag at zoom 1.6 / 4 / 30 / 200, trackpad pinch at zoom 4 / 60 (gestures in `tools/lib/maplag.mjs`); per gesture frame interval median / p95 / worst, % over 16.7 ms, map main-thread ms (update + handlers) and the whole frame's, what ran (big drawImage, paths, createImageBitmap), main-thread long tasks (> 50 ms) and frames over 20 ms per gesture (target: none at DPR 2). Then still views at zoom 1 / 40 / 164 saved as PNG; with `--before` compared pixel by pixel (car masked), FAIL if > 2 % of pixels are off by > 32. Use the heavy gate. `tools/map_lag_bench.html` runs the same gestures on the map alone (`argus browse`, results as console warnings; `?dpr=2`). |
| `node tools/tree_styles_test.mjs` / `node tools/tree_styles_shots.mjs --out <dir> [--before <url of an older build>] [--only road] [--bench --rounds 3] [--flight 1733,2170] [--switch]` | second one | The woods' trees: stable choice (a fixed checksum: change it only with the shapes on purpose), all 24 shapes used, shares of the three sets per stand and height, trunk on the solid one, sound tables, worker = local; browser: the same views for both builds, frame times in dense woods in turn, flights, how visible the change of level is. `tools/tree_styles_preview.html` (serve the repository root) shows the shapes. |
| `YR_URL=… YR_MP_RELAY=… node tools/tree_mp_browser.mjs [dir]` | yes + relay | Two real browsers in one room: the same tree shapes and greens on every shared tile, and a tree one player drives into breaks for both. |
| `node tools/phone_mesh_test.mjs [tx_tz ...]` | no | Phone roads (`W.lite`, `tilemeshes.js`) against the full ones: same surface within 3 cm, same colours, a third of the bytes. |
| `node tools/phone_bench.mjs [spot ...] [--cpu 4] [--level low] [--desktop] [--shots dir]` | yes | Not pass/fail: triangles and calls per pass and kind, script ms, uploads, memory and the worst frames, with an iPhone's name and screen. |
| `node tools/mapmip_test.mjs` | no | Map picture levels (½ ¼ ⅛ tiles from `mapimageworker.js`: cover once, which level per zoom, zoomed out never the 9600² original, only tiles in view), missing patches in one worker job with the ½ copy under them, `load:false` requests nothing, worker failure fallbacks; the small preview and when the full picture downloads; `mapview.js` still/moving and the moved old drawing, names that stand beside their spot (Sheridan); `minimapdetail.js` `load:false`; levels ready promise, no first upload / original mid-gesture, level warm-up; eased zoom, wheel kinds, quiet timer. `node tools/map_gesture_test.mjs`: the real `minimap.js` under a fake DOM (eased notch around the cursor, ratio 1 while moving then sharp, drag exact through the switch, pinch at once). Also `mapimage_test.mjs`, `minimap_detail_test.mjs`, `mapdetail_test.mjs`. |
| `node tools/glider_stuck_test.mjs --out /tmp/yr-glider-stress` | yes | BUG-1 bank recovery: 50 car + 50 bike browser trials, repeated/layout keys, CPU throttle and frame stalls; JSON samples and nonzero exit on failed/incomplete coverage. `--runs N` is per vehicle; `--workers 1` reduces load. |
| `node tools/glider_race_test.mjs --node` (omit `--node` for browser) | browser only | Race glider refusal, preexisting wing cancellation, corridor containment and free roam. |
| `node tools/jet_visual_test.mjs --out <dir>` | yes | Jet takeoff, speed passes, bank, stall, landing, crash/respawn screenshots and measured frame times; requires visual review. |
| `node tools/rim_test.mjs` | no | Optional circular boundary for all vehicles, safe respawns, challenge interplay and Node cost benchmark. |
| `node tools/rimring_test.mjs` / `node tools/rimring_visual_test.mjs <dir>` | visual only | Optional ring geometry/fade/disposal; browser distance screenshots and performance comparison. |
| `node tools/ghost_test.mjs` / `node tools/ghost_visual_test.mjs <dir>` | visual only | Ghost recording, replay, storage, challenge lifecycle; browser appearance/performance evidence. |
| `node tools/checkpoint_respawn_test.mjs --node` (omit `--node` for browser) | browser only | Checkpoint R reset, wrong-way hint, jet/free-roam preservation and stale-load cancellation. |
| `python tools/footprints_test.py` / `python tools/fetch_buildings_test.py` | no | Supplementary footprint merge and clipping/provenance checks; requires numpy, shapely, pillow. |
| `node tools/wheel_colour_test.mjs` | no | Clean saved Garage wheel colour on every car/bike type: load, warm-up, cached type changes, vehicle switches, resets, previews and remote models; checks rims, spokes, spare wheels, every wheel-style disc and spinning-rim blur (local and batched remote paint, wet/wash, mixed players). `tools/wheel_colour_preview.html[?speed=0][&remote]`: offline visual sheet plus the real speed-unit CSS. |
| `node tools/wheel_blur_test.mjs` / `node tools/wheel_blur_shots.mjs --out <dir>` | shots only | Fast-wheel pictures (`wheelblur.js`) of every type, wheel style and remote copy: same light sharp and smeared, no spokes left at speed, spokes restored. Shots: one wheel at chosen speeds with its measured brightness, `--night`, `--snow`, `--mud`, `--wheels`, `--bench`. |
| `node tools/mirror_angle_test.mjs` | no | Every car's inside mirror and both bikes' mirrors point halfway between straight back and the driver's eye, worked out from its corners; side mirrors not turned away; glass in front of its frame. |
| `node tools/vehicle_types_test.mjs` | no | Car/bike type acceleration and top speed, campus/gravel routes, finite states and zero flips; model, paint, tuning and storage checks. |
| `node tools/road_spawn_test.mjs` | no | Real-tile road placement for ground vehicle switches, right lane and heading, stationary settling, Garage changes and unloaded-road hold. Use the heavy gate. |
| `node tools/vehicle_switch_test.mjs` / `node tools/vehicle_switch_matrix.mjs` | matrix only | Fast Node regressions for Garage activation, picker policy and V during H loading; browser switch matrix across saved aircraft, respawns, races, menu, roofs, water and multiplayer (requires a game server and relay; run through the heavy gate). |
| `node tools/wheel_clip_test.mjs` | no | All car/bike types and remote puppets: drawn tyre bounds below arch limits at 0–1000 km/h, braking and ramp landings; drawing preserves physics state. Run through the heavy gate. |
| `node tools/body_clip_test.mjs [types] [flat\|hwy\|ramp]` | no | Every car/bike type's drawn body (all faces, both LOD levels, rider) never under `heightAt`: flat asphalt (steady, slalom, braking, standing start), Hwy 18 Sheridan→Bellevue crests/dips and whole road, the Hwy 18 ramp, at 100/300/600/1000 km/h; bikes' drawn tyres within 1.5 cm of the road; the guard (`bodyclearance.js`) on a pitched car on 0.2/0.4 slopes; prints the physics chassis (ground box) and car tyres too. `REPORT=1` prints without failing. Run through the heavy gate (several minutes). |
| `node tools/vehicle_types_shots.mjs --out <dir>` | yes | Every type in Garage and driving, reload persistence, page errors and frame samples; review PNGs. |
| `node tools/vehicles_test.mjs <dir>` | yes | V picker mid-race, bike race, jet ring race, crash + respawn; writes screenshots to `<dir>`. |
| `node tools/race_walls_test.mjs` | no | Race car from inside: no road seen between wheel, hands and cockpit sides, and no hand, sleeve or wheel in the walls, from lock to lock. Seconds. |
| `node tools/picker_test.mjs` | no | V picker logic: stat bars, `vehicles.choose` (ground, in flight, helicopter slot, refused, respawn hold), thumbnail paint. |
| `node tools/menu_shots.mjs --out <dir> [keys pictures big guest]` | yes | ☰ Menu and Settings: keyboard, focus, Esc one level back, Garage from Vehicles, no scrolling in the first four groups, largest text, pictures and a sheet; `guest` needs a relay (`YR_MP_RELAY`). `node tools/menu_test.mjs`: the same rules without a browser. Scripts open things with `openItem` / `openSettings(page, group)` / `openControls` from `lib/startgame.mjs`. |
| `node tools/picker_shots.mjs --out <dir>` | yes | V picker in the game: pictures, keyboard / mouse / menu / number keys, close paths, single-player pause, types locked in a race, focus never left on the ☰ Menu, in-flight type swap, small screen; review PNGs. `tools/picker_preview.html` shows it without the game. |
| `node tools/race_loading_test.mjs` / `node tools/race_loading_shots.mjs --out <dir>` | shots only | Race readiness, first-kilometre coverage, minimum/fade/timeout, cancellation and relay-clock waiting/catch-up; browser far-race loading → countdown → GO with no missing ground. Director runs browser check through the heavy gate and reviews PNGs. |
| `node tools/medals_test.mjs` / `node tools/race_presentation_test.mjs` | no | Medal rules, `yr-medals-1` storage, every race's targets from its bot time (top-speed races: the race car's time); finish screen (medal, personal best, Next race) and race menu gating on a DOM shim. |
| `node tools/race_fast_time.mjs <race id> [capKmh] [v]` | no | The walls bot without its 260 km/h cap on one race (only that route's tiles): the race car's real pace, for `challenge_routes.py` `FAST_TIMES` (top-speed races' medals). Seconds. |
| `node tools/focus_test.mjs [settings help races vehicles garage mp share backup menu stage tab]` | yes | Every panel closed with Esc, ✕ and the Menu button, then W + A + Space held: the car drifts and nothing opens; Enter; Tab to the Menu button. |
| `node tools/layer_tracks_shots.mjs --out <dir> [--only field,goal,runway,court,plaza,lot] [--season winter\|summer] [--before]` | yes | Tyre tracks and marks on what is drawn a little over the ground, from four cameras; review PNGs. |
| `YR_URL=… node tools/tank_race_test.mjs <dir>` | yes | The tank is out of The Long Walk (`racevehicles.js`): the race menu's reason and other cars; direct start, restart, from a bike, left while loading, multiplayer start, refused swap; the tank in another race. Heavy gate. |
| `node tools/racemenu_shots.mjs --out <dir>` | yes | J race menu cards / filters / keys / mouse, finish screen with a medal, start ring in free roam opening its card; review PNGs. |
| `node tools/start_test.mjs <dir> [new slow offline boot continue keys help]` | yes | Start screen in a browser: new player to driving in one click (timed), first drive finished / skipped / not repeated, loading bar on a slow line, dropped connection and Try again, Continue for car, bike and plane, unsafe and damaged saved places, keyboard only, help tabs; pictures. |
| `node tools/spawn_unit_test.mjs`, `lastplace_test.mjs`, `loadprogress_test.mjs`, `firstdrive_test.mjs` | no | Start choices and retry; what Continue may save and accept; bytes / pieces and dropped connections; first-drive steps. |
| `node tools/placeindex_test.mjs`, `sharelink_test.mjs`, `backup_test.mjs` | no | Search ranking on the real `places.json`; reading shared links, good and bad; backup files: round trip, damaged, foreign, newer, older and too large ones, private keys never in one, nothing changed when refused. |
| `YR_URL=… YR_MP_RELAY=… node tools/travel_browser_test.mjs <dir> [search travel offline race mp link badlink backup text]` | yes | The same in the game, with pictures: keyboard-only search and travel (on the road, facing along it), refused in a race and by the host, a shared link in a new profile, a backup saved / cleared / loaded, every new screen with the largest text. |
| `node tools/keys_test.mjs` | no | Every key the code listens for goes through `keys.js`; help; changing keys, clashes, reset, damaged data, AZERTY / Dvorak. |
| `node tools/gamepad_test.mjs`, `replay_test.mjs`, `comfort_test.mjs` | no | Controller buttons, menus and rumble with a simulated pad; the replay's fixed memory, exact return, crash / jump detection; colours, text size and shake settings. |
| `YR_URL=… node tools/controls_test.mjs <dir> [part …]` | yes | The above in the game, with pictures: `keys pad photo replaycar replaybike replayjet replayrace text colours`. Run parts side by side. |
| `node tools/shot.mjs out.png [x z surfaceClass cam]` | yes | One headless screenshot at a spot (also prints fps). Use it to **look** at your work. |
| `node tools/vehicle_parts_test.mjs` | no | Shared vehicle parts: brake / reverse / turn lamps (also in replays and on other players' cars), dash number, gear, hands, dirt, mirrors. |
| `YR_URL=… node tools/vehicle_parts_shots.mjs --out <dir> [--type sports] [--only a,b] [--level high] [--bench]` | yes | Pictures of those parts from outside and inside; `--bench` prints on/off cost of mirror, inside view, windows and dirt. Heavy gate. |
| `node tools/lights_test.mjs` / `node tools/lights_shots.mjs <dir>` | screenshots only | Vehicle light logic/anchors, every type's lit lenses on its drawn lamps (ray-cast), the low-beam shape (`lights.js` patches three's spot cone: road even ~5–25 m, gone by 60 m, cut-off above the lamps); director night views and McMinnville night A/B/A benchmark (use heavy gate). |
| `node tools/seat_boxes_shots.mjs --out <dir> [--types car/truck] [--sizes 1280x640] [--text 1.5] [--busy]` | yes | What lies over the view from the seat, all 16 vehicles: pictures, each box's place, and a failure when boxes, map or mirrors touch. `--busy` adds a race's box, DRIFT, "Watch the replay" and a message. |
| `node tools/touch_test.mjs [parts] [--size 844x390] [--lock]` | yes | The game played with real touches, several fingers at once: driving, the three layouts, vehicles, flying and landing, a race, the map, panels, touch ↔ keyboard, coming back, turning the phone (`turn`), lists, sliders and typing, a notch and late sizes, an upright tablet, a 4x slower processor. `--lock`: every part again on an upright page, as with the phone's rotation lock on. A few parts at a time. `join` needs `YR_MP_RELAY`. |
| `node tools/touch_shots.mjs <dir> [--sizes 844x390]` | yes | Pictures of the touch layouts and every panel on a phone or tablet; prints buttons under 44 px, covered or off the screen. |
| `node tools/touch_weight.mjs <game folder> [phone\|desktop] [seconds]` | yes | MB downloaded and memory at the start and after 16.7 km (ten minutes' driving). 35 s is fighter speed, 28 s stealth. Its own server. |
| `node tools/headlight_shots.mjs --out <dir> [--only race,dirt] [--no-bench]` | yes | Night, every car / bike type and the landing-light aircraft parked on a McMinnville road: from behind, front 3/4 of the lamps, low side view of the beam; no new shader programs over type switches; A/B/A beam cost (≤ 1 ms). Heavy gate; review the PNGs. |
| `node tools/daynight_test.mjs` / `node tools/daynight_shots.mjs --out <dir> [--speed 60]` | shots only | Day/night cycle + random rain (`daycycle.js`, `atmosphere.js`): 50-min clock and phases, keyframe looks and smooth blending, sun/moon/light paths, headlights at dusk, seeded shower scheduler, multiplayer follow, saved settings + migration, per-frame cost. Shots (heavy gate): starts at clear midday, then checks morning, midday, golden hour, dusk, night, rain; Settings section; ☰ Menu without Atmosphere; one cycle at `?daySpeed` checking no new shader programs; review PNGs. |
| `node tools/sky_test.mjs` / `node tools/sky_shots.mjs --out <dir> [--only campus-noon,…] [--level low] [--bench] [--flight 1733,2170]` | second one | Seasons, snow lying and melting, thunderstorms and calm flashes, sharing with old and new rooms. The second takes pictures of places × looks, measures frame times at campus and McMinnville, or flies across the map counting missing ground. `YR_URL`. Heavy gate. |
| `node tools/cloudcover_test.mjs` / `node tools/cloudcover_shots.mjs --out <dir> [--only ground,up,gather,climb,down,horizon,clear] [--level low] [--motion 1733] [--bench high --at ground,inside,above,down]` | shots only | The closed cloud layer: above all land, no holes, what the camera sees by height, gathering and breaking up, cloudy spells, old and new rooms, the grid. Shots: one sheet per group; `--motion` a climb with the biggest change from frame to frame; `--bench` frame times with the layer on and off in turn. `YR_URL`. Heavy gate. |
| `node tools/winter_shots.mjs --out <dir> [--only settings,loops,road,slide,bike,tank,trail,slope,night,melt,summer] [--bench high,medium]` | yes | Winter in the real game: the Settings button, tyre tracks and powder; `--bench`: frame times driving with every track quad in use. `YR_URL`. Heavy gate. |
| `node tools/signs_test.mjs [--part 0/4]` / `node tools/scenery_audit.mjs [--part 0/4]` | no | Every tile: no sign or street prop on a road, trail, race course, ramp or water / distant trees reach the ground, roads lie above it. Run the four parts together. |
| `node tools/sidewalk_test.mjs [--part 0/4]` | no | Every tile (`YR_ASSETS=<dir>` for another map): no raised sidewalk end in the open, none across another road, what is drawn carries the car; wire pieces meet, no pole on a road or in a house. Run the four parts together. |
| `node tools/walk_border_test.mjs [--part 0/4] [--list]` | no | Every border between two squares, every 5 cm (`YR_ASSETS=<dir>` for another map): no sidewalk or road that only one of them has, no step. Roads the map files give to one square only are printed as `mapFiles` and do not fail. Run the four parts together (under a minute). |
| `node tools/scenery_shots.mjs --out <dir> [--only town,night] [--roads]` / `node tools/render_ab.mjs <before url> <after url> [--parts]` / `node tools/tile_build_bench.mjs` | yes / two / no | Pictures of roads, signs and buildings, `--roads` counts flickering road pixels from the air / draw time of two builds in alternating bursts (use this when the machine is busy) / build time per tile. |
| `node tools/wire_roof_test.mjs [--part 0/4] [tiles]` | no | Power lines against the houses as drawn: none goes through a roof, chimney or raised front (`COUNT=1` only counts). Run the four parts together, heavy gate. |
| `node tools/storefronts_test.mjs` / `node tools/storefront_shots.mjs --out <dir> [--street mcminnville\|newberg\|forest-grove\|woodburn\|salem\|sheridan\|carlton\|yamhill\|dayton\|amity] [--only west,seat,night]` | second one | Named shops on a main street: every entry of `storefronts/<town>.json` has a building of its own, clean names, no logo or brand fields, a source or `general`; overhangs above head height; planters, benches and trees off the road, the walking line, race courses and signs. The second takes pictures of NE 3rd Street, McMinnville, East First Street, Newberg, downtown Forest Grove, Woodburn, Salem, Sheridan, Carlton, Yamhill, Dayton or Amity; review them. |
| `node tools/town_looks_test.mjs [tiles]` / `node tools/town_looks_shots.mjs --out <dir> [--only main,farm] [--flicker]` | second one | The town buildings as drawn: the plan is unchanged, nothing far outside an outline, the same building every time / pictures from fixed cameras (snow, rain, sunset, night, a car and a helicopter on roofs), or flicker counts. Heavy gate. |
| `node tools/town_roof_fit_test.mjs [tiles]` / `node tools/town_roof_drop_test.mjs [words]` | no | The drawn roof against the solid roof at a grid of points over every building of three towns, two farm tiles and one with long slanting walls / car, bike, tank, glider, planes and helicopter let down on every kind of roof. Heavy gate, ~10 s and ~30 s. |
| `node tools/road_shadow_test.mjs [tiles]` | no | Every road, junction, bridge, track-builder and open-ground mesh (all levels) has a normal for the shadow lookup (its own, the road material's constant up, or the ground's `edgeNormal`): without one sun shadows vanish from it. |
| `node tools/paint_flicker_test.mjs [--only jet:fighter,car:truck] [--dist 10,100]` | no (own) | Every aircraft, car and bike at 5–400 m from six sides in headless Chrome: pixels where two layers fight in the depth buffer, also on other players' copies, and pixels that jump because of panel lines when the camera moves 0.05 px. About a minute; heavy gate. |
| `node tools/wind_test.mjs` / `node tools/wind_shots.mjs --out <dir>` | shots only | Seeded wind, altitude/strength bounds, thermal field/weather/race exclusions, real aircraft drift and ground isolation, multiplayer seed/clock; `wind_test.mjs --real` checks four real tiles (heavy gate). Shots (heavy gate): sunny gliders/props/helicopter with birds + HUD, rain/night, disabled wind, race calm; review PNGs. |
| `node tools/engine_sound_test.mjs` | no | Engine sounds on a fake AudioContext: every type's gears / rpm (shift points, no hunting, revs on the spot / in the air / wheelspin), loop crossfade and pitch, the loop files (format, size), lazy loading and buffers shared by every voice, the real recordings that follow the revs (bank files and pitch tracks, loaded once and shared, what they are told on shifts / lift-off / wheelspin / in the air, fallback when they can't load, the grain engine and computed tyres themselves, audio-thread cost), volume sliders (saved, buses), shift clunk + dip, crackle, turbo, jet afterburner, propeller beat, helicopter, per-frame cost. `node tools/sound_check.mjs [--out dir]` (server needed): each type in the browser, logs which loops loaded, their sizes and errors, and a Settings → Sound screenshot. `node tools/sound_render.mjs --out <dir> [ids]` (no server; heavy gate, ~1 min for all): records what the game plays, every engine through the revs of Ethan's picked clip and through its own gears, flat out for a minute (`flatout-<id>`) and at cruise (`cruise-<id>`: all within about 2 LU, set with `trim`), each effect alone, and everyone crashing at once; prints peak and loudness. `node tools/sound_effects_test.mjs`, `recorded_effects_test.mjs` (no server): tyres, crash strength, rain. |
| `node tools/autoresolution_test.mjs` / `node tools/graphics_unit_test.mjs` / `node tools/graphics_test.mjs --out <dir> [--seconds 15] [--dpr 2] [--only campus] [--no-auto]` | test only | Settings → Graphics: levels (High = the game before the setting), Auto's guess and measured pick, fps meter, saved `yr-graphics-2`, applying a level to renderer / sun / camera / fog / world / effects, particle cap, prop radius, the Settings section on a stand-in DOM. Browser (heavy gate): the same drive at campus and McMinnville at Low / Medium / High / Ultra switched in the running game: median / p95 frame ms, triangles, calls, switch cost (new shader programs), start + end screenshots, the Settings section, Auto on a fresh browser; review the PNGs. `tools/graphics_settings_preview.html` shows the section without the game. |
| `node --max-old-space-size=1024 tools/world_features_test.mjs` | no | Builds one real campus tile through `world.js` with a stub renderer: terrain seam geometry, water mesh, tree-break attachment/warm-up, Low/Medium/High detail, night uniform and placed surfaces together. Use the heavy gate; does not validate GPU rendering. |
| `node tools/tile_worker_test.mjs [tiles]` | no | Tile workers give the same data and meshes as the local builder; parked, held and cancelled jobs; which worker gets which work; painted water and trees match the tile data. Heavy gate. |
| `node tools/bench.mjs` | yes | 20 s at four fixed spots (McMinnville NE 3rd, Sheridan Main, Willamina Main, campus Main Building). Prints triangles, draw calls, median and p95 frame time, and % of frames over 20 ms. |

Browser tests launch Chrome at `/Applications/Google Chrome.app/...` (macOS); edit the `executablePath` at the top
of a script if your machine differs (keep that edit out of unrelated commits).

### Deploy
Push to `main` → `.github/workflows/pages.yml` publishes the `game/` folder to GitHub Pages. **A push goes live.**
Browsers cache files ~10 min, so a hard refresh may be needed to see a change.

## 2. Architecture map

Everything the browser loads is in `game/` (`index.html`, `src/*.js`, `assets/`). World space: **metres, x east,
z south, y up**, origin = centre of the original satellite image (the campus area). Tile (tx,tz) covers
x∈[tx·2000−1000, tx·2000+1000], z likewise.

### `game/src` (browser, ES modules)
| File | What it does / key exports / who uses it |
|---|---|
| `main.js` | Entry point. Creates renderer, camera, input (`keys` set of physical `e.code`s + `letters` map for AZERTY/Dvorak), HUD, tuning panel; owns the frame loop: fixed **120 Hz** physics loop (`while (acc >= STEP) { car.step(...); challenges.constrain(); }`), then `challenges.update`, camera (`updateCamera`, `updateJetCamera`), world streaming (`world.updateLOD`, `updateShadows`), effects, audio. Functions: `readInput`, `goHome`, `flipUpright`, `frame`. Sets `window.game`. Calls everything else. |
| `world.js` | `loadWorld(renderer, onProgress)`: **streams tiles** (loads within ~1.3 km of the camera, plus look-ahead points up to 5 s / 1.2 km ahead at speed; dropped beyond 2.6 km; load queue and frame budget in `tilequeue.js`). Builds meshes per tile in small time slices (5 ms a frame driving; ~4 ms above ~250 km/h unless ground near the camera is missing): terrain chunks with 4 distance detail levels (`updateLOD`: <420 m, <850, <1500, else, by true distance from the camera, so a high jet sees far detail), trees (2 levels, instanced), buildings (extruded OSM footprints, plain grey), road strips, junctions, ponds (water shader), campus meshes. `pendingTiles()` / `loadedTiles()`. Returns the object from `makeWorld` (data.js) plus rendering helpers. `SURFACES` names the surface classes. Used by main.js. |
| `tilequeue.js`, `tileworkers.js`, `tileworker.js`, `tilemeshes.js`, `aerialpaint.js` | Tile building off the main thread. More than 180 m above ground a tile comes first as its **simple version** (one terrain level + the aerial picture: water, roads, roofs and tree crowns painted from the same tile data), and below ~1500 m the full meshes always follow (`FIRST_AGL`, `FULL_AGL`, `CLIMB` in world.js). The full tile is never hidden for height or speed alone; between 1350 and 1650 m its houses and trees give way, farthest first, to the same ones in the picture, which also covers the ground beyond their drawing distance. Worker 1 only decodes and paints, worker 2 builds upgrades, so an upgrade never delays the tile ahead. `queue.cancel(job)` drops work for tiles no longer wanted. New meshes are uploaded a share per frame before the swap (`upload`). The look-ahead follows `createSteadyVelocity`: a jump over 40 m/s in one frame (hitting a house) counts only after 0.5 s, otherwise tiles ahead were cancelled and asked for again. Below 180 m at jet speed (≥ 1000 km/h) a tile's job shows its ground (simple terrain, all its physics data) as soon as it is decoded, then goes on to the full meshes and swaps them in (`groundFirst` in world.js). Without workers everything runs in slices on the main thread. Worker code must not import bare `three` (no import map there). |
| `treeshapes.js`, `treestyles.js` | The trees of the woods: three sets of eight shapes (even, full, bare trunks) mixed tree by tree. `treeshapes.js` (pure): which shape and which green a tree gets, only from its place, height and kind, so every player sees the same, and the shapes at four levels. `treestyles.js`: one draw call per kind and 250 m block; the shape's number travels in the instance colour and the vertex shader reads that shape's points from a small table. All shapes of a kind have the same number of faces: a heavier one makes every tree dearer. |
| `data.js` | **Pure world data and queries, no rendering** (so the headless tests use it). `makeTileData(W, tx, tz, {hbuf,sbuf,tbuf,pbuf,tile})` builds one tile's queryable data (terrain heights, surface raster, trees, buildings, road strips, ponds, spatial grids) and calls `applyCampus`. `makeWorld(W)` routes queries to the tile under the point: `heightAt`, `terrainAt`, `groundAt`, `surfaceAt`, `normalAt`, `waterLevelAt`, `treesNear`, `buildingsNear`, `rampAt`, `setRamps` (challenge ramps), `setFixedRamps` (map ramps), `loadedAt`, `has`, `add`/`remove` tile, `placeOn`, `extent`, `mapContains`. Also `PATH_KINDS` (asphalt→surface 3, gravel→4, trail→2), `RAMP` shape, `prepRoad` (strip samples every ≤1.5 m with left normals, baked heights and cross slopes), `trunkRadius`. Used by every vehicle, world.js, tests. |
| `vehicle.js` | Base class `Vehicle` + `activeProxy`. The **vehicle interface** (see section 4). |
| `bridgeplan.js`, `bridgerails.js` | Bridges as solid things: `bridgeplan.js` works out once per tile where rails, posts, truss members and piers stand (rails stop where a road, junction or sidewalk joins, and where they would be buried in a road above); `bridges.js` draws that plan and `bridgerails.js` makes it solid for every vehicle (`world.collideBridges`, called right after a vehicle moves and before its ground check; `world.bridgeSolidNear` for spawn spots). Contact is horizontal only: never change a height or `vel.y` there. The ground rule `BRIDGE_CLIMB` (data.js) lifts anything less than 3 m below a deck onto it, rails or not. |
| `roofs.js` | Roofs as solid, **drawn** surfaces: every vehicle's `world` is `createVehicleWorld(world, vehicle)`, whose `heightAt/surfaceAt/normalAt` add the roof under a point when the vehicle comes from above (flat, gable/hip faces as drawn, rooftop boxes, porch canopies; town buildings planned by `townbuild.js` and `townroofs.js` exactly like the mesh). `collideBuilding` = walls up to the drawn roof (+ walls between a building's blocks; parapets solid from both sides: a stop, never a ramp); `onRoof()` (no respawn spots on roofs), `roofUnder()` (camera clamp), `roofGrip()` (roofs > 25° slip), `roofLedge()` (aircraft ledge rules, roof edges only). |
| `vehicles.js` | The garage: `createVehicles` builds car/bike/jet, `switchTo`, `choose(kind, type)` (type + switch in one go), `player` proxy that always points at the current vehicle; reads the V picker's keys. `VEHICLES`, `vehicleInfo`. |
| `vehiclepicker.js` (+ `.css`), `vehiclethumbs.js`, `vehiclestats.js` | The V picker (also ☰ Menu → Vehicles): Car/Bike/Aircraft cards and a type row with pictures drawn offscreen in idle time with the real models in the player's paint (cached, redrawn on a paint change), 1–5 stat bars from the type numbers. |
| `car.js` | `Car extends Vehicle`: arcade car on the heightfield (4 suspension rays, yaw-rate steering, grip alignment, drifts, handbrake, water skimming). `TUNING_DEFAULTS` (top speed 1000 km/h, accel 30, brakes 60, gravity 24). Keeps its own older copies of collision helpers so its handling is unchanged — don't "deduplicate" them. |
| `carmodel.js` | The race car mesh (`buildCarModel`, built in `models/racecar.js`: modern open-wheeler, near/far LOD, suspension arms that follow the wheels via `userData.linkage`) and `WHEEL_POS` (also the physics' wheel layout). Checks: `node tools/racecar_model_test.mjs`. |
| `bike.js` | `Bike`: dirt bike (two suspension rays, yaw+pitch body, auto-balanced lean, wheelies, stoppies, bail on bad landing). `BIKE` tuning, `buildBikeModel`. |
| `water.js` | Water for the car and bike (ponds and rivers alike): tyres ride the bed, planing lift ∝ speed² (skims above `skimSpeed`), wading drag, a buoyant body that floods nose-first and sinks; `nearestBank` respawn after ~3 s fully under. Pure physics (world queries only). |
| `jet.js` | `Jet`: ground mode (3 wheels) and flight (lift/drag, stall, landing/crash, wreck tumble 4.5 s then respawn). `JET` tuning, `buildJetModel`. Top ~1733 km/h. No glider. |
| `glider.js` | `Glider` (G key) for car and bike: when open, the vehicle's `step` hands over to `vehicle.glide.step`. `GLIDER` + `BIKE_GLIDER` tuning, `buildGliderModel`. Vehicle hooks used if present: `wheelReach()`, `afterGlide()`, `bail()`. |
| `challenges.js` | Timed races: countdown, start/checkpoint/finish arches, timer + splits HUD, finish screen (time, medal, personal best, splits, Race again / Next race), best times (localStorage). Reads `assets/challenges.json`. Fixed map ramps (`assets/ramps.json`) are created here too. `createChallenges`, `fmtTime`. `constrain()` (after every physics step) applies walls. |
| `racemenu.js` (+ `.css`), `racemarkers.js`, `medals.js` | The J race menu (V picker style: a card per race with its route drawn on the map picture, distance, vehicle, ramps, best + medal; Car / Bike / Aircraft / All tabs; Start; "Invite players" in multiplayer via `mp/races.js`). Glowing start rings in free roam (drive in under 30 km/h → that race's card). Medal logic: gold / silver / bronze targets per race (`challenges.json` `medals`, from the race bot's time) and the best medal saved per browser. `tools/racemenu_preview.html` shows the menu without the game. |
| `racevehicles.js` | Races a vehicle type cannot drive (`raceRefuses(race, type)`): why, and the type `challenges.js` puts in its place on every start. |
| `track.js` | `makeTrack(points)`: invisible walls for a race (centre line every ~4 m + half-width, from `challenges.json` `track`). No rendering. |
| `roads.js` | Meshes for road/trail strips and junction pieces: `buildRoads`, `buildJunctions`, `roadBatches` (slices work across frames), `campusRoad` (school drives are asphalt without yellow lines). Paint by road class and from the signs file: `roadPaint`. The strip has no normals (the material is flat shaded). No kerbs (owner's choice). |
| `sidewalks.js` | Where sidewalks run, sink to the road and join round corners: one plan per tile, used for drawing (`roads.js`) and driving (`data.js`). |
| `campusleftovers.js`, `campusbank.js` | Tile 0_0 only: old trail pieces taken off the campus drives; an even slope on the grass bank in front of the Main Building. |
| `signs.js`, `signsmodel.js`, `assets/signs.json` | Stop, speed, street name and route signs, stop lines, crossings and turn arrows, all from map data. Built in the tile worker, one mesh per 250 m block, no collision. The file is made by `node tools/build_signs.mjs <raw data folder>`, which also lists street props that would stand on a road (`off`); rerun it after a map rebuild. |
| `towndetail.js` | `Wall`, the drawing board of one wall of a planned town building (used by `townlooks.js`), and the looks of churches: pointed windows, door, spire. Drawing only. |
| `townlooks.js` | The looks of the other planned town buildings: homes, main street shops, stores, warehouses, barns; walls with real openings, shop fronts, awnings, porches, chimneys, and the roof colours (`recolour`, also for the aerial picture). Drawing and colours only; its roofs and raised fronts come from `townroofs.js`. |
| `townroofs.js` | The shapes of the town buildings that can be hit: slopes over flat plans, barn roofs, raised shop fronts, and which building is a barn, shop or home. One plan (`planRoofs`) for the drawing (`townlooks.js`) and the physics (`roofs.js`): change a roof here, never in one of them. An outline whose slopes would hang more than 3 m out over the ground (long slanting walls) keeps a flat roof. No three.js. Chimneys and porches are drawn only. |
| `storefronts.js`, `townfronts.js`, `assets/storefronts/<town>.json` | Named shops on single buildings of a main street (NE 3rd Street, McMinnville; East First Street, Newberg; Main Street, 21st and Pacific Avenue, Forest Grove; North Front Street and the plaza, Woodburn; State, Court, Commercial, Liberty and High Street, Salem; South and North Bridge Street and Main Street, Sheridan; Main Street, Carlton; Maple and Main Street, Yamhill; Ferry Street and the square, Dayton; Trade Street, Amity). There is one file per town; it says per building: a point inside its outline, storeys, wall, cornice, and shop by shop name, kind, awning and sign, with its sources; one outline that holds several real buildings gives each shop its own `look` (walls, storeys, windows, cornice); `corner` finishes a cut-off corner like the side; `sideShop` puts a name on the side wall (a list gives each wall of `side` its own); `sideLook` finishes a side like the shop nearest to it and `sideTop` carries it higher; `column` draws flat columns over both storeys; `up` lifts a front (or one shop's `look`) to its own ground on a sloping street; `attic` draws one more row of windows on a part raised by `top`; `win` `bay` and `deco`, `cornice` `diamond` shop `style` `temple` and `gothic` (the Elsinore Theatre), `turret` (a round stair tower) and `arcade` (the arches of the front go on round the corner) are parts made for single buildings; `form` `house` keeps the map's house with its pitched roof and hangs a small board on it (`floors` its storeys, `signFront` the board on the `front` wall); `second` gives a corner building shops on its other street too; a town's file is loaded with the first of its tiles (`TOWNS` in `storefronts.js`, which makes `STORE_TILES`). `storefronts.js` puts it on the building before anything is planned and gives the solid shape; `townfronts.js` draws the parts and hands the names to the sign blocks (`signs.js`). Another street: add `tools/storefronts/<street>.json`, run `node tools/build_storefronts.mjs --fetch … --raw <dir>`, then `--raw <dir>` (it checks every name against OpenStreetMap and Overture), and add its tiles to `TOWNS`. Names only, never logos or a firm's own colours. |
| `campus.js` | **Hand-authored Delphian campus buildings** as data (parts: footprint, wall height, colours, roof type/pitch, window rows, doors, porches, boxes). `CAMPUS`, `applyCampus(td)` (called by `makeTileData`): swaps OSM blocks under campus footprints for campus physics footprints `{pts, top, campusPart}`. No three.js. Colours sRGB; heights above `floorAt` ground. |
| `campusmodel.js` | `buildCampusGeometry(b, ground)`: flat-shaded vertex-coloured mesh per campus building (one merged mesh named `campus` per tile). Vertex colours are **linear** — it converts from sRGB. |
| `campusplan.js` | The one plan (plain data) of the ground in front of the Main Building and the Gym's canopy, in metres along the front (u) and out from the doors (n): plaza, steps, beds, low walls, hedge, trees. Drawing **and** physics read it, so change a wall or tree here only. `PLANTED` trees join the tile's tree list (they stop you, break and grow back like the others); `gardenSolids` / `canopySolids` become solid parts in `campus.js`. Shrubs are soft, like the game's other bushes. |
| `campusdeco.js`, `campusgrounds.js` | `campusdeco.js`: the detailed Main Building, Larson and Gym, used where there are sun shadows (Low draws the plain models from `campusmodel.js`). `campusgrounds.js`: plaza, paths, low walls, hedge and trees, drawn at every level. |
| `minimap.js` | Corner map + full map (M), zoom/pan, labels, route lines, pin (`minimap.pin`, `setPin`, `onPin`). Pictures: `assets/minimap-preview.webp` (2400², ~1 MB, all the start needs) and `assets/minimap.webp` (9600², fetched only when a still full map is zoomed in or the race menu opens), + `minimap.json` (map units are always pixels of the full one: `size`), baked by `tools/build_minimap.py`; drawn by `mapimage.js` (zoomed out from ½ ¼ ⅛ copies, zoomed in from 512 px patches, both cut in `mapimageworker.js`). Street pictures (close views, corner map): `minimapdetail.js` + `minimapdetailworker.js` paint each visible tile with `maptilepaint.js` from its ground.webp, surface.bin (blue water), tile.json and `assets/minimap-track.webp`; road colours / widths there match `tools/minimap_roads.py`. The picture and its levels are preloaded (`preloadMinimap`, before the world loads) and the spawn map waits for the levels. While the full map is zoomed / dragged only the picture is drawn, at pixel ratio 1, plus the last still roads layer moved (`mapview.js`); detail is redrawn sharp / requested 150 ms after it stops. Wheel notches and + − ease (~120 ms) around the cursor; trackpad pinch applies at once. `minimap.busy` (a gesture or input in the last 300 ms): `main.js` pauses world building and the vehicle warm-up, street detail parsing waits. While the full map is open `main.js` does not render the 3D view (it holds its last frame), except mid-game in multiplayer: ~4 times a second, not while busy (`mapview.js` `draw3D`). |
| `pin.js` | `createPinGuide`: ribbon toward the pin, beacon, top-of-screen arrow + distance, "You made it". |
| `effects.js` | `Effects`: tyre marks, dust/smoke particles, splashes, contact shadows. On snow: powder, white clumps and a track under every wheel all the time (`TrackStrip` in `fxpool.js`: its own ring, as many quads as the level's marks, each grown along a straight; drawn by `snowTrackMaterial` in `groundlook.js`, lit like the ground). `snowground.js` says how much snow is drawn under a tyre. `drawnlayers.js`: flat things drawn over the ground (field, runway, courts, plaza, painted lots) register their triangles there, and marks, tracks and contact shadows are laid on top; a new one needs `addDrawnLayer`. |
| `wheelblur.js` | What a fast wheel looks like: a picture of each wheel from its own triangles and colours (angle × radius, six ready-made smear widths), laid over the wheel at spoke depth from ~20 km/h and smeared with its turn rate. One instanced Lambert draw for all wheels; open wheels' own spokes are left out by draw range meanwhile. `wheelLook(g)` is made once per wheel and wheel style (at warm-up, else one a frame). |
| `gamefocus.js` | Space and Enter while driving: with nothing open they are the game's, whatever was clicked last; only a button reached with Tab keeps them. A panel that closes calls `releaseFocus()`, never `menu-button.focus()`. |
| `audio.js` | `CarAudio` (your vehicle; `mp/remotes.js` gives the 4 nearest other players one each): engine via `audio/engines.js`, plus synthesised tyre/gravel/wind/impact; `setVolumes`, `engineBus`. |
| `audio/engines.js`, `audio/engineloops.js`, `audio/mixer.js` | Engine sound per vehicle type: `ENGINES` profiles (idle/redline, gearbox, shift dip + clunk, lift-off crackle, turbo), `stepEngine` (speed → gear → rpm), loops (`engineloops.js`, generated by `tools/make_engine_sounds.py`) loaded on first use per type, decoded once per audio context and shared; recorded loops take priority over the original audio. `mixer.js`: Master / Engines / Effects buses + saved levels (Settings → Sound). |
| `audio/banks.js`, `audio/soundworklet.js` | Real recordings that follow the revs (every vehicle): `BANKED` says which engine uses which bank and at what levels; a bank (`assets/audio/banks/<id>.webm` + `.json` pitch track, cut by `tools/make_engine_banks.py`) is loaded on first use and shared by all voices. The worklet plays them on the audio thread (`GrainEngine`: picks a fitting stretch by revs and throttle, lines it up, crossfades) and computes tyre squeal and gravel. `EngineVoice.updateReal` only sets five parameters per frame (helicopter: `burner` = the blades pulling, `on` = the collective's level; stealth, `power`: `burner` = full power, it has no afterburner). No clunks, pops or gear tones are added over a recording. AudioWorklet needs https or 127.0.0.1: elsewhere the old loops play. A few seconds of roar (SR-71, B-2) play as two different pieces at once (`double`) so no repeat is heard. Another vehicle: add its stretches to `BANKS` (`clip`: seconds to keep as recorded, the rest is brought to their tone), build, add a `BANKED` line. |
| `audio/radio.js` | Radio: schedules original instrumental stations on the Web Audio clock. |
| `atmosphere.js`, `daycycle.js` | Light, sky, fog, stars, sun/moon discs, rain, snow (45 s to lie, 150 s to melt; `world.snowCover` 0..1 gives its own grip loss, `wetgrip.js`, but not in a race: `world.racing()`, there only `world.rainWetness` counts). Winter: choosing it starts snow, the ground is white within 5 s and stays so whatever falls; the weather from before comes back with another season (`before` in `yr-atmo-2`) and thunderstorms (every third random shower; snow in winter). Shared weather says `rain` plus `falls`, so older clients still follow. `daycycle.js` (pure, no three.js) holds every cycle constant (morning 5 → day 20 → dusk 5 → night 20 min), the preset looks, keyframe blending, sun/moon arcs, the shower scheduler and multiplayer follow; `atmosphere.js` applies it each frame (values only: no lights, fog type or meshes added). `?daySpeed=60` runs the clock 60× faster. Settings → Time of day & weather. |
| `cloudcover.js`, `skyglow.js` | The closed cloud cover of rain, snow, storms and Cloudy: one layer from 1,280 to 1,580 m (highest land 941 m, 1,095 m on the bigger map; raise `MIDDLE` if higher land is added). Two sheets on one camera-following grid, shaped in the vertex shader from a noise picture; `shapeAt` is the same sum for one point and must match it. `daycycle.js` `gather` fills the sky (25 s when chosen, 200 s by itself) and `view(above, white)` gives the look, falling rain, stars and lightning by camera height; `out.rain` stays the weather on the ground (grip). Not on Earth (`clouds.js` stratus there). Over a closed layer `farterrain.js` draws no land. Rooms: Cloudy is sent as `clear` plus `falls: 'cloudy'`, `clouds`, `cover`. `skyglow.js`: haze and glow shared by land, sky and layer. |
| `groundlook.js` | Season tints, lying snow (`snowLies`: the same sum for one point), snow tracks and the far shadow on every Lambert material of the land (`weathered(material, kind)`), through shared uniforms so nothing recompiles when they change. Summer without snow is the untinted picture. |
| `sharedcorners.js`, `tilerest.js` | Cheap trees and tiles. `shareCorners`: a tree's faces share corners (its material is flat shaded, so it looks the same); this is what keeps Chrome at 60 fps at the campus on a laptop chip, so a new tree shape must go through it. `holdStill`: a tile's objects are placed once and never again; **a part of a tile that moves must be in its scenery group**. `treeBounds`: the sphere around a block of trees. |
| `farshadows.js` | The coarse second shadow picture beyond the sharp one (High and Ultra 600–900 m, Medium 420 m, Low none). Drawn from the sun over many frames into a spare picture, then swapped; its centre snaps to whole texels so nothing shimmers. |
| `lightning.js`, `audio/thunder.js` | Strikes at least 5 s apart with two pulses at most, thunder at 343 m/s. `calmFlashes()` in comfort.js (Reduce flashes) leaves only a soft bolt. |
| `graphics.js`, `graphicsapply.js`, `graphicsui.js`, `autoresolution.js` | Settings → Graphics: Auto (default, never picks Ultra) / Low / Medium / High / Ultra. `graphics.js` (pure): each level's numbers, `hardwareGuess` (cores, phone), `autoPick` from ~5 s of measured play, `createFpsMeter`, saved `yr-graphics-2`, and `createStrain`: later Auto goes one level down when the game stays slow (~45 s of slow windows, or High only smooth at 80 % resolution or less), at a calm moment (no race, standing still or behind a menu), never up again by itself; a level the player chose is never changed. `graphicsapply.js` `createGraphics`: pixel ratio, sun shadows + map size, camera far, fog (scaled every frame after the atmosphere), `world.setDetail` (load radius, terrain / tree / town / campus / prop / scenery distances, still water), `effects.setCaps` and `vehicleLights.setDetail` (Low: shorter, slightly dimmer headlight beam, never removed), all in one call; Ultra also raises the texture filtering of ground and roads. `frame(dt, playing, loading)` measures Auto, then feeds automatic resolution (`autoresolution.js`, pure: steps the 3D view between 100% and 60% of the level's pixel ratio on several seconds of slow or smooth frames, goes back if it did not help; on by default, saved as `autoResolution`). `graphicsui.js`: the Settings buttons. `window.game.graphics`. |
| `spawn.js`, `startscreen.js` | Where a session starts: Drive (`CAMPUS`), Continue or a map click or a shared link; loading, Try again, H. `travel(place)` is fast travel (`main.js` `travelProblem` says when not; the host's switch is `world.travel`). The screen beside the map (`#start-screen`). |
| `lastplace.js` | The last safe place for Continue (`yr-last-place-1`): saved every 3 s and on leaving, only on open ground in free roam; checked again once its ground is loaded. |
| `placeindex.js`, `placepanel.js` | Search on the full map (`search` key, Find a place): pure ranking over `assets/places.json` (towns, named roads, landmarks) and the race starts; the panel, Go there / Set a pin and the travel card. Loaded when first used. |
| `sharelink.js`, `sharepanel.js` | Share my spot: `#spot=x,z,heading°,kind-type`. `readSpot` checks every value; the start screen offers it, `spawn.js` `startShared` checks the ground again once loaded. |
| `backup.js`, `backuppanel.js` | Settings → More → Backup. `KEYS` lists every localStorage key a file may hold, each with a check: **a new saved key needs a line there** (and a name in `SETTING_NAMES`); never multiplayer or visitor keys. |
| `loadprogress.js` | Bytes and map pieces for the start's bar, counted around `fetch` (world.js is unchanged); notices a dropped connection. Before main.js runs, the bar and message are the inline script in `index.html` (`yrBoot`). |
| `firstdrive.js` | Six prompts for a new player (`yr-first-drive-1`), skippable, replayed from Help. |
| `keys.js`, `help.js` | One table of actions → default key, label, group, and the player's changes (`yr-keys-1`). Listen with `isKey` / `keyDown` / `shortcut`, never with a key code; help and prompts name keys only with `data-key="<action>"` or `keyText`. A new action also needs a line in help. How to play's tabs. |
| `controlspage.js` | Settings → Driving (or Help) → Change the controls: change keys, controller buttons, mouse look. Loaded when first opened. |
| `gamepad.js` | Controller: `PAD_ACTIONS`, the player's buttons and rumble (`yr-pad-1`). A press becomes a key event with `e.action`; only pads that were touched and have the standard layout. |
| `crashview.js` | First person while an aircraft crashes: 0.3 s in the seat with the cabin held still, then a steady camera behind and above the wreck. Only draws; `outside` = the seat is empty (main.js `seatView`). `keepSeatClear`: cars and bikes stay in the seat; the eye is moved the least that keeps it out of the ground and walls. |
| `touchmode.js`, `touch.js`, `touchtilt.js`, `touch.css` | Phones and tablets. `touchmode.js` is always loaded and switches between touch and keyboard by what was used last; the rest is fetched at the first touch. Held buttons go into `touchHeld` (keys.js), taps become key events with `e.action`. Layouts a, b, c: `?touch=`, `yr-touch-1`. Everything in touch.css starts from `body.touch`. |
| `phoneview.js` + the script at the top of `index.html` | A phone (touch, screen under 600 px) gets a page that only holds the game in a same-origin frame. If that page is upright when driving begins (rotation lock), it turns the frame 90°, so sizes, media rules, touches and lists inside are those of an ordinary sideways page: nothing in the game corrects points itself. `parent.yrView`: `turned`, `side` (`yr-turn-1`), `sideways`, `typing` (upright while text is written). `host` is the page with the address bar and full screen. The notch reaches the game as `--st --sr --sb --sl`. `body.sideways` while turned; lists need `touch-action: pan-x pan-y` then. In tests use `tools/lib/touchpage.mjs`: `window.game` is in the frame. |
| `device.js` | `handheld`: phone or tablet. Chooses the phone graphics, the smaller store of map squares and no full-size map picture. |
| `mouselook.js` | Looking around with the mouse or right stick (`yr-look-1`); turns the finished camera only. |
| `photomode.js`, `replay.js`, `replaybuffer.js` | One `stage` at a time (main.js `openStage`): the game stands still, all keys go to the stage, the HUD is hidden. Loaded when first used; `replaybuffer.js` always records (4 MB, fixed). Not in multiplayer races. |
| `comfort.js` | Color-blind friendly colours (`signal(name)`), text size (`.big-text`, `--text` in presentation.css: list new panels there), camera shake and Reduce flashes (`yr-comfort-1`). |
| `gamemenu.js`, `settingsgroups.js` | The ☰ Menu: six entries, Photos and sharing is a second page of it. Settings: five groups (World, Sound, Graphics, Driving, More), one at a time, the last one kept in `yr-settings-group-1`. The Garage opens from the V picker (`#garage-button`). Esc goes back one level. A new setting is a `.set-row` or `.set-switch` in its group. |
| `settings.js` | `createSettings`: Settings / Controls / Help panels, keyboard focus + UI input filtering (game keys are blocked while a panel is open: `settings.open`). |
| `index.html` | HUD markup, start screen (`#start-screen`), panels, credits line (`#credits`), all page CSS. |

### `tools/` (Python = offline data; Node = tests)
| File | What it does |
|---|---|
| `fetch_tiles.py` | Defines `TILE_SET` (which 2 km tiles exist: base block + Hwy 18 band + McMinnville), constants (`TILE`, `HSTEP`, `MARGIN`, projection `K`, `R`), and downloads raw per-tile data to `data/raw/tiles/` (~35 s/tile): satellite, lidar DEM, tree heights; OSM for the whole bounding box (`data/raw/osm_region.json`). |
| `build_tiles.py` | **The big baker** (~5 min, ~3.5 GB RAM for 51 tiles). Builds global grids (heights, path smoothing, ponds, road carving) then cuts tiles. Writes `game/assets/tiles/<tx>_<tz>/*` and `game/assets/world.json`. `YR_ASSETS=<dir>` writes elsewhere (build there, then swap in). `rdp()` simplifier — closed loops must be measured from the start point. |
| `roadnet.py` | Road network for build_tiles: junctions from shared OSM points, dead ends joined, junction pieces (curved corners/end caps), per-road height profiles, terrain carved under every road. Read its docstring before touching roads. |
| `build_minimap.py` | Bakes `game/assets/minimap.webp`, `minimap-preview.webp`, `minimap-track.webp` + `minimap.json` (a few minutes). |
| `build_places.py <raw data> [out]` | Bakes `game/assets/places.json` (names for the map search, under 300 kB) from the raw OSM tiles; leaves out roads the game does not draw. Run again after a map rebuild. |
| `challenge_routes.py` | Plans race routes along the built road/trail strips (shortest path, surface-weighted), checkpoints, ramps, walls `track`, jet ring courses; keeps routes and opened-out walls off water deeper than 0.3 m; writes `game/assets/challenges.json` (~8 s). **Re-run after any tile rebuild.** Edit `CHALLENGES` to add a race. |
| `build_world.py`, `align.py`, `check_align.py`, `mapdata.py`, `fetch_chm.py` | Old single-campus map builder and the trail-map → satellite alignment (6 landmarks, ~5–14 m error); trails are extracted from `reference/Delphiantrailsmap.png`. Mostly historical; `align`/`mapdata` are imported by build_tiles. |
| `make_engine_banks.py`, `make_crash_sound.mjs` | Cut the engine banks and the crash from the original recordings (names inside; not in the repository). Heavy gate. |
| `make_rain_sound.py` | Builds the rain loop. |
| `make_engine_sound.py` | Builds the hatchback's `game/assets/audio/engine_*.wav` from the CC0 recordings. |
| `make_engine_sounds.py` | Synthesises every other ground / piston engine's loops (`game/assets/audio/engines/`) and writes `game/src/audio/engineloops.js` (~10 s). Credits: `game/assets/audio/CREDITS.md`. |
| `serve.py` | No-cache dev server (port 8173). |
| `drive.mjs` | Headless physics test drives (see test table). Imports `game/src/*` directly and the real tile files. |
| `shot.mjs`, `stream_test.mjs`, `vehicles_test.mjs`, `start_test.mjs`, `campus_test.mjs`, `jet_*_test.mjs` | See test table. |

## 3. Data flow

```
data/raw (git-ignored: NAIP satellite, 3DEP lidar, tree heights, OSM json, trail map)
   │  tools/fetch_tiles.py  (TILE_SET)
   ▼
tools/build_tiles.py  ←  tools/roadnet.py, align.py, mapdata.py
   ▼
game/assets/tiles/<tx>_<tz>/   + game/assets/world.json
   ▼  (tools/build_minimap.py → minimap*.webp ; tools/challenge_routes.py → challenges.json)
game/src/world.js fetches a tile's files → data.js makeTileData → world queries
   ├─ physics (car/bike/jet/glider/track) uses ONLY the world queries
   └─ rendering (world.js, roads.js, campusmodel.js) builds meshes from the same data
```

Growing a finished map again: `YR_BASE` = its assets, `YR_PLAN` = a plan file (`tools/next_map.json`: squares to add,
rim, size limits), see `tools/check_expansion.py`. `tools/fetch_ring.py` gets roads, water, land use and buildings for the
new squares in resumable pieces (old objects keep their shape). `tools/expand_tiles.py` prepare and bake need no finished
tiles, so another computer can do them; `tools/region_parcels.py` packs what it needs and brings the finished regions back
for `--phase join`. `tools/check_derived.py GAME --changed changed-tiles.txt` compares every finished square byte for byte.
After the join, `YR_ASSETS=<copy> tools/repair_borders.py --out DIR` mends the last named faults at old map rims (stray road
ends, one track, one dip) and copies only the changed files plus `list.txt`; a second run changes nothing. Check with
`check_derived.py --repaired list.txt`, `seam_test.mjs --at 7_-20,5_-15` and `repair_borders_drive.mjs --check`.
Rebuild the minimap and the navigation graph afterwards.

For a staged expansion, finish the regional join first. Once the joined map has
`world.json`, places, signs and challenges, run the building pass through the heavy gate
before final validation and publication. Use a fresh copy of the joined assets for each bake.

```bash
YR_ASSETS="$stage/game/assets" python tools/clear_buildings.py --report "$stage"
python tools/clear_buildings_test.py
node tools/building_clearance_test.mjs
```

This changes only the buildings array of affected packed tiles. Check `changed-tiles.txt`,
`buildings.json` and `exceptions.json` in the stage. Review protected or hand-made sites
against the road before shipping. Run the signs and race checks on the finished tiles.

**`world.json`**: `tile` (2000), `hstep` (4.0 m), `hn` (501 vertices per tile side), `hm` (8 margin vertices),
`surfN` (2000), `tiles` (list of [tx,tz] that exist — the source of truth for what exists), `extent` (bounding box
only), `spawn`, `ponds` (levels).

**Per tile `game/assets/tiles/<tx>_<tz>/`:**
| File | Format / content |
|---|---|
| `height.bin` | float32 little-endian, (hn+2·hm)² = 517² heights on a 4 m grid: the tile's 501² vertices plus an 8-vertex margin so neighbours match (no seams). Already carved under roads. |
| `surface.bin` | uint8, 2000×2000 at 1 m, row = z, col = x. Classes: 0 grass, 1 forest floor, 2 dirt trail, 3 asphalt, 4 gravel, 5 water/pond bed, 6 concrete/building pad, 7 running track (names in `SURFACES`, world.js). |
| `ponds.bin` | uint16, same 517² padded grid as `height.bin`: pond id per vertex (0 = none), ids match `tile.json` `ponds` keys. |
| `trees.bin` | float32 records `[x, z, height, broadleaf]` (broadleaf 0/1), world coordinates. |
| `ground.png` | 2048² stylised ground colour picture (one per tile; textured on the terrain). |
| `tile.json` | `tx`, `tz`; `buildings`: `[{pts:[[x,z],…], h}]` (OSM footprints, `h` = height m); `paths`: render strips `[{kind:'asphalt'|'gravel'|'trail', w (width m), pts:[[x,z],…], yc:[[y, crossSlope],…]}]` where `yc[i]` = baked centre-line height and cross slope (height change per metre toward the left) for point i; `physPaths`: same for physics (can differ slightly from `paths`: includes pieces the renderer merges/skips); `junctions` / `physJunctions`: `[{kind, c:[x,z,y], ring:[[x,z,y,flag],…]}]` (road ends joined by curved corners, ring flag 1 = open corner edge needing a skirt); `ponds`: `{id: waterLevel_m}`. |

**`data.js` → world queries** (these are the physics contract): `heightAt(x,z)` = height of the drivable ground at that
point (terrain, plus road strips with their baked cross slope and any active ramps on top; see `data.js` for the exact rule), `terrainAt` raw ground,
`surfaceAt(x,z)` class number (road strips override the raster), `normalAt`, `waterLevelAt`, `treesNear` /
`buildingsNear` (callbacks with colliders; trees include height + broadleaf args), `rampAt`. Tiles that aren't
loaded return nothing; the vehicles hold the last loaded ground.

## 4. Conventions

- **Coordinates:** metres; x east, z south, y up. Vehicle local axes: +z forward, +y up, +x left. Vehicles' `yaw`
  convention: forward direction `fx = sin(yaw)`, `fz = cos(yaw)`.
- **Physics:** fixed **120 Hz** step (`STEP`), rendering interpolates (`interpolate`/`renderPos`). Never tie physics to
  frame time. Game **gravity is 24 m/s²** (arcade), not 9.8 — "× g" limits in game units are ≈2.5 real g.
- **Vehicle interface** (`game/src/vehicle.js`): `pos`, `quat`, `vel`, `ang`, `renderPos`, `renderQuat`, `mesh`,
  `step(dt, input)`, `reset(x, z, yaw)`, `resetToSafe()`, `syncMesh(dt)`, plus read-outs other code uses: `grounded`,
  `surface`, `airTime`, `hit`, `landing`, `slip`, `drifting`, `latAcc`, `lonAcc`, `wheels` (tyre marks/dust). New
  vehicles must implement it. Code that was handed "the car" once should use the `player`/`activeProxy`.
- **Physics only through the world queries** `heightAt / surfaceAt / normalAt / treesNear / buildingsNear /
  waterLevelAt` (+ `terrainAt / loadedAt / extent` for bookkeeping). Never read tile arrays or meshes from physics —
  the headless tests have no meshes.
- **Rendering vs data:** `data.js`, `campus.js`, `track.js` must stay free of three.js/DOM (the Node tests import
  them). Meshes live in `world.js`, `roads.js`, `campusmodel.js`.
- **Colours:** vertex colours are linear; convert sRGB hex (as `campusmodel.js` does) or things look washed-out.
- **Debug hooks:** `window.game` = `{scene, sun, effects, setCam(m), teleport(x,z,cls), car, world, input, keys,
  tuning, camera, renderer, minimap, challenges, pinGuide, glider, bikeGlider, vehicles}`. `?debug` or **F8** shows an
  input/gamepad/saved-settings readout. Browser tests drive the game through these.
- **Key bindings already taken** (don't reuse): W/A/S/D + arrows (drive; jet: W/S throttle, ↑/↓ pitch, ←/→ roll,
  A/D rudder), Space (handbrake / jet brakes / bike slide), Shift (bike wheelie), R (reset to safe spot), F (flip
  upright), H (home to campus), C (camera), G (glider), T (settings/tuning), Tab (panel focus), V (vehicle picker;
  1/2/3, ←→/A-D, ↑↓/W-S, Enter, Esc inside it), J (race menu; ←→↑↓ 1–4 Enter Esc inside; Backspace restarts a race, Esc quits; N next race on the finish screen), M (full
  map; Esc closes), P (remove pin), + / − / 0 (map zoom), F8 (debug), Esc (skip the first drive). Letter keys
  also match by the letter printed on the key (AZERTY/Dvorak) via `e.key`.
- **localStorage keys:** `yr-tuning-2` (car), `yr-tuning-bike-1`, `yr-tuning-jet-1` (only known keys with real
  numbers are loaded, clamped to the menu range), `yr-best-1` (race best times + splits), `yr-medals-1` (best race medal per race), `yr-pin-1`,
  `yr-last-place-1`, `yr-keys-1`, `yr-pad-1`, `yr-look-1`, `yr-comfort-1` (only changes from the usual), `yr-first-drive-1`, `yr-welcome-hidden-1` (only read: marks an older player), `yr-sound-1` (Master / Engines / Effects volumes, 0–1), `yr-atmo-2` (day/night cycle on/off, fixed look, weather, season; replaces `yr-atmosphere-1`), `yr-graphics-2` (Graphics mode + Auto's measured pick). Bump the suffix if you change a stored format.
- **Surfaces / widths:** trails are drawn 3× real width (~7–12 m) so they're drivable at speed; trees are cleared
  from trails and roads; roads are 12–17 m wide; no kerbs.
- **Fixed jump ramps** are listed in `assets/ramps.json` (`{name,x,z,yaw,w}`); they survive tile rebuilds as plain
  x/z, but check the road under them is still straight afterwards.

### Fitting a vehicle

The sports car (`models/sportscar.js`) is the worked example. Each part is separate; a type without the data stays as it was.
- **Lamps** (`models/signals.js`): `userData.lights.signals = { brake, reverse, left, right }`, lists of outlines in `lightMount` space.
  `lights.js` and `mp/remotes.js` do the rest from pedals, steering and speed. No key, nothing sent.
- **Windows** (`models/cabin.js`): `buildCabin({ floor, seat, walls, front, back, dash, wheel, head })` gives tub, seats and driver. Cut the
  body open under the glass, draw the panes with `glassMaterial()`, set `userData.cabin`. Near model only.
- **Dirt** (`models/dirt.js`): call `soilModel(root)` last. `cosmetics.js` feeds it; snow comes from `atmosphere.snowCover`.
- **Inside view**: a builder like `models/sportsinterior.js`, listed in `OWN` in `models/interiors.js`. Made from `Display`, `setNumber`,
  `createGearbox` (`dashdisplay.js`) and `createHands` (`hands.js`). List what to hide while seated in `hidden`; never cut the body.
- **Car insides** (`models/raceinterior.js`, `rallyinterior.js`, `hatchinterior.js`, `suvinterior.js`): one file per car, on `models/carcabin.js`.
  `shell()` lines the outside body from its own sections (`userData.section`, set by the type's model file), `seatView()` moves wheel, hands,
  gauges, lamps, night light and dents. The open race car returns `open: true` (rain falls in) and `cut(point)`: outside faces left out while you
  sit in it. Pictures with the game's displays: `tools/seat_shots.mjs --types race,rally --out <dir> [--bench]`.
- **Truck, tank, bikes** (`models/truckinterior.js`, `tankinterior.js`; `dirtinterior.js`, `sportbikeinterior.js` on `models/bikeseat.js`): also on
  `seatView()`. `cut(point, mesh)` leaves out outside faces that are made anew inside. Bikes: `barGroup()` holds everything that turns with the
  bars, in body space as they stand straight; `riderArms()` puts hands on the grips and forearms to elbows that stay (`gripHand` without a shoulder +
  `reachArms` in `hands.js`; the tank's levers use them too); `level` = how much of the lean the head takes back. The tank's camera sits in the
  driver's hatch, not on the gun: the gun is drawn anew without its square root, the dial in the middle shows where it points. Pictures:
  `tools/seat_shots.mjs --types truck,tank,bike/dirt,bike/sport`.
- **Closed cabin** (cars, bikes; finished: `models/sportsinterior.js`, the insides above): only glass is see-through, wherever the head turns.
  Build it to true size inside the outside model from its own sections, the eye where the helmet's eyes
  are. `models/cabinkit.js`: `linings` (flat faces toward the eye), `strips`, `limb`, `seatedBody`, `cutOpening` (your own hull with the
  cockpit cut out, live paint). Return `head` (turn limits, lean), `fov` (55–64) and `glass` (the panes).
  Then add the type to `FINISHED` in `tools/cabin_closed_test.mjs` and run it with
  `V=1`: it lists every hole and every part that sticks out. Pictures: `tools/cabin_shots.mjs --type <kind/type> --out <dir>`; look at them.
- **Aircraft cockpit** (finished: `models/fightercockpit.js`, `stealthcockpit.js`, `blackbirdcockpit.js`): one description each, metres from the
  pilot's eye, handed to `seat()` in `models/jetcockpit.js` (fields are listed above that function). It makes shell, rails, glare shield,
  seat, pilot, a hand on `stick` and `lever`, your own nose and the dashboard plate, and moves the hands. Give `addCockpit(root, { blockers, fit })` the
  result; `blockers` = outside meshes hidden while seated. Copy the nearest one: bubble canopy = `glass`, with a front frame = `bow` (stealth),
  closed roof with windows = `windows` + `nose.roof` (SR-71: every window is a hole in a flat facet). Centre stick: SR-71; yoke, collective or more throttles: `grips`.
  In `build()` draw instruments on a `Sheet` (`models/flightdials.js`: `dial`, `screen`, `words` for warning lamps, `horizonPane`, `compass`,
  `speed`, `mach`, `number`; new values go into `flightState`). Head-up symbols: `new Sheet({ weight: .18, outline: true })` + `ladder()`, which draw their own dark edge.
  Colours darker than about #101010 on a Sheet are not drawn. Nose stripes: same numbers inside and outside (`STRIPE`).
  Cabins with walls and windows (`airlinercockpit.js`, `propcockpit.js`, `helicockpit.js`; `stuntcockpit.js` is a bubble) use `cabin` with `room()` from
  `models/flightdeck.js` (flat wall pieces with window holes; it also makes glass and outer skin) and `controls` for their own yoke, cyclic or levers
  (`buildYoke`, `ramsHorn`). A seat off the middle: `eye = [height, forward, metres left]`; the camera reads the third number too. Lamps for slow
  aircraft: `SMALL_LAMPS`. Body class `seat-inside` (every inside view but the tank) moves the replay button to the top left, clear of the instruments.
  Tests: `cockpit_test`, `cabin_closed_test`, `steering_side_test`; pictures `tools/cockpit_shots.mjs --types <id>`, a real flight `tools/cockpit_flight.mjs --type <id>`.
- **Mirrors** (`models/mirrors.js`): put `mirrorGlass([...])` in the inside view and return `mirrorAt`. One shared picture, High/Ultra only.
- Then run `vehicle_parts_test`, `interiors_test`, the type's model test and `vehicle_parts_shots --type <type>`, and look at the pictures.

## 5. Rules for agents

1. **Verify, don't assume.** A task is done only when every item of its "done when" checklist is proven: run the
   physics tests (`npm run drive`) after touching `car.js`, `data.js`, `campus.js`, `track.js` or world data; take
   **headless screenshots** (`tools/shot.mjs`) and look at them for anything visual; check **page errors** (the
   scripts print `PAGE ERROR`) and **fps/slow frames** after anything that adds per-frame work. Report each item with
   its evidence; say plainly what you could not verify. Never tick an item you didn't run.
2. **Do not push.** Commit locally if asked, but **never push to `main`** (it deploys live) unless the project owner
   says so in your task. Don't force-push, rewrite history, or switch someone else's branch.
3. **Commit identity:** use the repo's public identity (user name `Distractodog`, the GitHub noreply email the owner
   gives you) — never a personal name or email. Check with `git config user.name` before committing.
4. **Keep it public-safe:** this repo is public. No personal names/emails, no absolute local paths, no secrets or API
   keys, in code, comments, docs or commit messages. Use relative paths.
5. **Private files:** `CLAUDE.md` and `PLAN.md` (if present) are git-ignored private notes — don't commit, quote or
   publish them. `data/raw/`, `.venv/`, `node_modules/`, `__pycache__/` are also git-ignored.
6. **Several agents may work at once.** Stay inside the files your task names; put new code in **new small files**
   rather than growing `main.js`, `world.js`, `data.js` or `build_tiles.py`; don't reformat or reorganise files you
   don't own; make small, targeted edits to shared files and say which lines. Don't touch tile assets
   (`game/assets/tiles/**`) unless your task is a tile-rebuild package.
7. **Don't rebuild tiles for nothing.** A rebuild rewrites ~480 MB and every rebuild re-commits all tiles, growing git
   history by that much. Tile-rebuild work is batched into one agreed rebuild.
8. **Size budget:** GitHub Pages limit ~1 GB; assets are ~560 MB now. Don't add big files casually.
9. **Performance budget:** the game targets 60 fps. Everything new needs a cheap far version and must not make
   any measured spot slower than its baseline (see the task's budget).
10. **The owner's decisions win:** no kerbs, 1000 km/h top speed, arcade physics, low-poly flat shading. Ask before
    reversing one.

## 6. Gotchas

- **Server/port:** use `http://127.0.0.1:8173`, not `localhost` (stale cached files). If the port is taken, a
  server from another session may already be serving the same folder — reuse it.
- **Hidden browser tab = ~12 fps**, tiles barely load. Measure speed in **headless Chrome**, which is itself slower
  than a real browser (8–12% slow frames is normal there); judge changes by before/after at the same spot.
- Headless Chrome 404s on `/favicon.ico` — harmless.
- `npm run drive`'s accel test hits trees after ~9 s, so it can't measure top speed. For top speed, stub the world
  flat (heightAt/terrainAt constant, surfaceAt = 3 asphalt, no trees/buildings) and start at x = −4900 heading east.
- **Teleporting** the car to a spot that hasn't streamed in: the game pulls it back to the last loaded ground. Hold
  it there (set pos, `car._lastLoaded = null`, repeat every 100 ms until `world.loadedAt(x,z)`) like `goHome()` in
  `main.js`; `game.teleport(x, z)` does this for simple cases.
- Gravity is 24 m/s²: a glider drag cap written in "g" would crush a fast glide (opening at 1200 km/h once dropped
  to 300 in 0.5 s). The cap is a fixed 9.8 m/s².
- `rdp()` in `build_tiles.py`: a closed polyline (start = end) must be measured from its start point or the whole loop
  collapses to zero length (this once made roundabouts/cul-de-sacs vanish and 3-way junctions look 4-way).
- Pond rims are protected from road carving only down to 0.15 m above that pond's water; pond beds are never carved.
- **Road clip check:** terrain poking above the road surface must stay ~0.02% of road-strip area (0.019% now). Re-measure
  after any change to road carving.
- After rebuilding tiles: run `build_minimap.py` and `challenge_routes.py`, or race arches end up off the roads.
- OSM is fetched for the whole bounding box; to add tiles add them to `TILE_SET`, delete `data/raw/osm_region.json`,
  run `fetch_tiles.py`, then rebuild.
- Campus: a footprint whose wall lies exactly on another part's wall z-fights (flickers) — end the part at the other
  part's back face. Colours are sRGB in `campus.js` and linear in meshes. Heights are above the building's `floorAt`.
- Input: `game.keys` holds physical codes (tests add to it directly); `main.js` also checks `letters`. A non-standard
  or never-touched gamepad is ignored; W/S beat the pad triggers. To repro keyboard-layout bugs, dispatch CDP
  `Input.dispatchKeyEvent` with `code` and `key` set separately and stub `navigator.getGamepads`.
- Saved tuning from older versions is migrated/clamped; a saved `null` or `throttleRate: 0` once froze the game —
  load only known keys with real numbers.
- Camera: the jet camera carries the vehicle's rendered displacement before smoothing (avoids speed-triggered snaps);
  test the real camera function with `jet_camera_test.mjs`.
- Jet flight turns at actual manifest tile edges (`world.json` `tiles`), not the bounding rectangle — the map is a
  band, not a rectangle.
- Open known bugs are listed in the owner's work packages (rare glider stuck-bank glitch, glider not blocked during
  challenges, jet visual verification gap).
- Data credits (OSM ODbL, USGS public domain, Meta/WRI CC BY 4.0, CC0 engine sound) live in the `#credits` line of
  `game/index.html` and `README.md`; update both if you add a data source.
