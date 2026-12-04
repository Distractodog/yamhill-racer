// Where an Earth cell's trees stand (pure: worker + Node tests). The satellite picture already fetched for the cell's
// ground (EOX Sentinel-2 cloudless, ~10 m) gives a canopy probability per 4 m pixel (canopyGrid: colour, darkness,
// roughness, distance from buildings, park cover), OSM landcover sets the threshold (woods and parks easier, sports
// pitches never) and trunks go into the canopy most likely first with a minimum spacing (dense in woods, single
// trees along streets), off roads, buildings and water, within a per-cell budget. Without imagery the OSM woods are
// filled and parks get a few trees. Paris scores (earth_trees_test.mjs vs Meta 1 m canopy height): see that test.
// In the United States the sharper USGS photo replaces the colour model (canopyGridSharp: greenness and crown texture).
import { CELL, lonToTileX, latToTileY } from './geo.js';

export const CR = 4, NC = CELL / CR;          // canopy grid (m) and pixels per side (512, also the ground texture)
export const COVER = { none: 0, forest: 1, wood: 2, green: 3, bare: 4 };
export const MAX_TREES = 3000;                // per cell: the old worst case, so frame cost holds (instanced, ~25 cells)
// per cover: canopy probability threshold with imagery (tuned on Paris), spacing (m), height range (m), share broadleaf
const RULES = [
  { thr: 0.5, gap: 6, h: [6, 16], broad: 0.9 },      // none: streets, yards, squares
  { thr: 0.3, gap: 6, h: [12, 25], broad: 0.25 },    // forest
  { thr: 0.3, gap: 6, h: [10, 24], broad: 0.8 },     // wood
  { thr: 0.45, gap: 9, h: [8, 20], broad: 0.85 },    // park, garden, scrub, cemetery
  null,                                              // pitch, stadium, track: open ground
];
// without imagery: woods are canopy, parks hold sparse trees, the rest none
const BLIND = [0, 1, 1, 0.5, 0];
const BLIND_GAP = 14;

export function hash(x, z, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Zoom-z imagery tiles (list of [x, y], imgs {width, height, data RGBA}) → the cell's n × n RGBA picture (default NC,
// 4 m pixels), bilinear, north up (row 0 at z0). The frame is equirectangular, so columns map to tile x and rows to
// tile y independently.
export function composeImagery(frame, x0, z0, list, imgs, z, n = NC) {
  const px = CELL / n;
  const W = imgs[0].width, txs = list.map(t => t[0]), tys = list.map(t => t[1]);
  const tx0 = Math.min(...txs), ty0 = Math.min(...tys), nx = Math.max(...txs) - tx0 + 1, ny = Math.max(...tys) - ty0 + 1;
  const grid = new Array(nx * ny).fill(null);
  list.forEach(([x, y], i) => { grid[(y - ty0) * nx + (x - tx0)] = imgs[i].data; });
  const col = (n, coord) => {                       // pixel coordinate → [tile slot, offset] for both neighbours
    const p = Math.min(Math.max(coord, 0), n * W - 1), a = Math.floor(p), b = Math.min(a + 1, n * W - 1);
    return [Math.floor(a / W), a % W, Math.floor(b / W), b % W, p - a];
  };
  const cols = [], rows = [];
  for (let k = 0; k < n; k++) cols.push(col(nx, (lonToTileX(frame.toLatLon(x0 + (k + 0.5) * px, z0)[1], z) - tx0) * W - 0.5));
  for (let j = 0; j < n; j++) rows.push(col(ny, (latToTileY(frame.toLatLon(x0, z0 + (j + 0.5) * px)[0], z) - ty0) * W - 0.5));
  const out = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < n; j++) {
    const [ra, ya, rb, yb, v] = rows[j];
    for (let k = 0; k < n; k++) {
      const [ca, xa, cb, xb, u] = cols[k];
      const A = grid[ra * nx + ca], B = grid[ra * nx + cb], C = grid[rb * nx + ca], D = grid[rb * nx + cb];
      const ia = (ya * W + xa) * 4, ib = (ya * W + xb) * 4, ic = (yb * W + xa) * 4, id = (yb * W + xb) * 4, o = (j * n + k) * 4;
      for (let c = 0; c < 3; c++) {
        const top = (A ? A[ia + c] : 0) * (1 - u) + (B ? B[ib + c] : 0) * u, bot = (C ? C[ic + c] : 0) * (1 - u) + (D ? D[id + c] : 0) * u;
        out[o + c] = top * (1 - v) + bot * v;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

// n × n RGBA → (n/2) × (n/2), each pixel the mean of its 2 × 2
export function halve(rgba, n) {
  const m = n >> 1, out = new Uint8ClampedArray(m * m * 4);
  for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) {
    const a = (2 * j * n + 2 * k) * 4, o = (j * m + k) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (rgba[a + c] + rgba[a + 4 + c] + rgba[a + n * 4 + c] + rgba[a + n * 4 + 4 + c] + 2) >> 2;
    out[o + 3] = 255;
  }
  return out;
}

// Canopy model: logistic regression fitted on the Paris cell (EOX z14 sRGB bytes against Meta's 1 m canopy height
// ≥ 3 m, open ground only; tools/earth_trees_test.mjs). Over 3 × 3 pixels (12 m): brightness L (canopy is dark),
// g − r and g − b (green, which also keeps out blue-grey water and grey-green roofs), roughness (L's standard
// deviation) and L against its 36 m surroundings (a tree row is darker than the street around it). From OSM: the
// distance to the nearest building (yards and facades are rarely canopy; rises to ~27 m) and park / garden cover.
const MODEL = { bias: -0.716, L: -0.04582, gr: 0.051, gb: 0.0456, rel: -0.040, sd: 0.1128, db: 0.7222, db2: -0.05452, green: 0.458 };
const DB_CAP = 10;                            // pixels (40 m)

// distance in pixels (chamfer 1 / √2, capped) from every pixel to the nearest marked one
function distanceTo(mask) {
  const d = new Float32Array(NC * NC);
  for (let i = 0; i < NC * NC; i++) d[i] = mask[i] ? 0 : DB_CAP;
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    const i = j * NC + k; let v = d[i];
    if (k) v = Math.min(v, d[i - 1] + 1);
    if (j) { v = Math.min(v, d[i - NC] + 1); if (k) v = Math.min(v, d[i - NC - 1] + 1.414); if (k < NC - 1) v = Math.min(v, d[i - NC + 1] + 1.414); }
    d[i] = v;
  }
  for (let j = NC - 1; j >= 0; j--) for (let k = NC - 1; k >= 0; k--) {
    const i = j * NC + k; let v = d[i];
    if (k < NC - 1) v = Math.min(v, d[i + 1] + 1);
    if (j < NC - 1) { v = Math.min(v, d[i + NC] + 1); if (k < NC - 1) v = Math.min(v, d[i + NC + 1] + 1.414); if (k) v = Math.min(v, d[i + NC - 1] + 1.414); }
    d[i] = v;
  }
  return d;
}

// NC × NC canopy probability from the cell picture (box sums from integral images, so it stays a few ms), with the
// building footprints (NC × NC mask) and the COVER grid
export function canopyGrid(rgba, built, cover) {
  const db = distanceTo(built);
  const M = NC + 1, IL = new Float64Array(M * M), IL2 = new Float64Array(M * M), IGR = new Float64Array(M * M), IGB = new Float64Array(M * M);
  for (let j = 0; j < NC; j++) {
    let sL = 0, sL2 = 0, sGR = 0, sGB = 0;
    for (let k = 0; k < NC; k++) {
      const o = (j * NC + k) * 4, r = rgba[o], g = rgba[o + 1], b = rgba[o + 2], L = (r + g + b) / 3;
      sL += L; sL2 += L * L; sGR += g - r; sGB += g - b;
      const p = (j + 1) * M + k + 1;
      IL[p] = IL[p - M] + sL; IL2[p] = IL2[p - M] + sL2; IGR[p] = IGR[p - M] + sGR; IGB[p] = IGB[p - M] + sGB;
    }
  }
  const out = new Float32Array(NC * NC);
  const box = (A, a, b, c, d) => (A[b * M + d] - A[a * M + d] - A[b * M + c] + A[a * M + c]) / ((b - a) * (d - c));
  for (let j = 0; j < NC; j++) {
    const a1 = Math.max(0, j - 1), b1 = Math.min(NC, j + 2), a4 = Math.max(0, j - 4), b4 = Math.min(NC, j + 5);
    for (let k = 0; k < NC; k++) {
      const i = j * NC + k; if (cover[i] === COVER.bare) continue;      // buildings, pitches: never trees
      const c1 = Math.max(0, k - 1), d1 = Math.min(NC, k + 2), c4 = Math.max(0, k - 4), d4 = Math.min(NC, k + 5);
      const L = box(IL, a1, b1, c1, d1), sd = Math.sqrt(Math.max(0, box(IL2, a1, b1, c1, d1) - L * L));
      const z = MODEL.bias + MODEL.L * L + MODEL.gr * box(IGR, a1, b1, c1, d1) + MODEL.gb * box(IGB, a1, b1, c1, d1) +
        MODEL.rel * (L - box(IL, a4, b4, c4, d4)) + MODEL.sd * sd;
      const b = db[i];
      out[i] = 1 / (1 + Math.exp(-(z + MODEL.db * b + MODEL.db2 * b * b + (cover[i] === COVER.green ? MODEL.green : 0))));
    }
  }
  return out;
}

// Trunks for one cell → flat [x, z, height, broadleaf] records. cover: NC × NC COVER classes; canopy: canopyGrid or
// null (no imagery); free(x, z): the trunk spot is clear of roads, buildings and water. Canopy pixels are visited most
// tree-like first (one jittered spot each) and take a trunk when none stands within the cover's spacing, so trees go
// where the picture is surest. Over budget the spacing grows evenly: first from the expected count, then measured.
export function placeTrees({ x0, z0, cover, canopy, free, budget = MAX_TREES, rules = RULES }) {
  if (!(budget > 0)) return [];
  const gk0 = Math.round(x0 / CR), gj0 = Math.round(z0 / CR);
  const gapOf = c => (canopy || c === COVER.forest || c === COVER.wood ? rules[c].gap : BLIND_GAP);
  // candidates in priority order: counting sort on the probability (64 bins, raster order within a bin)
  const BINS = 64, bin = new Uint8Array(NC * NC), count = new Int32Array(BINS + 1);
  let expect = 0, maxGap = 0, n = 0;
  for (let i = 0; i < NC * NC; i++) {
    const c = cover[i], rule = rules[c]; if (!rule) continue;
    const gk = gk0 + i % NC, gj = gj0 + (i / NC | 0);
    if (canopy ? canopy[i] < rule.thr : !(BLIND[c] && hash(gk, gj, 7) < BLIND[c])) continue;
    const g = gapOf(c), p = canopy ? canopy[i] : hash(gk, gj, 8);
    bin[i] = 1 + Math.min(BINS - 1, Math.floor(p * BINS)); count[BINS - bin[i] + 1]++; n++;
    expect += 0.5 * CR * CR / (g * g); maxGap = Math.max(maxGap, g);
  }
  if (!n) return [];
  for (let b = 1; b <= BINS; b++) count[b] += count[b - 1];
  const order = new Int32Array(n);
  for (let i = 0; i < NC * NC; i++) if (bin[i]) order[count[BINS - bin[i]]++] = i;
  let scale = Math.max(1, Math.sqrt(expect / budget)), out = [], best = null;
  const xs = new Float32Array(n), zs = new Float32Array(n), next = new Int32Array(n);
  for (let pass = 0; pass < 4; pass++) {
    // spatial hash with cells as big as the widest spacing: neighbours are in the 3 × 3 around
    const G = maxGap * scale, ng = Math.ceil(CELL / G), head = new Int32Array(ng * ng).fill(-1);
    out = []; let m = 0;
    for (let o = 0; o < n && m <= budget * 1.5; o++) {
      const i = order[o], k = i % NC, j = i / NC | 0, c = cover[i], rule = rules[c], gk = gk0 + k, gj = gj0 + j;
      let u = 0.2 + 0.6 * hash(gk, gj, 1), v = 0.2 + 0.6 * hash(gk, gj, 2);
      if (canopy) {                                 // toward the likelier side of the pixel (canopy core)
        const p = (a, b) => canopy[Math.min(NC - 1, Math.max(0, j + b)) * NC + Math.min(NC - 1, Math.max(0, k + a))];
        const c = p(0, 0) + 1e-3, dx = (p(1, 0) - p(-1, 0)) / c, dz = (p(0, 1) - p(0, -1)) / c;
        u = Math.min(1.4, Math.max(-0.4, u + 0.5 * dx)); v = Math.min(1.4, Math.max(-0.4, v + 0.5 * dz));
      }
      const x = x0 + Math.min(NC - 0.01, Math.max(0.01, k + u)) * CR, z = z0 + Math.min(NC - 0.01, Math.max(0.01, j + v)) * CR;
      const gap = gapOf(c) * scale, hk = Math.min(ng - 1, Math.floor((x - x0) / G)), hj = Math.min(ng - 1, Math.floor((z - z0) / G));
      let near = false;
      for (let b = Math.max(0, hj - 1); b <= Math.min(ng - 1, hj + 1) && !near; b++) for (let a = Math.max(0, hk - 1); a <= Math.min(ng - 1, hk + 1) && !near; a++) {
        for (let t = head[b * ng + a]; t >= 0; t = next[t]) if ((xs[t] - x) ** 2 + (zs[t] - z) ** 2 < gap * gap) { near = true; break; }
      }
      if (near || !free(x, z)) continue;
      xs[m] = x; zs[m] = z; next[m] = head[hj * ng + hk]; head[hj * ng + hk] = m++;
      const [h0, h1] = rule.h;
      out.push(x, z, h0 + (h1 - h0) * hash(gk, gj, 5), hash(gk, gj, 4) < rule.broad ? 1 : 0);
    }
    if (m <= budget && (!best || m > best.length / 4)) best = out;
    if (m <= budget && (scale === 1 || m >= 0.9 * budget)) break;
    scale = Math.max(1, scale * Math.sqrt(m / budget) * (m > budget ? 1.03 : 1));
  }
  return best || out.slice(0, budget * 4);
}

// Canopy from a sharp aerial photo (USGS, ~1.7 m, composed at 2 m: 2NC × 2NC RGBA). Individual crowns show, so the
// test is per 4 m pixel: green (excess green 2g − r − b of its 2 × 2, above the cell's grey cast, taken as the 20th
// percentile, at most CAST: these photos are greenish all over) AND textured (L's standard deviation over the 4 × 4
// around it, 8 m: crowns and their shadows are rough, lawns and pitches smooth, roofs and building shadows flat). In
// OSM woods any green will do (dark conifer stands are barely greener than the cast). Not calibrated against canopy
// truth (no US fixture): set by eye on downtown Portland (street trees, park blocks, waterfront), and
// tools/earth_us_test.mjs keeps its tree share sane.
export const SHARP = { green: 24, kGreen: 0.3, rough: 9, kRough: 0.8, cast: 16 };
export function canopyGridSharp(fine, built, cover, p = SHARP) {
  const F = 2 * NC, exg = new Float32Array(NC * NC), hist = new Int32Array(512);
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    const a = (2 * j * F + 2 * k) * 4;
    let e = 0; for (const o of [a, a + 4, a + F * 4, a + F * 4 + 4]) e += 2 * fine[o + 1] - fine[o] - fine[o + 2];
    exg[j * NC + k] = e / 4; hist[Math.max(0, Math.min(511, Math.round(e / 4) + 256))]++;
  }
  let cast = 0;
  for (let b = 0, c = 0; b < 512; b++) { c += hist[b]; if (c >= 0.2 * NC * NC) { cast = Math.max(-10, Math.min(p.cast, b - 256)); break; } }
  const out = new Float32Array(NC * NC), sig = x => 1 / (1 + Math.exp(-x));
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    const i = j * NC + k; if (cover[i] === COVER.bare || built[i]) continue;
    let s = 0, s2 = 0, c = 0;
    for (let y = Math.max(0, 2 * j - 1); y <= Math.min(F - 1, 2 * j + 2); y++) for (let x = Math.max(0, 2 * k - 1); x <= Math.min(F - 1, 2 * k + 2); x++) {
      const o = (y * F + x) * 4, L = (fine[o] + fine[o + 1] + fine[o + 2]) / 3; s += L; s2 += L * L; c++;
    }
    const sd = Math.sqrt(Math.max(0, s2 / c - (s / c) ** 2));
    const need = cover[i] === COVER.forest || cover[i] === COVER.wood ? 0 : p.green;
    out[i] = sig(p.kGreen * (exg[i] - cast - need)) * sig(p.kRough * (sd - p.rough));
  }
  out.cast = cast;
  return out;
}
