// Campus controller repro, real tile queries and the game's 120 Hz physics.
// Before the fix: wheel touchdown in jet.js stepAir crashes as 'hard' after
// leaving the downhill road; its vertical sink includes travel down the slope.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Jet, JET } from '../game/src/jet.js';
import { Ship } from '../game/src/ship.js';
import { CAMPUS } from './lib/startgame.mjs';

const assets = new URL('../game/assets/', import.meta.url);
const config = JSON.parse(fs.readFileSync(new URL('world.json', assets)));
const world = makeWorld(config);
const ab = file => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const tile = await readTileData(async f => ab(new URL(`tiles/0_0/${f}`, assets)), config.packed);
world.add(makeTileData(config, 0, 0, tile));
const dt = 1 / 120, input = { jet: { thr: 1, pitch: 0, roll: 0, yaw: 0 } };
function traceCrash(v, label) {
  const crash = v.crash;
  v.crash = function (reason) {
    const state = `${this.mode}, ${this.vel.length().toFixed(1)} m/s, sink ${(-this.vel.y).toFixed(2)}, airTime ${this.airTime.toFixed(2)}`;
    crash.call(this, reason);
    if (this.mode !== 'crashed') {
      console.log(`${label}: retained rolling wheel contact (${reason})`); return;
    }
    console.log(`${label}: ${reason}, ${state}; ${new Error().stack.split('\n').find(s => s.includes('jet.js:'))?.trim()}`);
    const p = new THREE.Vector3();
    console.log('  body clearance:', this.air.body.map(([x, y, z]) => {
      p.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
      return `${x},${y},${z}: ${(p.y - this.world.heightAt(p.x, p.z, p.y)).toFixed(2)}`;
    }).join('; '));
  };
}
for (const fullThrottle of [false, true]) for (const [kind, v] of [['fighter', new Jet(world, { ...JET })], ['ship', new Ship(world)]]) {
  const label = `${kind} (${fullThrottle ? 'full throttle' : 'held W'})`;
  v.reset(CAMPUS.x, CAMPUS.z, 0); v.throttle = fullThrottle ? 1 : 0; traceCrash(v, label);
  for (let i = 0; i < 6 / dt; i++) {
    v.savePrev(); v.step(dt, input);
    assert.notEqual(v.mode, 'crashed', `${label} crashed at ${((i + 1) * dt).toFixed(3)} s`);
    assert([...v.pos, ...v.vel, ...v.quat].every(Number.isFinite));
    assert(world.loadedAt(v.pos.x, v.pos.z), 'repro stays on the loaded campus tile');
  }
  console.log(`PASS ${label}: six-second campus roll, ${v.mode}, ${(v.vel.length() * 3.6).toFixed(0)} km/h`);
}

// Genuine impacts still use Jet's crash paths, even with a recent rolling departure.
const flat = { spawn: [0, 0], extent: [-1e6, -1e6, 1e6, 1e6],
  heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => 3,
  normalAt: (x, z, out) => out.set(0, 1, 0), waterLevelAt: () => -Infinity,
  loadedAt: () => true, mapContains: () => true, treesNear() {}, buildingsNear: () => [] };
for (const kind of ['nose', 'belly', 'hard wheels', 'wing/tree']) {
  const w = { ...flat };
  if (kind === 'wing/tree') w.treesNear = (x, z, radius, visit) => visit(x + 8, z, .5, 20, true, 'ship-ground-tree');
  const v = new Ship(w); v.reset(0, 0, 0); v.toAir(); v.airTime = 1;
  v.vel.set(0, kind === 'belly' || kind === 'hard wheels' ? -20 : 0, 100);
  v.pos.y = kind === 'wing/tree' || kind === 'nose' ? 10 : kind === 'hard wheels' ? 2.3 : .7;
  if (kind === 'nose') v.quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  if (kind === 'belly') { v.gear = 0; v.airTime = .1; }
  traceCrash(v, kind);
  v.step(dt, { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } });
  assert.equal(v.mode, 'crashed', `${kind} must still crash`);
  console.log(`PASS ${kind} impact still crashes`);
}
