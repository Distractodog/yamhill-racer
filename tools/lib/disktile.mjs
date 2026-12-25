// Tiles straight from game/assets for Node checks: list them, decode one, build its queryable data.
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import { makeTileData } from '../../game/src/data.js';
import { applyStorefronts, STORE_TILES, storeFile } from '../../game/src/storefronts.js';
import { readTileRaw, decodeTileSteps } from '../../game/src/tilepack.js';

export const ASSETS = process.env.YR_ASSETS ? pathToFileURL(process.env.YR_ASSETS + '/') : new URL('../../game/assets/', import.meta.url);
export const W = JSON.parse(fs.readFileSync(new URL('world.json', ASSETS)));
export const tileNames = () => W.tiles.map(([tx, tz]) => `${tx}_${tz}`);
export async function decodeTile(name) {
  const raw = await readTileRaw(file => {
    const b = fs.readFileSync(new URL(`tiles/${name}/${file}`, ASSETS));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }, W.packed);
  const steps = decodeTileSteps(raw); let r;
  while (!(r = steps.next()).done);
  return r.value;
}
export async function loadTile(name) {
  const [tx, tz] = name.split('_').map(Number);
  const td = makeTileData(W, tx, tz, await decodeTile(name)), town = STORE_TILES.get(name), stores = town && new URL(storeFile(town), ASSETS);
  if (town && fs.existsSync(stores)) applyStorefronts(td, JSON.parse(fs.readFileSync(stores)));      // as world.js does
  return td;
}
// `node script.mjs --part 0/4` takes every fourth tile, so four processes share a sweep over the map.
export function myShare(names, arg = process.argv) {
  const at = arg.indexOf('--part'); if (at < 0) return names;
  const [i, n] = arg[at + 1].split('/').map(Number);
  return names.filter((_, k) => k % n === i);
}
