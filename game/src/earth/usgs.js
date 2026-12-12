// The United States providers for Earth cells (pure: worker + Node tests): USGS The National Map aerial imagery
// (~1.7 m at zoom 16; zoom 17 is not cached, it answers 404) and 3DEP elevation (lidar-derived where flown, 10 m
// elsewhere), both public domain. Coverage is a few rough polygons (lower 48 with its coastal waters, Alaska, Hawaii);
// a cell whose centre is inside uses these, anywhere else the worldwide EOX + Terrarium sources (earthsource.js).
import { R_EARTH, wrapTileX } from './geo.js';

export const USGS = {
  imagery: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
  dem: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer',
};
export const USGS_CREDITS = 'Imagery and elevation: USGS The National Map (3DEP) · Map data © OpenStreetMap contributors, ' +
  'OpenFreeMap';
export const USGS_Z = 16;                     // imagery zoom (≈ 1.7 m per pixel at 45° N)
export const DEM_PX = 512;                    // 3DEP pixels per zoom-14 tile edge (≈ 3.4 m at 45° N, 4.8 m at the equator)

// [lon, lat] rings, generous offshore so coasts and islands are in
const LOWER48 = [[-125, 48.5], [-123.2, 48.2], [-123.2, 48.75], [-123, 49], [-95.15, 49], [-95.15, 49.4], [-94.6, 48.7],
  [-93, 48.6], [-89.6, 48], [-88.4, 48.3], [-84.8, 46.9], [-84.1, 46.5], [-83.5, 46], [-82.4, 45.3], [-82.4, 43], [-83.1, 42.3],
  [-83.1, 41.9], [-82.7, 41.7], [-80.5, 42.4], [-79, 42.85], [-79.05, 43.25], [-79.2, 43.6], [-76.4, 43.6], [-76.3, 44.1],
  [-75, 44.9], [-74.7, 45], [-71.5, 45], [-71.1, 45.3], [-70.6, 45.5], [-70.2, 46.4], [-70, 46.7], [-69.2, 47.45], [-68.3, 47.35],
  [-67.8, 47.05], [-67.8, 45.7], [-67.4, 45.6], [-67, 44.9], [-66.6, 44.3], [-69.5, 43.3], [-69.7, 41], [-71.5, 40.9],
  [-73.8, 40.2], [-74.9, 38.4], [-75.4, 35], [-76.5, 34.3], [-78.2, 33.4], [-80.6, 31], [-79.9, 27], [-79.9, 25], [-80.6, 24.4],
  [-83, 24.3], [-83.2, 27.5], [-85.5, 29.4], [-88, 28.8], [-90.5, 28.7], [-94, 29.3], [-96.5, 27.8], [-97, 25.9], [-97.2, 25.8],
  [-97.5, 25.85], [-99.1, 26.4], [-99.5, 27.5], [-100.3, 28.3], [-100.9, 29.3], [-101.4, 29.8], [-102.4, 29.8], [-103, 29],
  [-104, 29.3], [-104.7, 30], [-106.4, 31.7], [-106.5, 31.8], [-108.2, 31.8], [-108.2, 31.33], [-111.1, 31.33], [-114.8, 32.5],
  [-114.7, 32.72], [-117.12, 32.53], [-117.6, 32.4], [-118.8, 32.6], [-120.7, 33.7], [-121, 34.4], [-123.3, 37.6], [-124.5, 40.2],
  [-124.8, 42], [-124.9, 46]];
const ALASKA = [[-141, 70], [-141, 60.3], [-139.1, 60.35], [-137.5, 58.9], [-135.4, 59.8], [-133.4, 58.4], [-131, 56.2], [-130, 55.9],
  [-130, 54.7], [-133.5, 54.4], [-136.5, 56.3], [-145, 59.3], [-151, 56.3], [-154.5, 55.3], [-163, 53.3], [-172, 51.6], [-180, 51.1],
  [-180, 57.5], [-171.9, 63.9], [-168.9, 65.5], [-168.9, 71.5], [-156.5, 71.6]];
const BOXES = [[-160.6, 18.8, -154.6, 22.4], [172, 51, 180, 53.5]];        // Hawaii, the western Aleutians

function inside(ring, lon, lat) {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < xi + (lat - yi) / (yj - yi) * (xj - xi)) on = !on;
  }
  return on;
}
export function inUS(lat, lon) {
  lon = ((lon + 540) % 360) - 180;
  return inside(LOWER48, lon, lat) || inside(ALASKA, lon, lat) || BOXES.some(([a, b, c, d]) => lon >= a && lon <= c && lat >= b && lat <= d);
}

// 3DEP exportImage for exactly one web-mercator tile (EPSG:3857 bounds, row 0 north), so every cell samples the same
// pixels and seams match, as with Terrarium tiles
export function demUrl(tx, ty, z, px = DEM_PX) {
  const n = 2 ** z, w = 2 * Math.PI * R_EARTH / n, o = Math.PI * R_EARTH, x = wrapTileX(tx, z);
  const bbox = [x * w - o, o - (ty + 1) * w, (x + 1) * w - o, o - ty * w].join(',');
  return `${USGS.dem}/exportImage?bbox=${bbox}&bboxSR=3857&size=${px},${px}&imageSR=3857&format=tiff&pixelType=F32` +
    '&noDataInterpretation=esriNoDataMatchAny&interpolation=RSP_BilinearInterpolation&compression=None&f=image';
}

// Uncompressed single-band float32 TIFF (strips or tiles, either byte order) → { width, height, data, noData }.
// Throws on anything else (the caller falls back to Terrarium).
export function decodeTiff(buf) {
  const v = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength);
  const le = v.getUint16(0) === 0x4949;
  if (!le && v.getUint16(0) !== 0x4d4d) throw new Error('not a TIFF');
  if (v.getUint16(2, le) !== 42) throw new Error('not a classic TIFF');
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 6: 1, 7: 1, 8: 2, 9: 4, 11: 4, 12: 8, 16: 8 };
  const read = (type, o) => type === 3 ? v.getUint16(o, le) : type === 4 || type === 16 ? v.getUint32(o, le) : type === 12 ? v.getFloat64(o, le)
    : type === 11 ? v.getFloat32(o, le) : type === 8 ? v.getInt16(o, le) : type === 9 ? v.getInt32(o, le) : v.getUint8(o);
  const ifd = v.getUint32(4, le), tags = {};
  for (let i = 0, n = v.getUint16(ifd, le); i < n; i++) {
    const e = ifd + 2 + i * 12, tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le);
    const size = (SIZE[type] || 1) * count, at = size > 4 ? v.getUint32(e + 8, le) : e + 8;
    if (type === 2) { let s = ''; for (let k = 0; k < count; k++) { const c = v.getUint8(at + k); if (c) s += String.fromCharCode(c); } tags[tag] = s; }
    else { const vals = []; for (let k = 0; k < count; k++) vals.push(read(type, at + k * (SIZE[type] || 1))); tags[tag] = vals; }
  }
  const width = tags[256]?.[0], height = tags[257]?.[0], spp = tags[277]?.[0] || 1;
  if (!(width > 0 && height > 0)) throw new Error('TIFF without size');
  if ((tags[259]?.[0] || 1) !== 1) throw new Error(`TIFF compression ${tags[259][0]}`);
  if ((tags[258]?.[0] || 1) !== 32 || (tags[339]?.[0] || 1) !== 3) throw new Error('TIFF is not float32');
  if ((tags[317]?.[0] || 1) !== 1 || ((tags[284]?.[0] || 1) !== 1 && spp > 1)) throw new Error('TIFF layout not supported');
  const data = new Float32Array(width * height), step = 4 * spp;
  const tw = tags[322]?.[0], th = tags[323]?.[0];
  if (tw && th) {                                   // tiled
    const across = Math.ceil(width / tw), offs = tags[324];
    offs.forEach((off, t) => {
      const c0 = (t % across) * tw, r0 = Math.floor(t / across) * th;
      for (let r = 0; r < th && r0 + r < height; r++) for (let c = 0; c < tw && c0 + c < width; c++) {
        data[(r0 + r) * width + c0 + c] = v.getFloat32(off + (r * tw + c) * step, le);
      }
    });
  } else {                                          // strips
    const rps = tags[278]?.[0] || height, offs = tags[273];
    if (!offs) throw new Error('TIFF without data');
    offs.forEach((off, s) => {
      for (let r = 0; r < rps && s * rps + r < height; r++) for (let c = 0; c < width; c++) {
        data[(s * rps + r) * width + c] = v.getFloat32(off + (r * width + c) * step, le);
      }
    });
  }
  const noData = tags[42113] !== undefined ? parseFloat(tags[42113]) : NaN;
  return { width, height, data, noData };
}

// heights that are no data: the TIFF's GDAL_NODATA value, NaN or the float32 extremes Esri writes
export const isNoData = (h, noData) => !(h > -1e4 && h < 1e5) || h === noData;
