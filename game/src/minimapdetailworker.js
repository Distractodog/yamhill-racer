// Off the main thread for minimapdetail.js: { id, base, key: 'tx_tz', tile (m), track } → { id, image, water } (or { id, error }).
// image: the tile's street picture, 1 m per pixel (maptilepaint.js), from files the world streams anyway.
// water: { x, y, image } only the water, for the calm close-up map, or null.
import { gunzip } from './tilepack.js';
import { decodeGeometry } from './geometrycodec_v3.js';
import { paintStreets, waterPixels } from './maptilepaint.js';
let trackImage = null;                 // the campus running track: a model, not in the tile files
const read = async url => { const r = await fetch(url); if (!r.ok) throw Error(`${url}: ${r.status}`); return r; };
const picture = async url => createImageBitmap(await (await read(url)).blob());
const unpack = async url => gunzip(await (await read(url)).arrayBuffer());

self.onmessage = async ({ data: { id, base, key, tile: T, track } }) => {
  try {
    const dir = `${base}tiles/${key}/`, [tx, tz] = key.split('_').map(Number), x0 = tx * T - T / 2, z0 = tz * T - T / 2;
    const onTrack = track && track.x < x0 + T && track.x + track.w > x0 && track.z < z0 + T && track.z + track.h > z0;
    if (onTrack) trackImage ||= picture(base + track.file).catch(e => { trackImage = null; throw e; });
    const [ground, surface, json, run] = await Promise.all([picture(dir + 'ground.webp'), unpack(dir + 'surface.bin.gz'),
      unpack(dir + 'tile.json.gz'), onTrack ? trackImage : null]);
    const canvas = new OffscreenCanvas(T, T), ctx = canvas.getContext('2d', { willReadFrequently: true });   // painted on the CPU: the GPU is busy drawing the map
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(ground, 0, 0, T, T); ground.close();
    const wet = waterPixels(new Uint8Array(surface));
    const water = wet && { x: wet.x, y: wet.y, image: await createImageBitmap(new ImageData(wet.pixels, wet.w, wet.h)) };
    if (water) ctx.drawImage(water.image, water.x, water.y);
    ctx.translate(-x0, -z0);
    paintStreets(ctx, decodeGeometry(JSON.parse(new TextDecoder().decode(json))));
    if (run) ctx.drawImage(run, track.x, track.z, track.w, track.h);
    const image = canvas.transferToImageBitmap();
    self.postMessage({ id, image, water }, water ? [image, water.image] : [image]);
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
