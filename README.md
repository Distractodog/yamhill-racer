# Yamhill Racer

A low-poly open-world racing game set on real roads and forest trails in Yamhill County, Oregon —
from Willamina through Sheridan and the hills to McMinnville and the country around them, on a map of
1,048 squares of 2 × 2 km. Runs in the browser, no install.

**Play:** https://distractodog.github.io/yamhill-racer/

## Make it yours

- Choose a spawn point on the map each time you open the game. **H** returns to that point for the rest of the session.
- Open **Garage** during free roam for vehicle paint, trim, wheels, liveries, race numbers and rider colors. Rotate the preview by dragging and zoom with the wheel. Save up to three looks per vehicle; **Wash & repair** removes dust, wetness and scuffs.
- Earn **Delphian green** by finishing the Long Walk climb, **Trail explorer** by finishing all three dirt-bike races, and **Sky captain** by finishing both jet races. Race progress and saved looks stay in your browser; previous best times count toward unlocks.
- Open **Atmosphere** for midday, golden hour, misty morning, dusk, night or rain. Weather, wear and cosmetics change appearance without changing vehicle performance or grip.
- The flat map zooms from the whole valley down to streets and buildings, revealing more detail as you zoom. Click to place a navigation pin.

## Controls

| Key | |
|---|---|
| W / S or ↑ / ↓ | throttle / brake (and reverse) |
| A / D or ← / → | steer |
| Space | handbrake — tap it while steering to drift |
| R | back to a recent spot on the road |
| H | return to your chosen spawn |
| C | change camera |
| T | vehicle tuning panel |
| V | choose car, dirt bike or jet |
| J | race list |
| F | flip upright / level the jet |
| G | open / fold the car or bike glider |
| M | full map |
| + / −, scroll or pinch | zoom the map around the pointer |
| 0 | fit the whole map |
| P | remove the map pin |
| Esc | close a menu or map; otherwise leave the race |

Drag to pan the map. The ☰ Menu has multiplayer, vehicles (with the **Garage**), races, photos and sharing, settings and help.

A gamepad works too (right trigger, left trigger, left stick, A for handbrake).

## How the world is made
- **Ground** — USGS 3DEP lidar elevation.
- **Forest** — trees are placed wherever the canopy-height data says trees really are.
- **Roads, buildings, lakes** — OpenStreetMap, widened so they're raceable; extra building outlines from Overture Maps (Microsoft ML buildings).
- **Trails** — traced from a hand-drawn trail map.
- The map is cut into 2 km tiles that stream in as you drive.

`tools/fetch_tiles.py` downloads the raw data per tile and `tools/build_tiles.py` bakes `game/assets/`.
`npm run drive` runs headless physics test drives. The game itself is plain ES modules + three.js (no build step):
serve `game/` with any static web server.

## Credits & data licences
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).
- Extra building outlines: © OpenStreetMap contributors, Microsoft, and [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) (buildings theme, ODbL).
- Shop names and addresses on NE 3rd Street, McMinnville, East First Street, Newberg, and in downtown Forest Grove, Woodburn and Salem, and in Sheridan, Carlton, Yamhill, Dayton and Amity: OpenStreetMap contributors (ODbL) and [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) places (CDLA-Permissive 2.0). The fronts are drawn after the National Register of Historic Places nomination 87001366 (National Park Service) and photographs on Wikimedia Commons by Visitor7 and Eric Shabaj (CC BY-SA 3.0) and M.O. Stevens (CC BY 3.0); no picture is part of the game. Newberg's fronts are drawn after the National Register nominations 00000450 (Union Block) and 07000555 (J.C. Penney Building), the Oregon Historic Sites Database (Oregon State Historic Preservation Office) and photographs on Wikimedia Commons by Visitor7 and M.O. Stevens (CC BY-SA 3.0 and public domain). Forest Grove's fronts are drawn after the National Register nomination SG100005727 (Forest Grove Downtown Historic District) and photographs on Wikimedia Commons by Another Believer (CC BY-SA 4.0), Visitor7 (CC BY-SA 3.0) and M.O. Stevens (CC BY 3.0 and public domain). Woodburn's fronts are drawn after the National Register nominations of the Bank of Woodburn (96001049) and the old City Hall, and photographs on Wikimedia Commons by Richard Bauer (CC BY 2.0), Andrew Parodi and Ian Poellet (CC BY-SA 3.0), Kingofthedead (CC BY-SA 4.0) and Hrystiv (public domain). Salem's fronts are drawn after the National Register nomination of the Salem Downtown State Street – Commercial Street Historic District (01001067) and photographs on Wikimedia Commons by M.O. Stevens (CC BY-SA 3.0 and 4.0, public domain), Melissa Mansour and Another Believer (CC BY-SA 4.0), Roman Eugeniusz (CC BY-SA 3.0), Katr67 (CC BY 3.0) and Joe Mabel (CC BY 4.0). Sheridan's fronts are drawn after the 2018 downtown survey in the Oregon Historic Sites Database (Oregon State Historic Preservation Office) and a photograph on Wikimedia Commons by M.O. Stevens (CC BY 3.0). Carlton's fronts are drawn after the National Register nomination of the Carlton State and Savings Bank (88000082), the Oregon Historic Sites Database and photographs on Wikimedia Commons by M.O. Stevens (CC BY 3.0 and CC BY-SA 3.0) and Gary Halvorson, Oregon State Archives. Yamhill's fronts are drawn after the Oregon Historic Sites Database and photographs on Wikimedia Commons by M.O. Stevens (public domain) and Gary Halvorson, Oregon State Archives. Dayton's fronts are drawn after the Oregon Historic Sites Database and photographs on Wikimedia Commons by Doug Kerr (CC BY-SA 2.0), Ian Poellet (CC BY-SA 3.0 and 4.0), M.O. Stevens, SveaA and Visitor7 (CC BY-SA 3.0). Amity's fronts are drawn after the 2011 downtown survey in the Oregon Historic Sites Database and photographs on Wikimedia Commons by Kingofthedead (CC BY-SA 4.0). Sources per building: `game/assets/storefronts/`.
- Elevation: USGS 3D Elevation Program; imagery used to colour the ground: USDA NAIP (both public domain).
- Tree heights: Meta & World Resources Institute, *High Resolution Canopy Height Maps* (CC BY 4.0).
- Engine recordings, crash and rain: real recordings by many authors (public domain, CC0, CC BY 3.0 and 4.0), edited for this game; tyres, other effects and the fallback engines are synthesised, the hatchback's fallback is GiocoSound's CC0 BMW set. Every author, source link, licence and edit: [audio credits](game/assets/audio/CREDITS.md).
- Lettering: [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type (SIL Open Font License 1.1, `game/assets/ui/archivo-LICENSE.txt`).
- Rendering: [three.js](https://threejs.org) (MIT).

### Road directions

While on a road, open the map (M), click ↱ Directions, then click a road destination.
The green line follows connected asphalt/gravel roads. Remaining distance stays inside the minimap while driving; leaving the route recalculates when you return to a road.
Use the × on the minimap distance badge to clear the route. Ordinary map pins still work.

After rebuilding tile roads, run `python3 tools/build_navigation.py` to refresh
`game/assets/navigation.json.gz`. Verify with `node tools/navigation_test.mjs`.
Roof support and terrain-aligned track paint have regression checks in
`tools/roof_landing_test.mjs` and `tools/terrainpaint_test.mjs`.

### Clear maps and glider colors

The map opens with a small overview; the full one downloads when you zoom in. Close views paint
1 m/pixel street pictures in a worker from the visible tiles' own files. `tools/build_minimap.py`
rebuilds the overview pictures from existing tiles without changing terrain. Run `node tools/minimap_detail_test.mjs` to verify loading/cache behavior.

Garage → Car / Dirt bike → Glider colors changes the wing/tail, center stripe, and accent panels for
the car and dirt bike separately. Make wing one color removes contrasting stripes;
Reset glider colors restores the red/white default. Palettes are saved locally.
