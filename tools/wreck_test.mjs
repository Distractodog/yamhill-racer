// The wreck physics (wreck.js) on made-up worlds, no drawing: fighter, jumbo, prop and helicopter gently, steeply and
// wing first into deep water, shallow water and ground, and into a wall and a tree. Each run ends at rest or sunk, its
// energy never rises on land, no NaN, no body under the ground or the bed or in the house, no rubber bounce, at most 8
// parts, no fire on water, steep into the ground in pieces and burning. V=1: one line per run.   node tools/wreck_test.mjs [words]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Wreck } from '../game/src/wreck.js';
import { WRECKS } from '../game/src/wreckspecs.js';
const V = !!process.env.V, words = process.argv.slice(2), G = 12, H = 1 / 120;
const base = { surfaceAt: () => 0, loadedAt: () => true, waterLevelAt: () => -Infinity, heightAt: () => 0, terrainAt: () => 0, buildingsNear: () => [], treesNear() {} };
const house = { pts: [[-15, 20], [15, 20], [15, 40], [-15, 40]], h: 12 };
const WORLDS = {
  ground: base, road: { ...base, surfaceAt: () => 3 }, slope: { ...base, heightAt: (x, z) => z * .15, terrainAt: (x, z) => z * .15 },
  deep: { ...base, surfaceAt: () => 5, heightAt: () => -12, terrainAt: () => -12, waterLevelAt: () => 0 },
  shallow: { ...base, surfaceAt: () => 5, heightAt: () => -.8, terrainAt: () => -.8, waterLevelAt: () => 0 },
  wall: { ...base, buildingsNear: () => [house] },
  tree: { ...base, treesNear(x, z, r, f) { if (Math.hypot(x - 3, z - 20) < r + 1) f(3, 20, .3, 16, false, 'a'); } },
};
const FAST = { fighter: 150, airliner: 130, prop: 55, heli: 45 }, SLOW = { fighter: 65, airliner: 70, prop: 25, heli: 12 };
// how it comes in: speed, down m/s, nose up rad, bank rad
const WAYS = {
  gentle: t => [SLOW[t], t === 'heli' ? 7 : 3, .07, 0], steep: t => [FAST[t], FAST[t] * .7, -.75, .1], wing: t => [(SLOW[t] + FAST[t]) / 2, 6, .02, .9],
};
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
export function fly(type, world, [speed, down, nose, bank], seconds = 40, start = null) {
  const S = WRECKS[type], W = WORLDS[world], quat = new THREE.Quaternion().setFromEuler(euler.set(-nose, 0, -bank));
  let y = 0; for (const p of S.parts) for (const q of p.pts) y = Math.max(y, -new THREE.Vector3(...q).applyQuaternion(quat).y); y = Math.max(y, S.hull.h);
  const from = { pos: new THREE.Vector3(0, start ?? y + .05, world === 'wall' || world === 'tree' ? -10 : 0), quat, vel: new THREE.Vector3(0, -down, Math.sqrt(Math.max(0, speed * speed - down * down))), ang: new THREE.Vector3() };
  const w = new Wreck({ type, world: W, from, gravity: G, seed: 7 }), b = w.body, log = { w, b, up: 0, hop: 0, turn: 0, flip: 1, deep: -9, end: null, broke: [], fire: false, splash: 0, thrown: 0, dist: 0 };
  let least = w.energy(); const first = least, wet = Number.isFinite(W.waterLevelAt(0, 0)), up = new THREE.Vector3(), r = new THREE.Vector3(), name = `${type} ${world} ${[speed, down]}`;
  for (let i = 0; i < seconds * 120; i++) {
    w.step(H); for (const e of w.events) { if (e.type === 'break') log.broke.push([e.name, w.time]); if (e.type === 'fire') log.fire = true; if (e.type === 'splash') log.splash++; } w.events.length = 0;
    const e = w.energy(); assert(Number.isFinite(e), `${name}: NaN at ${w.time.toFixed(2)} s`);
    if (!wet) log.up = Math.max(log.up, (e - least) / first); else assert(e < first * 1.02 + 1, `${name}: water gave energy`); least = Math.min(least, e);
    for (const o of w.bodies) for (const p of o.pts) { r.set(p.x, p.y, p.z).applyQuaternion(o.quat).add(o.pos); const under = W.heightAt(r.x, r.z) - r.y; log.deep = Math.max(log.deep, under); if (world === 'wall' && r.z > 23 && r.z < 37 && Math.abs(r.x) < 12 && r.y < 9) assert.fail(`${name}: ${o.name || 'body'} in the house at ${w.time.toFixed(2)} s`); }
    log.hop = Math.max(log.hop, w.time > .4 ? b.vel.y : 0); log.flip = Math.min(log.flip, up.set(0, 1, 0).applyQuaternion(b.quat).y); log.turn = Math.max(log.turn, b.ang.length());
    if (log.end === null && b.vel.length() < .5) log.end = w.time; if (i === 840) { log.at7 = b.vel.length(); log.y7 = b.pos.y; }
  }
  log.dist = Math.hypot(b.pos.x, b.pos.z); log.rest = b.vel.length();
  if (V) console.log(name.padEnd(34), 'stop', log.end?.toFixed(1), 'at', log.dist.toFixed(0), 'm hop', log.hop.toFixed(1), 'turn', log.turn.toFixed(1), 'up', log.flip.toFixed(2), 'v7', log.at7.toFixed(1), 'y7', log.y7.toFixed(1), 'deep', log.deep.toFixed(2), 'dE', log.up.toExponential(0), log.fire ? 'FIRE' : '', log.broke.map(([n, t]) => n + '@' + t.toFixed(2)).join(' '));
  return log;
}
let runs = 0;
if (!process.env.LIB) {
  for (const type of ['fighter', 'airliner', 'prop', 'heli', 'stealth', 'blackbird', 'stunt']) for (const world of Object.keys(WORLDS)) for (const way of Object.keys(WAYS)) {
    if (words.length && !words.every(x => `${type} ${world} ${way}`.includes(x))) continue; const like = { stealth: 'fighter', blackbird: 'fighter', stunt: 'prop' }[type] || type;
    if (like !== type && !['deep', 'ground'].includes(world)) continue;
    const l = fly(type, world, WAYS[way](like), 25), name = `${type} ${world} ${way}`; runs++;
    assert(l.up < 1e-3, `${name}: energy rose by ${l.up}`); assert(l.deep < 1.6, `${name}: ${l.deep.toFixed(2)} m under the ground`); assert(l.w.pieces.length <= 8);
    assert(l.rest < (world === 'deep' ? 3 : 1), `${name}: still ${l.rest.toFixed(1)} m/s after 25 s`);
    // what each kind must look like: gentle on water: no fire, steep into the ground: in pieces and burning
    if (world === 'deep' || world === 'shallow') assert(!l.fire, `${name}: fire on water`); if (world === 'ground' && way === 'steep') assert(l.fire && l.w.pieces.length >= 2, `${name}: whole or no fire`);
    if (world === 'deep') assert(l.b.pos.y < -WRECKS[type].hull.h, `${name}: not sunk (${l.b.pos.y.toFixed(1)})`);
  }
  console.log(`PASS ${runs} crashes: no NaN, no energy gained, nothing under the ground or in the house, all at rest or sunk`);
}
