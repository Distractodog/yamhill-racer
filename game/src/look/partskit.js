// Building new small parts for the detailed look: brakes, spokes, lamps, handles, chains, limbs. A Parts collects
// triangles with their light, colour and surface (vehiclepaint.js SURFACE); everything in it becomes one geometry.
//   const k = new Parts(); k.tube([0,0,0], [0,1,0], .02, '#fff', 'steel'); mesh.geometry = k.geometry();
// A colour may be a hex string or null (a paint role: material.color alone decides).
import * as THREE from 'three';
import { tube, refine } from './bodykit.js';
import { SURFACE, finishBytes, geometryOf } from './vehiclepaint.js';

const known = new Map(), lin = hex => { let v = known.get(hex); if (!v) { const c = new THREE.Color(hex); known.set(hex, v = [c.r, c.g, c.b]); } return v; };
export const linear = lin;
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export class Parts {
  // base: colours are stored as a share of this one (the tyre's own colour is multiplied by the Garage)
  constructor(base = null) { this.count = 0; this.room(600); this.base = base && lin(base); this.at = null; this.coloured = false; this.hasUv = false; }
  room(count) { const grown = (old, T, k) => { const a = new T(count * k); if (old) a.set(old); return a; }; this.P = grown(this.P, Float32Array, 3); this.N = grown(this.N, Float32Array, 3); this.C = grown(this.C, Float32Array, 3); this.F = grown(this.F, Uint8Array, 4); this.U = grown(this.U, Float32Array, 2); this.most = count; }
  get p() { return this.P.subarray(0, this.count * 3); } get n() { return this.N.subarray(0, this.count * 3); } get c() { return this.C.subarray(0, this.count * 3); } get f() { return this.F.subarray(0, this.count * 4); } get uv() { return this.U.subarray(0, this.count * 2); }
  // everything put in while fn runs is moved by the matrix (three.js Matrix4)
  moved(matrix, fn) { const was = this.at, m = was ? was.clone().multiply(matrix) : matrix; this.at = m; fn(this); this.at = was; return this; }
  mirrored(fn) { for (const s of [1, -1]) fn(s); return this; }
  paint(color, surface) { this.colour = color ? lin(color) : [1, 1, 1]; if (color) this.coloured = true; if (this.base && color) this.colour = this.colour.map((v, i) => v / this.base[i]); this.finish = finishBytes(Array.isArray(surface) ? surface : SURFACE[surface] || SURFACE.plastic); return this; }
  put(a, b, c, na, nb, nc, uv = null) {
    if (this.at) { const e = this.at.elements, P = v => [e[0] * v[0] + e[4] * v[1] + e[8] * v[2] + e[12], e[1] * v[0] + e[5] * v[1] + e[9] * v[2] + e[13], e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14]], D = v => unit([e[0] * v[0] + e[4] * v[1] + e[8] * v[2], e[1] * v[0] + e[5] * v[1] + e[9] * v[2], e[2] * v[0] + e[6] * v[1] + e[10] * v[2]]); a = P(a); b = P(b); c = P(c); na = D(na); nb = D(nb); nc = D(nc); }
    { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-18) return; if (x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]) < 0) { [b, c, nb, nc] = [c, b, nc, nb]; if (uv) uv = [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]; } }
    if (this.count + 3 > this.most) this.room(this.most * 2); const { P, N, C, F, U, colour, finish } = this; let i = this.count; this.count += 3; if (uv) this.hasUv = true;
    for (let k = 0; k < 3; k++, i++) { const v = k ? k > 1 ? c : b : a, m = k ? k > 1 ? nc : nb : na, o = i * 3; P[o] = v[0]; P[o + 1] = v[1]; P[o + 2] = v[2]; N[o] = m[0]; N[o + 1] = m[1]; N[o + 2] = m[2]; C[o] = colour[0]; C[o + 1] = colour[1]; C[o + 2] = colour[2]; F.set(finish, i * 4); U[i * 2] = uv ? uv[k * 2] : 0; U[i * 2 + 1] = uv ? uv[k * 2 + 1] : .005; }
  }
  tube(a, b, r, color, surface, more = {}) { this.paint(color, surface); tube((...v) => this.put(...v), a, b, r, more.r2 ?? r, more); return this; }
  // a line of tubes with round joints: hoses, bars, pipes
  pipe(points, r, color, surface, { smooth = 0, seg } = {}) {
    let line = points; for (let k = 0; k < smooth; k++) line = line.flatMap((p, i) => i === 0 || i === line.length - 1 ? [p] : [[0, 1, 2].map(q => p[q] + (line[i - 1][q] - p[q]) * .25), [0, 1, 2].map(q => p[q] + (line[i + 1][q] - p[q]) * .25)]);
    const radius = Array.isArray(r) ? i => { const x = i / (line.length - 1) * (r.length - 1), k = Math.min(r.length - 2, Math.floor(x)); return r[k] + (r[k + 1] - r[k]) * (x - k); } : () => r; this.paint(color, surface); const n = seg || (radius(0) < .015 ? 8 : 14); let up = null, last = null;
    line.forEach((p, i) => { const d = unit(sub(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)])); if (!up) up = unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d)); up = unit(sub(up, d.map(v => v * (up[0] * d[0] + up[1] * d[1] + up[2] * d[2])))); const side = cross(d, up), R = radius(i);
      const ring = Array.from({ length: n + 1 }, (_, j) => { const w = j % n / n * Math.PI * 2, o = [0, 1, 2].map(q => up[q] * Math.cos(w) + side[q] * Math.sin(w)); return [[0, 1, 2].map(q => p[q] + o[q] * R), o]; });
      if (last) this.strip(last, ring); if (i === 0 || i === line.length - 1) { const o = d.map(v => i ? v : -v); for (let j = 0; j < n; j++) this.put(p, ring[j][0], ring[j + 1][0], o, o, o); } last = ring; }); return this;
  }
  strip(A, B) { for (let i = 0; i < A.length - 1; i++) { this.put(A[i][0], A[i + 1][0], B[i + 1][0], A[i][1], A[i + 1][1], B[i + 1][1]); this.put(A[i][0], B[i + 1][0], B[i][0], A[i][1], B[i + 1][1], B[i][1]); } }
  // turned round the x axis: profile [[radius, x], …]; hard: corners sharper than this (cosine) keep their edge
  turned(profile, seg, color, surface, { hard = .6, v = null, from = 0, to = Math.PI * 2, turns = 1 } = {}) {
    this.paint(color, surface); const face = profile.slice(1).map(([r, x], i) => { const [r0, x0] = profile[i], l = Math.hypot(r - r0, x - x0) || 1; return [(x - x0) / l, -(r - r0) / l]; });      // (radial, axial)
    const dirs = (i, k) => { const f = face[k], g = face[k === i ? i - 1 : i]; if (!g || f[0] * g[0] + f[1] * g[1] < hard) return f; const l = Math.hypot(f[0] + g[0], f[1] + g[1]) || 1; return [(f[0] + g[0]) / l, (f[1] + g[1]) / l]; };
    const at = (i, j, d) => { const w = from + (to - from) * j / seg, c = Math.cos(w), s = Math.sin(w), [r, x] = profile[i]; return [[x, r * c, r * s], [d[1], d[0] * c, d[0] * s]]; };
    for (let i = 0; i < face.length; i++) { const d0 = dirs(i, i), d1 = dirs(i + 1, i); for (let j = 0; j < seg; j++) { const a = at(i, j, d0), b = at(i, j + 1, d0), c = at(i + 1, j + 1, d1), d = at(i + 1, j, d1), u0 = j / seg * turns, u1 = (j + 1) / seg * turns, v0 = v?.[i], v1 = v?.[i + 1]; this.put(a[0], b[0], c[0], a[1], b[1], c[1], v && [u0, v0, u1, v0, u1, v1]); this.put(a[0], c[0], d[0], a[1], c[1], d[1], v && [u0, v0, u1, v1, u0, v1]); } } return this;
  }
  // a ring of round section, turned round the x axis
  ring(R, r, x, seg, color, surface, round = 8) { const prof = Array.from({ length: round + 1 }, (_, i) => { const w = -i / round * Math.PI * 2; return [R + r * Math.cos(w), x + r * Math.sin(w)]; }).reverse(); return this.turned(prof, seg, color, surface, { hard: -1 }); }
  // a soup of flat triangles through the rounding of bodykit.js
  soup(P, color, surface, options) { this.paint(color, surface); const m = refine(P, options); for (let i = 0; i < m.p.length; i += 9) { const v = (a, k) => [a[i + k], a[i + k + 1], a[i + k + 2]]; this.put(v(m.p, 0), v(m.p, 3), v(m.p, 6), v(m.n, 0), v(m.n, 3), v(m.n, 6)); } return this; }
  // a block with bevelled edges, turned about its middle (x, then y, then z)
  box(w, h, d, [x, y, z], color, surface, { bevel = .006, rx = 0, ry = 0, rz = 0 } = {}) {
    this.paint(color, surface); const e = Math.min(bevel, w * .28, h * .28, d * .28), H = [w / 2, h / 2, d / 2], turn = rx || ry || rz ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).elements : null;
    const T = v => turn ? [turn[0] * v[0] + turn[4] * v[1] + turn[8] * v[2], turn[1] * v[0] + turn[5] * v[1] + turn[9] * v[2], turn[2] * v[0] + turn[6] * v[1] + turn[10] * v[2]] : v, L = [0, 1, 2].map(a => [-1, 1].map(s => T([0, 1, 2].map(k => k === a ? s : 0))));
    // corner (signs) as seen by the side across axis a
    const P = (s, a) => { const v = T(s.map((q, k) => q * (k === a ? H[k] : H[k] - e))); return [v[0] + x, v[1] + y, v[2] + z]; }, n = (s, a) => L[a][s[a] > 0 ? 1 : 0];
    const quad = q => { this.put(q[0][0], q[1][0], q[2][0], q[0][1], q[1][1], q[2][1]); this.put(q[0][0], q[2][0], q[3][0], q[0][1], q[2][1], q[3][1]); }, S = [-1, 1];
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3, mk = (i, j, k) => { const s = [0, 0, 0]; s[a] = i; s[b] = j; s[c] = k; return s; };
      for (const i of S) quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([j, k]) => { const s = mk(i, j, k); return [P(s, a), n(s, a)]; }));
      if (e > 1e-5) for (const i of S) for (const j of S) { const s = mk(i, j, -1), t = mk(i, j, 1); quad([[P(s, a), n(s, a)], [P(t, a), n(t, a)], [P(t, b), n(t, b)], [P(s, b), n(s, b)]]); } }
    if (e > 1e-5) for (const i of S) for (const j of S) for (const k of S) { const s = [i, j, k]; this.put(P(s, 0), P(s, 1), P(s, 2), n(s, 0), n(s, 1), n(s, 2)); } return this;
  }
  // an ellipsoid; part of one with cut = [from, to] of the way from top (0) to bottom (1)
  ball([x, y, z], [rx, ry, rz], color, surface, { seg = 24, cut = [0, 1], around = [0, Math.PI * 2], rot = null } = {}) {
    this.paint(color, surface); const rows = Math.max(3, Math.round(seg * .5 * (cut[1] - cut[0]))), cols = Math.max(4, Math.round(seg * (around[1] - around[0]) / Math.PI / 2)), m = rot && new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)), v = new THREE.Vector3();
    const at = (i, j) => { const a = Math.PI * (cut[0] + (cut[1] - cut[0]) * i / rows), b = around[0] + (around[1] - around[0]) * j / cols, s = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)]; let p = [s[0] * rx, s[1] * ry, s[2] * rz], n = unit([s[0] / rx, s[1] / ry, s[2] / rz]); if (m) { p = v.fromArray(p).applyMatrix4(m).toArray(); n = v.fromArray(n).applyMatrix4(m).toArray(); } return [[p[0] + x, p[1] + y, p[2] + z], n]; };
    for (let i = 0; i < rows; i++) this.strip(Array.from({ length: cols + 1 }, (_, j) => at(i, j)), Array.from({ length: cols + 1 }, (_, j) => at(i + 1, j))); return this;
  }
  // smooth skin over rings of points (all with as many points, closed), its light worked out from the shape
  skin(rings, color, surface, { caps = true } = {}) {
    this.paint(color, surface); const n = rings[0].length, m = rings.length, N = rings.map((R, i) => R.map((p, j) => { const a = rings[Math.max(0, i - 1)][j], b = rings[Math.min(m - 1, i + 1)][j], c = R[(j + n - 1) % n], d = R[(j + 1) % n]; return unit(cross(sub(d, c), sub(b, a))); }));
    { const c = [0, 1, 2].map(q => rings[m >> 1].reduce((s, p) => s + p[q], 0) / n); let s = 0; rings[m >> 1].forEach((p, j) => { const d = sub(p, c), k = N[m >> 1][j]; s += d[0] * k[0] + d[1] * k[1] + d[2] * k[2]; }); if (s < 0) for (const R of N) for (const k of R) { k[0] = -k[0]; k[1] = -k[1]; k[2] = -k[2]; } }
    for (let i = 0; i < m - 1; i++) this.strip([...rings[i], rings[i][0]].map((p, j) => [p, N[i][j % n]]), [...rings[i + 1], rings[i + 1][0]].map((p, j) => [p, N[i + 1][j % n]]));
    if (caps) for (const [i, o] of [[0, 1], [m - 1, m - 2]]) { const R = rings[i], c = [0, 1, 2].map(q => R.reduce((s, p) => s + p[q], 0) / n), e = [0, 1, 2].map(q => rings[o].reduce((s, p) => s + p[q], 0) / n), d = unit(sub(c, e)); for (let j = 0; j < n; j++) this.put(c, R[j], R[(j + 1) % n], d, N[i][j], N[i][(j + 1) % n]); } return this;
  }
  // a flat outline (points in space, convex), facing `face`
  panel(points, face, color, surface) { this.paint(color, surface); const n = unit(face); for (let i = 1; i < points.length - 1; i++) this.put(points[0], points[i], points[i + 1], n, n, n); return this; }
  get triangles() { return this.count / 3; }
  get empty() { return !this.count; }
  geometry() { return geometryOf({ p: this.p.slice(), n: this.n.slice(), c: this.coloured ? this.c.slice() : null, f: this.f.slice(), uv: this.hasUv ? this.uv.slice() : null }); }
}
