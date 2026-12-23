// Compare packed worlds one tile at a time. Pass two asset directories, baseline first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeHeightsV3 } from '../game/src/heightcodec_v3.js';
import { decodeTrees } from '../game/src/treecodec_v3.js';
import { readTileData } from '../game/src/tilepack.js';
import { makeTileData } from '../game/src/data.js';
import { roadHalfWidth } from '../game/src/ramps.js';

const [base, candidate] = process.argv.slice(2);
const manifest = dir => JSON.parse(fs.readFileSync(dir + '/world.json'));
const world = manifest(base);
assert.deepEqual(manifest(candidate), world);
const { hm, hn } = world, edges = new Map();
let seams = 0, trees = 0, moved = 0, sum = 0, max = 0, distance = 0, height = 0;
let samples = 0, changes = 0, overrides = 0, added = 0, worst = 0;
const buffer = b => b.buffer.slice(b.byteOffset, b.byteOffset+b.byteLength);
for (const [tx, tz] of world.tiles) {
  const file = (dir, name) => fs.readFileSync(dir + '/tiles/' + tx + '_' + tz + '/' + name);
  for (const name of ['ground.avif', 'tile.json.gz', 'ponds.bin.gz', 'surface.bin.gz'])
    assert(file(base, name).equals(file(candidate, name)), name);
  const data = await readTileData(async name => buffer(file(candidate, name)), world.packed);
  const td = makeTileData(world, tx, tz, { ...data, tile: structuredClone(data.tile), hbuf: data.hbuf.slice(0) });
  const packed = new Float32Array(data.hbuf);
  const old = (name, decode) => new Float32Array(decode(buffer(gunzipSync(file(base, name + '.bin.gz')))));
  const before = old('height', decodeHeightsV3), original = old('trees', decodeTrees);
  assert.equal(original.length, td.trees.length);
  for (let i = 0; i < original.length; i += 4) {
    const t = td.trees;
    trees++;
    distance = Math.max(distance, Math.hypot(t[i]-original[i], t[i+1]-original[i+1]));
    height = Math.max(height, Math.abs(t[i+2]-original[i+2]));
    assert.equal(t[i+3], original[i+3]);
  }
  for (let i = 0; i < packed.length; i++) {
    const delta = Math.abs(packed[i]-before[i]);
    sum += delta;
    max = Math.max(max, delta);
    if (delta) moved++;
  }
  for (const [dx, dz] of [[0,1],[1,0],[-1,0],[0,-1]]) {
    const key = [2*tx+dx, 2*tz+dz].join(',');
    const row = new Float32Array(hn);
    for (let i = 0; i < hn; i++) {
      const x = hm + (dx ? (dx+1)*(hn-1)/2 : i);
      const z = hm + (dz ? (dz+1)*(hn-1)/2 : i);
      row[i] = packed[z*td.NN+x];
    }
    if (edges.has(key)) {
      assert.deepEqual(edges.get(key), row, key);
      edges.delete(key);
      seams++;
    } else edges.set(key, row);
  }
  // Replay the same mesh samples through the game's terrain query with the old grid.
  const points = [];
  for (const r of td.renderRoads) for (let i = 0; i < r.n; i++) for (const side of [-1,0,1]) {
    const d = side ? side*roadHalfWidth(r, i, side) : 0;
    const x = r.x[i]+d*r.lx[i], z = r.z[i]+d*r.lz[i], y = td.overlayAt(x,z);
    if (Number.isFinite(y)) points.push([x,z,y,td.terrainAt(x,z)]);
  }
  const baseline = makeTileData(world, tx, tz, { ...data, hbuf: before.buffer, tbuf: original.buffer });
  for (const [x,z,y,h] of points) {
    const oldH = baseline.terrainAt(x,z);
    samples++;
    const oldY = baseline.overlayAt(x,z);
    if (oldH > oldY) overrides++;
    if (oldH <= oldY && h > y) { added++; console.log("New overlap", {x,z,oldH,oldY,h,y}); }
    const delta = Math.abs(Math.max(y,h)-Math.max(oldY,oldH));
    if (delta) { changes++; if (changes < 6) console.log("Changed road", x,z,delta); }
    worst = Math.max(worst, delta);
  }
}
console.log({ tiles: world.tiles.length, seams, trees, distance, height, moved, max,
  mean: sum / (world.tiles.length*(hn+2*hm)**2), samples, changes, overrides, added, worst });
assert(distance === 0 && height <= .125 && max < .063);
assert.equal(added, 0);
assert.equal(changes, 0);
