// The junction at the top of the campus approach, beside the tennis courts (tile 0_0). Pure data, no three.js.
// The baked outline joins five nearly parallel arms, so its corners fold deep into the asphalt; two of the arms are
// 12 m stubs (a parking aisle and a trail) that end on the courts. Here the stubs go, and one outline joins what is
// left: approach, north-west drive, south drive and the trail that the Long Walk race follows.
// Every reader of tile.json calls this once, so the drawing, the physics, the street map and the aerial picture agree.
// A rebuilt map with another junction here is left alone (nothing matches).
const at = (q, x, z) => Math.abs(q[0] - x) < 0.02 && Math.abs(q[1] - z) < 0.02;
const OLD = [-489.86, -209.55];
export const CENTRE = [-494, -213];
const STUBS = [[-486.85, -199.22], [-480.93, -203.71]];
// [x, z, height, cross slope, direction away from the junction] where each drive ends; heights as baked
const EAST = [-477.23, -218.31, 176.686, 0.006], NORTHWEST = [-498.13, -223.22, 178.283, 0.040], SOUTH = [-501.41, -198.11, 178.836, -0.074];
// each arm's surface as a plane: value at the end, slope along x and z
const PLANES = [plane(EAST, [-475.23, -218.44], 176.515), plane(NORTHWEST, [-499.87, -223.91], 178.413), plane(SOUTH, [-501.87, -196.19], 178.894)];
function plane([x, z, y, cross], next, yNext) {
  const dx = next[0] - x, dz = next[1] - z, L = Math.hypot(dx, dz), tx = dx / L, tz = dz / L;
  // a strip's cross slope rises to its left; the approach is stored towards the junction, the other two away from it
  const along = (yNext - y) / L, left = x === EAST[0] ? -cross : cross;
  return { x, z, y, gx: along * tx + left * tz, gz: along * tz - left * tx };
}
// Smooth surface through the ends of the three drives: their planes, nearer ones counting more.
export function hilltopHeight(x, z) {
  let sum = 0, y = 0;
  for (const p of PLANES) {
    const dx = x - p.x, dz = z - p.z, w = 1 / (dx * dx + dz * dz + 1);
    sum += w; y += w * (p.y + p.gx * dx + p.gz * dz);
  }
  return y / sum;
}
// points between a and b on the curve pulled towards c
function corner(a, c, b, n) {
  const out = [];
  for (let k = 1; k < n; k++) {
    const t = k / n, u = 1 - t, x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], z = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
    out.push([x, z, hilltopHeight(x, z), 1]);
  }
  return out;
}

export function repairHilltop(tile) {
  if (tile?.tx !== 0 || tile?.tz !== 0) return tile;
  for (const [paths, junctions] of [['paths', 'junctions'], ['physPaths', 'physJunctions']]) {
    const j = tile[junctions]?.find(j => at(j.c, ...OLD)); if (!j) continue;
    const point = (x, z) => j.ring.find(q => at(q, x, z));
    // the open mouths of the four arms, with their baked heights; flag 1 = the edge to the next point is a corner
    const m = [[-507.14, -207.09], [-505.14, -214.83], [-500.34, -217.64], [-495.92, -228.80], [-477.62, -224.30],
      [-476.84, -212.32], [-495.58, -196.71], [-507.24, -199.51]].map(q => point(...q));
    if (m.some(q => !q)) continue;
    const [trailS, trailN, nwS, nwN, eastN, eastS, southE, southW] = m.map((q, i) => [q[0], q[1], q[2], i % 2]);
    j.ring = [trailS, trailN, ...corner(trailN, [-501.2, -214.4], nwS, 6), nwS, nwN, ...corner(nwN, [-486.6, -224.9], eastN, 8), eastN,
      eastS, ...corner(eastS, [-492, -211.4], southE, 14), southE, southW, ...corner(southW, [-506.1, -204.2], trailS, 5)];
    j.c = [...CENTRE, hilltopHeight(...CENTRE)];
    tile[paths] = tile[paths].filter(p => !STUBS.some(q => at(p.pts[0], ...q)));
    // the parking stub's round end
    tile[junctions] = tile[junctions].filter(j => !at(j.c, -483.17, -186.60) && !at(j.c, -470.06, -196.98));
  }
  return tile;
}
