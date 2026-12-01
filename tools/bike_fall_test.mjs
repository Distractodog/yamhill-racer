// Persistent bike crashes on small deterministic worlds; no assets or browser.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Bike } from '../game/src/bike.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';
import { makeRaceBarriers } from '../game/src/racebarriers.js';

const dt = 1 / 120;
const idle = { throttle: 0, brake: 0, steer: 0, lean: false, handbrake: false };
const flat = (surface = 3) => ({
  heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => surface,
  normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  treesNear: () => {}, buildingsNear: () => [], loadedAt: () => true,
  extent: [-1e7, -1e7, 1e7, 1e7],
});
function make(world = flat(), type = 'dirt') {
  const bike = new Bike(world);
  disposeCosmeticPreview(applyVehicleType(bike, type));
  bike.reset(0, 0, 0);
  run(bike, 1);
  return bike;
}
function run(bike, seconds, input = idle, check = () => {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    bike.savePrev(); bike.step(dt, input);
    assert([...bike.pos, ...bike.vel, ...bike.quat].every(Number.isFinite), 'finite crash state');
    check(bike);
  }
}
for (const type of ['dirt', 'sport']) {
  for (const steer of [0, -1, 1]) {
    const bike = make(flat(), type);
    bike.vel.z = 150 / 3.6;
    run(bike, 20, { ...idle, throttle: 1, steer }, b => {
      assert(!b.fallen, `${type}: asphalt steer=${steer} stays upright at 150 km/h`);
      // Hold the test speed even through front washout, exercising the full 20 s at speed.
      const k = (150 / 3.6) / Math.hypot(b.vel.x, b.vel.z);
      b.vel.x *= k; b.vel.z *= k;
    });
  }
}
console.log('PASS: both bike types, straight and full-lock asphalt at 150 km/h for 20 s');

const treeWorld = flat();
treeWorld.treesNear = (x, z, r, visit) => visit(0, 8, 0.5, 20, false, 'tree');
const treeBike = make(treeWorld);
treeBike.vel.z = 70 / 3.6;
run(treeBike, 1);
assert(treeBike.fallen, '70 km/h tree hit falls');
const slowBike = make(treeWorld);
slowBike.vel.z = 25 / 3.6;
run(slowBike, 2);
assert(!slowBike.fallen, 'slow tree bump stays rideable');

const wallWorld = flat();
const barriers = makeRaceBarriers([[0, -100, 5], [0, 100, 5]], wallWorld);
wallWorld.collideRaceBarriers = (b, step) => barriers.collide(b, step);
const wallBike = make(wallWorld);
wallBike.yaw = Math.PI / 2; wallBike.vel.x = 70 / 3.6;
run(wallBike, 1);
assert(wallBike.fallen, '70 km/h wall hit falls');
const scrape = make(wallWorld);
scrape.yaw = Math.atan2(5, 42); scrape.vel.set(5, 0, 42);
run(scrape, 1);
assert(!scrape.fallen, 'fast glancing wall scrape below the normal-impact threshold stays rideable');

const buildingWorld = flat();
buildingWorld.buildingsNear = () => [{ pts: [[-5, 8], [5, 8], [5, 20], [-5, 20]], top: 10, h: 10 }];
const buildingBike = make(buildingWorld);
buildingBike.vel.z = 70 / 3.6;
run(buildingBike, 1);
assert(buildingBike.fallen, '70 km/h building hit falls');
console.log('PASS: hard tree, wall and building impacts; slow bump remains rideable');

const landing = make();
landing.pos.y += 5; landing.vel.set(20, -2, 0);
run(landing, 2);
assert(landing.fallen, 'sideways landing falls');
const cleanLanding = make();
cleanLanding.pos.y += 5; cleanLanding.vel.set(0, -2, 20);
run(cleanLanding, 2);
assert(!cleanLanding.fallen, 'aligned landing stays rideable');

const raceCorner = make(flat(0)); raceCorner.vel.z = 90 / 3.6;
run(raceCorner, 20, { ...idle, steer: 1 }, b => {
  assert(!b.fallen, 'full-lock loose-ground corner at normal race speed stays rideable');
  const k = 25 / Math.hypot(b.vel.x, b.vel.z); b.vel.x *= k; b.vel.z *= k;
});

for (const side of [-1, 1]) {
  const bike = make(flat(0)); bike.vel.z = 150 / 3.6;
  run(bike, 2, { ...idle, throttle: 1, steer: side });
  assert(bike.fallen, 'sustained excessive lean on grass low-sides');
  const start = bike.pos.clone();
  const crashSpeed = bike.vel.length();
  run(bike, 5, { throttle: 1, brake: 1, steer: -side, lean: true, handbrake: true }, b => {
    assert(b.fallen, 'controls cannot recover the bike');
  });
  assert(bike.vel.length() < crashSpeed, 'ground friction slows the slide despite throttle');
  run(bike, 3);
  assert.equal(bike.vel.length(), 0, 'ground friction stops the slide');
  assert(bike.pos.distanceTo(start) > 0.1, 'fallen bike slides before stopping');
  assert.equal(bike.hudInfo(), 'CRASHED · press F');
  bike.interpolate(1); bike.syncMesh(1 / 60);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(bike.mesh.userData.lean.matrixWorld);
  assert(Math.abs(up.y) < 0.1 && Math.sign(bike.lean) === side, 'drawn bike lies on its lean side');
  assert(bike.mesh.userData.rider.parent, 'rider remains attached');
  bike.reset(bike.pos.x, bike.pos.z, bike.yaw);
  assert(!bike.fallen && bike.lean === 0, 'reset clears the fall');
  run(bike, 1, { ...idle, throttle: 1 });
  assert(!bike.fallen && bike.vel.length() > 1, 'reset allows riding again');
}
console.log('PASS: sideways landing, low-sides, slide stop, visible roll, persistent crash and reset');

const wheelie = make();
run(wheelie, 8, { ...idle, throttle: 1, lean: true }, b => assert(!b.fallen, 'wheelie stays capped'));
const stoppie = make(); stoppie.vel.z = 100 / 3.6;
run(stoppie, 4, { ...idle, brake: 1 }, b => assert(!b.fallen, 'stoppie stays capped'));
console.log('PASS: wheelie and stoppie caps');
