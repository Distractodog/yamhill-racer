// How much of the far land's woods is leafy, for its colour (game/src/woodlook.js): a square of 250 m a byte, 0 needle .. 240
// leafy, in steps of 16, over the map's extent. Run again after a map rebuild: node tools/build_far_woods.mjs
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { readTileRaw, decodeTileSteps } from '../game/src/tilepack.js';
const root = new URL('../game/assets/', import.meta.url), W = JSON.parse(fs.readFileSync(new URL('world.json', root)));
const CELL = 250, [x0, z0, x1, z1] = W.extent, w = (x1 - x0) / CELL, h = (z1 - z0) / CELL, all = new Float64Array(w * h), leafy = new Float64Array(w * h);
for (const [tx, tz] of W.tiles) {
  const raw = await readTileRaw(f => { const b = fs.readFileSync(new URL(`tiles/${tx}_${tz}/${f}`, root)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, W.packed);
  let r; const steps = decodeTileSteps(raw); do r = steps.next(); while (!r.done);
  const t = new Float32Array(r.value.tbuf);
  for (let i = 0; i < t.length; i += 4) { const k = Math.min(h - 1, Math.max(0, (t[i + 1] - z0) / CELL | 0)) * w + Math.min(w - 1, Math.max(0, (t[i] - x0) / CELL | 0)), size = t[i + 2] ** 2; all[k] += size; if (t[i + 3] > 0) leafy[k] += size * 4; }      // by the crowns' area: a leafy one is about twice as wide
}
const out = Uint8Array.from(all, (n, k) => Math.round(leafy[k] / (leafy[k] + n - leafy[k] / 4 || 1) * 15) * 16), packed = gzipSync(out, { level: 9 });
fs.writeFileSync(new URL('far-woods.bin.gz', root), packed); console.log(w, 'x', h, packed.length, 'bytes');
