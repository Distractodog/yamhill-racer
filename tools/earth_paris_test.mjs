// Earth world on real data (tools/fixtures/earth/paris: zoom-14 Terrarium PNGs + OpenFreeMap vector tiles around the
// Eiffel Tower, served offline): road strips lie flush on the graded ground (bridges excepted), no ground spikes, and a
// car follows real streets for 30 s with a simple steering bot, never more than 1.5 m above the ground, never flipped.
//   node tools/earth_paris_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { createEarthWorld } from '../game/src/earth/earthworld.js';
import { ASPHALT } from '../game/src/earth/features.js';
import { parisFetch, decodeImage, PARIS } from './earth_paris_fixture.mjs';

const COVER = 2000;                     // m around the tower that the fixture tiles cover (with every cell margin)
const tick = () =>new Promise(r => setImmediate(r));
const world = await createEarthWorld({ ...PARIS, name: 'Paris', fetchImpl: parisFetch(), decodeImage, imagery: false, log() {} });
const origin = new THREE.Vector3(0, 0, 0);
for (let i = 0; i < 4000 && (i < 2 || world.pendingTiles() > 0); i++) { world.update(origin); await tick(); }
world.update(origin);
assert.equal(world.pendingTiles(), 0, 'cells around the tower built');
for (let i = 0; i < 1000 && world.pendingViews(); i++) world.update(origin);   // views are attached a few parts per frame
assert.equal(world.pendingViews(), 0, 'cells around the tower attached');
const info = world.cellInfo(0, 0);
assert.equal(info.missing.terrain + info.missing.vector, 0, 'all fixture tiles used');
console.log(`Eiffel Tower cell built in ${info.buildCpuMs.toFixed(0)} ms CPU (${info.buildMs.toFixed(0)} ms wall) after its data (features ${world.cellRoads(0, 0).length} road pieces)`);
// CPU time of the build, not wall time: a busy machine stretches the wall clock, not the work
assert.ok(info.buildCpuMs < 2000, `cell build ≤ 2 s CPU (${info.buildCpuMs.toFixed(0)} ms)`);

// a mesh's triangles as [x, y, z] × 3 each (roads, bridges and buildings are indexed)
const triangles = g => {
  const p = g.attributes.position.array, ix = g.index?.array; if (!ix) return p;
  const out = new Float32Array(ix.length * 3); for (let i = 0; i < ix.length; i++) out.set(p.subarray(ix[i] * 3, ix[i] * 3 + 3), i * 3);
  return out;
};
// road strips flush with the ground: triangle centroids and edge midpoints vs terrainAt (bridges and the ground
// within 16 m of a bridge deck, where approaches meet decks, are excepted)
{
  let n = 0, off = 0, worst = 0, at = null, cellsChecked = 0;
  for (let cj = -1; cj <= 1; cj++) for (let ci = -1; ci <= 1; ci++) {
    const cell = world.group.children.find(g => g.name === `earth-cell-${ci}_${cj}`); if (!cell) continue;
    cellsChecked++;
    const roads = triangles(cell.children.find(o => o.name === 'earth-roads').geometry);
    const near = new Set(), bridges = cell.children.find(o => o.name === 'earth-bridges')?.geometry.attributes.position.array || [];
    const bk = (x, z) => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
    for (let i = 0; i < bridges.length; i += 3) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add(bk(bridges[i] + a * 16, bridges[i + 2] + b * 16));
    const R = roads, ox = cell.position.x, oz = cell.position.z;
    for (let t = 0; t < R.length; t += 9) for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
      const x = a * R[t] + b * R[t + 3] + c * R[t + 6], y = a * R[t + 1] + b * R[t + 4] + c * R[t + 7], z = a * R[t + 2] + b * R[t + 5] + c * R[t + 8];
      if (near.has(bk(x, z)) || Math.abs(x + ox) > COVER || Math.abs(z + oz) > COVER) continue;
      const d = y - world.terrainAt(x + ox, z + oz); n++;
      if (Math.abs(d) > 0.15) off++;
      if (Math.abs(d) > worst) { worst = Math.abs(d); at = [x + ox, z + oz, d]; }
    }
  }
  console.log(`road strips: ${n} samples over ${cellsChecked} cells, ${off} more than 0.15 m off the ground, worst ${worst.toFixed(2)} m at ${at.map(v => v.toFixed(0))}`);
  assert.ok(n > 100000 && worst <= 0.15, 'road strips flush with the ground');
}
// bridges: decks are drawn (and driven) above the ground, which never pokes through them
{
  let decks = 0, through = 0, high = 0;
  for (const cell of world.group.children) {
    const b = cell.children.find(o => o.name === 'earth-bridges'); if (!b) continue;
    const P = triangles(b.geometry);
    for (let t = 0; t < P.length; t += 9) {
      if (Math.abs(P[t + 1] - P[t + 4]) > 0.5 || Math.abs(P[t + 1] - P[t + 7]) > 0.5) continue;          // deck edges
      const x = (P[t] + P[t + 3] + P[t + 6]) / 3 + cell.position.x, z = (P[t + 2] + P[t + 5] + P[t + 8]) / 3 + cell.position.z;
      const y = (P[t + 1] + P[t + 4] + P[t + 7]) / 3, d = world.terrainAt(x, z) - y;
      decks++; if (d > 0.05) through++;
      if (Math.abs(world.heightAt(x, z, y) - y) > 0.2) high++;          // what a wheel on the drawn deck stands on
    }
  }
  console.log(`bridges: ${decks} deck triangles, ground through ${through}, physics off the drawn deck at ${high}`);
  assert.ok(decks > 50 && through / decks < 0.01 && high / decks < 0.01, 'ground stays under the bridge decks, which are solid');
}
// no spikes: the graded ground under the road network never steps more than the raw slope allows
{
  let worst = 0, at = null, spike = 0, spikeAt = null;
  const g = (x, z) => world.terrainAt(x, z), deck = (x, z) => world.heightAt(x, z) - g(x, z) > 0.05;
  // (the ground within a grid cell of a bridge deck is shaped by the deck: excepted like the deck itself)
  const street = (x, z) => world.surfaceAt(x, z) === ASPHALT && !deck(x, z) && !deck(x + 12, z) && !deck(x - 12, z) && !deck(x, z + 12) && !deck(x, z - 12)
    && !deck(x + 8, z + 8) && !deck(x - 8, z - 8) && !deck(x - 8, z + 8) && !deck(x + 8, z - 8);
  for (let z = -COVER; z < COVER; z += 2) for (let x = -COVER; x < COVER; x += 2) {
    if (!street(x, z) || !street(x + 2, z) || !street(x, z + 2)) continue;     // bridge decks have edges
    const s = Math.max(Math.abs(g(x + 2, z) - g(x, z)), Math.abs(g(x, z + 2) - g(x, z)));
    if (s > worst) { worst = s; at = [x, z]; }
    // a spike: a point well off the line through its neighbours 2 m either side
    if (street(x - 2, z) && street(x, z - 2)) {
      const k = Math.max(Math.abs(g(x, z) - (g(x - 2, z) + g(x + 2, z)) / 2), Math.abs(g(x, z) - (g(x, z - 2) + g(x, z + 2)) / 2));
      if (k > spike) { spike = k; spikeAt = [x, z]; }
    }
  }
  console.log(`streets: steepest 2 m step ${worst.toFixed(2)} m at ${at}, worst spike ${spike.toFixed(2)} m at ${spikeAt}`);
  assert.ok(worst < 0.8 && spike < 0.25, 'no steps or spikes on the streets');
}

// a route along real streets from the spawn: chain road pieces end to end, straightest continuation first
function route(start, length) {
  const pieces = [];
  for (let cj = -1; cj <= 1; cj++) for (let ci = -1; ci <= 1; ci++) for (const r of world.cellRoads(ci, cj)) if (r.cls === ASPHALT && r.w >= 6) pieces.push(r);
  const used = new Set(), path = [];
  let cur = pieces.reduce((b, r) => { const d = Math.min(...r.pts.map(p => Math.hypot(p[0] - start[0], p[1] - start[1]))); return d < b.d ? { r, d } : b; }, { d: Infinity }).r;
  let pts = cur.pts, total = 0;
  while (cur && total < length) {
    used.add(cur);
    for (const p of pts) { if (path.length) total += Math.hypot(p[0] - path.at(-1)[0], p[1] - path.at(-1)[1]); path.push(p); }
    const e = path.at(-1), prev = path.at(-3) || path[0], hx = e[0] - prev[0], hz = e[1] - prev[1];
    let best = null, bs = -Infinity;
    for (const r of pieces) {
      if (used.has(r)) continue;
      for (const rev of [false, true]) {
        const q = rev ? [...r.pts].reverse() : r.pts;
        if (Math.hypot(q[0][0] - e[0], q[0][1] - e[1]) > 1.5 || q.length < 2) continue;
        const nx = q[Math.min(2, q.length - 1)][0] - q[0][0], nz = q[Math.min(2, q.length - 1)][1] - q[0][1];
        const s = (hx * nx + hz * nz) / (Math.hypot(hx, hz) * Math.hypot(nx, nz) || 1);
        if (s > bs) { bs = s; best = [r, q]; }
      }
    }
    if (!best || bs < 0) break;
    [cur, pts] = best;
  }
  return { path, total };
}

// the steering bot: follows a polyline at about 47 km/h for up to `seconds` (a run ends at a building wall: what a
// crash does is the car's business, this test is about the ground)
const dt = 1 / 120, car = new Car(world, { ...TUNING_DEFAULTS });
let wall = false;
const collide = car.collideBuildings.bind(car), was = new THREE.Vector3();
car.collideBuildings = () => { was.copy(car.pos); collide(); if (was.distanceToSquared(car.pos) > 1e-10) wall = true; };
async function drive(path, seconds, label, vmax = 13) {
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), input = { throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false };
  car.reset(path[0][0], path[0][1], Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]));
  let k = 0, high = 0, minUp = 1, dist = 0, airborne = 0, maxY = -Infinity; wall = false;
  for (let i = 0; i < seconds / dt; i++) {
    const x = car.pos.x, z = car.pos.z;
    while (k + 1 < path.length && Math.hypot(path[k][0] - x, path[k][1] - z) < 8 + 0.4 * car.vel.length()) k++;
    if (k + 1 >= path.length) break;
    fwd.set(0, 0, 1).applyQuaternion(car.quat);
    const tx = path[k][0] - x, tz = path[k][1] - z, cross = fwd.x * tz - fwd.z * tx;
    input.steer = Math.max(-1, Math.min(1, cross / Math.max(4, Math.hypot(tx, tz)) * 2.5));
    const v = car.vel.length(); input.throttle = v < vmax ? 1 : 0; input.brake = v > vmax + 2 ? 0.4 : 0;
    world.update(car.pos);
    car.savePrev(); car.step(dt, input);
    assert.ok([...car.pos, ...car.vel, ...car.quat].every(Number.isFinite), 'finite');
    dist += Math.hypot(car.pos.x - x, car.pos.z - z);
    if (wall) { label += ` (stopped: hit a building at ${(car.vel.length() * 3.6).toFixed(0)} km/h)`; break; }
    high = Math.max(high, car.pos.y - world.heightAt(car.pos.x, car.pos.z, car.pos.y));
    maxY = Math.max(maxY, car.pos.y);
    if (!car.wheels.some(w => w.contact)) airborne++;
    minUp = Math.min(minUp, up.set(0, 1, 0).applyQuaternion(car.quat).y);
    if (i % 120 === 0) await tick();
  }
  console.log(`${label}: ${dist.toFixed(0)} m, highest ${high.toFixed(2)} m above the ground, ${airborne} airborne steps, min upright ${minUp.toFixed(2)}`);
  assert.ok(high <= 1.5 && airborne < 0.03 * seconds / dt, `${label}: never launched`);
  assert.ok(minUp > 0.5, `${label}: never flipped`);
  return { dist, maxY };
}

const sp = world.spawnPoint();
const { path, total } = route(sp, 600);
console.log(`route: ${path.length} points, ${total.toFixed(0)} m of streets from the spawn (${sp[0].toFixed(0)}, ${sp[1].toFixed(0)})`);
assert.ok(total > 300, 'a long enough route');
assert.ok((await drive(path, 30, 'car 30 s on the streets')).dist > 250, 'drove the route');
// the browser finding: full throttle straight on from the spawn for 10 s (it used to be launched off the ground)
{
  const line = Array.from({ length: 200 }, (_, i) => [sp[0] + 10 * i * Math.sin(sp[2]), sp[1] + 10 * i * Math.cos(sp[2])]);
  await drive(line, 10, 'car 10 s flat out from the spawn', 100);
}
// across the longest road bridge (the Seine): the car stays up on the deck
{
  let best = null, bl = 0;
  for (let cj = -1; cj <= 1; cj++) for (let ci = -1; ci <= 1; ci++) for (const r of world.cellRoads(ci, cj)) {
    if (!r.bridge || r.cls !== ASPHALT) continue;
    const L = Math.hypot(r.pts.at(-1)[0] - r.pts[0][0], r.pts.at(-1)[1] - r.pts[0][1]); if (L > bl) { bl = L; best = r; }
  }
  const P = best.pts, a = P[0], b = P.at(-1), ux = (b[0] - a[0]) / bl, uz = (b[1] - a[1]) / bl;
  const path = [[a[0] - 40 * ux, a[1] - 40 * uz], ...P, [b[0] + 30 * ux, b[1] + 30 * uz]];
  // the deck a wheel track 1.5 m off the centre line meets: smooth (no staircase at the segment joints)
  let p1 = null, p2 = null, kink = 0;
  for (let s = 0; s <= bl; s += 0.5) {
    const h = world.heightAt(a[0] + ux * s - uz * 1.5, a[1] + uz * s + ux * 1.5, 1e9);
    if (p2 !== null) kink = Math.max(kink, Math.abs(h - 2 * p1 + p2));
    p2 = p1; p1 = h;
  }
  assert.ok(kink < 0.25, `smooth deck (kink ${kink.toFixed(2)} m)`);
  const deckTop = Math.max(...best.y), under = Math.min(...P.map(([x, z]) => world.terrainAt(x, z)));
  const { maxY } = await drive(path, 20, `car across a ${bl.toFixed(0)} m bridge (deck up to ${deckTop.toFixed(1)} m, ground under it ${under.toFixed(1)} m)`);
  assert.ok(maxY > deckTop - 0.5, 'drove over the deck, not under it');
}
world.dispose();
console.log('earth paris test: PASS');
