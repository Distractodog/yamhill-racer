// Aircraft outer-edge slope and unchanged ground-vehicle boundaries. No tiles or renderer.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Jet, JET } from '../game/src/jet.js';
import { Heli } from '../game/src/heli.js';
import { Ship } from '../game/src/ship.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';

const world = { spawn: [0, 0], extent: [-1000, -1000, 1000, 1000],
  heightAt(x, z) {
    assert(Math.abs(x) <= 1000 && Math.abs(z) <= 1000, 'terrain sampled inside extent');
    return 100;
  },
  terrainAt: () => 100, groundAt: () => 100, surfaceAt: () => 3, waterLevelAt: () => -Infinity,
  normalAt: (x, z, out = new THREE.Vector3()) => out.set(0, 1, 0),
  loadedAt: (x, z) => Math.abs(x) <= 1000 && Math.abs(z) <= 1000,
  mapContains: (x, z, r = 0) => Math.abs(x) <= 1000 - r && Math.abs(z) <= 1000 - r,
  treesNear() {}, buildingsNear: () => [] };
const jet = new Jet(world, { ...JET }), dt = 1 / 120;

// Real Jet.step flight must match an unrestricted world while still within the cone.
const flightWorld = { ...world, heightAt: () => 100 };
const flight = new Jet(flightWorld, { ...JET });
const control = new Jet({ ...flightWorld, extent: [-1e6, -1e6, 1e6, 1e6] }, { ...JET });
for (const j of [flight, control]) j.placeInAir(900, 3100, 0, Math.PI / 2, 600);
for (let i = 0; i < 10 / dt; i++) {
  for (const j of [flight, control]) j.step(dt, { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } });
  assert(flight.pos.distanceTo(control.pos) < 1e-8, 'inside cone: full flight matches unrestricted flight');
  assert(flight.vel.distanceTo(control.vel) < 1e-8);
  assert.equal(flight.mode, 'air');
}
assert(flight.pos.x > 2000, 'real flight passes the vertical map edge');

// March an outward flight through edgeTurn too: the old automatic turn must not intervene.
for (const altitude of [3000, 20000]) {
  jet.pos.set(0, 100 + altitude, 0); jet.vel.set(200, 0, 0); jet.msg = '';
  for (let i = 0; i < Math.floor((994 + altitude) / (200 * dt)); i++) {
    jet.pos.addScaledVector(jet.vel, dt);
    const before = jet.pos.clone(); jet.edgeTurn(); jet.keepInBounds(false);
    assert(jet.pos.equals(before), 'inside cone: position untouched');
    assert.deepEqual(jet.vel.toArray(), [200, 0, 0], 'inside cone: velocity untouched');
  }
  assert(jet.pos.x > 990 + altitude, 'altitude widens boundary without a cap');
  assert.equal(jet.msg, '', 'no automatic turn outside rectangle');
}

// All four faces and rounded corners: penetration is resolved along inward/up normal.
for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [Math.SQRT1_2, Math.SQRT1_2]]) {
  jet.pos.set(sx ? Math.sign(sx) * 994 + sx * 52 : 0, 150, sz ? Math.sign(sz) * 994 + sz * 52 : 0);
  jet.vel.set(sx * 20, -10, sz * 20);
  jet.keepInBounds(false);
  const d = Math.hypot(Math.max(0, Math.abs(jet.pos.x) - 994), Math.max(0, Math.abs(jet.pos.z) - 994));
  assert(Math.abs(d - (jet.pos.y - 100)) < 1e-8, '50 m altitude meets boundary about 50 m out');
  assert(Math.abs(-sx * jet.vel.x + jet.vel.y - sz * jet.vel.z) < 1e-8, 'no velocity into slope');
  assert(Math.abs(sx * jet.vel.x + jet.vel.y + sz * jet.vel.z - 9.99) < 1e-8, 'tangent retained with 0.999 per-step friction');
}

// A descending aircraft slides toward the map. Gravity drives descent throughout;
// use the real boundary on a jet, heli and atmospheric ship independently of lift controls.
for (const aircraft of [jet, new Heli(world), new Ship(world)]) {
  aircraft.pos.set(3900, 3100, 0); aircraft.vel.set(0, -60, 20);
  let touched = false;
  for (let i = 0; i < 120 * 1200; i++) {
    aircraft.vel.y -= 24 * dt; aircraft.pos.addScaledVector(aircraft.vel, dt);
    Jet.prototype.edgeTurn.call(aircraft);
    assert([...aircraft.pos, ...aircraft.vel].every(Number.isFinite));
    if (aircraft.pos.y <= 102) {
      assert(Math.abs(aircraft.pos.x) <= 1000 && Math.abs(aircraft.pos.z) <= 1000, 'back inside before landing');
      touched = true; break;
    }
  }
  assert(touched, 'descent reaches map ground');
}

// Low flight keeps the existing recovery at an internal gap, high flight ignores it.
const gapWorld = { ...world, mapContains: () => false, loadedAt: () => false };
const gapJet = new Jet(gapWorld, { ...JET });
gapJet.pos.set(500, 150, 0); gapJet.vel.set(10, 0, 0); gapJet.edgeTurn();
assert.equal(gapJet.msg, 'Edge of the map: turned back');
gapJet.pos.set(500, 500, 0); gapJet.msg = ''; gapJet.edgeTurn();
assert.equal(gapJet.pos.x, 500); assert.equal(gapJet.msg, '');

for (const vehicle of [new Car(world, { ...TUNING_DEFAULTS }), new Bike(world, { ...BIKE })]) {
  // Ground vehicles keep their vertical wall even thousands of metres up with a wing open.
  for (const y of [100, 3100]) {
    vehicle.pos.set(1100, y, -1200); vehicle.vel.set(80, -10, -40);
    vehicle.keepInBounds();
    assert.deepEqual(vehicle.pos.toArray(), [994, y, -994]);
    assert.deepEqual(vehicle.vel.toArray(), [-24, -10, 12]);
  }
  vehicle._lastLoaded = [12, 34]; vehicle.world.loadedAt = () => false;
  vehicle.pos.set(100, 100, 100); vehicle.vel.set(10, 0, 20); vehicle.keepInBounds();
  assert.deepEqual(vehicle.pos.toArray(), [12, 100, 34]);
  assert.deepEqual(vehicle.vel.toArray(), [-3, 0, -6]);
}
console.log('PASS edge cone: uncapped altitude, faces/corners, descent (jet/heli/ship), low gaps, car/bike parity');
