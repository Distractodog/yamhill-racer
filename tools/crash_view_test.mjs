// The first-person crash camera (crashview.js) with the real aircraft physics on the real campus tile, no rendering:
// every aircraft x ground, hillside, tree, house, water, shot down x 30/60/144 frames a second, at cruise and top speed.
// Each frame: over the ground and the water, in no house, turn and step under a limit, the aircraft drawn whole once and
// for good, nothing of the flight changed; in the seat again on the first frame after the respawn. Then C, R, shake off.
//   node tools/crash_view_test.mjs [words]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { createVehicleWorld, roofSurfaceAt } from '../game/src/roofs.js';
import { Jet } from '../game/src/jet.js';
import { Heli } from '../game/src/heli.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { createCrashView, HIT } from '../game/src/crashview.js';
const A = 'game/assets/', WJ = JSON.parse(fs.readFileSync(A + 'world.json')), W = makeWorld(WJ), words = process.argv.slice(2);
const ab = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
for (const [x, z] of [[0, 0], [-1, 0]]) W.add(makeTileData(WJ, x, z, await readTileData(async f => ab(`${A}tiles/${x}_${z}/${f}`), WJ.packed)));
// the places tools/crash_view_shots.mjs finds: playing field, hillside, wood, Gym, pond
const PLACES = { ground: [-540, 45, 0, .45, 1], hill: [-675, -45, Math.PI / 4, 0, 2], tree: [-224.26, 879.11, Math.PI, 0, 6], house: [-510.5, 177.8, 0, 0, 5], water: [-744, null, null, .35, 1], shot: [-540, 45, 0, 0, 150] };
{ let deep = 0; for (let x = -1400; x < 900; x += 12) for (let z = -900; z < 900; z += 12) { if (!W.loadedAt(x, z)) continue; const d = W.waterLevelAt(x, z) - W.terrainAt(x, z); if (d > deep) { deep = d; PLACES.water = [x, z, 0, .35, 1]; } } assert(deep > .8, 'a pond'); }
const TYPES = { fighter: [700, 1733], stealth: [700, 2170], prop: [200], stunt: [250], airliner: [600, 950], blackbird: [900, 2170], heli: [120] };
const inHouse = p => W.buildingsNear(p.x, p.z, 40).some(b => b.pts?.length && !(p.y < b.bottom) && p.y < roofSurfaceAt(b, p.x, p.z, W));
const input = { throttle: 0, brake: 0, steer: 0, jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } }, X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion();
function make(type) { const v = type === 'heli' ? new Heli(W) : new Jet(W); v.world = createVehicleWorld(W, v); if (type !== 'heli') applyVehicleType(v, type); return v; }
function aim(v, kind, kmh, type) {
  // (a tree stands 70 m before the hillside: the slow helicopter would start in it)
  const [x, z, yaw, dive, high] = PLACES[kind], d = type === 'heli' && kind === 'hill' ? 45 : Math.max(70, Math.min(150, kmh / 4)), base = Math.max(W.terrainAt(x, z), W.waterLevelAt(x, z)), c = Math.cos(dive) * d;
  v.reset(x, z, yaw); v.safe = [[-540, -20, 0]]; v.placeInAir(x - Math.sin(yaw) * c, 0, z - Math.cos(yaw) * c, yaw, kmh); v.pos.y = base + high + Math.sin(dive) * d;
  v.grace = 0; v.quat.multiply(q.setFromAxisAngle(X, dive)); v.vel.set(0, 0, kmh / 3.6).applyQuaternion(v.quat); v._lastLoaded = null; v.savePrev(); v.interpolate(1);
}
const eyeOf = (v, camera) => { const e = v.mesh.userData.cockpit?.eye ?? v.cam.eye; camera.position.set(e[2] || 0, e[0], e[1]).applyQuaternion(v.renderQuat).add(v.renderPos); camera.up.set(0, 1, 0).applyQuaternion(v.renderQuat); camera.lookAt(new THREE.Vector3(0, 0, 50).applyQuaternion(v.renderQuat).add(camera.position)); };
// one crash from the aim to a few frames after the respawn; act(v, view, state) may do what a player does
function crash(type, kind, kmh, fps, { act = null, scale = 1, view = true } = {}) {
  W.treeBreaks.update(Infinity);                                   // the trees the last one felled stand again
  const v = make(type), camera = new THREE.PerspectiveCamera(64, 1.6, .06, 1000), crashView = createCrashView(camera), log = []; aim(v, kind, kmh, type);
  const hold = { q: v.quat.clone(), v: v.vel.clone() }, st = { first: true, scale, crashed: false, back: 0, t: 0 }; let acc = 0, wreck = false; const paint = v.mesh.userData.wreck; v.mesh.userData.wreck = on => { wreck = on; paint(on); };
  for (let n = 0; n < fps * 16 && st.back < 3; n++) {
    if (!st.crashed) { v.quat.copy(hold.q); v.vel.copy(hold.v); if (kind === 'shot' && n === 5) v.crash('shot'); }
    for (acc += 1 / fps; acc >= 1 / 120; acc -= 1 / 120) { v.savePrev(); v.step(1 / 120, input); } v.interpolate(acc * 120); v.syncMesh(1 / fps);
    const down = v.mode === 'crashed'; if (st.crashed && !down) st.back++; st.crashed ||= down; act?.(v, crashView, st);
    if (view) { crashView.update(1 / fps, v, st.first); if (!crashView.place(1 / fps, st.scale)) eyeOf(v, camera); }
    const p = camera.position; log.push({ down, t: v.crashT, pos: v.renderPos.clone(), p: p.clone(), q: camera.quaternion.clone(), v: v.vel.length(), out: crashView.outside, wreck, sq: v.mesh.scale.y,
      above: p.y - Math.max(W.heightAt(p.x, p.z, p.y), W.waterLevelAt(p.x, p.z)), house: view && down && inHouse(p), far: p.distanceTo(v.renderPos) });
  }
  return log;
}
let runs = 0, most = { turn: 0, step: 0, low: 9, back: 0 };
function judge(name, log, fps) {
  const a = log.findIndex(l => l.down), b = log.findIndex((l, i) => i > a && !l.down), w = log.slice(a, b); assert(a > 0 && b > 0, `${name}: crashed and respawned`);
  let flips = 0; for (let i = 0; i < w.length; i++) {
    const l = w[i], o = w[i - 1]; assert(l.above > .5, `${name}: eye ${l.above.toFixed(2)} m over the ground at ${l.t.toFixed(2)} s`); assert(!l.house, `${name}: in a house at ${l.t.toFixed(2)} s`); assert.equal(l.wreck, l.out, `${name}: wreck look at ${l.t.toFixed(2)} s`);
    most.low = Math.min(most.low, l.above); if (!o) continue;
    const turn = l.q.angleTo(o.q) * fps, step = (l.p.distanceTo(o.p) - Math.max(l.pos.distanceTo(o.pos), Math.max(l.v, o.v) / fps)) * fps; most.turn = Math.max(most.turn, turn); most.step = Math.max(most.step, step);
    assert(turn < 3, `${name}: turned ${turn.toFixed(2)} rad/s at ${l.t.toFixed(2)} s`); assert(step < 60, `${name}: ${step.toFixed(0)} m/s faster than the wreck at ${l.t.toFixed(2)} s`); if (l.out !== o.out) flips++;
  }
  most.back = Math.max(most.back, log[a].p.distanceTo(log[a - 1].p) - log[a - 1].v / fps);
  assert.equal(flips, 1, `${name}: leaves the seat once`); assert(w.find(l => l.out).t > HIT); const end = w.at(-1), still = w.filter(l => l.t > 4.2);
  assert(end.far > 12 && end.far < 130, `${name}: ${end.far.toFixed(0)} m from the wreck at the end`); assert(!log[b].out && !log[b].wreck && log[b].far < 16 && log[b].sq === 1, `${name}: in the seat on the first frame back`); assert(still.length); runs++;
}
for (const [type, speeds] of Object.entries(TYPES)) for (const kind of Object.keys(PLACES)) for (const kmh of speeds) {
  if (words.length && !words.some(x => `${type} ${kind}`.includes(x))) continue;
  for (const fps of [30, 60, 144]) { const name = `${type} ${kind} ${kmh} km/h ${fps} fps`, log = crash(type, kind, kmh, fps); judge(name, log, fps);
    if (fps === 60) { const bare = crash(type, kind, kmh, fps, { view: false }); assert.equal(log.length, bare.length); log.forEach((l, i) => assert(l.pos.equals(bare[i].pos), `${name}: the flight changed`)); } }
  console.log('PASS', type, kind, kmh);
}
if (!words.length) {
  const seat = w => w.filter(l => l.down && l.t < HIT);
  const calm = seat(crash('fighter', 'shot', 700, 60, { scale: 0 })), rough = seat(crash('fighter', 'shot', 700, 60));
  assert(calm.every(l => l.q.angleTo(calm[0].q) < 1e-6)); assert(rough.some(l => l.q.angleTo(calm[0].q) > .002)); console.log('PASS shake follows the setting; none when off');
  // C away and back while the wreck lies there: no seat, no jump from where the camera was
  let log = crash('fighter', 'ground', 700, 60, { act: (v, view, st) => { if (v.mode === 'crashed') st.first = v.crashT < .1 || v.crashT > 1.5; } });
  assert(log.every(l => !l.down || l.t < .1 || l.wreck), 'wreck look kept when C leaves the seat'); { const i = log.findIndex(l => l.down && l.t > 1.5); assert(log[i].out && log[i].p.distanceTo(log[i - 1].p) < 3); } assert(!log.at(-1).out); console.log('PASS C during the wreck');
  // R while still in the seat, and later
  for (const at of [.1, .5, 2]) { log = crash('fighter', 'ground', 700, 60, { act: (v, view, st) => { if (v.mode === 'crashed' && v.crashT > at) { v.resetToSafe(); v.interpolate(1); v.syncMesh(0); st.back = 1; } } }); assert(!log.at(-1).out && !log.at(-1).wreck && log.at(-1).far < 5); } console.log('PASS R early');
}
console.log(`PASS ${runs} crashes: turn at most ${(most.turn * 57.3).toFixed(0)} deg/s, ${most.step.toFixed(0)} m/s faster than the wreck, never lower than ${most.low.toFixed(2)} m, backed out of a wall by up to ${most.back.toFixed(1)} m at the hit`);
