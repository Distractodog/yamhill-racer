// Shared links (game/src/sharelink.js): there and back, and every kind of bad link → null, or the campus once the ground
// has loaded and turns out to be water or a building.   node tools/sharelink_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSpot, spotHash, isSpot } from '../game/src/sharelink.js';
import { placeProblem } from '../game/src/lastplace.js';
import { makeRim } from '../game/src/rim.js';
import { vehicleTypes, VEHICLE_TYPES } from '../game/src/vehicletypes.js';
const W = JSON.parse(readFileSync(new URL('../game/assets/world.json', import.meta.url))), rim = makeRim(W.rim);
const tiles = new Set(W.tiles.map(String)), house = { pts: [[100, 100], [120, 100], [120, 120], [100, 120]] };
const world = { mapContains: (x, z, m = 0) => [[m, m], [-m, m], [m, -m], [-m, -m]].every(([a, b]) => tiles.has(`${Math.floor((x + a) / 2000 + .5)},${Math.floor((z + b) / 2000 + .5)}`)),
  loadedAt: () => true, buildingsNear: () => [house], terrainAt: () => 10, heightAt: () => 10, waterLevelAt: x => (x > 300 && x < 400 ? 11 : -5) };
const types = kind => vehicleTypes(kind, { race: true }), read = hash => readSpot(hash, { world, rim, types });
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// every vehicle and type, all the way round
for (const kind of Object.keys(VEHICLE_TYPES)) for (const { id } of types(kind)) for (const yaw of [0, 1.234, Math.PI, -Math.PI, -3.1, 7]) {
  const back = read(spotHash({ x: -476.04, z: 146.27, yaw, kind, type: id }));
  assert(back, kind + id); assert.deepEqual([back.x, back.z, back.kind, back.type], [-476, 146.3, kind, id]); assert(turn(back.yaw, yaw) < .0088);
}
assert.equal(spotHash({ x: 0.01, z: -0.01, yaw: Math.PI, kind: 'car', type: 'race' }), '#spot=0,0,0,car-race', 'north is 0');
assert.equal(spotHash({ x: 5, z: 6, yaw: Math.PI / 2, kind: 'bike', type: 'dirt' }), '#spot=5,6,90,bike-dirt', 'east is 90');
assert(read('#spot=-476,146.3,1,car-race'));
// bad numbers
for (const bad of ['', '#', '#spot=', '#spot=1,2', '#spot=NaN,146,1,car-race', '#spot=Infinity,1,1,car-race', '#spot=1e3,1,1,car-race', '#spot=0x10,1,1,car-race', '#spot=1,2,360,car-race',
  '#spot=1,2,-5,car-race', '#spot=1,2,5.5,car-race', '#spot=1,,5,car-race', '#spot= 1,2,5,car-race', '#spot=1,2,5,car-race,9', '#spot=1,2,5,car-race\n', '#spot=1.25,2,5,car-race', '#spot=123456,2,5,car-race', '#Spot=1,2,3,car-race', null, undefined]) assert.equal(read(bad), null, String(bad));
// outside the map: off every tile, and on a tile but outside the round wall
for (const [x, z] of [[-90000, 0], [0, 90000], [-14990, -5000], [31600, -5000]]) assert.equal(read(`#spot=${x},${z},0,car-race`), null, `${x},${z}`);
// unknown vehicles, and one that is not for sharing
for (const v of ['boat-race', 'car-boat', 'car-', 'car', 'bike-race', 'jet-ship', 'car-constructor', 'jet-<b>', 'car-RACE']) assert.equal(read(`#spot=1,2,0,${v}`), null, v);
// a whole link to a bad spot: found out when the ground is there, and then the campus is used (spawn_unit_test.mjs)
const problem = hash => { const p = read(hash); return placeProblem(world, rim, p.x, p.z); };
assert.equal(problem('#spot=110,110,0,car-race'), 'in a building'); assert.equal(problem('#spot=350,0,0,car-race'), 'in water'); assert.equal(problem('#spot=-476,146,0,car-race'), null);
assert(isSpot('#spot=junk') && !isSpot('#other') && !isSpot(null));
console.log('PASS: shared links there and back, bad numbers, outside the map, water, buildings, unknown vehicles');
