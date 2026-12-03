// Earth map data (no DOM: also runs in earthmapworker.js): web-mercator maths, the map's style table and
// packTile(), which turns an OpenFreeMap vector tile (OpenMapTiles schema) into a few flat typed arrays per style —
// cheap to send from the worker and to turn into Path2D objects — plus its place labels.
import { decodeVectorTile } from '../vendor/mvt.js';

export const TILE = 512;                 // CSS px per tile at an integer zoom (the OpenMapTiles zoom convention)
export const DATA_MAX_Z = 14;            // OpenFreeMap's deepest vector tiles
export const MAX_LAT = 85.0511287798;
const DEG = Math.PI / 180;

// (lat, lon) ↔ (mx, my): the world as a unit square, x east from -180°, y south from MAX_LAT
export const lonToMx = lon => (lon + 180) / 360;
export function latToMy(lat) {
  const s = Math.sin(Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * DEG);
  return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}
export const mxToLon = mx => mx * 360 - 180;
export const myToLat = my => Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) / DEG;
// metres per CSS px at a latitude and (fractional) zoom
export const metresPerPx = (lat, zoom) => 40075016.686 * Math.cos(lat * DEG) / (TILE * 2 ** zoom);
export const zoomForSpan = (lat, metres, px) => Math.log2(40075016.686 * Math.cos(lat * DEG) * px / (TILE * metres));

// The look follows the Yamhill map (minimap.js / mapdetail.js / build_minimap.py): muted green land, its water blue,
// warm yellow major roads and off-white streets with grey casings, the same building colours, white labels with a
// dark halo. z: view zoom from which a style shows. w: [zoom, CSS px] width stops for lines.
export const COLORS = { land: '#6f7e5b', outside: '#141816' };
export const STYLES = [
  { layer: 'landcover', match: p => p.class === 'wood', fill: '#5f7450', z: 0 },
  { layer: 'landcover', match: p => p.class === 'grass' || p.class === 'wetland', fill: '#768a5f', z: 6 },
  { layer: 'landcover', match: p => p.class === 'ice', fill: '#dfe6e2', z: 0 },
  { layer: 'landcover', match: p => p.class === 'sand' || p.class === 'rock', fill: '#a49d7f', z: 4 },
  { layer: 'landuse', match: p => /^(residential|suburb|neighbourhood|commercial|retail|industrial)$/.test(p.class), fill: '#7d8170', z: 9 },
  { layer: 'park', match: () => true, fill: '#7a9862', z: 7 },
  { layer: 'water', match: () => true, fill: '#5696cd', z: 0 },
  { layer: 'waterway', match: p => p.class === 'river' || p.class === 'canal', line: '#5696cd', z: 8, w: [[8, .6], [12, 1.6], [14, 3]] },
  { layer: 'waterway', match: p => p.class === 'stream', line: '#5696cd', z: 13, w: [[13, .6], [14, 1]] },
  { layer: 'building', match: () => true, fill: '#d2cabe', stroke: '#a99f91', z: 13.5 },
  { layer: 'boundary', match: p => p.admin_level >= 3 && p.admin_level <= 4 && !p.maritime, line: '#f2f5e980', dash: [3, 3], z: 3, w: [[3, .6], [10, 1.2]] },
  { layer: 'boundary', match: p => p.admin_level <= 2 && !p.maritime, line: '#f2f5e9c0', z: 0, w: [[0, .7], [8, 1.6]] },
  { layer: 'transportation', match: p => p.class === 'rail', line: '#a8a99e', dash: [3, 3], z: 10, w: [[10, .6], [14, 1.4]] },
  { layer: 'transportation', match: p => p.class === 'path' || p.class === 'track', line: '#f0ead2', dash: [3, 2], z: 14, w: [[14, 1]] },
  { layer: 'transportation', match: p => p.class === 'service', line: '#fcfcf3', z: 13, w: [[13, .6], [15, 2.2]] },
  { layer: 'transportation', match: p => p.class === 'minor', line: '#fcfcf3', casing: '#b0b5a9', z: 12, w: [[12, .8], [14, 3], [15, 5]] },
  { layer: 'transportation', match: p => p.class === 'tertiary', line: '#fcfcf3', casing: '#b0b5a9', z: 10, w: [[10, .6], [12, 1.6], [14, 3.5], [15, 6]] },
  { layer: 'transportation', match: p => p.class === 'secondary', line: '#fcfcf3', casing: '#b0b5a9', z: 8, w: [[8, .5], [12, 2], [14, 4], [15, 7]] },
  { layer: 'transportation', match: p => p.class === 'primary', line: '#ffe9a3', casing: '#c1aa6a', z: 6, w: [[6, .6], [10, 1.8], [14, 5], [15, 8]] },
  { layer: 'transportation', match: p => p.class === 'motorway' || p.class === 'trunk', line: '#ffd88a', casing: '#c1aa6a', z: 5, w: [[5, .7], [10, 2.2], [14, 6], [15, 9]] },
];
export const LAYERS = new Set([...STYLES.map(s => s.layer), 'place']);
const BY_LAYER = {};
STYLES.forEach((s, i) => { s.id = i; (BY_LAYER[s.layer] ||= []).push(s); });

// line width (CSS px) of a style at a view zoom: linear between stops, flat outside them
export function lineWidth(style, zoom) {
  const w = style.w; if (!w) return 1;
  if (zoom <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) if (zoom <= w[i][0]) {
    const [z0, a] = w[i - 1], [z1, b] = w[i];
    return a + (b - a) * (zoom - z0) / (z1 - z0);
  }
  return w[w.length - 1][1];
}

// place labels: which classes show from / until which view zoom, their order of importance and their type size
export const PLACE = {
  continent: { order: 0, from: 0, until: 2.5, px: 13 },
  country: { order: 1, from: 1, until: 7, px: 12 },
  state: { order: 2, from: 4, until: 9, px: 11 },
  city: { order: 3, from: 2, until: 99, px: 13, dot: true },
  town: { order: 4, from: 7, until: 99, px: 12, dot: true },
  village: { order: 5, from: 10, until: 99, px: 11, dot: true },
  suburb: { order: 6, from: 12, until: 99, px: 11 },
  quarter: { order: 7, from: 12.5, until: 99, px: 10 },
  neighbourhood: { order: 7, from: 13, until: 99, px: 10 },
  hamlet: { order: 8, from: 13, until: 99, px: 10, dot: true },
  locality: { order: 9, from: 13.5, until: 99, px: 10 },
};
const placeName = p => p['name:en'] || p.name_en || p.name || p['name:latin'] || p.name_int || '';

// One decoded tile → { z, x, y, extent, groups: [{ style, pts: Int16Array (x, y pairs), starts: Uint32Array }],
// labels: [{ name, cls, order, rank, lat, lon }] }. starts[i] = first point of ring/line i; the last entry = point count.
export function packTile(bytes, z, x, y) {
  const layers = decodeVectorTile(bytes, LAYERS), lists = new Map();
  let extent = 4096;
  for (const name in layers) {
    const layer = layers[name]; extent = layer.extent || extent;
    if (name === 'place') continue;
    const styles = BY_LAYER[name]; if (!styles) continue;
    for (const f of layer.features) {
      if (f.type === 1) continue;
      const style = styles.find(s => s.match(f.props));
      if (!style || (style.fill && f.type !== 3)) continue;
      const key = style.layer === 'boundary' && f.props.disputed ? style.id + .5 : style.id;   // disputed: drawn dashed
      let list = lists.get(key); if (!list) lists.set(key, list = { style: style.id, dashed: key !== style.id, rings: [], n: 0 });
      for (const ring of f.rings) if (ring.length > 1) { list.rings.push(ring); list.n += ring.length; }
    }
  }
  const groups = [], transfer = [];
  for (const list of [...lists.values()].sort((a, b) => a.style - b.style)) {
    const pts = new Int16Array(list.n * 2), starts = new Uint32Array(list.rings.length + 1);
    let k = 0;
    list.rings.forEach((ring, i) => {
      starts[i] = k / 2;
      for (const [px, py] of ring) { pts[k++] = Math.max(-32768, Math.min(32767, px)); pts[k++] = Math.max(-32768, Math.min(32767, py)); }
    });
    starts[list.rings.length] = k / 2;
    groups.push({ style: list.style, dashed: list.dashed, pts, starts }); transfer.push(pts.buffer, starts.buffer);
  }
  const labels = [], n = 2 ** z;
  for (const f of layers.place?.features || []) {
    const cls = PLACE[f.props.class], name = placeName(f.props), p = f.rings[0]?.[0];
    if (!cls || !name || !p || p[0] < 0 || p[1] < 0 || p[0] >= extent || p[1] >= extent) continue;
    labels.push({ name, cls: f.props.class, order: cls.order, rank: +f.props.rank || 99,
      lat: myToLat((y + p[1] / extent) / n), lon: mxToLon((x + p[0] / extent) / n) });
  }
  labels.sort((a, b) => a.order - b.order || a.rank - b.rank);
  return { tile: { z, x, y, extent, groups, labels }, transfer };
}

// fetch + decode + pack one tile; resolves null on a failed request, rejects with AbortError when cancelled
export async function loadTile(fetchImpl, url, z, x, y, signal) {
  const res = await fetchImpl(url, signal ? { signal } : undefined);
  if (!res || !res.ok) return { tile: null, status: res?.status ?? 0, transfer: [] };
  const buf = await res.arrayBuffer();
  if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
  return packTile(new Uint8Array(buf), z, x, y);
}
