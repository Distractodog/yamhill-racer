// node tools/cloudcover_test.mjs: the closed cloud layer (cloudcover.js, daycycle.js): above all land, no holes when closed,
// what the camera sees by height, clouds gathering and breaking up without a jump, cloudy spells, old and new rooms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { ABOVE, BELOW, CLOSED, GRIDS, HIGHEST, LOWEST, MIDDLE, createCloudCover, gridGeometry, shapeAt, standing } from '../game/src/cloudcover.js';
import { createAtmosphere } from '../game/src/atmosphere.js';
import { decodeFar } from '../game/src/farterrain.js';
import { CLOUDY, COVER_TIME, MINUTE, WEATHER, createDayCycle, createShowers } from '../game/src/daycycle.js';

// ---- height: over the highest land with room for trees; the bigger map's 1,095 m too
const read = name => readFileSync(new URL('../game/assets/' + name, import.meta.url)), far = gunzipSync(read('far.bin.gz'));
let peak = 0; for (const t of decodeFar(far.buffer.slice(far.byteOffset, far.byteOffset + far.length), { W: JSON.parse(read('world.json')) })) for (const h of t.heights) peak = Math.max(peak, h / 4);
assert(LOWEST > Math.max(peak, 1095) + 100, `lowest cloud ${LOWEST} m, highest land ${peak} m`);
let thin = Infinity, thick = 0;
for (let i = 0; i < 40000; i++) {
  const x = Math.sin(i * 12.9898) * 60000, z = Math.cos(i * 78.233) * 60000, s = shapeAt(x, z, 1);
  assert.equal(s.solid, 1); assert(shapeAt(x, z, CLOSED).solid > 0, `hole at ${x},${z}`); assert(s.bottom >= LOWEST && s.top <= HIGHEST); thin = Math.min(thin, s.top - s.bottom); thick = Math.max(thick, s.top - s.bottom);
  assert.equal(shapeAt(x, z, 0).solid, 0);
}
assert(thin >= 150 && thick <= 300, `${thin.toFixed(0)}–${thick.toFixed(0)} m thick`);
{ let part = 0; for (let i = 0; i < 4000; i++) part += shapeAt(i * 977, i * 1313, .45).solid > 0; assert(part > 800 && part < 3200, `broken clouds: ${part / 40}%`); }

// ---- by height: grey, white, clear, smooth all the way
{
  const s = shapeAt(0, 0, 1); let was = standing(0, s, {}); assert.deepEqual(was, { above: 0, white: 0 });
  for (let y = 0; y < 3000; y += 10) { const now = standing(y, s, {}); assert(now.above >= was.above && now.above - was.above < .1 && Math.abs(now.white - was.white) < .2, `jump at ${y} m`); was = now; }
  assert.deepEqual(was, { above: 1, white: 0 }); assert.equal(standing(s.bottom, s, {}).white, 1); assert.equal(standing(s.top, s, {}).white, 1);
  for (let y = 0; y < 3000; y += 5) { const n = standing(y, s, {}); if (n.above > 0 && n.above < 1) assert.equal(n.white, 1, 'the sky only changes where it cannot be seen'); }
}
for (const weather of ['cloudy', 'rain', 'snow', 'storm']) for (const time of [15, 29.6, 40]) {
  const make = w => { const c = createDayCycle({ settings: { weather: w } }); c.jump(time * MINUTE); c.settle(); return c; }, c = make(weather), blue = make('clear');
  const o = c.out; c.view(0, 0); c.update(0);
  assert.equal(o.cover, 1); assert.equal(o.sunUp + o.moonUp + o.stars, 0, 'no sun, moon or stars from below'); assert.equal(o.streaks + o.flakes, weather === 'cloudy' ? 0 : 1); assert.equal(o.look.shine, 0);
  if (time === 15) assert(o.look.sky[2] < o.look.sky[0] * 1.8, 'grey, not blue');
  c.view(1, 0); c.update(0); blue.update(0);
  for (const k in o.look) [].concat(o.look[k]).forEach((v, i) => assert(Math.abs(v - [].concat(blue.out.look[k])[i]) < 1e-9, `${weather}: ${k} over the clouds is the clear sky's`));
  for (const k of ['sunUp', 'moonUp', 'stars']) assert.equal(o[k], blue.out[k]);
  assert.equal(o.streaks + o.flakes, 0, 'nothing falls up there'); assert.equal(o.rain, weather === 'cloudy' ? 0 : 1, 'the ground stays wet');
  c.view(.5, 1); c.update(0); assert(o.look.far < 300 && o.sunUp === 0 && o.stars === 0); if (time === 15) assert(Math.min(...o.look.sky) > .7, 'near white');
}

// ---- gathers and breaks up; rain waits for the clouds, grip does not
for (const weather of ['cloudy', 'rain', 'snow', 'storm']) {
  const c = createDayCycle({ settings: { weather: 'clear' } }); c.set({ weather }); assert.equal(c.out.cover, 0); assert.equal(c.out.streaks + c.out.flakes, 0);
  let t = 0, sky = [...c.out.look.sky], cover = 0;
  const run = to => { for (t = 0; c.out.cover !== to; t += 1 / 60) { c.update(1 / 60); assert(t < 60); assert(Math.abs(c.out.cover - cover) < .001); cover = c.out.cover;
    assert(c.out.look.sky.every((v, k) => Math.abs(v - sky[k]) < .004), 'no jump'); sky = [...c.out.look.sky]; if (cover < .45) assert.equal(c.out.streaks + c.out.flakes, 0); } };
  run(1); assert(Math.abs(t - COVER_TIME.chosen) < .1); run(1); c.set({ weather: 'clear' }); assert(c.out.cover > .99); run(0); assert(Math.abs(t - COVER_TIME.chosen) < .1);
}
{ // from one kind of weather to the next: no jump either
  const c = createDayCycle({ settings: { weather: 'rain' } }); let sky = [...c.out.look.sky];
  for (const weather of ['snow', 'storm', 'rain', 'cloudy']) { c.set({ weather }); for (let i = 0; i < 900; i++) { c.update(1 / 60); assert(c.out.look.sky.every((v, k) => Math.abs(v - sky[k]) < .01)); sky = [...c.out.look.sky]; } assert.equal(c.out.cover, 1); }
}

// ---- random weather: cloudy spells between the showers, over well before the next one gathers
{
  let spells = 0, gaps = 0;
  for (let seed = 1; seed < 60; seed++) { const s = createShowers({ seed }); let from = 0;
    for (let i = 0; i < 6; i++) { const { start, end } = s.next, d = s.spell; gaps++; if (d.end > d.start) { spells++; assert(d.start > from && d.end < start - 3 * MINUTE); assert(d.end - d.start >= CLOUDY.length[0] * MINUTE - 1); } from = end; s.update(end - s.elapsed); } }
  assert(spells / gaps > .5 && spells / gaps < .9, `${spells} of ${gaps}`);
  const c = createDayCycle({ seed: 4 }), seen = { dull: 0, dry: 0 };
  while (c.showers.elapsed < WEATHER.gap[1] * 4 * MINUTE) { c.update(1); if (c.rain === 0 && c.out.cover === 1) seen.dull++; if (c.out.cover === 0) seen.dry++; if (c.rain === 1 && c.showers.elapsed > c.showers.next.start + 60) assert.equal(c.out.cover, 1, 'no rain out of a blue sky'); }
  assert(seen.dull > 60 && seen.dry > 3600, JSON.stringify(seen));
}

// ---- rooms: the same weather for all, each by their own height; an older game is told a weather it knows
{
  const host = createDayCycle({ settings: { weather: 'cloudy' } }), guest = createDayCycle({ settings: { weather: 'clear' } }), sent = JSON.parse(JSON.stringify({ ...host.shared(), ...host.clock() }));
  assert.equal(sent.weather, 'clear'); assert.equal(sent.raining, false); assert.equal(sent.falls, 'cloudy');
  guest.follow(sent); assert.equal(guest.settings.weather, 'cloudy'); assert.equal(guest.out.cover, 1); guest.view(1, 0); guest.update(0); host.update(0); assert.equal(guest.out.above, 1); assert.equal(host.out.above, 0);
  host.set({ weather: 'clear' }); guest.follow({ ...host.shared(), ...host.clock() }); assert.equal(guest.settings.weather, 'clear'); assert(guest.out.cover > .9, 'breaks up slowly for guests too');
  for (const old of [{ preset: 'midday', cycle: true, weather: 'rain', raining: true, time: 900, rain: 1 }, { preset: 'midday', cycle: true, weather: 'random', raining: true, falls: 'snow', season: 'winter', time: 900, rain: 1 }]) { const g = createDayCycle({ settings: { weather: 'clear' } }); g.follow(old); assert.equal(g.out.cover, 1, 'an older host with rain'); assert.equal(g.out.rain, 1); g.unfollow(); }
  const spell = createDayCycle({ seed: 4 }); while (!spell.showers.cloudy) spell.update(1); const g = createDayCycle({ settings: { weather: 'clear' } }); g.follow({ ...spell.shared(), ...spell.clock() }); assert.equal(spell.shared().clouds, true); g.speed = 1; for (let i = 0; i < 300; i++) g.update(1); assert.equal(g.out.cover, 1, "a guest gets the host's cloudy spell");
}

// ---- the grid: closed, no gap between rings, every odd corner lies between two of the next ring
for (const { cell, half, rings } of Object.values(GRIDS)) {
  const g = gridGeometry(cell, half, rings), p = g.attributes.position.array, q = g.attributes.pair.array, step = cell * 2 ** (rings - 1); let area = 0;
  for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => g.index.array[i + k] * 3), n = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]); assert(n > 0, 'faces up'); area += n / 2; }
  assert.equal(area, (2 * half * step) ** 2); assert(half * step > 30000 + step, 'reaches past the haze');
  for (let i = 0; i < q.length / 2; i++) for (const s of [1, -1]) { const c = p[i * 3 + 1] * 2; assert.equal(Math.abs((p[i * 3] + s * q[i * 2]) % c), 0); assert.equal(Math.abs((p[i * 3 + 2] + s * q[i * 2 + 1]) % c), 0); }
  for (let k = 0; k < rings - 1; k++) { const c = cell * 2 ** k; assert(half * c + step / 2 <= .85 * (half * 2 * c - step / 2) || k === rings - 2, 'the next ring starts in its own places'); }
  g.dispose();
}

// ---- in the scene: hidden in clear weather, on Earth and in space; hides the land only when closed and from above
{
  const scene = new THREE.Scene(); scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0, 1, 2); scene.add(new THREE.HemisphereLight());
  const cam = new THREE.PerspectiveCamera(), a = createAtmosphere({ scene, sun: new THREE.DirectionalLight(), sunDirection: new THREE.Vector3(), world: { terrainAt: () => 60 }, storage: null });
  const { top, under } = a.sheet, at = (y, ...more) => { cam.position.set(0, y, 0); a.update(0, cam, ...more); return [under.visible, top.visible]; };
  at(100); at(100); assert.deepEqual(at(100), [false, false], 'clear: nothing drawn'); assert.deepEqual(at(3000), [false, false]);
  a.set({ weather: 'rain' }, false); a.settle();
  assert.deepEqual(at(100), [true, false]); assert(!a.sheet.hides(100)); assert.deepEqual(at(3000), [false, true]); assert(a.sheet.hides(3000)); assert(!scene.getObjectByName('nearby-rain').visible); assert.equal(a.wetness, 0);
  assert.deepEqual(at(3000, false, { earth: true }), [false, false]); assert.equal(a.cycle.out.above, 0); assert.deepEqual(at(3000, true), [false, false]); assert.deepEqual(at(15000), [false, false]); assert(!a.sheet.hides(15000));
  at(100); assert(scene.getObjectByName('nearby-rain').visible); a.dispose(); assert(!scene.getObjectByName('cloud-top'));
}
console.log(`PASS cloudcover: layer ${LOWEST}–${HIGHEST} m (${thin.toFixed(0)}–${thick.toFixed(0)} m thick), land up to ${peak} m, no holes when closed, by height, gathering, spells, rooms, grid, scene`);
