// Earth mode wiring (game/src/earth/earthmode.js) with a fake earth world: picking a place switches every vehicle onto
// it and hides Yamhill; the vehicle waits for loaded cells (the ones around up to AROUND_MAX longer, or HOLD_MAX); H / the ship's re-entry restore everything
// exactly; the credits line shows only in Earth mode.   node tools/earth_mode_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createVehicles } from '../game/src/vehicles.js';
import { TUNING_DEFAULTS } from '../game/src/car.js';
import { createSpaceIntegration } from '../game/src/space/integration.js';
import { createRespawnHold } from '../game/src/respawnhold.js';
import { createEarthMode, HOLD_MAX, AROUND_MAX } from '../game/src/earth/earthmode.js';

const values = new Map([['yr-space', '1']]);
globalThis.localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
const elements = new Map(), bodyClasses = new Set();
globalThis.document = { createElement: tag => tag === 'canvas' ? { getContext: () => ({ strokeStyle: '', fillStyle: '', lineWidth: 1, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {} }) } : ({ tag, style: { cssText: '' }, hidden: false, textContent: '', classList: { toggle() {} } }),
  body: { classList: { toggle: (c, on) => (on ?? !bodyClasses.has(c)) ? bodyClasses.add(c) : bodyClasses.delete(c) }, append(...nodes) { for (const node of nodes) elements.set(node.id, node); } },
  head: { append() {} } };
globalThis.addEventListener = () => {};

const world = { spawn: [0, 0], group: new THREE.Group(), heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0,
  surfaceAt: () => 3, normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, pendingTiles: () => 0, mapContains: () => true, treesNear() {}, buildingsNear: () => [], extent: [-1e6, -1e6, 1e6, 1e6] };
const scene = new THREE.Scene();
const markers = new THREE.Group(); markers.name = 'race-markers'; scene.add(markers, world.group);
const renderer = { autoClear: true, getClearAlpha: () => 1, getClearColor: c => c.set(0), setClearColor() {}, clear() {}, clearDepth() {}, render() {} };
let space;
const vehicles = createVehicles({ scene, world, tuning: { ...TUNING_DEFAULTS }, roadPlacementAllowed: () => false,
  canSwitch: (k, id) => !space || space.canSwitch(k, id) });
const all = () => [...new Set([vehicles.car, vehicles.bike, vehicles.jet, vehicles.heli, ...(vehicles.aircraft || [])])].filter(Boolean);
const respawnHold = createRespawnHold({ world, vehicles: [vehicles.car, vehicles.bike, ...vehicles.aircraft], current: () => vehicles.current });
space = createSpaceIntegration({ renderer, scene, world, vehicles, home: () => [0, 0], respawnHold });
const minimapCalls = [];
const minimapFrames = [];
const minimap = { setEarthAway: v => minimapCalls.push(v), setEarthFrame: f => minimapFrames.push(f) };
const camera = new THREE.PerspectiveCamera();

// fake earth worlds: ground 50 m up, cells "load" when the test says so
const made = [];
function fakeEarth({ lat, lon, name }) {
  const w = { ...world, name, lat, lon, isEarth: true, group: new THREE.Group(), credits: 'TEST CREDITS', loaded: false, pending: 3, frame: { lat0: lat, lon0: lon },
    heightAt: () => 50, terrainAt: () => 50, groundAt: () => 50, spawn: [0, 0], updates: 0, disposed: false };
  Object.assign(w, { loadedAt: () => w.loaded, pendingTiles: () => w.pending, spawnPoint: () => [100, 200, 0.5],
    update(p) { assert(p && Number.isFinite(p.x)); w.updates++; }, dispose() { w.disposed = true; } });
  made.push(w); return w;
}
let deferred = null;
const createWorld = async opts => deferred ? deferred.then(() => fakeEarth(opts)) : fakeEarth(opts);
const earth = createEarthMode({ scene, world, vehicles, respawnHold, space, minimap, createWorld, log: () => {} });
const frame = (dt = 1 / 60) => { space.update(dt); earth.update(dt, camera); };
const proto = v => Object.getPrototypeOf(v.world);

for (const v of all()) v.safe = [[1, 2, 0]];
const before = new Map(all().map(v => [v, { world: proto(v), t: v.t, gravity: v.t.gravity, safe: v.safe }]));
assert(before.size >= 3, 'car, bike and the aircraft slot');
assert.equal(elements.get('earth-credits').hidden, true, 'no credits in Yamhill');
assert.equal(earth.mode, 'yamhill');

// pick a place
assert.equal(await earth.go(48.8584, 2.2945, 'Paris'), true);
const paris = made[0];
assert(earth.active && earth.world === paris && paris.group.parent === scene);
for (const v of all()) { assert.equal(proto(v), paris, `${v.kind} drives on the earth world`); assert.equal(v.t, before.get(v).t, 'tuning untouched'); }
frame();
assert.equal(world.group.visible, false, 'Yamhill hidden (space.update would show it)');
assert.equal(paris.group.visible, true);
assert.equal(markers.visible, false, 'race markers hidden');
assert(bodyClasses.has('earth-mode'));
assert.deepEqual(minimapCalls, [true], 'M opens on the Earth tab');
assert.deepEqual(minimapFrames, [paris.frame], 'the corner map gets the place\'s frame');
const credits = elements.get('earth-credits');
assert.equal(credits.hidden, false); assert.equal(credits.textContent, 'TEST CREDITS');
assert.match(elements.get('earth-label').textContent, /48\.8584, 2\.2945 · Paris/);

// spawn waits for the cells around it
const car = vehicles.current;
for (let i = 0; i < 30; i++) frame(0.1);
assert(earth.holding && earth.blocked, 'held while unloaded');
assert.equal(car.pos.x, 100); assert.equal(car.pos.z, 200); assert(car.pos.y >= 50, 'held above the earth ground');
paris.loaded = true; frame(0.1);
assert(earth.holding, 'still held while tiles are pending');
for (let t = 0.1; t < AROUND_MAX - 0.15; t += 0.1) frame(0.1);
assert(earth.holding, `held up to ${AROUND_MAX} s after the spot itself is loaded`);
paris.pending = 0; frame(0.1);
assert(!earth.holding && !earth.blocked && earth.mode === 'earth', 'placed once loaded');
assert(Math.abs(car.pos.x - 100) < 1e-6 && Math.abs(car.pos.z - 200) < 1e-6);
assert(paris.updates > 30, 'streams every frame');
// R on Earth holds on the earth world's ground (loaded here: no hold)
car.resetToSafe(); assert.equal(respawnHold.blocked, false);

// another place mid-game: the first world is disposed, the hold waits for real ground
assert.equal(await earth.go(45.3735, -121.6959, 'Mount Hood'), true);
const hood = made[1];
assert(paris.disposed && !paris.group.parent && hood.group.parent === scene);
for (const v of all()) assert.equal(proto(v), hood);
// (while Mount Hood loaded, the mode said so, not 'earth' for the old place)
for (let t = 0; t <= HOLD_MAX + 0.5; t += 0.5) frame(0.5);
assert(earth.holding, 'timeout must not release onto absent ground');
hood.loaded = true; frame(); assert(!earth.holding);
// another place loading while one is active: mode 'loading' (not the old place's 'earth'), then 'placing'
{
  let go; deferred = new Promise(r => { go = r; });
  const next = earth.go(46.5, 7.9, 'Alps');
  assert.equal(earth.mode, 'loading', 'loading while the old place is still shown'); assert(earth.blocked);
  go(); assert.equal(await next, true); deferred = null;
  assert.equal(earth.mode, 'placing');
  const alps = made.at(-1), updates = alps.updates;
  frame(); assert.equal(alps.updates, updates + 1, 'streams around the spawn spot while holding');
  alps.loaded = true; alps.pending = 0; frame();
  assert.equal(earth.mode, 'earth');
}

// H: everything back exactly
assert.equal(earth.leave(), true);
for (const v of all()) {
  const b = before.get(v);
  assert.equal(proto(v), b.world, `${v.kind} back on Yamhill`); assert.equal(v.t, b.t); assert.equal(v.t.gravity, b.gravity);
  assert.equal(v.safe, b.safe, 'safe spots restored');
}
frame();
assert(hood.disposed && !hood.group.parent);
assert.equal(world.group.visible, true); assert.equal(markers.visible, true);
assert(!bodyClasses.has('earth-mode')); assert.equal(credits.hidden, true);
assert.deepEqual(minimapCalls, [true, false]);
assert.equal(earth.mode, 'yamhill'); assert.equal(earth.leave(), false);

// H while a place is still loading: nothing switches, the late world is disposed
let release; deferred = new Promise(r => { release = r; });
const pending = earth.go(10, 10, 'Late');
assert.equal(earth.mode, 'loading'); assert(earth.blocked);
earth.leave(); release(); assert.equal(await pending, false);
assert(made.at(-1).name === 'Late' && made.at(-1).disposed && !earth.active && proto(vehicles.car) === world);
deferred = null;

// the ship's re-entry from space returns to Yamhill and disposes the earth world
await earth.go(-33.86, 151.21, 'Sydney');
const sydney = made.at(-1), ship = space.ship;
ship.spaceVel.set(0, 0, 10000); ship.onEvent('reentry', { body: 'earth', name: 'Earth' });
assert(!earth.active && sydney.disposed, 're-entry leaves Earth mode');
for (const v of all()) assert.equal(proto(v), before.get(v).world);
frame();
assert.equal(world.group.visible, true);

// bad input is refused without side effects
assert.equal(await earth.go(NaN, 0, 'x'), false); assert.equal(earth.mode, 'yamhill');
console.log('PASS earth mode: vehicles switch and restore exactly, Yamhill hidden/restored, spawn hold, credits, re-entry, cancel.');
