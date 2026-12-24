// node tools/clouds_test.mjs: clouds.js builds its layers, shows the right ones at the right heights for each weather,
// changes weather smoothly, halves on Low, stays finite and inside each recycle radius at fighter / stealth speeds, and
// hides above 20 km and in the space view. Prints the average instance counts per weather.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CLOUD_CEILING, LAYERS, createClouds } from '../game/src/clouds.js';
import { createWind } from '../game/src/wind.js';
import { MINUTE, OVERCAST_LEAD, createDayCycle } from '../game/src/daycycle.js';

const wind = createWind({ seed: 7, world: { heightAt: () => 60 } });
const WEATHER = {
  clear: { rain: 0, overcast: 0, mist: 0, night: 0 },
  rain: { rain: 1, overcast: 1, mist: 0, night: 0 },
  morning: { rain: 0, overcast: 0, mist: 1, night: 0 },
  night: { rain: 0, overcast: 0, mist: 0, night: 1 },
};
const atmo = w => ({ cycle: { out: { rain: w.rain, overcast: w.overcast, mist: w.mist, look: { hemi: [.7, .8, .9], ambient: 1.4, night: w.night } } } });
const finite = clouds => clouds.meshes.every(m => m.instanceMatrix.array.subarray(0, m.count * 16).every(Number.isFinite));
const ids = LAYERS.map(l => l.id), byId = Object.fromEntries(LAYERS.map(l => [l.id, l]));
// average counts per layer over 40 camera spots; checks every placed cloud's base height on the way
function average(clouds) {
  const sum = Object.fromEntries(ids.map(id => [id, 0])), at = new THREE.Vector3();
  for (let i = 0; i < 40; i++) {
    at.set(i * 2900 - 50000, 300, i * -1700 + 9000); clouds.update(0, at);
    for (let k = 0; k < clouds.count; k++) {
      const layer = LAYERS[clouds.layerOf[k]], y = clouds.centres[k * 3 + 1];
      assert(y >= layer.alt[0] && y <= layer.alt[1], `${layer.id} at ${y.toFixed(0)} m`);
    }
    for (const id of ids) sum[id] += clouds.counts[id] / 40;
  }
  sum.total = ids.reduce((s, id) => s + sum[id], 0);
  return sum;
}

// daycycle.js feeds the clouds: misty-morning share, and an overcast that builds before a random shower
{
  const cycle = createDayCycle({ settings: { cycle: true, weather: 'random' }, seed: 3 });
  cycle.jump('morning'); assert.equal(cycle.out.mist, 1); cycle.jump('day'); assert.equal(cycle.out.mist, 0);
  cycle.set({ cycle: false, look: 'morning' }); assert.equal(cycle.out.mist, 1); cycle.set({ cycle: true });
  const { start } = cycle.showers.next;
  cycle.update(1); assert.equal(cycle.out.overcast, 0);
  cycle.speed = 10; while (cycle.showers.elapsed < start - OVERCAST_LEAD * MINUTE / 2) cycle.update(1);
  assert(cycle.out.rain === 0 && cycle.out.overcast > .3 && cycle.out.overcast < .7, `overcast ahead of the shower (${cycle.out.overcast})`);
  cycle.set({ weather: 'clear' }); assert(cycle.out.overcast > .3, 'the clouds do not vanish at once'); for (let i = 0; i < 3; i++) cycle.update(1); assert.equal(cycle.out.overcast, 0);
}

const scene = new THREE.Scene();
const high = createClouds({ scene, wind, atmosphere: atmo(WEATHER.clear) });
assert(scene.getObjectByName('clouds'));
assert(high.meshes.every(m => m.isInstancedMesh && m.geometry.attributes.position.count > 0 && m.geometry.attributes.color));

// height bands: cirrus 7–9 km, cumulus 1.2–2.5 km, stratus 0.5–1.2 km,
// mist on the ground (within ~10 m of it, under 50 m thick, only below ~400 m)
const top = id => byId[id].alt[1] + byId[id].height[1];
assert(byId.cirrus.alt[0] >= 7000 && top('cirrus') <= 9000);
assert(byId.cumulus.alt[0] >= 1200 && byId.cumulus.alt[1] <= 2500);
assert(byId.stratus.alt[0] >= 500 && top('stratus') <= 1200);
assert(byId.mist.lift.every(v => Math.abs(v) <= 10) && byId.mist.height[1] <= 50 && byId.mist.alt[1] + byId.mist.height[1] <= 450);
assert(high.meshes.filter(m => m.name.startsWith('clouds-mist')).every(m => m.geometry.attributes.color.itemSize === 4), 'mist: vertex alpha');
{ // mist follows the terrain under it: on the valley floor, none on the hills (above 380 m) or on steep slopes
  const ground = (x, z) => 60 + Math.max(0, x - 400) * .5, c = createClouds({ atmosphere: atmo(WEATHER.morning), ground });
  c.update(0, new THREE.Vector3(0, 30, 0));
  assert(c.counts.mist > 10, `mist on the valley floor (${c.counts.mist})`);
  for (let k = 0; k < c.count; k++) if (LAYERS[c.layerOf[k]].id === 'mist') {
    const x = c.centres[k * 3], y = c.centres[k * 3 + 1];
    assert(y >= 60 - 9 && y <= 380 && y - ground(x, c.centres[k * 3 + 2]) <= 7, `mist at ${y.toFixed(0)} m over ${ground(x, 0).toFixed(0)} m`);
  }
  c.dispose();
}

const counts = {};
for (const [name, w] of Object.entries(WEATHER)) {
  const c = createClouds({ atmosphere: atmo(w) }), l = createClouds({ atmosphere: atmo(w), quality: () => 'low' });
  counts[name] = average(c); counts[`${name}-low`] = average(l);
  const ratio = counts[`${name}-low`].total / counts[name].total;
  assert(ratio > .4 && ratio < .6, `${name}: Low halves the count (${ratio.toFixed(2)})`);
  c.dispose(); l.dispose();
}
const { clear, rain, morning, night } = counts;
assert(clear.cirrus > 30 && clear.cumulus > 40 && clear.stratus === 0 && clear.mist === 0, 'clear: cirrus and cumulus only');
assert(rain.stratus > 80 && rain.cirrus < clear.cirrus * .4 && rain.mist === 0, 'rain: stratus deck, faint cirrus');
assert(morning.mist > 60 && morning.stratus === 0,'misty morning: mist banks');
assert(night.cumulus < clear.cumulus * .7, 'fewer cumulus at night');
console.log('clouds_test counts:', Object.entries(counts).filter(([k]) => !k.endsWith('-low'))
  .map(([k, c]) => `${k} ${ids.map(id => `${id} ${c[id].toFixed(0)}`).join(' ')} (Low ${counts[`${k}-low`].total.toFixed(0)})`).join('; '));

// over Yamhill cloudcover.js draws the closed layer: no stratus, and no cumulus left standing through it
{ const a = atmo(WEATHER.rain); a.cycle.out.sheet = true; const c = createClouds({ atmosphere: a }); c.update(0, new THREE.Vector3(0, 300, 0)); assert.equal(c.counts.stratus, 0); assert.equal(c.counts.cumulus, 0); assert(c.counts.cirrus > 0);
  a.cycle.out.rain = a.cycle.out.overcast = 0; c.settle(); c.update(0, new THREE.Vector3(0, 300, 0)); assert(c.counts.cumulus > 40, 'a clear sky is as it was'); c.dispose(); }

// colours: greyer and darker in rain
{
  const a = atmo(WEATHER.clear), c = createClouds({ atmosphere: a }), at = new THREE.Vector3(0, 300, 0);
  c.update(0, at); const dry = c.meshes.map(m => m.material.color.r);
  Object.assign(a.cycle.out, { rain: 1, overcast: 1 }); c.settle(); c.update(0, at);
  assert(c.meshes.every((m, i) => m.material.color.r <= dry[i]) && c.meshes.some((m, i) => m.material.color.r < dry[i] - .1), 'greyer in rain');
  c.dispose();
}

// smooth changes: switching weather (rain, misty morning, back to clear) never changes the clouds of all layers together
// by more than 10% of the counts in one second, and takes over 20 s
for (const [from, to] of [['clear', 'rain'], ['rain', 'clear'], ['clear', 'morning'], ['morning', 'rain'], ['clear', 'night']]) {
  const a = atmo(WEATHER[from]), c = createClouds({ atmosphere: a }), at = new THREE.Vector3(1200, 300, -800);
  c.update(.1, at); const before = c.count, first = { ...c.counts };
  const w = WEATHER[to]; Object.assign(a.cycle.out, { rain: w.rain, overcast: w.overcast, mist: w.mist }); a.cycle.out.look.night = w.night;
  const series = [];
  for (let i = 0; i < 70 * 10; i++) { c.update(.1, at); if (i % 10 === 9) series.push({ ...c.counts }); }
  const scale = Math.max(before, c.count), change = (p, q) => ids.reduce((s, id) => s + Math.abs(q[id] - p[id]), 0);
  let last = first, most = 0;
  for (const n of series) { most = Math.max(most, change(last, n)); last = n; }
  const total = change(first, last);
  assert(total > scale * .2, `${from} → ${to}: clouds change (${total} of ${scale})`);
  assert(most <= scale * .1, `${from} → ${to}: ${most} clouds in one second of ${scale}`);
  assert(change(first, series[19]) < total * .8 && change(series[19], last) < total * .8, `${from} → ${to}: changing over 20 s and more`);
  c.dispose();
}

for (const [name, kmh] of [['fighter', 1733], ['stealth', 2170]]) for (const w of ['clear', 'rain', 'morning']) {
  const clouds = createClouds({ wind, atmosphere: atmo(WEATHER[w]) }), cam = new THREE.PerspectiveCamera();
  const v = kmh / 3.6, dt = 1 / 60;
  cam.position.set(-500, 1800, 200);
  for (let i = 0; i < 1000; i++) {
    const a = i / 300;
    cam.position.x += Math.cos(a) * v * dt; cam.position.z += Math.sin(a) * v * dt; cam.position.y = 1800 + 1700 * Math.sin(i / 90);
    wind.update(dt); clouds.update(dt, cam);
    assert(finite(clouds), `${name} ${w}: finite matrices at frame ${i}`);
    for (let k = 0; k < clouds.count; k++) {
      const flat = Math.hypot(clouds.centres[k * 3] - cam.position.x, clouds.centres[k * 3 + 2] - cam.position.z), r = LAYERS[clouds.layerOf[k]].radius;
      assert(flat <= r + 1e-6, `${name} ${w}: cloud ${k} at ${flat.toFixed(0)} m`);
    }
    // every drawn instance stays inside the camera's far plane (1600 m on Low)
    if (i % 50 === 0) for (const m of clouds.meshes) for (let j = 0; j < m.count; j++) {
      const e = m.instanceMatrix.array, o = j * 16, d = Math.hypot(e[o + 12] - cam.position.x, e[o + 13] - cam.position.y, e[o + 14] - cam.position.z);
      const r = Math.hypot(e[o], e[o + 1], e[o + 2]) * 1.05 + Math.hypot(e[o + 4], e[o + 5], e[o + 6]);
      assert(d + r < 1600, `${name} ${w}: ${m.name} reaches ${(d + r).toFixed(0)} m`);
    }
  }
  assert(clouds.count > 0 && clouds.visible);
  assert(Number.isFinite(clouds.drift.x) && Number.isFinite(clouds.drift.z));
  clouds.dispose();
}

// higher layers drift faster
assert(byId.cirrus.drift > byId.cumulus.drift &&byId.cumulus.drift > byId.stratus.drift && byId.stratus.drift > byId.mist.drift);

high.update(.016, new THREE.Vector3(0, CLOUD_CEILING + 1, 0)); assert(!high.visible && high.count === 0 && high.counts.cirrus === 0, 'hidden in space');
high.update(.016, new THREE.Vector3(0, 1000, 0)); assert(high.visible);
high.update(.016, new THREE.Vector3(0, 1000, 0), true); assert(!high.visible, 'hidden in the space view');
high.update(NaN, new THREE.Vector3(NaN, 0, 0)); assert(!high.visible && finite(high));
high.dispose(); assert(!scene.getObjectByName('clouds'));
console.log('clouds_test: ok');
