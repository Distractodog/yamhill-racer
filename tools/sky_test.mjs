// Seasons, snow, thunderstorms and grass without a browser: node tools/sky_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDayCycle, cleanSettings, STORM_EVERY } from '../game/src/daycycle.js';
import { createAtmosphere } from '../game/src/atmosphere.js';
import { lookUniforms, setSeason, weathered } from '../game/src/groundlook.js';
import { createLightning, flashAt, calmAt } from '../game/src/lightning.js';
import { wetGrip, wetBraking } from '../game/src/wetgrip.js';
import { CELL, fillSquare, growsOn } from '../game/src/grass.js';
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

// ---- snow lies and melts; roads are never more slippery than soaked ones
const scene = new THREE.Scene(); scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0, 1, 2); scene.add(new THREE.HemisphereLight());
const world = { wetness: 0, setWetness(v) { this.wetness = v; }, terrainAt: () => 100 }, camera = new THREE.PerspectiveCamera();
const air = createAtmosphere({ scene, sun: new THREE.DirectionalLight(), sunDirection: new THREE.Vector3(), world, storage: null });
air.set({ weather: 'snow', season: 'winter' }, false); let last = 0;
for (let i = 0; i < 600; i++) { air.update(.1, camera); assert(air.snowCover >= last && air.snowCover - last < .01); last = air.snowCover; assert(world.wetness <= 1); }
assert.equal(air.snowCover, 1); assert.equal(world.wetness, 1); assert.equal(lookUniforms.snowCover.value, 1);
assert.equal(wetGrip(world, 3), 1 - .23); assert.equal(wetBraking(world, 3), 1 / 1.15);
assert.equal(air.wetness, 0, 'no wet paint or rain sound in snow');
air.set({ weather: 'clear' }, false); for (let i = 0; i < 300; i++) air.update(.1, camera);
assert(air.snowCover > .5 && air.snowCover < 1, 'melting'); for (let i = 0; i < 3000; i++) air.update(.1, camera); assert.equal(air.snowCover, 0); assert(world.wetness < .01);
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

// ---- grass: only on grass-coloured, unpainted ground of surface 0
assert.equal(growsOn(118, 172, 70), 1); assert.equal(growsOn(212, 186, 112), 2); assert.equal(growsOn(156, 116, 80), 0); assert.equal(growsOn(64, 96, 50), 0); assert.equal(growsOn(196, 196, 190), 0);
const N = 1024, data = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) data.set([118, 172, 70, 0], i * 4);
const field = { key: () => 'a', tileIndex: () => [0, 0], views: new Map([['a', { td: { x0: -1000, z0: -1000 }, aerial: { map: { image: { data, width: N, height: N } } } }]]),
  loadedAt: () => true, terrainAt: () => 5, heightAt: () => 5, waterLevelAt: x => x > 60 ? 9 : -Infinity, surfaceAt: x => x < 0 ? 3 : 0 };
const out = new Float32Array(40 * 8);
assert.equal(fillSquare(field, 3, 0, 40, out, 0), 40); assert.equal(fillSquare(field, -3, 0, 40, out, 0), 0, 'not on a road'); assert.equal(fillSquare(field, 12, 0, 40, out, 0), 0, 'not in water');
assert.equal(fillSquare({ ...field, views: new Map() }, 3, 0, 40, out, 0), -1); assert(CELL === 6);
fillSquare(field, 0, 0, 40, out, 0); for (let i = 0; i < 40; i++) if (out[i * 8 + 3]) assert(out[i * 8] >= 1, 'a metre clear of the road');
assert.equal(GRAPHICS.low.grass, null); assert.equal(GRAPHICS.low.farShadow, 0);

// ---- each kind of material has its own program, whatever else patches it
const keys = ['ground', 'road', 'far', 'tree', 'roof', 'grass'].map(k => weathered(new THREE.MeshLambertMaterial(), k).customProgramCacheKey()); assert.equal(new Set(keys).size, 6);
console.log('PASS sky: what falls by season, sharing with old and new rooms, snow lying and melting within wet grip, lightning and calm mode, where grass grows, programs');
