// Arcade compatibility, live recovery and browser preference persistence, without assets/rendering.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { realism } from '../game/src/realism.js';

const dt = 1 / 120, idle = { throttle: 0, brake: 0, steer: 0, lean: false, handbrake: false };
const flat = () => ({
  heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => 3,
  normalAt: (_x, _z, n) => n.set(0, 1, 0), waterLevelAt: () => -Infinity,
  buildingsNear: () => [], treesNear() {}, loadedAt: () => true, rampAt: () => 0,
  extent: [-1e6, -1e6, 1e6, 1e6], spawn: [0, 0],
});
function run(v, steps, input = idle) {
  for (let i = 0; i < steps; i++) {
    v.step(dt, input);
    assert([...v.pos, ...v.vel, ...v.quat].every(Number.isFinite));
  }
}
function car() {
  const c = new Car(flat(), { ...TUNING_DEFAULTS }); c.reset(0, 0, 0); run(c, 240); return c;
}
const up = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
const upright = c => up.set(0, 1, 0).applyQuaternion(c.quat).y;
const savedStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const values = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
} });
try {
  assert.equal(realism.on, true, 'defaults on');
  realism.set(false);
  assert.equal(values.get('yr-realism-1'), '0');
  const reloadedOff = (await import('../game/src/realism.js?off')).realism;
  assert.equal(reloadedOff.on, false, 'reload reads saved off');
  realism.set(true);
  assert.equal(values.get('yr-realism-1'), '1');
  assert.equal((await import('../game/src/realism.js?on')).realism.on, true);
  console.log('PASS default and saved on/off preferences');

  // Switch a persistent realistic wreck to arcade mode at runtime.
  const c = car(); c.quat.setFromAxisAngle(axis, Math.PI); c.pos.y = 0.5;
  run(c, 150); assert(upright(c) < -0.9);
  realism.set(false);
  run(c, 120); assert(upright(c) < 0.3, 'waits the old full second');
  run(c, 24); assert(upright(c) > 0.99, 'auto-rights within 1.2 s');
  console.log('PASS arcade upside-down reset, including live mode change');

  let maxRoll = 0;
  for (const steer of [-1, -0.12, 0.12, 1]) {
    const c = car(); c.vel.z = 150 / 3.6;
    for (let i = 0; i < 600; i++) {
      c.step(dt, { ...idle, steer, throttle: c.vel.length() < 150 / 3.6 ? 0.5 : 0 });
      const roll = Math.abs(Math.atan2(up.set(0, 1, 0).applyQuaternion(c.quat).x, up.y));
      maxRoll = Math.max(maxRoll, roll);
      assert(roll < 0.02, `old arcade corner holds chassis roll near zero: ${roll}`);
    }
  }
  console.log(`PASS arcade 150 km/h corner roll ${(maxRoll * 180 / Math.PI).toFixed(4)} degrees`);

  const W = flat(); W.treesNear = (_x, _z, _r, visit) => visit(0, 8, 0.5, 20, false, 'tree');
  const b = new Bike(W); b.reset(0, 0, 0); run(b, 120); b.vel.z = 70 / 3.6;
  let hit = 0;
  for (let i = 0; i < 120; i++) { b.step(dt, idle); hit = Math.max(hit, b.hit); assert(!b.fallen); }
  assert(hit > 40 / 3.6, 'really hit the tree hard');
  b.vel.set(10, -2, 3); b.pitch = 1; b.groundPitch = 0.2; b.pitchRate = 4;
  const expected = b.vel.clone().multiplyScalar(0.35); b.bail();
  assert(b.vel.distanceTo(expected) < 1e-10); assert.equal(b.pitch, 0.2); assert.equal(b.pitchRate, 0); assert(!b.fallen);
  realism.set(true); b.bail(); assert(b.fallen);
  const { x, z } = b.pos, yaw = b.yaw;
  realism.set(false); b.step(dt, idle);
  assert(!b.fallen); assert.equal(b.pos.x, x); assert.equal(b.pos.z, z); assert.equal(b.yaw, yaw);
  b.gripOverload = 1; b.step(dt, idle);
  assert(!b.fallen && b.contacts > 0, 'stale realistic grip overload cannot run fallen physics when off');
  console.log('PASS arcade hard tree strike, old bail scrub and live fallen-bike recovery');
} finally {
  realism.set(true);
  if (savedStorage) Object.defineProperty(globalThis, 'localStorage', savedStorage);
  else delete globalThis.localStorage;
}
