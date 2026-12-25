// Checks over the whole map that need no browser: node tools/scenery_audit.mjs [--part 0/4]
//  trees: a distant tree has no trunk, so its shape must reach the ground at its foot, on every terrain level
//         it can be seen with; "was" is the same count for shapes that ended 0.15 (conifer) and 0.22 (broadleaf) up
//  roads: drawn road samples lying under the finest ground
import { loadTile, tileNames, myShare } from './lib/disktile.mjs';
import { isLeafy, treeTable } from '../game/src/treeshapes.js';
import { TERRAIN_STEPS } from '../game/src/terrainmesh.js';
// the highest foot among the shapes of a kind
const foot = (level, leafy) => Math.max(...treeTable(level).shapes.filter((s, n) => isLeafy(n) === leafy).map(s => Math.min(...s.points.map(p => p[1]))));
const NOW = [foot('far', false), foot('far', true)], WAS = [0.15, 0.22], SINK = 0.3, SEEN = 0.5; // metres of air that show
const near = [foot('near', false), foot('near', true)];
const zeros = () => TERRAIN_STEPS.map(() => 0);
const out = { tiles: 0, trees: 0, steps: TERRAIN_STEPS, nearFoot: near, farFoot: NOW, floating: zeros(), was: zeros(), worst: 0, samples: 0, roadUnder: 0 };
for (const name of myShare(tileNames())) {
  const td = await loadTile(name); out.tiles++;
  const { H, NN, gx0, gz0, hs } = td;
  const level = (x, z, st) => { const j = Math.floor((x - gx0) / hs / st) * st, i = Math.floor((z - gz0) / hs / st) * st;
    if (i < 0 || j < 0 || i + st >= NN || j + st >= NN) return Infinity;
    const u = ((x - gx0) / hs - j) / st, v = ((z - gz0) / hs - i) / st, a = H[i * NN + j], b = H[i * NN + j + st], c = H[(i + st) * NN + j], d = H[(i + st) * NN + j + st];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); };
  for (let t = 0; t < td.treeCount; t++) {
    const x = td.trees[t * 4], z = td.trees[t * 4 + 1], h = td.trees[t * 4 + 2], b = td.trees[t * 4 + 3] > 0 ? 1 : 0, y = td.terrainAt(x, z) - SINK; out.trees++;
    TERRAIN_STEPS.forEach((st, k) => { const g = level(x, z, st), air = y + NOW[b] * h - g;
      if (air > SEEN) out.floating[k]++; if (y + WAS[b] * h - g > SEEN) out.was[k]++; if (k === 0 && air > out.worst) out.worst = air; });
  }
  for (const r of td.renderRoads) for (let i = 0; i < r.n; i += 8) for (const o of [0, r.hw * .8, -r.hw * .8]) {
    const y = r.y[i] + r.c[i] * o; out.samples++;
    const g = level(r.x[i] + r.lx[i] * o, r.z[i] + r.lz[i] * o, 1); if (g !== Infinity && g > y) out.roadUnder++;
  }
}
console.log(JSON.stringify(out));
