// The replay's recorder and view: fixed memory, 20 seconds, jumps to another place, parts that come and go, the vehicle
// and every part exactly as before, what counts as a crash or a jump, and its cost.   node tools/replay_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMoments, createReplayBuffer, keepPose, PARTS } from '../game/src/replaybuffer.js';

const model = (n = 12) => { const root = new THREE.Group(); let at = root; for (let i = 1; i < n; i++) { const o = new THREE.Group(); at.add(o); if (i % 3 === 0) at = o; } return root; };
const vehicle = (mesh = model()) => ({ kind: 'car', mesh, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(0, 0, 30), ang: new THREE.Vector3(), airTime: 0, hit: 0 });
const nodesOf = m => { const l = []; m.traverse(o => l.push(o)); return l; };
const exact = v => JSON.stringify([v.pos, v.quat, v.vel, v.ang, nodesOf(v.mesh).map(o => [o.position, o.quaternion, o.rotation._x, o.rotation._y, o.rotation._z, o.rotation._order, o.scale, o.visible])]);
const near = (a, b, e, what) => assert(Math.abs(a - b) <= e, `${what}: ${a} is not ${b}`);
function drive(b, v, seconds, dt = 1 / 60, at = 0, each = () => {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    v.pos.addScaledVector(v.vel, dt); v.mesh.position.copy(v.pos); v.mesh.rotation.y = (at + i * dt) * .4; v.mesh.children[0].rotation.x = Math.sin(i * dt * 3); each(i * dt); b.record(v, dt);
  }
}

{ // memory: made once, the same after a minute at 240 frames a second, never more than 20 seconds
  const b = createReplayBuffer(), v = vehicle(); assert(b.bytes < 5e6, `${b.bytes} bytes`);
  const bytes = b.bytes; drive(b, v, 60, 1 / 240); assert.equal(b.bytes, bytes); assert(b.count <= 601);
  const [from, to] = b.span(); near(to - from, 20, .1, 'seconds kept'); near(to, 60, .05, 'up to now');
  // what comes back is what was drawn
  const kept = keepPose(b.nodes), was = exact(v), p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const t of [from, 47.313, 55.5, to]) {
    b.pose(t, kept.shown); near(v.mesh.position.z, 30 * t, .15, 'place'); near(v.mesh.children[0].rotation.x, Math.sin(t * 3), .02, 'a part');
    b.turn(t, q); near(2 * Math.atan2(Math.abs(q.y), Math.abs(q.w)), Math.abs(Math.atan2(Math.sin(t * .4), Math.cos(t * .4))), .01, 'turn'); b.place(t, p); assert.equal(p.z, v.mesh.position.z);
  }
  assert.notEqual(exact(v), was); kept.restore(); assert.equal(exact(v), was, 'every part exactly as before');
}
{ // angles outside the usual range, and ones the quaternion would round, come back exactly
  const v = vehicle(), b = createReplayBuffer(), part = v.mesh.children[0]; drive(b, v, 2);
  part.rotation.y = 7.123456789; part.rotation.x = 1.6; const was = exact(v), kept = keepPose(b.nodes);
  for (let t = 0; t < 2; t += .1) b.pose(t, kept.shown); kept.restore(); assert.equal(exact(v), was); assert.equal(part.rotation.y, 7.123456789);
}
{ // a reset cuts the recording; the part with the crash is shown, or the newest
  const b = createReplayBuffer(), v = vehicle(); drive(b, v, 5); b.mark('crash'); drive(b, v, 1); v.pos.set(500, 0, 0); drive(b, v, 3);
  let [from, to] = b.span(); near(from, 0, .05, 'from the start'); near(to, 6, .06, 'to the reset');
  const p = b.place(6.01, new THREE.Vector3()); assert(p.x === 0, 'no blending across the reset');
  drive(b, v, 18); [from, to] = b.span(); assert(from > 5.9 && to > 26, 'the crash is too long ago: the newest part');
}
{ // parts that appear, hide and go; hidden ones seen from inside are shown as usual; another model starts again
  const b = createReplayBuffer(), v = vehicle(), sail = new THREE.Group(); drive(b, v, 2); v.mesh.add(sail); drive(b, v, 2, 1 / 60, 2); v.mesh.children[1].visible = false; for (let i = 0; i < 60; i++) b.record(v, 1 / 60, true);
  const kept = keepPose(b.nodes); b.pose(1, () => true); assert(!sail.visible, 'not there yet'); b.pose(3, () => true); assert(sail.visible); b.pose(4.5, () => true); assert(v.mesh.children[1].visible, 'unknown: as usual'); kept.restore(); assert(!v.mesh.children[1].visible);
  v.mesh = model(5); b.record(v, 1 / 60); assert.equal(b.count, 1); assert.equal(b.nodes.length, 5); assert.equal(b.span()[0], b.span()[1]);
  v.mesh = model(PARTS + 40); drive(b, v, 3); assert.equal(b.nodes.length, PARTS, 'never more parts than there is room for'); b.pose(b.span()[1], () => true);
}
{ // moments
  const run = (v, frames) => { const m = createMoments(), out = []; m(v, 1 / 60); for (const f of frames) { f(v); v.pos.addScaledVector(v.vel, 1 / 60); const x = m(v, 1 / 60); if (x) out.push(x); } return out; };
  const n = (k, f = () => {}) => Array(k).fill(f), air = v => { v.airTime += 1 / 60; }, land = v => { v.airTime = 0; };
  assert.deepEqual(run(vehicle(), n(200, v => { v.vel.z *= .985; })), [], 'braking');
  assert.deepEqual(run(vehicle(), [...n(5), v => { v.vel.z = 60; }, ...n(5)]), [], 'a push');
  assert.deepEqual(run(vehicle(), [...n(5), v => { v.vel.z = -3; }, ...n(20, v => { v.vel.z *= .9; })]), ['crash']);
  assert.deepEqual(run(vehicle(), [...n(80, air), land, ...n(5)]), ['jump']); assert.deepEqual(run(vehicle(), [...n(30, air), land]), [], 'a hop');
  assert.deepEqual(run(vehicle(), [...n(80, air), v => { v.pos.x += 400; v.vel.set(0, 0, 0); v.airTime = 0; }, ...n(5)]), [], 'a reset');
  assert.deepEqual(run({ ...vehicle(), kind: 'jet', mode: 'air' }, [...n(90, air), v => { v.mode = 'crashed'; v.vel.set(0, 0, 0); }, ...n(5)]), ['crash']);
  assert.deepEqual(run({ ...vehicle(), kind: 'bike', fallen: false }, [...n(9), v => { v.fallen = true; }, ...n(5)]), ['crash']);
}
{ // cost with the largest model (about 105 parts), per drawn frame
  const b = createReplayBuffer(), v = vehicle(model(105)), m = createMoments(); drive(b, v, 30); const t = performance.now(); for (let i = 0; i < 20000; i++) { b.record(v, 1 / 60); m(v, 1 / 60); }
  const us = (performance.now() - t) / 20; assert(us < 100, `${us} us`); console.log(`PASS: ${(b.bytes / 1e6).toFixed(1)} MB fixed, 20 s, exact return, cuts, parts, moments; ${us.toFixed(1)} us per drawn frame`);
}
