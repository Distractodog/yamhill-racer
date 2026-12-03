import './ship_model_test.mjs';
// Pure Node, fake bodies and flat world: no solar ephemerides or tile loads.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ship } from '../game/src/ship.js';
import { SHIP_GEAR_H } from '../game/src/models/spaceship.js';
import { createVehicles } from '../game/src/vehicles.js';
import { TUNING_DEFAULTS } from '../game/src/car.js';
import { R_EARTH, SPACE_ALT, C_LIGHT, G_GAME, G_EARTH } from '../game/src/space/solarsystem.js';

const DT = 1 / 120, ZERO = new THREE.Vector3(), results = [];
const flat = () => ({ spawn: [0, 0], extent: [-1e6, -1e6, 1e6, 1e6], heightAt: () => 0, terrainAt: () => 0,
  groundAt: () => 0, surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [] });
function ship(world = flat()) {
  const s = new Ship(world); s.reset(0, 0, 0); s.events = [];
  s.onEvent = (type, info) => s.events.push({ type, ...info }); return s;
}
function step(s, seconds, controls = {}) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s.savePrev(); s.step(DT, { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0, ...controls } }); s.interpolate(1); s.syncMesh(DT);
    assert([...s.pos, ...s.vel, ...s.spacePos, ...s.spaceVel, ...s.quat].every(Number.isFinite));
  }
}
function space(speed = 300) {
  const s = ship(); s.inSpace = true; s.grounded = false; s.mode = 'space';
  s.spacePos.set(0, R_EARTH + SPACE_ALT + 1e6, 0); s.spaceVel.set(0, 0, speed); return s;
}
function body(s, kind, distance, radius = 1000, id = kind) {
  return { id, name: id === 'gas' ? 'Jupiter' : id, kind, radius, gravity: 0, pos: s.spacePos.clone().add(new THREE.Vector3(0, 0, distance)) };
}
function has(s, type) { return s.events.some(e => e.type === type); }
function check(name, fn) {
  try { fn(); console.log(`PASS ${name}`); results.push(true); }
  catch (e) { console.error(`FAIL ${name}: ${e.stack}`); results.push(false); }
}

check('runway roll, rotation near 300 km/h and 300 m climb within forty seconds', () => {
  const s = ship(); let liftSpeed = 0, elapsed = 1;
  step(s, 1, { thr: 1 });
  const firstSecondKmh = s.vel.length() * 3.6;
  assert(firstSecondKmh > 20 && firstSecondKmh < 60, `first-second runway speed ${firstSecondKmh}`);
  while (s.pos.y < 300 && elapsed < 40 && !s.burning) {
    const wasGround = s.mode === 'ground';
    step(s, DT, { thr: 1, pitch: s.vel.length() * 3.6 >= 300 ? 1 : 0, roll: 0, yaw: 0 });
    if (wasGround && s.mode === 'air') liftSpeed = s.vel.length() * 3.6;
    elapsed += DT;
  }
  assert(s.pos.z > 100, 'takes off along the runway, not vertically');
  assert(liftSpeed >= s.t.rotateKmh && liftSpeed < s.t.rotateKmh + 60, `rotation speed ${liftSpeed}`);
  assert(s.pos.y >= 300 && !s.burning, `climb ${s.pos.y} m, ${s.mode}`);
  assert(s.gear < .5); assert(has(s, 'takeoff'));
  console.log(`  runway: ${firstSecondKmh.toFixed(0)} km/h after 1 s, rotation ${liftSpeed.toFixed(0)} km/h, 300 m in ${elapsed.toFixed(1)} s`);
});
check('vehicle-manager runway launch with held W and nose up reaches space within 120 seconds', () => {
  const storage = globalThis.localStorage;
  globalThis.localStorage = { getItem: key => key === 'yr-space' ? '1' : null, setItem() {}, removeItem() {} };
  try {
    const vehicles = createVehicles({ scene: new THREE.Scene(), world: flat(), tuning: { ...TUNING_DEFAULTS }, roadPlacementAllowed: () => false });
    vehicles.car.reset(0, 0, 0); assert(vehicles.choose('jet', 'ship'));
    const s = vehicles.ship, player = vehicles.player;
    const input = { throttle: 1, brake: 1, steer: 0, handbrake: false, lean: false,
      jet: { thr: 1, pitch: 1, roll: 0, yaw: 0 } };
    let elapsed = 0, lastHeight = 0;
    s.events = []; s.onEvent = (type, info) => s.events.push({ type, ...info });
    while (!s.inSpace && elapsed < 120 && !s.burning) {
      for (let tick = 0; tick < 120 && !s.inSpace; tick++) {
        player.savePrev(); player.step(DT, input);
        player.interpolate(.5); player.input = input; player.syncMesh(DT);
      }
      elapsed++;
      assert(s.pos.y >= lastHeight - .01, `climb reversed at ${elapsed}s, y ${s.pos.y}`);
      lastHeight = s.pos.y;
    }
    assert(s.inSpace && has(s, 'space-enter'), `launch ${s.mode}, y ${s.pos.y}, elapsed ${elapsed}`);
    assert(s.pos.y > 98000, 'vertical climb, not a distant lateral crossing');
    assert.equal(s.events.filter(e => e.type === 'space-enter').length, 1);
    assert.equal(s.msg, 'Space thrusters engaged');
    console.log(`  space reached in ${elapsed}s`);
  } finally {
    if (storage === undefined) delete globalThis.localStorage; else globalThis.localStorage = storage;
  }
});
check('full-throttle level cruise approaches Mach eight', () => {
  const s = ship(); s.placeInAir(0, 10000, 0, 0, 8000);
  step(s, 90, { thr: 1, pitch: 0, roll: 0, yaw: 0 });
  const mach = s.vel.length() / 343;
  assert(!s.burning && !s.inSpace && mach > 7.7 && mach < 8.3, `cruise ${mach} Mach`);
  console.log(`  cruise: Mach ${mach.toFixed(2)}`);
});
check('jet landing, throttle lever and genuine impact crash rules', () => {
  const s = ship(); s.placeInAir(0, 40, 0, 0, 330); s.pos.y = SHIP_GEAR_H - .1; s.vel.y = -2; s.airTime = 1; s.gear = 1;
  step(s, DT, { thr: -1, pitch: 0, roll: 0, yaw: 0 });
  assert.equal(s.mode, 'ground'); assert(has(s, 'landed')); assert(!s.burning);
  const crash = ship(); crash.placeInAir(0, 40, 0, 0, 0); crash.pos.y = 14;
  crash.quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); crash.vel.set(0, -30, 0);
  step(crash, .2); assert(has(crash, 'crashed')); assert.equal(crash.mode, 'crashed');
  assert.equal(crash.events.filter(e => e.type === 'crashed').length, 1);
  const lever = ship(); step(lever, .5, { thr: 1, pitch: 0, roll: 0, yaw: 0 });
  const throttle = lever.throttle; step(lever, .2, { thr: 0, pitch: 0, roll: 0, yaw: 0 });
  assert.equal(lever.throttle, throttle, 'released W preserves the throttle lever');
});
check('100 km transition fires once and freezes game-world position', () => {
  const s = ship(); s.placeInAir(0, SPACE_ALT - 1, 0, 0, 0); s.vel.y = 200;
  step(s, .05, { thr: 1 }); assert(s.inSpace); assert(has(s, 'space-enter'));
  const frozen = s.pos.clone(); step(s, 2, { thr: 1 }); assert(s.pos.equals(frozen));
  assert.equal(s.events.filter(e => e.type === 'space-enter').length, 1);
});
check('space exponential acceleration, hold, deceleration and 10,000c cap', () => {
  const s = space(); step(s, 10, { thr: 1 });
  assert(Math.abs(s.spaceVel.length() / (300 * Math.exp(7)) - 1) < 1e-10);
  const speed = s.spaceVel.length(); step(s, 2); assert.equal(s.spaceVel.length(), speed);
  step(s, 10, { thr: -1 }); assert(Math.abs(s.spaceVel.length() - 300) < 1e-6);
  step(s, 2, { thr: -1 }); assert.equal(s.spaceVel.length(), 0);
  step(s, DT, { thr: 1 }); assert(s.spaceVel.length() >= 300);
  step(s, 45, { thr: 1 }); assert(Math.abs(s.spaceVel.length() / (10000 * C_LIGHT) - 1) < 1e-12);
  assert(s.spaceVel.length() <= 10000 * C_LIGHT);
});
check('swept 10,000c collision, earliest body wins regardless of list order', () => {
  const s = space(10000 * C_LIGHT), solid = body(s, 'solid', 1e8, 10), star = body(s, 'star', 2e8, 1000);
  s.setBodies(() => [star, solid]); step(s, DT);
  assert(has(s, 'crashed')); assert(!has(s, 'burned'));
  assert(Math.abs(s.spacePos.distanceTo(solid.pos) - 10 - SHIP_GEAR_H) < .01);
  assert.equal(s.spaceVel.length(), 0); const stopped = s.spacePos.clone(); step(s, 2, { thr: 1 }); assert(s.spacePos.equals(stopped));
});
check('swept near miss does not hit and stationary outside is safe', () => {
  const s = space(100 * C_LIGHT), solid = body(s, 'solid', 1e8, 10); solid.pos.x = 11 + SHIP_GEAR_H;
  s.setBodies(() => [solid]); step(s, DT); assert(!has(s, 'crashed'));
  s.spaceVel.set(0, 0, 0); step(s, 1); assert(!has(s, 'crashed'));
});
check('slow solid landing, moving body follow, outward takeoff', () => {
  const s = space(12), solid = body(s, 'solid', 1001);
  s.setBodies(() => [solid]); step(s, .1); assert(has(s, 'landed')); assert.equal(s.landedOn, solid.id);
  assert.equal(s.spaceVel.length(), 0); const before = s.spacePos.clone(); solid.pos.x += 20;
  step(s, DT); assert.equal(s.spacePos.x - before.x, 20);
  step(s, .1, { thr: 1 }); assert(has(s, 'takeoff')); assert.equal(s.landedOn, null); assert(!has(s, 'crashed'));
  assert(s.spacePos.distanceTo(solid.pos) > solid.radius + 10);
});
check('gas captures fast entry in clouds, then crushes after four seconds', () => {
  const s = space(100 * C_LIGHT), gas = body(s, 'gas', 1e8);
  s.setBodies(() => [gas]); step(s, DT); assert.equal(s.mode, 'sinking'); assert(s.hudInfo().includes("JUPITER'S CLOUDS"));
  step(s, 3.9); assert(!has(s, 'crushed')); assert(s.spacePos.distanceTo(gas.pos) < gas.radius);
  step(s, .2); assert(has(s, 'crushed')); assert.equal(s.spaceVel.length(), 0);
});
check('star burns at three radii, including start inside', () => {
  const s = space(100 * C_LIGHT), star = body(s, 'star', 1e8);
  s.setBodies(() => [star]); step(s, DT); assert(has(s, 'burned'));
  assert(Math.abs(s.spacePos.distanceTo(star.pos) - 3 * star.radius) < .01);
  const inside = space(0), star2 = body(inside, 'star', 0); inside.setBodies(() => [star2]); step(inside, DT); assert(has(inside, 'burned'));
});
for (const speed of [10000, 30000, 100 * C_LIGHT]) check(`Earth return at ${speed} m/s`, () => {
  const s = space(speed), earth = { id: 'earth', name: 'Earth', kind: 'earth', radius: R_EARTH, gravity: 0, pos: ZERO };
  s.spacePos.set(0, 0, -(R_EARTH + SPACE_ALT + 10)); s.setBodies(() => [earth]);
  step(s, DT); assert(has(s, speed < 15000 ? 'reentry' : 'burned'));
  assert.equal(s.inSpace, speed >= 15000);
});
check('dominant gravity only, scaled to game gravity, cutoff at twenty radii', () => {
  const s = space(0), strong = body(s, 'solid', 2000), weak = body(s, 'solid', -2000);
  strong.gravity = 10; weak.gravity = 2; s.setBodies(() => [strong, weak]); step(s, DT);
  assert(Math.abs(s.spaceVel.z - 10 / 4 * G_GAME / G_EARTH * DT) < 1e-10);
  const far = space(0), distant = body(far, 'solid', 21000); distant.gravity = 100;
  far.setBodies(() => [distant]); step(far, DT); assert.equal(far.spaceVel.length(), 0);
  const sideways = space(0), sideBody = body(sideways, 'solid', 0); sideBody.pos.x += 2000; sideBody.gravity = 10;
  sideways.setBodies(() => [sideBody]); step(sideways, 1);
  assert(sideways.spaceVel.x > 5.8 && Math.abs(sideways.spaceVel.z) < 1e-9, 'gravity accumulates toward the body, independently of the nose');
});
check('Mach / percent readouts, wheeled gear and space engine glow', () => {
  const s = ship(); s.vel.set(50, 0, 0); assert.deepEqual(s.speedReading(), { value: 180, unit: 'km/h', inMach: false });
  s.vel.set(950, 0, 0); assert.deepEqual(s.speedReading(), { value: '2.77', unit: 'Mach', inMach: true });
  s.inSpace = true; s.grounded = false;
  for (const [percent, value] of [[0, '0'], [.00114, '12,303'], [.099, '1,068,460'], [.1, '0.1'], [.12345, '0.123'], [37.2, '37.2'], [4210, '4,210'], [10000, '10,000']]) {
    s.spaceVel.set(percent / 100 * C_LIGHT, 0, 0);
    assert.deepEqual(s.speedReading(), { value, unit: percent < .1 ? 'km/h' : '% light speed', inMach: false });
  }
  assert.equal(s.mesh.name, 'jet-ship'); const box = new THREE.Box3().setFromObject(s.mesh);
  assert(box.max.z - box.min.z > 23 && box.max.z - box.min.z < 25);
  assert.equal(s.wheels.length, 3);
  for (const w of s.mesh.userData.wheels) assert(w.r === .4 && w.spin.children.length === 2);
  let triangles = 0; s.mesh.traverse(m => { if (m.isMesh) { assert(!m.material.map); triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; } });
  assert(triangles < 6000, `ship model budget: ${triangles} triangles`);
  assert.equal(s.mesh.userData.cores.length, 5, 'three main engines and two side thrusters');
  s.inSpace = false; s.throttle = 1; s.syncMesh(DT);
  const airGlow = s.mesh.userData.glow.emissive.clone(), airSize = s.mesh.userData.cores[0].scale.x;
  s.inSpace = true; step(s, 1); s.throttle = 1; s.syncMesh(DT);
  assert(s.mesh.userData.glow.emissiveIntensity > 4); assert(s.gear < .02);
  assert(!s.mesh.userData.glow.emissive.equals(airGlow)); assert(s.mesh.userData.cores[0].scale.x > airSize);
});

console.log(`${results.filter(Boolean).length}/${results.length} ship checks passed`);
if (results.includes(false)) process.exitCode = 1;
