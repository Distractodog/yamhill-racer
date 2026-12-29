// The campus in the detailed look: a writer for small round and bevelled parts. Everything goes into one indexed list of
// corners with their own light direction, so round things are round; a colour is sRGB [r, g, b] with its kind as `s`
// (look/wallkinds.js). F is a wall's own frame (campusdeco.js): s along it, y up, d out of it.
import * as THREE from '../../vendor/three/three.module.js';

// sRGB to linear bytes, from a table
const LINEAR = Uint8Array.from({ length: 1025 }, (_, i) => { const v = i / 1024; return Math.round(255 * (v < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); }), byte = v => LINEAR[v >= 1 ? 1024 : v <= 0 ? 0 : (v * 1024 + .5) | 0];
export const tone = (c, k, s = c.s) => Object.assign([c[0] * k, c[1] * k, c[2] * k], { s });
export const of = (c, s) => Object.assign([c[0], c[1], c[2]], { s });
// numbers from a place, always the same ones there
export const chance = (a, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
export const way = (F, s, y, d) => [F.u[0] * s + F.n[0] * d, y, F.u[1] * s + F.n[1] * d];
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

class Block {                                          // the corners of one stretch of ground
  constructor(night) { this.n = 0; this.k = 0; this.night = night; this.grow(512); this.index(1024); }
  grow(most) { const g = (o, T, w) => { const a = new T(most * w); if (o) a.set(o); return a; }; this.P = g(this.P, Float32Array, 3); this.N = g(this.N, Int8Array, 3); this.C = g(this.C, Uint8Array, 3); this.W = g(this.W, Uint8Array, 1); if (this.night) this.L = g(this.L, Float32Array, 1); this.most = most; }
  index(most) { const a = new Uint32Array(most); if (this.I) a.set(this.I); this.I = a; this.mostI = most; }
}
export class Kit {
  // size: metres of a block (0: all in one); night: also when a corner lights up (nightlights.js)
  constructor({ size = 0, night = false } = {}) { this.size = size; this.night = night; this.blocks = new Map(); this.glow = -1; this.here(0, 0); }
  here(x, z) { const s = this.size, id = s ? Math.floor(x / s) + ',' + Math.floor(z / s) : ''; let b = this.blocks.get(id); if (!b) this.blocks.set(id, b = new Block(this.night)); this.b = b; return this; }
  // work that may wait: with a queue it is done later, a little at a time (campus.js finish), else at once
  later(fn) { const b = this.b; if (!this.queue) fn(); else this.queue.push(() => { this.b = b; fn(); }); }
  corner(p, n, col) {
    const b = this.b; if (b.n === b.most) b.grow(b.most * 2); const i = b.n++, o = i * 3;
    b.P[o] = p[0]; b.P[o + 1] = p[1]; b.P[o + 2] = p[2]; b.N[o] = Math.round(n[0] * 127); b.N[o + 1] = Math.round(n[1] * 127); b.N[o + 2] = Math.round(n[2] * 127);
    b.C[o] = byte(col[0]); b.C[o + 1] = byte(col[1]); b.C[o + 2] = byte(col[2]); b.W[i] = this.glow !== -1 ? this.lens || 8 : col.s || 0; if (b.L) b.L[i] = this.glow; return i;
  }
  tri3(i, j, k) { const b = this.b; if (b.k + 3 > b.mostI) b.index(b.mostI * 2); b.I[b.k++] = i; b.I[b.k++] = j; b.I[b.k++] = k; }
  // a face with a direction (or one per corner); turned so that it shows on that side
  face(a, b, c, d, n, col) {
    const many = Array.isArray(n[0]), at = i => many ? n[i] : n, f = cross(sub(b, a), sub(d || c, a)), g = at(0), h = at(2), back = f[0] * (g[0] + h[0]) + f[1] * (g[1] + h[1]) + f[2] * (g[2] + h[2]) < 0;
    const A = this.corner(a, at(0), col), B = this.corner(b, at(1), col), C = this.corner(c, at(2), col), D = d ? this.corner(d, at(3), col) : 0;
    if (back) { this.tri3(A, C, B); if (d) this.tri3(A, D, C); } else { this.tri3(A, B, C); if (d) this.tri3(A, C, D); }
  }
  // the old builders' call: want = any direction on the side it shows
  quad(a, b, c, d, col, want) { let n = unit(cross(sub(b, a), sub(d, a))); if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) n = n.map(v => -v); this.face(a, b, c, d, n, col); }
  tri(a, b, c, col, want) { let n = unit(cross(sub(b, a), sub(c, a))); if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) n = n.map(v => -v); this.face(a, b, c, null, n, col); }

  // a block on a wall with rounded front edges. open: which of left, right, bottom, top, are left out (they touch something)
  bar(F, a, b, y0, y1, d0, d1, col, { r = .008, open = '' } = {}) {
    const e = Math.min(r, (b - a) * .4, (y1 - y0) * .4, (d1 - d0) * .8), L = !open.includes('l'), R = !open.includes('r'), B = !open.includes('b'), T = !open.includes('t');
    const p = (s, y, d) => F.at(s, y, d), out = way(F, 0, 0, 1), lf = way(F, -1, 0, 0), rt = way(F, 1, 0, 0), up = [0, 1, 0], dn = [0, -1, 0], a1 = L ? a + e : a, b1 = R ? b - e : b, y2 = B ? y0 + e : y0, y3 = T ? y1 - e : y1, d2 = d1 - e;
    this.face(p(a1, y2, d1), p(b1, y2, d1), p(b1, y3, d1), p(a1, y3, d1), out, col);
    if (T) { this.face(p(a1, y3, d1), p(b1, y3, d1), p(b1, y1, d2), p(a1, y1, d2), [out, out, up, up], col); this.face(p(a1, y1, d2), p(b1, y1, d2), p(b1, y1, d0), p(a1, y1, d0), up, col); }
    if (B) { this.face(p(a1, y2, d1), p(b1, y2, d1), p(b1, y0, d2), p(a1, y0, d2), [out, out, dn, dn], col); this.face(p(a1, y0, d2), p(b1, y0, d2), p(b1, y0, d0), p(a1, y0, d0), dn, col); }
    if (L) { this.face(p(a1, y2, d1), p(a1, y3, d1), p(a, y3, d2), p(a, y2, d2), [out, out, lf, lf], col); this.face(p(a, y2, d2), p(a, y3, d2), p(a, y3, d0), p(a, y2, d0), lf, col); }
    if (R) { this.face(p(b1, y2, d1), p(b1, y3, d1), p(b, y3, d2), p(b, y2, d2), [out, out, rt, rt], col); this.face(p(b, y2, d2), p(b, y3, d2), p(b, y3, d0), p(b, y2, d0), rt, col); }
    for (const [x, x1, y, y4, s, v, on] of [[a, a1, y1, y3, lf, up, L && T], [b, b1, y1, y3, rt, up, R && T], [a, a1, y0, y2, lf, dn, L && B], [b, b1, y0, y2, rt, dn, R && B]]) if (on) {
      this.face(p(x1, y4, d1), p(x, y4, d2), p(x1, y, d2), null, [out, s, v], col); this.face(p(x, y4, d2), p(x1, y, d2), p(x1, y, d0), p(x, y4, d0), [s, v, v, s], col);
    }
  }
  // a frame round an opening: w wide, from d0 out to d1, its inner edge rounded
  ring(F, h, w, d0, d1, col, { r = .006, outer = false } = {}) {
    const out = way(F, 0, 0, 1), P = (g, d) => [[h.a + g, h.y0 + g], [h.b - g, h.y0 + g], [h.b - g, h.y1 - g], [h.a + g, h.y1 - g]].map(([s, y]) => F.at(s, y, d)), inn = [[0, 1], [-1, 0], [0, -1], [1, 0]].map(([s, y]) => way(F, s, y, 0));
    const O = P(outer ? r : 0, d1), A = P(w - r, d1), B = P(w, d1 - r), C = P(w, d0), X = outer && P(0, d1 - r), Y = outer && P(0, d0);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = inn[i], m = n.map(v => -v); this.face(O[i], O[j], A[j], A[i], out, col); if (r) this.face(A[i], A[j], B[j], B[i], [out, out, n, n], col); this.face(B[i], B[j], C[j], C[i], n, col);
      if (outer) { this.face(O[i], O[j], X[j], X[i], [out, out, m, m], col); this.face(X[i], X[j], Y[j], Y[i], m, col); } }
  }
  // a round bar from a to b, r (to r2) thick; ends: '' none, 'a', 'b' or 'ab' closed
  tube(a, b, r, col, { r2 = r, seg = r < .02 ? 6 : r < .05 ? 9 : 14, ends = '' } = {}) { this.pipe([a, b], [r, r2], col, { seg, ends }); }
  // a round line through points; r: one radius or one per point
  pipe(line, r, col, { seg, ends = '', closed = false } = {}) {
    const R = i => Array.isArray(r) ? r[i] : r, n = line.length, k = seg || (R(0) < .02 ? 6 : R(0) < .05 ? 9 : 14); let u = null, last = null, first = null;
    for (let i = 0; i < n; i++) {
      const d = unit(sub(line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], line[closed ? (i + n - 1) % n : Math.max(0, i - 1)])); if (!u) u = unit(cross(Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], d));
      const t = u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; u = unit([u[0] - d[0] * t, u[1] - d[1] * t, u[2] - d[2] * t]); const v = cross(d, u), ring = [];
      for (let j = 0; j < k; j++) { const w = j / k * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), o = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; ring.push(this.corner([line[i][0] + o[0] * R(i), line[i][1] + o[1] * R(i), line[i][2] + o[2] * R(i)], o, col)); }
      if (last) for (let j = 0; j < k; j++) { const q = (j + 1) % k; this.tri3(last[j], last[q], ring[q]); this.tri3(last[j], ring[q], ring[j]); }
      if ((i === 0 && ends.includes('a')) || (i === n - 1 && ends.includes('b'))) this.disc(line[i], i ? d : d.map(q => -q), R(i), col, k, u, v);
      last = ring; first ||= ring;
    }
    if (closed) for (let j = 0; j < k; j++) { const q = (j + 1) % k; this.tri3(last[j], last[q], first[q]); this.tri3(last[j], first[q], first[j]); }
  }
  disc(c, n, r, col, k = 14, u = null, v = null) {
    if (!u) { u = unit(cross(Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], n)); v = cross(n, u); } else if (cross(u, v).reduce((s, q, i) => s + q * n[i], 0) < 0) v = v.map(q => -q);
    const m = this.corner(c, n, col), ring = []; for (let j = 0; j < k; j++) { const w = j / k * Math.PI * 2, x = Math.cos(w) * r, y = Math.sin(w) * r; ring.push(this.corner([c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y], n, col)); }
    for (let j = 0; j < k; j++) this.tri3(m, ring[j], ring[(j + 1) % k]);
  }
  // turned about an upright line through c; profile: [radius, height] from the bottom up; hard: corners sharper than this keep their edge
  turned(c, profile, col, { seg = 18, hard = .7, bump = null } = {}) {
    const dir = profile.slice(1).map(([r, y], i) => { const [r0, y0] = profile[i], l = Math.hypot(r - r0, y - y0) || 1; return [(y - y0) / l, -(r - r0) / l]; }), colour = typeof col === 'function' ? col : () => col;
    const ring = (i, n) => { const [r, y] = profile[i], l = []; for (let j = 0; j < seg; j++) { const w = j / seg * Math.PI * 2, x = Math.cos(w), z = Math.sin(w), q = bump ? r * bump(w, y) : r; l.push(this.corner([c[0] + x * q, c[1] + y, c[2] + z * q], [x * n[0], n[1], z * n[0]], colour(i, j))); } return l; };
    let top = null; for (let i = 0; i < dir.length; i++) {
      const same = (p, q) => p && q && p[0] * q[0] + p[1] * q[1] > hard, mix = (p, q) => { const l = Math.hypot(p[0] + q[0], p[1] + q[1]) || 1; return [(p[0] + q[0]) / l, (p[1] + q[1]) / l]; };
      const low = top && same(dir[i - 1], dir[i]) ? top : ring(i, dir[i]), high = ring(i + 1, same(dir[i], dir[i + 1]) ? mix(dir[i], dir[i + 1]) : dir[i]); top = high;
      for (let j = 0; j < seg; j++) { const q = (j + 1) % seg; this.tri3(low[j], high[j], high[q]); this.tri3(low[j], high[q], low[q]); }
    }
  }
  geometry(b = this.b) {
    const g = new THREE.BufferGeometry(), n = b.n; g.setAttribute('position', new THREE.BufferAttribute(b.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.N.slice(0, n * 3), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(b.C.slice(0, n * 3), 3, true));
    g.setAttribute('wall', new THREE.BufferAttribute(b.W.slice(0, n), 1)); if (b.L) g.setAttribute('nightStart', new THREE.BufferAttribute(b.L.slice(0, n), 1)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(b.I.subarray(0, b.k)) : b.I.slice(0, b.k), 1)); return g;
  }
}
