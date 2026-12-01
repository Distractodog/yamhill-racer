import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createVehicles } from '../game/src/vehicles.js';
import { TUNING_DEFAULTS } from '../game/src/car.js';
import { createSpaceIntegration } from '../game/src/space/integration.js';
import { createCosmetics } from '../game/src/cosmetics.js';

const values = new Map([['yr-space', '1']]);
globalThis.localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
const world = { spawn: [0, 0], group: new THREE.Group(), heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [], extent: [-1e6, -1e6, 1e6, 1e6] };
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x99bbdd); scene.fog = new THREE.Fog(0x99bbdd, 250, 1500);
const renders = [], renderer = { autoClear: true, getClearAlpha: () => 1, getClearColor: c => c.set(0), setClearColor() {}, clear() { renders.push('clear'); }, clearDepth() { renders.push('depth'); }, render(s) { renders.push(s); } };
const requests = [];
let space;
const vehicles = createVehicles({ scene, world, tuning: { ...TUNING_DEFAULTS }, roadPlacementAllowed: () => false,
  canSwitch: (k, id) => !space || space.canSwitch(k, id) });
space = createSpaceIntegration({ renderer, scene, world, vehicles, home: () => [123, 456], respawnHold: { cancel() {}, request(v) { requests.push(v); } } });
const { ship } = space, camera = new THREE.PerspectiveCamera(70, 1.6, .3, 2200);
vehicles.car.reset(0, 0, 0);
vehicles.car.grounded = false;
assert.equal(vehicles.choose('jet', 'ship'), false, 'no ship selection in flight');
assert.equal(vehicles.getType('jet'), 'fighter', 'refusal precedes changing selected type');
vehicles.car.grounded = true;
assert(vehicles.choose('jet', 'ship')); assert.equal(vehicles.current, ship);
assert.equal(ship.mesh.name, 'jet-ship');
for (const wheel of ship.mesh.userData.wheels) assert(wheel.holder.isObject3D && wheel.spin.isObject3D && wheel.r > 0);
const cosmetics = createCosmetics(vehicles); cosmetics.prepare('jet', ship.mesh);
space.goTo('moon', 2000);
assert(ship.inSpace && !ship.grounded && !world.group.visible);
assert.equal(vehicles.choose('car'), false); assert.equal(vehicles.switchTo('bike'), false);
assert.equal(vehicles.setType('jet', 'fighter'), false);
assert(space.updateCamera(camera, 0)); space.prepare(camera); space.render(camera);
assert.equal(renderer.autoClear, true); assert(scene.background.isColor);
assert.deepEqual(renders, ['clear', 'depth', space.view.scene, 'depth', scene]);
assert(camera.position.toArray().every(Number.isFinite));
// Land using the real Ship collision and event path, not an assigned landed flag.
space.goTo('moon', 30); ship.spaceVel.set(0, -10, 0);
for (let i = 0; i < 600 && !ship.landedOn; i++) ship.step(1 / 120, { jet: {} });
assert.equal(ship.landedOn, 'moon'); assert.match(ship.msg, /Landed on Moon/);
const savedS = ship.spacePos.clone();
assert(vehicles.choose('car')); assert(space.planet); assert(!scene.children.includes(ship.mesh));
assert.equal(vehicles.car.world.gravity, 1.62); assert.equal(vehicles.car.t.gravity, 24 * 1.62 / 9.81);
assert.equal(vehicles.choose('jet', 'fighter'), false);
assert.equal(vehicles.getType('jet'), 'ship');
for (let i = 0; i < 600; i++) vehicles.car.step(1 / 120, { throttle: 1, brake: 0, steer: .1 });
space.update(0);
assert(vehicles.car.pos.length() > 20, 'drives on the planet');
assert(vehicles.choose('bike', 'sport')); assert.equal(vehicles.bike.t.gravity, 24 * 1.62 / 9.81);
assert(vehicles.choose('car', 'rally')); assert.equal(vehicles.car.t.gravity, 24 * 1.62 / 9.81);
const planet = space.planet;
camera.position.set(0, 10, 20); space.prepare(camera); assert(space.view.camera.matrixWorld.elements.every(Number.isFinite));
assert(vehicles.choose('jet', 'ship')); assert.equal(space.planet, null); assert(!scene.children.includes(planet.mesh));
assert.equal(ship.landedOn, 'moon'); assert(ship.spacePos.equals(savedS));
assert.equal(vehicles.car.t.gravity, TUNING_DEFAULTS.gravity);
ship.step(1 / 120, { jet: { thr: 1 } }); assert.equal(ship.landedOn, null); assert(ship.inSpace);
// Events must use the saved home and a ground hold, rather than an aircraft air respawn.
ship.spaceVel.set(0, 0, 10000); ship.onEvent('reentry', { body: 'earth', name: 'Earth' });
assert.equal(ship.pos.y, 95000); assert.equal(ship.pos.x, 123); assert.equal(ship.pos.z, 456);
assert(ship.vel.length() * 3.6 <= 20000.001); assert.equal(ship.msg, 'Welcome home'); assert(world.group.visible);
space.goTo('sun', 2000); ship.onEvent('burned', { name: 'Sun' });
space.update(2.9); assert(ship.inSpace); space.update(.2);
assert(!ship.inSpace && ship.grounded && world.group.visible); assert.equal(requests.at(-1), ship);
assert.deepEqual([ship.pos.x, ship.pos.z], [123, 456]);
space.view.dispose();
console.log('PASS space integration: garage guards/model consumers, real landing, planet driving/type changes, takeoff, render ordering, reentry and held ground respawn.');
