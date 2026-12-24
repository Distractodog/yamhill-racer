// The two grass banks in front of the Main Building. The map's ground is a 4 m grid, and the 3 m step between the upper
// and the lower drive was one grid cell wide. It runs across the grid at a slant, so it went down in stairs: a row of
// slanted rectangles that faced another way than the grass beside them, dark at sunset and grey in snow. Here the step
// becomes an even slope over the grass between the drives; the lawn's own bank below them is evened out the same way.
// Ground under and right beside paving keeps its height. Changes the height grid itself, so tyres and picture agree.
const UPPER = [-508.7, 404], LOWER = [-508.7, 428];                      // a point on each drive
const SHORE = 4, LIP = 2.5, ROOM = 12;                                  // metres of level grass: by the lower, the upper drive (1 where the drives are nearer than ROOM)
const LAWN = [-564, 430, -424, 476];                                     // x0, z0, x1, z1 of the bank below

function strip(td, [x, z]) {
  let best = null, d = 6;
  for (const r of td.roads) if (r.kind !== 'trail') for (let i = 0; i < r.n; i++) { const q = Math.hypot(r.x[i] - x, r.z[i] - z); if (q < d) { d = q; best = r; } }
  return best;
}
// distance from the road's edge and the road's height there
function beside(r, x, z) {
  let d = Infinity, k = 0;
  for (let i = 0; i < r.n; i++) { const q = Math.hypot(r.x[i] - x, r.z[i] - z); if (q < d) { d = q; k = i; } }
  return { d: d - r.hw, y: r.y[k], end: k === 0 || k === r.n - 1 };
}

export function evenBanks(td) {
  if (td.tx !== 0 || td.tz !== 0) return;
  const up = strip(td, UPPER), low = strip(td, LOWER); if (!up || !low || up === low) return;
  const { H, NN, hs, gx0, gz0 } = td, before = Float32Array.from(H), at = (i, j) => i * NN + j;
  const col = x => Math.round((x - gx0) / hs), row = z => Math.round((z - gz0) / hs);
  // between the drives
  for (let i = row(396); i <= row(440); i++) for (let j = col(-560); j <= col(-400); j++) {
    const x = gx0 + j * hs, z = gz0 + i * hs, a = beside(up, x, z), b = beside(low, x, z);
    const room = a.d + b.d, lip = room > ROOM ? LIP : 1;
    if (a.end || b.end || a.d < (room > ROOM ? 0 : lip) || b.d < SHORE || room > 17 || a.y - b.y < 1.5) continue;
    // (right beside the upper drive the grass is level with it: the paving's dark side is as thin there as everywhere)
    const t = Math.min(1, (b.d - SHORE) / (room - SHORE - lip));
    H[at(i, j)] = b.y - 0.12 + (a.y - b.y) * t;
  }
  // the lawn below: heights averaged with their neighbours, less and less towards paving, houses and the area's edge
  const [x0, z0, x1, z1] = LAWN, solid = [];
  for (const r of td.roads) for (let i = 0; i < r.n; i++) if (r.x[i] > x0 - 12 && r.x[i] < x1 + 12 && r.z[i] > z0 - 12 && r.z[i] < z1 + 12) solid.push([r.x[i], r.z[i], r.hw]);
  for (const j of td.physicsJunctions) for (const q of [j.c, ...j.ring]) solid.push([q[0], q[1], 3]);
  for (const b of td.buildings) for (const [k, q] of b.pts.entries()) { const p = b.pts[(k + 1) % b.pts.length], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 3) || 1;
    if (Math.abs(q[0] + 494) < 120 && Math.abs(q[1] - 452) < 80) for (let m = 0; m < n; m++) solid.push([q[0] + (p[0] - q[0]) * m / n, q[1] + (p[1] - q[1]) * m / n, 2]); }
  const free = [];
  for (let i = row(z0); i <= row(z1); i++) for (let j = col(x0); j <= col(x1); j++) {
    const x = gx0 + j * hs, z = gz0 + i * hs; let d = Math.min(x - x0, x1 - x, z - z0, z1 - z) + hs;
    for (const s of solid) d = Math.min(d, Math.hypot(s[0] - x, s[1] - z) - s[2]);
    const w = Math.min(1, (d - hs) / hs); if (w > 0 && beside(low, x, z).y > before[at(i, j)] - 0.5) free.push([at(i, j), w]);
  }
  for (let pass = 0; pass < 6; pass++) {
    const next = free.map(([k, w]) => { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += H[k + a * NN + b] * (2 - Math.abs(a)) * (2 - Math.abs(b)); return H[k] + (s / 16 - H[k]) * w; });
    free.forEach(([k], n) => { H[k] = next[n]; });
  }
}
