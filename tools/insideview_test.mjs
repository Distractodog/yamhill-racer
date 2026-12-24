// The view from the seat: the saved width, one fixed width per vehicle, and a head that turns like a person's.   node tools/insideview_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WIDTH, headPose, inside, insideFov, readInside, setInside } from '../game/src/insideview.js';
import { createMouseLook } from '../game/src/mouselook.js';
const store = (v = {}) => ({ v, getItem: k => v[k] ?? null, setItem: (k, x) => { v[k] = x; }, removeItem: k => { delete v[k]; } }), KEY = 'yr-inside-1';
for (const [bad, want] of [[null, 60], ['x', 60], ['{}', 60], ['500', 90], ['-3', 45], ['72', 72]]) assert.equal(readInside(store(bad === null ? {} : { [KEY]: bad })), want, String(bad));
assert.equal(readInside({ getItem() { throw Error('blocked'); } }), WIDTH.usual);
const s = store(); setInside(75, s); assert.equal(s.v[KEY], '75'); assert.equal(insideFov('jet', { fov: 62 }), 77); assert.equal(insideFov('bike'), 91); setInside(500, s); assert.equal(insideFov('jet', { fov: 62 }), 92);
setInside(60, s); assert.equal(s.v[KEY], undefined, 'the usual width is not saved'); assert.equal(inside.width, 60); assert.equal(insideFov('jet', { fov: 62 }), 62); assert.equal(insideFov('car'), 66);
const H = { yaw: 2.3, up: .9, down: .9, lean: .12, forward: .07 }, p = {}; let last = 0;
for (let a = 0; a <= 4; a += .05) { headPose(a, -4, H, p); assert(p.yaw <= 2.3 && p.pitch === -.9 && p.side >= last && p.side <= .12); last = p.side; headPose(-a, 0, H, p); assert(Math.abs(p.side + last) < 1e-12); }
headPose(.4, 0, H, p); assert.equal(p.side, 0, 'a small turn does not move the head'); headPose(2.6, 0, null, p); assert.deepEqual([p.yaw, p.side, p.forward], [2.6, 0, 0]);
// through the mouse: turns to the limit, leans to the side looked at, and comes back exactly
const on = {}, canvas = { ownerDocument: { pointerLockElement: null }, addEventListener: (k, f) => { on[k] = f; }, setPointerCapture() {} }, look = createMouseLook({ canvas, blocked: () => false, fires: () => false });
const camera = new THREE.PerspectiveCamera(), base = () => { camera.position.set(5, 2, 3); camera.up.set(0, 1, 0); camera.lookAt(5, 2, 13); }, from = new THREE.Vector3(5, 2, 3);
on.pointerdown({ button: 2, pointerId: 1, preventDefault() {} }); on.pointermove({ pointerId: 1, movementX: -5000, movementY: 0 }); base(); look.apply(camera, from, H, () => 0, 1 / 60);
const f = camera.getWorldDirection(new THREE.Vector3()); assert(Math.abs(Math.atan2(f.x, f.z) - 2.3) < 1e-6, 'left as far as the neck goes'); assert(Math.abs(camera.position.x - 5.12) < 1e-9 && Math.abs(camera.position.z - 3.07) < 1e-9, 'toward the left window (+x), a little forward');
on.pointermove({ pointerId: 1, movementX: 100, movementY: 0 }); base(); look.apply(camera, from, H, () => 0, 1 / 60); assert(look.yaw < 2.3, 'no dead travel past the limit');
on.pointerup({ pointerId: 1 }); for (let i = 0; i < 200; i++) { base(); look.apply(camera, from, H, () => 0, 1 / 60); } assert.equal(look.active, false); assert.deepEqual(camera.position.toArray(), [5, 2, 3]);
console.log('PASS inside view: saved width, fixed per vehicle, head limits and lean');
