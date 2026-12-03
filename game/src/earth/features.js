// OpenMapTiles vector-tile features → local-metre roads, buildings, water and woods (pure; worker + tests).
// Every feature is clipped exactly to its own tile, so a road or footprint split over tiles is drawn once.
import { tileXToLon, tileYToLat } from './geo.js';

export const VECTOR_Z = 14;
export const LAYERS = new Set(['transportation', 'building', 'water', 'landcover']);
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

export function roadStyle(p) {
  const r = ROADS[p.class]; if (!r || p.brunnel === 'tunnel' || p.indoor) return null;
  if (p.class === 'path' && SKIP_PATHS.has(p.subclass)) return null;
  let [w, cls] = r;
  if (p.ramp === 1 && w > 8) w = 8;
  if (p.surface === 'unpaved' && cls === ASPHALT && w <= 6) cls = GRAVEL;
  if (p.surface === 'paved' && cls === GRAVEL) cls = ASPHALT;
  return { w, cls };
}

// Liang–Barsky: segment a→b clipped to [0, E]², or null
function clipSeg(a, b, E) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, E - a[0]], [-dy, a[1]], [dy, E - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy], t1 < 1];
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
// a road's graded height profile: raw ground under the centre line, box-smoothed (3 passes ≈ ±36 m) so the
// road never follows small DEM bumps, then never more than 1.5 m off the ground it crosses
export function roadProfile(pts, sample) {
  const n = pts.length, raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = sample(pts[i][0], pts[i][1]);
  let y = Float32Array.from(raw);
  const R = 3;
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0, c = 0;
      for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) { sum += y[k]; c++; }
      next[i] = sum / c;
    }
    y = next;
  }
  for (let i = 0; i < n; i++) y[i] = Math.min(raw[i] + 1.5, Math.max(raw[i] - 1.5, y[i]));
  return y;
}

// One decoded vector tile (tx, ty at zoom VECTOR_Z) → local features. sample(x, z) = raw ground height there.
export function processVectorTile(layers, tx, ty, frame, sample) {
  const out = { roads: [], buildings: [], water: [], woods: [] };
  const toLocal = (E) => ([u, v]) => frame.toLocal(tileYToLat(ty + v / E, VECTOR_Z), tileXToLon(tx + u / E, VECTOR_Z));
  const T = layers.transportation;
  if (T) {
    const loc = toLocal(T.extent);
    T.features.forEach((f, fi) => {
      if (f.type !== 2) return;
      const st = roadStyle(f.props); if (!st) return;
      for (const line of f.rings) for (const piece of clipLine(line, T.extent)) {
        const r = resample(piece.map(loc));
        if (r.pts.length < 2) continue;
        out.roads.push({ ...st, pts: r.pts, y: roadProfile(r.pts, sample), key: `${tx}/${ty}/${fi}` });
      }
    });
  }
  const B = layers.building;
  if (B) {
    const loc = toLocal(B.extent);
    for (const f of B.features) {
      if (f.type !== 3 || f.props.hide_3d || (f.props.render_min_height || 0) >= 2) continue;
      const h = f.props.render_height > 0 ? f.props.render_height : 4 * Math.max(1, f.props.levels || 1);
      for (const ring of f.rings) {
        if (signedArea(ring) <= 0) continue;         // holes and degenerate rings
        const c = clipRing(ring, B.extent); if (!c) continue;
        const pts = c.map(loc);
        if (Math.abs(signedArea(pts)) < 4) continue;
        out.buildings.push({ pts, h: Math.min(h, 400) });
      }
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
  return out;
}
