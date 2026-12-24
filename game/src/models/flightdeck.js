// Building kit for a cockpit that is a room: roof, doors and window posts, two seats side by side, control yokes. Used by the jumbo jet, the prop
// plane and the helicopter (airlinercockpit.js, propcockpit.js, helicockpit.js) as `cabin` and `controls` of seat() in jetcockpit.js.
// Metres from the pilot's resting eye: +x left, +y up, +z forward; the aircraft's middle lies at x = -eye[2].
import * as THREE from 'three';
import { batch, box, rod } from './truckbikeparts.js';
import { linings, limb, strips } from './cabinkit.js';
import { createHands } from './hands.js';

const EYE = [0, 0, 0];
const on4 = ([a, b, c, d], [u, v]) => a.map((_, k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v);
const outward = (p, by) => { const l = Math.hypot(...p); return p.map(v => v * (1 + by / l)); };
// pictured in the plane x = middle
export const mirrorAt = middle => pts => pts.map(([x, y, z]) => [2 * middle - x, y, z]);

// The room from flat pieces { q: corners, mat, hole?: the window as [along a→b, along a→d] corners 0..1 (q has four corners), skin: false = no outside }
// → { glass: the panes, skin: what the same pieces look like from outside, for the hull's paint }
export function room({ fixed, group, m }, pieces, { tint = 0x9fc4d6, opacity = .045, depth = .04, lift = .06 } = {}) {
  const skin = [], panes = [], loop = a => [...a, a[0]];
  for (const { q, mat = m.frame, hole, skin: outside = true } of pieces) {
    let faces = [q];
    if (hole) {
      const h = hole.map(uv => on4(q, uv)), mid = h[0].map((_, k) => h.reduce((s, p) => s + p[k], 0) / h.length), out = h.map(p => outward(p.map((v, k) => v + (mid[k] - v) * .012), depth));     // a little smaller: the reveal shows
      faces = strips([loop(q), loop(h)]); panes.push(out); linings(fixed, m.reveal, EYE, strips([loop(h), loop(out)]));
    }
    linings(fixed, mat, EYE, faces); if (outside) for (const f of faces) skin.push(f.map(p => outward(p, lift)));
  }
  const glass = linings(group, new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }), EYE, panes); glass.name = 'cabin-glass';
  return { glass, skin };
}
// The glare shield: lip = its near edge from wall to wall, back = the same number of points at the windscreen's foot
export function shieldTop(fixed, m, lip, back, thick = .022) {
  linings(fixed, m.coaming, [0, 1, .5], strips([lip, back]));
  const low = lip.map(([x, y, z]) => [x, y - thick, z + .006]); linings(fixed, m.lip, EYE, strips([lip, low]));
  linings(fixed, m.black, [0, -1, .6], strips([low, low.map(([x, y, z]) => [x, y - .004, z + .12])]));
}

// A yoke on its shaft with the pilot's hands (on: 1 left, -1 right). hub: its middle; grip: [half distance, height over the hub] of the handles;
// shape(g): the yoke itself round (0, 0, 0); others: hubs of further yokes that move with it; push: metres it moves in and out.
export function buildYoke(group, inside, flood, { hub, grip: [gx, gy], shape, on = [1, -1], elbow, colors, thick = .016, gain = 1.6, push = .16, others = [] }) {
  const g = new THREE.Group(); shape(g); batch(g); const mesh = g.children[0]; mesh.material.dispose(); mesh.material = inside; flood(mesh.geometry, hub);
  const columns = [hub, ...others].map((at, i) => { const c = new THREE.Group(), wheel = i ? mesh.clone() : mesh; c.position.set(...at); c.add(wheel); group.add(c); return { c, wheel, z: at[2] }; });
  const hands = createHands({ rim: a => gx / Math.max(.3, Math.abs(Math.cos(a))), rest: Math.atan2(gy, gx), thick, colors, on, travel: (turn, s) => turn * s, elbows: on.map(s => [s * elbow[0] - hub[0], elbow[1] - hub[1], elbow[2] - hub[2]]) });
  hands.group.traverse(o => { if (o.isMesh) { o.material.dispose(); o.material = inside; flood(o.geometry, hub); } }); columns[0].c.add(hands.group); hands.update(0);
  return { wheel: mesh, hands, turn(turn, nod) { for (const { c, wheel, z } of columns) { wheel.rotation.z = turn * gain; c.position.z = z - nod * push; } hands.update(turn * gain); } };
}
// upper arms, from the elbows to the shoulders: they stay with the body
export function upperArms(fixed, m, elbow, shoulder, on = [1, -1]) { for (const s of on) limb(fixed, m.sleeve, [s * elbow[0], elbow[1], elbow[2]], [s * shoulder[0], shoulder[1], shoulder[2]], .052, .068, 8); }
// the usual yoke: a cross piece with a horn at each end, on a shaft through the panel
export const ramsHorn = (m, { gx, gy, shaft = null, column = 0, r = .0135 }) => g => {
  for (const s of [1, -1]) { rod(g, m.black, [s * .02, 0, 0], [s * gx * .92, -.012, 0], r, 7); rod(g, m.black, [s * gx * .92, -.012, 0], [s * gx, gy - .05, 0], r, 7); rod(g, m.black, [s * gx, gy - .05, 0], [s * gx, gy + .060, 0], r + .0015, 7); box(g, m.red, .012, .010, .012, s * gx, gy + .064, -.004); }
  box(g, m.black, .085, .050, .030, 0, -.004, -.006); box(g, m.metal, .046, .020, .004, 0, .002, -.022); if (shaft) rod(g, m.black, [0, 0, 0], shaft, .014, 7); if (column) { rod(g, m.metal, [0, 0, .03], [0, -column, .10], .024, 7); }
};
