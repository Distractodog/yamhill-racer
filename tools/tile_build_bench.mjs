// Time and size of a tile's meshes as the worker builds them: node tools/tile_build_bench.mjs [tiles]
// Run it alone, through the heavy gate; compare two versions on the same machine. Best of 5 per tile.
import fs from 'node:fs';
import { W, loadTile } from './lib/disktile.mjs';
import { tileMeshes } from '../game/src/tilemeshes.js';
const file = new URL('../game/assets/signs.json', import.meta.url), signs = fs.existsSync(file) && JSON.parse(fs.readFileSync(file));
const tris = g => (g.index ? g.index.length : g.attributes.position[0].length / 3) / 3, road = r => (r.geometry ? tris(r.geometry) : 0) + r.children.reduce((n, c) => n + road(c), 0);
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['10_-6', '2_1', '0_0', '7_1']) {
  const td = await loadTile(name), paint = signs && signs.tiles[name]; td.signs = paint ? { paint: { s: [], ...paint }, texts: signs.texts } : null;
  let best = Infinity, out;
  for (let k = 0; k < 5; k++) { const at = performance.now(), steps = tileMeshes(td, W); let r; while (!(r = steps.next()).done); out = r.value; best = Math.min(best, performance.now() - at); }
  console.log(name, JSON.stringify({ ms: Math.round(best), roads: out.roads.reduce((n, r) => n + road(r), 0), near: out.buildingLods.reduce((n, b) => n + tris(b.near), 0), far: out.buildingLods.reduce((n, b) => n + tris(b.far), 0),
    houses: td.buildings.length, signs: (out.signs || []).reduce((n, b) => n + tris(b.geometry), 0), signBlocks: out.signs?.length || 0 }));
}
