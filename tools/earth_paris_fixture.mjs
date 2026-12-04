// Real-data fixtures for the Earth world: zoom-14 Terrarium PNGs and OpenFreeMap vector tiles around the Eiffel Tower
// (tools/fixtures/earth/paris, x 8295–8297, y 5635–5637) served by a fake fetch; other tiles are 404 (flat fallback).
import { readFileSync, existsSync } from 'node:fs';
import { URLS } from '../game/src/earth/earthsource.js';
import { decodePNG } from './png_decode.mjs';

export const PARIS = { lat: 48.8584, lon: 2.2945 };
const DIR = new URL('./fixtures/earth/paris/', import.meta.url);
const TEMPLATE = readFileSync(new URL('tile_url.txt', DIR), 'utf8').trim();
const vectorRe = new RegExp(`^${TEMPLATE.replace(/[.?]/g, '\\$&').replace('{z}', '(\\d+)').replace('{x}', '(\\d+)').replace('{y}', '(\\d+)')}$`);

export function parisFetch(seen = []) {
  const ok = b => ({ ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) });
  const file = name => { const u = new URL(name, DIR); return existsSync(u) ? ok(readFileSync(u)) : { ok: false, status: 404 }; };
  return async url => {
    seen.push(url);
    if (url === URLS.tilejson) return ok(Buffer.from(JSON.stringify({ tiles: [TEMPLATE], maxzoom: 14 })));
    let m = url.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return file(`terrain_${m[1]}_${m[2]}_${m[3]}.png`);
    // optional Sentinel-2 cloudless tiles converted to PNG (imagery_z_x_y.png; none are checked in yet)
    m = url.match(/s2cloudless_3857\/default\/g\/(\d+)\/(\d+)\/(\d+)\.jpg$/);
    if (m) return file(`imagery_${m[1]}_${m[3]}_${m[2]}.png`);
    m = url.match(vectorRe);
    if (m) return file(`vector_${m[1]}_${m[2]}_${m[3]}.pbf`);
    return { ok: false, status: 404 };
  };
}
export const decodeImage = buf => decodePNG(new Uint8Array(buf));
