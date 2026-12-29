// The detailed look's geometry for cabins: round and soft shapes as indexed grids (few corners, quick to make). A Solid
// collects them with their light, colour and surface; seats.js turns the old builders' boxes, rods, outlines and linings
// into these. Nothing here knows a vehicle.
import * as THREE from 'three';
import { FINISH, bytes } from './seatpaint.js';

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const tints = new Map(); export const tint = c => { if (Array.isArray(c)) return c; let v = tints.get(c); if (!v) { const q = new THREE.Color(c); tints.set(c, v = [q.r, q.g, q.b]); } return v; };
const PLASTIC = bytes(FINISH.plastic);

export class Solid {
  constructor() { this.n = 0; this.m = 0; this.room(3000, 12000); this.at = null; this.turn = null; this.colour = [1, 1, 1]; this.fin = PLASTIC; }
  room(v, i) { const grow = (old, T, k) => { const a = new T(k); if (old) a.set(old); return a; }; if (v) { this.P = grow(this.P, Float32Array, v * 3); this.N = grow(this.N, Float32Array, v * 3); this.C = grow(this.C, Float32Array, v * 3); this.F = grow(this.F, Uint8Array, v * 4); this.most = v; } if (i) { this.I = grow(this.I, Uint32Array, i); this.mostI = i; } }
  // where the next shapes go (null: as they are)
  place(matrix) { this.at = matrix ? matrix.elements : null; this.turn = matrix ? new THREE.Matrix3().getNormalMatrix(matrix).elements : null; return this; }
  paint(colour, finish = 'plastic') { this.colour = tint(colour); this.fin = Array.isArray(finish) ? finish : bytes(FINISH[finish] || FINISH.plastic); return this; }
  vert(p, n, shade = 1) {
    if (this.n >= this.most) this.room(this.most * 2, 0); const i = this.n++, o = i * 3, { P, N, C, F, colour: c, fin: f, at: e } = this;
    if (e) { P[o] = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]; P[o + 1] = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]; P[o + 2] = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]; const t = this.turn, x = t[0] * n[0] + t[3] * n[1] + t[6] * n[2], y = t[1] * n[0] + t[4] * n[1] + t[7] * n[2], z = t[2] * n[0] + t[5] * n[1] + t[8] * n[2], l = Math.sqrt(x * x + y * y + z * z) || 1; N[o] = x / l; N[o + 1] = y / l; N[o + 2] = z / l; }
    else { P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2]; N[o] = n[0]; N[o + 1] = n[1]; N[o + 2] = n[2]; }
    C[o] = c[0] * shade; C[o + 1] = c[1] * shade; C[o + 2] = c[2] * shade; F[i * 4] = f[0]; F[i * 4 + 1] = f[1]; F[i * 4 + 2] = f[2]; F[i * 4 + 3] = f[3]; return i;
  }
  tri(a, b, c) { if (this.m + 3 > this.mostI) this.room(0, this.mostI * 2); const { P, N, I } = this, A = a * 3, B = b * 3, D = c * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[D] - P[A], vy = P[D + 1] - P[A + 1], vz = P[D + 2] - P[A + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-18) return;
    const turn = x * (N[A] + N[B] + N[D]) + y * (N[A + 1] + N[B + 1] + N[D + 1]) + z * (N[A + 2] + N[B + 2] + N[D + 2]) < 0; I[this.m++] = a; I[this.m++] = turn ? c : b; I[this.m++] = turn ? b : c; }
  // the same with its order as given (a sliver has no light to go by)
  face(a, b, c) { if (this.m + 3 > this.mostI) this.room(0, this.mostI * 2); const { P, I } = this, same = (i, j) => P[i * 3] === P[j * 3] && P[i * 3 + 1] === P[j * 3 + 1] && P[i * 3 + 2] === P[j * 3 + 2]; if (same(a, b) || same(b, c) || same(a, c)) return; I[this.m++] = a; I[this.m++] = b; I[this.m++] = c; }
  // rows of [position, direction of the light, shade?], all as long
  grid(rows) { let last = null; for (const row of rows) { const now = row.map(q => this.vert(q[0], q[1], q[2])); if (last) for (let i = 1; i < now.length; i++) { this.tri(last[i - 1], last[i], now[i]); this.tri(last[i - 1], now[i], now[i - 1]); } last = now; } return this; }
  // a skin over rings of points (closed: the last meets the first), light worked out from the shape; flip where it faces inward
  skin(rings, { closed = true, caps = false, shade = null, out = null } = {}) {
    const m = rings.length, n = rings[0].length, w = i => closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)), N = rings.map((R, j) => R.map((p, i) => unit(cross(sub(R[w(i + 1)], R[w(i - 1)]), sub(rings[Math.min(m - 1, j + 1)][i], rings[Math.max(0, j - 1)][i])))));
    const mid = rings[m >> 1], c = out || mid.reduce((s, p) => add(s, p, 1 / n), [0, 0, 0]); let s = 0; mid.forEach((p, i) => { s += dot(sub(p, c), N[m >> 1][i]); }); if (s < 0) for (const R of N) for (const k of R) { k[0] = -k[0]; k[1] = -k[1]; k[2] = -k[2]; }
    this.grid(rings.map((R, j) => { const r = R.map((p, i) => [p, N[j][i], shade ? shade(j / (m - 1), i / n) : 1]); if (closed) r.push(r[0]); return r; }));
    if (caps) for (const [j, k] of [[0, 1], [m - 1, m - 2]]) { const R = rings[j], q = R.reduce((s, p) => add(s, p, 1 / n), [0, 0, 0]), d = unit(sub(q, rings[k].reduce((s, p) => add(s, p, 1 / n), [0, 0, 0]))), h = this.vert(q, d), ids = R.map(p => this.vert(p, d)); for (let i = 0; i < n; i++) this.tri(h, ids[i], ids[w(i + 1)]); }
    return this;
  }
  // a block with round edges: r = radius, seg = steps round an edge; large faces are cut so that shade can lie on them; puff: its faces swell like a cushion's
  box(w, h, d, r = .004, seg = 1, cut = .11, puff = 0) {
    const H = [w / 2, h / 2, d / 2], R = Math.min(r, H[0] * .96, H[1] * .96, H[2] * .96), flat = R < 6e-4; if (flat) seg = 0;
    const line = half => { const k = half - R, a = []; if (flat) { a.push([-half, 0], [half, 0]); return a; } for (let i = 0; i <= seg; i++) a.push([-k, -Math.tan((1 - i / seg) * Math.PI / 4)]); const n = Math.min(12, Math.floor(k * 2 / cut)); for (let i = 1; i <= n; i++) a.push([-k + 2 * k * i / (n + 1), 0]); for (let i = 0; i <= seg; i++) a.push([k, Math.tan(i / seg * Math.PI / 4)]); return a; }, L = H.map(line);
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of [-1, 1]) this.grid(L[b].map(([u, x]) => L[c].map(([v, y]) => { const n = [0, 0, 0], p = [0, 0, 0]; n[a] = s; n[b] = x; n[c] = y; const l = len(n); n[0] /= l; n[1] /= l; n[2] /= l; p[a] = s * (H[a] - (flat ? 0 : R)); p[b] = u; p[c] = v; const q = flat ? p : add(p, n, R); if (puff) { const U = q[b] / H[b], V = q[c] / H[c], k = Math.min(puff, H[b] * .3, H[c] * .3), e = Math.max(0, 1 - U * U), f = Math.max(0, 1 - V * V); q[a] += s * k * e * f; n[b] += 2 * k * U * f / H[b]; n[c] += 2 * k * V * e / H[c]; return [q, unit(n)]; } return [q, n]; }))); } return this;
  }
  // round body along a line of points: radii per point (or [radius along `wide`, across]); ends: round caps
  tube(points, radii, { seg = 14, wide = null, ends = true, shade = null } = {}) {
    const n = points.length, dir = i => unit(sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)])); let u = null; const rows = [];
    const at = (p, d, r, lean = 0, q = 1) => { const [a, b] = Array.isArray(r) ? r : [r, r], v = cross(d, u), k = Math.sqrt(Math.max(0, 1 - lean * lean)); return Array.from({ length: seg + 1 }, (_, i) => { const w = i % seg / seg * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), o = unit([0, 1, 2].map(j => (u[j] * c / a + v[j] * s / b) * k * Math.min(a, b) + d[j] * lean)); return [[0, 1, 2].map(j => p[j] + (u[j] * c * a + v[j] * s * b) * q), o, 1]; }); };
    for (let i = 0; i < n; i++) { const d = dir(i); if (!u) u = wide ? unit(sub(wide, d.map(v => v * dot(wide, d)))) : unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d)); else u = unit(sub(u, d.map(v => v * dot(u, d)))); const r = radii.length ? radii[i] : radii, m = Array.isArray(r) ? Math.min(...r) : r;
      if (ends && i === 0) for (const w of [1, .85, .5]) rows.push(at(add(points[0], d, -m * Math.sin(w * Math.PI / 2) * (ends === true ? 1 : ends)), d, r, -Math.sin(w * Math.PI / 2), Math.max(.001, Math.cos(w * Math.PI / 2))));
      const row = at(points[i], d, r); if (shade) row.forEach(q => { q[2] = shade(i / (n - 1)); }); rows.push(row);
      if (ends && i === n - 1) for (const w of [.5, .85, 1]) rows.push(at(add(points[i], d, m * Math.sin(w * Math.PI / 2) * (ends === true ? 1 : ends)), d, r, Math.sin(w * Math.PI / 2), Math.max(.001, Math.cos(w * Math.PI / 2)))); }
    return this.grid(rows);
  }
  // a turned part: profile [[radius, along], …] round the line a → along its direction d; edges sharper than `hard` stay
  turned(a, d, profile, { seg = 0, hard = .72, shade = null } = {}) {
    d = unit(d); const u = unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d)), v = cross(d, u), R = Math.max(...profile.map(p => p[0])), n = seg || (R < .006 ? 8 : R < .014 ? 10 : R < .03 ? 16 : R < .07 ? 26 : 40), face = profile.slice(1).map(([r, x], i) => { const dr = r - profile[i][0], dx = x - profile[i][1], l = Math.hypot(dr, dx) || 1; return [dx / l, -dr / l]; });
    const way = (i, k) => { const f = face[k], g = face[k === i ? i - 1 : i]; if (!g || f[0] * g[0] + f[1] * g[1] < hard) return f; const l = Math.hypot(f[0] + g[0], f[1] + g[1]) || 1; return [(f[0] + g[0]) / l, (f[1] + g[1]) / l]; };
    const ring = (i, w) => Array.from({ length: n + 1 }, (_, j) => { const q = j % n / n * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), [r, x] = profile[i], o = [0, 1, 2].map(k => u[k] * c + v[k] * s); return [[0, 1, 2].map(k => a[k] + d[k] * x + o[k] * r), [0, 1, 2].map(k => o[k] * w[0] + d[k] * w[1]), shade ? shade(i) : 1]; });
    for (let k = 0; k < face.length; k++) this.grid([ring(k, way(k, k)), ring(k + 1, way(k + 1, k))]); return this;
  }
  ball(c, [a, b, d], seg = 18) { const rows = seg >> 1; return this.grid(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: seg + 1 }, (_, j) => { const u = i / rows * Math.PI, w = j % seg / seg * Math.PI * 2, n = [Math.sin(u) * Math.cos(w), Math.cos(u), Math.sin(u) * Math.sin(w)]; return [[c[0] + n[0] * a, c[1] + n[1] * b, c[2] + n[2] * d], unit([n[0] / a, n[1] / b, n[2] / d])]; }))); }
  // an outline [[u, v], …] pulled along `x` from x0 to x1, its corners round; to(u, v, x) → point
  pulled(outline, x0, x1, to, r = .014, cut = .12) {
    let area = 0; outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length]; area += p[0] * q[1] - q[0] * p[1]; }); const O = (area < 0 ? [...outline].reverse() : outline).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; }), n = O.length, line = [];
    for (let i = 0; i < n; i++) { const a = O[(i + n - 1) % n], b = O[i], c = O[(i + 1) % n], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), d1 = [(b[0] - a[0]) / la, (b[1] - a[1]) / la], d2 = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc], turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]), t = Math.tan(Math.abs(turn) / 2);
      const cutBack = Math.min(r * t, la * .46, lc * .46), steps = Math.max(1, Math.min(5, Math.ceil(Math.abs(turn) / .4))); if (Math.abs(turn) < .02) { line.push([b, [d2[1], -d2[0]]]); continue; }
      const p = [b[0] - d1[0] * cutBack, b[1] - d1[1] * cutBack], q = [b[0] + d2[0] * cutBack, b[1] + d2[1] * cutBack], A = Math.atan2(-d1[0], d1[1]); for (let k = 0; k <= steps; k++) { const s = k / steps, w = A + turn * s; line.push([[(1 - s) ** 2 * p[0] + 2 * s * (1 - s) * b[0] + s * s * q[0], (1 - s) ** 2 * p[1] + 2 * s * (1 - s) * b[1] + s * s * q[1]], [Math.cos(w), Math.sin(w)]]); } }
    const e = Math.min(r * .5, (x1 - x0) * .3, .010), X = [x0 + e]; const m = Math.max(1, Math.min(18, Math.ceil((x1 - x0 - 2 * e) / cut))); for (let i = 1; i <= m; i++) X.push(x0 + e + (x1 - x0 - 2 * e) * i / m);
    const O3 = to(0, 0, 0), dir = v => sub(v, O3), nor = (u, v, x) => unit(dir(to(u, v, x))), L = [...line, line[0]], row = (x, back, side) => L.map(([p, w]) => [to(p[0] - w[0] * back, p[1] - w[1] * back, x), nor(w[0], w[1], side)]);
    this.grid([row(x0, e, -1), row(x0 + e * .3, e * .3, -1), ...X.map(x => row(x, 0, 0)), row(x1 - e * .3, e * .3, 1), row(x1, e, 1)]);
    const flat = line.map(([p, w]) => new THREE.Vector2(p[0] - w[0] * e, p[1] - w[1] * e)), faces = THREE.ShapeUtils.triangulateShape(flat, []); for (const [x, s] of [[x0, -1], [x1, 1]]) { const ids = flat.map(p => this.vert(to(p.x, p.y, x), nor(0, 0, s))); for (const [a, b, c] of faces) this.tri(ids[a], ids[b], ids[c]); } return this;
  }
  // a row of stitches along a line (points with the way up): short round threads, `step` apart
  stitches(points, ups, { step = .0075, long = .0048, r = .00062 } = {}) {
    let left = 0; for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], d = sub(b, a), l = len(d); if (l < 1e-6) continue; const t = d.map(v => v / l), up = ups[i - 1]; let x = left; for (; x + long < l; x += step) { const p = add(add(a, t, x), up, r * .2), q = add(p, t, long), v = unit(cross(t, up)), m = add(mix(p, q, .5), up, r * 1.4), A = this.vert(p, up), B = this.vert(q, up), c = this.vert(add(m, v, r * 1.1), unit(add(up, v, .9))), e = this.vert(add(m, v, -r * 1.1), unit(add(up, v, -.9))); this.tri(A, c, e); this.tri(B, c, e); } left = x - l; if (left < 0) left = 0; } return this;
  }
  // triangles of a finished shape (positions, light, maybe index), moved by a matrix
  take(g, matrix = null) { const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, f = g.attributes.finish, base = this.n, own = this.colour, fin = this.fin, was = this.at, wasTurn = this.turn; if (matrix) this.place(matrix); const N = matrix ? this.turn : null, flip = matrix && matrix.determinant() < 0;
    if (this.n + p.count > this.most) this.room(Math.max(this.most * 2, this.n + p.count), 0); for (let i = 0; i < p.count; i++) { if (c) this.colour = [own[0] * c.getX(i), own[1] * c.getY(i), own[2] * c.getZ(i)]; if (f) { const a = f.array; this.fin = [a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]]; } const id = this.vert([p.getX(i), p.getY(i), p.getZ(i)], [0, 1, 0]); let x = n.getX(i), y = n.getY(i), z = n.getZ(i); if (N) { const X = N[0] * x + N[3] * y + N[6] * z, Y = N[1] * x + N[4] * y + N[7] * z, Z = N[2] * x + N[5] * y + N[8] * z, l = Math.hypot(X, Y, Z) || 1; x = X / l; y = Y / l; z = Z / l; } const o = id * 3; this.N[o] = x; this.N[o + 1] = y; this.N[o + 2] = z; }
    const ix = g.index, count = ix ? ix.count : p.count; while (this.m + count > this.mostI) this.room(0, this.mostI * 2); for (let i = 0; i < count; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) this.I[this.m++] = base + (ix ? ix.getX(i + k) : i + k); this.at = was; this.turn = wasTurn; this.colour = own; this.fin = fin; return this; }
  get empty() { return !this.m; }
  geometry(coloured = true) { const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3)); if (coloured) g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, n * 3), 3)); g.setAttribute('finish', new THREE.BufferAttribute(this.F.slice(0, n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(this.I.subarray(0, this.m)) : this.I.slice(0, this.m), 1)); return g; }
}
// flat triangles whose neighbours meet at less than `crease` degrees become one curved, finely cut skin; edges stay where they are
export function softened(P, { crease = 50, cut = .17, most = 4, who = null, out = new Solid() } = {}) {
  const Q = 4000, ids = new Map(), V = [], T = [], id = o => { const k = `${Math.round(P[o] * Q)},${Math.round(P[o + 1] * Q)},${Math.round(P[o + 2] * Q)}`; let i = ids.get(k); if (i === undefined) { ids.set(k, i = V.length); V.push([P[o], P[o + 1], P[o + 2]]); } return i; };
  for (let i = 0; i < P.length; i += 9) { const t = [id(i), id(i + 3), id(i + 6)]; if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; const n = cross(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]])); if (len(n) < 1e-9) continue; T.push({ t, n: unit(n), area: len(n), who: who?.[i / 9] }); }
  const use = V.map(() => []), edge = new Map(); T.forEach((f, i) => f.t.forEach((v, k) => { use[v].push(i); const w = f.t[(k + 1) % 3], key = v < w ? v * 1e5 + w : w * 1e5 + v; (edge.get(key) || edge.set(key, []).get(key)).push(i); })); const soft = Math.cos(crease * Math.PI / 180);
  const light = (v, f) => { let s = [0, 0, 0]; for (const i of use[v]) if (dot(T[i].n, f.n) > soft) s = add(s, T[i].n, T[i].area); return unit(s); };
  // an edge is cut and bent once, for both faces beside it: no cracks between them
  const lines = new Map(), three = [0, 1, 2], line = (v, w) => {
    const key = v < w ? v * 1e5 + w : w * 1e5 + v; let L = lines.get(key); if (L) return L; const a = V[Math.min(v, w)], b = V[Math.max(v, w)], two = edge.get(key), f = T[two[0]], g = T[two[1]], c = g ? dot(f.n, g.n) : 0, on = two.length === 2 && c > soft && c > .2, m = Math.max(1, Math.min(most, Math.ceil(len(sub(b, a)) / cut)));
    const pull = (a, b, i) => { if (!on) return three.map(q => (2 * a[q] + b[q]) / 3); const n = unit(add(light(i, f), light(i, g))), w = dot(sub(b, a), n) * .8; return three.map(q => (2 * a[q] + b[q] - w * n[q]) / 3); }, c1 = pull(a, b, Math.min(v, w)), c2 = pull(b, a, Math.max(v, w));
    L = { m, c1, c2, at: Array.from({ length: m + 1 }, (_, i) => { const t = i / m, u = 1 - t; return i === 0 ? a : i === m ? b : three.map(q => a[q] * u * u * u + b[q] * t * t * t + 3 * (c1[q] * u * u * t + c2[q] * u * t * t)); }) }; lines.set(key, L); return L; };
  for (const f of T) { if (who) [out.colour, out.fin] = f.who; const [a, b, c] = f.t, p = f.t.map(v => V[v]), m = f.t.map(v => light(v, f)), L = [line(a, b), line(b, c), line(c, a)], turn = [a > b, b > c, c > a], n = Math.max(L[0].m, L[1].m, L[2].m);
    const e = L.flatMap((l, k) => turn[k] ? [l.c2, l.c1] : [l.c1, l.c2]), mid = three.map(q => e.reduce((s, v) => s + v[q], 0) / 4 - (p[0][q] + p[1][q] + p[2][q]) / 6), at = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { let W = [(n - i - j) / n, i / n, j / n], P = null; const k = j === 0 ? 0 : i + j === n ? 1 : i === 0 ? 2 : -1;      // on an edge: one of its own points
      if (k >= 0) { const l = L[k], to = (k + 1) % 3, t = turn[k] ? W[k] : W[to], i = Math.round(t * l.m), s = i / l.m; P = l.at[i]; W = [0, 0, 0]; W[k] = turn[k] ? s : 1 - s; W[to] = 1 - W[k]; }
      const [u, v, w] = W; at.push(out.vert(P || three.map(q => p[0][q] * u * u * u + p[1][q] * v * v * v + p[2][q] * w * w * w + 3 * (e[0][q] * u * u * v + e[1][q] * u * v * v + e[2][q] * v * v * w + e[3][q] * v * w * w + e[4][q] * w * w * u + e[5][q] * w * u * u) + 6 * mid[q] * u * v * w), unit(three.map(q => m[0][q] * u + m[1][q] * v + m[2][q] * w)))); }
    const I = (i, j) => at[i * (n + 1) - i * (i - 1) / 2 + j]; for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { out.face(I(i, j), I(i + 1, j), I(i, j + 1)); if (i + j < n - 1) out.face(I(i + 1, j), I(i + 1, j + 1), I(i, j + 1)); } }
  return who ? out : out.geometry(false);
}
