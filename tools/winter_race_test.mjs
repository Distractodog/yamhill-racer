// Winter races: lying snow is only a picture while a race is on, so the same drive takes the same time as in summer;
// free roam stays slippery and rain counts in races as it does everywhere. node tools/winter_race_test.mjs (~20 s, no server)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { makeTrack } from '../game/src/track.js';
import { raceTrack, crossedRaceGate } from '../game/src/racecourse.js';
import { makeRaceBarriers } from '../game/src/racebarriers.js';
import { createAtmosphere } from '../game/src/atmosphere.js';
import { wetGrip, wetBraking, SNOW_LOSS, RAIN_LOSS } from '../game/src/wetgrip.js';
import { createRaceBot } from './lib/racebot.mjs';

const DT = 1 / 120, camera = new THREE.PerspectiveCamera(), storage = { getItem: () => null, setItem() {} };
const sky = (world, settings) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(); scene.add(new THREE.HemisphereLight());
  const a = createAtmosphere({ scene, sun: new THREE.DirectionalLight(), sunDirection: new THREE.Vector3(), world, seed: 5, storage });
  a.set({ cycle: true, ...settings }, false); a.settle(); return a;
};
const near = (a, b, what) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a}, expected ${b}`);

// ---- the rule, with the real weather
{
  let on = false;
  const w = { wetness: 0, setWetness(v) { this.wetness = v; }, terrainAt: () => 0, racing: () => on }, a = sky(w, { season: 'winter' });
  assert.equal(w.snowCover, 1); assert.equal(w.wetness, 1, 'the snow soaks the road'); assert.equal(w.rainWetness, 0, 'none of it from rain');
  const free = () => { near(wetGrip(w, 3), 1 - SNOW_LOSS.paved, 'free roam, road'); near(wetGrip(w, 2), 1 - SNOW_LOSS.loose, 'free roam, trail'); near(wetBraking(w, 3), 1 - SNOW_LOSS.paved, 'free roam, brakes'); };
  free(); on = true;
  for (const s of [0, 1, 2, 3, 4, 6, 7]) { assert.equal(wetGrip(w, s), 1, `race on snow, surface ${s}`); assert.equal(wetBraking(w, s), 1); }
  assert.equal(w.snowCover, 1, 'the snow is still drawn'); on = false; free();
  // melting snow leaves a wet road: slippery in free roam, not in a race
  a.set({ season: 'summer', weather: 'clear' }, false); for (let i = 0; i < 100; i++) a.update(1, camera);
  assert(w.snowCover > .1 && w.snowCover < .5 && w.wetness > .3); assert(wetGrip(w, 3) < .95); on = true; assert.equal(wetGrip(w, 3), 1, 'melting'); on = false;
  // rain: the same in a race and out of it, also while the road dries
  a.set({ weather: 'rain' }, false); a.settle(); for (let i = 0; i < 40; i++) {
    const roam = [wetGrip(w, 3), wetBraking(w, 3), wetGrip(w, 2)]; on = true; assert.deepEqual([wetGrip(w, 3), wetBraking(w, 3), wetGrip(w, 2)], roam, 'rain in a race as ever'); on = false;
    if (!i) near(roam[0], 1 - RAIN_LOSS.paved, 'soaked'); if (i === 5) a.set({ weather: 'clear' }, false); a.update(1, camera);
  }
  // rain on lying snow: in a race the rain alone counts
  a.set({ season: 'winter', weather: 'rain' }, false); a.settle(); on = true; near(wetGrip(w, 3), 1 - RAIN_LOSS.paved, 'race, rain on snow'); on = false; near(wetGrip(w, 3), 1 - SNOW_LOSS.paved, 'roam, rain on snow');
}
// ---- multiplayer: a guest has the host's grip in a race, also with a host whose game does not send the rain's part
for (const [name, settings] of [['snow', { season: 'winter' }], ['rain', { season: 'summer', weather: 'rain' }], ['rain on snow', { season: 'winter', weather: 'rain' }]]) for (const old of [false, true]) {
  const make = () => ({ setWetness(v) { this.wetness = v; }, terrainAt: () => 0, racing: () => true }), hw = make(), gw = make();
  const host = sky(hw, settings), guest = sky(gw, { season: 'summer', weather: 'clear' }), sent = JSON.parse(JSON.stringify({ ...host.shared(), ...host.clock() }));
  if (old) delete sent.rainWetness;
  guest.follow(sent); for (let i = 0; i < 300; i++) guest.update(.1, camera);
  for (const s of [2, 3]) near(wetGrip(gw, s), wetGrip(hw, s), `guest and host, ${name}${old ? ', older host' : ''}, surface ${s}`);
}
// ---- the game turns the rule on for exactly the length of a race
{
  const src = fs.readFileSync('game/src/challenges.js', 'utf8'), rule = src.match(/world\.racing = \(\) => (.*?);/)?.[1]; assert(rule, 'challenges.js says when a race is on');
  const on = Function('state', `return ${rule}`);
  assert.deepEqual(['idle', 'placing', 'countdown', 'running', 'finished'].map(on), [false, true, true, true, false]);
}

// ---- the same car on the same course: summer, winter in a race, winter without the rule
const manifest = JSON.parse(fs.readFileSync('game/assets/world.json')), world = makeWorld(manifest), races = JSON.parse(fs.readFileSync('game/assets/challenges.json'));
async function drive(id, type, settings, racing) {
  const race = races.find(r => r.id === id), route = raceTrack(race.track, race.gates.at(-1)), bike = race.vehicle === 'bike';
  for (const key of new Set(route.map(([x, z]) => `${Math.round(x / manifest.tile)}_${Math.round(z / manifest.tile)}`))) {
    const [tx, tz] = key.split('_').map(Number); if (world.has(tx, tz)) continue;
    world.add(makeTileData(manifest, tx, tz, await readTileData(async f => { const b = fs.readFileSync(`game/assets/tiles/${key}/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, manifest.packed)));
  }
  world.treeBreaks?.reset?.(); world.setRaceBarriers(makeRaceBarriers(route, world)); world.racing = () => racing;
  const air = sky(world, settings), track = makeTrack(route), bot = createRaceBot(race, route, track);
  const v = bike ? new Bike(world, { ...BIKE }) : new Car(world, { ...TUNING_DEFAULTS }); applyVehicleType(v, type); v.wind = null; v.reset(race.start.x, race.start.z, race.start.yaw);
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false }, from = v.pos.clone(); let next = 1, t = 0;
  for (let i = 0; t < 300 && next < race.gates.length; i++) {
    if (i % 12 === 0) air.update(.1, camera);
    bot.drive(v, input, DT); v.step(DT, input); t += DT;
    if (crossedRaceGate(race.gates[next], from, v.pos, next === race.gates.length - 1 ? track : null)) next++;
    from.copy(v.pos);
  }
  world.setRaceBarriers(null); world.racing = () => false; air.dispose();
  return { t, done: next === race.gates.length, at: [...v.pos] };
}
for (const [id, type] of [['mcminnville-downtown', 'race'], ['long-walk', 'rally'], ['bike-ripps-ravine', 'dirt']]) {
  const summer = await drive(id, type, { season: 'summer', weather: 'clear' }, true), winter = await drive(id, type, { season: 'winter' }, true), roam = await drive(id, type, { season: 'winter' }, false);
  const say = r => r.done ? `${r.t.toFixed(3)} s` : `not finished in ${r.t.toFixed(0)} s`;
  console.log(`${id} (${type}): race in summer ${say(summer)}, race in winter ${say(winter)}; same drive on slippery snow ${say(roam)}`);
  assert(summer.done && winter.done, `${id}: finished`); assert.equal(winter.t, summer.t, `${id}: winter and summer give the same time`); assert.deepEqual(winter.at, summer.at);
  assert(roam.t !== summer.t, `${id}: without the rule the snow would show in the time`);
}
console.log('PASS winter races: same times as summer; rain unchanged; free roam as slippery as before; guests as their host');
