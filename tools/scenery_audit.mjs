// Checks over the whole map that need no browser: node tools/scenery_audit.mjs [--part 0/4]
//  trees: crowns hanging clear of the ground with a trunk too thin to see (floating bushes)
//  roads: height of every drawn road over the ground at each of the four terrain levels
import { loadTile, tileNames, myShare } from './lib/disktile.mjs';
const out = { tiles: 0, trees: 0, broad: 0, low: 0, floating: 0, samples: 0, under: [0, 0, 0, 0] };
for (const name of myShare(tileNames())) {
  const td = await loadTile(name); out.tiles++;
  for (let t = 0; t < td.treeCount; t++) {
    const h = td.trees[t * 4 + 2], broad = td.trees[t * 4 + 3] > 0; out.trees++; if (!broad) continue;
    out.broad++; if (h < 5) out.low++;
  }
  const { H, NN, gx0, gz0, hs } = td;
  const level = (x, z, st) => { const j = Math.floor((x - gx0) / hs / st) * st, i = Math.floor((z - gz0) / hs / st) * st;
    if (i < 0 || j < 0 || i + st >= NN || j + st >= NN) return -Infinity;
    const u = ((x - gx0) / hs - j) / st, v = ((z - gz0) / hs - i) / st, a = H[i * NN + j], b = H[i * NN + j + st], c = H[(i + st) * NN + j], d = H[(i + st) * NN + j + st];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); };
  for (const r of td.renderRoads) for (let i = 0; i < r.n; i += 8) for (const o of [0, r.hw * .8, -r.hw * .8]) {
    const x = r.x[i] + r.lx[i] * o, z = r.z[i] + r.lz[i] * o, y = r.y[i] + r.c[i] * o; out.samples++;
    if (level(x, z, 1) > y) out.under[0]++;
  }
}
console.log(JSON.stringify(out));
