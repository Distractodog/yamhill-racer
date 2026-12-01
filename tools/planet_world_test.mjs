import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { Jet, JET } from '../game/src/jet.js';
import { Heli } from '../game/src/heli.js';
import { createPlanetWorld, usePlanetWorld } from '../game/src/space/planetworld.js';

const dt = 1 / 120, idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false };
const normal = new THREE.Vector3();
const original = {
  heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => 3,
  normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  treesNear() {}, buildingsNear: () => [], loadedAt: () => true,
  extent: [-1e6, -1e6, 1e6, 1e6], spawn: [0, 0],
};
const car = new Car(original, { ...TUNING_DEFAULTS }), bike = new Bike(original, { ...BIKE });
const jet = new Jet(original, { ...JET }), heli = new Heli(original);
// Real garage shape: the current jet slot can hide another, inactive aircraft.
const vehicles = { car, bike, jet: heli, heli, all: { car, bike, jet: heli }, aircraft: [jet, heli] };
// Aircraft type tuning can expose gravity through a nonconfigurable getter.
Object.defineProperty(jet.t, 'gravity', { get: () => 11, enumerable: true });
const originals = [car, bike, jet, heli].map(v => ({ v, wrapper: v.world, tuning: v.t, gravity: v.t.gravity, safe: v.safe }));
const mars = createPlanetWorld({ id: 'mars', radius: 3389500, gravity: 3.71, color: 0xb96742, seed: 42 });
const moon = createPlanetWorld({ id: 'moon', radius: 1737400, gravity: 1.62, color: 0x888888, seed: 7 });
assert.equal(mars.gravityScale, 3.71 / 9.81);
usePlanetWorld(vehicles, mars);
usePlanetWorld(vehicles, mars); // idempotent: don't save planetary gravity as the original
for (const { v, wrapper } of originals) {
  assert.equal(v.world, wrapper);
  assert.equal(Object.getPrototypeOf(v.world), mars);
  assert.equal(v.t.gravity, mars.gameGravity);
  assert.equal(v.world.waterLevelAt(0, 0), -Infinity);
  assert.equal(v.world.roofAt(0, 0), -Infinity);
  assert.equal(v.world.rampAt(0, 0), 0);
  assert.equal(v.world.collideRaceBarriers(v, dt), 0);
}

function drive(v, seconds) {
  v.reset(0, 0, 0);
  let contacts = 0, samples = 0, distance = 0;
  const input = { ...idle, throttle: 1 };
  for (let i = 0; i < seconds / dt; i++) {
    input.steer = 0.22 * Math.sin(i * dt * 0.7);
    const x = v.pos.x, z = v.pos.z;
    v.savePrev(); v.step(dt, input);
    assert.ok([...v.pos, ...v.vel, ...v.quat].every(Number.isFinite), `${v.kind}: finite state`);
    assert.ok(v.pos.y >= v.world.heightAt(v.pos.x, v.pos.z) - 0.05, `${v.kind}: above ground`);
    distance += Math.hypot(v.pos.x - x, v.pos.z - z);
    if (i > 120) { contacts += v.wheels.filter(w => w.contact).length; samples += v.wheels.length; }
  }
  assert.ok(distance > seconds * 5, `${v.kind}: actually drove (${distance} m)`);
  // Bike's existing gravel bumps make its lightly loaded wheels hop more under Mars gravity.
  assert.ok(contacts / samples > (v.kind === 'bike' ? 0.65 : 0.9), `${v.kind}: wheel contact ${contacts / samples}`);
  console.log(`${v.kind}: ${seconds}s, ${distance.toFixed(0)} m, ${(100 * contacts / samples).toFixed(1)}% wheel contact`);
}
drive(car, 20); drive(bike, 10);

function jump(v) {
  v.reset(0, 0, 0); v.pos.y = 100; v.vel.set(0, 12, 0);
  const y = v.pos.y;
  for (let i = 0; i < 60; i++) { v.savePrev(); v.step(dt, idle); }
  return { accel: (12 - v.vel.y) / 0.5, rise: v.pos.y - y };
}
const marsJump = jump(car), earthCar = new Car(original, { ...TUNING_DEFAULTS }), earthJump = jump(earthCar);
assert.ok(Math.abs(marsJump.accel - mars.gameGravity) < 0.1, `Mars acceleration ${marsJump.accel}`);
assert.ok(Math.abs(earthJump.accel - 24) < 0.1);
assert.ok(marsJump.rise > earthJump.rise + 1.5, 'Mars jump falls slower');
console.log(`Jump acceleration: Mars ${marsJump.accel.toFixed(3)}, Earth ${earthJump.accel.toFixed(3)} m/s²`);

// Rendering/physics parity at both triangles, negative coordinates and after a snapped move.
const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
const geom = mars.mesh.geometry, pos = geom.getAttribute('position'), colors = geom.getAttribute('color');
for (const [x, z] of [[3, 7], [49, 48], [-79, -111], [12567, -9876]]) {
  mars.follow(x, z); mars.mesh.updateMatrixWorld(true);
  ray.set(new THREE.Vector3(x, 20, z), down);
  const hits = ray.intersectObject(mars.mesh);
  assert.ok(hits.length);
  assert.ok(Math.abs(hits[0].point.y - mars.heightAt(x, z)) < 1e-5, 'drawn triangle is collision ground');
  assert.ok(hits[0].face.normal.dot(mars.normalAt(x, z, normal)) > 0.999999);
  const version = pos.version;
  mars.follow(x, z);
  assert.equal(pos.version, version, 'steady follow does not upload geometry');
  assert.equal(mars.mesh.geometry, geom, 'mesh buffers reused');
}
const tint = new THREE.Color(0xb96742);
assert.ok(colors.getX(0) <= tint.r + 1e-6 && colors.getX(0) >= tint.r * 0.92 - 1e-6, 'linear colour');
for (let x = -12000; x <= 12000; x += 171) for (let z = -6000; z <= 6000; z += 173) {
  const h = mars.heightAt(x, z);
  assert.ok(h >= -6 && h <= 6);
  assert.ok(mars.normalAt(x, z, normal).y > 0.999, 'gentle slope');
}
usePlanetWorld(vehicles, moon);
assert.equal(car.t.gravity, moon.gameGravity);
usePlanetWorld(vehicles, null); usePlanetWorld(vehicles, null);
for (const { v, wrapper, tuning, gravity, safe } of originals) {
  assert.equal(v.world, wrapper); assert.equal(Object.getPrototypeOf(v.world), original);
  assert.equal(v.t, tuning); assert.equal(v.t.gravity, gravity); assert.equal(v.safe, safe);
  assert.equal(v.world.heightAt(0, 0), 0); assert.equal(v.world.surfaceAt(0, 0), 3);
}
drive(car, 5);

// Switching while standing still on a roof must invalidate both candidate and recent-contact caches.
const building = { pts: [[-30, -30], [30, -30], [30, 30], [-30, 30]], top: 10, h: 10 };
const roofWorld = { ...original, buildingsNear: () => [building] };
const roofCar = new Car(roofWorld, { ...TUNING_DEFAULTS });
roofCar.pos.set(0, 10.7, 0);
assert.equal(roofCar.world.heightAt(0, 0), 10); assert.equal(roofCar.world.onRoof(), true);
assert.equal(roofCar.world.setWorld(mars), roofWorld);
assert.equal(roofCar.world.onRoof(), false); assert.equal(roofCar.world.recentRoof(building), false);
assert.equal(roofCar.world.heightAt(0, 0), mars.heightAt(0, 0));
roofCar.world.setWorld(roofWorld);
assert.equal(roofCar.world.heightAt(0, 0), 10);
mars.dispose(); moon.dispose();
console.log('Planet terrain, driving, gravity, mesh parity and exact world/tuning restoration passed');
