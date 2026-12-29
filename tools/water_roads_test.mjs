// Water and roads: no drawn water above, in or flickering against a road, junction or sidewalk that is not a bridge,
// no road that is not a bridge wet for the physics, and the rivers and ponds still whole. Pure data, no browser.
//   node tools/water_roads_test.mjs                    the fixed tiles below
//   node tools/water_roads_test.mjs --all [--part 0/8] every tile of the map (parts: two at a time at most)
//   --tiles 7_1,3_0   these    --before   the sheet as it was drawn before watermesh.js (counts only)    --json file
import fs from 'node:fs';
import { readTileData } from '../game/src/tilepack.js';
import { roadHalfWidth } from '../game/src/ramps.js';
import { waterInput, waterMesh } from '../game/src/watermesh.js';

const TILES = ['-17_-6', '-3_-13', '-12_1', '19_-13', '15_12', '23_1', '-13_-16', '-9_-21', '7_1', '2_1', '-2_2', '0_0'];
const FLICKER = -0.03, DROWNED = 1;       // m: water this close under a road shows; a road this far under it is drowned
const argv = process.argv.slice(2), opt = name => { const i = argv.indexOf('--' + name); return i < 0 ? null : argv[i + 1] || ''; };
const before = argv.includes('--before');
// --data <file>: another version's data.js, to count its wet roads
const { makeTileData, makeWorld } = await import(opt('data') ? new URL(opt('data'), `file:///${process.cwd().replaceAll('\\', '/')}/`) : '../game/src/data.js');
const A = new URL('../game/assets/', import.meta.url), W = JSON.parse(fs.readFileSync(new URL('world.json', A)));
makeWorld(W);
const HS = W.hstep, HM = W.hm, N = W.hn - 1;
let list = opt('tiles') ? opt('tiles').split(',').map(t => t.split('_').map(Number)) : argv.includes('--all') ? W.tiles : TILES.map(t => t.split('_').map(Number));
const [part, of] = (opt('part') || '0/1').split('/').map(Number); list = list.filter((_, i) => i % of === part);

function oldMesh(td) {
  const lv = (a, b) => { const k = td.pondId[(a + HM) * td.NN + b + HM]; return k ? td.waterLevel[k] : undefined; }, out = [];
  const y = (a, b) => { const v = lv(a, b); if (v !== undefined) return v; let m = -Infinity; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const w = lv(a + p, b + q); if (w > m) m = w; } return m; };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if ([[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]].every(q => lv(...q) === undefined)) continue;
    const a = y(i, j), b = y(i, j + 1), c = y(i + 1, j), d = y(i + 1, j + 1), x = td.x0 + j * HS, z = td.z0 + i * HS;
    out.push(x, a, z, x, c, z + HS, x + HS, b, z, x + HS, b, z, x, c, z + HS, x + HS, d, z + HS);
  }
  return out.length ? new Float32Array(out) : null;
}
// height of the drawn water at a point, -Infinity where there is none
function sheet(td, P) {
  const cells = new Map();
  for (let t = 0; t < P.length; t += 9) {
    const k = Math.floor(((P[t + 2] + P[t + 5] + P[t + 8]) / 3 - td.z0) / HS) * N + Math.floor(((P[t] + P[t + 3] + P[t + 6]) / 3 - td.x0) / HS);
    let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(t);
  }
  const at = (x, z, cell) => {
    let best = -Infinity;
    for (const t of cells.get(cell) || []) {
      const ax = P[t], az = P[t + 2], ux = P[t + 3] - ax, uz = P[t + 5] - az, vx = P[t + 6] - ax, vz = P[t + 8] - az, det = ux * vz - uz * vx;
      const a = ((x - ax) * vz - (z - az) * vx) / det, b = (ux * (z - az) - uz * (x - ax)) / det;
      if (a > -1e-6 && b > -1e-6 && a + b < 1 + 1e-6) best = Math.max(best, P[t + 1] + a * (P[t + 4] - P[t + 1]) + b * (P[t + 7] - P[t + 1]));
    }
    return best;
  };
  const cellOf = (x, z) => { const j = Math.floor((x - td.x0) / HS), i = Math.floor((z - td.z0) / HS); return i < 0 || j < 0 || i >= N || j >= N ? -1 : i * N + j; };
  return { cells, at, y: (x, z) => at(x, z, cellOf(x, z)) };
}

const sum = { tiles: 0, water: 0, triangles: 0, checked: 0, drawn: 0, wet: 0, drowned: 0, bridges: 0, holes: 0, roadHoles: 0, low: 0, roadLow: 0, spill: 0, unseen: 0, cracks: 0, open: 0, meshMs: 0, worstMs: 0 }, sites = [];
const t0 = Date.now();
for (const [tx, tz] of list) {
  const dir = new URL(`tiles/${tx}_${tz}/`, A);
  const td = makeTileData(W, tx, tz, await readTileData(async f => { const b = fs.readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, W.packed));
  sum.tiles++;
  const m0 = performance.now(), P = before ? oldMesh(td) : waterMesh(waterInput(td, W), td, W), ms = performance.now() - m0;
  if (!P) continue;
  sum.water++; sum.triangles += P.length / 9; sum.meshMs += ms; sum.worstMs = Math.max(sum.worstMs, ms);
  const S = sheet(td, P), groups = [];
  const raw = (x, z) => { const j = Math.round((x - td.gx0) / HS), i = Math.round((z - td.gz0) / HS), k = td.pondId[i * td.NN + j]; return k ? td.waterLevel[k] : undefined; };
  const check = (x, z, y, what, bridge) => {
    const w = S.y(x, z), wl = td.waterLevelAt(x, z), over = w - y;
    if (w === -Infinity && wl === -Infinity) return;
    sum.checked++;
    const drawn = over > FLICKER, wet = !bridge && wl > Math.max(td.terrainAt(x, z), y) + 0.001;
    if (!drawn && !wet) return;
    let g = groups.find(g => g.bridge === !!bridge && Math.hypot(g.x - x, g.z - z) < 40);
    if (!g) groups.push(g = { tile: `${tx}_${tz}`, x, z, bridge: !!bridge, what, over: -Infinity, drawn: false, wet: false, depth: 0, n: 0 });
    g.n++; g.drawn ||= drawn; g.wet ||= wet;
    if (wet) g.depth = Math.max(g.depth, wl - y);
    if (over > g.over) Object.assign(g, { over, x, z, what });
  };
  const beside = (x, z) => {
    for (let r = 1; r <= 7; r += 1.5) for (let a = 0; a < 12; a++) if (td.overlayAt(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r, -Infinity) > -Infinity) return true;
    return false;
  };
  const inside = (x, z) => x >= td.x0 && z >= td.z0 && x < td.x0 + W.tile && z < td.z0 + W.tile;
  const strips = r => {
    for (let i = 0; i < r.n - 1; i++) {
      const ex = r.x[i + 1] - r.x[i], ez = r.z[i + 1] - r.z[i], L = Math.hypot(ex, ez); if (L < 0.01) continue;
      for (let s = 0; s < L; s += 1) {
        const u = s / L, y = r.y[i] + (r.y[i + 1] - r.y[i]) * u, c = r.c[i] + (r.c[i + 1] - r.c[i]) * u;
        const put = (off, h, what) => { const x = r.x[i] + ex * u + ez / L * off, z = r.z[i] + ez * u - ex / L * off; if (inside(x, z)) check(x, z, h, what, r.bridge); };
        for (const side of [1, -1]) {
          const e = roadHalfWidth(r, i, side) * (1 - u) + roadHalfWidth(r, i + 1, side) * u;
          for (const k of side > 0 ? [0, 0.5, 0.98] : [0.5, 0.98]) put(side * k * e, y + c * side * k * e, r.kind);
          const k = r.walk?.[side > 0 ? 0 : 1], w = k ? k.w[i] + (k.w[i + 1] - k.w[i]) * u : 0;
          if (w > 0.05) for (const q of [0.1, 0.5, 0.95]) put(side * (e + w * q), y + c * side * e + k.h[i], 'sidewalk');
        }
      }
    }
  };
  td.renderRoads.forEach(strips);
  const tri = (a, b, c, what, bridge) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]))));
    for (let p = 0; p <= n; p++) for (let q = 0; q <= n - p; q++) {
      const u = p / n * 0.98 + 0.005, v = q / n * 0.98 + 0.005, at = k => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v;
      if (inside(at(0), at(1))) check(at(0), at(1), at(2), what, bridge);
    }
  };
  for (const j of td.physicsJunctions) {
    for (let k = 0; k < j.ring.length; k++) tri(j.c, j.ring[k], j.ring[(k + 1) % j.ring.length], 'junction', j.bridge);
    for (const { inner, outer } of j.walks || []) for (let k = 0; k + 1 < inner.length; k++) { tri(inner[k], inner[k + 1], outer[k + 1], 'corner walk', j.bridge); tri(inner[k], outer[k + 1], outer[k], 'corner walk', j.bridge); }
  }
  for (const g of groups) {
    sites.push(g);
    if (g.bridge) sum.bridges++; else { if (g.drawn) sum.drawn++; if (g.wet) sum.wet++; if (g.depth > DROWNED) sum.drowned++; }
  }
  // the water itself: every metre of every cell near a pool
  const near = new Set();
  for (const k of S.cells.keys()) near.add(k);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (td.pondId[(i + HM) * td.NN + j + HM]) near.add(i * N + j);
  for (const k of near) {
    const i = Math.floor(k / N), j = k % N;
    for (let v = 0.125; v < 1; v += 0.25) for (let u = 0.125; u < 1; u += 0.25) {
      const x = td.x0 + (j + u) * HS, z = td.z0 + (i + v) * HS, w = S.at(x, z, k), g = td.terrainAt(x, z), l = raw(x, z);
      const wl = td.waterLevelAt(x, z);                  // water for the physics that is not drawn beside a road
      if (wl > g + 0.3 && w < wl - 0.6 && beside(x, z)) sum.unseen++;
      if (l !== undefined && g < l - 0.15) {             // deep enough to matter: water must be drawn here
        if (w > g && w > l - 0.3 || td.overlayAt(x, z, -Infinity) > -Infinity) continue;
        const road = beside(x, z);                       // beside a road the water ends below its edge
        sum[w > g ? road ? 'roadLow' : 'low' : road ? 'roadHoles' : 'holes']++;
      } else if (l === undefined && w > g + 0.03) sum.spill++;                           // water lying on dry ground
    }
  }
  // neighbouring cells meet at the same height, and no edge of the sheet hangs open over the ground
  for (const k of S.cells.keys()) for (const [di, dj] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const i = Math.floor(k / N), j = k % N, i2 = i + di, j2 = j + dj; if (i2 < 0 || j2 < 0 || i2 >= N || j2 >= N) continue;
    for (const t of [0.07, 0.31, 0.57, 0.83]) {
      const x = td.x0 + (dj ? j + (dj > 0 ? 1 : 0) : j + t) * HS, z = td.z0 + (di ? i + (di > 0 ? 1 : 0) : i + t) * HS;
      const a = S.at(x, z, k), b = S.at(x, z, i2 * N + j2), g = td.terrainAt(x, z);
      if (a < g + 0.03) continue;
      if (b === -Infinity) sum.open++; else if (Math.abs(a - b) > 0.01) sum.cracks++;
    }
  }
}
for (const k of ['meshMs', 'worstMs']) sum[k] = +sum[k].toFixed(1);
const bad = sites.filter(g => !g.bridge).sort((a, b) => b.over - a.over);
const json = opt('json'); if (json) fs.writeFileSync(json, JSON.stringify({ sum, sites }));
console.log(JSON.stringify(sum), ((Date.now() - t0) / 1000).toFixed(0) + ' s');
for (const g of bad.slice(0, 12)) console.log(` ${g.tile} ${g.x.toFixed(0)},${g.z.toFixed(0)} ${g.what}: ${g.drawn ? `water ${g.over.toFixed(2)} m over it` : ''}${g.wet ? ` wet, ${g.depth.toFixed(2)} m` : ''} (${g.n} points)`);
if (!before) {
  const failed = sum.drawn + sum.wet + sum.cracks > 0;
  console.log(failed ? 'FAIL' : 'PASS', 'water off the roads'); process.exitCode = failed ? 1 : 0;
}
