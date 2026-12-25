// Which map tiles take longest to build? Runs the workers' own code (decode, aerial picture, meshes) and the main
// thread's tile data in Node, one tile after another, and prints the slowest. For choosing stream_test.mjs flights.
//   node tools/tile_cost.mjs [how many: default 120] [report.json]      (heavy gate; ~1 s a tile)
// All tiles would take half an hour: it takes the largest by building list, by trees and by all files together, plus
// every 40th of the rest, so a slow kind that is not large still shows.
import fs from 'node:fs';
import { makeTileDataSteps } from '../game/src/data.js';
import { applyStorefronts, STORE_TILES } from '../game/src/storefronts.js';
import { readTileRaw, decodeTileSteps } from '../game/src/tilepack.js';
import { tileMeshes, simpleChunks } from '../game/src/tilemeshes.js';
import { aerialPaint } from '../game/src/aerialpaint.js';

const drain = steps => { let r; do { r = steps.next(); } while (!r.done); return r.value; };
const root = new URL('../game/assets/', import.meta.url), count = +(process.argv[2] || 120);
const W = JSON.parse(fs.readFileSync(new URL('world.json', root))), stores = JSON.parse(fs.readFileSync(new URL('storefronts.json', root)));
const size = (name, file) => { try { return fs.statSync(new URL(`tiles/${name}/${file}`, root)).size; } catch { return 0; } };
const tiles = W.tiles.map(([tx, tz]) => ({ tx, tz, name: `${tx}_${tz}` }));
for (const t of tiles) { t.json = size(t.name, 'tile.json.gz'); t.wood = size(t.name, 'trees.bin.gz'); t.all = t.json + t.wood + size(t.name, 'height.bin.gz') + size(t.name, 'surface.bin.gz'); }
const pick = new Set();
for (const key of ['json', 'wood', 'all']) for (const t of [...tiles].sort((p, q) => q[key] - p[key]).slice(0, Math.ceil(count / 3))) pick.add(t);
tiles.forEach((t, i) => { if (i % 40 === 0) pick.add(t); });
const ms = f => { const t = performance.now(), value = f(); return [Math.round(performance.now() - t), value]; };
const out = [];
for (const t of [null, ...pick]) {                 // the first one twice: warm-up
  const { tx, tz, name } = t || [...pick][0];
  const raw = await readTileRaw(file => { const b = fs.readFileSync(new URL(`tiles/${name}/${file}`, root)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, W.packed);
  const [decode, data] = ms(() => drain(decodeTileSteps(raw)));
  const [paint] = ms(() => { try { drain(aerialPaint(W, tx, tz, data, [])); } catch {} });
  const [simple] = ms(() => drain(simpleChunks(W, tx, tz, data.hbuf)));
  const [tileData, td] = ms(() => drain(makeTileDataSteps(W, tx, tz, data)));
  if (STORE_TILES.has(name)) applyStorefronts(td, stores);
  const [meshes] = ms(() => drain(tileMeshes(td, W)));
  if (t) out.push({ name, buildings: td.buildings.length, trees: td.treeCount, kb: Math.round(t.all / 1024), decode, paint, simple, tileData, meshes });
}
out.sort((p, q) => q.meshes - p.meshes);
console.table(out.slice(0, 30));
const mid = key => out.map(t => t[key]).sort((a, b) => a - b)[out.length >> 1];
console.log(out.length, 'tiles measured; median meshes', mid('meshes'), 'ms');
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out));
