// The driver's gloved hands and forearms on a steering wheel, for first-person views. Built in the wheel column's space:
// the wheel lies in x/y (x to the driver's left, y up), the driver is at -z. They follow the rim without crossing: the
// hand that pulls down goes with the wheel as far as `down`, the other lets the rim slide through after `up`.
import * as THREE from 'three';
import { material, mesh, box, batch } from './truckbikeparts.js';
import { limb } from './cabinkit.js';

// how far (radians) a hand moves for a wheel turned by `turn`; s = 1 the left hand, -1 the right one; + = up the rim
export function handTravel(turn, s, { up = .14, down = .95 } = {}) {
  const t = turn * s, ease = (v, max) => max * (1 - Math.exp(-v / max));       // left turn (turn < 0): the left hand goes down
  return t > 0 ? ease(t, up) : -ease(-t, down);
}
const UP = new THREE.Vector3(0, 1, 0), WRIST = [.052, -.056, -.056];
function shapeHand(g, { glove, pad, cuff }, t) {
  // hand: +x outward from the hub, y along the rim. Palm outside the rim, fingers over the far side, thumb on top
  const palm = mesh(g, new THREE.CylinderGeometry(.034, .029, .082, 6), glove, .030, -.004, -.012); palm.scale.set(.62, 1, 1.05);
  box(g, pad, .010, .046, .034, .052, .004, -.014);                             // knuckle guard
  for (let f = 0; f < 4; f++) {
    const y = .032 - f * .0205, w = .0175;
    box(g, glove, .034, w, .017, .016, y, t + .010); box(g, glove, .017, w, .030, -t - .009, y, t - .004); box(g, glove, .014, w * .92, .018, -t - .006, y, -t * .8);
  }
  const thumb = box(g, glove, .046, .020, .020, .004, .036, -t - .012); thumb.rotation.z = -.55;
  const tip = box(g, glove, .026, .017, .017, -.020, .052, -t - .008); tip.rotation.z = -.95;
  const wrist = mesh(g, new THREE.CylinderGeometry(.027, .031, .05, 7), cuff, .046, -.040, -.040); wrist.quaternion.setFromUnitVectors(UP, new THREE.Vector3(-.35, .72, .6).normalize());
}
// rim(angle) → distance of the rim's middle from the hub at that angle of the WHEEL; elbows: [left, right] in column space
export function createHands({ rim, elbows, rest = .16, thick = .016, colors = {} }) {
  const group = new THREE.Group(); group.name = 'driver-hands';
  const glove = material(colors.glove || '#c3c8ce'), pad = material(colors.pad || '#8c2f29'), sleeve = material(colors.sleeve || '#465a72'), cuff = material(colors.cuff || '#3d74ad');
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), t = thick;
  const sides = [1, -1].map((s, i) => {
    const hand = new THREE.Group(), g = new THREE.Group(); hand.add(g); shapeHand(g, { glove, pad, cuff }, t);
    batch(g); hand.scale.x = s; group.add(hand);
    // forearm: one long along +y from the wrist, stretched to the elbow
    const arm = new THREE.Group(), a = new THREE.Group(); arm.add(a);
    mesh(a, new THREE.CylinderGeometry(.047, .031, 1, 8), sleeve, 0, .5, 0); batch(a); group.add(arm);
    return { s, hand, arm, elbow: new THREE.Vector3(...elbows[i]) };
  });
  return {
    group, sides,
    // turn: the wheel's rotation.z (steering left is negative)
    update(turn) {
      for (let i = 0; i < 2; i++) {
        const { s, hand, arm, elbow } = sides[i], travel = handTravel(turn, s), a = (s > 0 ? 0 : Math.PI) + s * (rest + travel);
        const r = rim(a - turn);
        hand.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); hand.rotation.z = s > 0 ? a : a - Math.PI;
        const c = Math.cos(hand.rotation.z), n = Math.sin(hand.rotation.z), wx = s * .052, wy = -.056;
        from.set(hand.position.x + wx * c - wy * n, hand.position.y + wx * n + wy * c, -.056);
        arm.position.copy(from); dir.copy(elbow).sub(from); const l = dir.length(); arm.scale.set(1, l, 1); arm.quaternion.setFromUnitVectors(Y, dir.divideScalar(l));
      }
    },
  };
}
// One hand closed round a fixed handle (a stick, a throttle), with its forearm and upper arm; adds plain meshes to `g`.
// axis: along the handle toward the thumb; side: 1 the left hand, -1 the right one; elbow and shoulder in g's space.
export function gripHand(g, { at, axis, elbow, shoulder, side, thick, colors }) {
  const m = {}; for (const k of ['glove', 'pad', 'cuff', 'sleeve']) m[k] = material(colors[k]);
  const O = new THREE.Vector3(...at), y = new THREE.Vector3(...axis).normalize(), z = O.clone().sub(new THREE.Vector3(...elbow)); z.addScaledVector(y, -z.dot(y)).normalize();
  const x = y.clone().cross(z).multiplyScalar(side), frame = new THREE.Matrix4().makeBasis(x, y, z).setPosition(O), own = new THREE.Group(); shapeHand(own, m, thick);
  for (const part of [...own.children]) {
    part.updateMatrix(); const geo = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry).applyMatrix4(part.matrix).applyMatrix4(frame), p = geo.attributes.position;
    if (side < 0) for (let i = 0; i < p.count; i += 3) { const b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)]; p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, ...b); }   // mirrored: turn the faces back out
    geo.computeVertexNormals(); mesh(g, geo, part.material);
  }
  const wrist = new THREE.Vector3(...WRIST).applyMatrix4(frame).toArray();
  limb(g, m.sleeve, wrist, elbow, .034, .050, 8); limb(g, m.sleeve, elbow, shoulder, .052, .066, 8); mesh(g, new THREE.IcosahedronGeometry(.053, 0), m.sleeve, ...elbow);
}
