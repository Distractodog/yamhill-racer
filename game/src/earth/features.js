// OpenMapTiles vector-tile features → local-metre roads, buildings, water, woods and tree cover (pure; worker + tests).
// Every feature is clipped exactly to its own tile, so a road or footprint split over tiles is drawn once.
import { tileXToLon, tileYToLat } from './geo.js';
import { parseColour, seedOf } from './buildings.js';

export const VECTOR_Z = 14;
export const LAYERS = new Set(['aeroway', 'transportation', 'building', 'water', 'landcover', 'landuse', 'poi']);
// OpenMapTiles poi classes that put a shopfront on the building they stand in
const SHOP_POI = new Set(['shop', 'grocery', 'fast_food', 'clothing_store', 'bar', 'restaurant', 'cafe', 'bakery', 'beer',
  'alcohol_shop', 'bank', 'pharmacy', 'hairdresser', 'jewelry', 'books', 'mobile_phone', 'optician', 'florist', 'furniture',
  'hardware', 'electronics', 'gift', 'ice_cream', 'laundry', 'office', 'cinema', 'shoe', 'butcher', 'deli', 'music']);
const GREEN = new Set(['park', 'garden', 'scrub', 'shrubbery', 'allotments', 'village_green', 'recreation_ground']);
const BARE = new Set(['pitch', 'stadium', 'track']);
// data.js PATH_KINDS surface codes: 2 dirt trail, 3 asphalt, 4 gravel
export const ASPHALT = 3, GRAVEL = 4, TRAIL = 2;
// width (m) and surface per OpenMapTiles transportation class; lift orders overlapping strips (bigger on top)
const ROADS = {
  motorway: [14, ASPHALT], trunk: [14, ASPHALT], primary: [10, ASPHALT], secondary: [8, ASPHALT],
  tertiary: [8, ASPHALT], minor: [6, ASPHALT], residential: [6, ASPHALT], service: [6, ASPHALT],
  raceway: [10, ASPHALT], busway: [6, ASPHALT], track: [6, GRAVEL], path: [6, TRAIL],
};
const SKIP_PATHS = new Set(['footway', 'steps', 'corridor', 'platform', 'elevator', 'pedestrian']);
export const SAMPLE = 4;                              // road centre lines resampled every 4 m

// tunnels are dropped (Stage 1); bridges keep their own deck heights (bridge: true)
export function roadStyle(p) {
  const r = ROADS[p.class]; if (!r || p.brunnel === 'tunnel' || p.indoor) return null;
  if (p.class === 'path' && SKIP_PATHS.has(p.subclass)) return null;
  let [w, cls] = r;
  if (p.ramp === 1 && w > 8) w = 8;
  if (p.surface === 'unpaved' && cls === ASPHALT && w <= 6) cls = GRAVEL;
  if (p.surface === 'paved' && cls === GRAVEL) cls = ASPHALT;
  return p.brunnel === 'bridge' ? { w, cls, bridge: true } : { w, cls };
}

// Liang–Barsky: segment a→b clipped to [0, E]², or null (extra coordinates past x, z are interpolated too)
function clipSeg(a, b, E) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, E - a[0]], [-dy, a[1]], [dy, E - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  const at = t => a.map((v, k) => v + (b[k] - v) * t);
  return [at(t0), at(t1), t1 < 1];
}
export function clipLine(pts, E) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const c = clipSeg(pts[i - 1], pts[i], E);
    if (!c) { cur = null; continue; }
    if (!cur) { cur = [c[0]]; out.push(cur); }
    cur.push(c[1]);
    if (c[2]) cur = null;
  }
  return out.filter(l => l.length > 1);
}
// Sutherland–Hodgman against the four tile edges (keeps orientation)
export function clipRing(ring, E) {
  let pts = ring;
  const edges = [[p => p[0] >= 0, (a, b) => -a[0] / (b[0] - a[0])], [p => p[0] <= E, (a, b) => (E - a[0]) / (b[0] - a[0])],
    [p => p[1] >= 0, (a, b) => -a[1] / (b[1] - a[1])], [p => p[1] <= E, (a, b) => (E - a[1]) / (b[1] - a[1])]];
  for (const [inside, t] of edges) {
    if (!pts.length) break;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], ia = inside(a), ib = inside(b);
      if (ib) { if (!ia) { const k = t(a, b); out.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); } out.push(b); }
      else if (ia) { const k = t(a, b); out.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); }
    }
    pts = out;
  }
  return pts.length >= 3 ? pts : null;
}
export function signedArea(r) {
  let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

// resample a polyline every ≤ step m → { pts, s } (s = distance along)
export function resample(pts, step = SAMPLE) {
  const out = [pts[0]], s = [0]; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) { out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); s.push(acc + L * k / n); }
    acc += L;
  }
  return { pts: out, s };
}
// Road bed height at a point: the raw ground smoothed over ±56 m (so roads never follow DEM bumps, and the bed is
// smooth enough for 8 m ground triangles to carry a road strip flush). A function of position only, so every road,
// piece and tile that meets at a junction or a tile seam agrees on the height there exactly (no steps).
const RING = [0, 1, 2, 3, 4, 5].map(k => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)]);
const RINGS = [[14, 1], [28, 0.9], [42, 0.7], [56, 0.4]];
export function bedHeight(sample, x, z) {
  let sum = sample(x, z), w = 1;
  for (const [r, wt] of RINGS) for (const [c, s] of RING) { sum += sample(x + r * c, z + r * s) * wt; w += wt; }
  return sum / w;
}
export function roadProfile(pts, sample) {
  const y = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) y[i] = bedHeight(sample, pts[i][0], pts[i][1]);
  return y;
}
// A bridge deck: straight between the bed heights at its two ends (an end clipped off by the tile buffer takes the
// other end's height), never below the bed it crosses. full = the whole resampled line, pts = a piece of it.
export function deckProfile(full, endsReal, pts, sample) {
  const n = full.pts.length, L = full.s[n - 1] || 1;
  let ya = endsReal[0] ? bedHeight(sample, ...full.pts[0]) : NaN, yb = endsReal[1] ? bedHeight(sample, ...full.pts[n - 1]) : NaN;
  if (ya !== ya) ya = yb; if (yb !== yb) yb = ya;
  if (ya !== ya) { ya = -Infinity; for (const [x, z] of full.pts) ya = Math.max(ya, bedHeight(sample, x, z)); yb = ya; }
  const y = new Float32Array(pts.length);
  pts.forEach(([x, z], i) => {
    let best = Infinity, s = 0;
    for (let k = 0; k < n; k++) { const d = (full.pts[k][0] - x) ** 2 + (full.pts[k][1] - z) ** 2; if (d < best) { best = d; s = full.s[k]; } }
    y[i] = Math.max(ya + (yb - ya) * s / L, bedHeight(sample, x, z));
  });
  return y;
}

// Where a building stands, for its look (buildings.js): ring (tile units of `extent`) → { use: the class of the
// smallest landuse polygon round its centre ('' if none), shop: a shop / café / office point inside it, worship }.
function buildingContext(layers, extent) {
  const uses = [], pois = [], G = 16, grid = new Map();
  const L = layers.landuse;
  if (L) for (const f of L.features) {
    if (f.type !== 3 || !f.props.class) continue;
    const k = extent / L.extent, rings = f.rings.map(r => r.map(([u, v]) => [u * k, v * k]));
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [u, v] of rings[0] || []) { bb[0] = Math.min(bb[0], u); bb[1] = Math.min(bb[1], v); bb[2] = Math.max(bb[2], u); bb[3] = Math.max(bb[3], v); }
    uses.push({ cls: f.props.class, rings, bb, area: Math.abs(signedArea(rings[0] || [])) });
  }
  const P = layers.poi;
  if (P) for (const f of P.features) {
    const shop = SHOP_POI.has(f.props.class), worship = f.props.class === 'place_of_worship';
    if (f.type !== 1 || !(shop || worship)) continue;
    const k = extent / P.extent;
    for (const [u, v] of f.rings.flat()) {
      const key = Math.floor(u * k * G / extent) * 1024 + Math.floor(v * k * G / extent);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push([u * k, v * k, shop, worship]); pois.push(1);
    }
  }
  const inside = (rings, u, v) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > v) !== (r[j][1] > v) && u < (r[j][0] - r[i][0]) * (v - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    }
    return c;
  };
  return ring => {
    let cu = 0, cv = 0, u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const [u, v] of ring) { cu += u; cv += v; u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); }
    cu /= ring.length; cv /= ring.length;
    let use = '', best = Infinity, shop = false, worship = false;
    for (const l of uses) {
      if (l.area < best && cu >= l.bb[0] && cu <= l.bb[2] && cv >= l.bb[1] && cv <= l.bb[3] && inside(l.rings, cu, cv)) { use = l.cls; best = l.area; }
    }
    if (pois.length) {
      for (let gu = Math.floor(u0 * G / extent); gu <= Math.floor(u1 * G / extent); gu++) {
        for (let gv = Math.floor(v0 * G / extent); gv <= Math.floor(v1 * G / extent); gv++) {
          for (const p of grid.get(gu * 1024 + gv) || []) if (inside([ring], p[0], p[1])) { shop ||= p[2]; worship ||= p[3]; }
        }
      }
    }
    return { use, shop, worship };
  };
}

// One decoded vector tile (tx, ty at zoom VECTOR_Z) → local features. sample(x, z) = raw ground height there.
export function processVectorTile(layers, tx, ty, frame, sample) {
  const out = { roads: [], buildings: [], water: [], woods: [], green: [], bare: [] };
  const toLocal = (E) => ([u, v]) => frame.toLocal(tileYToLat(ty + v / E, VECTOR_Z), tileXToLon(tx + u / E, VECTOR_Z));
  const T = layers.transportation;
  if (T) {
    const loc = toLocal(T.extent);
    T.features.forEach((f, fi) => {
      if (f.type !== 2) return;
      const st = roadStyle(f.props); if (!st) return;
      const E = T.extent, inside = p => p[0] >= 0 && p[0] <= E && p[1] >= 0 && p[1] <= E;
      for (const line of f.rings) {
        const full = st.bridge && line.length > 1 ? resample(line.map(loc)) : null;
        for (const piece of clipLine(line, E)) {
          const r = resample(piece.map(loc));
          if (r.pts.length < 2) continue;
          const y = full ? deckProfile(full, [inside(line[0]), inside(line[line.length - 1])], r.pts, sample) : roadProfile(r.pts, sample);
          out.roads.push({ ...st, pts: r.pts, y, key: `${tx}/${ty}/${fi}` });
        }
      }
    });
  }
  const A = layers.aeroway;
  if (A) for (const f of A.features) {
    if (f.type !== 2 || f.props.class !== 'runway') continue;
    for (const line of f.rings) for (const piece of clipLine(line,A.extent)) {
      const {pts} = resample(piece.map(toLocal(A.extent)));
      if (pts.length > 1) out.roads.push({ runway:true, cls:ASPHALT, w:36, pts, y:roadProfile(pts,sample), key:'runway/'+f.id });
    }
  }
  const B = layers.building;
  if (B) {
    const loc = toLocal(B.extent), ctx = buildingContext(layers, B.extent);
    for (const f of B.features) {
      if (f.type !== 3 || f.props.hide_3d) continue;
      const h = Math.min(400, f.props.render_height > 0 ? f.props.render_height : 4 * Math.max(1, f.props.levels || 1));
      const minH = f.props.render_min_height > 0 ? f.props.render_min_height : 0;
      if (minH >= h - 0.5) continue;
      const colour = parseColour(f.props.colour);
      f.rings.forEach((ring, ri) => {
        if (signedArea(ring) <= 0) return;           // holes and degenerate rings
        const c = clipRing(ring, B.extent); if (!c) return;
        const pts = c.map(loc);
        if (Math.abs(signedArea(pts)) < 4) return;
        // the seed follows the OSM id, so a building cut by a tile edge keeps its colour on both sides
        const seed = seedOf(f.id || (tx * B.extent + ring[0][0]) * 7919 + ty * B.extent + ring[0][1], ri);
        out.buildings.push({ pts, h, minH, colour, seed, ...ctx(c) });
      });
    }
  }
  const polys = (layer, keep, push) => {
    if (!layer) return;
    const loc = toLocal(layer.extent);
    for (const f of layer.features) {
      if (f.type !== 3 || !keep(f.props)) continue;
      const rings = f.rings.map(r => clipRing(r, layer.extent)).filter(Boolean).map(r => r.map(loc));
      if (rings.length) push(f.props, rings);
    }
  };
  polys(layers.water, p => p.class !== 'swimming_pool' && p.brunnel !== 'tunnel', (p, rings) => {
    // a lake's level: the lowest ground on its shore here (DEMs are hydro-flattened); the sea is 0
    let level = Infinity;
    if (p.class === 'ocean') level = 0;
    else for (const r of rings) for (const [x, z] of r) level = Math.min(level, sample(x, z));
    out.water.push({ rings, level: Number.isFinite(level) ? level : 0 });
  });
  polys(layers.landcover, p => p.class === 'wood' || p.class === 'forest', (p, rings) => out.woods.push({ rings, broad: p.subclass === 'forest' ? 0 : 1 }));
  // tree likelihood for canopy.js: parks, gardens and scrub raise it, sports grounds clear it
  polys(layers.landcover, p => GREEN.has(p.subclass), (p, rings) => out.green.push({ rings }));
  polys(layers.landuse, p => p.class === 'cemetery', (p, rings) => out.green.push({ rings }));
  polys(layers.landuse, p => BARE.has(p.class), (p, rings) => out.bare.push({ rings }));
  return out;
}
