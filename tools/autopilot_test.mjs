import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ship } from '../game/src/ship.js';
import { AU } from '../game/src/space/solarsystem.js';
import { stoppingDistance, formatETA } from '../game/src/space/autopilot.js';
const world = { spawn: [0, 0], heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [] };
function run(name, { kind = 'solid', moving = false, obstacle = false, descend = false, radius = 6e6 } = {}) {
  const target = { id: 'target', name: 'Target', kind, radius, gravity: kind === 'star' ? 274 : 9.8, pos: new THREE.Vector3(0, 0, AU), velocity: new THREE.Vector3() };
  const blocker = { id: 'block', name: 'Block', kind: 'solid', radius: 1e8, gravity: 10, pos: new THREE.Vector3(0, 0, AU * .5) };
  const bodies = obstacle ? [target, blocker] : [target];
  const s = new Ship(world); s.reset(0, 0, 0); s.inSpace = true; s.mode = 'space'; s.grounded = false;
  s.spacePos.set(0, 0, 0); s.spaceVel.set(0, 0, 0); s.quat.identity(); s.setBodies(() => bodies);
  s.autopilot.setTarget('target'); assert(s.autopilot.toggle(s));
  let time = 0, closest = Infinity;
  const orbitRadius = AU, omega = 24000 / orbitRadius;
  function moveTarget() {
    if (!moving) return;
    target.pos.set(Math.sin(time * omega) * orbitRadius, 0, Math.cos(time * omega) * orbitRadius);
    target.velocity.set(Math.cos(time * omega) * 24000, 0, -Math.sin(time * omega) * 24000);
  }
  moveTarget();
  const dt = 1 / 60;
  while (s.autopilot.active && time < 1800 && !s.burning) {
    time += dt;
    moveTarget();
    s.step(dt, { jet: {} });
    closest = Math.min(closest, s.spacePos.distanceTo(blocker.pos));
    assert([...s.spacePos, ...s.spaceVel, ...s.quat].every(Number.isFinite));
  }
  assert(!s.burning, `${name}: ${s.mode} at ${time}`);
  assert(s.autopilot.holding, `${name}: no arrival after ${time}, gap ${s.spacePos.distanceTo(target.pos) / radius}R, speed ${s.spaceVel.length()}`);
  const gap = s.spacePos.distanceTo(target.pos) - radius;
  if (kind === 'star') assert(gap + radius >= 10 * radius - 1);
  else assert(Math.abs((gap + radius) / radius - 3) <= .3, `${gap / radius}R`);
  assert.equal(s.spaceVel.length(), 0);
  assert(!s.autopilot.active && s.msg.includes('Arrived at Target'));
  const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(s.quat);
  assert(nose.dot(target.pos.clone().sub(s.spacePos).normalize()) > .999, 'arrival faces target');
  if (obstacle) assert(closest > blocker.radius * 1.2, `clearance ${closest / blocker.radius}R`);
  const arrivalTime = time;
  const offset = s.spacePos.clone().sub(target.pos);
  for (let i = 0; i < 30 / dt; i++) {
    time += dt; moveTarget(); s.step(dt, { jet: {} });
    assert(!s.autopilot.active);
    assert(s.spaceVel.length() < 1e-6, 'stopped relative to moving target');
    assert(s.spacePos.clone().sub(target.pos).distanceTo(offset) < .01, 'holds for 30 seconds');
  }
  if (descend) {
    const before = s.spacePos.distanceTo(target.pos);
    for (let i = 0; i < 60; i++) s.step(dt, { jet: { thr: -1 } });
    assert(!s.autopilot.active && !s.autopilot.holding);
    assert(s.spacePos.distanceTo(target.pos) < before - 25, 'S descends after arrival');
    assert(s.spaceVel.length() <= 2000.01);
  } else {
    s.step(dt, { jet: { thr: 1 } }); assert(!s.autopilot.active && !s.autopilot.holding);
    assert(s.spaceVel.length() >= (radius < 10000 ? .9 : 300));
    assert(s.spacePos.clone().sub(target.pos).length() > offset.length(), 'W climbs away');
  }
  console.log(`PASS ${name}: ${arrivalTime.toFixed(1)} s`);
  return s;
}
assert.equal(stoppingDistance(210), 105);
assert(Math.abs(stoppingDistance(1000) - (1000 + 300 * 300 / 420)) < 1e-8);
run('1 AU arrival'); run('arrival descent', { descend: true }); run('small moon', { radius: 1000 }); run('moving target', { moving: true });
run('Sun standoff', { kind: 'star', radius: 696e6 }); run('moving Sun standoff', { kind: 'star', radius: 696e6, moving: true }); run('obstacle avoidance', { obstacle: true });
const s = run('manual cancellation');
s.autopilot.toggle(s); s.step(1 / 120, { jet: { thr: 1 } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.step(1 / 120, { jet: { pitch: 1 } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.step(1 / 120, { jet: { manual: true } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.autopilot.setTarget(null); assert(!s.autopilot.active);
assert(!s.autopilot.toggle(s));
assert(s.msg.includes('Arrived at Target'));
// A frame change changes coordinates, not the velocity measured in S.
{
  const body = { id: 'moving', kind: 'solid', radius: 1000, gravity: 0,
    pos: new THREE.Vector3(), velocity: new THREE.Vector3(24000, 0, 0) };
  const ship = new Ship(world); ship.reset(0, 0, 0); ship.inSpace = true; ship.mode = 'space';
  ship.spacePos.set(0, 0, 51000); ship.spaceVel.set(1, 2, 3);
  ship.updateSpaceFrame([body]);
  const inertial = ship.spaceVel.clone();
  ship.spacePos.z = 49000; ship.updateSpaceFrame([body]);
  assert(ship.spaceVel.clone().add(body.velocity).distanceTo(inertial) < 1e-9);
  ship.spacePos.z = 51000; ship.updateSpaceFrame([body]);
  assert(ship.spaceVel.distanceTo(inertial) < 1e-9);
  // Enter the local frame deliberately at 12 m/s down, then land while it moves.
  ship.spacePos.set(0, 1030, 0); ship.setBodies(() => [body]); ship.spaceVel.set(0, -12, 0);
  ship.updateSpaceFrame([body]);
  for (let i = 0; i < 480 && !ship.landedOn; i++) {
    body.pos.addScaledVector(body.velocity, 1 / 120); ship.step(1 / 120, { jet: {} });
  }
  assert.equal(ship.landedOn, 'moving'); assert.equal(ship.spaceVel.length(), 0);
  const offset = ship.spacePos.clone().sub(body.pos);
  for (let i = 0; i < 120; i++) {
    body.pos.addScaledVector(body.velocity, 1 / 120); ship.step(1 / 120, { jet: {} });
  }
  assert(ship.spacePos.clone().sub(body.pos).distanceTo(offset) < 1e-8);
}
// No autopilot is needed for co-motion. Crossing into and out of a local frame
// preserves the entire straight trajectory in S, not just a velocity helper.
{
  const body = { id: 'moving', kind: 'solid', radius: 1000, gravity: 0,
    pos: new THREE.Vector3(), velocity: new THREE.Vector3(24000, 0, 0) };
  const ship = new Ship(world); ship.reset(0, 0, 0); ship.inSpace = true; ship.mode = 'space';
  ship.spacePos.set(0, 3000, 0);
  ship.setBodies(dt => { if (dt) body.pos.addScaledVector(body.velocity, dt); return [body]; });
  const dt = 1 / 120, offset = ship.spacePos.clone();
  for (let i = 0; i < 30 / dt; i++) ship.step(dt, { jet: {} });
  assert(ship.spacePos.clone().sub(body.pos).distanceTo(offset) < 1e-8);
  assert.equal(ship.spaceVel.length(), 0);
  ship.spacePos.copy(body.pos).add(new THREE.Vector3(10000, 0, 51000));
  ship.setSpaceFrame(null); ship.spaceVel.set(24000, 0, -120000);
  const start = ship.spacePos.clone(), velocity = ship.spaceVel.clone();
  for (let i = 1; i <= 120; i++) {
    ship.step(dt, { jet: {} });
    assert(ship.spacePos.distanceTo(start.clone().addScaledVector(velocity, dt * i)) < 1e-7, 'no jump at frame boundary');
  }
}
for (const [distance, closing, expected] of [
  [100, 0, '—'], [100, -.1, '—'], [100, .99, '—'], [100, 1, '1:40'],
  [59, 1, '0:59'], [60, 1, '1:00'], [3599, 1, '59:59'], [3600, 1, '1:00:00'],
  [3661, 1, '1:01:01'], [99 * 3600, 1, '99:00:00'], [99 * 3600 + 1, 1, '—'],
  [Infinity, 1, '—'], [100, NaN, '—'],
]) assert.equal(formatETA(distance, closing), expected);
console.log('PASS autopilot, moving-frame landing and ETA checks');
