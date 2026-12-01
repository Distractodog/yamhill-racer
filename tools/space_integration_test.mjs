import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import { createVehicles } from '../game/src/vehicles.js';
import { TUNING_DEFAULTS } from '../game/src/car.js';
import { createSpaceIntegration } from '../game/src/space/integration.js';
import { BODIES, C_LIGHT } from '../game/src/space/solarsystem.js';
import { createCosmetics } from '../game/src/cosmetics.js';

const values = new Map([['yr-space', '1']]);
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
space = createSpaceIntegration({ renderer, scene, world, vehicles, home: () => [123, 456], respawnHold: { cancel() {}, request(v) { requests.push(v); } } });
const { ship } = space, camera = new THREE.PerspectiveCamera(70, 1.6, .3, 2200);
vehicles.car.reset(0, 0, 0);
vehicles.car.grounded = false;
assert.equal(vehicles.choose('jet', 'ship'), false, 'no ship selection in flight');
assert.equal(vehicles.getType('jet'), 'fighter', 'refusal precedes changing selected type');
vehicles.car.grounded = true;
assert(vehicles.choose('jet', 'ship')); assert.equal(vehicles.current, ship);
assert.equal(ship.mesh.name, 'jet-ship');
assert(ship.cam.jet && ship.cam.chaseDistance < 2 && ship.cam.chaseHeight < 2, 'jet camera uses scale multipliers');
assert.equal(space.updateCamera(camera, 0), false, 'atmosphere delegates to the jet camera');
// Exercise main.js's real atmospheric chase with the ship's actual camera scales.
{
  const source = fs.readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  const cameraCode = source.slice(source.indexOf('let camMode = 0;'), source.indexOf('function updateCamera(dt)'));
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 3);
  const climber = { cam: ship.cam, renderPos: new THREE.Vector3(0, 1000, 0), renderQuat: pose,
    vel: new THREE.Vector3(0, 0, 800).applyQuaternion(pose), mode: 'air', hit: 0, landing: 0 };
  const chaseCamera = new THREE.PerspectiveCamera(68, 1.6, .1, 10000);
  const ctx = vm.createContext({ THREE, vehicles: { current: climber }, world, camera: chaseCamera });
  vm.runInContext(cameraCode + '\nthis.tick = updateJetCamera;', ctx);
  for (let i = 0; i < 120; i++) {
    climber.renderPos.addScaledVector(climber.vel, 1 / 60); ctx.tick(1 / 60);
    assert(chaseCamera.position.distanceTo(climber.renderPos) < 50, 'ship stays framed during steep climbs');
  }
  assert(chaseCamera.position.y > 2300, 'atmospheric chase follows the climb');
}
assert.equal(space.setTarget('not-a-body'), false);
assert(space.setTarget('moon')); assert.equal(space.targetId, 'moon');
const nav = () => elements.get('space-navigation'), marker = () => elements.get('space-target');
space.prepare(camera);
const climbGuide = scene.getObjectByName('space-climb-guide'), guide = space.view.scene.getObjectByName('space-guide');
assert(climbGuide.visible && !guide.visible, 'ground target has a climb guide');
assert(climbGuide.geometry.attributes.position.getY(1) > 1000);
assert(space.setTarget('triton'), 'map can target a moon beyond the T cycle');
assert(space.setTarget(null)); assert(!climbGuide.visible && !guide.visible);
const cycle = BODIES.filter(b => b.parent === null || b.parent === 'sun' || b.id === 'moon');
for (const b of cycle) { assert(space.cycleTarget()); assert.equal(space.targetId, b.id); }
assert(space.cycleTarget()); assert.equal(space.targetId, null, 'cycling past the last body clears');
assert(space.setTarget('moon'));

for (const wheel of ship.mesh.userData.wheels) assert(wheel.holder.isObject3D && wheel.spin.isObject3D && wheel.r > 0);
const cosmetics = createCosmetics(vehicles); cosmetics.prepare('jet', ship.mesh);
space.goTo('moon', 2000);
space.updateCamera(camera, 0); space.prepare(camera);
assert.match(nav().textContent, /Moon · 2 km · ETA/ , 'navigation distance is measured to the surface');
assert(guide.visible && !marker().hidden, 'navigation guide and marker show outside 1 km');
space.goTo('moon', 900); space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);
assert(!guide.visible && marker().hidden, `guide and marker hide at 1 km above the surface (guide=${guide.visible}, marker=${marker().hidden})`);
space.goTo('moon', 2000); space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);
assert(guide.visible && !marker().hidden, 'guide and marker return above 1 km');
space.goTo('moon', 2000);
assert(ship.inSpace && !ship.grounded && !world.group.visible);
assert.equal(vehicles.choose('car'), false); assert.equal(vehicles.switchTo('bike'), false);
assert.equal(vehicles.setType('jet', 'fighter'), false);
renders.length = 0;
assert(space.updateCamera(camera, 0)); space.prepare(camera); space.render(camera);
assert.equal(space.view.camera.layers.mask, 1, 'guide overlay restores camera layers');
assert.equal(renderer.autoClear, true); assert(scene.background.isColor);
assert.deepEqual(renders, ['clear', 'depth', space.view.scene, 'depth', scene, space.view.scene]);
assert(camera.position.toArray().every(Number.isFinite));
assert(guide.visible && !climbGuide.visible, 'space target has a camera-relative guide');
assert([...guide.geometry.attributes.position.array].every(n => Number.isFinite(n) && Math.abs(n) < 100200), 'no raw astronomical positions in GPU buffer');
const previousCamera = camera.position.clone(), previousUp = camera.up.clone(), previousAim = camera.getWorldDirection(new THREE.Vector3());
ship.quat.setFromEuler(new THREE.Euler(.4, Math.PI / 2, .5)); ship.afterReset();
const ideal = new THREE.Vector3(0, 12, -42).applyQuaternion(ship.renderQuat).add(ship.renderPos);
space.updateCamera(camera, 0, 1 / 60);
assert(camera.position.distanceTo(previousCamera) > 0 && camera.position.distanceTo(ideal) > 10, 'chase eases instead of snapping on turns');
assert(camera.up.distanceTo(previousUp) > 0 && camera.up.distanceTo(new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quat)) > .1);
assert(camera.getWorldDirection(new THREE.Vector3()).distanceTo(previousAim) < .5, 'look target also eases');
for (let i = 0; i < 120; i++) space.updateCamera(camera, 0, 1 / 60);
assert(camera.position.distanceTo(ideal) < .02, 'chase settles in the expected direction');
ship.spaceVel.set(100 * C_LIGHT, 0, 0);
space.updateCamera(camera, 0, 1 / 60);
assert(camera.position.distanceTo(ideal) > .1 && camera.position.distanceTo(ship.renderPos) < 100, 'speed pull remains bounded at 100c');
space.updateCamera(camera, 2, 1 / 60);
assert(camera.position.distanceTo(new THREE.Vector3(0, 2, 8).applyQuaternion(ship.renderQuat).add(ship.renderPos)) < 1e-9, 'cockpit remains rigid');
space.prepare(camera); space.render(camera);
assert.equal(space.view.scene.getObjectByName('warp-streaks').visible, true, 'space velocity reaches the view');
ship.spaceVel.set(0, 0, 0); space.prepare(camera); space.render(camera);
assert.equal(space.view.scene.getObjectByName('warp-streaks').visible, false, 'stopped ship hides streaks');
assert(space.setTarget(null)); assert(!guide.visible);
space.goTo('moon', 1000); space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);

const approachGround = scene.getObjectByName('planet-ground-moon');
assert(approachGround && scene.getObjectByName('space-surface').visible, 'approach shows terrain');
assert.equal(space.view.scene.getObjectByName('moon').visible, true, 'near sphere stays visible');
assert.equal(camera.far, 2200, 'foreground clipping restored after rendering');
assert.equal(markers.visible, false); assert.equal(pin.visible, false);
space.goTo('moon', 10000); space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);
assert.equal(space.view.scene.getObjectByName('moon').visible, true, 'distant sphere restored');
assert.equal(scene.getObjectByName('space-surface').visible, false);
space.goTo('moon', 2000); space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);
assert(Math.abs(approachGround.material.opacity - .5) < .001, 'ground fades through the final 3 km');
assert.equal(scene.getObjectByName('space-surface').scale.x, 1, 'ground stays at true metre scale');
assert(space.view.scene.getObjectByName('near-body-curvature').visible, 'curved surface remains at close range');
// Land using the real Ship collision and event path, not an assigned landed flag.
space.goTo('moon', 30); ship.spaceVel.set(0, -10, 0);
for (let i = 0; i < 960 && !ship.landedOn; i++) ship.step(1 / 120, { jet: { thr: -1 } });
assert.equal(ship.landedOn, 'moon'); assert.match(ship.msg, /Landed on Moon/);
const savedS = ship.spacePos.clone();
assert(vehicles.choose('car')); assert(space.planet); assert.equal(space.planet.mesh, approachGround, 'reuse approach terrain for driving'); assert(!scene.children.includes(ship.mesh));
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
assert.equal(space.view.scene.getObjectByName('moon').visible, true, 'sphere remains beneath driving terrain');
assert(vehicles.choose('jet', 'ship')); assert.equal(space.planet, null); assert(!scene.children.includes(planet.mesh));
assert.equal(ship.landedOn, 'moon'); assert(ship.spacePos.equals(savedS));
assert.equal(vehicles.car.t.gravity, TUNING_DEFAULTS.gravity);
space.updateCamera(camera, 0); space.prepare(camera); space.render(camera);
assert.equal(scene.getObjectByName('planet-ground-moon'), approachGround, 'landed ship retains terrain');
assert.equal(space.view.scene.getObjectByName('moon').visible, true);
ship.step(1 / 120, { jet: { thr: 1 } }); assert.equal(ship.landedOn, null); assert(ship.inSpace);
// Events must use the saved home and a ground hold, rather than an aircraft air respawn.
ship.spaceVel.set(0, 0, 10000); ship.onEvent('reentry', { body: 'earth', name: 'Earth' });
assert.equal(ship.pos.y, 95000); assert.equal(ship.pos.x, 123); assert.equal(ship.pos.z, 456);
assert(ship.vel.length() * 3.6 <= 20000.001); assert.equal(ship.msg, 'Welcome home'); assert(world.group.visible);
assert(markers.visible && !pin.visible, 'restore exact overlay visibility on return');
space.goTo('sun', 2000); ship.onEvent('burned', { name: 'Sun' });
space.update(2.9); assert(ship.inSpace); space.update(.2);
assert(!ship.inSpace && ship.grounded && world.group.visible); assert.equal(requests.at(-1), ship);
assert.deepEqual([ship.pos.x, ship.pos.z], [123, 456]);
// The same Earth → Mars route as the browser report, using live ephemerides at
// fixed physics steps. A render/update must not advance the orbital clock twice.
space.goTo('earth', 2e8); space.setTarget('mars'); assert(space.toggleAutopilot());
const mars = ship._bodies().find(b => b.id === 'mars');
let flightSteps = 0;
for (; flightSteps < 120 * 180 && ship.autopilot.active && !ship.burning; flightSteps++) ship.step(1 / 120, { jet: {} });
assert(!ship.burning && !ship.autopilot.active && ship.autopilot.holding, 'Earth → Mars arrives');
assert.match(ship.msg, /Arrived at Mars/);
assert(Math.abs(ship.spacePos.distanceTo(mars.pos) / mars.radius - 3) < .3);
assert(new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quat).dot(mars.pos.clone().sub(ship.spacePos).normalize()) > .999);
const parked = ship.spacePos.clone().sub(mars.pos), previousMars = mars.pos.clone();
space.update(1 / 60); space.prepare(camera); space.render(camera);
assert(mars.pos.equals(previousMars), 'render/update does not advance space physics');
for (let i = 0; i < 120 * 30; i++) {
  previousMars.copy(mars.pos); ship.step(1 / 120, { jet: {} });
  const movement = mars.pos.distanceTo(previousMars);
  assert(movement > 1 && movement < 1000, 'body moves smoothly every physics step');
  assert(ship.spaceVel.length() < 1e-6);
}
assert(ship.spacePos.clone().sub(mars.pos).distanceTo(parked) < .01);
console.log(`PASS real Earth → Mars arrival in ${(flightSteps / 120).toFixed(1)} s, smooth orbital carry and 30 s hold`);
space.view.dispose();
console.log('PASS space integration: garage guards/model consumers, real landing, planet driving/type changes, takeoff, render ordering, reentry and held ground respawn.');
