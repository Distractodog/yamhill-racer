// Deterministic rigid-body regressions: real Car.step, no renderer or asset load.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { applyVehicleType, VEHICLE_TYPES } from '../game/src/vehicletypes.js';
import { createRaceBot } from './lib/racebot.mjs';
const dt = 1 / 120, idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const up = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
function world() {
  return { heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => 3,
    normalAt: (_x, _z, n) => n.set(0, 1, 0), waterLevelAt: () => -Infinity,
    buildingsNear: () => [], treesNear() {}, loadedAt: () => true, rampAt: () => 0,
    extent: [-1e6, -1e6, 1e6, 1e6], spawn: [0, 0] };
}
function car(type = 'race') {
  const c = new Car(world(), { ...TUNING_DEFAULTS }); applyVehicleType(c, type); c.reset(0, 0, 0);
  for (let i = 0; i < 240; i++) c.step(dt, idle);
  return c;
}
function tilt(c) { return Math.acos(THREE.MathUtils.clamp(up.set(0, 1, 0).applyQuaternion(c.quat).y, -1, 1)) * 180 / Math.PI; }
function finite(c) { assert([...c.pos, ...c.vel, ...c.ang, ...c.quat].every(Number.isFinite), 'finite state'); }
let normalMax = 0;
for (const { id } of VEHICLE_TYPES.car) for (const steer of [0, 0.12, -0.12, 1]) {
  const c = car(id); c.vel.z = 150 / 3.6;
  for (let i = 0; i < 1200; i++) {
    c.step(dt, { ...idle, steer, throttle: c.vel.length() < 150 / 3.6 ? 0.5 : 0 }); finite(c);
    normalMax = Math.max(normalMax, tilt(c));
    assert(tilt(c) < 10, `${id}: normal 150 km/h corner tipped ${tilt(c).toFixed(2)}°`);
  }
}
console.log(`PASS straight/normal corners, all car types: max tilt ${normalMax.toFixed(2)}°`);
// Sustained downforce bottoming is not a crash (the damage regression's race-car case).
{
  const c = car(); c.reset(0, -100, 0);
  for (let i = 0; i < 1200; i++) c.step(dt, { ...idle, throttle: i < 600 ? 1 : 0, brake: i >= 600 ? 1 : 0 });
  c.vel.set(0, 0, 1000 / 3.6);
  for (let i = 0; i < 240; i++) { c.step(dt, idle); finite(c); }
  assert.equal(c.damage.sites.length, 0, 'ordinary downforce must not cause body-slam damage');
}
console.log('PASS high-speed downforce bottoming without crash damage');
// Excessive lateral grip in an over-fast slide can unload the inside wheels.
{
  const c = car('truck'); c.vel.set(80, 0, 40); let max = 0;
  for (let i = 0; i < 600; i++) { c.step(dt, { ...idle, steer: 1 }); finite(c); max = Math.max(max, tilt(c)); }
  assert(max > 70, `extreme sideways corner must roll: ${max}`);
  const sports = car('sports'), truck = car('truck');
  assert(Math.abs(sports.wheels[0].mount.x) / sports.rollHeight() > Math.abs(truck.wheels[0].mount.x) / truck.rollHeight(), 'wide/low shape has a higher static stability threshold');
  console.log(`PASS extreme corner: max tilt ${max.toFixed(1)}°; type shape stability`);
}
// A solid, unbreakable trunk, offset from the front: run into it, then let the wreck settle.
let crashMax = 0, wrecks = 0;
for (const offset of [0.7, 1.1]) for (const yaw of [0, 0.7, 1.2]) {
  const c = car(); c.vel.set(12, 0, 100); c.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  c.world.treesNear = (_x, _z, _r, visit) => visit(offset, 10, 0.5, 40, true, null);
  for (let i = 0; i < 720; i++) { c.step(dt, idle); finite(c); crashMax = Math.max(crashMax, tilt(c)); }
  if (tilt(c) > 70) wrecks++;
}
assert(crashMax > 70 && wrecks > 0, `300+ km/h oblique trunk strike must roll: ${crashMax}`);
console.log(`PASS oblique crash: max tilt ${crashMax.toFixed(1)}°`);
// The bumper takes the car's weight after this head-on hit. It must fall off the
// nose under gravity, even when the contact speed has dropped below a hard landing.
{
  const c = car('muscle'), wall = { pts: [[-50, 10], [50, 10], [50, 50], [-50, 50]], top: 10, h: 10 };
  c.world.buildingsNear = () => [wall]; c.vel.z = 79 / 3.6;
  let noseDown = false;
  for (let i = 0; i < 480; i++) {
    c.step(dt, idle); finite(c);
    if (up.copy(axis).applyQuaternion(c.quat).y < -.95) noseDown = true;
  }
  assert(noseDown, 'wall hit must pitch the Talon onto its nose');
  assert(c.grounded && tilt(c) < 10, 'Talon must settle back onto its wheels');
  console.log('PASS muscle car falls off its nose after a wall hit');
}
// A corner-first landing transfers vertical momentum to roll, while a level landing does not.
for (const angle of [0, 1.45]) {
  const c = car(); c.pos.y = 4; c.vel.set(0, -25, 90); c.quat.setFromAxisAngle(axis, angle);
  let max = 0;
  for (let i = 0; i < 480; i++) { c.step(dt, idle); finite(c); max = Math.max(max, tilt(c)); }
  assert(angle ? max > 90 : max < 10, `landing ${angle}: ${max}`);
}
console.log('PASS level and corner-first landings');
{
  const c = car(); c.quat.setFromAxisAngle(axis, Math.PI); c.pos.y = 0.5;
  for (let i = 0; i < 600; i++) { c.step(dt, idle); assert(up.set(0, 1, 0).applyQuaternion(c.quat).y < -0.9, 'roof must stay down for 5 s'); }
  const { x, z } = c.pos; c.reset(x, z, 0.7);
  assert.equal(c.pos.x, x); assert.equal(c.pos.z, z); assert(tilt(c) < 1e-5);
  assert(Math.abs(2 * Math.atan2(c.quat.y, c.quat.w) - 0.7) < 1e-6);
}
console.log('PASS persistent overturned car and in-place reset');
let maxRate = 0, maxAccel = 0;
for (const controls of [{ steer: 1, throttle: 1 }, { steer: -1, brake: 1 }]) {
  const c = car(); c.pos.y = 10000; c.airTime = 1;
  for (let i = 0; i < 2400; i++) {
    const before = c.ang.clone(); c.step(dt, { ...idle, ...controls }); finite(c);
    maxAccel = Math.max(maxAccel, c.ang.clone().sub(before).length() / dt);
    maxRate = Math.max(maxRate, c.ang.length());
    assert(c.ang.length() <= 1.5 + 1e-6, `air control rate ${c.ang.length()}`);
  }
}
assert(maxAccel <= 1 + 1e-6, `air acceleration ${maxAccel}`);
// Player input must not silently clamp a crash's existing angular momentum.
{
  const c = car(); c.pos.y = 100; c.airTime = 1; c.ang.set(4, 0, 0);
  c.step(dt, { ...idle, brake: 1 }); assert(c.ang.x > 3.9);
}
console.log(`PASS air input: max rate ${maxRate.toFixed(3)} rad/s, accel ${maxAccel.toFixed(3)} rad/s²`);
{
  const c = car(), track = { index: 0, update() {} }, bot = createRaceBot({ vehicle: 'car', id: 'test' }, [[0, 0], [0, 100]], track);
  c.pos.set(12, 0.5, 34); c.quat.setFromAxisAngle(axis, Math.PI);
  for (let i = 0; i < 120; i++) bot.drive(c, { ...idle }, dt);
  assert(tilt(c) > 170, 'bot must wait a full second'); bot.drive(c, { ...idle }, dt);
  assert(tilt(c) < 1e-5); assert.equal(c.pos.x, 12); assert.equal(c.pos.z, 34);
}
console.log('PASS bot uses in-place F recovery after one second');
