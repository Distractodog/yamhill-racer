// The driver's gloved hands and forearms on a steering wheel, for first-person views. Built in the wheel column's space:
// the wheel lies in x/y (x to the driver's left, y up), the driver is at -z. They follow the rim without crossing: the
// hand that pulls down goes with the wheel as far as `down`, the other lets the rim slide through after `up`.
import * as THREE from 'three';
import { material, mesh, batch } from './truckbikeparts.js';
import { limb } from './cabinkit.js';
import { seatForm } from './vehiclelook.js';

// how far (radians) a hand moves for a wheel turned by `turn`; s = 1 the left hand, -1 the right one; + = up the rim
export function handTravel(turn, s, { up = .14, down = .95 } = {}) {
  const t = turn * s, ease = (v, max) => max * (1 - Math.exp(-v / max));       // left turn (turn < 0): the left hand goes down
  return t > 0 ? ease(t, up) : -ease(-t, down);
}
// ---- shapes. Hand frame: the origin on the handle's middle line, +y along the handle toward the thumb, +x outward (the back of
// the hand), +z the far side; the wrist comes in from -z, the driver's side.
const WRIST = [.043, -.036, -.082], DEG = Math.PI / 180, HEX = [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * 60 * DEG), Math.sin(i * 60 * DEG)]);
const SLAB = [[1, .35], [.70, 1], [-.70, 1], [-1, .35], [-1, -.45], [-.66, -1], [.66, -1], [1, -.45]];
// A bent, tapering tube through points; sizes: [half width along `wide`, half thickness] or one radius, per point. Ends closed.
function tube(g, mat, points, sizes, wide = [0, 1, 0], profile = HEX) {
  const P = points.map(p => new THREE.Vector3(...p)), W = new THREE.Vector3(...wide), out = [], n = profile.length, dir = P.slice(1).map((p, i) => p.clone().sub(P[i]).normalize());
  const rings = P.map((p, i) => {
    const before = dir[Math.max(i - 1, 0)], after = dir[Math.min(i, dir.length - 1)], t = before.clone().add(after).normalize(), b = W.clone().addScaledVector(t, -W.dot(t)).normalize(), c = t.clone().cross(b);
    const [w, h] = [].concat(sizes[i], sizes[i]), full = 1 / Math.max(t.dot(after), .7);           // a bend keeps its thickness
    return profile.map(([x, y]) => p.clone().addScaledVector(b, x * w).addScaledVector(c, y * h * full));
  });
  const face = (...v) => { for (const q of v) out.push(q.x, q.y, q.z); };
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, A = rings[i - 1], B = rings[i]; face(A[j], A[k], B[k]); face(A[j], B[k], B[j]); }
  const first = rings[0], last = rings[rings.length - 1]; for (let j = 1; j < n - 1; j++) { face(first[0], first[j + 1], first[j]); face(last[0], last[j], last[j + 1]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); geo.computeVertexNormals(); return mesh(g, geo, mat);
}
// index … little finger: place along the handle, radius, how far round the handle the tip reaches (degrees), knuckle's reach forward
const FINGERS = [[.0300, .0092, 186, 0], [.0104, .0096, 204, .0035], [-.0092, .0090, 197, .0015], [-.0276, .0078, 176, -.004]];
function shapeHand(g, { glove, pad, cuff, sleeve }, t) {
  if (seatForm('hand', g, { glove, pad, cuff, sleeve }, t)) return;
  const o = t - .016;                                                           // a thicker handle opens the hand
  // palm: narrow at the wrist, widest and thinnest at the knuckles; its hollow lies on the handle
  tube(g, glove, [[.042 + o, -.029, -.066], [.040 + o, -.018, -.046], [.0375 + o, -.004, -.020], [.0365 + o, .001, .008], [.030 + o, .001, .026]],
    [[.0215, .0155], [.030, .0185], [.0375, .0165], [.0395, .0125], [.036, .008]], [0, 1, 0], SLAB);
  for (const [y, r, reach, far] of FINGERS) {
    const at = (deg, d, dy) => [Math.cos(deg * DEG) * d, y + dy, Math.sin(deg * DEG) * d], c = (t + r) / Math.cos(32.5 * DEG) + .0003, k = [.0345 + o, y, .025 + far];
    tube(g, glove, [k, at(84, c + .001 + far * .5, -.0005), at(148, c, -.0015), at(reach - 7, (t + r) * 1.05, -.002), at(reach + 6, (t + r) * 1.05, -.002)], [r * 1.06, r * 1.02, r * .96, r * .84, r * .48]);
    tube(g, pad, [[.0455 + o, y, -.004 + far], [.0465 + o, y, .008 + far], [.0425 + o, y, .021 + far]], [[r * .62, .003], [r * .86, .0052], [r * .66, .003]]);            // knuckle
  }
  // thumb: its thick base grows out of the palm's heel, then two joints lie along the near side of the handle
  tube(g, glove, [[.040 + o, -.026, -.046], [.0225 + o, .000, -.041 - o], [.0085, .028, -.0325 - o], [-.0065, .0490, -.0300 - o], [-.0130, .0585, -.0285 - o]], [.0145, .0150, .0112, .0098, .0052], [1, .3, 0]);
  tube(g, pad, [[.0415 + o, -.0235, -.0565], [.0425 + o, -.0285, -.0655]], [[.0262, .0188], [.0240, .0175]], [0, 1, 0], SLAB);                                         // strap round the wrist
  tube(g, cuff, [[.0415 + o, -.0275, -.063], [.0425 + o, -.0335, -.076], [.0432 + o, -.0385, -.087]], [[.0235, .0175], [.0275, .0225], [.0310, .0270]], [0, 1, 0], SLAB); // flared cuff
  mesh(g, new THREE.IcosahedronGeometry(.0275, 0), sleeve, WRIST[0] + o, WRIST[1], WRIST[2]);                                                                          // closes the joint at any bend
}
// Sleeve from the wrist (y 0) to the elbow (y 1): a hem, folds pushed up behind it, the forearm's swell, folds before the elbow; it bows a little
const SLEEVE = [[-.02, .0295], [.035, .0325], [.065, .0300], [.115, .0355], [.150, .0325], [.40, .0415], [.60, .0465], [.70, .0440], [.77, .0510], [.83, .0465], [.91, .0530], [1.03, .0490]];
const sleeveShape = (g, mat, length = 1) => seatForm('sleeve', g, mat, length) || tube(g, mat, SLEEVE.map(([y]) => [Math.sin(Math.max(y, 0) * Math.PI) * .010, y * length, 0]), SLEEVE.map(([, r]) => r), [0, 0, 1], EIGHT);
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [Math.cos(i * 45 * DEG), Math.sin(i * 45 * DEG)]);
// grips: the hands stay where they hold the wheel (a race car's) instead of letting it slide through.
// rim(angle) → distance of the rim's middle from the hub at that angle of the WHEEL; elbows: [left, right] in column space
// travel: how a hand follows the turn (a yoke's hands stay on their grips); on: which hands hold it (1 left, -1 right)
export function createHands({ rim, elbows, rest = .27, thick = .016, grips = false, colors = {}, travel = grips ? (turn, s) => turn * s : handTravel, on = [1, -1] }) {
  const group = new THREE.Group(); group.name = 'driver-hands';
  const glove = material(colors.glove || '#c3c8ce'), pad = material(colors.pad || '#8c2f29'), sleeve = material(colors.sleeve || '#465a72'), cuff = material(colors.cuff || '#3d74ad');
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), t = thick + .0015;      // + room for the rim's curve
  const sides = on.map((s, i) => {
    const hand = new THREE.Group(), g = new THREE.Group(); hand.add(g); shapeHand(g, { glove, pad, cuff, sleeve }, t);
    batch(g); hand.scale.x = s; group.add(hand);
    // forearm: one long along +y from the wrist, stretched to the elbow
    const arm = new THREE.Group(), a = new THREE.Group(); arm.add(a);
    sleeveShape(a, sleeve); batch(a); group.add(arm);
    return { s, hand, arm, elbow: new THREE.Vector3(...elbows[i]) };
  });
  return {
    group, sides,
    // turn: the wheel's rotation.z (steering left is negative)
    update(turn) {
      for (let i = 0; i < sides.length; i++) {
        const { s, hand, arm, elbow } = sides[i], a = (s > 0 ? 0 : Math.PI) + s * (rest + travel(turn, s));
        const r = rim(a - turn), lean = Math.atan((rim(a - turn + .16) - rim(a - turn - .16)) / (.32 * r));       // square to the rim where it is not round
        hand.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); hand.rotation.z = (s > 0 ? a : a - Math.PI) - lean;
        const c = Math.cos(hand.rotation.z), n = Math.sin(hand.rotation.z), wx = s * (WRIST[0] + t - .016), wy = WRIST[1];
        from.set(hand.position.x + wx * c - wy * n, hand.position.y + wx * n + wy * c, WRIST[2]);
        arm.position.copy(from); dir.copy(elbow).sub(from); const l = dir.length(); arm.scale.set(1, l, 1); arm.quaternion.setFromUnitVectors(Y, dir.divideScalar(l));
      }
    },
  };
}
// One hand closed round a fixed handle (a stick, a throttle), with its forearm and upper arm; adds plain meshes to `g`.
// size: 1 = a driving glove, more = a bulky one (`thick` stays the handle's own); axis: along the handle toward the thumb; side: 1 the left hand, -1 the right one; elbow and shoulder in g's space.
// Without a shoulder: the hand alone, for a handle that moves; returns its wrist for reachArms(). colours: hex or a material (the rider's own).
export function gripHand(g, { at, axis, elbow, shoulder, side, thick, colors, size = 1 }) {
  thick /= size;
  const m = {}; for (const k of ['glove', 'pad', 'cuff', 'sleeve']) m[k] = colors[k].isMaterial ? colors[k] : material(colors[k]);
  const O = new THREE.Vector3(...at), y = new THREE.Vector3(...axis).normalize(), z = O.clone().sub(new THREE.Vector3(...elbow)); z.addScaledVector(y, -z.dot(y)).normalize();
  const x = y.clone().cross(z).multiplyScalar(side), frame = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(size, size, size)).setPosition(O), own = new THREE.Group(); shapeHand(own, m, thick);
  if (!seatForm('moved', g, own, frame)) for (const part of [...own.children]) {
    part.updateMatrix(); const geo = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry).applyMatrix4(part.matrix).applyMatrix4(frame), p = geo.attributes.position;
    if (side < 0) for (let i = 0; i < p.count; i += 3) { const b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)]; p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, ...b); }   // mirrored: turn the faces back out
    geo.computeVertexNormals(); mesh(g, geo, part.material);
  }
  const wrist = new THREE.Vector3(WRIST[0] + thick - .016, WRIST[1], WRIST[2]).applyMatrix4(frame), way = new THREE.Vector3(...elbow).sub(wrist), length = way.length();
  if (!shoulder) return wrist.toArray();
  const arm = sleeveShape(g, m.sleeve, length); arm.position.copy(wrist); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.divideScalar(length)); arm.scale.set(size, 1, size);
  limb(g, m.sleeve, elbow, shoulder, .052 * size, .066 * size, 8); mesh(g, new THREE.IcosahedronGeometry(.053 * size, 0), m.sleeve, ...elbow);
}
// Forearms between hands on moving handles (handlebars, levers) and elbows that stay with the body. arms: [{ on: the moving
// group, a child of the view, wrist: in its space, elbow: in the view's space }]
export function reachArms(sleeve, arms, size = 1) {
  const group = new THREE.Group(), geo = sleeveShape(group, sleeve).geometry, way = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); group.clear(); group.name = 'forearms';
  const list = arms.map(({ on, wrist, elbow }) => ({ on, wrist: new THREE.Vector3(...wrist), elbow: new THREE.Vector3(...elbow), arm: mesh(group, geo, sleeve) }));
  return { group, update() {
    for (let i = 0; i < list.length; i++) {
      const { on, wrist, elbow, arm } = list[i]; on.updateMatrix(); arm.position.copy(wrist).applyMatrix4(on.matrix);
      const l = way.copy(elbow).sub(arm.position).length(); arm.scale.set(size, l, size); arm.quaternion.setFromUnitVectors(Y, way.divideScalar(l));
    }
  } };
}
