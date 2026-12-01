// Pure Node, fake bodies and flat world: no solar ephemerides or tile loads.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ship } from '../game/src/ship.js';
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
    s.savePrev(); s.step(DT, { jet: controls }); s.interpolate(1); s.syncMesh(DT);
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

check('VTOL lift, hold, S descent and gentle touchdown', () => {
  const s = ship(); step(s, 1, { thr: 1 });
  assert(!s.grounded && s.pos.y > 7 && s.vel.y > 8); assert(has(s, 'takeoff'));
  step(s, 2); assert(Math.abs(s.vel.y) < .1);
  step(s, 15, { thr: -1 }); assert(s.grounded); assert(has(s, 'landed')); assert(!has(s, 'crashed'));
  assert(s.wheels.every(w => w.contact));
});
check('VTOL lifts off a 10 degree slope without trapping a skid', () => {
  for (const along of ['x', 'z']) {
    const world = flat(), slope = Math.tan(10 * Math.PI / 180);
    world.heightAt = world.terrainAt = world.groundAt = (x, z) => 195.7 + slope * (along === 'x' ? x : z);
    const s = ship(world); step(s, .5);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.quat);
    const normal = new THREE.Vector3(along === 'x' ? -slope : 0, 1, along === 'z' ? -slope : 0).normalize();
    assert(up.dot(normal) > .999, 'resting pose follows the skid support plane');
    step(s, 2, { thr: 1 });
    assert(!s.burning && !s.grounded && s.agl > 10, `${along} slope lift: ${s.mode}, agl ${s.agl}`);
    assert.equal(s.events.filter(e => e.type === 'takeoff').length, 1);
  }
});
check('VTOL beside a tree eight metres away clears the crown', () => {
  const world = flat(); world.treesNear = (x, z, r, cb) => cb(8, 0, .4, 25, 1);
  const s = ship(world); step(s, 3, { thr: 1 });
  assert(!s.burning && s.pos.y > 30, `lift beside tree: ${s.mode}, y ${s.pos.y}`);
});
check('slow body contact pushes out of trees and building walls without a wreck', () => {
  const treeWorld = flat(); treeWorld.treesNear = (x, z, r, cb) => cb(0, 13, .4, 25, 1);
  const wallWorld = flat(); wallWorld.buildingsNear = () => [{ pts: [[-20, 12], [20, 12], [20, 30], [-20, 30]], h: 30, top: 30 }];
  for (const world of [treeWorld, wallWorld]) {
    const s = ship(world); s.placeInAir(0, 4, 0, 0, 0); s.vel.set(0, 2, 4);
    const before = s.pos.clone(); s.checkWorld();
    assert(!s.burning && !has(s, 'crashed'));
    assert(s.pos.distanceTo(before) > .1, 'contact must actually push the hull clear');
  }
});
check('rising skid contact is cleared without cancelling the climb', () => {
  const s = ship(); s.grounded = false; s.mode = 'air'; s.pos.y -= .1; s.vel.y = 20;
  s.checkWorld();
  assert(!s.burning && !s.grounded && s.vel.y === 20);
  assert(s.pos.y >= 2.1);
});
check('holding W and ArrowDown from the ground reaches space within 60 seconds', () => {
  const s = ship(); let elapsed = 0;
  while (!s.inSpace && !s.burning && elapsed < 60) { step(s, DT, { thr: 1, pitch: 1 }); elapsed += DT; }
  assert(s.inSpace && has(s, 'space-enter'), `launch: ${s.mode}, y ${s.pos.y}, time ${elapsed}`);
  assert(s.pos.y >= SPACE_ALT - 100, 'actually climbed above the map');
});
check('vehicle-manager launch stays upright and climbs with the main-loop input on a cross-slope', () => {
  const storage = globalThis.localStorage;
  globalThis.localStorage = { getItem: key => key === 'yr-space' ? '1' : null, setItem() {}, removeItem() {} };
  try {
    const world = flat(), slope = Math.tan(10 * Math.PI / 180);
    world.heightAt = world.terrainAt = world.groundAt = (x, z) => 195.7 + x * slope;
    const vehicles = createVehicles({ scene: new THREE.Scene(), world, tuning: { ...TUNING_DEFAULTS }, roadPlacementAllowed: () => false });
    vehicles.car.reset(0, 0, 0);
    assert(vehicles.choose('jet', 'ship'));
    const s = vehicles.ship, player = vehicles.player, up = new THREE.Vector3();
    const input = { throttle: 1, brake: 1, steer: 0, handbrake: false, lean: false,
      jet: { thr: 1, pitch: 1, roll: 0, yaw: 0 } };
    let lastHeight = s.pos.y, reachedSpace = false;
    for (let second = 1; second <= 60; second++) {
      // Two physics ticks per rendered frame, through the same active proxy as main.js.
      for (let frame = 0; frame < 60 && !s.inSpace; frame++) {
        for (let tick = 0; tick < 2 && !s.inSpace; tick++) {
          player.savePrev(); player.step(DT, input);
          assert(up.set(0, 1, 0).applyQuaternion(s.quat).y >= 0, `pitched over at ${second}s`);
          assert(!s.burning, `wrecked at ${second}s`);
        }
        player.interpolate(.5); player.input = input; player.syncMesh(1 / 60);
      }
      assert(s.pos.y > lastHeight, `altitude stopped rising at ${second}s: ${s.pos.y}`);
      lastHeight = s.pos.y;
      if (s.inSpace) { reachedSpace = true; break; }
      if (second === 20) assert(s.pos.y > 1000, 'twenty seconds of held launch input');
    }
    assert(reachedSpace, 'continued climb reaches space within sixty seconds');
  } finally {
    if (storage === undefined) delete globalThis.localStorage; else globalThis.localStorage = storage;
  }
});
check('a thirty metre per second nose-first terrain impact still crashes', () => {
  const s = ship(); s.placeInAir(0, 14, 0, 0, 0);
  s.quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); s.vel.set(0, -30, 0);
  step(s, .2); assert(has(s, 'crashed')); assert.equal(s.events.at(-1).reason, 'impact');
});
check('atmospheric pitch guard allows recovery, level rolls and unrestricted space pitch', () => {
  const s = ship(), up = new THREE.Vector3(), nose = new THREE.Vector3();
  for (let i = 0; i < 600; i++) s.steerPose(DT, { pitch: 1 });
  assert(up.set(0, 1, 0).applyQuaternion(s.quat).y >= 0);
  assert(nose.set(0, 0, 1).applyQuaternion(s.quat).y > .999);
  assert.equal(Math.abs(s.ang.x), 0, 'blocked pitch reports no angular motion');
  for (let i = 0; i < 120; i++) s.steerPose(DT, { pitch: -1 });
  assert(up.set(0, 1, 0).applyQuaternion(s.quat).y > .5, 'can lower the nose again');
  s.quat.identity();
  for (let i = 0; i < 343; i++) s.steerPose(DT, { roll: 1 });
  assert(up.set(0, 1, 0).applyQuaternion(s.quat).y < -.99, 'level rolls remain available');
  s.quat.identity(); s.inSpace = true;
  for (let i = 0; i < 400; i++) s.steerPose(DT, { pitch: 1 });
  assert(up.set(0, 1, 0).applyQuaternion(s.quat).y < -.5, 'space pitch can pass vertical');
});
check('a fast nose hit is not mistaken for a simultaneous skid touchdown', () => {
  const world = flat(); world.heightAt = (x, z) => z > 11 ? 5 : 0;
  const s = ship(world); s.grounded = false; s.mode = 'air'; s.vel.set(0, 0, 30);
  s.checkWorld(); assert(has(s, 'crashed')); assert(!has(s, 'landed'));
});
check('nose-up control, atmosphere speed cap and air brake', () => {
  const s = ship(); s.placeInAir(0, 1000, 0, 0, 25000);
  step(s, .25, { pitch: 1 }); assert(new THREE.Vector3(0, 0, 1).applyQuaternion(s.quat).y > 0);
  step(s, .25, { thr: 1 }); assert(s.vel.length() <= 25000 / 3.6 + 1e-6);
  const speed = s.vel.length(); step(s, 1, { brake: true }); assert(s.vel.length() < speed * .6);
});
check('hard atmosphere impact crashes once and wreck stops', () => {
  const s = ship(); s.placeInAir(0, 8, 0, 0, 0); s.vel.y = -40;
  step(s, .25); assert(has(s, 'crashed')); step(s, 5);
  assert.equal(s.events.filter(e => e.type === 'crashed').length, 1); assert.equal(s.vel.length(), 0);
  s.reset(0, 0, 0); assert(!s.burning && s.grounded);
});
check('atmosphere obstacles: trees, buildings, water and fast terrain crossing', () => {
  const treeWorld = flat(); treeWorld.treesNear = (x, z, r, cb) => cb(0, 30, .4, 25, 1);
  const buildingWorld = flat(); buildingWorld.buildingsNear = () => [{ pts: [[-20, 30], [20, 30], [20, 50], [-20, 50]], h: 30, top: 30 }];
  const terrainWorld = flat(); terrainWorld.heightAt = (x, z) => z > 25 && z < 30 ? 20 : 0;
  for (const world of [treeWorld, buildingWorld, terrainWorld]) {
    const s = ship(world); s.placeInAir(0, 10, 0, 0, 25000); step(s, DT); assert(has(s, 'crashed'));
  }
  const waterWorld = flat(); waterWorld.waterLevelAt = () => 1;
  const wet = ship(waterWorld); wet.placeInAir(0, 8, 0, 0, 0); step(wet, 10, { thr: -1 });
  assert(has(wet, 'crashed')); assert.equal(wet.events.at(-1).reason, 'water');
});
check('100 km transition fires once and freezes game-world position', () => {
  const s = ship(); s.placeInAir(0, SPACE_ALT - 1, 0, 0, 0); s.vel.y = 200;
  step(s, .05, { thr: 1 }); assert(s.inSpace); assert(has(s, 'space-enter'));
  const frozen = s.pos.clone(); step(s, 2, { thr: 1 }); assert(s.pos.equals(frozen));
  assert.equal(s.events.filter(e => e.type === 'space-enter').length, 1);
});
check('space exponential acceleration, hold, deceleration and 100c cap', () => {
  const s = space(); step(s, 10, { thr: 1 });
  assert(Math.abs(s.spaceVel.length() / (300 * Math.exp(7)) - 1) < 1e-10);
  const speed = s.spaceVel.length(); step(s, 2); assert.equal(s.spaceVel.length(), speed);
  step(s, 10, { thr: -1 }); assert(Math.abs(s.spaceVel.length() - 300) < 1e-6);
  step(s, 2, { thr: -1 }); assert.equal(s.spaceVel.length(), 0);
  step(s, DT, { thr: 1 }); assert(s.spaceVel.length() >= 300);
  step(s, 30, { thr: 1 }); assert(Math.abs(s.spaceVel.length() / (100 * C_LIGHT) - 1) < 1e-12);
  assert(s.spaceVel.length() <= 100 * C_LIGHT);
});
check('swept 100c collision, earliest body wins regardless of list order', () => {
  const s = space(100 * C_LIGHT), solid = body(s, 'solid', 1e8, 10), star = body(s, 'star', 2e8, 1000);
  s.setBodies(() => [star, solid]); step(s, DT);
  assert(has(s, 'crashed')); assert(!has(s, 'burned'));
  assert(Math.abs(s.spacePos.distanceTo(solid.pos) - 10) < .01);
  assert.equal(s.spaceVel.length(), 0); const stopped = s.spacePos.clone(); step(s, 2, { thr: 1 }); assert(s.spacePos.equals(stopped));
});
check('swept near miss does not hit and stationary outside is safe', () => {
  const s = space(100 * C_LIGHT), solid = body(s, 'solid', 1e8, 10); solid.pos.x = 11;
  s.setBodies(() => [solid]); step(s, DT); assert(!has(s, 'crashed'));
  s.spaceVel.set(0, 0, 0); step(s, 1); assert(!has(s, 'crashed'));
});
check('slow solid landing, moving body follow, outward takeoff', () => {
  const s = space(40), solid = body(s, 'solid', 1001);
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
  assert(sideways.spaceVel.x > 6 && Math.abs(sideways.spaceVel.z) < 1e-9, 'gravity accumulates toward the body, independently of the nose');
});
check('readouts, low-poly model, engine glow and retracting skids', () => {
  const s = ship(); s.vel.set(950, 0, 0); assert.equal(s.speedReading(), '3,420 km/h');
  s.inSpace = true; s.grounded = false; s.spaceVel.set(.031 * C_LIGHT, 0, 0); assert.equal(s.speedReading(), '0.031c');
  s.spaceVel.set(42 * C_LIGHT, 0, 0); assert.equal(s.speedReading(), '42.0c');
  assert.equal(s.mesh.name, 'jet-ship'); const box = new THREE.Box3().setFromObject(s.mesh);
  assert(box.max.z - box.min.z > 24 && box.max.z - box.min.z < 26);
  let triangles = 0; s.mesh.traverse(m => { if (m.isMesh) { assert(!m.material.map); triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; } });
  assert(triangles < 1500); s.throttle = 1; s.syncMesh(1); assert(s.mesh.userData.glow.emissiveIntensity > 4); assert(s.gear < .02);
});

console.log(`${results.filter(Boolean).length}/${results.length} ship checks passed`);
if (results.includes(false)) process.exitCode = 1;
