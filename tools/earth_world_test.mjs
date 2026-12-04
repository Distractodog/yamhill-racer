// Earth Stage 1 world (game/src/earth): offline, with fixture data instead of the network (tools/earth_fixture.mjs:
// synthetic Terrarium tiles of a known hill, one hand-encoded vector tile, a fake fetch that records every URL).
// Proves height decoding, the MVT decoder, tile requests for a lat/lon, grading (roads on the ground), the query
// API (buildings, trees, water, surfaces), spawn on a road, a 20 s car drive and a solid building wall.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { createEarthWorld, URLS } from '../game/src/earth/earthworld.js';
import { lonToTileX, latToTileY, CELL } from '../game/src/earth/geo.js';
import { decodeTerrarium, makeHeightSampler } from '../game/src/earth/terrarium.js';
import { decodeVectorTile } from '../game/src/vendor/mvt.js';
import { buildCell, cpuMs, FINE_S } from '../game/src/earth/cellbuild.js';
import { roadProfile } from '../game/src/earth/features.js';
import { Z, TX, TY, LAT, LON, frame, ground, encodeHeight, decodeImage, toTile, tileBytes, BUILDING, rect, fakeFetch } from './earth_fixture.mjs';

{
  const rgba = new Uint8ClampedArray(16), hs = [0, -12.5, 8848.25, 123.75];
  hs.forEach((h, i) => encodeHeight(h, rgba, i * 4));
  const d = decodeTerrarium(rgba, 2, 2);
  hs.forEach((h, i) => assert.ok(Math.abs(d[i] - h) < 1 / 256 + 1e-9, `terrarium ${h} → ${d[i]}`));
  assert.equal(decodeTerrarium(new Uint8Array([128, 0, 0, 255]), 1, 1)[0], 0);
  // a failed tile: the sampler falls back to the loaded mean, never NaN
  const s = makeHeightSampler(frame, new Map([[`${TX}/${TY}`, null]]));
  assert.equal(s.sample(0, 0), 0);
  console.log('terrarium decode: ok');
}
{
  const t = decodeVectorTile(tileBytes);
  assert.deepEqual(Object.keys(t).sort(), ['building', 'landcover', 'transportation', 'water']);
  assert.equal(t.transportation.extent, 4096);
  assert.equal(t.transportation.features[0].props.class, 'primary');
  assert.equal(t.building.features[0].props.render_height, 12.5);
  assert.deepEqual(t.building.features[0].rings[0][0], toTile(BUILDING[0]));
  assert.equal(t.transportation.features[0].rings[0].length, 5);
  assert.deepEqual(Object.keys(decodeVectorTile(tileBytes, new Set(['water']))), ['water']);
  console.log('mvt decode: ok');
}

const seen = [], fetchImpl = fakeFetch(seen);
const t0 = performance.now();
const world = await createEarthWorld({ lat: LAT, lon: LON, name: 'fixture', fetchImpl, decodeImage, imagery: false, log() {} });
const info = world.cellInfo(0, 0);
console.log(`centre cell ready in ${(performance.now() - t0).toFixed(0)} ms (build ${info.buildCpuMs.toFixed(0)} ms CPU after data)`);
assert.ok(info.buildCpuMs < 2000, 'cell build ≤ 2 s CPU');

// streaming asked for exactly the zoom-14 tiles over the centre cell, at the documented URLs
{
  const want = world.cellTiles(0, 0);
  assert.ok(want.some(([x, y]) => x === TX && y === TY), 'origin tile requested');
  const half = CELL / 2 + 72;
  const [latN, lonW] = frame.toLatLon(-half, -half), [latS, lonE] = frame.toLatLon(half, half);
  const xs = [Math.floor(lonToTileX(lonW, Z)), Math.floor(lonToTileX(lonE, Z))], ys = [Math.floor(latToTileY(latN, Z)), Math.floor(latToTileY(latS, Z))];
  assert.equal(want.length, (xs[1] - xs[0] + 1) * (ys[1] - ys[0] + 1));
  for (const [x, y] of want) {
    assert.ok(x >= xs[0] && x <= xs[1] && y >= ys[0] && y <= ys[1], `tile ${x}/${y} in range`);
    assert.ok(seen.includes(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/${x}/${y}.png`), 'terrain URL');
    assert.ok(seen.includes(`https://tiles.test/v/14/${x}/${y}.pbf`), 'vector URL');
  }
  assert.equal(seen.filter(u => u === URLS.tilejson).length, 1, 'tilejson once');
  assert.ok(world.pendingTiles() > 0, 'neighbours queued');
  assert.ok(world.loadedAt(0, 0) && !world.loadedAt(CELL, 0) && !world.readyAround(0, 0), 'loadedAt / readyAround: only the built centre');
  console.log(`tile requests: ${want.length} z14 tiles for the centre cell (x ${xs.join('–')}, y ${ys.join('–')})`);
}

// heights: raw ground away from features, graded flat across the road, never buried or floating road mesh
{
  let worst = 0;
  for (const [x, z] of [[600, -600], [-700, 700], [500, -300], [-300, -500]]) worst = Math.max(worst, Math.abs(world.terrainAt(x, z) - ground(x, z)));
  assert.ok(worst < 0.3, `terrain matches the Terrarium hill (${worst.toFixed(3)} m)`);
  for (const x of [-500, -100, 250, 600]) {
    const c = world.terrainAt(x, 0);
    assert.ok(Math.abs(world.terrainAt(x, 4) - c) < 0.15 && Math.abs(world.terrainAt(x, -4) - c) < 0.15, `road bed flat across at x=${x}`);
    assert.equal(world.surfaceAt(x, 0), 3); assert.equal(world.surfaceAt(x, 3.5), 3);
  }
  assert.equal(world.surfaceAt(-60, -150), 4, 'track is gravel');
  assert.notEqual(world.surfaceAt(0, 50), 3, 'rail is not a road');
  assert.equal(world.surfaceAt(300, -300), 0, 'grass');
  const cell = world.group.children.find(g => g.name === 'earth-cell-0_0');
  const roads = cell.children.find(o => o.name === 'earth-roads').geometry.attributes.position;
  let low = 0, high = 0, n = 0;
  for (let i = 0; i < roads.count; i++) {
    const x = roads.getX(i) + cell.position.x, z = roads.getZ(i) + cell.position.z;
    if (Math.abs(x) > CELL / 2 - 2 || Math.abs(z) > CELL / 2 - 2) continue;
    const d = roads.getY(i) - world.terrainAt(x, z); n++;
    if (d < -0.02) low++; if (d > 0.3) high++;
  }
  assert.ok(n > 100 && low === 0 && high === 0, `road mesh on the ground (${n} verts, ${low} buried, ${high} floating)`);
  console.log('heights, grading, surfaces, road mesh: ok');
}

// buildings, trees, water
{
  const near = world.buildingsNear(110, -30);
  assert.equal(near.length, 2);
  const b = near.find(e => e.pts.length === 4);
  assert.ok(Math.abs(b.top - world.terrainAt(111, -30) - 12.5) < 1.5, 'building top');
  assert.ok(near.some(e => e.pts.length === 6 && e.h === 30), 'L-shaped tower');
  assert.equal(world.buildingsNear(-600, -600).length, 0);
  assert.equal(world.surfaceAt(111, -30), 6);
  let trees = 0, bad = 0;
  world.treesNear(-370, 270, 160, (x, z, r, h, broad) => {
    trees++;
    if (!(x > -520 && x < -220 && z > 120 && z < 420) || !(r > 0.2 && h > 5)) bad++;
  });
  assert.ok(trees > 80 && bad === 0, `trees in the wood (${trees}, ${bad} misplaced)`);
  let any = 0; world.treesNear(300, -300, 100, () => any++); assert.equal(any, 0, 'no trees outside woods');
  // the fixture lake lies on a ~4 m slope: only its low part (ground near its level) holds water
  const wl = world.waterLevelAt(250, 330);
  assert.ok(Number.isFinite(wl) && world.terrainAt(250, 330) < wl - 1, `lake (level ${wl.toFixed(1)})`);
  assert.equal(world.waterLevelAt(410, 170), -Infinity, 'no water dug into the slope above the lake level');
  assert.equal(world.waterLevelAt(320, -260), -Infinity);
  console.log(`buildings, ${trees} trees, water: ok`);
}

// spawn on the road, then a car drives 20 s along it: no falling through, no floating, stays on asphalt
const sp = world.spawnPoint();
assert.ok(Math.abs(sp[1]) < 3 && Math.abs(sp[0]) < 300 && world.surfaceAt(sp[0], sp[1]) === 3, `spawn on road ${sp.map(v => v.toFixed(1))}`);
assert.ok(Math.abs(Math.abs(Math.sin(sp[2])) - 1) < 0.01, 'spawn faces along the road');
const dt = 1 / 120, car = new Car(world, { ...TUNING_DEFAULTS });
{
  car.reset(sp[0], sp[1], sp[2]);
  const dir = Math.sign(Math.sin(sp[2])), input = { throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false };
  const fwd = new THREE.Vector3();
  let contacts = 0, samples = 0, onRoad = 0, steps = 0, worstLat = 0, dist = 0;
  for (let i = 0; i < 20 / dt; i++) {
    fwd.set(0, 0, 1).applyQuaternion(car.quat);
    // aim 25 m ahead on the road centre line (z = 0)
    const tx = dir * 25, tz = -car.pos.z, cross = fwd.x * tz - fwd.z * tx;
    input.steer = Math.max(-1, Math.min(1, cross / 12));
    const v = car.vel.length(); input.throttle = v < 16 ? 1 : 0; input.brake = v > 19 ? 0.3 : 0;
    world.update(car.pos);
    const x = car.pos.x, z = car.pos.z;
    car.savePrev(); car.step(dt, input);
    assert.ok([...car.pos, ...car.vel, ...car.quat].every(Number.isFinite), 'finite');
    assert.ok(world.heightAt(car.pos.x, car.pos.z) - car.pos.y < 0.05, `fell through at ${i}`);
    dist += Math.hypot(car.pos.x - x, car.pos.z - z);
    if (i > 120) {
      contacts += car.wheels.filter(w => w.contact).length; samples += car.wheels.length; steps++;
      worstLat = Math.max(worstLat, Math.abs(car.pos.z));
      if (world.surfaceAt(car.pos.x, car.pos.z) === 3) onRoad++;
    }
  }
  assert.ok(dist > 200, `drove ${dist.toFixed(0)} m`);
  assert.ok(contacts / samples > 0.95, `wheel contact ${(100 * contacts / samples).toFixed(1)}% (not floating)`);
  assert.ok(onRoad / steps > 0.97 && worstLat < 4, `on the road ${(100 * onRoad / steps).toFixed(1)}%, max off-centre ${worstLat.toFixed(1)} m`);
  console.log(`car: 20 s, ${dist.toFixed(0)} m, ${(100 * contacts / samples).toFixed(1)}% wheel contact, ${(100 * onRoad / steps).toFixed(1)}% on asphalt, max ${worstLat.toFixed(2)} m off-centre`);
}
// a building is solid: driving straight at its wall never gets inside the footprint
{
  car.reset(111, -4, Math.PI);
  const input = { throttle: 1, brake: 0, steer: 0, handbrake: false, lean: false };
  let minZ = Infinity;
  for (let i = 0; i < 4 / dt; i++) { car.savePrev(); car.step(dt, input); minZ = Math.min(minZ, car.pos.z); }
  assert.ok(minZ > -20 - 0.01, `stopped by the wall (min z ${minZ.toFixed(2)})`);
  console.log(`building wall: car stopped at z ${minZ.toFixed(2)} (wall at -20)`);
}
// the streaming loop: driving east past the cell edge builds the cells ahead, then the far ones go when out of range
{
  const p = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < 40; i++) { p.x += 120; world.update(p); await new Promise(r => setTimeout(r, 0)); }
  for (let i = 0; i < 400 && world.pendingTiles() > 0; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(world.pendingTiles(), 0, 'streaming settles');
  assert.ok(world.readyAround(4800, 0), 'the 3×3 around the player is built');
  assert.ok(world.loadedAt(4800, 0) && world.loadedAt(4800 + 2 * CELL, 2 * CELL), 'cells around and ahead of the player built');
  assert.ok(!world.loadedAt(4800, 6 * CELL), 'no cells beyond the 5×5 window requested');
  const shown = world.group.children.length;
  assert.ok(shown <= 25, `at most 5×5 cells shown (${shown})`);
  console.log(`streaming: ${world.loadedTiles()} cells built, ${shown} shown`);
}

world.dispose();
assert.equal(world.loadedTiles(), 0);

// a dense city cell: a 60 m street grid (≈140 km of road) and 4000 footprints must still build in ≤ 2 s
{
  const roads = [], buildings = [], sample = (x, z) => ground(x, z);
  for (let k = -17; k <= 17; k++) for (const vertical of [false, true]) {
    const line = []; for (let s = -1100; s <= 1100; s += 4) line.push(vertical ? [k * 60, s] : [s, k * 60]);
    roads.push({ w: k % 5 ? 6 : 10, cls: 3, pts: line, y: roadProfile(line, sample) });
  }
  for (let j = -16; j < 16; j++) for (let k = -16; k < 16; k++) for (const [ox, oz] of [[12, 12], [34, 12], [12, 34], [34, 34]]) {
    const x = k * 60 + ox, z = j * 60 + oz; buildings.push({ pts: rect(x, z, x + 16, z + 16), h: 8 + (j * 7 + k) % 20 });
  }
  // CPU time (cpuMs), not wall time, so a busy machine doesn't fail it
  const t = cpuMs(), c = buildCell({ ci: 0, cj: 0, sample, tiles: [{ roads, buildings, water: [], woods: [] }] }), ms = cpuMs() - t;
  assert.ok(c.buildings.length === 4096 && ms < 2000, `dense cell built in ${ms.toFixed(0)} ms CPU`);
  console.log(`dense cell: ${roads.length} streets, ${c.buildings.length} buildings, built in ${ms.toFixed(0)} ms`);
  // the same as a fine (United States) cell: 4 m grid
  const tf = cpuMs(), f = buildCell({ ci: 0, cj: 0, sample, tiles: [{ roads, buildings, water: [], woods: [] }], s: FINE_S }), fms = cpuMs() - tf;
  assert.ok(f.S === FINE_S && f.H.length === (CELL / FINE_S + 1) ** 2 && fms < 2000, `dense fine cell built in ${fms.toFixed(0)} ms CPU`);
  console.log(`dense cell, 4 m grid: built in ${fms.toFixed(0)} ms`);
}
console.log('earth world test: PASS');
