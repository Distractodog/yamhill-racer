// The drawn water of one tile (ponds and river pools): a quad per 4 m height cell touching a pool. Plain numbers, no
// three.js: tilemeshes.js builds it in the tile worker.
//  - a corner in a pool sits at that pool's level, so a river's stepped pools join into one smooth surface
//  - a corner outside every pool sits at the highest pool next to it, but never above its own ground: where the ground
//    beside a river is lower than its water (a road cut through the bank), the water ends in the bank
//  - beside and under a road that is not a bridge the quad is cut into 1 m ones, held below the road and rising from
//    its edge back to the water. Pieces that end up underground are left out. Water runs on under bridges
import { roadHalfWidth } from './ramps.js';

const SUB = 4;
// Where an outside corner goes, ground g beside water at y: as far under the ground as that lies below the water, so the
// water ends near the top of a steep fall instead of running down it.
const buried = (y, g) => Math.min(y, g - 0.1 - Math.max(0, y - g));
// Every corner of a 1 m piece that touches a road is within REACH of it, so holding those corners GAP below the road's
// own plane holds the whole piece (GAP is more than the waves). Further out the water may rise, gently at first (a
// kink there shows as a jagged edge) and to about 6 m at FAR.
const GAP = 0.2, REACH = 1.6, FAR = 6;
const STRIP = 10, TRI = 9, S1 = SUB + 1;    // numbers per piece; corners along a cut quad
// heights in a square, as the ground's triangles: split along the b-c diagonal
const mix = (a, b, c, d, u, v) => u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);


const stripPieces = (r, i, out, includeDecks=false) => {        // one length of road and its sidewalks
  const ex = r.x[i + 1] - r.x[i], ez = r.z[i + 1] - r.z[i], L = Math.hypot(ex, ez); if (r.bridge && !includeDecks || L < 0.01) return;
  const left = r.widen ? Math.max(roadHalfWidth(r, i, 1), roadHalfWidth(r, i + 1, 1)) : r.hw;
  const right = r.widen ? Math.max(roadHalfWidth(r, i, -1), roadHalfWidth(r, i + 1, -1)) : r.hw;
  // a cross slope that changes along the piece: its mean, lower by what that can be off
  const c0 = r.c[i], c1 = r.c[i + 1], off = Math.abs(c1 - c0) / 2 * Math.max(left, right);
  out.push(r.x[i], r.z[i], ex / L, ez / L, L, -right, left, r.y[i] - off, (r.y[i + 1] - r.y[i]) / L, (c0 + c1) / 2);
  for (const side of [1, -1]) {            // a sidewalk is level across, above the road's edge
    const k = r.walk?.[side > 0 ? 0 : 1], w = k ? Math.max(k.w[i], k.w[i + 1]) : 0; if (!w) continue;
    const e = side > 0 ? left : right, y0 = r.y[i] + c0 * e * side + k.h[i], y1 = r.y[i + 1] + c1 * e * side + k.h[i + 1];
    out.push(r.x[i], r.z[i], ex / L, ez / L, L, side > 0 ? e : -e - w, side > 0 ? e + w : -e, y0, (y1 - y0) / L, 0);
  }
};
const triPiece = (a, b, c, out) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);

const above = (a, b, nearer, reach) => {            // a, b: the way to the road's edge
  const way = Math.sqrt(a * a + b * b) - nearer, d = Math.max(0, way - REACH);
  return way > reach ? Infinity : d * (0.3 + 0.25 * d) - GAP;
};
// How high water may stand at (x, z) beside or under each piece: use(box, height). height(x, z, r): the least within r m
// (tilt 0: only as if the road were r m nearer).
export function eachPiece({ strips, tris }, use, reach=FAR) {
  for (let q = 0; q < strips.length; q += STRIP) {
    const x = strips[q], z = strips[q + 1], ex = strips[q + 2], ez = strips[q + 3], L = strips[q + 4], o0 = strips[q + 5], o1 = strips[q + 6];
    const y = strips[q + 7], along = strips[q + 8], across = strips[q + 9], w = Math.max(-o0, o1), x2 = x + ex * L, z2 = z + ez * L;
    use([Math.min(x, x2) - w, Math.min(z, z2) - w, Math.max(x, x2) + w, Math.max(z, z2) + w], (px, pz, m = 0, tilt = m) => {
      const s = (px - x) * ex + (pz - z) * ez, o = (px - x) * ez - (pz - z) * ex;
      return y + along * s + across * o - tilt * (Math.abs(along) + Math.abs(across)) + above(Math.max(0, -s, s - L), Math.max(0, o0 - o, o - o1), m, reach);
    });
  }
  for (let q = 0; q < tris.length; q += TRI) {
    const ax = tris[q], az = tris[q + 1], ay = tris[q + 2], bx = tris[q + 3], bz = tris[q + 4], by = tris[q + 5], cx = tris[q + 6], cz = tris[q + 7], cy = tris[q + 8];
    const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az, det = ux * vz - uz * vx; if (Math.abs(det) < 1e-6) continue;
    let gx = ((by - ay) * vz - uz * (cy - ay)) / det, gz = (ux * (cy - ay) - (by - ay) * vx) / det, y = ay;
    if (Math.hypot(gx, gz) > 0.4) { gx = gz = 0; y = Math.min(ay, by, cy); }     // a sliver: its plane says nothing outside it
    const side = (px, pz, qx, qz, rx, rz) => {
      const dx = rx - qx, dz = rz - qz, t = Math.max(0, Math.min(1, ((px - qx) * dx + (pz - qz) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(px - qx - dx * t, pz - qz - dz * t);
    };
    use([Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz)], (px, pz, m = 0, tilt = m) => {
      const a = ((px - ax) * vz - (pz - az) * vx) / det, b = (ux * (pz - az) - uz * (px - ax)) / det;
      const d = a >= 0 && b >= 0 && a + b <= 1 ? 0 : Math.min(side(px, pz, ax, az, bx, bz), side(px, pz, bx, bz, cx, cz), side(px, pz, cx, cz, ax, az));
      return y + gx * (px - ax) + gz * (pz - az) - tilt * (Math.abs(gx) + Math.abs(gz)) + above(d, 0, m, reach);
    });
  }
}
// lowers the corners of the 1 m pieces of one height cell (its corner at X, Z)
const lowerCell = (cap, X, Z, F, height) => {
  for (let v = 0; v < S1; v++) for (let u = 0; u < S1; u++) {
    const y = height(X + u * F, Z + v * F);
    if (y < cap[v * S1 + u]) cap[v * S1 + u] = y;
  }
};

// A corner of a pool where a road well below its water has cut the bed or the bank away: no water there any more. It ends
// in the ground like at any bank instead of hanging down the cut. g: its ground, cap: how high that road lets water
// stand; pieces(): the roads near it. Deeper than any river bed, the cut may reach further from the road.
const WIDE = 8;
const cutAway = (x, z, level, g, cap, pieces) => {
  if (g >= level - 0.9) return false;
  return cap < level - 0.6 || g < level - 2.2 && pieces().some(([[ax, az, bx, bz], height]) =>
    x > ax - FAR - WIDE && x < bx + FAR + WIDE && z > az - FAR - WIDE && z < bz + FAR + WIDE && height(x, z, WIDE, 0) < level - 2);
};
const listed = input => { const l = []; eachPiece(input, (box, height) => l.push([box, height])); return l; };

// The same for the physics (data.js waterLevelAt), a height cell at a time and only where a vehicle asks: the level
// beside a road as it is drawn. near(x, z): the pieces of data.js's road grid (squares of `size` m) there.
export function waterBesideRoads(W, x0, z0, near, size, roads, juncs, walkTris, WALKS, terrainAt) {
  const HS = W.hstep, F = HS / SUB, cells = new Map();
  function piecesNear(X0, Z0, X1, Z1) {
    const strips = [], tris = [], seen = new Set();
    for (let z = Z0; ; z = Math.min(z + size, Z1)) {
      for (let x = X0; ; x = Math.min(x + size, X1)) {
        const l = near(x, z) || [];
        for (let q = 0; q < l.length; q += 2) {
          const id = l[q], k = l[q + 1], key = id + ':' + k; if (seen.has(key)) continue; seen.add(key);
          if (id >= WALKS) { const t = walkTris[id - WALKS]; if (!t.bridge) triPiece(t[0], t[1], t[2], tris); }
          else if (id >= 0) stripPieces(roads[id], k, strips);
          else { const J = juncs[-1 - id]; if (!J.bridge) triPiece(J.c, J.ring[k], J.ring[(k + 1) % J.ring.length], tris); }
        }
        if (x >= X1) break;
      }
      if (z >= Z1) break;
    }
    return { strips, tris };
  }
  // one cell with water at `level`: null where no road changes it, else the heights at the corners of its 1 m pieces
  function sheet(i, j, level) {
    const X = x0 + j * HS, Z = z0 + i * HS, cap = new Float64Array(S1 * S1).fill(Infinity);
    eachPiece(piecesNear(X - FAR, Z - FAR, X + HS + FAR, Z + HS + FAR), ([ax, az, bx, bz], height) => {
      if (ax - FAR < X + HS && bx + FAR > X && az - FAR < Z + HS && bz + FAR > Z) lowerCell(cap, X, Z, F, height);
    });
    let changed = false;
    const [a, b, c, d] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => {
      const x = X + p * HS, z = Z + q * HS, g = terrainAt(x, z), R = FAR + WIDE;
      if (!cutAway(x, z, level, g, cap[(q * S1 + p) * SUB], () => listed(piecesNear(x - R, z - R, x + R, z + R)))) return level;
      changed = true; return buried(level, g);
    });
    for (let v = 0, k = 0; v < S1; v++) for (let u = 0; u < S1; u++, k++) {
      const y = mix(a, b, c, d, u / SUB, v / SUB); if (cap[k] < y) changed = true; else cap[k] = y;
    }
    return changed ? cap : null;
  }
  return (x, z, level) => {
    const j = Math.floor((x - x0) / HS), i = Math.floor((z - z0) / HS), key = i * 4096 + j;
    let cell = cells.get(key); if (cell?.level !== level) cells.set(key, cell = { level, y: sheet(i, j, level) });
    const y = cell.y; if (!y) return level;
    const fx = (x - x0 - j * HS) / F, fz = (z - z0 - i * HS) / F, u = Math.min(SUB - 1, Math.floor(fx)), v = Math.min(SUB - 1, Math.floor(fz)), k = v * S1 + u;
    return mix(y[k], y[k + 1], y[k + S1], y[k + S1 + 1], fx - u, fz - v);
  };
}

// What waterMesh needs of a tile, small enough to hand to a worker: only the roads near its water. null: no water.
export function waterInput(td, W, includeDecks=false) {
  const { pondId, NN } = td, cells = W.hn - 1, HM = W.hm, B = 4, BS = B * W.hstep, n = Math.ceil(cells / B) + 5;
  if (!includeDecks && !Object.keys(td.waterLevel || {}).length) return null;
  // blocks of 16 m with water in them or up to two away: every road that may lower water (FAR + WIDE)
  const near = new Uint8Array(n * n);
  let any = false;
  for (let i = 0; i <= cells; i++) for (let j = 0, g = (i + HM) * NN + HM; j <= cells; j++, g++) {
    if (!(includeDecks ? includeDecks[g] : pondId[g])) continue;
    const k = (Math.floor(i / B) + 2) * n + Math.floor(j / B) + 2;
    if (near[k] === 2) continue;
    any = true;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) near[k + a * n + b] ||= 1;
    near[k] = 2;
  }
  if (!any) return null;
  const wet = (x, z) => {
    const j = Math.floor((x - td.x0) / BS) + 2, i = Math.floor((z - td.z0) / BS) + 2;
    return i >= 0 && j >= 0 && i < n && j < n && near[i * n + j];
  };
  const strips = [], tris = [];
  for (const r of td.roads) {
    if (r.bridge && !includeDecks) continue;
    for (let i = 0, here = wet(r.x[0], r.z[0]); i < r.n - 1; i++) {
      const next = wet(r.x[i + 1], r.z[i + 1]); if (here || next) stripPieces(r, i, strips, includeDecks);
      here = next;
    }
  }
  const tri = (a, b, c) => { if (wet(a[0], a[1]) || wet(b[0], b[1]) || wet(c[0], c[1])) triPiece(a, b, c, tris); };
  for (const j of td.physicsJunctions) {
    if (j.bridge && !includeDecks) continue;
    for (let k = 0; k < j.ring.length; k++) tri(j.c, j.ring[k], j.ring[(k + 1) % j.ring.length]);
    for (const { inner, outer } of j.walks || []) for (let k = 0; k + 1 < inner.length; k++) {
      tri(inner[k], inner[k + 1], outer[k + 1]); tri(inner[k], outer[k + 1], outer[k]);
    }
  }
  return { pondId, levels: td.channel ? td.pondLevel : td.waterLevel, strips: Float64Array.from(strips), tris: Float64Array.from(tris) };
}

// Positions (x, y, z per corner, three corners per triangle), or null when nothing is drawn.
export function waterMesh(input, td, W) {
  if (!td.channel) return pools(input,td,W);
  const pond=input && Object.keys(input.levels).length ? pools(input,td,W) : null;
  const { keys, slot, ground, water }=td.channel, { NN, gx0, gz0, x0, z0 }=td;
  let n=pond?.length || 0;
  const out=new Float32Array(n+keys.length*72);
  if (pond) out.set(pond);
  const put=(x,s,z)=>{ out[n++]=x; out[n++]=water[s]; out[n++]=z; };
  for (let t=0;t<keys.length;t++) {
    const k=keys[t], X=gx0+k%NN*4, Z=gz0+Math.floor(k/NN)*4;
    if (X<x0 || Z<z0 || X>=x0+W.tile || Z>=z0+W.tile) continue;
    for (let v=0;v<2;v++) for (let u=0;u<2;u++) {
      const x=X+2*u, z=Z+2*v, a=slot[k]+3*v+u, b=a+1, c=a+3, d=a+4;
      const mid=water[b]+.07>ground[b] || water[c]+.07>ground[c];
      if (mid || water[a]+.07>ground[a]) { put(x,a,z); put(x,c,z+2); put(x+2,b,z); }
      if (mid || water[d]+.07>ground[d]) { put(x+2,b,z); put(x,c,z+2); put(x+2,d,z+2); }
    }
  }
  return n ? out.slice(0,n) : null;
}

function pools(input, td, W) {
  if (!input) return null;
  const { pondId, levels } = input, { H, NN, x0, z0 } = td, HM = W.hm, HS = W.hstep, cells = W.hn - 1, F = HS / SUB;
  // the level of every height corner, NaN outside the pools
  const L = new Float64Array(NN * NN).fill(NaN), known = [];
  for (let g = 0; g < L.length; g++) if (pondId[g]) L[g] = known[pondId[g]] ??= levels[pondId[g]] ?? NaN;
  const level = (a, b) => L[(a + HM) * NN + b + HM];
  const cornerY = (a, b) => {
    const y = level(a, b); if (y === y) return y;
    let m = -Infinity;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const v = level(a + p, b + q); if (v > m) m = v; }
    return buried(m, H[(a + HM) * NN + b + HM]);
  };
  const slot = new Int32Array(cells * cells).fill(-1), list = [], corners = [];
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const g = (i + HM) * NN + j + HM; if (!(pondId[g] | pondId[g + 1] | pondId[g + NN] | pondId[g + NN + 1])) continue;
    if (!(L[g] === L[g] || L[g + 1] === L[g + 1] || L[g + NN] === L[g + NN] || L[g + NN + 1] === L[g + NN + 1])) continue;
    slot[i * cells + j] = list.length; list.push(i * cells + j);
    corners.push(cornerY(i, j), cornerY(i, j + 1), cornerY(i + 1, j), cornerY(i + 1, j + 1));
  }
  if (!list.length) return null;
  // the highest the water may stand at each corner of the 1 m pieces, for the cells near a road
  const caps = new Array(list.length);
  eachPiece(input, ([ax, az, bx, bz], height) => {
    const j0 = Math.max(0, Math.floor((ax - FAR - x0) / HS)), j1 = Math.min(cells - 1, Math.floor((bx + FAR - x0) / HS));
    const i0 = Math.max(0, Math.floor((az - FAR - z0) / HS)), i1 = Math.min(cells - 1, Math.floor((bz + FAR - z0) / HS));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const s = slot[i * cells + j]; if (s < 0) continue;
      const X = x0 + j * HS, Z = z0 + i * HS, q = s * 4;
      if (height(X + HS / 2, Z + HS / 2, HS * 0.7072) > Math.max(corners[q], corners[q + 1], corners[q + 2], corners[q + 3])) continue;
      lowerCell(caps[s] ||= new Float64Array(S1 * S1).fill(Infinity), X, Z, F, height);
    }
  });
  const cut = new Map(); let pieces = null, out = new Float32Array(list.length * 24), n = 0;
  const put = (x1, y1, z1, x2, y2, z2, x3, y3, z3) => {
    if (n + 9 > out.length) { const more = new Float32Array(out.length * 2); more.set(out); out = more; }
    out[n++] = x1; out[n++] = y1; out[n++] = z1; out[n++] = x2; out[n++] = y2; out[n++] = z2; out[n++] = x3; out[n++] = y3; out[n++] = z3;
  };
  const Y = new Float64Array(S1 * S1), G = new Float64Array(S1 * S1);
  for (let s = 0; s < list.length; s++) {
    const i = Math.floor(list[s] / cells), j = list[s] % cells, X = x0 + j * HS, Z = z0 + i * HS, cap = caps[s];
    const g = (i + HM) * NN + j + HM;
    const corner = (c, p, q) => {
      const y = corners[s * 4 + c], h = H[g + q * NN + p]; if (h >= y - 0.9 || !(L[g + q * NN + p] === L[g + q * NN + p])) return y;
      const key = (i + q) * NN + j + p; let gone = cut.get(key);
      if (gone === undefined) cut.set(key, gone = cutAway(X + p * HS, Z + q * HS, y, h, cap ? cap[(q * S1 + p) * SUB] : Infinity, () => pieces ||= listed(input)));
      return gone ? buried(y, h) : y;
    };
    const a = corner(0, 0, 0), b = corner(1, 1, 0), c = corner(2, 0, 1), d = corner(3, 1, 1);
    let held = false;
    if (cap) for (let v = 0, k = 0; v < S1; v++) for (let u = 0; u < S1; u++, k++) {
      const y = mix(a, b, c, d, u / SUB, v / SUB);
      Y[k] = Math.min(y, cap[k]); held ||= cap[k] < y;
      G[k] = Y[k] - mix(H[g], H[g + 1], H[g + NN], H[g + NN + 1], u / SUB, v / SUB) + 0.02;      // how far above the ground
    }
    if (!held) {
      put(X, a, Z, X, c, Z + HS, X + HS, b, Z); put(X + HS, b, Z, X, c, Z + HS, X + HS, d, Z + HS);
      continue;
    }
    for (let v = 0; v < SUB; v++) for (let u = 0; u < SUB; u++) {
      const k = v * S1 + u, p = k + 1, q = k + S1, r = q + 1, xa = X + u * F, za = Z + v * F, xb = xa + F, zb = za + F;
      if (G[k] > 0 || G[q] > 0 || G[p] > 0) put(xa, Y[k], za, xa, Y[q], zb, xb, Y[p], za);
      if (G[p] > 0 || G[q] > 0 || G[r] > 0) put(xb, Y[p], za, xa, Y[q], zb, xb, Y[r], zb);
    }
  }
  return n ? out.slice(0, n) : null;
}
// each triangle's own direction at its three corners; still water, most of it, points straight up
export function flatNormals(P) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < P.length; t += 9) {
    const ax = P[t], ay = P[t + 1], az = P[t + 2];
    const ux = P[t + 3] - ax, uy = P[t + 4] - ay, uz = P[t + 5] - az, vx = P[t + 6] - ax, vy = P[t + 7] - ay, vz = P[t + 8] - az;
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
    N[t] = N[t + 3] = N[t + 6] = x; N[t + 1] = N[t + 4] = N[t + 7] = y; N[t + 2] = N[t + 5] = N[t + 8] = z;
  }
  return N;
}
