import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ship } from '../game/src/ship.js';
import { AU } from '../game/src/space/solarsystem.js';
import { stoppingDistance } from '../game/src/space/autopilot.js';
const world = { spawn: [0, 0], heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [] };
function run(name, { kind = 'solid', moving = false, obstacle = false, descend = false, radius = 6e6 } = {}) {
  const target = { id: 'target', name: 'Target', kind, radius, gravity: kind === 'star' ? 274 : 9.8, pos: new THREE.Vector3(0, 0, AU) };
  const blocker = { id: 'block', name: 'Block', kind: 'solid', radius: 1e8, gravity: 10, pos: new THREE.Vector3(0, 0, AU * .5) };
  const bodies = obstacle ? [target, blocker] : [target];
  const s = new Ship(world); s.reset(0, 0, 0); s.inSpace = true; s.mode = 'space'; s.grounded = false;
  s.spacePos.set(0, 0, 0); s.spaceVel.set(0, 0, 0); s.quat.identity(); s.setBodies(() => bodies);
  s.autopilot.setTarget('target'); assert(s.autopilot.toggle(s));
  let time = 0, closest = Infinity;
  const dt = 1 / 60;
  while (s.autopilot.active && time < 1800 && !s.burning) {
    time += dt;
    if (moving) target.pos.set(Math.sin(time * 1e-5) * 1e8, 0, AU + Math.cos(time * 1e-5) * 1e8);
    s.step(dt, { jet: {} });
    closest = Math.min(closest, s.spacePos.distanceTo(blocker.pos));
    assert([...s.spacePos, ...s.spaceVel, ...s.quat].every(Number.isFinite));
  }
  assert(!s.burning, `${name}: ${s.mode} at ${time}`);
  assert(s.autopilot.holding, `${name}: no arrival after ${time}, gap ${s.spacePos.distanceTo(target.pos) / radius}R, speed ${s.spaceVel.length()}`);
  const gap = s.spacePos.distanceTo(target.pos) - radius;
  if (kind === 'star') assert(gap + radius >= 10 * radius - 1);
  else assert(Math.abs(gap / radius - 3) <= .6, `${gap / radius}R`);
  assert.equal(s.spaceVel.length(), 0);
  if (obstacle) assert(closest > blocker.radius * 1.2, `clearance ${closest / blocker.radius}R`);
  const offset = s.spacePos.clone().sub(target.pos);
  target.pos.x += 10000; s.step(dt, { jet: {} });
  assert(s.spacePos.clone().sub(target.pos).distanceTo(offset) < .01);
  if (descend) {
    const before = s.spacePos.distanceTo(target.pos);
    for (let i = 0; i < 60; i++) s.step(dt, { jet: { thr: -1 } });
    assert(!s.autopilot.active && !s.autopilot.holding);
    assert(s.spacePos.distanceTo(target.pos) < before - 25, 'S descends after arrival');
    assert(s.spaceVel.length() < 60);
  } else {
    s.step(dt, { jet: { thr: 1 } }); assert(!s.autopilot.active && !s.autopilot.holding);
    assert(s.spaceVel.length() >= 300);
  }
  console.log(`PASS ${name}: ${time.toFixed(1)} s`);
  return s;
}
assert.equal(stoppingDistance(210), 105);
assert(Math.abs(stoppingDistance(1000) - (1000 + 300 * 300 / 420)) < 1e-8);
run('1 AU arrival'); run('arrival descent', { descend: true }); run('small moon', { radius: 1000 }); run('moving target', { moving: true });
run('Sun standoff', { kind: 'star', radius: 696e6 }); run('obstacle avoidance', { obstacle: true });
const s = run('manual cancellation');
s.autopilot.toggle(s); s.step(1 / 120, { jet: { thr: 1 } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.step(1 / 120, { jet: { pitch: 1 } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.step(1 / 120, { jet: { manual: true } }); assert(!s.autopilot.active);
s.autopilot.toggle(s); s.autopilot.setTarget(null); assert(!s.autopilot.active);
assert(!s.autopilot.toggle(s));
assert(s.msg.includes('Arrived at Target'));
console.log('PASS autopilot checks');
