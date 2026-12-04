// Free worldwide data for one generated area: fetch, decode, cache, then build cells (cellbuild.js).
// No three.js/DOM: runs in the module worker (earthworker.js) or, as a fallback and in Node tests, on the caller's
// thread. Every failure degrades (a missing elevation tile is flat, missing features are just absent, missing
// imagery leaves the vertex colours); nothing here throws for a network problem.
import { CELL, cellOrigin, tilesForRect, wrapTileX } from './geo.js';
import { decodeTerrarium, makeHeightSampler, TERRAIN_Z } from './terrarium.js';
import { decodeVectorTile } from '../vendor/mvt.js';
import { LAYERS, VECTOR_Z, processVectorTile } from './features.js';
import { buildCell, cpuMs, S } from './cellbuild.js';
import { NC, composeImagery } from './canopy.js';

export const URLS = {
  terrain: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  tilejson: 'https://tiles.openfreemap.org/planet',
  imagery: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
};
export const IMAGERY_Z = 14, TEXTURE = NC;
export const CREDITS = 'Imagery: Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified ' +
  'Copernicus Sentinel data 2016) · Map data © OpenStreetMap contributors, OpenFreeMap · Terrain: Mapzen/AWS Open Data';
const MARGIN = 4 * S + 40;                     // the padded grid plus room for roads that grade it
const CACHE = 160;

const url = (t, z, x, y) => t.replace('{z}', z).replace('{x}', wrapTileX(x, z)).replace('{y}', y);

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

export function createEarthSource({ frame, fetchImpl, decodeImage = browserDecode, imagery = true, concurrency = 10, log = () => {} }) {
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
  const caches = { terrain: new Map(), vector: new Map(), features: new Map() };
  function cached(map, key, make) {
    let v = map.get(key);
    if (v) { map.delete(key); map.set(key, v); return v; }
    map.set(key, v = make());
    if (map.size > CACHE) map.delete(map.keys().next().value);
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

  // the cell's satellite picture (TEXTURE² RGBA, 4 m pixels), decoded once: it finds the trees (canopy.js) and
  // becomes the ground texture
  async function cellImagery(ci, cj) {
    if (!imagery) return null;
    const [x0, z0] = cellOrigin(ci, cj), list = tilesForRect(frame, [x0, z0, x0 + CELL, z0 + CELL], IMAGERY_Z);
    const imgs = await Promise.all(list.map(async ([x, y]) => {
      const buf = await get(url(URLS.imagery, IMAGERY_Z, x, y));
      try { return buf ? await decodeImage(buf, 'imagery') : null; } catch { return null; }
    }));
    return imgs.every(Boolean) ? composeImagery(frame, x0, z0, list, imgs, IMAGERY_Z) : null;
  }
  function toTexture(rgba) {
    if (!rgba || typeof OffscreenCanvas === 'undefined' || typeof ImageData === 'undefined') return null;
    try {
      const c = new OffscreenCanvas(TEXTURE, TEXTURE);
      c.getContext('2d').putImageData(new ImageData(rgba, TEXTURE, TEXTURE), 0, 0);
      return c.transferToImageBitmap();
    } catch { return null; }
  }

  async function buildCellData(ci, cj) {
    const list = cellTiles(ci, cj);
    const terrain = new Map();
    const [hts, vts, rgba] = await Promise.all([
      Promise.all(list.map(([x, y]) => terrainTile(x, y))), Promise.all(list.map(([x, y]) => vectorTile(x, y))),
      cellImagery(ci, cj).catch(() => null)]);
    list.forEach(([x, y], i) => terrain.set(`${x}/${y}`, hts[i]));
    const sampler = makeHeightSampler(frame, terrain, TERRAIN_Z);
    // features are processed once per tile and shared by every cell that touches it (identical seams)
    const tiles = [];
    list.forEach(([x, y], i) => {
      if (!vts[i]) return;
      tiles.push(cached(caches.features, `${x}/${y}`, () => processVectorTile(vts[i], x, y, frame, sampler.sample)));
    });
    const t0 = performance.now(), c0 = cpuMs(), cell = buildCell({ ci, cj, sample: sampler.sample, tiles, imagery: rgba });
    cell.buildMs = performance.now() - t0;              // after the data arrived (wall time)
    cell.buildCpuMs = cpuMs() - c0;                     // this thread's CPU time where known (target ≤ 2 s)
    cell.missing = { terrain: hts.filter(t => !t).length, vector: vts.filter(t => !t).length, of: list.length };
    cell.imagery = !!rgba;
    return { cell, texture: toTexture(rgba) };
  }
  return { buildCellData, cellTiles, caches };
}
