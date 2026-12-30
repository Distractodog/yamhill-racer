import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createVehicles } from '../game/src/vehicles.js';
import { TUNING_DEFAULTS } from '../game/src/car.js';
import { createSpaceIntegration } from '../game/src/space/integration.js';
import { BODIES } from '../game/src/space/solarsystem.js';
import { createSpawn } from '../game/src/spawn.js';

const values = new Map();
globalThis.localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
const elements = new Map();
globalThis.document = { createElement: tag => tag === 'canvas' ? { getContext: () => ({ strokeStyle: '', fillStyle: '', lineWidth: 1, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {} }) } : ({ tag, style: { cssText: '' }, hidden: false, textContent: '', classList: { toggle() {} } }),
  body: { classList: { toggle() {} }, append(...nodes) { for (const node of nodes) elements.set(node.id, node); } },
  head: { append() {} } };
globalThis.addEventListener = () => {};
const world = { spawn: [0, 0], group: new THREE.Group(), heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [], extent: [-1e6, -1e6, 1e6, 1e6] };
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x99bbdd); scene.fog = new THREE.Fog(0x99bbdd, 250, 1500);
const renders = [], renderer = { autoClear: true, getClearAlpha: () => 1, getClearColor: c => c.set(0), setClearColor() {}, clear() { renders.push('clear'); }, clearDepth() { renders.push('depth'); }, render(s) { renders.push(s); } };
const requests = [];
const markers = new THREE.Group(), pin = new THREE.Group();
markers.name = 'race-markers'; pin.name = 'pin-ribbon'; pin.visible = false; scene.add(markers, pin);
let space;
const vehicles = createVehicles({ scene, world, tuning: { ...TUNING_DEFAULTS }, roadPlacementAllowed: () => false,
  canSwitch: (k, id) => !space || space.canSwitch(k, id) });
space = createSpaceIntegration({ renderer, scene, world, vehicles, home: () => session.point, respawnHold: { cancel() {}, request(v) { requests.push(v); } } });
const { ship } = space, camera = new THREE.PerspectiveCamera(70, 1.6, .3, 2200);

const session = createSpawn();
let pickSpace, closed = 0, groundRequests = 0;
world.spawn = [-542, 440];
world.loadedAt = () => false;
world.spawnProgress = () => { groundRequests++; return { done: 0, total: 1 }; };
const minimap = { pickSpawn(ground, hint, spacePick) { pickSpace = spacePick; }, toggle() {} };
session.start({ world, car: vehicles.player, vehicles, space, minimap, clearKeys() {}, progress: { start() {}, stop() {}, read: () => ({}) },
  screen: { set() {}, choose() {}, close() { closed++; } }, challenges: { quit() {} } });
values.delete('yr-space');
assert.equal(await pickSpace('mars'), false, 'locked start refused');
assert(session.blocked);
space.unlock.update({ kind: 'jet', type: 'blackbird', pos: { y: 25000 }, vel: { length: () => 1000 }, say() {} }, 1);
assert(space.unlock.unlocked);
vehicles.car.grounded = false; // No ground streaming/settling prerequisite.
assert.equal(await pickSpace('invalid'), false);
assert(await pickSpace('mars'));
assert.equal(vehicles.current, ship); assert.equal(vehicles.getType('jet'), 'ship');
assert(ship.inSpace); assert.equal(ship.mode, 'space');
assert.equal(space.targetId, 'mars'); assert.equal(ship.autopilot.target, 'mars');
const mars = ship._bodies(0).find(b => b.id === 'mars');
assert(Math.abs(ship.spacePos.distanceTo(mars.pos) - mars.radius * 4) < .001, '3R above surface');
assert.equal(ship.spaceVel.length(), 0);
const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quat);
assert(facing.dot(new THREE.Vector3().subVectors(mars.pos, ship.spacePos).normalize()) > .999999);
assert.deepEqual(session.point, world.spawn); assert(!session.blocked); assert.equal(closed, 1);
assert.equal(groundRequests, 0, 'space spawn does not request home terrain');
assert.equal(await session.chooseSpace('moon'), false, 'start path is session-only');
assert.equal(vehicles.choose('car'), false, 'switching in space stays refused');
for (let i = 0; i < 120; i++) ship.step(1 / 120, { jet: {} });
assert.equal(ship.spaceVel.length(), 0, 'parked ship stays stopped');
assert(Math.abs(ship.spacePos.distanceTo(mars.pos) - mars.radius * 4) < .001);
for (const [id, height] of [['sun', BODIES.find(b => b.id === 'sun').radius * 10], ['earth', 1000000]]) {
  space.restoreWorld(); assert(space.startAt(id));
  const body = ship._bodies(0).find(b => b.id === id);
  assert(Math.abs(ship.spacePos.distanceTo(body.pos) - body.radius - height) < .001, id + ' standoff');
}
space.restoreWorld(); world.loadedAt = () => true; world.spawnProgress = () => { groundRequests++; return { done: 1, total: 1 }; }; await session.goHome();
assert(groundRequests > 0, 'H loads home on demand');
assert.equal(ship.pos.x, world.spawn[0]); assert.equal(ship.pos.z, world.spawn[1]);
console.log('PASS: unlocked space spawn, ship selection, Mars/Sun/Earth standoffs, target, parked pose, default home and deferred terrain');
