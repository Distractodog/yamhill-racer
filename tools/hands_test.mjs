// The driver's hands: closed round the handle without going through it, at every wheel angle.   node tools/hands_test.mjs   (V=1: numbers)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import { rimOn } from '../game/src/models/hands.js';
import './lib/cabins.mjs';
const V = (...a) => new THREE.Vector3(...a), DEEP = .002;
// points all over a mesh's triangles, in the space of `m` times the mesh's own
function points(geo, m, step = 4) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, at = i => V().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m), out = [];
  for (let i = 0; i < n; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)]; for (let u = 0; u <= step; u++) for (let w = 0; w <= step - u; w++) out.push(a.clone().multiplyScalar(1 - (u + w) / step).addScaledVector(b, u / step).addScaledVector(c, w / step)); }
  return out;
}
for (const type of ["sports", "race", "rally", "muscle", "classic", "truck"]) {
const model = buildVehicleTypeModel('car', type), I = ensureGroundInterior(model, 'car', type), { hands, controls } = I; I.setVisible(true);
// the drawn rim itself: its outermost ring of points must be about the wheel's own numbers, its middle line is measured
const W = { b: I.rim?.a, n: 2, ...(I.rim || { a: .168, b: .150, n: 3.2, tube: .0135 }) }, rim = a => 1 / ((Math.abs(Math.cos(a)) / W.a) ** W.n + (Math.abs(Math.sin(a)) / W.b) ** W.n) ** (1 / W.n);
{ const p = controls.children[0].geometry.attributes.position; let far = 0, want = 0; for (let i = 0; i < p.count; i++) far = Math.max(far, Math.hypot(p.getX(i), p.getY(i))); for (let a = 0; a < 6.3; a += .01) want = Math.max(want, rim(a) + W.tube); assert(Math.abs(far - want) < .006, `the test's rim is the drawn one (${far.toFixed(3)}, ${want.toFixed(3)})`); }
const R = type === 'race' ? { r: rim, z: () => 0, h: W.tube, d: W.tube } : rimOn(controls.children[0], W), thin = Math.min(R.h, R.d), line = Array.from({ length: 720 }, (_, i) => { const a = i * Math.PI / 360; return [Math.cos(a) * R.r(a), Math.sin(a) * R.r(a), R.z(a)]; });
I.update({ steer: 0, mesh: model, vel: V(), pos: V(), damage: null }, { dt: 1 / 60, input: {} });
for (const lock of [0, .25, .5, .75, 1, -.25, -.5, -.75, -1]) {
  for (let i = 0; i < 90; i++) I.update({ steer: lock, mesh: model, vel: V(), pos: V(), damage: null }, { dt: 1 / 60, input: { steer: lock } }); const turn = controls.rotation.z; if (lock) assert(Math.abs(turn) > .1);
  hands.sides.forEach(({ hand, arm, s }) => {
    hand.updateMatrixWorld(true); hand.updateMatrix(); const c = Math.cos(turn), n = Math.sin(turn), name = `${type}: ${s > 0 ? 'left' : 'right'} hand, wheel at ${lock}`; let near = 9, inner = 0;
    for (const p of points(hand.children[0].children[0].geometry, hand.matrix)) { let d = 9; for (const [x, y, z] of line) d = Math.min(d, Math.hypot(p.x - (x * c - y * n), p.y - (x * n + y * c), p.z - z)); near = Math.min(near, d); if (d < thin + .02) inner = Math.max(inner, Math.hypot(...hand.position.toArray()) - Math.hypot(p.x, p.y)); }
    if (process.env.V) console.log(name, 'closest to the rim\'s middle', near.toFixed(4), 'tube', R.h.toFixed(4), R.d.toFixed(4), 'reaches inside', inner.toFixed(3));
    assert(near > thin - DEEP, `${name}: goes ${((thin - near) * 1000).toFixed(1)} mm into the rim`); assert(near < thin + .004, `${name}: touches the rim`); assert(inner > .015, `${name}: fingers come round it`);
    const end = V(0, 0, 0).applyMatrix4(arm.matrix.compose(arm.position, arm.quaternion, arm.scale)); assert(points(hand.children[0].children[0].geometry, hand.matrix, 1).some(p => p.distanceTo(end) < .03), `${name}: sleeve joins the wrist`);
  });
}
}
console.log('PASS: hands closed round the wheel, not through it, from lock to lock');
