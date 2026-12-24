// Leftovers in the campus map data (tile 0_0): pieces of the old hand-drawn trail map that run on top of the paved
// drives or end after a few metres among the trees. Hidden here until a map rebuild drops them at the source.
// Like hilltop.js, every reader of tile.json calls this once, so drawing, driving, street map and aerial picture agree;
// pieces are found by their end points, so a rebuilt map without them is left alone. Pure data, no three.js.
import { repairHilltop } from './hilltop.js';

const at = (q, [x, z]) => Math.abs(q[0] - x) < 0.02 && Math.abs(q[1] - z) < 0.02;
// first points of the trail pieces that go, and centres of the junctions that only joined those
const TRAILS = [[-552.31, 236.8], [-580.88, 272.03], [-574.83, 265.33], [-593.43, 289.22],    // across the loop at the lower houses
  [-470.39, -1.4]];                                                                        // 8 m stub by the approach
const JOINTS = [[-573.91, 261.81], [-578.77, 267.43], [-596.17, 296.13], [-589.33, 284.69], [-463.11, 2.17]];
// junction corners (first of the two) where such a piece came in: closed like any other corner
const MOUTHS = [[[-476.82, -0.66], [-468.62, -3.82]]];
// the junction above the loop: its corners towards the removed trail, from the first to the second, become one edge
const BLUNT = [[-537.44, 238.49], [-540.43, 241.9], [-552.09, 230.45]];
// a drive and a trail side by side between two junctions, their edges crossing: one piece of paving instead.
// Each junction gives up the notch between its two mouths; the piece runs round the mouths' outer corners.
const TWINS = [[-524.5, 244.29], [-519.1, 253.09]], SIDES = [
  { c: [-537.44, 238.49], keep: [[-522.09, 241.1], [-526.91, 247.48], [-525.87, 251]], notch: [-522.77, 247.08] },
  { c: [-504.12, 259.35], keep: [[-520.63, 255.07], [-517.57, 251.11], [-516, 245.71]], notch: [-520.8, 252.11] }];
// the path to the lowest house now starts at the loop drive instead of on the removed joint
const PATH = [-610, 312.85], START = [[-603.2, 293.2, 181.6], [-604.3, 296.4, 181.95], [-605.2, 299.1, 182.6], [-606.6, 303, 182.95]];
const LOOP = [-591.13, 241.51];                                          // where the loop drive starts
// where a wide trail meets the road at a slant: [junction, its last trail corner, the road's corner, the trail's other corner]
const SLANT = [[294.12, 470.63], [293.12, 483.71], [301.85, 476.62], [285.72, 474.27], [282.28, 476.06]];

export function tidyCampus(tile) {
  if (tile?.tx !== 0 || tile?.tz !== 0) return tile;
  repairHilltop(tile);
  for (const [paths, junctions] of [['paths', 'junctions'], ['physPaths', 'physJunctions']]) {
    if (!tile[paths] || !tile[junctions]) continue;
    const gone = p => p.kind === 'trail' && TRAILS.some(q => at(p.pts[0], q));
    if (tile[paths].filter(gone).length === TRAILS.length) {
      tile[paths] = tile[paths].filter(p => !gone(p));
      tile[junctions] = tile[junctions].filter(j => !JOINTS.some(q => at(j.c, q)));
      for (const [c, corner] of MOUTHS) { const q = tile[junctions].find(j => at(j.c, c))?.ring.find(q => at(q, corner)); if (q) q[3] = 1; }
      const path = tile[paths].find(p => p.kind === 'trail' && at(p.pts[0], PATH));
      if (path) { path.pts = [...START.map(q => [q[0], q[1]]), ...path.pts]; path.yc = [...START.map(q => [q[2], 0]), ...path.yc]; }
      const blunt = tile[junctions].find(j => at(j.c, BLUNT[0])), a = blunt?.ring.findIndex(q => at(q, BLUNT[1])), b = blunt?.ring.findIndex(q => at(q, BLUNT[2]));
      if (blunt && a >= 0 && b >= 0) { const n = blunt.ring.length; blunt.ring = blunt.ring.filter((_, k) => { const s = (k - a + n) % n; return !(s > 0 && s < (b - a + n) % n); }); }
    }
    const twin = p => TWINS.some(q => at(p.pts[0], q)), ends = SIDES.map(s => { const j = tile[junctions].find(j => at(j.c, s.c)); return { j, notch: j?.ring.find(q => at(q, s.notch)), keep: s.keep.map(p => j?.ring.find(q => at(q, p))) }; });
    if (tile[paths].filter(twin).length === 2 && ends.every(e => e.notch && e.keep.every(Boolean))) {
      tile[paths] = tile[paths].filter(p => !twin(p));
      const ring = ends.flatMap(e => e.keep.map((q, k) => [q[0], q[1], q[2], k === 2 ? 1 : 0])), mean = k => ring.reduce((s, q) => s + q[k], 0) / ring.length;
      for (const e of ends) { e.j.ring = e.j.ring.filter(q => q !== e.notch); e.keep[0][3] = e.keep[1][3] = 0; }
      tile[junctions].push({ kind: 'gravel', c: [mean(0), mean(1), mean(2)], ring });
    }
    // the asphalt stops at the road's edge, and the trail's own dirt fills the wedge up to it
    const j = tile[junctions].find(j => at(j.c, SLANT[0])), [tip, road, inner, west] = SLANT.slice(1).map(p => j?.ring.find(q => at(q, p)));
    if (tip && road && inner && west) {
      j.ring = j.ring.filter(q => q !== tip && q !== inner); road[3] = 1;
      const y = (tip[2] + road[2] + west[2] + inner[2]) / 4, m = [(tip[0] + road[0] + west[0] + inner[0]) / 4, (tip[1] + road[1] + west[1] + inner[1]) / 4];
      tile[junctions].push({ kind: 'trail', c: [m[0], m[1], y], ring: [[...road.slice(0, 3), 1], [...tip.slice(0, 3), 0], [...inner.slice(0, 3), 1], [...west.slice(0, 3), 0]] });
    }
  }
  return tile;
}

// The ground here was shaped for the removed pieces and lies over the loop drive in places: back under it, and under
// the path. Called once per tile, before anything is placed on the ground.
export function clearLeftovers(td) {
  if (td.tx !== 0 || td.tz !== 0) return;
  const { H, NN, hs, gx0, gz0 } = td, start = (r, p) => at([r.x[0], r.z[0]], p);
  if (!td.roads.some(r => r.kind === 'trail' && start(r, START[0]))) return;
  const lines = td.roads.filter(r => start(r, LOOP) || start(r, START[0]));
  for (let i = Math.floor((230 - gz0) / hs); i <= (330 - gz0) / hs; i++) for (let j = Math.floor((-630 - gx0) / hs); j <= (-560 - gx0) / hs; j++) {
    const x = gx0 + j * hs, z = gz0 + i * hs;
    for (const r of lines) { let d = r.hw + hs * Math.SQRT2, y = Infinity;
      for (let k = 0; k < r.n; k++) { const q = Math.hypot(r.x[k] - x, r.z[k] - z); if (q < d) { d = q; y = r.y[k] - Math.abs(r.c[k]) * r.hw; } }
      H[i * NN + j] = Math.min(H[i * NN + j], y - 0.12); }
  }
}
