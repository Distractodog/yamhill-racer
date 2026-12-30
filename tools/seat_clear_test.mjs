// The eye in the seat of a car or bike that rolls over or falls (crashview.js keepSeatClear), with the real physics and
// models on the real campus tile, no rendering: every ground vehicle x flat ground, road, hillside, bridge deck, pond, wall,
// roof and side x realistic physics on and off, looking ahead and to both sides. Each frame: the eye over the ground by the
// near plane's room and in no wall, the view turned only by the vehicle, the correction in small steps, physics untouched.
// Then: ordinary driving is bit for bit the usual view, and so is the first frame after F and R.
//   node tools/seat_clear_test.mjs [words]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { createVehicleWorld, solidTopAt } from '../game/src/roofs.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { VEHICLE_TYPES, applyVehicleType } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
import { headPose } from '../game/src/insideview.js';
import { realism } from '../game/src/realism.js';
import { keepSeatClear } from '../game/src/crashview.js';
const A = 'game/assets/', WJ = JSON.parse(fs.readFileSync(A + 'world.json')), W = makeWorld(WJ), words = process.argv.slice(2);
const ab = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
for (const [x, z] of [[0, 0], [-1, 0]]) W.add(makeTileData(WJ, x, z, await readTileData(async f => ab(`${A}tiles/${x}_${z}/${f}`), WJ.packed)));
// places [x, z, yaw]: found on the tiles, so they hold when the map is built again
const P = { flat: [-540, 45, 0], hill: [-675, -45, 0], road: [387.57, 470.58, -Math.PI / 2] };
{ let deep = 0, over = 0; for (let x = -1400; x < 900; x += 6) for (let z = -900; z < 900; z += 6) { if (!W.loadedAt(x, z)) continue; const t = W.terrainAt(x, z), d = W.waterLevelAt(x, z) - t, o = W.groundAt(x, z) - t;
    if (d > deep) { deep = d; P.pond = [x, z, 0]; } if (o > over) { over = o; P.deck = [x, z, 0]; } }
  assert(deep > .8, 'a pond'); if (over < 1.5) delete P.deck;  }
{ // a long high wall with open level ground before it: P.wall = 7 m out, facing it
  let best = 1e9; for (const b of W.buildingsNear(-500, 100, 60)) { if (!b.pts || b.small || Math.hypot(b.pts[0][0] + 500, b.pts[0][1] - 100) > 600) continue;
    for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 16) continue;
      for (const s of [1, -1]) { const nx = s * (q[1] - p[1]) / L, nz = -s * (q[0] - p[0]) / L, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, x = mx + nx * 7, z = mz + nz * 7;
        if (!W.loadedAt(x, z) || !(solidTopAt(b, mx - nx * .5, mz - nz * .5, W) > W.terrainAt(x, z) + 5) || solidTopAt(b, x, z, W) > -Infinity) continue;
        let bad = Math.abs(W.terrainAt(x, z) - W.terrainAt(mx, mz)); W.treesNear(x, z, 9, () => { bad = 99; }); for (const o of W.buildingsNear(x, z)) if (o !== b && o.pts?.some(c => Math.hypot(c[0] - x, c[1] - z) < 14)) bad = 99;
        if (bad < best) { best = bad; P.wall = [x, z, Math.atan2(-nx, -nz)]; P.normal = [nx, nz]; } } } } assert(best < 1, 'a wall'); }
for (const b of W.buildingsNear(-500, 100, 60)) {      // P.low: 6 m before a wall lower than a car's roof; P.top: on a flat roof near its edge
  if (!b.pts || b.pts.length < 3 || !W.loadedAt(...b.pts[0])) continue; const [p, q] = b.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
  for (const s of [1, -1]) { const nx = s * (q[1] - p[1]) / L, nz = -s * (q[0] - p[0]) / L, x = mx + nx * 6, z = mz + nz * 6, g = W.terrainAt(x, z), top = solidTopAt(b, mx - nx * .2, mz - nz * .2, W), h = top - g; if (solidTopAt(b, x, z, W) > -Infinity) continue;
    let open = true; W.treesNear(x, z, 5, () => { open = false; }); for (const o of W.buildingsNear(x, z)) if (o !== b && o.pts?.length > 2 && solidTopAt(o, x, z, W) > -Infinity) open = false;
    if (open && !P.low && L > 5 && h > .5 && h < 1.6) P.low = [x, z, Math.atan2(-nx, -nz)]; const tx = mx - nx * 4, tz = mz - nz * 4; if (!P.top && L > 20 && h > 4 && Math.abs(solidTopAt(b, tx, tz, W) - top) < .01) { P.top = [tx, tz, Math.atan2(nx, nz)]; P.topY = top; } } }
const PLACES = Object.keys(P).filter(k => Array.isArray(P[k]) && k !== 'normal'); console.log('places', PLACES.map(k => `${k} ${P[k].map(n => n.toFixed(0))}`).join(' · '));
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false, jet: {} }, Z = new THREE.Vector3(0, 0, 1), roll = new THREE.Quaternion(), pose = {}, side = new THREE.Vector3(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const ground = (x, z, y) => W.heightAt(x, z, y);
const made = new Map();
function make(kind, type) {
  const v = kind === 'car' ? new Car(W, { ...TUNING_DEFAULTS }) : new Bike(W); v.world = createVehicleWorld(W, v); applyVehicleType(v, type); v.reset(...P.flat); v.savePrev(); v.interpolate(1); v.syncMesh(1 / 60);      // the body is measured before the seat is fitted, as in the game
  const seat = ensureGroundInterior(v.mesh, kind, type); assert(seat, type); seat.setVisible(true); return v;
}
const camera = new THREE.PerspectiveCamera(60, 1.6, .06, 1000);
function eye(v, yaw) {                              // as main.js: the seat, then the head turned (mouselook.js)
  const I = v.mesh.userData.interior; v.mesh.updateMatrixWorld(true); I.camera(camera);
  if (yaw) { headPose(yaw, 0, I.head ?? null, pose); camera.position.add(side.set(-pose.side, 0, -pose.forward).applyQuaternion(camera.quaternion)); camera.quaternion.multiply(turn.setFromAxisAngle(UP, pose.yaw)); }
}
// The one place it steps: a bike thrown against a low wall, eye level with its top (over it one frame, before it the next): .11 m.
// how much room the eye has over the ground, and whether a wall holds it
const above = () => camera.position.y - W.heightAt(camera.position.x, camera.position.z, camera.position.y + .6);
let round = []; const inWall = () => round.some(b => b.pts?.length && !(camera.position.y < b.bottom) && camera.position.y < solidTopAt(b, camera.position.x, camera.position.z, W));
// everything the physics and the drawing of the vehicle go by
const before = [], after = [], state = (v, out) => { out.length = 0; for (const o of [v.pos, v.quat, v.vel, v.ang, v.renderPos, v.renderQuat, v.mesh.position, v.mesh.quaternion]) out.push(...o.toArray()); };
const START = {                                     // speed, side speed, spin, roll at the start, m above the ground
  roof: { v: 3, roll: Math.PI, high: .7 }, left: { v: 4, roll: Math.PI / 2, high: .7 }, right: { v: 4, roll: -Math.PI / 2, high: .7 }, tumble: { v: 20, side: 6, spin: 5, high: 2.2 },
};
function runs(kind) { return kind === 'bike' ? { fallLeft: { v: 15, lean: -.6 }, fallRight: { v: 15, lean: .6 }, still: { v: 0, lean: .3 } } : START; }
const LOOKS = [0, 1.4, -1.4], raw = new THREE.Vector3(), quat = new THREE.Quaternion(), bad = [], fail = t => { if (bad.length < 400) bad.push(t); };
function get(kind, type) { const key = kind + type; if (!made.has(key)) made.set(key, make(kind, type)); return made.get(key); }
// this frame's eye, looking ahead and to both sides: judged into S; last: the frame before, for the steps
function frame(v, S, name, last, reset) {
  LOOKS.forEach((yaw, i) => {
    eye(v, yaw); raw.copy(camera.position); quat.copy(camera.quaternion); S.was = Math.min(S.was, above()); S.wasIn += inWall();
    state(v, before); keepSeatClear(camera, v, ground); state(v, after); assert.deepEqual(after, before, 'only the camera moves'); assert(camera.quaternion.equals(quat), 'the view is not turned');
    const now = above(), p = camera.position; S.now = Math.min(S.now, now); S.moved = Math.max(S.moved, p.distanceTo(raw)); S.eyes++;
    if (now < .1) fail(`${name} look ${yaw}: eye ${now.toFixed(2)} m over the ground`); if (inWall()) { S.in++; fail(`${name} look ${yaw}: in a wall`); }
    if (last) { const o = last[i]; if (o && !reset) { const extra = p.distanceTo(o.p) - raw.distanceTo(o.raw); if (extra > S.step) { S.step = extra; S.where = name; } if (extra > .15) fail(`${name} look ${yaw}: jumps ${extra.toFixed(2)} m`); } last[i] = { p: p.clone(), raw: raw.clone() }; }
  });
}
function run(kind, type, place, how, S, { fps = 60, real = true, secs = 4 } = {}) {
  realism.set(real); const v = get(kind, type), [x, z, face] = P[place], H = runs(kind)[how], wall = place === 'wall' || place === 'low', last = [];
  v.reset(x, z, face + (wall && kind === 'bike' ? Math.PI / 2 : 0)); v.safe = [[-540, -20, 0]]; v._lastLoaded = null;
  round = W.buildingsNear(x, z).filter(b => b.pts?.some(p => Math.hypot(p[0] - x, p[1] - z) < 200));
  const s = Math.sin(face), c = Math.cos(face), base = place === 'top' ? P.topY : W.heightAt(x, z);
  if (kind === 'bike') { v.pos.y = base + .6; v.vel.set(s * H.v, 0, c * H.v); v.lean = H.lean; if (wall) v.vel.set(s * 14, 0, c * 14); v.bail(); }
  else { v.pos.y = base + H.high + (v.typeHalf ? .3 : 0); if (H.roll) v.quat.multiply(roll.setFromAxisAngle(Z, H.roll)); v.vel.set(s * H.v + c * (H.side || 0), 0, c * H.v - s * (H.side || 0)); if (H.spin) v.ang.set(s * H.spin, 0, c * H.spin); if (wall) v.vel.set(s * 14, 0, c * 14); }
  v.savePrev(); v.interpolate(1); let acc = 0, reset = false; const own = v.reset; v.reset = (...a) => { reset = true; own.apply(v, a); };      // the arcade physics rights a wreck by itself: a new place, not a jump of the view
  for (let n = 0; n < secs * fps; n++) {
    reset = false; for (acc += 1 / fps; acc >= 1 / 120; acc -= 1 / 120) { v.savePrev(); v.step(1 / 120, input); } v.interpolate(Math.min(1, acc * 120)); v.syncMesh(1 / fps);
    frame(v, S, `${type} ${how} ${place} realistic ${real ? 'on' : 'off'} ${(n / fps).toFixed(2)} s`, last, reset);
  }
  delete v.reset; S.runs++;
}
// lying anywhere, any way up: half of them close to a wall
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, houses = [...W.buildingsNear(-300, 0, 900)].filter(b => b.pts?.length > 2 && W.loadedAt(...b.pts[0]));
function anywhere(kind, type, S, count) {
  realism.set(true); const v = get(kind, type), R = kind === 'bike' ? .7 : 1.5 * (v.typePhysics?.width ?? 1), axis = new THREE.Vector3(); v.vel.set(0, 0, 0);
  for (let n = 0, tries = 0; n < count && tries < count * 20; tries++) {
    let x = -1900 + rnd() * 2800, z = -900 + rnd() * 1800; if (tries & 1) { const b = houses[rnd() * houses.length | 0], i = rnd() * b.pts.length | 0, p = b.pts[i], q = b.pts[(i + 1) % b.pts.length], k = rnd(), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d = (R + rnd() * .5) * (rnd() < .5 ? 1 : -1); x = p[0] + (q[0] - p[0]) * k + (q[1] - p[1]) / L * d; z = p[1] + (q[1] - p[1]) * k - (q[0] - p[0]) / L * d; }
    if (!W.loadedAt(x, z)) continue; round = houses.filter(b => Math.hypot(b.pts[0][0] - x, b.pts[0][1] - z) < 200); const y = W.heightAt(x, z) + (kind === 'bike' ? .4 : .5);
    let clear = true; for (let a = 0; a < 6.28 && clear; a += .4) for (const b of round) if (solidTopAt(b, x + Math.cos(a) * R * .97, z + Math.sin(a) * R * .97, W) > y) { clear = false; break; } if (!clear) continue;
    v.reset(x, z, 0); v.pos.set(x, y, z); if (kind === 'bike') { v.fallen = true; v.lean = (rnd() < .5 ? 1 : -1) * Math.PI / 2; v.yaw = rnd() * 6.28; v.pitch = 0; v.setQuat(); } else v.quat.setFromAxisAngle(axis.set(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), rnd() * 6.28);
    v.savePrev(); v.interpolate(1); v.syncMesh(1 / 60); frame(v, S, `${type} lying at ${x.toFixed(1)}, ${z.toFixed(1)}`, null); n++; S.lying++;
  }
}
let total = 0; const from = performance.now(), upright = new THREE.Vector3();
for (const kind of ['car', 'bike']) for (const { id: type } of VEHICLE_TYPES[kind]) {
  if (words.length && !words.includes(type)) continue;
  const S = { was: 9, wasIn: 0, now: 9, in: 0, moved: 0, step: 0, eyes: 0, runs: 0, lying: 0 };
  for (const place of PLACES) for (const how of Object.keys(runs(kind))) for (const real of [true, false]) run(kind, type, place, how, S, { real });
  for (const fps of [30, 144]) for (const how of Object.keys(runs(kind))) run(kind, type, 'flat', how, S, { fps });
  anywhere(kind, type, S, 600); total += S.eyes; const v = get(kind, type);
  // ordinary driving: the usual view to the last bit; and the same on the first frame after F and R
  const usual = (what, yaw) => { eye(v, yaw); raw.copy(camera.position); keepSeatClear(camera, v, ground); if (!camera.position.equals(raw)) fail(`${type} ${what} look ${yaw}: not the usual view`); }; let driven = 0; realism.set(true);
  for (const place of ['road', 'flat', 'hill', 'deck'].filter(k => P[k])) { v.reset(...P[place]); v._lastLoaded = null;
    for (let n = 0; n < 360; n++) { for (let k = 0; k < 2; k++) { v.savePrev(); v.step(1 / 120, { ...input, throttle: 1, steer: Math.sin(n / 40) * .5 }); } v.interpolate(1); v.syncMesh(1 / 60); if (v.fallen || upright.set(0, 1, 0).applyQuaternion(v.quat).y < .7) break; driven++; for (const yaw of LOOKS) usual('driving ' + place, yaw); } }
  assert(driven > 600, `${type}: drove ${driven} frames`);
  for (const [key, back] of [['F', () => v.reset(v.pos.x, v.pos.z, 0)], ['R', () => v.resetToSafe()]]) { run(kind, type, 'flat', Object.keys(runs(kind))[0], { ...S }, { secs: 1 }); back(); v.savePrev(); v.interpolate(1); v.syncMesh(1 / 60); usual('first frame after ' + key, 0); }
  console.log(`${type.padEnd(7)} ${S.runs} rollovers + ${S.lying} lying | before: lowest ${S.was.toFixed(2)} m, ${S.wasIn} eyes in a wall | now: lowest ${S.now.toFixed(2)} m, ${S.in} in a wall | moved up to ${S.moved.toFixed(2)} m, ${S.step.toFixed(3)} m a frame more than the seat (${S.where || '-'}) | ${driven} driven frames`);
}
for (const b of bad.slice(0, 40)) console.log('FAIL', b);
console.log(`${bad.length ? 'FAILED ' + bad.length : 'PASS'}: ${total} views in ${((performance.now() - from) / 1000).toFixed(0)} s`); if (bad.length) process.exit(1);
