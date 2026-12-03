// Offline fixture data for the Earth world (tools/earth_world_test.mjs, tools/earth_preview.html): synthetic
// Terrarium tiles of a known hill function, one hand-encoded Mapbox Vector Tile (a primary road, a track, a rail
// line, a building, a lake, a wood) and a fake fetch that records every URL it is asked for.
import { URLS } from '../game/src/earth/earthsource.js';
import { makeFrame, lonToTileX, latToTileY, tileXToLon, tileYToLat } from '../game/src/earth/geo.js';

export const Z = 14;
// world origin: the centre of one zoom-14 tile near Yamhill, so every fixture feature sits inside that tile
export const TX = Math.floor(lonToTileX(-123.2, Z)), TY = Math.floor(latToTileY(45.2, Z));
export const LAT = tileYToLat(TY + 0.5, Z), LON = tileXToLon(TX + 0.5, Z);
export const frame = makeFrame(LAT, LON);
export const ground = (x, z) => 120 + 9 * Math.sin(x / 420) + 6 * Math.cos(z / 510) + 0.004 * x;

export function encodeHeight(h, out, p) {
  const v = h + 32768; out[p] = Math.floor(v / 256); out[p + 1] = Math.floor(v) % 256; out[p + 2] = Math.round((v % 1) * 256) % 256; out[p + 3] = 255;
}
// fake PNG bytes name their tile; this injected decoder renders the hill function for it (as a browser decode would)
export function decodeImage(buf) {
  const { x, y } = JSON.parse(new TextDecoder().decode(buf)), data = new Uint8ClampedArray(256 * 256 * 4);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const [lx, lz] = frame.toLocal(tileYToLat(y + (j + 0.5) / 256, Z), tileXToLon(x + (i + 0.5) / 256, Z));
    encodeHeight(ground(lx, lz), data, (j * 256 + i) * 4);
  }
  return { width: 256, height: 256, data };
}

// ---------------------------------------------------------------- a tiny MVT encoder
const varint = (n, o) => { while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); };
const key = (f, w, o) => varint(f * 8 + w, o);
const bytes = (f, b, o) => { key(f, 2, o); varint(b.length, o); for (const x of b) o.push(x); };
const text = s => [...new TextEncoder().encode(s)];
const zz = n => (n << 1) ^ (n >> 31);
const packed = arr => { const o = []; for (const v of arr) varint(v, o); return o; };
export const toTile = ([x, z]) => { const [lat, lon] = frame.toLatLon(x, z); return [Math.round((lonToTileX(lon, Z) - TX) * 4096), Math.round((latToTileY(lat, Z) - TY) * 4096)]; };
function geom(type, rings) {
  const o = []; let cx = 0, cy = 0;
  for (const r of rings) {
    const t = r.map(toTile);
    o.push(1 | (1 << 3), zz(t[0][0] - cx), zz(t[0][1] - cy)); [cx, cy] = t[0];
    o.push(2 | ((t.length - 1) << 3));
    for (const p of t.slice(1)) { o.push(zz(p[0] - cx), zz(p[1] - cy)); [cx, cy] = p; }
    if (type === 3) o.push(7 | (1 << 3));
  }
  return o;
}
function layer(name, feats) {
  const keys = [], vals = [], o = [];
  key(15, 0, o); varint(2, o); bytes(1, text(name), o);
  feats.forEach(([type, props, rings], id) => {
    const tags = [];
    for (const [k, v] of Object.entries(props)) {
      if (!keys.includes(k)) keys.push(k);
      let vi = vals.findIndex(e => e === v); if (vi < 0) { vals.push(v); vi = vals.length - 1; }
      tags.push(keys.indexOf(k), vi);
    }
    const f = []; key(1, 0, f); varint(id + 1, f); bytes(2, packed(tags), f); key(3, 0, f); varint(type, f); bytes(4, packed(geom(type, rings)), f);
    bytes(2, f, o);
  });
  for (const k of keys) bytes(3, text(k), o);
  for (const v of vals) {
    const e = [];
    if (typeof v === 'string') bytes(1, text(v), e);
    else if (Number.isInteger(v) && v >= 0) { key(5, 0, e); varint(v, e); }
    else { key(3, 1, e); const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); e.push(...b); }
    bytes(4, e, o);
  }
  key(5, 0, o); varint(4096, o);
  return o;
}
export const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const BUILDING = rect(100, -40, 122, -20), LAKE = rect(220, 160, 420, 360), WOOD = rect(-520, 120, -220, 420);
export const tileBytes = (() => {
  const o = [];
  bytes(3, layer('transportation', [
    [2, { class: 'primary' }, [[[-760, 0], [-300, 0], [0, 0], [400, 0], [760, 0]]]],
    [2, { class: 'track' }, [[[-60, 0], [-60, -300], [-200, -650]]]],
    [2, { class: 'rail' }, [[[-760, 50], [760, 50]]]],
  ]), o);
  bytes(3, layer('building', [[3, { render_height: 12.5 }, [BUILDING]], [3, { render_height: 30 }, [[[150, -60], [190, -60], [190, -30], [170, -30], [170, -45], [150, -45]]]]]), o);
  bytes(3, layer('water', [[3, { class: 'lake' }, [LAKE]]]), o);
  bytes(3, layer('landcover', [[3, { class: 'wood', subclass: 'forest' }, [WOOD]], [3, { class: 'grass' }, [rect(0, 500, 100, 600)]]]), o);
  return new Uint8Array(o);
})();

export const VECTOR_TEMPLATE = 'https://tiles.test/v/{z}/{x}/{y}.pbf';
export function fakeFetch(seen = []) {
  const ok = body => ({ ok: true, status: 200, arrayBuffer: async () => (typeof body === 'string' ? new TextEncoder().encode(body) : body).buffer });
  return async function fetchImpl(url) {
    seen.push(url);
    if (url === URLS.tilejson) return ok(JSON.stringify({ tiles: [VECTOR_TEMPLATE], maxzoom: 14 }));
    let m = url.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return ok(JSON.stringify({ z: +m[1], x: +m[2], y: +m[3] }));
    m = url.match(/tiles\.test\/v\/(\d+)\/(\d+)\/(\d+)\.pbf$/);
    if (m && +m[2] === TX && +m[3] === TY) return ok(tileBytes.slice());
    return { ok: false, status: 404 };
  };
}
