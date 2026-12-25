// Exercise the browser message boundary, including transferred buffers, without a renderer.
// Run through the heavy gate. Optional args are tile names.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeTileData } from '../game/src/data.js';
import { applyStorefronts, STORE_TILES, storeFile } from '../game/src/storefronts.js';
import { readTileRaw, decodeTileSteps } from '../game/src/tilepack.js';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { createTileWorkers } from '../game/src/tileworkers.js';
import { createTileQueue, HOLD } from '../game/src/tilequeue.js';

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
  if (STORE_TILES.has(name)) applyStorefronts(td, JSON.parse(fs.readFileSync(new URL('../game/assets/' + storeFile(STORE_TILES.get(name)), import.meta.url))));      // as world.js does
  const actual = await workers.meshes(td, W);
  assert.deepEqual(actual, drain(tileMeshes(td, W)));
  console.log('PASS', name, actual.chunks.length, 'chunks', actual.roads.length, 'road batches', actual.buildingLods.length, 'town blocks');
}

// Cancelling: a tile nobody wants any more frees its slot at once, in every phase, without counting as a failure.
{
  const freed = [], done = [], warned = [];
  let arrive, reply;
  const c = createTileQueue({
    fetch: job => job.k === 'download' ? new Promise(resolve => { arrive = resolve; }) : { data: null, img: [] },
    *build(job) {
      job.partial = job.k;
      if (job.k === 'worker') yield new Promise(resolve => { reply = resolve; });
      if (job.k === 'held') yield HOLD;
      yield 'step'; return job.k;
    },
    finish: job => done.push(job.k), free: job => freed.push(job.partial ?? job.img), warn: (...a) => warned.push(a),
  });
  const download = c.start('download');
  await c.start('worker'); await c.start('held'); await c.start('kept');
  const jobs = [...c.active.values()];
  c.update(100, job => ['worker', 'held', 'kept'].indexOf(job.k));
  for (const k of ['download', 'worker', 'held']) { const job = c.active.get(k); c.cancel(job); c.cancel(job); assert(job.abort.signal.aborted); }
  assert.equal(c.pending(), 0);
  arrive({ data: null, img: 'late bitmaps' }); reply('late'); await download; await Promise.resolve();
  for (let i = 0; i < 5; i++) c.update(100);
  assert.deepEqual(done, ['kept']);
  assert.deepEqual(freed, [undefined, 'worker', 'held', 'late bitmaps']);
  assert(c.pending() === 0 && !warned.length && jobs.every(job => !job.failed) && c.canStart('download'), 'cancelled tiles may load again at once');
  console.log('PASS cancelled tiles: slot free, bitmaps closed, late replies ignored, no retry delay');
}
// HOLD ends a job's turn for this frame; the others go on.
{
  const order = [];
  const h = createTileQueue({ fetch: () => null, *build(job) { order.push(job.k + 1); if (job.k === 'a') yield HOLD; order.push(job.k + 2); return true; }, finish: () => {} });
  await h.start('a'); await h.start('b');
  h.update(100, job => job.k === 'a' ? 0 : 1); assert.deepEqual(order, ['a1', 'b1', 'b2']);
  h.update(100); assert.deepEqual(order, ['a1', 'b1', 'b2', 'a2']);
}
// Worker lanes: upgrades only use the second worker, so the tile ahead is decoded at once; cancelled requests are never sent.
{
  const sent = [];
  globalThis.Worker = class { constructor() { sent.push(this.log = []); } postMessage(m) { this.log.push([m.id, m.raw || 'mesh ' + m.td.tx]); this.last = m.id; } };
  const w = createTileWorkers(), td = tx => ({ tx, roads: [], buildings: [], sourcePaths: [] }), previous = {};
  const gone = { previous };
  w.meshes(td(1), W, { previous }); const dropped = w.meshes(td(2), W, gone); w.meshes(td(3), W, { previous });
  assert.deepEqual(sent.map(l => l.map(m => m[1])), [['mesh 1']]);
  w.decode('ahead', null, W, {}); w.decode('next', null, W, {});
  assert.deepEqual(sent.map(l => l.map(m => m[1])), [['mesh 1'], ['ahead']]);
  gone.cancelled = true;
  const finish = i => workersOf[i].onmessage({ data: { id: workersOf[i].last, value: 1 } });
  const workersOf = [];
  globalThis.Worker = class extends Worker { constructor() { super(); workersOf.push(this); } };
  const v = createTileWorkers();
  v.meshes(td(1), W, { previous }); const skip = v.meshes(td(2), W, gone); v.meshes(td(3), W, { previous }); v.decode('ahead', null, W, {});
  finish(0); assert.equal(await skip, null); assert.deepEqual(workersOf[0].log.map(m => m[1]), ['mesh 1', 'mesh 3']);
  finish(1); v.meshes(td(4), W, {}); assert.deepEqual(workersOf[1].log.map(m => m[1]), ['ahead', 'mesh 4'], 'tiles loaded straight to full use both workers');
  void dropped;
  console.log('PASS worker lanes: decode first, one worker for upgrades, cancelled work never sent');
}

// The aerial picture (aerialpaint.js) without a canvas: water exactly where the tile's own water is, crowns on trees.
{
  const { aerialPaint, AERIAL_PX: N, AERIAL_WATER } = await import('../game/src/aerialpaint.js');
  const blank = new Proxy({}, { get: (_, k) => k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(N * N * 4) }) : () => {}, set: () => true });
  globalThis.OffscreenCanvas = class { getContext() { return blank; } };
  const raw = await readTileRaw(file => {
    const b = fs.readFileSync('game/assets/tiles/2_-10/' + file);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }, W.packed);
  const decoded = drain(decodeTileSteps(raw)), trees = new Float32Array(decoded.tbuf);
  const treeless = drain(aerialPaint(W, 2, -10, { ...decoded, tbuf: new ArrayBuffer(0) }, [{}]));
  const picture = drain(aerialPaint(W, 2, -10, decoded, [{}]));
  const td = makeTileData(W, 2, -10, decoded), m = W.tile / N;
  let wet = 0, wrong = 0;
  for (let i = 0; i < N; i += 5) for (let j = 0; j < N; j += 5) {
    const x = td.x0 + (j + .5) * m, z = td.z0 + (i + .5) * m, water = Number.isFinite(td.waterLevelAt(x, z));
    if (water) wet++;
    if (water !== (treeless[(i * N + j) * 4 + 3] === AERIAL_WATER)) wrong++;
  }
  assert(wet > 2000 && wrong < wet * .03, `water in its real shape: ${wrong} of ${wet} sampled water pixels differ`);
  let crowns = 0;
  for (let t = 0; t < trees.length; t += 4) {
    const j = Math.floor((trees[t] - td.x0) / m), i = Math.floor((trees[t + 1] - td.z0) / m);
    if (picture[(i * N + j) * 4 + 3]) crowns++;
  }
  assert(crowns > trees.length / 4 * .999, 'every tree is in the picture');
  delete globalThis.OffscreenCanvas;
  assert.equal(drain(aerialPaint(W, 2, -10, decoded, [{}])), null);
  console.log('PASS aerial picture:', wet, 'water samples,', wrong, 'at a shore differ;', crowns, 'trees painted');
}
