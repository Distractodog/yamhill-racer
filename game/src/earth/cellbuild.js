// One streamed Earth cell (CELL m square) → typed arrays for physics queries and meshes. Pure: no three.js, no DOM,
// so it runs in the module worker and in Node tests. Inputs are a raw ground sampler and the processed features of
// every vector tile touching the cell (features.js); all outputs are transferable.
import { CELL, cellOrigin } from './geo.js';
import { ASPHALT, GRAVEL, TRAIL, clipLine, bedHeight } from './features.js';
import { CR, NC, COVER, MAX_TREES, hash, canopyGrid, canopyGridSharp, placeTrees } from './canopy.js';
import { buildingsMesh, pointIn } from './buildings.js';

export const S = 8;                       // height grid spacing (m)
export const N = CELL / S;                // quads per side (256)
export const SR = 2;                      // surface raster cell (m)
export const NR = CELL / SR;              // surface raster per side (1024)
export const COARSE = 4;                  // far mesh uses every 4th grid line (32 m)
export const FINE_S = 4;                  // height grid spacing of a fine (near, United States) cell (m)
const BAND = 64;                          // quad rows per near-ground mesh of a fine cell (16-bit indices)
export const BUCKET = 64, NB = CELL / BUCKET;
const PAD = 4;                            // extra grid lines (of S m: 32 m) around the cell so seams grade identically
const NE = N + 1 + 2 * PAD;
const BLEND = 10;                         // m from the road shoulder back to raw ground
const FLAT = 11.5;                        // flat bed beyond the drawn road edge: > one grid diagonal (8√2 m), so every
                                          // ground triangle under a road strip lies on the bed (the strip sits flush)
const SHARE = 24;                         // m: a second road closer than this (edge to edge) shares the bed
const WATER_DEPTH = 1.5;
const WATER_SLACK = 2.5;                  // water is carved only where the ground is within this of its level (so a
                                          // fountain chain or a polygon on a slope never digs a pit in the hillside)
const DECK_CLEAR = 0.3;                   // ground under a bridge deck stays this far below it
const DECK_SIDE = 1.2;                    // bridge deck edge depth (m)
const CLEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];   // trunk clearance probes for buildings and water (m)
const TRUNK_CLEAR = 1.0;                  // a trunk stands at least this far outside a road strip (m)
export const SURF = { grass: 0, forest: 1, trail: TRAIL, asphalt: ASPHALT, gravel: GRAVEL, water: 5, pad: 6 };

const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// sRGB hex → linear [r, g, b] (vertex colours are linear)
export const linear = hex => [lin((hex >> 16 & 255) / 255), lin((hex >> 8 & 255) / 255), lin((hex & 255) / 255)];
// ground colour per surface class; under road strips the ground is plain grass (the strip draws the road)
const GROUND = { 0: linear(0x7d9450), 1: linear(0x4e6634), 5: linear(0x5d6a66), 6: linear(0x8f8c80) };
const ROAD_COLOR = { [ASPHALT]: linear(0x46474b), [GRAVEL]: linear(0xa08c6c), [TRAIL]: linear(0x806548) };

export { hash };

// Height of the drawn triangles of a grid (origin ox, oz, spacing s, n vertices per side) at (x, z); both the mesh
// and the physics split each quad along the same diagonal (b–c).
export function gridHeight(H, n, ox, oz, s, x, z) {
  let fx = (x - ox) / s, fz = (z - oz) / s;
  fx = Math.min(Math.max(fx, 0), n - 1 - 1e-6); fz = Math.min(Math.max(fz, 0), n - 1 - 1e-6);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * n + ix;
  const b = H[i + 1], c = H[i + n];
  if (u + v <= 1) return H[i] * (1 - u - v) + b * u + c * v;
  return H[i + n + 1] * (u + v - 1) + b * (1 - v) + c * (1 - u);
}

// Scanline fill of polygon rings (even-odd, so holes stay out) over a raster of nx × nz cells of size s at (ox, oz):
// cb(ix, iz) for every cell whose sample point (cell corner + off·s) lies inside.
export function fillRings(rings, ox, oz, s, nx, nz, off, cb) {
  let zmin = Infinity, zmax = -Infinity;
  for (const r of rings) for (const p of r) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
  const j0 = Math.max(0, Math.ceil((zmin - oz) / s - off)), j1 = Math.min(nz - 1, Math.floor((zmax - oz) / s - off));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const z = oz + (j + off) * s; xs.length = 0;
    for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const [x1, z1] = r[k], [x2, z2] = r[i];
      if ((z1 > z) !== (z2 > z)) xs.push(x1 + (z - z1) / (z2 - z1) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - ox) / s - off)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - ox) / s - off));
      for (let i = i0; i <= i1; i++) cb(i, j);
    }
  }
}

// Ear clipping for footprints (indices into pts, counter-clockwise or not); a fan for very large outlines.
export function triangulate(pts) {
  const n = pts.length, out = [];
  if (n > 160) { for (let i = 1; i + 1 < n; i++) out.push(0, i, i + 1); return out; }
  let area = 0; for (let i = 0, j = n - 1; i < n; j = i++) area += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  const sgn = area >= 0 ? 1 : -1, idx = [...Array(n).keys()];
  const cross = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const a = idx[(k + idx.length - 1) % idx.length], b = idx[k], c = idx[(k + 1) % idx.length];
      if (cross(a, b, c) * sgn <= 1e-9) continue;
      let ear = true;
      for (const p of idx) {
        if (p === a || p === b || p === c) continue;
        if (cross(a, b, p) * sgn >= 0 && cross(b, c, p) * sgn >= 0 && cross(c, a, p) * sgn >= 0) { ear = false; break; }
      }
      if (!ear) continue;
      out.push(a, b, c); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  else for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}

// GPU-compact vertex data (earthworld.js reads them as normalised 3-vectors): a unit normal as 4 signed bytes, a
// linear colour as 4 unsigned bytes, the 4th unused so every attribute's stride is a multiple of 4 bytes (no format
// conversion copies on Metal/ANGLE). A float position + these = 20 bytes per vertex instead of 36.
const putNormal = (a, v, x, y, z) => { a[v * 4] = Math.round(x * 127); a[v * 4 + 1] = Math.round(y * 127); a[v * 4 + 2] = Math.round(z * 127); };
const putColor = (a, v, r, g, b) => { a[v * 4] = r * 255; a[v * 4 + 1] = g * 255; a[v * 4 + 2] = b * 255; a[v * 4 + 3] = 255; };   // a: Uint8ClampedArray (rounds, clamps)

// growable indexed meshes: a corner at the same spot with the same colour is shared (road strips, wall corners, roof
// fans), so a triangle costs ~30 bytes instead of 60. The materials shade flat (screen-space normals); the vertex
// normal (the first triangle's) only offsets shadow lookups. With walls on (buildings.js), the colour's 4th byte is a
// tag, the normal's 4th byte a storey count and wuv two 16-bit wall coordinates per vertex: points are then
// [x, y, z, u, v, storeys] (missing = 0), and a corner is shared only when all of them match.
export function meshBuffer(walls = false) {
  let pos = new Float32Array(3 * 1024), col = new Uint8ClampedArray(4 * 1024), nor = new Int8Array(4 * 1024), n = 0;
  let wuv = walls ? new Uint16Array(2 * 1024) : null;
  let index = new Uint32Array(3 * 1024), m = 0, table = new Int32Array(4096).fill(-1);
  const f = new Float32Array(3), bits = new Uint32Array(f.buffer), q = new Uint8ClampedArray(4), e = new Uint16Array(2), ns = new Int8Array(1);
  q[3] = 255;
  const g = (a, len) => { const b = new a.constructor(len); b.set(a); return b; };
  const slot = (v, t) => {                       // open addressing on the position bits, the colour and the wall data
    const h = Math.imul(bits[0], 0x9e3779b1) ^ Math.imul(bits[1], 0x85ebca77) ^ Math.imul(bits[2], 0xc2b2ae3d) ^
      (q[0] | q[1] << 8 | q[2] << 16 | q[3] << 24) ^ Math.imul(e[0] | e[1] << 16, 0x27d4eb2d);
    let s = (h ^ h >>> 15) & (t.length - 1);
    for (;;) {
      const w = t[s];
      if (w < 0 || w === v || (pos[w * 3] === f[0] && pos[w * 3 + 1] === f[1] && pos[w * 3 + 2] === f[2] &&
        col[w * 4] === q[0] && col[w * 4 + 1] === q[1] && col[w * 4 + 2] === q[2] && col[w * 4 + 3] === q[3] &&
        (!wuv || (wuv[w * 2] === e[0] && wuv[w * 2 + 1] === e[1] && nor[w * 4 + 3] === ns[0])))) return s;
      s = (s + 1) & (t.length - 1);
    }
  };
  function vertex(p, nx, ny, nz) {
    f[0] = p[0]; f[1] = p[1]; f[2] = p[2];
    if (wuv) { e[0] = Math.min(65535, Math.max(0, Math.round(p[3] || 0))); e[1] = Math.min(65535, Math.max(0, Math.round(p[4] || 0))); ns[0] = p[5] || 0; }
    const s = slot(-1, table);
    if (table[s] >= 0) return table[s];
    if ((n + 1) * 3 > pos.length) {
      pos = g(pos, pos.length * 2); col = g(col, col.length * 2); nor = g(nor, nor.length * 2); if (wuv) wuv = g(wuv, wuv.length * 2);
    }
    pos.set(f, n * 3); col[n * 4] = q[0]; col[n * 4 + 1] = q[1]; col[n * 4 + 2] = q[2]; col[n * 4 + 3] = q[3]; putNormal(nor, n, nx, ny, nz);
    if (wuv) { wuv[n * 2] = e[0]; wuv[n * 2 + 1] = e[1]; nor[n * 4 + 3] = ns[0]; }
    table[s] = n;
    if (2 * ++n > table.length) {                 // rehash at half full
      table = new Int32Array(table.length * 2).fill(-1);
      for (let v = 0; v < n; v++) {
        f[0] = pos[v * 3]; f[1] = pos[v * 3 + 1]; f[2] = pos[v * 3 + 2];
        q[0] = col[v * 4]; q[1] = col[v * 4 + 1]; q[2] = col[v * 4 + 2]; q[3] = col[v * 4 + 3];
        if (wuv) { e[0] = wuv[v * 2]; e[1] = wuv[v * 2 + 1]; ns[0] = nor[v * 4 + 3]; }
        table[slot(v, table)] = v;
      }
    }
    return n - 1;
  }
  // triangle a, b, c ([x, y, z]); swapped if needed so its normal points along (wx, wy, wz); tag: the colour's 4th byte
  function tri(a, b, c, rgb, wx, wy, wz, tag = 255) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * wx + ny * wy + nz * wz < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
    const L = Math.hypot(nx, ny, nz) || 1;
    if (m + 3 > index.length) index = g(index, index.length * 2);
    for (const p of [a, b, c]) { q[0] = rgb[0] * 255; q[1] = rgb[1] * 255; q[2] = rgb[2] * 255; q[3] = tag; index[m++] = vertex(p, nx / L, ny / L, nz / L); }
  }
  return { tri, done: () => ({ position: pos.slice(0, n * 3), color: new Uint8Array(col.buffer.slice(0, n * 4)), normal: nor.slice(0, n * 4),
    ...(wuv ? { wuv: wuv.slice(0, n * 2) } : {}), index: n <= 65536 ? Uint16Array.from(index.subarray(0, m)) : index.slice(0, m) }) };
}

// ------------------------------------------------------------------------------------------------ the cell
// imagery: the cell's NC × NC RGBA satellite picture (canopy.js composeImagery) or null; sharp: the 2 m aerial photo
// (2NC², United States) or null, which finds the trees instead; s: height grid spacing (S, or FINE_S near the player);
// textured: the ground will wear the picture (fine bands then skip vertex colours); far: a cell built only to be seen
// from afar (United States, rebuilt before it comes near): its roads hug the grid loosely (0.6 m), so far fewer triangles
export function buildCell({ ci, cj, sample, tiles, imagery = null, sharp = null, s: gs = S, textured = false, maxTrees = MAX_TREES, keepCanopy = false, far = false, bstyle = 'A' }) {
  const gn = CELL / gs, pad = PAD * S / gs, ne = gn + 1 + 2 * pad;
  const [x0, z0] = cellOrigin(ci, cj), ex0 = x0 - pad * gs, ez0 = z0 - pad * gs;
  const rect = [ex0 - 20, ez0 - 20, ex0 + (ne - 1) * gs + 20, ez0 + (ne - 1) * gs + 20];
  const overlaps = (bb) => bb[2] >= rect[0] && bb[0] <= rect[2] && bb[3] >= rect[1] && bb[1] <= rect[3];
  const bbox = pts => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of pts) { if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z; } return b; };
  const roads = [], water = [], woods = [], green = [], bare = [], foot = [], edgeFoot = [], air = [], raised = [];
  for (const t of tiles) {
    for (const r of t.roads) if (overlaps(r.bb ??= bbox(r.pts))) roads.push(r);
    for (const w of t.water) if (overlaps(w.bb ??= bbox(w.rings.flat()))) water.push(w);
    for (const w of t.woods) if (overlaps(w.bb ??= bbox(w.rings.flat()))) woods.push(w);
    for (const g of t.green || []) if (overlaps(g.bb ??= bbox(g.rings.flat()))) green.push(g);
    for (const g of t.bare || []) if (overlaps(g.bb ??= bbox(g.rings.flat()))) bare.push(g);
    for (const b of t.buildings) {
      let cx = 0, cz = 0; for (const [x, z] of b.pts) { cx += x; cz += z; } cx /= b.pts.length; cz /= b.pts.length;
      // parts starting 2 m or more up (set-backs, bridges between blocks) are drawn and keep trees out: no pad, no collision
      const mine = cx >= x0 && cx < x0 + CELL && cz >= z0 && cz < z0 + CELL;
      if (b.minH >= 2) { if (mine) air.push(b); if (overlaps(b.bb ??= bbox(b.pts))) raised.push(b); }
      else if (mine) foot.push(b);
      else if (overlaps(b.bb ??= bbox(b.pts))) edgeFoot.push(b);                  // a neighbour's: no trees in it
    }
  }

  // 1. raw ground on the padded grid
  const raw = new Float32Array(ne * ne);
  for (let j = 0, i = 0; j < ne; j++) for (let k = 0; k < ne; k++, i++) raw[i] = sample(ex0 + k * gs, ez0 + j * gs);
  const h = Float32Array.from(raw);

  // 2. grading: every grid point near a road takes that road's centre-line bed height (the road whose edge is
  // nearest wins), flat FLAT m past the edge, then blended back to raw ground over BLEND m. Where a second road is
  // nearly as close (junctions, tile seams, parallel roads at other levels) the bed eases into the bed height at the
  // point itself, which both roads share, so there is never a crease between them. Bridges don't grade.
  const near = new Float32Array(ne * ne).fill(Infinity), near2 = new Float32Array(ne * ne).fill(Infinity);
  const roadH = new Float32Array(ne * ne), owner = new Int32Array(ne * ne).fill(-1);
  roads.forEach((r, ri) => {
    if (r.bridge) return;
    const reach = r.w / 2, P = r.pts, Y = r.y;
    for (let s = 0; s + 1 < P.length; s++) {
      const [ax, az] = P[s], [bx, bz] = P[s + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const m = reach + FLAT + BLEND;
      const k0 = Math.max(0, Math.ceil((Math.min(ax, bx) - m - ex0) / gs)), k1 = Math.min(ne - 1, Math.floor((Math.max(ax, bx) + m - ex0) / gs));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz) - m - ez0) / gs)), j1 = Math.min(ne - 1, Math.floor((Math.max(az, bz) + m - ez0) / gs));
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
        const px = ex0 + k * gs - ax, pz = ez0 + j * gs - az;
        const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / L2));
        const d = Math.hypot(px - t * dx, pz - t * dz) - reach, i = j * ne + k;
        if (d < near[i]) {
          if (owner[i] !== ri) { near2[i] = near[i]; owner[i] = ri; }
          near[i] = d; roadH[i] = Y[s] + (Y[s + 1] - Y[s]) * t;
        } else if (d < near2[i] && owner[i] !== ri) near2[i] = d;
      }
    }
  });
  const smooth = t => t * t * (3 - 2 * t);
  for (let j = 0, i = 0; j < ne; j++) for (let k = 0; k < ne; k++, i++) {
    const d = near[i] - FLAT; if (d >= BLEND) continue;
    let bed = roadH[i];
    const share = near2[i] - near[i];
    if (share < SHARE) bed += (bedHeight(sample, ex0 + k * gs, ez0 + j * gs) - bed) * (1 - smooth(share / SHARE));
    h[i] = d <= 0 ? bed : bed + (raw[i] - bed) * smooth(d / BLEND);
  }

  // 3. water: points inside a water polygon whose ground is near its level sink below it (never a road bed)
  const wl = new Float32Array(gn * gn).fill(NaN);
  for (const w of water) {
    fillRings(w.rings, ex0, ez0, gs, ne, ne, 0, (k, j) => {
      const i = j * ne + k; if (near[i] > FLAT && raw[i] <= w.level + WATER_SLACK) h[i] = Math.min(h[i], w.level - WATER_DEPTH);
    });
    fillRings(w.rings, x0, z0, gs, gn, gn, 0.5, (k, j) => {
      const i = j * gn + k, g = (j + pad) * ne + k + pad;
      if (Math.max(raw[g], raw[g + 1], raw[g + ne], raw[g + ne + 1]) > w.level + WATER_SLACK) return;
      if (!(wl[i] <= w.level)) wl[i] = w.level;
    });
  }

  // bridge decks: the ground under them stays DECK_CLEAR below; segments [ax, az, ay, bx, bz, by, half width]
  const deckSegs = [];
  for (const r of roads) {
    if (!r.bridge) continue;
    const hw = r.w / 2, P = r.pts, Y = r.y;
    for (let s = 0; s + 1 < P.length; s++) {
      const [ax, az] = P[s], [bx, bz] = P[s + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, m = hw + gs;
      if (Math.max(ax, bx) + m < x0 - gs || Math.min(ax, bx) - m > x0 + CELL + gs || Math.max(az, bz) + m < z0 - gs || Math.min(az, bz) - m > z0 + CELL + gs) continue;
      deckSegs.push(ax, az, Y[s], bx, bz, Y[s + 1], hw);
      const k0 = Math.max(0, Math.ceil((Math.min(ax, bx) - m - ex0) / gs)), k1 = Math.min(ne - 1, Math.floor((Math.max(ax, bx) + m - ex0) / gs));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz) - m - ez0) / gs)), j1 = Math.min(ne - 1, Math.floor((Math.max(az, bz) + m - ez0) / gs));
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
        const px = ex0 + k * gs - ax, pz = ez0 + j * gs - az, u = (px * dx + pz * dz) / L2, t = Math.max(0, Math.min(1, u));
        if (Math.hypot(px - t * dx, pz - t * dz) > m || (s === 0 && u < 0) || (s === P.length - 2 && u > 1)) continue;
        // road beds are left alone (an approach meets its deck at the same bed height; no dents in streets)
        const i = j * ne + k; if (near[i] <= FLAT) continue;
        h[i] = Math.min(h[i], Y[s] + (Y[s + 1] - Y[s]) * t - DECK_CLEAR);
      }
    }
  }

  // 4. the cell's own grid (gn + 1 vertices per side) cut from the padded one
  const V = gn + 1, H = new Float32Array(V * V);
  for (let j = 0; j < V; j++) H.set(h.subarray((j + pad) * ne + pad, (j + pad) * ne + pad + V), j * V);
  const hAt = (x, z) => gridHeight(h, ne, ex0, ez0, gs, x, z);

  // 5. surface raster (2 m): woods, water, building pads, then roads (asphalt last so it wins)
  const surf = new Uint8Array(NR * NR), wood = new Uint8Array(gn * gn);
  for (const w of woods) fillRings(w.rings, x0, z0, gs, gn, gn, 0.5, (k, j) => { wood[j * gn + k] = 1 + w.broad; });
  for (let j = 0; j < NR; j++) for (let k = 0; k < NR; k++) {
    const q = Math.floor(j * SR / gs) * gn + Math.floor(k * SR / gs);
    surf[j * NR + k] = wl[q] === wl[q] ? SURF.water : wood[q] ? SURF.forest : SURF.grass;
  }
  const buildings = [], drawn = [];
  for (const b of foot.concat(air)) {
    let lo = Infinity, hi = -Infinity;
    for (const [x, z] of b.pts) { const g = hAt(x, z); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    if (b.minH >= 2) { drawn.push({ b, base: hi + b.minH, top: hi + b.h, hi }); continue; }
    buildings.push({ pts: b.pts, h: b.h, base: lo - 0.3, top: hi + b.h });
    drawn.push({ b, base: lo - 0.3, top: hi + b.h, hi });
    fillRings([b.pts], x0, z0, SR, NR, NR, 0.5, (k, j) => { surf[j * NR + k] = SURF.pad; });
  }
  const rank = c => (c === ASPHALT ? 3 : c === GRAVEL ? 2 : 1);
  const inCell = [];
  for (const r of [...roads].sort((a, b) => rank(a.cls) - rank(b.cls))) {
    const hw = r.w / 2, P = r.pts;
    for (let s = 0; s + 1 < P.length; s++) {
      const [ax, az] = P[s], [bx, bz] = P[s + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
      const k0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - x0) / SR)), k1 = Math.min(NR - 1, Math.floor((Math.max(ax, bx) + hw - x0) / SR));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - z0) / SR)), j1 = Math.min(NR - 1, Math.floor((Math.max(az, bz) + hw - z0) / SR));
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
        const px = x0 + (k + 0.5) * SR - ax, pz = z0 + (j + 0.5) * SR - az;
        const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / L2));
        if (Math.hypot(px - t * dx, pz - t * dz) <= hw) surf[j * NR + k] = r.cls;
      }
    }
    // the part of it drawn in this cell
    if (r.bridge) {
      for (const piece of clipLine(P.map(([x, z], i) => [x - x0, z - z0, r.y[i]]), CELL)) {
        inCell.push({ cls: r.cls, w: r.w, bridge: true, pts: piece.map(([x, z]) => [x + x0, z + z0]), y: piece.map(p => p[2]) });
      }
    } else for (const piece of clipLine(P.map(([x, z]) => [x - x0, z - z0]), CELL)) inCell.push({ cls: r.cls, w: r.w, runway:r.runway, pts: piece.map(([x, z]) => [x + x0, z + z0]) });
  }

  // 6. trees (canopy.js): satellite canopy where there is imagery, weighed by OSM landcover (parks and woods raise
  // it, pitches clear it); a trunk needs the raster clear of buildings and water at it and 1 m around it, and stands
  // outside every road strip (exact distance to the centre lines: a street tree stands at the kerb)
  const cover = new Uint8Array(NC * NC);
  for (const g of green) fillRings(g.rings, x0, z0, CR, NC, NC, 0.5, (k, j) => { cover[j * NC + k] = COVER.green; });
  for (const w of woods) fillRings(w.rings, x0, z0, CR, NC, NC, 0.5, (k, j) => { cover[j * NC + k] = w.broad ? COVER.wood : COVER.forest; });
  for (const g of bare) fillRings(g.rings, x0, z0, CR, NC, NC, 0.5, (k, j) => { cover[j * NC + k] = COVER.bare; });
  // footprints at 4 m: this cell's from the pads (2 of the 4 raster cells), neighbours' filled
  const built = new Uint8Array(NC * NC);
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    const g = 2 * j * NR + 2 * k;
    if ((surf[g] === SURF.pad) + (surf[g + 1] === SURF.pad) + (surf[g + NR] === SURF.pad) + (surf[g + NR + 1] === SURF.pad) >= 2) built[j * NC + k] = 1;
  }
  for (const b of edgeFoot.concat(raised)) fillRings([b.pts], x0, z0, CR, NC, NC, 0.5, (k, j) => { built[j * NC + k] = 1; });
  for (let i = 0; i < NC * NC; i++) if (built[i]) cover[i] = COVER.bare;
  // road segments by 32 m bucket [ax, az, bx, bz, half width + trunk], for an exact kerb test
  const RB = 32, nrb = CELL / RB, segs = Array.from({ length: nrb * nrb }, () => []);
  for (const r of roads) {
    const m = r.w / 2 + TRUNK_CLEAR, P = r.pts;
    for (let s = 0; s + 1 < P.length; s++) {
      const [ax, az] = P[s], [bx, bz] = P[s + 1];
      const k0 = Math.max(0, Math.floor((Math.min(ax, bx) - m - x0) / RB)), k1 = Math.min(nrb - 1, Math.floor((Math.max(ax, bx) + m - x0) / RB));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - m - z0) / RB)), j1 = Math.min(nrb - 1, Math.floor((Math.max(az, bz) + m - z0) / RB));
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) segs[j * nrb + k].push(ax, az, bx, bz, m);
    }
  }
  const free = (x, z) => {
    for (let d = 0; d < 5; d++) {                   // buildings and water: the raster 1 m around
      const k = Math.floor((x + CLEAR[d][0] - x0) / SR), j = Math.floor((z + CLEAR[d][1] - z0) / SR);
      if (k < 0 || j < 0 || k >= NR || j >= NR) continue;
      const s = surf[j * NR + k]; if (s === SURF.pad || s === SURF.water) return false;
    }
    for (const b of raised) {                       // raised parts (no pad under them): their footprint 1 m around
      if (x < b.bb[0] - 1 || x > b.bb[2] + 1 || z < b.bb[1] - 1 || z > b.bb[3] + 1) continue;
      for (let d = 0; d < 5; d++) if (pointIn(b.pts, x + CLEAR[d][0], z + CLEAR[d][1])) return false;
    }
    const bj = Math.min(nrb - 1, Math.max(0, Math.floor((z - z0) / RB))), bk = Math.min(nrb - 1, Math.max(0, Math.floor((x - x0) / RB)));
    const L = segs[bj * nrb + bk];
    for (let o = 0; o < L.length; o += 5) {         // roads: outside every strip
      const ax = L[o], az = L[o + 1], dx = L[o + 2] - ax, dz = L[o + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), ex = x - ax - t * dx, ez = z - az - t * dz;
      if (ex * ex + ez * ez < L[o + 4] * L[o + 4]) return false;
    }
    return true;
  };
  const canopy = sharp ? canopyGridSharp(sharp, built, cover) : imagery ? canopyGrid(imagery, built, cover) : null;
  const tl = placeTrees({ x0, z0, cover, canopy, free, budget: maxTrees });
  const trees = Float32Array.from(tl), nT = tl.length / 4, treeY = new Float32Array(nT);
  for (let t = 0; t < nT; t++) treeY[t] = hAt(trees[t * 4], trees[t * 4 + 1]);

  // spatial buckets (CSR) for trees and buildings
  const csr = (count, cellsOf) => {
    const lists = Array.from({ length: NB * NB }, () => []);
    for (let i = 0; i < count; i++) for (const c of cellsOf(i)) lists[c].push(i);
    const start = new Int32Array(NB * NB + 1); let n = 0;
    lists.forEach((l, c) => { start[c] = n; n += l.length; }); start[NB * NB] = n;
    const items = new Int32Array(n); lists.forEach((l, c) => items.set(l, start[c]));
    return { start, items };
  };
  const bk = v => Math.min(NB - 1, Math.max(0, Math.floor(v / BUCKET)));
  const treeIndex = csr(nT, i => [bk(trees[i * 4 + 1] - z0) * NB + bk(trees[i * 4] - x0)]);
  const buildingIndex = csr(buildings.length, i => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of buildings[i].pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
    const out = []; for (let j = bk(b - z0); j <= bk(d - z0); j++) for (let k = bk(a - x0); k <= bk(c - x0); k++) out.push(j * NB + k);
    return out;
  });
  const decks = Float32Array.from(deckSegs), nD = decks.length / 7;
  const deckIndex = csr(nD, i => {
    const s = decks.subarray(i * 7, i * 7 + 7), m = s[6];
    const out = []; for (let j = bk(Math.min(s[1], s[4]) - m - z0); j <= bk(Math.max(s[1], s[4]) + m - z0); j++) {
      for (let k = bk(Math.min(s[0], s[3]) - m - x0); k <= bk(Math.max(s[0], s[3]) + m - x0); k++) out.push(j * NB + k);
    }
    return out;
  });

  // the near ground in bands of BAND quad rows when the grid is finer than S (each band its own upload, 16-bit
  // indices; no vertex colours under a ground picture); the far one always every COARSE · S m
  const band = gs < S ? BAND : gn, fine = [];
  for (let j = 0; j < gn; j += band) fine.push(gridMesh(H, surf, x0, z0, 1, gs, j, j + band, !(textured && gs < S)));
  const meshes = {
    fine, coarse: gridMesh(H, surf, x0, z0, COARSE * S / gs, gs),
    water: waterMesh(wl, x0, z0, gs), roads: roadMesh(inCell.filter(r => !r.bridge), hAt, x0, z0, far),
    bridges: roadMesh(inCell.filter(r => r.bridge), hAt, x0, z0), buildings: buildingMesh(drawn, x0, z0, bstyle, hAt),
  };
  for (const m of [...fine, ...Object.values(meshes)]) if (!Array.isArray(m)) m.sphere = sphereOf(m.position);
  return {
    ci, cj, x0, z0, S: gs, N: gn, H, surf, water: wl, trees, treeY, treeIndex, buildings, buildingIndex, decks, deckIndex, roads: inCell,
    meshes, treeMeshes: treeInstances(trees, treeY, x0, z0), ...(keepCanopy ? { canopy } : {}),   // canopy: tests only
  };
}

// Bounding sphere [x, y, z, r] of a position array (its box centre, as three.js computes it), worked out here so the
// main thread never walks a cell's vertices.
export function sphereOf(p) {
  if (!p.length) return [0, 0, 0, 0];
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { box[a] = Math.min(box[a], p[i + a]); box[a + 3] = Math.max(box[a + 3], p[i + a]); }
  const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2;
  let r2 = 0;
  for (let i = 0; i < p.length; i += 3) r2 = Math.max(r2, (p[i] - cx) ** 2 + (p[i + 1] - cy) ** 2 + (p[i + 2] - cz) ** 2);
  return [cx, cy, cz, Math.sqrt(r2)];
}

// Tree instance matrices relative to the cell origin, [conifer, broad]: column-major 4×4 each (scaled by the height,
// turned about y by a hash of the spot), with a bounding sphere around each set.
function treeInstances(trees, treeY, x0, z0) {
  const n = trees.length / 4, count = [0, 0];
  for (let i = 0; i < n; i++) count[trees[i * 4 + 3] ? 1 : 0]++;
  const out = count.map(c => ({ matrix: new Float32Array(c * 16), count: c, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }));
  const at = [0, 0];
  for (let i = 0; i < n; i++) {
    const x = trees[i * 4], z = trees[i * 4 + 1], h = trees[i * 4 + 2], k = trees[i * 4 + 3] ? 1 : 0;
    const t = hash(Math.round(x), Math.round(z), 11) * Math.PI * 2, c = Math.cos(t) * h, s = Math.sin(t) * h;
    const px = x - x0, py = treeY[i] - 0.2, pz = z - z0, m = out[k].matrix, o = at[k]++ * 16, b = out[k].box, r = 0.35 * h;
    m[o] = c; m[o + 2] = -s; m[o + 5] = h; m[o + 8] = s; m[o + 10] = c; m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
    b[0] = Math.min(b[0], px - r); b[1] = Math.min(b[1], py); b[2] = Math.min(b[2], pz - r);
    b[3] = Math.max(b[3], px + r); b[4] = Math.max(b[4], py + h); b[5] = Math.max(b[5], pz + r);
  }
  return out.map(({ matrix, count, box: b }) => ({ matrix, count,
    sphere: count ? [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2] : [0, 0, 0, 0] }));
}

// CPU time of this thread in ms where the runtime can tell (Node), else wall time: build limits measured with it
// hold on a busy machine
export const cpuMs = globalThis.process?.threadCpuUsage
  ? () => { const u = globalThis.process.threadCpuUsage(); return (u.user + u.system) / 1000; }
  : () => performance.now();

// Height of the bridge deck at (x, z) from a cell's deck segments (-Infinity if none); with y given, a deck more
// than `climb` m above y is out of reach (the vehicle is under the bridge).
export function deckHeight(decks, index, bucket, x, z, y = Infinity, climb = 3) {
  // a point beside a segment wins over a point off the end of the next one (else a sloped deck is a staircase)
  let best = -Infinity, end = -Infinity;
  for (let n = index.start[bucket]; n < index.start[bucket + 1]; n++) {
    const o = index.items[n] * 7, ax = decks[o], az = decks[o + 1], dx = decks[o + 3] - ax, dz = decks[o + 4] - az;
    const L2 = dx * dx + dz * dz || 1e-9, u = ((x - ax) * dx + (z - az) * dz) / L2, t = Math.max(0, Math.min(1, u));
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) > decks[o + 6]) continue;
    const h = decks[o + 2] + (decks[o + 5] - decks[o + 2]) * t;
    if (y < h - climb) continue;
    if (u === t) { if (h > best) best = h; } else if (h > end) end = h;
  }
  return best > -Infinity ? best : end;
}

// Terrain mesh from the cell grid every `step` lines; positions relative to the cell origin. Far meshes (step > 1)
// get a 20 m skirt so the gaps to a finer neighbour never show sky.
// Rows j0..j1 (quads, of the cell's own grid of spacing gs) only, when given: a band of a fine cell's near ground.
function gridMesh(H, surf, x0, z0, step, gs = S, j0 = 0, j1 = CELL / gs, colors = true) {
  const N = CELL / gs, V = N + 1, n = N / step + 1, m = (j1 - j0) / step + 1, skirt = step > 1;
  const count = n * m + (skirt ? 4 * n : 0);
  // compact: uv as normalised 16-bit (3 cm steps over a cell), normal and colour as bytes (putNormal, putColor). Under a
  // ground picture (colors false) no normals either: that material supplies an up normal (earthworld.js texturedGround;
  // the shading is flat, from screen-space derivatives, the normal only offsets shadow lookups)
  const position = new Float32Array(count * 3), color = colors ? new Uint8ClampedArray(count * 4) : null, uv = new Uint16Array(count * 2), normal = colors ? new Int8Array(count * 4) : null;
  const put = (v, k, j, dy) => {
    const gi = j * V + k, x = k * gs, z = j * gs;
    position[v * 3] = x; position[v * 3 + 1] = H[gi] + dy; position[v * 3 + 2] = z;
    uv[v * 2] = Math.round(x / CELL * 65535); uv[v * 2 + 1] = Math.round(z / CELL * 65535);
    if (color) {
      const sc = surf[Math.min(NR - 1, j * gs / SR) * NR + Math.min(NR - 1, k * gs / SR)];
      const shade = 0.94 + 0.12 * hash(Math.round((x0 + x) / gs), Math.round((z0 + z) / gs), 9);
      const c = GROUND[sc] || GROUND[0];
      putColor(color, v, c[0] * shade, c[1] * shade, c[2] * shade);
    }
    if (!normal) return;
    const l = H[j * V + Math.max(0, k - 1)], r = H[j * V + Math.min(N, k + 1)], u = H[Math.max(0, j - 1) * V + k], d = H[Math.min(N, j + 1) * V + k];
    let nx = (l - r) / (2 * gs), nz = (u - d) / (2 * gs); const L = Math.hypot(nx, 1, nz);
    putNormal(normal, v, nx / L, 1 / L, nz / L);
  };
  for (let j = 0, v = 0; j < m; j++) for (let k = 0; k < n; k++, v++) put(v, k * step, j0 + j * step, 0);
  const index = [];
  for (let j = 0; j + 1 < m; j++) for (let k = 0; k + 1 < n; k++) {
    const a = j * n + k, b = a + 1, c = a + n, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  if (skirt) {
    // edges in order: north (j = 0), south, west (k = 0), east; each skirt vertex sits 20 m under its edge vertex
    const edges = [k => [k, 0], k => [k, n - 1], k => [0, k], k => [n - 1, k]];
    edges.forEach((e, ei) => {
      const base = n * m + ei * n;
      for (let i = 0; i < n; i++) { const [k, j] = e(i); put(base + i, k * step, j * step, -20); }
      for (let i = 0; i + 1 < n; i++) {
        const [k0, j0] = e(i), [k1, j1] = e(i + 1), a = j0 * n + k0, b = j1 * n + k1, c = base + i, d = base + i + 1;
        index.push(a, b, c, b, d, c, a, c, b, b, c, d);   // both windings: seen from either neighbour
      }
    });
  }
  return { position, ...(color ? { color: new Uint8Array(color.buffer), normal } : {}), uv, index: gs < S && step === 1 ? Uint16Array.from(index) : Uint32Array.from(index) };
}

// water surface: one quad per run of same-level water cells along each grid row
function waterMesh(wl, x0, z0, S) {
  const N = CELL / S, pos = [];
  for (let j = 0; j < N; j++) for (let k = 0; k < N;) {
    const lv = wl[j * N + k]; if (lv !== lv) { k++; continue; }
    let e = k + 1; while (e < N && wl[j * N + e] === lv) e++;
    const xa = k * S, xb = e * S, za = j * S, zb = za + S;
    pos.push(xa, lv, za, xa, lv, zb, xb, lv, za, xb, lv, za, xa, lv, zb, xb, lv, zb);
    k = e;
  }
  const normal = new Int8Array(pos.length / 3 * 4);
  for (let i = 1; i < normal.length; i += 4) normal[i] = 127;
  return { position: Float32Array.from(pos), normal };
}

// road strips: three vertices across (left edge, centre, right edge), each on the graded ground plus a small lift
// (wider roads slightly higher, so crossings of different roads never z-fight; split until within 5 cm of it, 60 cm when
// far). Bridges: flat across at their deck height, with edges DECK_SIDE deep (both windings, seen from below too).
function roadMesh(roads, hAt, x0, z0, far = false) {
  const mb = meshBuffer(), side = linear(0x8a857c);
  let lift = 0, rgb = null;
  // a strip triangle across a crease of the ground grid is split (new corners on the ground) until it lies flush
  const on = (a, b) => { const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2; return [x, hAt(x + x0, z + z0) + lift, z]; };
  const off = p => Math.abs(p[1] - hAt(p[0] + x0, p[2] + z0) - lift);
  function flush(a, b, c, depth) {
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    if (depth >= (far ? 2 : 4) || Math.max(off(m), off(mid(a, b)), off(mid(b, c)), off(mid(c, a))) <= (far ? 0.6 : 0.05)) { mb.tri(a, b, c, rgb, 0, 1, 0); return; }
    const ab = on(a, b), bc = on(b, c), ca = on(c, a);
    flush(a, ab, ca, depth + 1); flush(ab, b, bc, depth + 1); flush(ca, bc, c, depth + 1); flush(ab, bc, ca, depth + 1);
  }
  for (const r of roads) {
    const P = r.pts, hw = r.w / 2; lift = 0.04 + 0.003 * r.w; rgb = ROAD_COLOR[r.cls] || ROAD_COLOR[ASPHALT];
    let prev = null;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const [x, z] = P[i], y = r.bridge ? r.y[i] + lift : null;
      const row = [[x + tz * hw, z - tx * hw], [x, z], [x - tz * hw, z + tx * hw]].map(([px, pz]) => [px - x0, y ?? hAt(px, pz) + lift, pz - z0]);
      if (prev) {
        for (let s = 0; s < 2; s++) {
          if (r.bridge) { mb.tri(prev[s], row[s], prev[s + 1], rgb, 0, 1, 0); mb.tri(prev[s + 1], row[s], row[s + 1], rgb, 0, 1, 0); }
          else { flush(prev[s], row[s], prev[s + 1], 0); flush(prev[s + 1], row[s], row[s + 1], 0); }
        }
        if (r.bridge) for (const s of [0, 2]) {
          const A = prev[s], B = row[s], C = [B[0], B[1] - DECK_SIDE, B[2]], D = [A[0], A[1] - DECK_SIDE, A[2]];
          const ox = (s ? -1 : 1) * tz, oz = (s ? 1 : -1) * tx;
          for (const sg of [1, -1]) { mb.tri(A, B, C, side, sg * ox, 0, sg * oz); mb.tri(A, C, D, side, sg * ox, 0, sg * oz); }
        }
      }
      prev = row;
    }
  }
  return mb.done();
}

// buildings (buildings.js): walls carrying window coordinates, inferred roofs and the look's extras
function buildingMesh(drawn, x0, z0, bstyle, ground) {
  const mb = meshBuffer(true);
  buildingsMesh(mb, triangulate, drawn, x0, z0, bstyle, ground);
  return mb.done();
}

// the transferable buffers inside a built cell (for postMessage)
export function cellTransfers(cell) {
  const out = new Set();
  const add = a => { if (a?.buffer) out.add(a.buffer); };
  for (const k of ['H', 'surf', 'water', 'trees', 'treeY', 'decks']) add(cell[k]);
  for (const ix of [cell.treeIndex, cell.buildingIndex, cell.deckIndex]) { add(ix.start); add(ix.items); }
  for (const m of Object.values(cell.meshes)) for (const x of Array.isArray(m) ? m : [m]) for (const a of Object.values(x)) add(a);
  for (const t of cell.treeMeshes || []) add(t.matrix);
  return [...out];
}
