// "Continue where I left off": what is saved, what never is, and which saved places are refused.   node tools/lastplace_test.mjs
import assert from 'node:assert/strict';
import { createLastPlace, takePlace, readPlace, placeProblem, PLACE_KEY } from '../game/src/lastplace.js';

// flat ground at 10 m: a building at x 100–120, a pond at x 200–220, a bridge deck at x 300–310
const world = {
  mapContains: (x, z, m) => Math.abs(x) + m < 1000 && Math.abs(z) + m < 1000, loadedAt: x => x > -900,
  buildingsNear: () => [{ pts: [[100, 0], [120, 0], [120, 20], [100, 20]] }],
  terrainAt: () => 10, heightAt: x => (x >= 300 && x <= 310 ? 16 : 10.1), waterLevelAt: x => (x >= 200 && x <= 220 ? 10.5 : -Infinity),
};
const rim = { contains: (x, z) => Math.hypot(x, z) < 950 };
const vehicle = (o = {}) => ({ kind: 'car', grounded: true, pos: { x: 5.123, y: 11, z: 6 }, heading: () => 1.23456, ...o });
const take = (o = {}) => takePlace({ vehicle: vehicle(), free: true, world, rim, time: 600.04, ...o });

assert.deepEqual(take(), { x: 5.12, z: 6, yaw: 1.235, kind: 'car', time: 600 });
assert.equal(take({ time: null }).time, null, "a host's clock is not saved");
assert.equal(take({ free: false }), null, 'in a race, on Earth, loading, building');
const at = x => take({ vehicle: vehicle({ pos: { x, y: 11, z: 10 } }) });
assert.equal(at(110), null, 'in a building'); assert.equal(at(98.5), null, 'against its wall'); assert(at(95));
assert.equal(at(210), null, 'in water'); assert.equal(at(198.5), null, 'at the very edge of the water'); assert(at(196));
assert.equal(at(305), null, 'on a deck or roof'); assert.equal(at(960), null, 'past the rim'); assert.equal(at(NaN), null);
for (const bad of [{ grounded: false }, { glide: { active: true } }, { fallen: true }, { kind: 'jet', mode: 'air' }, { kind: 'jet', mode: 'crashed' },
  { kind: 'jet', mode: 'space' }, { kind: 'boat' }, { heading: () => NaN }]) assert.equal(take({ vehicle: vehicle(bad) }), null, JSON.stringify(bad));
assert.equal(take({ vehicle: vehicle({ kind: 'jet', mode: 'ground' }) }).kind, 'jet', 'a parked plane');

// reading back
const good = JSON.stringify(take());
assert.deepEqual(readPlace(good, world, rim), take());
for (const text of [null, undefined, '', 'nonsense', '{', 'null', '5', '[]', '{}', good.replace('5.12', '"5"'), good.replace('5.12', '5000'), good.replace('5.12', '-960'),
  good.replace('"car"', '"ship"'), good.replace('1.235', 'null')]) assert.equal(readPlace(text, world, rim), null, String(text));
assert.equal(readPlace(good.replace('600', '-4'), world, rim).time, null, 'a bad time only loses the time');
// a place inside the map that became unsafe is found once its ground is loaded (spawn.js then starts at the campus)
assert.equal(placeProblem(world, rim, 110, 10), 'in a building'); assert.equal(placeProblem(world, rim, 210, 10), 'in water');
assert.equal(placeProblem(world, rim, 305, 10), 'above the ground'); assert.equal(placeProblem(world, rim, -920, 0), 'not loaded');
assert.equal(placeProblem(world, rim, 2000, 0), 'outside the map'); assert.equal(placeProblem(world, rim, 5, 6), null);

// saving: every 3 s and on demand; an unsafe moment keeps the last safe place; broken storage is no error
const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
let now = take(); const last = createLastPlace({ storage, world, rim, take: () => now });
assert.equal(last.saved, null); last.update(2.9); assert.equal(store.size, 0); last.update(.2);
assert.deepEqual(JSON.parse(store.get(PLACE_KEY)), now);
now = null; last.save(); last.update(4); assert.deepEqual(createLastPlace({ storage, world, rim, take: () => null }).saved, take());
createLastPlace({ storage: { getItem() { throw Error('blocked'); }, setItem() { throw Error('full'); } }, world, rim, take }).save();
createLastPlace({ storage: null, world, rim, take }).save();
console.log('PASS: saved on open ground only (not in a building, water, the air, a race, on a deck, out of the map); damaged data refused; last safe place kept');
