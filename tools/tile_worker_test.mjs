// Exercise the browser message boundary, including transferred buffers, without a renderer.
// Run through the heavy gate. Optional args are tile names.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeTileData } from '../game/src/data.js';
import { readTileRaw, decodeTileSteps } from '../game/src/tilepack.js';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { createTileWorkers } from '../game/src/tileworkers.js';
import { createTileQueue } from '../game/src/tilequeue.js';

const drain = steps => {
  let r;
  do { r = steps.next(); } while (!r.done);
  return r.value;
};
let release;
const seen = [];
const q = createTileQueue({
  fetch: () => null,
  *build(job) {
    if (job.k === 'waiting') return yield new Promise(resolve => { release = resolve; });
    return 'other';
  },
  finish: (_, result) => seen.push(result),
});
await q.start('waiting'); await q.start('other');
q.update(100);
assert.deepEqual(seen, ['other']);
assert.equal(q.pending(), 1);
release('done'); await Promise.resolve(); q.update(100);
assert.deepEqual(seen, ['other', 'done']);
assert.equal(q.pending(), 0);

globalThis.self = {};
await import('../game/src/tileworker.js');
globalThis.Worker = class {
  postMessage(message) {
    self.postMessage = (value, transfer) => this.onmessage({ data: structuredClone(value, { transfer }) });
    self.onmessage({ data: structuredClone(message) });
  }
};
const workers = createTileWorkers();
const W = JSON.parse(fs.readFileSync('game/assets/world.json'));
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['0_0', '10_-6', '0_-10']) {
  const [tx, tz] = name.split('_').map(Number);
  const raw = await readTileRaw(file => {
    const b = fs.readFileSync('game/assets/tiles/' + name + '/' + file);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }, W.packed);
  const decoded = await workers.decode(raw);
  assert.deepEqual(decoded, drain(decodeTileSteps(raw)));
  const td = makeTileData(W, tx, tz, decoded);
  const actual = await workers.meshes(td, W);
  assert.deepEqual(actual, drain(tileMeshes(td, W)));
  console.log('PASS', name, actual.chunks.length, 'chunks', actual.roads.length, 'road batches', actual.buildingLods.length, 'town blocks');
}
