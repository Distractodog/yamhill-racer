import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSpaceUnlock } from '../game/src/spaceunlock.js';
import { VEHICLE_TYPES, vehicleTypes, typeInfo, loadVehicleTypes, sanitizeVehicleTypes,
  buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { createVehicleTypeSelector } from '../game/src/vehicletypeselector.js';

const fakeStorage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};
const storage = fakeStorage();
globalThis.localStorage = storage;
let messages = 0;
const jet = { kind: 'jet', type: 'blackbird', pos: { y: 25000 },
  vel: new THREE.Vector3(3300 / 3.6, 0, 0),
  say(text, duration) { assert.equal(text, 'Space travel unlocked'); assert.equal(duration, 4); messages++; } };
const unlock = createSpaceUnlock({ storage });
const shipListed = list => list.some(t => t.id === 'ship');
for (const types of Object.values(VEHICLE_TYPES)) assert(!shipListed(types));
assert.equal(typeInfo('jet', 'ship').id, 'fighter');
assert.equal(sanitizeVehicleTypes({ jet: 'ship' }, storage).jet, 'fighter');
storage.setItem('yr-vtype-1', JSON.stringify({ jet: 'ship' }));
assert.equal(loadVehicleTypes(storage).jet, 'fighter');
const selector = createVehicleTypeSelector({}, { storage });
assert.equal(selector.setType('jet', 'ship'), false);
for (const change of [{ type: 'fighter' }, { kind: 'car' }, { pos: { y: 24999 } },
  { vel: new THREE.Vector3(3299 / 3.6, 0, 0) }]) {
  unlock.update({ ...jet, ...change }, 2);
  assert(!unlock.unlocked);
}
unlock.update(jet, .75);
unlock.update({ ...jet, pos: { y: 0 } }, .1);
unlock.update(jet, .5);
assert(!unlock.unlocked, 'condition must be continuous');
unlock.update(jet, NaN);
unlock.update(jet, -.5);
assert(!unlock.unlocked);
unlock.update(jet, .5);
assert(unlock.unlocked);
assert.equal(storage.getItem('yr-space'), '1');
assert.equal(messages, 1);
unlock.update(jet, 5);
assert.equal(messages, 1);
assert(createSpaceUnlock({ storage }).unlocked, 'persists across instances');
assert(shipListed(VEHICLE_TYPES.jet));
assert.equal(VEHICLE_TYPES.jet.at(-1).id, 'ship');
assert.equal(typeInfo('jet', 'ship').physics.flight, 'ship');
assert.equal(loadVehicleTypes(storage).jet, 'ship');
assert(!shipListed(vehicleTypes('jet', { race: true })), 'races never offer secrets');
assert(buildVehicleTypeModel('jet', 'ship').isObject3D, 'missing builder falls back safely');
const locked = fakeStorage();
assert(!shipListed(vehicleTypes('jet', { storage: locked })));
assert.equal(loadVehicleTypes(locked).jet, 'fighter', 'explicit storage is respected');
const broken = { getItem() { throw Error('disabled'); }, setItem() { throw Error('disabled'); } };
assert(!shipListed(vehicleTypes('jet', { storage: broken })));
const transient = createSpaceUnlock({ storage: broken });
transient.update(jet, 1);
transient.update(jet, 1);
assert(transient.unlocked);
assert.equal(messages, 2, 'storage failure does not repeat announcement');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('denied'); } });
assert.doesNotThrow(() => createSpaceUnlock());
assert(!shipListed(VEHICLE_TYPES.jet));
delete globalThis.localStorage;
console.log('Space unlock: thresholds, continuity, persistence, storage errors, hidden types and race exclusion passed.');
