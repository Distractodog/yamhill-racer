import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ship } from '../game/src/ship.js';

const dt = 1 / 60;
const world = { spawn: [0, 0], heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [] };
function setup(kind = 'solid', height = 300000) {
  const body = { id: kind, name: 'Test Moon', kind, radius: 100000, gravity: 1.62,
    pos: new THREE.Vector3(1e11, 2e10, -3e10), velocity: new THREE.Vector3(100, -20, 40) };
  const ship = new Ship(world); ship.reset(0, 0, 0);
  ship.inSpace = true; ship.mode = 'space'; ship.grounded = false;
  ship.spacePos.copy(body.pos).add(new THREE.Vector3(0, body.radius + height, 0));
  ship.spaceVel.set(130, -20, 200); ship.setBodies(t => {
    body.pos.addScaledVector(body.velocity, t); return [body];
  });
  const step = (seconds, thr = 0, controls = {}) => {
    for (let i = 0; i < Math.round(seconds / dt); i++) ship.step(dt, { jet: { thr, ...controls } });
  };
  return { ship, body, step, height: () => ship.spacePos.distanceTo(body.pos) - body.radius };
}
const descent = setup();
let seconds = 0;
while (descent.ship.mode === 'space' && seconds < 300) { descent.step(1, -1); seconds++; }
assert.equal(descent.ship.mode, 'landed'); assert.equal(descent.ship.landedOn, 'solid');
assert(seconds > 100 && seconds < 240, `descent time ${seconds}`);
assert(descent.ship.spaceVel.length() === 0);
const hover = setup(); hover.step(20, -1);
const h = hover.height(); hover.step(5);
assert(Math.abs(hover.height() - h) < 5, `hover drift ${hover.height() - h}`);
const up = new THREE.Vector3(0, 1, 0).applyQuaternion(hover.ship.quat);
assert(up.y > .999, 'belly down');
hover.step(3, 1); assert(hover.height() > h + 100, 'W leaves hover and climbs');
for (const [vertical, sideways, expected] of [[12, 0, 'landed'], [40, 0, 'crashed'], [5, 12, 'crashed']]) {
  const test = setup('solid', .1); test.ship.spaceVel.set(sideways, -vertical, 0);
  test.step(.1); assert.equal(test.ship.mode, expected, `${vertical} down, ${sideways} sideways`);
}
const manual = setup('solid', 1000); manual.ship.spaceVel.set(30, 0, 0);
manual.step(dt, 0, { yaw: 1 });
assert(manual.ship.spaceVel.x > 29 && Math.abs(manual.ship.spaceVel.z) < .1, 'turning does not snap velocity');
const gas = setup('gas', 30); gas.step(7, -1); assert.equal(gas.ship.mode, 'sinking');
gas.step(4, -1); assert.equal(gas.ship.mode, 'crushed');
const star = setup('star', 900000); star.ship.autopilot.setTarget('star');
star.ship.autopilot.holding = true; star.ship.autopilot.offset.subVectors(star.ship.spacePos, star.body.pos);
star.ship.spaceVel.set(0, 0, 0); const starHeight = star.height(); star.step(5, -1);
assert(Math.abs(star.height() - starHeight) < 1); assert(star.ship.autopilot.holding);
console.log(`PASS assisted descent (${seconds}s), moving-body hover, W departure, manual contact/drift, gas and Sun`);
