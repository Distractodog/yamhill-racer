// Off the main thread for minimapdetail.js: { id, base, key: 'tx_tz', tile (m), size (px), track } → { id, image, water } (or { id, error }).
// image: the tile's street picture, 1 m per pixel (phones 2 m) (maptilepaint.js), from files the world streams anyway.
// water: its outlines (maptilepaint.js waterOutlines) for the calm close-up map, or null for a dry tile.
import { groundFile, gunzip } from './tilepack.js';
import { decodeGeometry } from './geometrycodec_v3.js';
import { tidyCampus } from './campusleftovers.js';
import { paintStreets, waterNeighbours, waterOutlines } from './maptilepaint.js';
import { traceWater, WATER } from './minimapdetail.js';
let trackImage = null;                 // the campus running track: a model, not in the tile files
const read = async url => { const r = await fetch(url); if (!r.ok) throw Error(`${url}: ${r.status}`); return r; };
const picture = async url => createImageBitmap(await (await read(url)).blob());
const unpack = async url => gunzip(await (await read(url)).arrayBuffer());
// surface classes of the last few tiles: a river's outline also needs the tiles it flows on into
const surfaces = new Map();
function surfaceOf(base, key) {
  const url = `${base}tiles/${key}/surface.bin.gz`, got = surfaces.get(url) || unpack(url).then(b => new Uint8Array(b));
  surfaces.delete(url); surfaces.set(url, got); got.catch(() => surfaces.delete(url));
  if (surfaces.size > 6) surfaces.delete(surfaces.keys().next().value);
  return got;
}

let available;
self.onmessage = async ({ data: { id, base, key, tile: T, size = T, track, available: keys } }) => {
  if (keys) { available = new Set(keys); return; }
  try {
    const dir = `${base}tiles/${key}/`, [tx, tz] = key.split('_').map(Number), x0 = tx * T - T / 2, z0 = tz * T - T / 2;
    const onTrack = track && track.x < x0 + T && track.x + track.w > x0 && track.z < z0 + T && track.z + track.h > z0;
    if (onTrack) trackImage ||= picture(base + track.file).catch(e => { trackImage = null; throw e; });
    const [ground, surface, json, run] = await Promise.all([picture(dir + groundFile(3)), surfaceOf(base, key),
      unpack(dir + 'tile.json.gz'), onTrack ? trackImage : null]);
    const canvas = new OffscreenCanvas(size, size), ctx = canvas.getContext('2d', { willReadFrequently: true });   // painted on the CPU: the GPU is busy drawing the map
    ctx.scale(size / T, size / T); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(ground, 0, 0, T, T); ground.close();
    const around = new Map([['0,0', surface]]);      // off the map or not loading: the water just ends there
    await Promise.all(waterNeighbours(surface).map(async ([dx, dz]) => {
      const next = `${tx + dx}_${tz + dz}`;
      if (available.has(next)) around.set(`${dx},${dz}`, await surfaceOf(base, next).catch(() => null));
    }));
    const loops = waterOutlines((dx, dz) => around.get(`${dx},${dz}`)), water = loops.length ? loops : null;
    if (water) { ctx.fillStyle = WATER; ctx.beginPath(); traceWater(ctx, water); ctx.fill(); }
    ctx.translate(-x0, -z0);
    paintStreets(ctx, tidyCampus(decodeGeometry(JSON.parse(new TextDecoder().decode(json)))));
    if (run) ctx.drawImage(run, track.x, track.z, track.w, track.h);
    const image = canvas.transferToImageBitmap();
    self.postMessage({ id, image, water }, [image, ...loops.map(l => l.buffer)]);
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
