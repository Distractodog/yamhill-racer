// A mesh written face by face for things seen from close by: hard edges between flat faces, smooth normals on round
// ones. Same corners as the town's own meshes (campusmodel.js Mesh, townmodel.js slim), so one material draws both.
import { windowThreshold } from '../nightwindows.js';

const linear = v => v <= 0 ? 0 : v < .04045 ? v * .0773993808 : Math.pow(v * .9478672986 + .0521327014, 2.4);
const grow = (a, n) => { const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };
const NOTHING = { glow: -1, tri() {}, quad() {}, pane() {} };      // the far copy, which nobody asks for here
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const along = (a, v, k) => [a[0] + v[0] * k, a[1] + v[1] * k, a[2] + v[2] * k];

export class CloseMesh {
  constructor(size = 4096) {
    this.n = 0; this.k = 0; this.seed = 0; this.glow = -1; this.distant = NOTHING; this.last = null; this.rgb = [0, 0, 0];
    this.P = new Float32Array(size * 3); this.N = new Int8Array(size * 4); this.C = new Uint16Array(size * 4); this.G = new Float32Array(size); this.W = new Uint8Array(size); this.I = new Uint32Array(size * 2);
  }
  pane(a) { this.glow = windowThreshold(this.seed, ...a); }
  vert(p, n, col) {
    const i = this.n++, a = i * 3, b = i * 4;
    if (i >= this.G.length) { this.P = grow(this.P, a + 3); this.N = grow(this.N, b + 4); this.C = grow(this.C, b + 4); this.G = grow(this.G, i + 1); this.W = grow(this.W, i + 1); }
    if (col !== this.last) { this.last = col; for (let q = 0; q < 3; q++) this.rgb[q] = Math.min(1, linear(col[q])) * 65535; }
    this.P[a] = p[0]; this.P[a + 1] = p[1]; this.P[a + 2] = p[2];
    this.N[b] = Math.round(n[0] * 127); this.N[b + 1] = Math.round(n[1] * 127); this.N[b + 2] = Math.round(n[2] * 127);
    this.C[b] = this.rgb[0]; this.C[b + 1] = this.rgb[1]; this.C[b + 2] = this.rgb[2]; this.C[b + 3] = 65535;
    this.G[i] = this.glow; this.W[i] = this.glow !== -1 ? 8 : col.s || 0;
    return i;
  }
  face(a, b, c) { if (this.k + 3 > this.I.length) this.I = grow(this.I, this.k + 3); this.I[this.k++] = a; this.I[this.k++] = b; this.I[this.k++] = c; }
  // the normal of a, b, c on the side of `want`; flip: they run the other way round
  side(a, b, c, want) {
    const n = unit(cross(minus(b, a), minus(c, a))); this.flip = !!want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0;
    return this.flip ? [-n[0], -n[1], -n[2]] : n;
  }
  tri(a, b, c, col, want) { const n = this.side(a, b, c, want), i = this.vert(a, n, col); this.vert(b, n, col); this.vert(c, n, col); if (this.flip) this.face(i, i + 2, i + 1); else this.face(i, i + 1, i + 2); }
  quad(a, b, c, d, col, want) {
    const n = this.side(a, b, c, want), i = this.vert(a, n, col); this.vert(b, n, col); this.vert(c, n, col); this.vert(d, n, col);
    if (this.flip) { this.face(i, i + 2, i + 1); this.face(i, i + 3, i + 2); } else { this.face(i, i + 1, i + 2); this.face(i, i + 2, i + 3); }
  }
  // rows of points (all the same length) with a normal each: rows[j][i] = [point, normal]
  sheet(rows, col, colours = null) {
    const m = rows[0].length, first = this.n;
    rows.forEach((row, j) => row.forEach(([p, n]) => this.vert(p, n, colours ? colours[j] : col)));
    const [p, n] = rows[0][0], u = minus(rows[1][0][0], p), v = minus((rows[0].find(q => Math.hypot(...minus(q[0], p)) > 1e-5) || rows[1][1])[0], p), w = cross(u, v), q = rows[0][1]?.[1] || n;
    const flip = (w[0] * (n[0] + q[0]) + w[1] * (n[1] + q[1]) + w[2] * (n[2] + q[2])) < 0;
    for (let j = 1; j < rows.length; j++) for (let i = 1; i < m; i++) { const a = first + (j - 1) * m + i - 1, b = a + m, c = b + 1, d = a + 1; if (flip) { this.face(a, c, b); this.face(a, d, c); } else { this.face(a, b, c); this.face(a, c, d); } }
  }
  // a round bar along a line of points; r: one radius or one per point. caps: its ends are closed
  tube(pts, r, sides, col, caps = false) {
    const rows = [], last = pts.length - 1; let up = null;
    pts.forEach((p, j) => {
      const t = unit(minus(pts[Math.min(last, j + 1)], pts[Math.max(0, j - 1)]));
      let x = up ? minus(up, [t[0] * dot(up, t), t[1] * dot(up, t), t[2] * dot(up, t)]) : cross(t, Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]); x = unit(x); up = x; const y = cross(t, x), R = r.length ? r[j] : r;
      rows.push(Array.from({ length: sides + 1 }, (_, i) => { const a = i / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s]; return [along(p, n, R), n]; }));
    });
    this.sheet(rows, col);
    if (caps) for (const j of [0, last]) { const t = unit(minus(pts[j], pts[j ? last - 1 : 1])); for (let i = 1; i < sides; i++) this.tri(rows[j][0][0], rows[j][i][0], rows[j][i + 1][0], col, t); }
  }
  // round about an upright axis at (x, z): line = [radius, height] from bottom to top. A radius given twice at one height, or
  // a sharp turn, stays an edge. squash: narrower across
  lathe(x, z, line, sides, col, { from = 0, to = Math.PI * 2, edge = .8 } = {}) {
    const seg = line.slice(1).map(([r, y], j) => { const dr = r - line[j][0], dy = y - line[j][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    for (let j = 0; j < seg.length; j++) {
      const at = (e, s) => { const o = seg[j + (e ? 1 : -1)], q = seg[j]; const n = o && o[0] * q[0] + o[1] * q[1] > edge ? unit([o[0] + q[0], o[1] + q[1], 0]) : q; return n; };
      const n0 = at(0), n1 = at(1); if (Math.hypot(line[j + 1][0] - line[j][0], line[j + 1][1] - line[j][1]) < 1e-5) continue;
      this.sheet([[line[j], n0], [line[j + 1], n1]].map(([[r, y], n]) => Array.from({ length: sides + 1 }, (_, i) => { const a = from + (to - from) * i / sides, c = Math.cos(a), s = Math.sin(a); return [[x + c * r, y, z + s * r], [c * n[0], n[1], s * n[0]]]; })), col);
    }
  }
  // a box: middle, half sizes along three directions. soft: its upright and level edges are bevelled by so much
  block(c, x, y, z, col, soft = 0, skip = '') {
    const axes = [x, y, z].map(v => [unit(v), Math.hypot(...v)]);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      if (skip.includes('xyz'[k] + (s > 0 ? '+' : '-'))) continue;
      const [n, d] = axes[k], [u, a] = axes[(k + 1) % 3], [v, b] = axes[(k + 2) % 3], m = along(c, n, d * s), A = a - soft, B = b - soft, q = (i, j) => along(along(m, u, A * i), v, B * j), w = [n[0] * s, n[1] * s, n[2] * s];
      this.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), col, w);
    }
    if (soft) for (let k = 0; k < 3; k++) { const [t, l] = axes[k], [u, a] = axes[(k + 1) % 3], [v, b] = axes[(k + 2) % 3];
      for (const i of [-1, 1]) for (const j of [-1, 1]) { const p = along(along(c, u, a * i), v, (b - soft) * j), q = along(along(c, u, (a - soft) * i), v, b * j), L = l - soft; this.quad(along(p, t, -L), along(p, t, L), along(q, t, L), along(q, t, -L), col, [u[0] * i + v[0] * j, u[1] * i + v[1] * j, u[2] * i + v[2] * j]); } }
  }
  // What was drawn as arrays of its own size: the faces that throw a shadow, and apart from them those too thin to show in
  // the shadow map
  piece(thin = .11) {
    const { P, I, k, n } = this, thick = [], rest = [];
    for (let i = 0; i < k; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const twice = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
      (twice < thin * long ? rest : thick).push(I[i], I[i + 1], I[i + 2]);
    }
    return { n, thick: Uint32Array.from(thick), rest: Uint32Array.from(rest), P: P.slice(0, n * 3), N: this.N.slice(0, n * 4), C: this.C.slice(0, n * 4), G: this.G.slice(0, n), W: this.W.slice(0, n) };
  }
  clear() { this.n = this.k = 0; this.glow = -1; }
  finish(thin) { return join([this.piece(thin)]); }
  geometry() { return null; }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Pieces as one mesh, all the shadow throwing faces first: the shadow pass draws `casts` of the index
export function join(pieces) {
  let n = 0, thick = 0, all = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity; for (const p of pieces) { n += p.n; thick += p.thick.length; all += p.thick.length + p.rest.length; }
  const P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint16Array(n * 4), G = new Float32Array(n), W = new Uint8Array(n), index = n < 65536 ? new Uint16Array(all) : new Uint32Array(all); let v = 0, a = 0, b = thick;
  for (const p of pieces) { P.set(p.P, v * 3); N.set(p.N, v * 4); C.set(p.C, v * 4); G.set(p.G, v); W.set(p.W, v); for (const i of p.thick) index[a++] = i + v; for (const i of p.rest) index[b++] = i + v; v += p.n; }
  for (let i = 0; i < n * 3; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  return { casts: thick, index, sphere: [[(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2],
    attributes: { position: [P, 3, false], nightStart: [G, 1, false], color: [C, 4, true], wall: [W, 1, false], normal: [N, 4, true] } };
}
