// Flaps: stall speed down and drag up per type, shorter take-off roll, auto-retract above the flap speed limit,
// realism on / off, and every fixed-wing model has hinged flap panels that rotate.
import assert from 'node:assert/strict';
import { Jet, JET } from '../game/src/jet.js';
import { Ship } from '../game/src/ship.js';
import { realism } from '../game/src/realism.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';
import { flapCl, flapCd, flapLimitKmh } from '../game/src/flaps.js';

const world = { spawn: [0, 0], extent: [-1e7, -1e7, 1e7, 1e7],
  heightAt: () => 0, terrainAt: () => 0, surfaceAt: () => 3, waterLevelAt: () => -Infinity,
  loadedAt: () => true, treesNear() {}, buildingsNear: () => [] };
const make = type => { const j = new Jet(world, { ...JET }); disposeCosmeticPreview(applyVehicleType(j, type)); return j; };
const stallSpeed = (t, p) => Math.sqrt(t.gravity / (t.liftK * (t.cl0 + flapCl(t, p) + t.clA * t.stallA)));
const dt = 1 / 120, idle = { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } };
const saved = realism.on;
// ground roll at full throttle, stick back: metres until it leaves the ground
const takeoff = (type, flaps) => {
  const j = make(type); for (let i = 0; i < flaps; i++) j.stepFlaps(1);
  j.flapPos = j.flaps;
  const input = { jet: { thr: 1, pitch: 1, roll: 0, yaw: 0 } };
  for (let i = 0; i < 120 * 120 && j.mode === 'ground'; i++) j.step(dt, input);
  assert.equal(j.mode, 'air', `${type} takes off`);
  return Math.hypot(j.pos.x, j.pos.z);
};
// speed lost in 1 s coasting in the air, flaps already out
const coast = (type, flaps) => {
  const j = make(type); j.placeInAir(0, 3000, 0, 0, 3.6 * 1.7 * stallSpeed(j.t, 0));
  for (let i = 0; i < flaps; i++) j.stepFlaps(1);
  j.flapPos = j.flaps;
  const v0 = j.vel.length();
  for (let i = 0; i < 120; i++) j.step(dt, idle);
  return v0 - j.vel.length();
};
const TYPES = ['fighter', 'stealth', 'blackbird', 'airliner', 'prop', 'stunt'];
try {
  for (const on of [false, true]) {
    realism.set(on);
    for (const type of TYPES) {
      const t = make(type).t;
      assert(stallSpeed(t, 1) < stallSpeed(t, 0) && stallSpeed(t, 2) < stallSpeed(t, 1), `${type}: stall speed drops with flaps`);
      assert(flapCd(1) > flapCd(0) && flapCd(2) > flapCd(1), 'drag rises with flaps');
      assert(coast(type, 2) > coast(type, 0), `${type} realism=${on}: flaps slow the plane faster`);
      const d0 = takeoff(type, 0), d1 = takeoff(type, 1);
      assert(d1 < d0, `${type} realism=${on}: FLAPS 1 take-off ${d1.toFixed(0)} m < ${d0.toFixed(0)} m`);
      // auto-retract above the limit, and no lowering above it
      const j = make(type);
      j.placeInAir(0, 3000, 0, 0, flapLimitKmh(j.t) * 0.8);
      assert(j.stepFlaps(1) && j.flaps === 1 && j.hudInfo().includes('FLAPS 1'), `${type}: FLAPS 1 on the HUD`);
      j.vel.setLength(flapLimitKmh(j.t) * 1.1 / 3.6);
      j.step(dt, idle);
      assert.equal(j.flaps, 0, `${type}: flaps retract above ${flapLimitKmh(j.t).toFixed(0)} km/h`);
      assert(j.msg?.includes('Flaps retracted'), `HUD note: ${j.msg}`);
      assert.equal(j.stepFlaps(1), false, `${type}: no flaps when too fast`);
      disposeCosmeticPreview(j.mesh);
    }
    console.log(`PASS realism=${on}: stall, drag, take-off, auto-retract`);
  }
  // models: flap panels exist (mirrored) and rotate trailing edge down, 15° / 35°, easing in over about a second
  const deg = a => a * Math.PI / 180;
  for (const type of TYPES) {
    const j = make(type), ud = j.mesh.userData, flaps = [];
    j.mesh.traverse(o => { if (o.name === 'flap') flaps.push(o); });
    assert(flaps.length >= 2 && flaps.length % 2 === 0, `${type}: flap panels`);
    assert(flaps.some(f => f.position.x > 0) && flaps.some(f => f.position.x < 0), `${type}: mirrored`);
    ud.setFlaps(1); assert(flaps.every(f => Math.abs(f.rotation.x + deg(15)) < 1e-6), `${type}: 15°`);
    ud.setFlaps(2); assert(flaps.every(f => Math.abs(f.rotation.x + deg(35)) < 1e-6), `${type}: 35°`);
    ud.setFlaps(0); assert(flaps.every(f => f.rotation.x === 0), `${type}: back up`);
    j.flaps = 2; for (let i = 0; i < 60; i++) j.step(dt, idle);
    assert(j.flapPos > 0.8 && j.flapPos < 1.3, `${type}: flap position eases (${j.flapPos})`);
    disposeCosmeticPreview(j.mesh);
  }
  const ship = new Ship(world);
  assert.equal(ship.mesh.userData.setFlaps, undefined); assert.equal(ship.stepFlaps(1), false);
  console.log('PASS models: flap panels exist, mirror and rotate; ship has none');
} finally { realism.set(saved); }
