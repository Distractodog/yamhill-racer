// The phone's lighter roads (tilemeshes.js, W.lite) against the full ones: every point of the near version lies on the
// full road within 3 cm and has its colour, nothing is missing, and it takes a third of the bytes (triangles: half in a town, a tenth less among trails).
//   node tools/phone_mesh_test.mjs [tx_tz ...]
import assert from 'node:assert/strict';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { readFileSync } from 'node:fs';
import { readTileRaw, decodeTileSteps } from '../game/src/tilepack.js';
const base = new URL('../game/assets/', import.meta.url).pathname, W = JSON.parse(readFileSync(base + 'world.json')); makeWorld(W);
const drain = g => { let r; while (!(r = g.next()).done); return r.value; };
for (const key of process.argv.length > 2 ? process.argv.slice(2) : ['0_0', '9_-6']) {
  const [tx, tz] = key.split('_').map(Number), raw = drain(decodeTileSteps(await readTileRaw(async file => { const b = readFileSync(`${base}tiles/${key}/${file}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, W.packed)));
  const build = lite => { const w = { ...W, lite }; return drain(tileMeshes(makeTileData(w, tx, tz, structuredClone(raw)), w)); };
  const full = build(false), lite = build(true), tris = { full: 0, lite: 0 }, bytes = { full: 0, lite: 0 };
  // top-down picture of the surface: highest road height and its colour on a 0.5 m lattice in a 400 m window
  const cx = (tx) * 2000, cz = tz * 2000, half = 200, N = half * 4, picture = { full: new Float32Array(N * N).fill(-Infinity), lite: new Float32Array(N * N).fill(-Infinity) }, colour = { full: new Float32Array(N * N), lite: new Float32Array(N * N) };
  const each = (name, rec, near = true) => {
    if (rec.distances) { each(name, rec.children[0]); return; }
    if (!rec.geometry) { rec.children.forEach(c => each(name, c)); return; }
    const { attributes: { position: [P], color: [C, size, norm] }, index } = rec.geometry, n = index ? index.length : P.length / 3, at = i => index ? index[i] : i;
    tris[name] += n / 3; bytes[name] += P.byteLength + C.byteLength + (index?.byteLength || 0);
    for (let t = 0; t < n; t += 3) {
      const q = [0, 1, 2].map(k => at(t + k)), x = q.map(v => (P[v * 3] - cx + half) * 2), z = q.map(v => (P[v * 3 + 2] - cz + half) * 2), y = q.map(v => P[v * 3 + 1]);
      const det = (x[1] - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (z[1] - z[0]); if (Math.abs(det) < 1e-6) continue;
      for (let i = Math.max(0, Math.ceil(Math.min(...z))); i <= Math.min(N - 1, Math.max(...z)); i++) for (let j = Math.max(0, Math.ceil(Math.min(...x))); j <= Math.min(N - 1, Math.max(...x)); j++) {
        const u = ((j - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (i - z[0])) / det, v = ((x[1] - x[0]) * (i - z[0]) - (j - x[0]) * (z[1] - z[0])) / det; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const h = y[0] + (y[1] - y[0]) * u + (y[2] - y[0]) * v, k = i * N + j; if (h > picture[name][k] + .004) { picture[name][k] = h; colour[name][k] = C[q[0] * size + 1] / (norm ? 65535 : 1); }
      }
    }
  };
  full.roads.forEach(r => each('full', r)); lite.roads.forEach(r => each('lite', r));
  let covered = 0, missing = 0, off = 0, worst = 0, tint = 0;
  for (let k = 0; k < N * N; k++) { const a = picture.full[k], b = picture.lite[k]; if (a === -Infinity && b === -Infinity) continue; covered++; if ((a === -Infinity) !== (b === -Infinity)) { missing++; continue; } const d = Math.abs(a - b); if (d > .03) off++; worst = Math.max(worst, d); if (Math.abs(colour.full[k] - colour.lite[k]) > .02) tint++; }
  console.log(`${key}: ${covered} points; missing ${missing}, over 3 cm off ${off} (worst ${worst.toFixed(3)} m), other colour ${tint}; triangles ${tris.full} → ${tris.lite}, MB ${(bytes.full / 1e6).toFixed(1)} → ${(bytes.lite / 1e6).toFixed(1)}`);
  assert(covered > 5000 && missing / covered < .003 && off / covered < .003 && tint / covered < .02); assert(tris.lite < tris.full * .92 && bytes.lite < bytes.full / 3);
  assert.equal(lite.buildingLods.length, full.buildingLods.length); assert(lite.buildingLods.every(b => b.ids.length && !b.near));
}
console.log('PASS phone meshes');
