// Seasons, snow, and thunderstorms without a browser: node tools/sky_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDayCycle, cleanSettings, STORM_EVERY } from '../game/src/daycycle.js';
import { createAtmosphere } from '../game/src/atmosphere.js';
import { lookUniforms, setSeason, snowLies, weathered } from '../game/src/groundlook.js';
import { createLightning, flashAt, calmAt } from '../game/src/lightning.js';
import { wetGrip, wetBraking } from '../game/src/wetgrip.js';
import { GRAPHICS } from '../game/src/graphics.js';

// ---- what falls
const winter = createDayCycle({ seed: 5, settings: { season: 'winter' } }), summer = createDayCycle({ seed: 5 });
for (const [c, kinds] of [[winter, ['snow']], [summer, ['rain', 'storm']]]) {
  const seen = new Set(); c.speed = 60;
  for (let i = 0; i < 60 * 400; i++) { c.update(1); if (c.out.rain > 0) seen.add(c.out.kind); }
  assert.deepEqual([...seen].sort(), kinds);
}
assert.equal(STORM_EVERY, 3);
assert.equal(cleanSettings({ season: 'monsoon' }).season, 'summer'); assert.equal(cleanSettings({}).season, 'summer', 'saved settings from before seasons');
assert.equal(cleanSettings({ look: 'storm' }).look, 'midday', 'storm and snow are weather, not fixed looks');

// ---- shared with a multiplayer room; a guest from before this change understands what it gets
const host = createDayCycle({ settings: { cycle: true, weather: 'snow', season: 'winter' } }), guest = createDayCycle({ settings: { season: 'spring' } });
assert.equal(host.shared().weather, 'rain', 'older guests see rain'); assert.equal(host.shared().falls, 'snow');
guest.follow({ ...host.shared(), ...host.clock() }); guest.update(.1);
assert.equal(guest.out.kind, 'snow'); assert.equal(guest.season, 'winter'); assert.equal(guest.out.rain, 1);
guest.follow({ preset: 'midday', cycle: true, weather: 'clear', raining: false, time: 900, rain: 0 }); assert.equal(guest.season, 'summer', 'an older host has no season');
guest.unfollow(); assert.equal(guest.season, 'spring');

// ---- Winter starts snow, whatever the weather was, and gives that weather back when it ends
for (const before of ['random', 'clear', 'rain', 'storm', 'snow']) {
  const c = createDayCycle({ settings: { weather: before } }); c.set({ season: 'winter' });
  assert.equal(c.settings.weather, 'snow'); assert.equal(c.out.kind, 'snow'); assert.equal(c.out.rain, 1, 'falls at once');
  c.set({ weather: 'clear' }); assert.equal(c.out.rain, 0); c.set({ season: 'winter' }); assert.equal(c.settings.weather, 'snow', 'Winter pressed again: snow again');
  c.set({ weather: 'storm' }); assert.equal(c.out.kind, 'storm', 'rain and storms by hand still work'); c.set({ look: 'golden' }); assert.equal(c.settings.weather, 'storm');
  const again = createDayCycle({ settings: JSON.parse(JSON.stringify(c.own)) }); assert.equal(again.settings.weather, 'storm', 'saved as it was');
  for (const d of [c, again]) { d.set({ season: 'autumn' }); assert.deepEqual(d.settings, { cycle: true, look: 'golden', weather: before, season: 'autumn' }); }
}
{ // a fixed look (no day/night cycle): snow falls over it in winter only; Valley rain rains
  const c = createDayCycle({ settings: { cycle: false, look: 'golden' } }), sky = [...c.out.look.sky]; c.set({ weather: 'snow' }); assert.equal(c.out.rain, 0); assert.deepEqual(c.out.look.sky, sky, 'outside winter a fixed look has no weather');
  c.set({ season: 'winter' }); assert.equal(c.out.kind, 'snow'); assert.equal(c.out.rain, 1); c.settle(); assert.notDeepEqual(c.out.look.sky, sky);
  c.set({ weather: 'clear' }); assert.equal(c.out.rain, 0); c.settle(); assert.deepEqual(c.out.look.sky, sky);
  c.set({ look: 'rain' }); assert.equal(c.out.kind, 'rain'); assert.equal(c.out.rain, 1);
}

// ---- snow lies and melts
const scene = new THREE.Scene(); scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0, 1, 2); scene.add(new THREE.HemisphereLight());
const world = { wetness: 0, setWetness(v) { this.wetness = v; }, terrainAt: () => 100 }, camera = new THREE.PerspectiveCamera();
const air = createAtmosphere({ scene, sun: new THREE.DirectionalLight(), sunDirection: new THREE.Vector3(), world, storage: null });
air.set({ weather: 'snow' }, false); let last = 0;
for (let i = 0; i < 600; i++) { air.update(.1, camera); assert(air.snowCover >= last && air.snowCover - last < .01); last = air.snowCover; assert(world.wetness <= 1); }
assert.equal(air.snowCover, 1); assert.equal(world.wetness, 1); assert.equal(world.snowCover, 1); assert.equal(lookUniforms.snowCover.value, 1); assert(lookUniforms.snowfall.value > 59, 'snowfall counted');
assert.equal(wetGrip(world, 3), 1 - .35); assert.equal(wetBraking(world, 3), 1 - .35); assert.equal(wetGrip(world, 0), 1 - .27);
assert.equal(air.wetness, 0, 'no wet paint or rain sound in snow');
air.set({ weather: 'clear' }, false); for (let i = 0; i < 300; i++) air.update(.1, camera);
assert(air.snowCover > .5 && air.snowCover < 1, 'melting'); for (let i = 0; i < 3000; i++) air.update(.1, camera); assert.equal(air.snowCover, 0); assert.equal(world.snowCover, 0); assert(world.wetness < .01);
{ // winter ground: white within seconds, without a jump, and never bare again until winter ends; guests get the same
  const make = (season, weather = 'random') => { const s = new THREE.Scene(); s.background = new THREE.Color(); s.add(new THREE.HemisphereLight()); const w = { setWetness(v) { this.wetness = v; }, terrainAt: () => 0 };
    return { w, a: createAtmosphere({ scene: s, sun: new THREE.DirectionalLight(), sunDirection: new THREE.Vector3(), world: w, seed: 5, storage: { getItem: k => k === 'yr-atmo-2' ? JSON.stringify({ cycle: true, look: 'midday', weather, season }) : null, setItem() {} } }) }; };
  const { a, w } = make('summer'), guest = make('summer', 'clear'), saved = make('winter', 'clear');
  assert.equal(saved.a.snowCover, 1, 'a saved winter loads white'); assert.equal(saved.w.snowCover, 1); assert.equal(a.snowCover, 0);
  const share = () => guest.a.follow(JSON.parse(JSON.stringify({ ...a.shared(), ...a.clock() }))); share();
  a.set({ season: 'winter' }); share(); let was = a.snowCover, t = 0; assert.equal(a.falls, 'snow'); assert.equal(a.rain, 1); assert(was < .01);
  for (; a.snowCover < 1; t += 1 / 60) { a.update(1 / 60, camera); guest.a.update(1 / 60, camera); assert(a.snowCover - was < .01); was = a.snowCover; }
  assert(t > 2 && t < 8, `white after ${t} s`); assert(guest.a.snowCover > .99); assert.equal(guest.a.settings.season, 'winter'); assert.equal('before' in guest.a.settings, false); assert.equal('before' in a.shared(), false);
  a.set({ weather: 'clear' }); share(); for (let i = 0; i < 400; i++) { a.update(1, camera); guest.a.update(1, camera); }
  assert.equal(a.snowCover, 1, 'it stops falling, it stays lying'); assert.equal(a.rain, 0); assert.equal(guest.a.snowCover, 1); assert.equal(guest.a.rain, 0); assert.equal(guest.w.snowCover, 1, 'guests drive on the same snow');
  guest.a.follow({ ...a.shared(), ...a.clock(), snowCover: 0 }); assert.equal(guest.a.snowCover, 1, 'an older host without lying snow does not make it blink');
  a.set({ season: 'summer' }); share(); assert.equal(a.settings.weather, 'random'); a.update(1, camera); assert(a.snowCover > .98 && a.snowCover < 1, 'melts as slowly as ever');
  guest.a.unfollow(); assert.equal(guest.a.settings.weather, 'clear'); for (const o of [a, guest.a, saved.a]) o.dispose();
}
// what the tyres ask: patchy at first, all white at the end, roads later than fields, nothing on steep faces or without snow
for (const kind of ['ground', 'road', 'flat']) { let mid = 0, all = 0; for (let i = 0; i < 400; i++) { const x = i * 7.3, z = i * 3.1; assert.equal(snowLies(kind, 0, x, z, 1), 0); assert.equal(snowLies(kind, 1, x, z, .4), 0);
  const m = snowLies(kind, .5, x, z, 1), f = snowLies(kind, 1, x, z, 1); assert(m <= f && f <= 1); mid += m / 400; all += f / 400; } assert(mid > .1 && mid < .75 && all > (kind === 'road' ? .6 : .99), `${kind}: ${mid} ${all}`); }
air.set({ season: 'summer' }, false); assert.equal(lookUniforms.seasonOn.value, 0, 'summer is the picture from before'); setSeason('autumn'); assert.equal(lookUniforms.seasonOn.value, 1); setSeason('summer');

// ---- lightning: two pulses a strike, strikes at least 5 s apart, thunder by distance; none of the brightening when calm
let peaks = 0; for (let t = .001; t < 1; t += .001) if (flashAt(t) > flashAt(t - .001) + .1) peaks++;
assert(peaks <= 1, 'at most a second pulse'); assert.equal(flashAt(.7), 0); assert(calmAt(.7) < .4);
for (const calm of [false, true]) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0, 1), sky = new THREE.Scene(); sky.background = new THREE.Color(0); sky.fog = new THREE.Fog(0);
  const bolts = createLightning({ scene: sky, hemi, calm: () => calm }), heard = []; let now = 0, brightest = 0, strikes = [], was = false;
  bolts.onThunder = d => heard.push([now, d]);
  for (let i = 0; i < 6000; i++) { now += 1 / 60; hemi.intensity = 1; sky.background.set(0); bolts.update(1 / 60, camera, 1); brightest = Math.max(brightest, hemi.intensity, 1 + sky.background.r);
    if (bolts.mesh.visible && !was) strikes.push(now); was = bolts.mesh.visible; }
  strikes = strikes.filter((t, i) => !i || t - strikes[i - 1] > 1);
  assert(strikes.length > 5 && strikes.every((t, i) => !i || t - strikes[i - 1] > 4.9)); assert(calm ? brightest === 1 : brightest > 1.3);
  assert(heard.length > 4); const [t, d] = heard[0]; assert(Math.abs(t - strikes[0] - d / 343) < .1, 'sound at 343 m/s');
  bolts.update(1, camera, 0); bolts.dispose();
}

assert.equal(GRAPHICS.low.farShadow, 0);

// ---- each kind of material has its own program, whatever else patches it
const keys = ['ground', 'road', 'far', 'tree', 'roof', 'track'].map(k => weathered(new THREE.MeshLambertMaterial(), k).customProgramCacheKey()); assert.equal(new Set(keys).size, 6);
console.log('PASS sky: what falls by season, sharing with old and new rooms, Winter starting snow and keeping the ground white, the weather from before, guests, snow lying and melting, lightning and calm mode, programs');
