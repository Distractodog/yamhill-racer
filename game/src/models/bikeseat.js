// The shared half of a bike's inside view (dirtinterior.js, sportbikeinterior.js): the rider's own colours, a handlebar group
// that turns with the outside one, hands on its grips, arms that stay with the body, legs. Everything is given in body
// space (metres): +x left, +y up, +z forward, as it stands with the bars straight.
import * as THREE from 'three';
import { material, mesh, batch } from './truckbikeparts.js';
import { gripHand, reachArms } from './hands.js';
import { limb } from './cabinkit.js';
import { seatView } from './carcabin.js';

// the rider's live materials (Garage colours) by role, else the fallback
export function riderColours(rider, fallback) {
  const out = {}; for (const [role, hex] of Object.entries(fallback)) out[role] = material(hex);
  rider.traverse(o => { const r = o.material?.userData.cosmeticRole; if (r in out) out[r] = o.material; }); return out;
}
// bars: turns (seatView's `controls`); frame: its content, in body space
export function barGroup(ud) {
  const bars = new THREE.Group(), frame = new THREE.Group(), rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(ud.bars.rotation.x, 0, 0));
  bars.position.copy(ud.bars.position); bars.quaternion.copy(rest); frame.quaternion.copy(rest).invert(); frame.position.copy(ud.bars.position).applyQuaternion(frame.quaternion).negate(); frame.updateMatrix(); bars.add(frame);
  return { bars, frame, rest };
}
// arm: { grip: [x, y, z], axis (toward the thumb, inward), elbow, shoulder } of the left side
export function riderArms(fixed, frame, bars, { grip, axis, elbow, shoulder }, { sleeve, glove, pad, cuff }, thick, size = 1) {
  const arms = [1, -1].map(s => {
    const f = ([x, y, z]) => [s * x, y, z], wrist = gripHand(frame, { at: f(grip), axis: f(axis), elbow: f(elbow), side: s, thick, size, colors: { glove, pad, cuff, sleeve } });
    limb(fixed, sleeve, f(elbow), f(shoulder), .053 * size, .070 * size, 8); mesh(fixed, new THREE.IcosahedronGeometry(.055 * size, 0), sleeve, ...f(elbow));
    return { on: bars, wrist: new THREE.Vector3(...wrist).applyMatrix4(frame.matrix).toArray(), elbow: f(elbow) };
  });
  return reachArms(sleeve, arms, size);
}
// a cable or hose through points
export function hose(g, mat, points, r = .005) { for (let i = 1; i < points.length; i++) limb(g, mat, points[i - 1], points[i], r, r, 5); }

// turn: how far your bars go of the outside ones' turn (full lock would take a hand out of view)
// level: how much of the lean the rider's head takes back (0 = leans with the bike, 1 = always upright)
export function bikeView(ud, { bars, frame, rest, arms, fixed, extra, turn = .62, ...more }) {
  batch(frame);
  const view = seatView({ ud, fixed, controls: bars, column: new THREE.Group(), lock: 0, open: true, ...more, extra(v, env, d, dt) { bars.quaternion.slerpQuaternions(rest, ud.bars.quaternion, turn); arms.update(); extra?.(v, env, d, dt); } });
  view.group.add(bars, arms.group); arms.update(); return Object.assign(view, { level: .36, casts: true });
}
