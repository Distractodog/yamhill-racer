// Earth in the United States (node tools/earth_us_test.mjs): USGS imagery + 3DEP heights inside US coverage, EOX +
// Terrarium elsewhere; fine cells (4 m heights, 2 m picture) for the 3 × 3 around the player. Offline: the four real
// USGS zoom-16 tiles of downtown Portland (tools/fixtures/earth/us, recorded by the controller; repeated by tile
// parity to cover a whole cell), 3DEP answers as synthetic float32 TIFFs of a known ground function, Terrarium as in
// earth_fixture.mjs (the controller's recorded 3DEP sample was a 502 page, so heights are synthetic). Checks: region
// switch and credits, TIFF decoding, the 4 m / 8 m grids, texture sizes, fine upgrade and drop, per-tile and per-cell
// fallbacks, sharp-photo trees; reports build CPU per fine cell and the GPU memory estimate.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import UTIF from 'three/examples/jsm/libs/utif.module.js';
import { createEarthWorld } from '../game/src/earth/earthworld.js';
import { createEarthSource, areaCredits, demPixels, FINE_TEXTURE, TEXTURE, FAR_TEXTURE, URLS } from '../game/src/earth/earthsource.js';
import { inUS, decodeTiff, demUrl, USGS } from '../game/src/earth/usgs.js';
import { makeFrame, CELL, R_EARTH, tileXToLon, tileYToLat } from '../game/src/earth/geo.js';
import { cpuMs } from '../game/src/earth/cellbuild.js';
import { encodeHeight } from './earth_fixture.mjs';

const PORTLAND = [45.5152, -122.6784], NEWBERG = [45.3007, -122.9732], PARIS = [48.8584, 2.2945];

// ---------------------------------------------------------------- 1. regions and credits
for (const [name, lat, lon, us] of [['Portland', ...PORTLAND, true], ['Newberg', ...NEWBERG, true], ['Paris', ...PARIS, false],
  ['Honolulu', 21.307, -157.858, true], ['Anchorage', 61.218, -149.9, true], ['Key West', 24.555, -81.78, true],
  ['Vancouver BC', 49.283, -123.121, false], ['Toronto', 43.653, -79.383, false], ['Tijuana', 32.5, -117.03, false],
  ['Mexico City', 19.43, -99.13, false], ['London', 51.507, -0.128, false]]) {
  assert.equal(inUS(lat, lon), us, `${name} ${us ? 'in' : 'outside'} US coverage`);
}
assert.match(areaCredits(makeFrame(...PORTLAND)), /^Imagery and elevation: USGS The National Map/);
assert.match(areaCredits(makeFrame(...PARIS)), /^Imagery: Sentinel-2 cloudless/);
assert.equal(createEarthSource({ frame: makeFrame(...PARIS), fetchImpl: async () => null }).region(0, 0), 'world');
assert.equal(createEarthSource({ frame: makeFrame(...PORTLAND), fetchImpl: async () => null }).region(0, 0), 'us');
console.log('regions: Portland, Newberg, Honolulu, Anchorage, Key West → USGS; Paris, Vancouver, Toronto, Tijuana, Mexico City, London → EOX');

// ---------------------------------------------------------------- 2. TIFF decoding
// float32 TIFF writer: strips (one per `rps` rows) or tiles, either byte order, optional GDAL_NODATA
function tiff(w, h, values, { le = true, rps = h, tile = 0, noData = null, compression = 1 } = {}) {
  const blocks = [];
  if (tile) for (let r = 0; r < h; r += tile) for (let c = 0; c < w; c += tile) {
    const b = new Float32Array(tile * tile); for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) b[y * tile + x] = r + y < h && c + x < w ? values[(r + y) * w + c + x] : 0; blocks.push(b);
  } else for (let r = 0; r < h; r += rps) blocks.push(values.slice(r * w, Math.min(h, r + rps) * w));
  const nd = noData === null ? null : `${noData}\0`;
  const tags = [[256, 4, [w]], [257, 4, [h]], [258, 3, [32]], [259, 3, [compression]], [262, 3, [1]], [277, 3, [1]], [339, 3, [3]]];
  if (tile) tags.push([322, 3, [tile]], [323, 3, [tile]], [324, 4, blocks.map(() => 0)], [325, 4, blocks.map(b => b.length * 4)]);
  else tags.push([273, 4, blocks.map(() => 0)], [278, 4, [rps]], [279, 4, blocks.map(b => b.length * 4)]);
  if (nd) tags.push([42113, 2, nd]);
  tags.sort((a, b) => a[0] - b[0]);
  const ifdAt = 8, ifdLen = 2 + tags.length * 12 + 4; let extra = ifdAt + ifdLen;
  const extras = tags.map(([, type, v]) => { const size = (type === 3 ? 2 : type === 2 ? 1 : 4) * v.length; if (size <= 4) return null; const at = extra; extra += size; return at; });
  let dataAt = extra; const offs = blocks.map(b => { const o = dataAt; dataAt += b.length * 4; return o; });
  const buf = new ArrayBuffer(dataAt), dv = new DataView(buf);
  dv.setUint16(0, le ? 0x4949 : 0x4d4d); dv.setUint16(2, 42, le); dv.setUint32(4, ifdAt, le); dv.setUint16(ifdAt, tags.length, le);
  tags.forEach(([tag, type, v], i) => {
    if (tag === 273 || tag === 324) v = offs;
    const e = ifdAt + 2 + i * 12, at = extras[i] ?? e + 8, sz = type === 3 ? 2 : type === 2 ? 1 : 4;
    dv.setUint16(e, tag, le); dv.setUint16(e + 2, type, le); dv.setUint32(e + 4, v.length, le); if (extras[i] !== null) dv.setUint32(e + 8, extras[i], le);
    for (let k = 0; k < v.length; k++) {
      if (type === 2) dv.setUint8(at + k, v.charCodeAt(k)); else if (type === 3) dv.setUint16(at + k * 2, v[k], le); else dv.setUint32(at + k * 4, v[k], le);
    }
    void sz;
  });
  blocks.forEach((b, i) => b.forEach((f, k) => dv.setFloat32(offs[i] + k * 4, f, le)));
  return buf;
}
{
  const w = 5, h = 3, vals = Float32Array.from({ length: w * h }, (_, i) => 100.25 + i * 3.5 - (i === 7 ? 500 : 0));
  for (const opt of [{}, { le: false }, { rps: 2 }, { tile: 16, le: false }, { noData: -9999 }]) {
    const d = decodeTiff(tiff(w, h, vals, opt));
    assert.deepEqual([d.width, d.height], [w, h]); assert.deepEqual([...d.data], [...vals], `TIFF ${JSON.stringify(opt)}`);
    if (opt.noData) assert.equal(d.noData, -9999);
  }
  assert.throws(() => decodeTiff(tiff(w, h, vals, { compression: 5 })), /compression/);
  assert.throws(() => decodeTiff(new TextEncoder().encode('<html><head><title>502 Bad Gateway</title></head></html>')), /not a TIFF/);
  const u = new URL(demUrl(10435 >> 2, 23441 >> 2, 14, 448));
  assert.equal(u.searchParams.get('size'), '448,448'); assert.equal(u.searchParams.get('format'), 'tiff'); assert.equal(u.searchParams.get('compression'), 'None');
  assert.ok(u.href.startsWith(`${USGS.dem}/exportImage?`));
  console.log('TIFF: strips, tiles, both byte orders, GDAL_NODATA decoded exactly; LZW and a 502 page rejected');
}

// ---------------------------------------------------------------- 3. a Portland world over fake USGS / 3DEP / Terrarium
const frame = makeFrame(...PORTLAND);
// the ground: hills plus a 56 m ripple that an 8 m grid flattens and a 4 m one keeps
const ground = (x, z) => 40 + 25 * Math.sin(x / 700) + 12 * Math.cos(z / 520) + 1.5 * Math.sin(x / 9) * Math.sin(z / 11);
const groundAt3857 = (mx, my) => {
  const lon = mx / R_EARTH * 180 / Math.PI, lat = (2 * Math.atan(Math.exp(my / R_EARTH)) - Math.PI / 2) * 180 / Math.PI;
  return ground(...frame.toLocal(lat, lon));
};
const DIR = new URL('./fixtures/earth/us/', import.meta.url);
const ok = b => ({ ok: true, status: 200, arrayBuffer: async () => (b instanceof ArrayBuffer ? b : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) });
const NO = { ok: false, status: 404 }, BAD = { ok: false, status: 502 };
// hole: a 3DEP tile's western half is no data (filled from Terrarium)
function usFetch({ dem = true, usgs = true, hole = null, info = { maxImageWidth: 8000, maxImageHeight: 8000 } } = {}, seen = []) {
  return async u => {
    seen.push(u);
    if (u === `${USGS.dem}?f=json`) return info ? ok(new TextEncoder().encode(JSON.stringify(info))) : NO;
    if (u.startsWith(`${USGS.dem}/exportImage`)) {
      if (!dem) return BAD;
      const q = new URL(u).searchParams, [x0, y0, x1, y1] = q.get('bbox').split(',').map(Number), [w, h] = q.get('size').split(',').map(Number);
      const v = new Float32Array(w * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = groundAt3857(x0 + (i + 0.5) / w * (x1 - x0), y1 - (j + 0.5) / h * (y1 - y0));
      if (hole && Math.abs(x0 - hole[0]) < 1 && Math.abs(y1 - hole[1]) < 1) for (let j = 0; j < h; j++) for (let i = 0; i < w / 2; i++) v[j * w + i] = -3.4028234663852886e38;
      return ok(tiff(w, h, v, { noData: -3.4028234663852886e38 }));
    }
    let m = u.match(/USGSImageryOnly\/MapServer\/tile\/1[56]\/(\d+)\/(\d+)$/);           // zoom 16, and 15 for quick cells
    if (m) {
      if (!usgs) return NO;
      const f = new URL(`usgs_16_${10435 + ((+m[2] - 10435) & 1)}_${23441 + ((+m[1] - 23441) & 1)}.jpg`, DIR);
      return existsSync(f) ? ok(readFileSync(f)) : NO;
    }
    m = u.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return ok(new TextEncoder().encode(JSON.stringify({ terrain: true, z: +m[1], x: +m[2], y: +m[3] })));
    return NO;                                                  // EOX imagery, OpenFreeMap: absent here
  };
}
// decode: the synthetic Terrarium tiles render the ground; JPEGs (USGS) via three's UTIF JPEG decoder, once per file
const jpegs = new Map();
function decodeImage(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x7b) {
    const { z, x, y } = JSON.parse(new TextDecoder().decode(b)), data = new Uint8ClampedArray(256 * 256 * 4);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      encodeHeight(ground(...frame.toLocal(tileYToLat(y + (j + 0.5) / 256, z), tileXToLon(x + (i + 0.5) / 256, z))), data, (j * 256 + i) * 4);
    }
    return { width: 256, height: 256, data };
  }
  const k = `${b.length}:${b[200]}:${b[b.length - 9]}`;
  if (!jpegs.has(k)) {
    const p = new UTIF.JpegDecoder(); p.parse(b);
    const rgb = p.getData({ width: p.width, height: p.height, forceRGB: true }), data = new Uint8ClampedArray(p.width * p.height * 4);
    for (let i = 0, o = 0; i < rgb.length; i += 3, o += 4) { data[o] = rgb[i]; data[o + 1] = rgb[i + 1]; data[o + 2] = rgb[i + 2]; data[o + 3] = 255; }
    jpegs.set(k, { width: p.width, height: p.height, data });
  }
  return jpegs.get(k);
}
// a stand-in for the worker's OffscreenCanvas → ImageBitmap (sizes and closing are what matter here)
const open = new Set();
globalThis.ImageData ??= class { constructor(data, w, h) { Object.assign(this, { data, width: w, height: h }); } };
globalThis.OffscreenCanvas ??= class {
  constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return { putImageData: () => {} }; }
  transferToImageBitmap() { const bmp = { width: this.width, height: this.height, close() { open.delete(bmp); } }; open.add(bmp); return bmp; }
};

const wait = ms => new Promise(r => setTimeout(r, ms));
async function settle(world, p) {
  for (let i = 0; i < 6000; i++) {
    world.update(p);
    if (i > 3 && world.pendingTiles() === 0 && world.pendingViews() === 0) return;
    await wait(2);
  }
  throw new Error('streaming did not settle');
}
const info = (w, ci, cj) => w.cellInfo(ci, cj);
const rms = (w, x0, z0) => {
  let e = 0, n = 0;
  for (let i = 0; i < 4000; i++) { const x = x0 + 64 + (i * 0.6180339 % 1) * (CELL - 128), z = z0 + 64 + (i * 0.7548776 % 1) * (CELL - 128); e += (w.terrainAt(x, z) - ground(x, z)) ** 2; n++; }
  return Math.sqrt(e / n);
};

const seen = [];
let t0 = performance.now();
const world = await createEarthWorld({ lat: PORTLAND[0], lon: PORTLAND[1], name: 'Portland', fetchImpl: usFetch({}, seen), decodeImage, log() {} });
console.log(`Portland centre cell ready in ${(performance.now() - t0).toFixed(0)} ms`);
assert.match(world.credits, /USGS The National Map/);
const p = new THREE.Vector3(0, 0, 0);
await settle(world, p);
const c0 = info(world, 0, 0), c2 = info(world, 2, 0);
assert.equal(c0.region, 'us'); assert.ok(c0.fine, 'centre cell fine'); assert.equal(c0.S, 4, 'fine cell: 4 m height grid');
assert.equal(c0.sources.dem, c0.missing.of, 'every height tile from 3DEP'); assert.ok(c0.sources.usgs, 'USGS picture');
for (const [i, j] of [[-1, -1], [1, 0], [0, 1], [1, 1]]) assert.equal(info(world, i, j).S, 4, `3 × 3 cell ${i},${j} fine`);
assert.equal(c2.S, 8, 'cells beyond the 3 × 3 keep the 8 m grid'); assert.ok(!c2.fine);
const px = demPixels(PORTLAND[0]);
assert.ok(seen.some(u => u.includes(`size=${px},${px}`)), `3DEP asked for ${px} px tiles`);
assert.ok(!seen.some(u => /s2cloudless/.test(u)), 'no EOX picture needed while USGS answers');
assert.ok(seen.some(u => /tile\/15\//.test(u)) && c2.sources.z === 15, 'quick cells: the zoom-15 photo');
const eFine = rms(world, -CELL / 2, -CELL / 2), eCoarse = rms(world, 2 * CELL - CELL / 2, -CELL / 2);
console.log(`heights: 3DEP ${px} px per zoom-14 tile (${(2 * Math.PI * R_EARTH * Math.cos(PORTLAND[0] * Math.PI / 180) / 2 ** 14 / px).toFixed(2)} m); ` +
  `RMS error vs the true ground: fine 4 m cell ${eFine.toFixed(3)} m, 8 m cell ${eCoarse.toFixed(3)} m`);
assert.ok(eFine < 0.12 && eFine < 0.6 * eCoarse, 'the 4 m grid follows the ground closer than the 8 m one');

// textures: fine cells wear a 2 m picture (FINE_TEXTURE²) on the near and the (hidden) far ground, cells beyond the
// 3 × 3 an 8 m one (FAR_TEXTURE²)
const views = world.group.children;
const mats = cell => { const g = views.find(o => o.name === `earth-cell-${cell}`); return g ? g.children.filter(o => o.name.startsWith('earth-ground')).map(o => [o.name, o.material.map?.image?.width || 0, o.visible]) : []; };
const m0 = mats('0_0'), bands = m0.filter(([n]) => n === 'earth-ground');
assert.equal(FINE_TEXTURE, 1024); assert.equal(TEXTURE, 512); assert.equal(FAR_TEXTURE, 256);
assert.ok(bands.length === 8 && bands.every(([, w, v]) => w === FINE_TEXTURE && v), 'fine ground: 8 bands wearing the 2 m picture, shown');
assert.ok(mats('2_0').some(([n, w, v]) => n === 'earth-ground-far' && w === FAR_TEXTURE && v), 'far cell: 8 m picture');
assert.ok(m0.some(([n, w, v]) => n === 'earth-ground-far' && w === FINE_TEXTURE && !v), 'fine cell: one picture for both grounds');

// trees from the sharp photo: a sane share of the cell
let trees = 0; world.treesNear(0, 0, CELL / 2 - 1, () => { trees++; });
console.log(`trees (USGS photo, no OSM here): ${trees} in the centre cell`);
assert.ok(trees > 300 && trees <= 3000, 'sharp-photo trees placed within budget');

// CPU and GPU
const fineCells = [], coarseCells = [];
for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const c = info(world, i, j); (c.fine ? fineCells : coarseCells).push(c); }
const avg = (l, k) => l.reduce((s, c) => s + c[k], 0) / l.length, MB = b => (b / 1e6).toFixed(1);
console.log(`build CPU after data (Node, this thread): fine cell ${avg(fineCells, 'buildCpuMs').toFixed(0)} ms, 8 m cell ${avg(coarseCells, 'buildCpuMs').toFixed(0)} ms`);
const gpu = world.gpuBands();
console.log(`GPU estimate: fine cell ${MB(avg(fineCells, 'gpuBytes'))} MB, far cell ${MB(avg(coarseCells, 'gpuBytes'))} MB; 5 × 5 shown ${MB(world.gpuBytes())} MB ` +
  `(3 × 3 ${MB(gpu.near)}, beyond ${MB(gpu.far)})`);
assert.ok(avg(fineCells, 'gpuBytes') < 18e6, 'a fine cell stays under 18 MB of GPU data');
assert.ok(avg(coarseCells, 'gpuBytes') < 1.5e6, 'a far cell (8 m picture, no near ground) under 1.5 MB');
assert.ok(Math.abs(gpu.near + gpu.far - world.gpuBytes()) < 1, 'the bands add up');
{ // the worker's whole job for one fine cell: data (Node decode stands in for the browser's) + picture + build
  const src = createEarthSource({ frame, fetchImpl: usFetch(), decodeImage });
  const warm = await src.buildCellData(1, 1, { fine: true });       // warm the tile caches
  warm.texture?.close(); warm.fineTexture?.close();
  const a = cpuMs(), r = await src.buildCellData(1, 1, { fine: true }), b = cpuMs();
  console.log(`one fine cell, cached tiles: ${(b - a).toFixed(0)} ms CPU (picture 1024² + canopy + 4 m build ${r.cell.buildCpuMs.toFixed(0)} ms)`);
  r.texture?.close(); r.fineTexture?.close();
}

// moving two cells east: the old centre leaves the 3 × 3 (fine ground and picture dropped), the new 3 × 3 is fine
const before = open.size;
p.set(2 * CELL, 0, 0);
await settle(world, p);
await settle(world, p);
const old = info(world, 0, 0), now = info(world, 2, 0);
assert.ok(!old.fine, 'left the 3 × 3: dropped to coarse'); assert.ok(!mats('0_0').some(([n]) => n === 'earth-ground'), 'its near ground is gone');
assert.ok(now.fine && now.S === 4, 'the 8 m cell now in the middle was rebuilt fine');
assert.ok(mats('2_0').filter(([n, w, v]) => n === 'earth-ground' && w === FINE_TEXTURE && v).length === 8, 'rebuilt cell wears the 2 m picture');
let fineShown = 0; for (let j = -2; j <= 2; j++) for (let i = 0; i <= 4; i++) if (info(world, i, j)?.fine) fineShown++;
assert.equal(fineShown, 9, 'exactly the 3 × 3 is fine');
console.log(`moved 2 cells: fine set follows (9 fine), ${before} → ${open.size} picture bitmaps open, ${MB(world.gpuBytes())} MB GPU`);
world.dispose();
assert.equal(open.size, 0, 'every picture closed on dispose');

// ---------------------------------------------------------------- 4. fallbacks
{ // 3DEP down (502) and no USGS picture: Terrarium heights, no picture, still a 4 m grid; the size limit read from JSON
  const s2 = [];
  const w2 = await createEarthWorld({ lat: PORTLAND[0], lon: PORTLAND[1], name: 'down', fetchImpl: usFetch({ dem: false, usgs: false, info: null }, s2), decodeImage, log() {} });
  await settle(w2, new THREE.Vector3());
  const c = info(w2, 0, 0);
  assert.equal(c.sources.dem, 0); assert.ok(!c.sources.usgs); assert.equal(c.S, 4); assert.equal(c.missing.terrain, 0, 'Terrarium filled in');
  assert.ok(s2.some(u => u.includes('terrarium')) && s2.some(u => u.includes('s2cloudless')), 'fell back to Terrarium and EOX');
  const e = rms(w2, -CELL / 2, -CELL / 2);
  console.log(`fallback (3DEP 502, USGS 404): Terrarium heights, RMS ${e.toFixed(2)} m, picture: ${c.sources.usgs ? 'USGS' : 'none (EOX 404 too)'}`);
  assert.ok(e < 1.5, 'Terrarium heights close to the ground');
  w2.dispose();
}
{ // a no-data half in one 3DEP tile: filled from Terrarium, no step
  const list = createEarthSource({ frame, fetchImpl: usFetch() }).cellTiles(0, 0), [tx, ty] = list[Math.floor(list.length / 2)];
  const W = 2 * Math.PI * R_EARTH / 2 ** 14, hole = [tx * W - Math.PI * R_EARTH, Math.PI * R_EARTH - ty * W];
  const src = createEarthSource({ frame, fetchImpl: usFetch({ hole }), decodeImage, imagery: false });
  const r = await src.buildCellData(0, 0, { fine: true }), t = await src.caches.dem.get(`${tx}/${ty}`);
  assert.ok(t.dem && t.data.every(Number.isFinite), 'no-data pixels filled');
  let worst = 0; for (let i = 0; i < t.data.length; i += 7) worst = Math.max(worst, Math.abs(t.data[i] - t.data[(i + 1) % t.data.length]));
  assert.ok(worst < 5, `no cliff at the filled edge (${worst.toFixed(2)} m between neighbours)`);
  assert.equal(r.cell.sources.dem, list.length);
  console.log('3DEP no-data half tile: filled from Terrarium');
}
{ // outside the US (Paris frame): worldwide sources, 8 m grid even when asked for fine
  const s3 = [];
  const src = createEarthSource({ frame: makeFrame(...PARIS), fetchImpl: async u => { s3.push(u); return u === URLS.tilejson ? NO : NO; }, decodeImage, imagery: true });
  const r = await src.buildCellData(0, 0, { fine: true });
  assert.equal(r.cell.region, 'world'); assert.equal(r.cell.S, 8); assert.ok(!r.cell.fine);
  assert.ok(!s3.some(u => u.includes('nationalmap.gov')), 'no USGS request outside the US');
  console.log('Paris: worldwide sources, 8 m grid, no USGS requests');
}
console.log('earth US test: PASS');
