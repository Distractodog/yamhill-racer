// The detailed look from the seat. The old view of a vehicle (models/*interior.js, *cockpit.js) is built as always, with its
// places, movements and read-outs; on the way every part is made anew by what it is: boxes and outlines get round edges,
// cushions swell, rods and dials are turned, linings are curved, hands, wheel rims, seats and your own body have shapes
// of their own (merge and FORMS). At the end the whole cabin gets its baked shade and the one cheap surface of
// seatpaint.js. What is made of what: seattable.js. A new vehicle needs one row there.
import * as THREE from 'three';
import { Solid, softened, tint, sub, add, dot, cross, len, unit, mix } from './seatkit.js';
import { FINISH, bytes, paintSeat, cabinRoom } from './seatpaint.js';
import { SURFACE, finishBytes } from './vehiclepaint.js';
import { SEATS } from './seattable.js';
import { HAND } from './handmesh.js';

let cab = null;
const code = c => (Math.round(c.r * 4000) * 4096 + Math.round(c.g * 4000)) * 4096 + Math.round(c.b * 4000), SOFT = new Set(['cloth', 'leather', 'suede', 'felt']), white = [1, 1, 1], _m = new THREE.Matrix4();
const isRole = m => !!m.userData.cosmeticRole, ROLE = { jacket: 'cloth', pants: 'cloth', suit: 'cloth', gloves: 'leather', glove: 'leather' };       // live paints keep the surfaces of the outside (vehiclepaint.js)
// what a part of this old material is made of: [surface, colour]
const live = name => finishBytes(SURFACE[name] || SURFACE.paint || SURFACE.plastic);
function stuff(mat) { const role = mat.userData.cosmeticRole; if (role) return [ROLE[role] || 'paint', white]; const c = mat.color, f = cab.table.get(code(c)); return f ? [f[0], f[1] || [c.r, c.g, c.b]] : ['plastic', [c.r, c.g, c.b]]; }
const own = (parent, solid, mat) => { const g = solid.geometry(); g.userData.full = true; const m = new THREE.Mesh(g, mat); parent.add(m); return m; };

// ---- one old part → its new shape in `s`
const _v = new THREE.Vector3();
function part(s, o, name) {
  const g = o.geometry, q = g.parameters || {}, pos = g.attributes.position, soft = SOFT.has(name); s.place(o.matrix);
  if (g.type === 'BoxGeometry') { const { width: w, height: h, depth: d } = q, small = Math.min(w, h, d), big = Math.max(w, h, d);
    if (centred(g)) { if (big < .0165 || small < .0042 && big < .12 || small < .0022) s.box(w, h, d, 0, 0, .3); else if (soft && small > .02) s.box(w, h, d, Math.min(.024, small * .44), 2, .24, Math.min(.010, small * .12)); else s.box(w, h, d, Math.min(big > .2 ? .010 : .005, small * .30), big > .24 && small > .03 ? 2 : 1, .32); return; } }
  if (g.type === 'CylinderGeometry' && q.thetaLength > 6.2) { const n = q.radialSegments, mid = from => { const c = [0, 0, 0]; for (let i = 0; i < n; i++) { c[0] += pos.getX(from + i) / n; c[1] += pos.getY(from + i) / n; c[2] += pos.getZ(from + i) / n; } return c; }, a = mid(q.heightSegments * (n + 1)), b = mid(0), d = sub(b, a), l = len(d), R = Math.max(q.radiusTop, q.radiusBottom), e = Math.min(.004, R * .28, l * .3), r0 = q.radiusBottom, r1 = q.radiusTop;
    if (soft && l > .09 && R > .012) { sleeveOf(s, [a, mix(a, b, .5), b], [r0, (r0 + r1) / 2, r1], { ends: .55, folds: name === 'cloth' ? .05 : .02 }); return; }
    if (l > R * 7) { s.tube([a, b], [r0, r1], { seg: R < .008 ? 7 : R < .02 ? 10 : 12, ends: R < .0095 ? 1 : .22 }); return; }
    s.turned(a, d, [[0, 0], [Math.max(0, r0 - e), 0], [r0 - e * .3, e * .3], [r0, e], [r1, l - e], [Math.max(0, r1 - e * .3), l - e * .3], [Math.max(0, r1 - e), l], [0, l]]); return; }
  if (g.type === 'IcosahedronGeometry') { g.computeBoundingSphere(); const c = g.boundingSphere.center; const R = q.radius * .95; s.ball(c.toArray(), [R, R, R], q.radius > .02 ? 16 : 8); return; }
  if (g.type === 'ExtrudeGeometry') { g.computeBoundingBox(); const { min, max } = g.boundingBox, line = [q.shapes].flat()[0].getPoints(1).map(p => [p.x, p.y]); if (Math.abs(max.x - min.x - q.options.depth) < 1e-4) { s.pulled(line, min.x, max.x, (u, v, x) => [x, v, -u], max.x - min.x < .03 ? .006 : soft || name === 'dash' ? .020 : .012); return; } }
  if (g.type === 'TorusGeometry' && q.arc > 6.2) { const M = q.tubularSegments, N = q.radialSegments, at = j => { const c = [0, 0, 0]; for (let i = 0; i < N; i++) { const k = i * (M + 1) + j; c[0] += pos.getX(k) / N; c[1] += pos.getY(k) / N; c[2] += pos.getZ(k) / N; } return c; }, c = mix(at(0), at(M >> 1), .5), X = sub(at(0), c), Y = sub(at(M >> 2), c), R = len(X); torus(s, c, unit(X), unit(Y), () => R, q.tube, 0, 1, R > .1 ? 72 : 32, 10); return; }
  const P = (g.index ? g.toNonIndexed() : g).attributes.position.array, e = o.matrix.elements, turn = o.matrix.determinant() < 0; s.place(null); const L = s.loose ||= { p: [], who: [] };
  for (let i = 0; i < P.length; i += 9) { for (const k of turn ? [0, 6, 3] : [0, 3, 6]) { const x = P[i + k], y = P[i + k + 1], z = P[i + k + 2]; L.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); } L.who.push([s.colour, s.fin]); }
}
const centred = g => { g.computeBoundingBox(); return g.boundingBox.getCenter(_v).lengthSq() < 1e-10; };
function torus(s, c, X, Y, rim, tube, from, to, N, M, deep = 1) { const Z = cross(X, Y), rows = [], n = Math.max(2, Math.round((to - from) * N)); for (let i = 0; i <= n; i++) { const a = (from + (to - from) * i / n) * Math.PI * 2, h = .02, d = (rim(a + h) - rim(a - h)) / (2 * h * rim(a)), ca = Math.cos(a), sa = Math.sin(a), k = 1 / Math.hypot(1, d), ox = (ca + d * sa) * k, oy = (sa - d * ca) * k, r = rim(a), row = []; for (let j = 0; j <= M; j++) { const b = j % M / M * Math.PI * 2, u = Math.cos(b), v = Math.sin(b), px = ca * r + ox * u * tube, py = sa * r + oy * u * tube; row.push([[0, 1, 2].map(q => c[q] + X[q] * px + Y[q] * py + Z[q] * v * tube * deep), [0, 1, 2].map(q => X[q] * ox * u + Y[q] * oy * u + Z[q] * v / deep)]); } rows.push(row); } return s.grid(rows); }
// a limb in cloth: a soft tube through points whose folds gather at `bends` (0..1 along it)
const fold = (t, w, k) => Math.sin(t * 61 + Math.sin(w * 2 + k) * 1.7 + k) * .5 + Math.sin(t * 37 - Math.sin(w + k * 2) * 2.1) * .5;
function sleeveOf(s, P, R, { ends = 1, folds = .05, bends = [0, 1], seg = 16, step = .036, flat = null } = {}) {
  const way = [0]; for (let i = 1; i < P.length; i++) way.push(way[i - 1] + len(sub(P[i], P[i - 1]))); const L = way.at(-1), n = Math.max(6, Math.min(44, Math.round(L / step))), curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p)), false, 'centripetal'), pts = [], rad = [];
  for (let i = 0; i <= n; i++) { const t = i / n; let j = 1; while (j < way.length - 1 && way[j] < t * L) j++; const k = (t * L - way[j - 1]) / (way[j] - way[j - 1] || 1), e = k * k * (3 - 2 * k); pts.push(curve.getPoint((j - 1 + k) / (P.length - 1)).toArray()); rad.push(R[j - 1] + (R[j] - R[j - 1]) * e); }
  const near = t => bends.reduce((m, b) => Math.max(m, Math.exp(-(((t - b) * L / .085) ** 2))), .22); let u = null; const rows = [];
  for (let i = 0; i <= n; i++) { const d = unit(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)])); u = u ? unit(sub(u, d.map(v => v * dot(u, d)))) : unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d)); const v = cross(d, u), t = i / n; rows.push(Array.from({ length: seg }, (_, j) => { const w = j / seg * Math.PI * 2, r = rad[i] * (1 + folds * 1.3 * near(t) * fold(t * L * 2.6, w, P.length)), o = [0, 1, 2].map(q => u[q] * Math.cos(w) + v[q] * Math.sin(w)); const p = add(pts[i], o, r); return flat ? add(p, flat[0], (flat[1] - 1) * dot(sub(p, pts[i]), flat[0])) : p; })); }
  if (ends) for (const [i, back] of [[0, -1], [n, 1]]) { const c = pts[i], d = unit(sub(pts[i ? n : 1], pts[i ? n - 1 : 0])), base = rows[back < 0 ? 0 : rows.length - 1], more = [.45, .8, .97, .9999].map(w => base.map(p => add(add(c, sub(p, c), Math.sqrt(1 - w * w)), d, back * rad[i] * w * ends))); if (back < 0) rows.unshift(...more.reverse()); else rows.push(...more); }
  return s.skin(rows);
}

// ---- merging: one mesh for everything with a fixed colour, one per live paint
function merge(group) {
  const sets = new Map(), fixed = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
  for (const o of [...group.children]) if (o.isMesh) {
    o.updateMatrix(); const role = isRole(o.material), key = role ? o.material : fixed; let s = sets.get(key); if (!s) sets.set(key, s = new Solid()); const [name, colour] = stuff(o.material), g = o.geometry;
    const ready = g.userData.full || g.attributes.finish; if (role) g.deleteAttribute('finish'); if (g.userData.full) { s.paint(white, role ? live(name) : name).take(g, o.matrix); } else { s.paint(colour, role ? live(name) : name); if (ready) s.take(g, o.matrix); else part(s, o, name); } s.place(null); group.remove(o); g.dispose();
  }
  const moving = group.userData.moves;
  // all plain faces together: a skin runs on where one piece meets the next
  for (const s of sets.values()) if (s.loose) softened(s.loose.p, { crease: cab.spec.crease || 56, cut: .32, most: 3, who: s.loose.who, out: s });
  for (const [mat, s] of sets) if (!s.empty) { const m = new THREE.Mesh(s.geometry(!isRole(mat)), mat); if (isRole(mat)) resting(m.geometry); if (moving) m.userData.moves = true; group.add(m); }
}
const resting = g => { if (!g.attributes.rest) g.setAttribute('rest', new THREE.BufferAttribute(new Int16Array(g.attributes.position.count * 4), 4, true)); };

// ---- parts with a shape of their own. Each gets the arguments of the old function it stands in for.
let hand = null;
function handShape() {
  if (hand) return hand; const raw = (s, T) => new T(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer), p = raw(HAND.p, Int16Array), b = raw(HAND.n, Int8Array), n = p.length / 3, P = new Float32Array(p.length), N = new Float32Array(p.length), C = new Float32Array(p.length);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[i * 3 + k] * HAND.step; N[i * 3 + k] = b[i * 4 + k] / 127; C[i * 3 + k] = b[i * 4 + 3] / 127; } return hand = { P, N, C, I: raw(HAND.i, Uint16Array) };
}
const FINGERS = [[.0305, .0094, 0], [.0106, .0099, .0035], [-.0094, .0094, .0018], [-.0284, .0083, -.0036]];
const FORMS = {
  // a closed car's body says where its windows and its roof are
  room({ at, zs, eye }) { const b = at(eye[2]), t = at((zs.top + zs.roofEnd) / 2); Object.assign(cab.spec.room, { x: b.xB, sill: b.yB, roof: t.yG + .01, over: [t.xG, zs.roofEnd, zs.top] }); return true; },
  // a body from cross sections [z, half width, bottom, top, half width on top]: the same corners cut round, an even curve along it
  hull(sections) {
    const S = sections.map(([z, w, b, t, tw = w]) => [z, w, b, t, tw]), n = S.length, rings = []; for (let i = 0; i < n - 1; i++) for (let k = i ? 1 : 0; k <= 5; k++) { const t = k / 5, [a, b, c, d] = [S[Math.max(0, i - 1)], S[i], S[i + 1], S[Math.min(n - 1, i + 2)]]; rings.push(b.map((v, q) => q ? .5 * (2 * v + (c[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * c[q] - d[q]) * t * t + (3 * v - a[q] - 3 * c[q] + d[q]) * t * t * t) : v + (c[q] - v) * t)); }
    const s = new Solid(); s.skin(rings.map(([z, w, b, t, tw]) => { let p = [[-w, b], [0, b], [w, b], [w + (tw - w) * .45 + .012, b + (t - b) * .55], [tw, t], [0, t + .006], [-tw, t], [-w - (tw - w) * .45 - .012, b + (t - b) * .55]]; for (let j = 0; j < 2; j++) p = p.flatMap((q, i) => { const e = p[(i + 1) % p.length]; return [[q[0] * .78 + e[0] * .22, q[1] * .78 + e[1] * .22], [q[0] * .22 + e[0] * .78, q[1] * .22 + e[1] * .78]]; }); return p.map(([x, y]) => [x, y, z]); }), { caps: true }); return s.geometry(false);
  },
  roof(mesh) { mesh.userData.roof = true; return true; },
  middle(x) { cab.middle = x; return true; },
  teeth: () => .026,      // how far they reach in behind the round arch
  // half outlines [x, y, z] from the middle to the side as an even curve through the same points
  curve(ring) { const P = [[-ring[1][0], ring[1][1], ring[1][2]], ...ring].map(p => new THREE.Vector3(...p)), out = [], n = ring.length - 1; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const t = k / 4, [a, b, c, d] = [P[i], P[i + 1], P[i + 2], P[Math.min(n + 1, i + 3)]]; out.push(['x', 'y', 'z'].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); } out.push(ring[n]); return out; },
  // t: radius of the handle with some air. The skin made for HAND.T opens or closes with it.
  hand(g, m, t) {
    const H = handShape(), o = t - .016, open = t - HAND.T, geo = new THREE.BufferGeometry(), P = H.P.slice(), n = P.length / 3;
    for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2], l = Math.hypot(x, z) || 1, k = Math.min(1, Math.max(0, (-z - .012) / .045)) * (x > 0 ? 1 : 0); P[i * 3] += open * (x / l * (1 - k) + k); P[i * 3 + 2] += open * z / l * (1 - k); const y = P[i * 3 + 1] / .030; if (x < 0) P[i * 3] -= .0022 * Math.min(1.4, y * y) * Math.min(1, -x / .012); }      // (a rim bends away under the outer fingers)
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(H.N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(H.C, 3)); geo.setIndex(new THREE.BufferAttribute(H.I, 1));
    const put = (mat, fill) => { const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); fill(s); return own(g, s, mat); }; put(m.glove, s => s.take(geo)); g.userData.moves = true;
    put(m.pad, s => { for (const [y, r, far] of FINGERS) s.tube([[.0452 + o, y, -.006 + far], [.0483 + o, y, .004 + far], [.0474 + o, y, .013 + far], [.0420 + o, y, .0235 + far]], [[r * .46, .0022], [r * .74, .0046], [r * .72, .0046], [r * .46, .0022]], { wide: [0, 1, 0], seg: 8, ends: .4 });
      s.tube([[.0408 + o, -.0215, -.0520], [.0415 + o, -.0238, -.0570], [.0424 + o, -.0280, -.0645], [.0428 + o, -.0300, -.0690]], [[.0268, .0186], [.0285, .0200], [.0268, .0193], [.0250, .0180]], { wide: [0, 1, 0], seg: 22, ends: .1 }); });
    put(m.cuff, s => s.tube([[.0415 + o, -.0265, -.0610], [.0420 + o, -.0300, -.0680], [.0425 + o, -.0335, -.0760], [.0430 + o, -.0365, -.0830], [.0433 + o, -.0385, -.0875], [.0433 + o, -.0385, -.0880]], [[.0240, .0180], [.0275, .0222], [.0310, .0268], [.0338, .0302], [.0348, .0314], [.0315, .0280]], { wide: [0, 1, 0], seg: 22, ends: .1 }));
    return true;
  },
  // from the wrist (y 0) to the elbow (y 1, or `length`); it is stretched to its real length by the caller
  sleeve(g, mat, length) {
    const s = new Solid(), [name, colour] = stuff(mat), k = length === 1 ? .30 : length, seg = 16, n = 22; s.paint(colour, name); const R = [[-.075, .0120], [-.05, .0200], [-.02, .0252], [.02, .0295], [.10, .0340], [.30, .0385], [.55, .0445], [.80, .0480], [.95, .0470], [1.03, .0450], [1.09, .0380], [1.13, .0240], [1.145, .002]];
    s.skin(Array.from({ length: n + 1 }, (_, i) => { const y = -.075 + 1.22 * i / n; let j = 1; while (j < R.length - 1 && y > R[j][0]) j++; const e = (y - R[j - 1][0]) / (R[j][0] - R[j - 1][0]), r = R[j - 1][1] + (R[j][1] - R[j - 1][1]) * e, near = .28 + .9 * Math.exp(-(((y - .10) / .13) ** 2)) + .9 * Math.exp(-(((y - .86) / .17) ** 2)), hem = Math.exp(-(((y + .03) / .02) ** 2)) * .0012; return Array.from({ length: seg }, (_, q) => { const w = q / seg * Math.PI * 2, d = r + hem + r * .062 * near * fold(y * k * 3.1, w, 1); return [Math.cos(w) * d + Math.sin(Math.max(0, Math.min(1, y)) * Math.PI) * .010, y * length, Math.sin(w) * d]; }); }));
    g.userData.moves = true; return own(g, s, mat);
  },
  // the middle of a steering wheel: a padded centre with a ring, soft spokes from it to the rim, keys on the upper two
  centre(g, { rim, hub: [hx, hy], y = 0, spokes, wide = .017, pad, metal, dark, keys = [] }) {
    const put = (mat, fill) => { const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); fill(s); own(g, s, mat); };
    put(pad, s => { const line = Array.from({ length: 40 }, (_, i) => { const a = i / 20 * Math.PI, c = Math.cos(a), n = Math.sin(a), q = 1 / (Math.abs(c) ** 2.7 + Math.abs(n) ** 2.7) ** (1 / 2.7); return [c * q * hx, n * q * hy]; }); s.skin([[.90, .020], [.99, .012], [1, .002], [.975, -.008], [.90, -.0145], [.74, -.0185], [.45, -.0205], [.20, -.0210], [.001, -.0210]].map(([k, z]) => line.map(([u, v]) => [u * k, y + v * k, z])));
      s.paint(cab.spec.thread || '#8b8f94', 'stitch').stitches([...line, line[0]].map(([u, v]) => [u * .82, y + v * .82, -.0168]), Array.from({ length: 41 }, (_, i) => unit([Math.cos(i / 20 * Math.PI) * .25, Math.sin(i / 20 * Math.PI) * .25, -1])), { step: .0062, long: .004 }); });
    put(metal, s => { s.turned([0, y, -.0195], [0, 0, -1], [[.0150, 0], [.0150, .0026], [.0142, .0034], [.0128, .0034], [.0120, .0024]]);
      for (const a of spokes) { const c = Math.cos(a), n = Math.sin(a), R = rim(a), from = Math.min(hx / (Math.abs(c) || 1e-6), hy / (Math.abs(n) || 1e-6)) * .80; s.tube([0, .30, .65, .90, 1].map(t => { const r = from + (R - from) * t; return [c * r, y * (1 - t) + n * r, .004 + .003 * Math.sin(t * Math.PI)]; }), [[wide * 1.35, .0075], [wide, .0068], [wide * .80, .0060], [wide * .95, .0070], [wide * 1.15, .0085]], { wide: [-n, c, 0], seg: 18, ends: .2 }); } });
    put(dark, s => { s.turned([0, y, -.0195], [0, 0, -1], [[0, .0016], [.0122, .0016]].reverse()); for (const [a, r] of keys) { s.place(new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(r, 0, -.0045))).box(.046, wide * 1.55, .012, .005, 2); s.place(null); } });
    for (const [a, r, mats] of keys) mats.forEach((mat, i) => put(mat, s => { s.place(new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(r + (i - (mats.length - 1) / 2) * .0135, 0, -.0112))).box(.0105, wide * .95, .004, .0016, 1); s.place(null); }));
    return true;
  },
  moved(g, group, frame) { for (const o of [...group.children]) { o.updateMatrix(); const s = new Solid(); s.paint(white).take(o.geometry, new THREE.Matrix4().multiplyMatrices(frame, o.matrix)); own(g, s, o.material); } return true; },
  rim(rim, tube, from, to, mat) {
    const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); torus(s, [0, 0, 0], [1, 0, 0], [0, 1, 0], rim, tube, from, to, 92, 12, 1.12);
    if (name === 'leather') { const P = [], U = [], n = Math.round((to - from) * 160); for (let i = 0; i <= n; i++) { const a = (from + (to - from) * i / n) * Math.PI * 2, b = Math.PI * 1.24, r = rim(a) + Math.cos(b) * tube; P.push([Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * tube * 1.12]); U.push(unit([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)])); } s.paint(cab.spec.thread || '#8b8f94', 'stitch').stitches(P, U); }
    const g = s.geometry(); g.userData.full = true; return g;
  },
  // a bucket seat: cushion and back in one flowing skin each, bolsters, a middle in another cloth, seams, headrest
  seat(g, m, [x, y, z], { w, tall, lean, wings, head, base }) {
    const put = (mat, fill) => { const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); fill(s); own(g, s, mat); }, H = w / 2, U = [-1, -.97, -.90, -.80, -.70, -.61, -.55, -.52, -.35, -.17, 0, .17, .35, .52, .55, .61, .70, .80, .90, .97, 1];
    const bolster = u => { const a = Math.abs(u); return a < .55 ? 0 : Math.sin(Math.min(1, (a - .55) / .32) * Math.PI / 2) * (a > .87 ? Math.sqrt(Math.max(0, 1 - ((a - .87) / .13) ** 2)) : 1); };
    const rib = (u, t, n) => Math.abs(u) < .53 ? -.0035 * Math.exp(-((((t * n % 1 + 1) % 1 - .5) / .10) ** 2)) : 0;
    // height over the plane of a cushion at u (-1..1 across) and t (0 back … 1 front); under it a plain shell
    const cushion = (u, t) => { const end = Math.min(1, Math.min(t, 1 - t) / .10), e = Math.sqrt(Math.max(0, 1 - (1 - end) ** 2)); return [x + u * H * 1.02, y - .055 + e * (.055 + .012 * Math.sin(t * Math.PI) + bolster(u) * .050 + (Math.abs(u) < .55 ? 0 : -.004)) + rib(u, t, 5) - (1 - e) * .03 + (t - .4) * .045 - (Math.abs(u) > .999 ? .05 : 0), z - .01 + t * .50]; };
    const c = Math.cos(lean), n = Math.sin(lean), back = (u, t) => { const end = Math.min(1, Math.min(t + .04, 1 - t) / .10), e = Math.sqrt(Math.max(0, 1 - (1 - end) ** 2)), wide = H * (1 - .20 * Math.max(0, t - .55) / .45), out = -.055 + e * (.055 + .014 * Math.sin(Math.min(1, t * 1.6) * Math.PI) + bolster(u) * (wings + .012) * (1 - .55 * t)) + rib(u, t, 7) - (Math.abs(u) > .999 ? .05 : 0), up = t * tall; return [x + u * wide, y + up * c + out * n - .01, z - up * n + out * c]; };
    const T = Array.from({ length: 15 }, (_, i) => i / 14), sheet = (s, f, us) => s.skin(T.map(t => us.map(u => f(u, t))), { closed: false, out: f === cushion ? [x, y - 1, z] : [x, y + .3, z - 1.5] }), mid = U.slice(6, 15), left = U.slice(0, 7), right = U.slice(14);
    put(m.cloth, s => { for (const f of [cushion, back]) { sheet(s, f, left); sheet(s, f, right); } }); put(m.insert, s => { for (const f of [cushion, back]) sheet(s, f, mid); });
    const thread = new Solid(); thread.paint(cab.spec.thread || '#9a9ea3', 'stitch'); for (const f of [cushion, back]) for (const u of [-.585, .585]) { const P = T.slice(1, -1).map(t => f(u, t)); thread.stitches(P, P.map((_, i) => f === cushion ? [0, 1, 0] : [0, n, c]), { step: .010, long: .0065, r: .0009 }); } own(g, thread, m.dark);
    put(m.dark, s => { const at = (u, up, off) => [x + u, y + up * c + off * n, z - up * n + off * c], shell = Array.from({ length: 9 }, (_, i) => { const t = i / 8, up = t * tall * .985, k = H * (1 - .20 * Math.max(0, t - .55) / .45) * .985; return [[k, -.035], [k * .92, -.085], [k * .55, -.115], [0, -.12], [-k * .55, -.115], [-k * .92, -.085], [-k, -.035]].map(([u, off]) => at(u, up, off)); }); s.skin(shell, { closed: false, out: at(0, tall / 2, .3) });
      s.place(new THREE.Matrix4().makeTranslation(x, y - .095, z + .24)).box(w * .96, .07, .46, .02, 2); if (base) s.place(new THREE.Matrix4().makeTranslation(x, y - .12 - base / 2, z + .23)).box(w * .80, base, .38, .012, 1); s.place(null); if (head) for (const e of [1, -1]) s.tube([at(e * .05, tall - .03, -.05), at(e * .05, tall + .08, -.05)], [.006, .006], { seg: 10 }); });
    if (head) { const tilt = new THREE.Matrix4().makeRotationX(-lean).setPosition(x, y + (tall + .105) * c - .05 * n, z - (tall + .105) * n - .05 * c); put(m.cloth, s => s.place(tilt).box(w * .54, .155, .095, .040, 3, .04, .008)); put(m.insert, s => s.place(tilt.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, .046))).box(w * .32, .095, .020, .009, 2, .04, .004)); }
    return true;
  },
  // your own body below the neck, in one piece per leg, with folds at hip, knee and ankle, laced boots and a harness
  body(g, m, { x, hip, knee, ankle, toe, chest, width }) {
    const put = (mat, fill) => { const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); fill(s); own(g, s, mat); }, P = (s, [d, y, z]) => [x + s * d, y, z], base = [x, hip[1] - .02, hip[2]], top = [x, chest[0], chest[1]];
    put(m.suit, s => { for (const e of [1, -1]) { const h = P(e, hip), k = P(e, knee), a = P(e, ankle); sleeveOf(s, [h, mix(h, k, .5), mix(h, k, .93), mix(k, a, .10), mix(k, a, .55), mix(k, a, .90)], [.090, .074, .064, .062, .057, .052], { bends: [0, .52, 1], folds: .055, seg: 18 }); }
      sleeveOf(s, [base, mix(base, top, .5), add(top, [0, .02, 0])], [width * .84, width * .90, width * .98], { bends: [0, .3], folds: .035, seg: 22, ends: .3, flat: [[0, 0, 1], .66] }); });
    put(m.boot, s => { for (const e of [1, -1]) { const k = P(e, knee), a = P(e, ankle), t = P(e, toe), d = unit(sub(t, a)), up = unit(sub(k, a)); s.tube([mix(a, k, .24), mix(a, k, .10), add(a, up, .01)], [.056, .053, .050], { seg: 18, ends: .3 }); s.tube([add(a, d, -.030), add(a, d, .02), mix(a, t, .5), mix(a, t, .85), add(t, d, .02)], [[.040, .046], [.044, .050], [.046, .040], [.045, .032], [.034, .024]], { seg: 20, wide: [1, 0, 0] }); } });
    put(m.belt, s => { const rel = (d, y, z) => [x + d, y, z], F = [0, 0, 1]; for (const e of [1, -1]) { const line = [[.085, chest[0] - .01, chest[1] + .070], [.088, chest[0] - .06, chest[1] + .128], [.075, mix([chest[0]], [hip[1]], .5)[0], mix([chest[1]], [hip[2]], .5)[0] + .140], [.045, hip[1] + .06, hip[2] + .160]].map(([d, y, z]) => rel(e * d, y, z)); const c = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(...p))).getPoints(14).map(p => p.toArray()); s.tube(c, c.map(() => [.022, .0022]), { wide: [1, 0, 0], seg: 8, ends: .1 }); } s.place(new THREE.Matrix4().makeTranslation(x, hip[1] + .07, hip[2] + .165)).box(.066, .050, .022, .009, 2); s.place(null); });
    return true;
  },
  // a shaped pad strapped over the end of a thigh (z 0 = the knee): thick in the middle, rolled edges, a strap and a flat pocket
  kneepad(g, m, side) {
    const put = (mat, fill) => { const s = new Solid(), [name, colour] = stuff(mat); s.paint(colour, name); fill(s); own(g, s, mat); }, top = .0765, wide = 1.22, line = [[-.129, -.006], [-.127, .009], [-.118, .0125], [-.095, .010], [-.055, .004], [-.022, .002], [-.012, -.003], [-.010, -.014]];
    put(m.suitLight, s => s.grid(line.map(([z, up], j) => Array.from({ length: 21 }, (_, i) => { const u = i / 10 - 1, a = u * wide, edge = Math.max(0, Math.abs(u) - .82) / .18, r = top + up - edge * edge * .016, end = j < 2 ? -1 : j > 5 ? 1 : 0; return [[Math.sin(a) * r, Math.cos(a) * r - .004, z], unit([Math.sin(a) + Math.sign(u) * edge, Math.cos(a), end * .9])]; }))));
    put(m.dark, s => s.grid([-.150, -.148, -.138, -.136].map((z, j) => Array.from({ length: 21 }, (_, i) => { const a = (i / 10 - 1) * 1.5, r = j % 3 ? .0870 : .0790; return [[Math.sin(a) * r, Math.cos(a) * r - .004, z], unit([Math.sin(a), Math.cos(a), j ? j > 2 ? 1 : 0 : -1])]; }))));
    put(m.belt, s => s.place(new THREE.Matrix4().makeTranslation(-side * .014, .0765, -.062)).box(.050, .009, .050, .0035, 2, .2, .002));
    return true;
  },
  // a mesh that never goes through merge()
  lining(o) { const g = o.geometry, c = g.attributes.color, s = new Solid(); s.paint(white, 'felt'); const flat = g.index ? g.toNonIndexed() : g; if (!c) s.take(softened(flat.attributes.position.array)); else { const P = flat.attributes.position.array, F = flat.attributes.color.array, sets = new Map(); for (let i = 0; i < P.length; i += 9) { const k = `${F[i].toFixed(3)},${F[i + 1].toFixed(3)},${F[i + 2].toFixed(3)}`; if (!sets.has(k)) sets.set(k, { c: [F[i], F[i + 1], F[i + 2]], p: [] }); sets.get(k).p.push(...P.subarray(i, i + 9)); } for (const { c, p } of sets.values()) s.paint(c, p.every((v, i) => i % 3 !== 1 || v < .02) ? 'carpet' : 'felt').take(softened(p)); } o.geometry = s.geometry(); g.dispose(); return true; },
  // the sports car's tub belongs to its outside model: the same floor and walls again, with new seats
  tub(fixed, shell, at, m) { const g = shell.geometry.index ? shell.geometry.toNonIndexed() : shell.geometry, P = g.attributes.position.array, C = g.attributes.color.array, tub = new THREE.Color('#33363c'), p = []; for (let i = 0; i < P.length; i += 9) if (Math.abs(C[i] - tub.r) < 1e-3 && Math.abs(C[i + 2] - tub.b) < 1e-3) p.push(...P.subarray(i, i + 9)); const s = new Solid(); s.paint('#2b2d31', 'carpet').take(softened(p)); own(fixed, s, m.dark); for (const e of [1, -1]) FORMS.seat(fixed, { cloth: m.seat, insert: m.insert, dark: m.dark }, [e * at.x, at.y + .062, at.z - .075], { w: .46, tall: .52, lean: .32, wings: .055, head: true, base: 0 }); return true; },
  // figures and marks on dials and screens: strokes with round ends, round discs
  bar(x0, y0, x1, y1, w) { const l = Math.hypot(x1 - x0, y1 - y0); if (l < 1e-6 || w < .0034) return null; const a = Math.atan2(y1 - y0, x1 - x0), r = w / 2, e = Math.min(r, l * .5) * .5, n = w > .004 ? 4 : 2, out = []; for (const [x, y, b] of [[x1, y1, -.5], [x0, y0, .5]]) for (let i = 0; i <= n; i++) { const q = a + (b + i / n) * Math.PI; out.push([x + Math.cos(q) * r + Math.cos(a) * (b < 0 ? e - r : r - e), y + Math.sin(q) * r + Math.sin(a) * (b < 0 ? e - r : r - e)]); } return out; },
  disc(x, y, r) { return Array.from({ length: 56 }, (_, i) => [x + Math.cos(i / 28 * Math.PI) * r, y + Math.sin(i / 28 * Math.PI) * r]); },
  sides(n) { return Math.max(n * 2, 56); },
  // turned rims round the dials of a panel, with two screws each
  dials({ fixed, dials, at }) { const s = new Solid(); s.place(at); for (const { x, y, r: k } of dials) { const r = k / .9; s.paint('#1a1c1f', 'plastic').turned([x, y, .004], [0, 0, -1], [[r * 1.22, 0], [r * 1.22, .010], [r * 1.18, .0135], [r * 1.05, .0145], [r * .97, .0125], [r * .955, .006]], { seg: 32 }); } if (!s.empty) own(fixed, s, new THREE.MeshLambertMaterial()); return true; },
};

// ---- the finished cabin: shade from everything around, and its surface
function shadeAll(group, list) {
  const CELL = .030, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], back = (group.updateMatrixWorld(true), group.matrixWorld.clone().invert());
  const P = list.map(o => { const A = o.geometry.attributes.position.array, m = _m.multiplyMatrices(back, o.matrixWorld).elements.slice(), n = A.length, p = new Float32Array(n); for (let i = 0; i < n; i += 3) { const x = A[i], y = A[i + 1], z = A[i + 2]; p[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; p[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; p[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; } for (let k = 0; k < 3; k++) for (let i = k; i < n; i += 9) { if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; } return [p, m]; });
  // a coarse map of what is filled; hands and arms move and leave no mark
  const Q = 1 / CELL, ox = 2 - lo[0] * Q, oy = 2 - lo[1] * Q, oz = 2 - lo[2] * Q, nx = Math.min(110, Math.ceil((hi[0] - lo[0]) * Q) + 5), ny = Math.min(80, Math.ceil((hi[1] - lo[1]) * Q) + 5), nz = Math.min(130, Math.ceil((hi[2] - lo[2]) * Q) + 5), X = nx - 1, Y = ny - 1, Z = nz - 1; let grid = new Float32Array(nx * ny * nz);
  const mark = (x, y, z) => { const i = x * Q + ox | 0, j = y * Q + oy | 0, k = z * Q + oz | 0; if (i > 0 && j > 0 && k > 0 && i < X && j < Y && k < Z) grid[(i * ny + j) * nz + k] = 1; };
  list.forEach((o, q) => { if (o.userData.moves) return; const p = P[q][0], I = o.geometry.index.array; for (let i = 0; i < p.length; i += 3) mark(p[i], p[i + 1], p[i + 2]); for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)); if (long < CELL * 1.5) continue; const m = Math.min(12, Math.ceil(long * Q)); for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) mark(p[a] + (ux * i + vx * j) / m, p[a + 1] + (uy * i + vy * j) / m, p[a + 2] + (uz * i + vz * j) / m); } });
  for (const step of [1, nz, ny * nz]) { const to = new Float32Array(grid.length); for (let i = step; i < grid.length - step; i++) to[i] = grid[i] * .5 + (grid[i - step] + grid[i + step]) * .25; grid = to; }
  const at = (x, y, z) => { const i = x * Q + ox | 0, j = y * Q + oy | 0, k = z * Q + oz | 0; return i > 0 && j > 0 && k > 0 && i < X && j < Y && k < Z ? grid[(i * ny + j) * nz + k] : 0; }, floor = cab.spec.room.sill - .10, deep = cab.spec.deep ?? .55, R = cab.spec.room, roofed = !R.open, sill = R.sill + .12, half = (R.over || [.6])[0], mx = R.mid || 0, mid = R.over ? (R.over[1] + R.over[2]) / 2 : 0, ahead = R.over ? (R.over[2] - R.over[1]) / 2 : 1;
  list.forEach((o, q) => { const [p, m] = P[q], g = o.geometry, N = g.attributes.normal.array, C = g.attributes.color?.array, F = g.attributes.finish.array, own = o.userData.moves, paint = isRole(o.material);
    for (let i = 0; i < p.length; i += 3) { const px = p[i], py = p[i + 1], pz = p[i + 2]; let shut = 0;
      if (!own) { const a = N[i], b = N[i + 1], c = N[i + 2]; let x = m[0] * a + m[4] * b + m[8] * c, y = m[1] * a + m[5] * b + m[9] * c, z = m[2] * a + m[6] * b + m[10] * c; const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l;
        let ux = y, uy = -x, uz = 0; if (z > .8 || z < -.8) { ux = 0; uy = z; uz = -y; } const ul = .8 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= ul; uy *= ul; uz *= ul; const vx = y * uz - z * uy, vy = z * ux - x * uz, vz = x * uy - y * ux, sx = px + x * .036, sy = py + y * .036, sz = pz + z * .036, near = at(sx, sy, sz) * .35;
        for (let k = 0; k < 5; k++) { const r = k ? .6 : 1, cu = k === 1 ? 1 : k === 2 ? -1 : 0, cv = k === 3 ? 1 : k === 4 ? -1 : 0, dx = x * r + ux * cu + vx * cv, dy = y * r + uy * cu + vy * cv, dz = z * r + uz * cu + vz * cv, h1 = at(sx + dx * .04, sy + dy * .04, sz + dz * .04), h2 = at(sx + dx * .11, sy + dy * .11, sz + dz * .11) * .72; shut += Math.min(1, Math.max(near, h1, h2)); } }
      const low = Math.min(1, Math.max(0, (floor - py) / deep)), open = (1 - .124 * shut) * (1 - .55 * low * low * (3 - 2 * low)); if (C) { const w = roofed && py > sill && !own ? open * (.80 + .55 * Math.min(1, Math.max(Math.abs(px - mx) / half, (pz - mid) / ahead)) ** 3) : open; C[i] *= w; C[i + 1] *= w; C[i + 2] *= w; } if (paint) continue; const f = i / 3 * 4 + 3; F[f] = (F[f] & 240) + Math.round(open * 15); } });
  return P;
}
// near faces first: what they hide is never shaded (shells of distance from the eye, one pass)
function nearFirst(list, P, eye) {
  const M = 48, start = new Uint32Array(M + 1); list.forEach((o, q) => { const p = P[q][0], a = o.geometry.index, I = a.array, n = I.length / 3, shell = new Uint8Array(n); start.fill(0);
    for (let t = 0; t < n; t++) { const i = I[t * 3] * 3, x = p[i] - eye[0], y = p[i + 1] - eye[1], z = p[i + 2] - eye[2], k = Math.min(M - 1, Math.sqrt(x * x + y * y + z * z) * 24 | 0); shell[t] = k; start[k + 1]++; }
    for (let k = 0; k < M; k++) start[k + 1] += start[k]; const J = new I.constructor(I.length); for (let t = 0; t < n; t++) { const to = start[shell[t]]++ * 3; J[to] = I[t * 3]; J[to + 1] = I[t * 3 + 1]; J[to + 2] = I[t * 3 + 2]; } o.geometry.setIndex(new THREE.BufferAttribute(J, 1)); });
}
const OUTSIDE = /^cabin-(hull|nose|trim|glass|streaks|panes|hud)/;
function finish(group, room, eye) {
  const list = [], seen = new Set();
  group.traverse(o => { if (!o.isMesh || !(o.material.isMeshLambertMaterial || isRole(o.material)) || o.material.transparent || OUTSIDE.test(o.name)) return; const g = o.geometry; if (!g.attributes.finish) { const s = new Solid(), [name, colour] = stuff(o.material); s.paint(g.attributes.color ? white : colour, name); s.take(softened((g.index ? g.toNonIndexed() : g).attributes.position.array)); o.geometry = s.geometry(); } if (seen.has(o.geometry)) return; if (isRole(o.material) && o.geometry.attributes.color) { const F = o.geometry.attributes.finish.array, b = live(stuff(o.material)[0]); for (let i = 0; i < F.length; i++) F[i] = b[i & 3]; o.geometry.deleteAttribute('color'); resting(o.geometry); } seen.add(o.geometry); list.push(o); });
  nearFirst(list, shadeAll(group, list), eye); const follow = (r, s, camera) => room.follow(r, camera);
  group.traverse(o => { if (!o.isMesh || !o.geometry.attributes.finish || !o.material.isMeshLambertMaterial || isRole(o.material)) return; if (OUTSIDE.test(o.name)) { o.material.flatShading = false; return; } const m = o.material; if (!m.vertexColors) { m.vertexColors = true; m.color.set('#ffffff'); } paintSeat(m, room, o.name === 'lining' || o.userData.roof ? 0 : 26); o.onBeforeRender = follow; if (!o.renderOrder) o.renderOrder = -40; });      // (-40: nearer than all else, so before the body, the trees at -20 and the land)
}

export function inside(name, build) {
  const row = SEATS[name]; if (!row || cab) return build(); const spec = { ...row, room: { ...row.room } };
  cab = { spec, table: new Map(Object.entries(spec.surfaces).map(([hex, s]) => { const [f, to] = [s].flat(); return [code(new THREE.Color(hex)), [f, to && tint(to)]]; })) };
  try { const out = build(); if (spec.room.mid === 'eye') spec.room.mid = cab.middle || 0; finish(out.group, cabinRoom(out.group, spec.room), out.eye?.isVector3 ? out.eye.toArray() : [0, 0, 0]); return out; } finally { cab = null; }
}
export const seatMerge = group => { if (!cab) return false; merge(group); return true; };
export const seatForm = (what, ...args) => cab && FORMS[what]?.(...args);
