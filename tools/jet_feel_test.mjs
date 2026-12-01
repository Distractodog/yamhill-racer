// Fixed-wing momentum regressions on a flat road; no renderer or tile data.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Jet, JET } from '../game/src/jet.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';

const dt = 1 / 120;
const world = { spawn: [0, 0], extent: [-1e7, -1e7, 1e7, 1e7],
  heightAt: () => 0, terrainAt: () => 0, surfaceAt: () => 3, waterLevelAt: () => -Infinity,
  loadedAt: () => true, treesNear() {}, buildingsNear: () => [] };
const types = ['fighter', 'stealth', 'blackbird', 'airliner', 'prop', 'stunt'];
const fw = new THREE.Vector3(), up = new THREE.Vector3();
function make(type, speed = 600) {
  const j = new Jet(world, { ...JET }); disposeCosmeticPreview(applyVehicleType(j, type));
  j.placeInAir(0, 3000, 0, 0, speed);
  return j;
}
function step(j, controls = {}, h = dt) {
  j.input = { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0, ...controls } };
  j.step(h, j.input);
  assert([...j.pos, ...j.vel, ...j.quat, ...j.ang].every(Number.isFinite), `${j.type}: finite state`);
  assert.notEqual(j.mode, 'crashed', `${j.type}: no crash`);
}
function rollRate(j) { return j.ang.dot(fw.set(0, 0, 1).applyQuaternion(j.quat)); }
function alpha(j) {
  fw.set(0, 0, 1).applyQuaternion(j.quat); up.set(0, 1, 0).applyQuaternion(j.quat);
  return Math.atan2(-j.vel.dot(up), j.vel.dot(fw));
}
const times = {};
for (const type of types) {
  // Include alternate fixed steps: subdivided high-speed aircraft must retain the same response.
  for (const h of [1 / 60, dt, 1 / 240]) {
    const j = make(type); let reached = null;
    for (let i = 0; i < 0.65 / h; i++) {
      step(j, { roll: 1 }, h);
      if (i === 0) assert(rollRate(j) < j.t.rollRate * 0.1, `${type}: no instant roll`);
      if (rollRate(j) >= j.t.rollRate * 0.9 && reached === null) reached = (i + 1) * h;
    }
    assert(reached >= 0.15 && reached <= 0.6, `${type}: 90% roll in 0.15–0.6 s, got ${reached}`);
    const held = rollRate(j);
    step(j, {}, h);
    assert(rollRate(j) > held * 0.75, `${type}: roll momentum survives release`);
    for (let i = 0; i < 0.5 / h; i++) step(j, {}, h);
    assert(Math.abs(rollRate(j)) < held * 0.2, `${type}: residual roll settles`);
    if (h === dt) times[type] = reached;
    disposeCosmeticPreview(j.mesh);
  }
}
assert(times.blackbird > times.fighter * 1.2 && times.airliner > times.fighter * 1.2, 'heavy aircraft respond more slowly');
assert(times.stunt < times.fighter, 'stunt retains quickest response');
console.log('PASS roll rise, release and time-step consistency', times);

for (const type of ['fighter', 'stealth']) {
  const j = make(type); const start = alpha(j), speed = j.vel.length(); j.throttle = 0;
  const coast = make(type); coast.throttle = 0;
  let lead = 0, peakG = 0;
  for (let i = 0; i < 0.5 / dt; i++) {
    step(j, { pitch: 5 / (j.t.maxG - 1) }); // wings-level request: 1 g + 5 g
    step(coast);
    lead = Math.max(lead, alpha(j) - start); peakG = Math.max(peakG, j.gLoad);
  }
  assert(lead > THREE.MathUtils.degToRad(3), `${type}: nose leads path by >3° in first half second`);
  assert(peakG > 2 && peakG <= j.t.maxG * 1.15 + 1e-6, `${type}: lift turns the path within g limit`);
  assert(j.vel.length() < speed - 0.5, `${type}: pull bleeds speed`);
  assert(j.vel.length() < coast.vel.length() - 0.5, `${type}: pull loses more speed than idle coasting`);
  console.log(`PASS ${type} 6 g request: lead ${(lead * 180 / Math.PI).toFixed(1)}°, peak ${peakG.toFixed(1)} g, speed loss ${((speed - j.vel.length()) * 3.6).toFixed(1)} km/h`);
  disposeCosmeticPreview(j.mesh);
  disposeCosmeticPreview(coast.mesh);
}

for (const type of types) {
  const j = make(type); j.reset(0, 0, 0);
  let takeoff = false;
  for (let i = 0; i < 55 / dt; i++) {
    step(j, { thr: 1, pitch: j.mode === 'ground' ? 1 : THREE.MathUtils.clamp((8 - j.vel.y) * 0.05, -1, 1) });
    if (j.mode === 'air' && j.agl > 15) { takeoff = true; break; }
  }
  assert(takeoff, `${type}: takes off and climbs clear of road`);
  // Level wings and a shallow descent onto the same road, safely below the type's landing limit.
  j.placeInAir(0, 300, 0, 0, j.t.landKmh * 0.7);
  j.pos.y = j.air.gearH + 0.15; j.quat.identity(); j.vel.y = -2; j.gear = 1;
  for (let i = 0; i < 0.5 / dt && j.mode === 'air'; i++) step(j);
  assert.equal(j.mode, 'ground', `${type}: gentle level landing`);
  console.log(`PASS ${type} road takeoff and level touchdown`);
  disposeCosmeticPreview(j.mesh);
}
