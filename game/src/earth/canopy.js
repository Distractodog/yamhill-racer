// Where an Earth cell's trees stand (pure: worker + Node tests). The satellite picture already fetched for the cell's
// ground (EOX Sentinel-2 cloudless, ~10 m) is classified per 4 m pixel as tree canopy (dark, saturated green), then
// OSM landcover moves the threshold (woods and parks easier, sports pitches never) and trunks are dart-thrown into the
// canopy with a minimum spacing (dense in woods, single trees along streets), off roads, buildings and water, within
// a per-cell budget. Without imagery the OSM woods are filled and parks get a few trees.
import { CELL, lonToTileX, latToTileY } from './geo.js';

export const CR = 4, NC = CELL / CR;          // canopy grid (m) and pixels per side (512, also the ground texture)
export const COVER = { none: 0, forest: 1, wood: 2, green: 3, bare: 4 };
export const MAX_TREES = 3000;                // per cell: the old worst case, so frame cost holds (instanced, ~25 cells)
// per cover: canopy threshold with imagery, spacing (m), height range (m), share broadleaf
const RULES = [
  { thr: 0.6, gap: 9, h: [6, 16], broad: 0.9 },     // none: streets, yards, squares
  { thr: 0.3, gap: 6, h: [12, 25], broad: 0.25 },   // forest
  { thr: 0.3, gap: 6, h: [10, 24], broad: 0.8 },    // wood
  { thr: 0.45, gap: 7, h: [8, 20], broad: 0.85 },   // park, garden, scrub, cemetery
  null,                                             // pitch, stadium, track: open ground
];
// without imagery: woods are canopy, parks hold sparse trees, the rest none
const BLIND = [0, 1, 1, 0.5, 0];
const BLIND_GAP = 14;

export function hash(x, z, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Zoom-z imagery tiles (list of [x, y], imgs {width, height, data RGBA}) → the cell's NC × NC RGBA picture, bilinear,
// north up (row 0 at z0). The frame is equirectangular, so columns map to tile x and rows to tile y independently.
export function composeImagery(frame, x0, z0, list, imgs, z) {
  const W = imgs[0].width, txs = list.map(t => t[0]), tys = list.map(t => t[1]);
  const tx0 = Math.min(...txs), ty0 = Math.min(...tys), nx = Math.max(...txs) - tx0 + 1, ny = Math.max(...tys) - ty0 + 1;
  const grid = new Array(nx * ny).fill(null);
  list.forEach(([x, y], i) => { grid[(y - ty0) * nx + (x - tx0)] = imgs[i].data; });
  const col = (n, coord) => {                       // pixel coordinate → [tile slot, offset] for both neighbours
    const p = Math.min(Math.max(coord, 0), n * W - 1), a = Math.floor(p), b = Math.min(a + 1, n * W - 1);
    return [Math.floor(a / W), a % W, Math.floor(b / W), b % W, p - a];
  };
  const cols = [], rows = [];
  for (let k = 0; k < NC; k++) cols.push(col(nx, (lonToTileX(frame.toLatLon(x0 + (k + 0.5) * CR, z0)[1], z) - tx0) * W - 0.5));
  for (let j = 0; j < NC; j++) rows.push(col(ny, (latToTileY(frame.toLatLon(x0, z0 + (j + 0.5) * CR)[0], z) - ty0) * W - 0.5));
  const out = new Uint8ClampedArray(NC * NC * 4);
  for (let j = 0; j < NC; j++) {
    const [ra, ya, rb, yb, v] = rows[j];
    for (let k = 0; k < NC; k++) {
      const [ca, xa, cb, xb, u] = cols[k];
      const A = grid[ra * nx + ca], B = grid[ra * nx + cb], C = grid[rb * nx + ca], D = grid[rb * nx + cb];
      const ia = (ya * W + xa) * 4, ib = (ya * W + xb) * 4, ic = (yb * W + xa) * 4, id = (yb * W + xb) * 4, o = (j * NC + k) * 4;
      for (let c = 0; c < 3; c++) {
        const top = (A ? A[ia + c] : 0) * (1 - u) + (B ? B[ib + c] : 0) * u, bot = (C ? C[ic + c] : 0) * (1 - u) + (D ? D[id + c] : 0) * u;
        out[o + c] = top * (1 - v) + bot * v;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

const ramp = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a)));
// tree-likeness 0..1 of one sRGB pixel: green over red and blue (normalised excess green) and dark (canopy absorbs;
// lawns, crops and roofs are brighter). Very dark pixels are shadow or water.
export function canopyScore(r, g, b) {
  const s = r + g + b;
  if (s < 40 || g < r) return 0;
  return ramp(0.03, 0.12, (2 * g - r - b) / s) * ramp(330, 230, s);
}

// NC × NC canopy likelihood from the cell picture: the per-pixel score averaged over 3 × 3 (patches, not speckle)
export function canopyGrid(rgba) {
  const raw = new Float32Array(NC * NC), out = new Float32Array(NC * NC);
  for (let i = 0; i < NC * NC; i++) raw[i] = canopyScore(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    let s = 0, n = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(NC - 1, j + 1); b++) for (let a = Math.max(0, k - 1); a <= Math.min(NC - 1, k + 1); a++) { s += raw[b * NC + a]; n++; }
    out[j * NC + k] = s / n;
  }
  return out;
}

// Trunks for one cell → flat [x, z, height, broadleaf] records. cover: NC × NC COVER classes; canopy: canopyGrid or
// null (no imagery); free(x, z): the trunk spot is clear of roads, buildings and water. One jittered candidate per
// block (a 4 m pixel, or larger once the spacing grows) is accepted in canopy when no tree stands within the cover's
// spacing. Over budget the spacing grows evenly: first from the expected count, then measured.
export function placeTrees({ x0, z0, cover, canopy, free, budget = MAX_TREES }) {
  if (!(budget > 0)) return [];
  const gk0 = Math.round(x0 / CR), gj0 = Math.round(z0 / CR);
  const want = new Uint8Array(NC * NC);           // pixel holds canopy: 1 + its cover class
  const gapOf = c => (canopy || c === COVER.forest || c === COVER.wood ? RULES[c].gap : BLIND_GAP);
  let expect = 0, minGap = Infinity;
  for (let i = 0; i < NC * NC; i++) {
    const c = cover[i], rule = RULES[c]; if (!rule) continue;
    if (canopy ? canopy[i] >= rule.thr : BLIND[c] && hash(gk0 + i % NC, gj0 + (i / NC | 0), 7) < BLIND[c]) {
      want[i] = 1 + c; const g = gapOf(c); expect += 0.5 * CR * CR / (g * g); minGap = Math.min(minGap, g);
    }
  }
  if (!expect) return [];
  let scale = Math.max(1, Math.sqrt(expect / budget)), out = [], best = null;
  for (let pass = 0; pass < 4; pass++) {
    // blocks of st × st pixels, small enough that two trees never share one
    const st = Math.max(1, Math.floor(minGap * scale / (CR * 1.5))), nb = Math.ceil(NC / st), B = st * CR;
    const occ = new Int32Array(nb * nb), xs = [], zs = [];
    out = [];
    for (let bj = 0; bj < nb; bj++) for (let bk = 0; bk < nb; bk++) {
      const gk = gk0 + bk * st, gj = gj0 + bj * st;
      const u = Math.min(NC - 1e-3, (bk + 0.1 + 0.8 * hash(gk, gj, 1)) * st), v = Math.min(NC - 1e-3, (bj + 0.1 + 0.8 * hash(gk, gj, 2)) * st);
      const c = want[Math.floor(v) * NC + Math.floor(u)] - 1; if (c < 0) continue;
      const x = x0 + u * CR, z = z0 + v * CR, rule = RULES[c], gap = gapOf(c) * scale, r = Math.ceil(gap / B);
      let near = false;
      for (let b = Math.max(0, bj - r); b <= Math.min(nb - 1, bj + r) && !near; b++) for (let a = Math.max(0, bk - r); a <= Math.min(nb - 1, bk + r); a++) {
        const t = occ[b * nb + a]; if (t && (xs[t - 1] - x) ** 2 + (zs[t - 1] - z) ** 2 < gap * gap) { near = true; break; }
      }
      if (near || !free(x, z)) continue;
      xs.push(x); zs.push(z); occ[bj * nb + bk] = xs.length;
      const [h0, h1] = rule.h;
      out.push(x, z, h0 + (h1 - h0) * hash(gk, gj, 5), hash(gk, gj, 4) < rule.broad ? 1 : 0);
    }
    const n = out.length / 4;
    if (n <= budget && (!best || n > best.length / 4)) best = out;
    if (n <= budget && (scale === 1 || n >= 0.9 * budget)) break;
    scale = Math.max(1, scale * Math.sqrt(n / budget) * (n > budget ? 1.03 : 1));
  }
  return best || out.slice(0, budget * 4);
}
