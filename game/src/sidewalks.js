// Where a town's sidewalks run. The map data only says which streets have one, so every street piece used to carry its
// own raised slab from end to end: cut off at each junction, across a side road where two pieces overlap, and 3 m long
// between two driveways. planWalks() works out once per tile what is left of them; roads.js draws it and data.js drives
// on it, both from the same numbers:
//  - r.walk = [left, right] per strip: null (none), or { w, h } with the width and the height above the road's edge at
//    each of the strip's samples
//  - j.walks per junction: flat pieces round the corner between two sidewalks that meet there, level with the road
// A sidewalk stops before another road, sinks to the road's level at its ends and runs out in a point where nothing
// carries on. A run of sidewalk shorter than SHORT in all is left out. Bridges keep the full width (railings, bridges.js).
// Pure data: no three.js.
export const KERB = 0.1, SIDEWALK = 1.8;
export const SHORT = 8;
// metres: ramp at an end; longest corner piece; same road level; how far physics strips reach over the tile's edge
const SINK = 2, REACH = 40, LEVEL = 1, PAD = 10;

// sidewalk widths [left, right] of a strip (left = left of the drawing direction)
export function sidewalkSides(sw) {
  if (sw === 'both' || sw === 'yes') return [SIDEWALK, SIDEWALK];
  if (sw === 'left') return [SIDEWALK, 0];
  if (sw === 'right') return [0, SIDEWALK];
  return [0, 0];
}

const SGN = [1, -1];
const edgeAt = (r, i, side, out = 0) => { const o = SGN[side] * (r.hw + out);
  return [r.x[i] + r.lx[i] * o, r.z[i] + r.lz[i] * o, r.y[i] + r.c[i] * SGN[side] * r.hw]; };

// Is (x, z), at road height y, on the paving of a road or junction other than strip `self`?
// walkOf { hw, x, z }: the road the asking sidewalk belongs to; then a neighbouring street's sidewalk counts too
// list: [id, i, …] as in data.js segGrid (id < 0: triangle i of junction -1 - id)
function paved(roads, juncs, list, x, z, y, self, walkOf = null) {
  for (let q = 0; q < list.length; q += 2) {
    const id = list[q], i = list[q + 1];
    if (id === self) continue;
    if (id < 0) {
      const { c, ring } = juncs[-1 - id], A = ring[i], B = ring[(i + 1) % ring.length];
      const ux = A[0] - c[0], uz = A[1] - c[1], vx = B[0] - c[0], vz = B[1] - c[1], px = x - c[0], pz = z - c[1], det = ux * vz - uz * vx;
      if (Math.abs(det) < 1e-9) continue;
      const a = (px * vz - pz * vx) / det, b = (ux * pz - uz * px) / det;
      if (a >= 0 && b >= 0 && a + b <= 1 && Math.abs(c[2] + (A[2] - c[2]) * a + (B[2] - c[2]) * b - y) < LEVEL) return true;
      continue;
    }
    const r = roads[id]; if (r.kind === 'trail') continue;
    const ax = r.x[i], az = r.z[i], ex = r.x[i + 1] - ax, ez = r.z[i + 1] - az, L2 = ex * ex + ez * ez; if (L2 < 1e-4) continue;
    const u = ((x - ax) * ex + (z - az) * ez) / L2; if (u < 0 || u > 1) continue;
    if (Math.abs(r.y[i] + (r.y[i + 1] - r.y[i]) * u - y) >= LEVEL) continue;
    const off = ((x - ax) * ez - (z - az) * ex) / Math.sqrt(L2), side = off > 0 ? 0 : 1;
    if (Math.abs(off) < r.hw) return true;
    // on the sidewalk of a street running alongside: one of the two stays, the wider street's
    if (walkOf && r.sw[side] && Math.abs(off) < r.hw + r.sw[side] && (r.hw - walkOf.hw || (ax + ex * u - walkOf.x) + (az + ez * u - walkOf.z) * 0.37) > 0) return true;
  }
  return false;
}

// roads, juncs: a tile's physics strips and junctions (they reach a little over its edge); near(x, z) lists what lies
// there; box = [x0, z0, x1, z1] of the tile. Yields between strips.
export function* planWalks(roads, juncs, near, box) {
  const [x0, z0, x1, z1] = box, outside = d => (x, z) => x <= x0 - d || x >= x1 + d || z <= z0 - d || z >= z1 + d,
    over = outside(-0.01), cut = outside(PAD - 0.01);
  const runs = [], ends = new Map(), key = (x, z) => Math.round(x) * 100003 + Math.round(z);
  let work = 0;
  for (const r of roads) {
    if (!r.hasSidewalk) continue;
    r.walk = [null, null];
    if ((work += r.n) > 400) { work = 0; yield; }
    // cells of the grid with nothing but this strip in them need no closer look
    const alone = new Map(), clear = (x, z, y, i) => { const l = near(x, z); if (!l) return true;
      let one = alone.get(l); if (one === undefined) { one = true; for (let q = 0; q < l.length; q += 2) if (l[q] !== r.id) { one = false; break; } alone.set(l, one); }
      return one || !paved(roads, juncs, l, x, z, y, r.id, { hw: r.hw, x: r.x[i], z: r.z[i] }); };
    for (const side of [0, 1]) {
      if (!r.sw[side]) continue;
      let a = -1;
      for (let i = 0; i <= r.n; i++) {
        let free = i < r.n;
        if (free && !r.bridge) for (const out of [0.3, 1, 1.7]) { const p = edgeAt(r, i, side, out); if (!clear(p[0], p[1], p[2], i)) { free = false; break; } }
        if (free) { if (a < 0) a = i; continue; }
        if (a >= 0 && i - 1 > a) {
          const run = { r, side, a, b: i - 1, long: r.s[i - 1] - r.s[a], ends: ['free', 'free'], edge: false, up: null };
          for (let k = a; k < i && !run.edge; k++) run.edge = over(r.x[k], r.z[k]);
          for (const [e, k] of [[0, a], [1, i - 1]]) if (k === 0 || k === r.n - 1) {
            if (cut(r.x[k], r.z[k])) run.ends[e] = 'on';      // goes on in the next tile
            else { const p = edgeAt(r, k, side), c = key(p[0], p[1]); let l = ends.get(c); if (!l) ends.set(c, l = []); l.push([p, run, e]); }
          }
          runs.push(run);
        }
        a = -1;
      }
    }
  }
  yield;
  const root = q => { while (q.up) q = q.up; return q; };
  const endAt = (x, z) => { for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++)
    for (const e of ends.get(key(x + i, z + k)) || []) if (Math.hypot(e[0][0] - x, e[0][1] - z) < 0.08) return e; return null; };
  // corners: the open edges of a junction from the mouth of one road to the next, with a sidewalk at both
  const corners = [];
  if (runs.length) for (let j = 0; j < juncs.length; j++) {
    const R = juncs[j].ring, n = R.length;
    if (j % 60 === 59) yield;
    for (let k = 0; k < n; k++) {
      if (!R[k][3] || R[(k + n - 1) % n][3]) continue;        // the first open edge after a mouth
      const from = endAt(R[k][0], R[k][1]); if (!from) continue;
      let m = 1; while (m < n && R[(k + m) % n][3]) m++;
      const last = R[(k + m) % n], to = endAt(last[0], last[1]); if (!to || to[1] === from[1]) continue;
      const piece = cornerPiece(juncs[j], k, m, from, to); if (!piece) continue;
      let free = piece.long <= REACH;
      for (let q = 0; free && q < piece.inner.length; q++) for (const t of [0.35, 0.95]) {
        const A = piece.inner[q], B = piece.outer[q], x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, l = near(x, z);
        // the strips at both ends do not count: the corner only touches them
        if (l && paved(roads, juncs, l, x, z, A[2], q === 0 ? from[1].r.id : q === piece.inner.length - 1 ? to[1].r.id : null)) { free = false; break; }
      }
      if (!free) continue;
      corners.push({ j, piece, from, to });
      const u = root(from[1]), v = root(to[1]);
      if (u !== v) { v.up = u; u.long += v.long; u.edge ||= v.edge; }
      root(u).long += piece.long;
    }
  }
  const keep = q => { q = root(q); return q.edge || q.long >= SHORT; };
  for (const { j, piece, from, to } of corners) if (keep(from[1])) {
    from[1].ends[from[2]] = to[1].ends[to[2]] = 'join'; (juncs[j].walks ||= []).push(piece);
  }
  for (const run of runs) {
    if (!keep(run) && !run.r.bridge) continue;
    const { r, side, a, b } = run, walk = r.walk[side] ||= { w: new Float32Array(r.n), h: new Float32Array(r.n) };
    const [A, B] = run.ends, flat = r.s[b] - r.s[a] < SHORT && A !== 'on' && B !== 'on';
    for (let i = a; i <= b; i++) {
      walk.w[i] = !r.bridge && ((i === a && A === 'free') || (i === b && B === 'free')) ? 0 : r.sw[side];
      const d = Math.min(A === 'on' ? SINK : r.s[i] - r.s[a], B === 'on' ? SINK : r.s[b] - r.s[i]);
      walk.h[i] = flat ? 0 : KERB * Math.min(1, d / SINK);
    }
  }
}

// The strip of paving round a corner: `inner` follows the junction's edge from vertex k over m edges, `outer` runs
// SIDEWALK outside it. Points are [x, z, y]. null where the corner is too tight for it.
function cornerPiece(j, k, m, from, to) {
  const R = j.ring, n = R.length, inner = [from[0]], outer = [];
  for (let q = 1; q < m; q++) { const p = R[(k + q) % n]; inner.push([p[0], p[1], p[2]]); }
  inner.push(to[0]);
  const tip = ([p, run, e]) => { const q = edgeAt(run.r, e ? run.b : run.a, run.side, SIDEWALK); q[2] = p[2]; return q; };
  // which way is out: away from the paving, that is from the junction's middle
  let turn = 0;
  for (let q = 0; q < m; q++) { const [a, b] = [inner[q], inner[q + 1]]; turn += (b[0] - a[0]) * (j.c[1] - a[1]) - (b[1] - a[1]) * (j.c[0] - a[0]); }
  const s = turn > 0 ? 1 : -1; let long = 0;
  outer.push(tip(from));
  for (let q = 1; q < m; q++) {
    const a = inner[q - 1], p = inner[q], b = inner[q + 1], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    let nx = (p[1] - a[1]) / l1 + (b[1] - p[1]) / l2, nz = -(p[0] - a[0]) / l1 - (b[0] - p[0]) / l2; const L = Math.hypot(nx, nz) || 1;
    outer.push([p[0] + nx / L * s * SIDEWALK, p[1] + nz / L * s * SIDEWALK, p[2]]);
  }
  outer.push(tip(to));
  for (let q = 0; q < m; q++) {
    const a = inner[q], b = inner[q + 1], c = outer[q + 1], d = outer[q]; long += Math.hypot(b[0] - a[0], b[1] - a[1]);
    const area = (p, u, v) => ((u[0] - p[0]) * (v[1] - p[1]) - (u[1] - p[1]) * (v[0] - p[0])) * s;
    if (area(a, b, c) > 0.01 || area(a, c, d) > 0.01) return null;          // folded over itself
  }
  return { inner, outer, long, edge: k, count: m };
}

// A strip that the tile's edge cut off (render strips) takes its sidewalks from the longer physics strip under it.
export function copyWalks(strips, roads, near) {
  const whole = new Map(), key = r => r.n + ':' + r.x[0] + ':' + r.z[0] + ':' + r.x[r.n - 1] + ':' + r.z[r.n - 1] + ':' + r.hw;
  for (const r of roads) if (r.walk) whole.set(key(r), r);
  for (const s of strips) {
    if (!s.hasSidewalk) continue;
    const twin = whole.get(key(s)); if (twin) { s.walk = twin.walk; continue; }
    const m = s.n >> 1, x = s.x[m], z = s.z[m], l = near(x, z) || []; let r = null, i = 0;
    for (let q = 0; q < l.length && !r; q += 2) {
      const t = l[q] >= 0 ? roads[l[q]] : null; if (!t?.walk || t.hw !== s.hw || t.osm !== s.osm) continue;
      const k = l[q + 1], ex = t.x[k + 1] - t.x[k], ez = t.z[k + 1] - t.z[k], L = Math.hypot(ex, ez) || 1, u = ((x - t.x[k]) * ex + (z - t.z[k]) * ez) / L;
      if (u > -0.05 && u < L + 0.05 && Math.abs((x - t.x[k]) * ez - (z - t.z[k]) * ex) / L < 0.1 && t.lx[k] * s.lx[m] + t.lz[k] * s.lz[m] > 0) { r = t; i = k; }
    }
    if (!r) continue;
    const at = r.s[i] + Math.hypot(x - r.x[i], z - r.z[i]) - s.s[m];         // metres along r where s begins
    s.walk = r.walk.map(walk => {
      if (!walk) return null;
      const out = { w: new Float32Array(s.n), h: new Float32Array(s.n) }; let k = 0;
      for (let q = 0; q < s.n; q++) {
        const d = at + s.s[q]; while (k < r.n - 2 && r.s[k + 1] < d) k++;
        const t = Math.max(0, Math.min(1, (d - r.s[k]) / ((r.s[k + 1] - r.s[k]) || 1)));
        for (const f of ['w', 'h']) out[f][q] = walk[f][k] + (walk[f][k + 1] - walk[f][k]) * t;
      }
      return out;
    });
  }
}
