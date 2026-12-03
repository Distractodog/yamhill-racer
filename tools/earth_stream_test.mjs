// Earth streaming at aircraft speed (offline fixture data with a simulated network delay): a point flies level at the
// fighter's 1,733 km/h and the stealth's 2,170 km/h over a fresh world; every frame the ground under it must be built
// (loadedAt). Builds run on this thread here (in the browser a worker), so frames stall while a cell builds.
//   ~/argus-runs/.heavy/heavy node tools/earth_stream_test.mjs        (~30 s)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEarthWorld } from '../game/src/earth/earthworld.js';
import { LAT, LON, decodeImage, fakeFetch } from './earth_fixture.mjs';

const DELAY = Number(process.env.EARTH_DELAY_MS || 400), SECONDS = Number(process.env.EARTH_FLIGHT_S || 12);
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
for (const [name, kmh, heading] of [['fighter', 1733, 0.5], ['stealth', 2170, 2.2]]) {
  const inner = fakeFetch(), fetchImpl = async u => { await wait(DELAY); return inner(u); };
  const world = await createEarthWorld({ lat: LAT, lon: LON, name, fetchImpl, decodeImage, imagery: false, log() {} });
  const p = new THREE.Vector3();
  for (let i = 0; i < 2000 && (i < 2 || world.pendingTiles() > 0); i++) { world.update(p); await wait(5); }
  const v = kmh / 3.6, vx = Math.sin(heading) * v, vz = Math.cos(heading) * v;
  let frames = 0, missing = 0, slow = 0, last = performance.now();
  const t0 = last;
  for (;;) {
    const now = performance.now(), t = (now - t0) / 1000; if (t > SECONDS) break;
    if (now - last > 50) slow++; last = now;
    p.set(vx * t, 2500, vz * t);
    world.update(p); frames++;
    if (!world.loadedAt(p.x, p.z)) missing++;
    await wait(16);
  }
  const flown = Math.hypot(p.x, p.z);
  console.log(`${name} ${kmh} km/h at 2,500 m, ${SECONDS} s: ${frames} frames, ${missing} over unbuilt ground, ${slow} > 50 ms, ` +
    `flew ${(flown / 1000).toFixed(1)} km, ${world.loadedTiles()} cells built, ${world.pendingTiles()} pending`);
  if (missing) failed = true;
  world.dispose();
}
assert.ok(!failed, 'the ground under the aircraft is always built');
console.log('earth stream test: PASS');
