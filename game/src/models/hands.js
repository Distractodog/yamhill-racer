// The driver's gloved hands and forearms on a steering wheel, for first-person views. Built in the wheel column's space:
// the wheel lies in x/y (x to the driver's left, y up), the driver is at -z. For any wheel:
//   const hands = createHands({ rim: rimOn(wheelMesh, WHEEL), ...armsAt(WHEEL, driverX, elbow, shoulder), colors });
//   column.add(hands.group); … hands.update(wheelTurn, dt) every frame. (carcabin.js seatView does the last two.)
import * as THREE from 'three';
import { material, mesh, batch } from './truckbikeparts.js';
import { limb } from './cabinkit.js';
import { seatForm } from './vehiclelook.js';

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
// ---- how a hand holds a wheel. Angles in radians. For either hand its place on the rim is counted from its own side: 0 = level
// with the hub, + = up the rim, more than a quarter turn = past the top. `hold` is the place on the WHEEL it is closed round.
const HI = 2.15, LO = -1.25, smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// The two hands of one driver: each travels with the rim it holds. When an arm has gone as far as it likes and the wheel is not
// being flicked, that hand lets go, moves back along the rim and closes again, while the other one holds. One at a time; a
// quick flick keeps both closed, and a rim that is pulled further than an arm reaches slides through the fingers.
// step(turn, dt) → true if something moved; each side: { p: its place now, open 0..1, lift 0..1 }
export function createGrip({ rest = [.27, .27], free = () => true, sides = [1, -1] } = {}) {
  const list = sides.map((s, i) => ({ s, home: rest[i] ?? rest[0], hold: rest[i] ?? rest[0], p: rest[i] ?? rest[0], open: 0, lift: 0, air: false, to: 0, from: 0, t: 0, long: .3 })); let last = NaN, calm = 1, pause = 0, idle = false;
  const spot = (h, want) => { for (let d = 0; d < .5; d += .04) for (const e of [d, -d]) if (free(h.s > 0 ? want + e : Math.PI - want - e)) return want + e; return want; };
  function place(h, u, way) {                                                          // where on the wheel it closes next; way: is the rim going up (+) or down (-) at this hand
    const at = h.home + u; if (at > -.8 && at < 1.25) return h.home;
    let want = at > 0 ? way > 1 ? 0 : .72 : way < -1 ? .30 : -.35; const o = list.find(q => q !== h); if (o) want = Math.min(want, Math.PI - .75 - o.p);      // (not on top of the other hand)
    return spot(h, want - u);
  }
  return { list, step(turn, dt) {
    const first = !(Math.abs(turn - last) < 99), way = first || !dt ? 0 : (turn - last) / dt; if (turn === last && idle) return false; last = turn;
    calm = Math.abs(way) < 2 ? Math.min(1, calm + dt) : 0; pause -= dt; let busy = false, next = null, most = 0;
    for (const h of list) {
      const u = h.s * turn; h.open = h.lift = 0;
      if (h.air) {
        h.t += dt / h.long; let at = h.to + u; const e = smooth(.12, .86, h.t);
        if (h.t < .6 && (at > HI - .3 || at < LO + .3)) { const to = place(h, u, h.s * way); h.from += (at - to - u) * e / (1 - e); h.to = to; at = to + u; }
        at = Math.max(LO + .02, Math.min(HI - .02, at)); h.to = at - u;      // the wheel has gone on meanwhile
        { const go = h.from + (at - h.from) * e, most = 22 * dt; h.p = Math.max(h.p - most, Math.min(h.p + most, go)); } h.open = smooth(0, .26, h.t) * (1 - smooth(.74, 1, h.t)); h.lift = smooth(.06, .34, h.t) * (1 - smooth(.64, .94, h.t));
        if (h.t >= 1 && Math.abs(h.p - at) < .03) { h.air = false; h.hold = h.to; h.p = at; h.open = h.lift = 0; pause = .05; }
        busy = true;
      } else {
        h.p = h.hold + u; if (h.p > HI || h.p < LO) { h.p = h.p > HI ? HI : LO; h.hold = h.p - u; h.open = .16; }
      }
    }
    for (const h of list) if (!h.air) {
      const u = h.s * turn, away = Math.abs(h.hold - h.home) > .04, near = h.home + u > -.7 && h.home + u < 1.2, need = h.p > 2.08 || h.p < -.82 ? 4 : (calm > .09 || away && near) && (h.p > 1.32 || h.p < -.75 && near) ? 3 : calm > .12 && away && Math.abs(u) < .35 ? 1 : 0;
      if (need > most) { most = need; next = h; }
    }
    if (next && !busy && pause <= 0) {
      const u = next.s * turn; next.to = place(next, u, next.s * way); next.from = next.p + Math.max(-9, Math.min(9, next.s * way)) * .025;
      if (Math.abs(next.hold - next.to) > .04) { next.air = busy = true; next.t = 0; next.long = .24 + .10 * Math.min(1.6, Math.abs(next.p - next.to - u)); } else { next.hold = next.to; next.p = next.to + u; }
    }
    idle = !busy && !next && calm > .3; return true;
  } };
}
// A wheel's rim as it is modelled: how far its middle is from the hub, how thick it is and where a hand fits between the
// spokes, all by the angle on the wheel. mesh: the wheel in its own plane (x to the driver's left, y up); a, b, n, tube: about its size.
export function rimOn(mesh, { a, b = a, n = 2, tube }) {
  const N = 120, W = 2 * Math.PI / N, P = mesh.geometry.attributes.position, I = mesh.geometry.index?.array, count = I ? I.length : P.count, cut = Array.from({ length: N }, () => []), least = Math.min(a, b) - 3 * tube;
  const x = new Float32Array(P.count), r = new Float32Array(P.count), t = new Float32Array(P.count); for (let i = 0; i < P.count; i++) { x[i] = P.getZ(i); r[i] = Math.hypot(P.getX(i), P.getY(i)); t[i] = Math.atan2(P.getY(i), P.getX(i)) / W; }
  for (let i = 0; i < count; i += 3) for (let k = 0; k < 3; k++) {                                                // where the skin's edges cross each angle
    let u = I ? I[i + k] : i + k, v = I ? I[i + (k + 1) % 3] : i + (k + 1) % 3; if (r[u] < least || r[v] < least) continue; let from = t[u], to = t[v]; if (to - from > N / 2) from += N; else if (from - to > N / 2) to += N; if (to === from) continue;
    for (let j = Math.ceil(Math.min(from, to)); j <= Math.max(from, to); j++) { const f = (j - from) / (to - from); cut[(j % N + N) % N].push([r[u] + (r[v] - r[u]) * f, x[u] + (x[v] - x[u]) * f]); }
  }
  const rows = cut.map(c => {
    if (!c.length) return null; c.sort((p, q) => q[0] - p[0]); const out = c[0][0], end = out - 2.7 * tube; let low = out, z0 = 9, z1 = -9, whole = false;
    for (const [d, z] of c) { if (low - d > .008) { whole = true; break; } if (d < end) break; low = d; z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { out, h: (out - low) / 2, d: (z1 - z0) / 2, z: (z0 + z1) / 2, whole };
  });
  const good = rows.filter(q => q?.whole), mid = k => good.map(q => q[k]).sort((p, q) => p - q)[good.length >> 1], line = rimOf({ a, b, n });
  if (good.length < N / 4) return { r: line, z: () => 0, h: tube, d: tube, free: () => true };
  const h = mid('h'), d = mid('d'), z = mid('z'), fine = rows.map(q => q?.whole && q.h < h * 1.3), R = rows.map((q, i) => q ? q.out - (fine[i] ? q.h : h) : line(i * W)), Z = rows.map((q, i) => fine[i] ? q.z : NaN);
  for (let k = 0; k < N && Z.some(Number.isNaN); k++) Z.forEach((v, i) => { if (Number.isNaN(v)) { const [p, q] = [Z[(i + N - 1) % N], Z[(i + 1) % N]]; Z[i] = Number.isNaN(p) ? q : Number.isNaN(q) ? p : (p + q) / 2; } });
  const even = A => A.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += A[(i + k + N) % N]; return s / 7; }), RR = even(R), ZZ = even(Z), at = A => v => { v = (v / W % N + N) % N; const i = Math.floor(v), f = v - i; return A[i % N] * (1 - f) + A[(i + 1) % N] * f; };
  const wide = Math.ceil(.034 / a / W); return { r: at(RR), z: at(ZZ), h, d, free: v => { const m = Math.round(v / W); for (let k = -wide; k <= wide; k++) if (!fine[((m + k) % N + N) % N]) return false; return true; } };
}
// A steering wheel's rim in its own plane as a plain line: a superellipse a × b with exponent n
export const rimOf = ({ a, b = a, n = 2 }) => t => 1 / ((Math.abs(Math.cos(t)) / a) ** n + (Math.abs(Math.sin(t)) / b) ** n) ** (1 / n);
// Elbows and shoulders for createHands, from the cabin's own space. wheel: { at, tilt } of its column; x: the driver's middle;
// elbow, shoulder: [half distance from x, y, z] with the wheel straight
export function armsAt({ at, tilt }, x, elbow, shoulder) {
  const c = Math.cos(tilt), n = Math.sin(tilt), into = (s, [d, y, z]) => [x + s * d - at[0], (y - at[1]) * c + (z - at[2]) * n, (z - at[2]) * c - (y - at[1]) * n];
  return { elbows: [1, -1].map(s => into(s, elbow)), shoulders: [1, -1].map(s => into(s, shoulder)) };
}
// The skin of a closed hand laid round this rim: h, d = half its width and depth, bow = 1 / its radius
function fitted(g, t, h, d, bow) {
  for (const o of g.children) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), l = Math.hypot(x, z) || 1, near = 1 - smooth(.042, .085, l); a.setXYZ(i, x + (h - t) * x / l - Math.min(y * y, .0036) * .5 * bow * near, y, z + (d - t) * z / l); } a.needsUpdate = true; o.geometry.computeBoundingSphere(); }
}
// The same skin with its fingers stretched and the thumb off the rim, made when a hand lets go for the first time
function stretched(g, t) {
  const from = 38 * DEG, R = t + .0093, less = .42, back = 40 * DEG, nx = Math.cos(from), nz = Math.sin(from);
  return g.children.map(o => {
    const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, P = p.array.slice(), N = n.array.slice();
    for (let i = 0; i < p.count; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let a = Math.atan2(z, x); const tip = y > .0435 ? 0 : y > .021 ? 221 : 241; if (a < (tip - 360) * DEG) a += 2 * Math.PI; const l = Math.hypot(x, z);
      if (a > from && a < tip * DEG && l < .056) {                                                    // a finger: its bend opens to a wider one, and all of it turns up at the knuckle
        const turn = (a - from) * less, wide = R / less, q = from + turn, px = -(wide - R) * nx + (wide + l - R) * Math.cos(q), pz = -(wide - R) * nz + (wide + l - R) * Math.sin(q), k = -back * smooth(from, from + .35, a), c = Math.cos(k), e = Math.sin(k), ox = R * nx, oz = R * nz;
        P[i * 3] = ox + (px - ox) * c - (pz - oz) * e; P[i * 3 + 2] = oz + (px - ox) * e + (pz - oz) * c; const w = q - a + k, wc = Math.cos(w), wn = Math.sin(w), u = N[i * 3], v = N[i * 3 + 2]; N[i * 3] = u * wc - v * wn; N[i * 3 + 2] = u * wn + v * wc;
      } else if (z < -.014 && x < .034 && y > -.022) { const k = smooth(-.018, .045, y); P[i * 3] += .006 * k; P[i * 3 + 2] -= .024 * k; }
    }
    return { p, n, P, N, P0: p.array.slice(), N0: n.array.slice() };
  });
}
const blend = (skin, k) => { for (const { p, n, P, N, P0, N0 } of skin) { const a = p.array, b = n.array; for (let i = 0; i < a.length; i++) { a[i] = P0[i] + (P[i] - P0[i]) * k; b[i] = N0[i] + (N[i] - N0[i]) * k; } p.needsUpdate = n.needsUpdate = true; } };
const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const stretch = (o, from, to, thick) => { o.position.copy(from); _u.subVectors(to, from); const l = _u.length(); o.scale.set(thick, l, thick); o.quaternion.setFromUnitVectors(UP, _u.divideScalar(l)); };
// One arm in its sleeve, from a shoulder that stays to a wrist that moves: forearm and upper arm keep their lengths and the
// elbow bends between them. elbow: where it is while the wrist is where the first reach() has it. Without a shoulder the elbow stays.
export function joint(group, sleeve, { elbow, shoulder = null, size = 1 }) {
  const base = new THREE.Vector3(...elbow), S = shoulder && new THREE.Vector3(...shoulder), l1 = S ? S.distanceTo(base) : 0, E = base.clone(), arm = new THREE.Group(), f = new THREE.Group(), upper = S && new THREE.Group(); let l2 = 0;
  arm.add(f); sleeveShape(f, sleeve); batch(f); group.add(arm);
  if (S) { const b = new THREE.Group(); upper.add(b); b.userData.moves = true; limb(b, sleeve, [0, 0, 0], [0, l1, 0], .050, .064, 8); mesh(b, new THREE.IcosahedronGeometry(.053, 0), sleeve); batch(b); group.add(upper); }
  // out: [aside, up] metres the elbow is held away from the body; back: how far the wheel this arm hangs on has come toward you
  const api = { arm, upper, base, elbow: E, get length() { return l2; },
    bend(W, out = 0, side = 1, back = 0) {
      if (!S) { E.copy(base).z += back; return; } _s.copy(S).z += back; if (!l2) l2 = W.distanceTo(base);
      _u.subVectors(W, _s); const D = _u.length(), k = Math.max(1, D / (.995 * (l1 + l2)), Math.abs(l1 - l2) * 1.01 / D), a = l1 * k, b = l2 * k; _u.divideScalar(D);
      const along = (a * a - b * b + D * D) / (2 * D); _v.set(side * .08, .18, 0).multiplyScalar(out).add(base).sub(S).addScaledVector(_u, -_v.dot(_u)).normalize(); E.copy(_s).addScaledVector(_u, along).addScaledVector(_v, Math.sqrt(Math.max(0, a * a - along * along)));
    },
    show(W, back = 0) { stretch(arm, W, E, size); if (S) { _s.copy(S).z += back; stretch(upper, E, _s, size); upper.scale.y /= l1; } },
    reach(W) { api.bend(W); api.show(W); },
  };
  return api;
}
// The hands and arms of a driver at a wheel, in the column's space. The caller adds `group` to the column (which does not turn)
// and calls update(turn, dt) every frame with the wheel's rotation.z (steering left is negative).
//   rim: rimOn(mesh, …), or a function angle of the wheel → distance of the rim's middle from the hub, with `thick`
//   elbows, shoulders: from armsAt(). Without shoulders the elbows stay where they are
//   grips: the hands never let go (a race car's or an aircraft's wheel with handles); rest: how far above the hub they hold
//   roll: how far a hand may turn round the rim for its wrist's sake [out, in]; on: which hands hold it (1 left, -1 right)
export function createHands({ rim, elbows, shoulders = null, rest = null, thick = .016, grips = false, roll = [.45, 1.15], colors = {}, on = [1, -1] }) {
  const group = new THREE.Group(); group.name = 'driver-hands';
  const glove = material(colors.glove || '#c3c8ce'), pad = material(colors.pad || '#8c2f29'), sleeve = material(colors.sleeve || '#465a72'), cuff = material(colors.cuff || '#3d74ad');
  const own = typeof rim === 'function' ? { r: rim, z: () => 0, h: thick, d: thick, free: () => true } : rim, h = own.h + .0008, d = own.d + .0008, t = (h + d) / 2;
  // where they rest: a little above the hub, clear of the spokes
  const at = on.map(s => { if (rest !== null) return rest; for (let p = .24; p < .62; p += .02) if (own.free(s > 0 ? p : Math.PI - p)) return p; return .27; });
  const grip = grips ? null : createGrip({ rest: at, free: own.free, sides: on });
  const sides = on.map((s, i) => {
    const hand = new THREE.Group(), g = new THREE.Group(); hand.add(g); shapeHand(g, { glove, pad, cuff, sleeve }, t); batch(g);
    const a = s > 0 ? at[i] : Math.PI - at[i], r = own.r(a), k = .2; fitted(g, t, h, d, Math.min(9, Math.max(0, 2 * (r - (own.r(a + k) + own.r(a - k)) / 2 * Math.cos(k)) / (r * Math.sin(k)) ** 2)));
    hand.scale.x = s; group.add(hand);
    const J = joint(group, sleeve, { elbow: elbows[i], shoulder: shoulders?.[i] }); return { s, hand, g, skin: null, shown: 0, wrist: new THREE.Vector3(), joint: J, arm: J.arm, elbow: J.elbow };
  });
  function pose(side, turn, p, open, lift, back) {
    const { s, hand, wrist, joint: J } = side, a = s > 0 ? p : Math.PI - p, w = a - turn, r = own.r(w), lean = Math.atan((own.r(w + .16) - own.r(w - .16)) / (.32 * r)), z = (s > 0 ? a : a - Math.PI) - lean;      // square to the rim where it is not round
    J.elbow.copy(J.base).z += back;
    for (let pass = 0; pass < 2; pass++) {                                                              // the hand turns round the rim until its wrist points at the elbow
      hand.position.set(Math.cos(a) * r, Math.sin(a) * r, own.z(w)); hand.quaternion.setFromAxisAngle(_v.set(0, 0, 1), z);
      _e.subVectors(J.elbow, hand.position).applyQuaternion(_q.copy(hand.quaternion).conjugate()); _e.x *= s; const far = Math.hypot(_e.x, _e.z), want = Math.atan2(-_e.x, -_e.z) + Math.asin(Math.min(1, WRIST[0] / far)), f = want > 0 ? roll[1] * Math.tanh(want / roll[1]) : roll[0] * Math.tanh(want / roll[0]);
      hand.quaternion.multiply(_q.setFromAxisAngle(UP, s * f)); if (lift) hand.position.add(_w.set(s * .036, 0, -.034).multiplyScalar(lift).applyQuaternion(hand.quaternion));
      wrist.set(s * (WRIST[0] + h - .016), WRIST[1], WRIST[2]).applyQuaternion(hand.quaternion).add(hand.position);
      J.bend(wrist, smooth(.1, -1.1, p), s, back);
    }
    J.show(wrist, back);
    if (open !== side.shown) { side.skin ||= stretched(side.g, t); blend(side.skin, side.shown = open); }
  }
  let was = NaN, pulled = 0; const api = {
    group, sides, grip,
    // back: metres the whole wheel has come toward the driver (a yoke that is pulled)
    update(turn, dt = 0, back = 0) {
      if (grip ? !grip.step(turn, dt) : turn === was && back === pulled) return; was = turn; pulled = back;
      for (let i = 0; i < sides.length; i++) if (grip) { const q = grip.list[i]; pose(sides[i], turn, q.p, q.open, q.lift, back); } else pose(sides[i], turn, at[i] + sides[i].s * turn, 0, 0, back);
    },
  };
  api.update(0, 0); return api;
}
// One hand closed round a handle (a stick, a throttle, a handlebar); adds plain meshes to `g` and returns its wrist, for joint()
// or reachArms(). size: 1 = a driving glove, more = a bulky one (`thick` stays the handle's own); axis: along the handle toward
// the thumb; side: 1 the left hand, -1 the right one; elbow: where the arm comes from, in g's space. colours: hex or a material (the rider's own).
export function gripHand(g, { at, axis, elbow, side, thick, colors, size = 1 }) {
  thick /= size;
  const m = {}; for (const k of ['glove', 'pad', 'cuff', 'sleeve']) m[k] = colors[k].isMaterial ? colors[k] : material(colors[k]);
  const O = new THREE.Vector3(...at), y = new THREE.Vector3(...axis).normalize(), z = O.clone().sub(new THREE.Vector3(...elbow)); z.addScaledVector(y, -z.dot(y)).normalize();
  const x = y.clone().cross(z).multiplyScalar(side), frame = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(size, size, size)).setPosition(O), own = new THREE.Group(); shapeHand(own, m, thick);
  if (!seatForm('moved', g, own, frame)) for (const part of [...own.children]) {
    part.updateMatrix(); const geo = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry).applyMatrix4(part.matrix).applyMatrix4(frame), p = geo.attributes.position;
    if (side < 0) for (let i = 0; i < p.count; i += 3) { const b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)]; p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, ...b); }   // mirrored: turn the faces back out
    geo.computeVertexNormals(); mesh(g, geo, part.material);
  }
  return new THREE.Vector3(WRIST[0] + thick - .016, WRIST[1], WRIST[2]).applyMatrix4(frame).toArray();
}
// Arms between hands on moving handles (handlebars, levers) and a body that stays. arms: [{ on: the moving group, a child of
// the view, wrist: in its space, elbow and shoulder: in the view's space }]
export function reachArms(sleeve, arms, size = 1) {
  const group = new THREE.Group(), at = new THREE.Vector3(); group.name = 'arms';
  const list = arms.map(({ on, wrist, elbow, shoulder }) => ({ on, wrist: new THREE.Vector3(...wrist), arm: joint(group, sleeve, { elbow, shoulder, size }) }));
  const update = () => { for (let i = 0; i < list.length; i++) { const { on, wrist, arm } = list[i]; on.updateMatrix(); arm.reach(at.copy(wrist).applyMatrix4(on.matrix)); } };
  return { group, update };
}
