import { ASSETS } from './lib/disktile.mjs';
// The map search (game/src/placeindex.js) on the real place list: order, partial words, one-letter mistakes, street and
// town together, duplicates; and the list itself.   node tools/placeindex_test.mjs
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createPlaceIndex, oneOff } from '../game/src/placeindex.js';
const asset = f => new URL(f, ASSETS), read = f => JSON.parse(readFileSync(asset(f)));
const data = read('places.json'), world = read('world.json'), saved = read('challenges.json'), races = Array.isArray(saved) ? saved : saved.challenges;
const index = createPlaceIndex(data, races), top = (text, options) => index.find(text, options)[0], label = p => p && `${p.name}|${p.where}`;

assert(statSync(asset('places.json')).size < (world.tiles.length > 1048 ? 500_000 : 300_000)); assert.match(data.credit, /OpenStreetMap/);
assert.equal(new Set(index.list.map(label)).size, index.size, 'nothing twice');
for (const p of index.list) {
  assert(Math.hypot(p.x - world.rim.cx, p.z - world.rim.cz) < world.rim.r, label(p));
  assert(world.tiles.some(([x, z]) => Math.abs(p.x - x * 2000) <= 1000 && Math.abs(p.z - z * 2000) <= 1000), label(p) + ' is on the map');
}
// towns first by name, and every town, race and landmark is its own best match
for (const p of index.list) if (p.type !== 'street') assert.equal(top(p.name).name, p.name);
for (const p of index.list) if (p.type === 'street') assert(index.find(`${p.name} ${p.where}`, { limit: 3 }).includes(p), label(p));
// partial words, any order, capitals and short forms
assert.equal(top('sher').name, 'Sheridan'); assert.equal(top('MCMINN').name, 'McMinnville'); assert.equal(top('hotel ore').name, 'Hotel Oregon');
// Saint Paul has an equally good match when the player's position is unknown.
const third = 'Northeast 3rd Street|McMinnville';
assert.equal(label(top('ne 3rd st', { from: { x: 20570, z: -10000 } })), third);
assert(index.find('ne 3rd st', { limit: 3 }).map(label).includes(third));
assert.equal(top('third street mcminnville').name, 'Northeast 3rd Street');
assert.equal(top('hwy 18 sheridan').name, 'Highway 18'); assert.equal(top('hwy 18 sheridan').where, 'Sheridan');
// one letter wrong, missing, added, swapped
for (const typo of ['sheredan', 'sherdan', 'sheriddan', 'shreidan']) assert.equal(top(typo).name, 'Sheridan', typo);
assert.equal(top('willamnia').name, 'Willamina'); assert.equal(top('hotle oregon').name, 'Hotel Oregon');
assert.equal(top('mcminvile'), undefined, 'two mistakes are too many');
assert(!index.find('13th street', { limit: 50 }).some(p => /12th|11th/.test(p.name)), 'numbers are not mistyped');
assert(oneOff('abc', 'abd') && oneOff('abc', 'acb') && !oneOff('abc', 'bca') && !oneOff('abcd', 'ab'));
// street and town together, either way round, with a mistake as well
for (const text of ['main street sheridan', 'sheridan main', 'west main st sheridan', 'main sheredan']) { assert.match(top(text).name, /Main Street/, text); assert.equal(top(text).where, 'Sheridan', text); }
assert.equal(top('main street willamina').where, 'Willamina'); assert.equal(top('east main carlton').where, 'Carlton');
// the same name in several towns: each once, nearest first
const from = { x: 20570, z: -21205 }, mains = index.find('west main street', { from });
assert.equal(mains[0].where, 'Carlton'); assert.equal(index.find('west main street', { from: { x: 3800, z: 1400 } })[0].where, 'Sheridan');
assert.equal(new Set(mains.map(label)).size, mains.length);
const twice = createPlaceIndex({ ...data, streets: [...data.streets.slice(0, 5), ...data.streets.slice(0, 5)] });
assert.equal(twice.list.filter(p => p.type === 'street').length, 1);
// nothing to find
for (const text of ['', '   ', '?!', 'zzzzqq']) assert.deepEqual(index.find(text), []);
assert(index.find('street').length <= 8); assert.throws(() => createPlaceIndex({ v: 2 }));
const t = performance.now(); for (let i = 0; i < 50; i++) index.find('northeast main street mcminn'); const ms = (performance.now() - t) / 50;
assert(ms < 40, `${ms} ms a search`);
console.log(`PASS: ${index.size} places, ${statSync(asset('places.json')).size} bytes, ${ms.toFixed(1)} ms a search`);
