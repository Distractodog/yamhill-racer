// Terrarium elevation tiles (Mapzen / AWS Open Data): height_m = R * 256 + G + B / 256 - 32768.
// Pure: the worker and Node tests use it. Pixels must be decoded with no colour management or premultiplying.
import { lonToTileX, latToTileY } from './geo.js';

export const TERRAIN_Z = 14;

export function decodeTerrarium(rgba, width = 256, height = 256) {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
  return out;
}

// sample(x, z) = bilinear height at a local point from the loaded zoom-z tiles. tiles: Map 'tx/ty' → {w, h, data}
// (data = decoded heights) or null when that tile failed: missing pixels are left out of the blend, and a point
// with no data at all gets `fallback` (the mean of what did load, else 0), so a lost tile is flat, never a hole.
export function makeHeightSampler(frame, tiles, z = TERRAIN_Z) {
  let sum = 0, n = 0;
  for (const t of tiles.values()) if (t) for (let i = 0; i < t.data.length; i += 97) { sum += t.data[i]; n++; }
  const fallback = n ? sum / n : 0;
  let lastKey = '', last = null;
  function pixel(px, py) {
    const tx = Math.floor(px / 256), ty = Math.floor(py / 256), k = `${tx}/${ty}`;
    if (k !== lastKey) { lastKey = k; last = tiles.get(k) || null; }
    if (!last) return NaN;
    const s = last.w / 256;
    const ix = Math.min(last.w - 1, Math.floor((px - tx * 256) * s)), iy = Math.min(last.h - 1, Math.floor((py - ty * 256) * s));
    return last.data[iy * last.w + ix];
  }
  function sample(x, zz) {
    const [lat, lon] = frame.toLatLon(x, zz);
    // pixel centres sit at +0.5
    const fx = lonToTileX(lon, z) * 256 - 0.5, fy = latToTileY(lat, z) * 256 - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    let h = 0, w = 0;
    const add = (val, wt) => { if (wt > 0 && Number.isFinite(val)) { h += val * wt; w += wt; } };
    add(pixel(ix, iy), (1 - u) * (1 - v)); add(pixel(ix + 1, iy), u * (1 - v));
    add(pixel(ix, iy + 1), (1 - u) * v); add(pixel(ix + 1, iy + 1), u * v);
    return w > 1e-6 ? h / w : fallback;
  }
  return { sample, fallback };
}
