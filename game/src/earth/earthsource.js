// Free worldwide data for one generated area: fetch, decode, cache, then build cells (cellbuild.js).
// No three.js/DOM: runs in the module worker (earthworker.js) or, as a fallback and in Node tests, on the caller's
// thread. Every failure degrades (a missing elevation tile is flat, missing features are just absent, missing
// imagery leaves the vertex colours); nothing here throws for a network problem.
// Inside the United States (usgs.js) a cell uses USGS aerial photos and 3DEP heights instead of EOX and Terrarium and
// can be built fine (4 m heights, a 2 m ground picture) for the 3 × 3 around the player; a USGS failure falls back to
// the worldwide source for that tile (heights) or cell (picture).
import { CELL, cellOrigin, tilesForRect, wrapTileX, R_EARTH } from './geo.js';
import { decodeTerrarium, makeHeightSampler, TERRAIN_Z } from './terrarium.js';
import { decodeVectorTile } from '../vendor/mvt.js';
import { LAYERS, VECTOR_Z, processVectorTile } from './features.js';
import { buildCell, cpuMs, S, FINE_S } from './cellbuild.js';
import { NC, composeImagery, halve } from './canopy.js';
import { USGS, USGS_Z, USGS_CREDITS, inUS, demUrl, decodeTiff, isNoData } from './usgs.js';

export const URLS = {
  terrain: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  tilejson: 'https://tiles.openfreemap.org/planet',
  imagery: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
};
export const IMAGERY_Z = 14, TEXTURE = NC, FINE_TEXTURE = 2 * NC;     // ground pictures: 4 m; fine 2 m (USGS ≈ 1.7 m)
export const CREDITS = 'Imagery: Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified ' +
  'Copernicus Sentinel data 2016) · Map data © OpenStreetMap contributors, OpenFreeMap · Terrain: Mapzen/AWS Open Data';
export { USGS, USGS_CREDITS, inUS };
const MARGIN = 4 * S + 40;                     // the padded grid plus room for roads that grade it
const CACHE = 160, DEM_CACHE = 40;             // tiles per source (a 3DEP tile is up to 1 MB of floats)
const DEM_MAX = 1024;

const url = (t, z, x, y) => t.replace('{z}', z).replace('{x}', wrapTileX(x, z)).replace('{y}', y);

// 'us' when the cell's centre is in USGS coverage (region 'auto'), else 'world'
export function cellRegion(frame, ci, cj, region = 'auto') {
  if (region !== 'auto') return region;
  const [x0, z0] = cellOrigin(ci, cj), [lat, lon] = frame.toLatLon(x0 + CELL / 2, z0 + CELL / 2);
  return inUS(lat, lon) ? 'us' : 'world';
}
// the credits line for an area: the providers of its playable square (centre and corners)
export function areaCredits(frame, region = 'auto', reach = 10 * CELL) {
  const us = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => {
    if (region !== 'auto') return region === 'us';
    const [lat, lon] = frame.toLatLon(a * reach, b * reach); return inUS(lat, lon);
  });
  return us.every(Boolean) ? USGS_CREDITS : us.some(Boolean) ? `${USGS_CREDITS} · ${CREDITS}` : CREDITS;
}
// 3DEP pixels per zoom-14 tile edge: ground pixels of at most FINE_S m at the area's latitude (448 at 45° N)
export const demPixels = lat0 => Math.min(DEM_MAX, Math.max(256,
  Math.ceil(2 * Math.PI * R_EARTH * Math.cos(lat0 * Math.PI / 180) / 2 ** TERRAIN_Z / FINE_S / 32) * 32));

// a height tile → px × px, bilinear (a Terrarium tile standing in for, or filling, a 3DEP one)
function resample(t, px) {
  if (t.w === px) return t;
  const out = new Float32Array(px * px), r = t.w / px, d = t.data, W = t.w;
  for (let j = 0; j < px; j++) {
    const fy = Math.min(W - 1, Math.max(0, (j + 0.5) * r - 0.5)), y0 = Math.floor(fy), y1 = Math.min(W - 1, y0 + 1), v = fy - y0;
    for (let i = 0; i < px; i++) {
      const fx = Math.min(W - 1, Math.max(0, (i + 0.5) * r - 0.5)), x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), u = fx - x0;
      out[j * px + i] = (d[y0 * W + x0] * (1 - u) + d[y0 * W + x1] * u) * (1 - v) + (d[y1 * W + x0] * (1 - u) + d[y1 * W + x1] * u) * v;
    }
  }
  return { w: px, h: px, data: out };
}

// Browser image decode with no colour management, so Terrarium bytes arrive exactly as stored.
export async function browserDecode(bytes) {
  const bmp = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0); bmp.close?.();
  return { width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
}
async function gunzipIfNeeded(buf) {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b || typeof DecompressionStream === 'undefined') return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// region: 'auto' (USGS inside the United States), 'world' or 'us' (tests)
export function createEarthSource({ frame, fetchImpl, decodeImage = browserDecode, imagery = true, region = 'auto', concurrency = 10, log = () => {} }) {
  // concurrency-limited GET → ArrayBuffer (null on any failure)
  let active = 0; const waiting = [];
  async function get(u) {
    if (active >= concurrency) await new Promise(r => waiting.push(r));
    active++;
    try {
      const res = await fetchImpl(u);
      if (!res || !res.ok) { log(`earth: ${res?.status} ${u}`); return null; }
      return await res.arrayBuffer();
    } catch (e) { log(`earth: ${e?.message || e} ${u}`); return null; }
    finally { active--; waiting.shift()?.(); }
  }
  const caches = { terrain: new Map(), dem: new Map(), vector: new Map(), features: new Map() };
  function cached(map, key, make) {
    let v = map.get(key);
    if (v) { map.delete(key); map.set(key, v); return v; }
    map.set(key, v = make());
    if (map.size > (map === caches.dem ? DEM_CACHE : CACHE)) map.delete(map.keys().next().value);
    return v;
  }
  let template = null;
  function vectorTemplate() {
    return template ??= get(URLS.tilejson).then(buf => {
      if (!buf) return null;
      const j = JSON.parse(new TextDecoder().decode(buf));
      return Array.isArray(j.tiles) && typeof j.tiles[0] === 'string' ? j.tiles[0] : null;
    }).catch(() => null);
  }
  const terrainTile = (x, y) => cached(caches.terrain, `${x}/${y}`, async () => {
    const buf = await get(url(URLS.terrain, TERRAIN_Z, x, y));
    if (!buf) return null;
    try { const img = await decodeImage(buf, 'terrain'); return { w: img.width, h: img.height, data: decodeTerrarium(img.data, img.width, img.height) }; }
    catch (e) { log(`earth: terrain decode ${x}/${y}: ${e?.message || e}`); return null; }
  });
  // 3DEP: the service's image size limit read once; each zoom-14 tile one exportImage (float32 TIFF). No-data pixels
  // (outside the US, open sea) take the Terrarium heights; a failed tile is the Terrarium tile, resampled.
  let demPx = null;
  const demSize = () => demPx ??= get(`${USGS.dem}?f=json`).then(buf => {
    const j = buf ? JSON.parse(new TextDecoder().decode(buf)) : {}, want = demPixels(frame.lat0);
    return Math.min(want, j.maxImageWidth > 0 ? j.maxImageWidth : want, j.maxImageHeight > 0 ? j.maxImageHeight : want);
  }).catch(() => demPixels(frame.lat0));
  const demTile = (x, y) => cached(caches.dem, `${x}/${y}`, async () => {
    const px = await demSize(), buf = await get(demUrl(x, y, TERRAIN_Z, px));
    if (buf) {
      try {
        const d = decodeTiff(buf);
        if (d.width !== px || d.height !== px) throw new Error(`size ${d.width}×${d.height}`);
        let holes = 0;
        for (let i = 0; i < d.data.length; i++) if (isNoData(d.data[i], d.noData)) { d.data[i] = NaN; holes++; }
        const fill = holes ? await terrainTile(x, y) : null, f = fill && resample(fill, px);
        if (f) for (let i = 0; i < d.data.length; i++) if (d.data[i] !== d.data[i]) d.data[i] = f.data[i];
        if (holes < d.data.length || f) return { w: px, h: px, data: d.data, dem: true };
      } catch (e) { log(`earth: 3DEP ${x}/${y}: ${e?.message || e}`); }
    }
    const tr = await terrainTile(x, y);
    return tr && resample(tr, px);
  });
  const vectorTile = (x, y) => cached(caches.vector, `${x}/${y}`, async () => {
    const t = await vectorTemplate(); if (!t) return null;
    const buf = await get(url(t, VECTOR_Z, x, y)); if (!buf) return null;
    try { return decodeVectorTile(await gunzipIfNeeded(buf), LAYERS); } catch (e) { log(`earth: mvt ${x}/${y}: ${e?.message || e}`); return null; }
  });

  // the requests a cell needs: zoom-14 elevation and vector tiles over the cell plus its margin
  function cellTiles(ci, cj) {
    const [x0, z0] = cellOrigin(ci, cj);
    return tilesForRect(frame, [x0 - MARGIN, z0 - MARGIN, x0 + CELL + MARGIN, z0 + CELL + MARGIN], TERRAIN_Z);
  }

  // the cell's picture, decoded once: it finds the trees (canopy.js) and becomes the ground texture. World: EOX
  // (TEXTURE², 4 m pixels) → { rgba }. United States: USGS zoom 16 composed at 2 m → { sharp, rgba: its 4 m halving,
  // usgs }, or the EOX picture when any USGS tile fails.
  async function pictureOf(template, z, x0, z0, n) {
    const list = tilesForRect(frame, [x0, z0, x0 + CELL, z0 + CELL], z);
    const imgs = await Promise.all(list.map(async ([x, y]) => {
      const buf = await get(url(template, z, x, y));
      try { return buf ? await decodeImage(buf, 'imagery') : null; } catch { return null; }
    }));
    return imgs.every(Boolean) ? composeImagery(frame, x0, z0, list, imgs, z, n) : null;
  }
  async function cellImagery(ci, cj, us) {
    if (!imagery) return null;
    const [x0, z0] = cellOrigin(ci, cj);
    if (us) {
      const sharp = await pictureOf(USGS.imagery, USGS_Z, x0, z0, FINE_TEXTURE);
      if (sharp) return { sharp, rgba: halve(sharp, FINE_TEXTURE), usgs: true };
    }
    const rgba = await pictureOf(URLS.imagery, IMAGERY_Z, x0, z0, TEXTURE);
    return rgba && { rgba };
  }
  function toTexture(rgba, n = TEXTURE) {
    if (!rgba || typeof OffscreenCanvas === 'undefined' || typeof ImageData === 'undefined') return null;
    try {
      const c = new OffscreenCanvas(n, n);
      c.getContext('2d').putImageData(new ImageData(rgba, n, n), 0, 0);
      return c.transferToImageBitmap();
    } catch { return null; }
  }

  // fine: 4 m heights and the 2 m picture as a second texture (United States only; elsewhere built as before)
  async function buildCellData(ci, cj, { fine = false } = {}) {
    const list = cellTiles(ci, cj), us = cellRegion(frame, ci, cj, region) === 'us';
    const terrain = new Map(), px = us ? await demSize() : 256;
    const [hts, vts, pic] = await Promise.all([
      Promise.all(list.map(([x, y]) => (us ? demTile : terrainTile)(x, y))), Promise.all(list.map(([x, y]) => vectorTile(x, y))),
      cellImagery(ci, cj, us).catch(() => null)]);
    list.forEach(([x, y], i) => terrain.set(`${x}/${y}`, hts[i]));
    const sampler = makeHeightSampler(frame, terrain, TERRAIN_Z, px);
    // features are processed once per tile and shared by every cell that touches it (identical seams)
    const tiles = [];
    list.forEach(([x, y], i) => {
      if (!vts[i]) return;
      tiles.push(cached(caches.features, `${us ? 'us/' : ''}${x}/${y}`, () => processVectorTile(vts[i], x, y, frame, sampler.sample)));
    });
    const s = us && fine ? FINE_S : S, rgba = pic?.rgba || null;
    const texture = toTexture(rgba), fineTexture = s < S && pic?.sharp ? toTexture(pic.sharp, FINE_TEXTURE) : null;
    const t0 = performance.now(), c0 = cpuMs();
    const cell = buildCell({ ci, cj, sample: sampler.sample, tiles, imagery: rgba, sharp: pic?.sharp || null, s, textured: !!fineTexture });
    cell.buildMs = performance.now() - t0;              // after the data arrived (wall time)
    cell.buildCpuMs = cpuMs() - c0;                     // this thread's CPU time where known (target ≤ 2 s)
    cell.missing = { terrain: hts.filter(t => !t).length, vector: vts.filter(t => !t).length, of: list.length };
    cell.imagery = !!rgba;
    cell.region = us ? 'us' : 'world'; cell.fine = s < S;
    cell.sources = { dem: us ? hts.filter(t => t?.dem).length : 0, usgs: !!pic?.usgs };
    return { cell, texture, fineTexture };
  }
  return { buildCellData, cellTiles, caches, region: (ci, cj) => cellRegion(frame, ci, cj, region) };
}
