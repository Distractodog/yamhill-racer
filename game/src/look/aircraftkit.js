// The skins of aircraft for the detailed look: round bodies and wings worked out as surfaces from the same few numbers the
// old models are lofted from (models/planekit.js, airparts.js), so size and place stay, and paint, windows and panel lines
// can be laid exactly on them. Model space: +x left wing, +y up, +z nose, metres. It knows no aircraft; see aircraftdetails.js.
//   new Body({ rows: [[z, half width, bottom, top, widest height?], …nose to tail], n, form, blunt })
//   new Wing(stations, symmetric)    new Ink()
import * as THREE from 'three';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => a + (b - a) * t, off = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;

// triangles with their light → a plain geometry the old models can turn, mirror and merge like their own
export class Soup {
  constructor() { this.p = []; this.n = []; }
  put(a, b, c, na, nb, nc) { const s = cross(sub(b, a), sub(c, a)); if (dot(s, s) < 1e-16) return; if (dot(s, na) + dot(s, nb) + dot(s, nc) < 0) { [b, c, nb, nc] = [c, b, nc, nb]; } this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); }
  geometry(form) { const g = new THREE.BufferGeometry(); if (!this.p.length) { this.p = Array(9).fill(0); this.n = [0, 1, 0, 0, 1, 0, 0, 1, 0]; } g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.userData.form = form; return g; }
}
// rows of [point, light] → faces
export function sheet(to, rows) { for (let j = 1; j < rows.length; j++) { const A = rows[j - 1], B = rows[j]; for (let i = 1; i < A.length; i++) { const a = A[i - 1], b = A[i], c = B[i], d = B[i - 1]; to.put(a[0], b[0], c[0], a[1], b[1], c[1]); to.put(a[0], c[0], d[0], a[1], c[1], d[1]); } } }

// a chamfered eight-sided section (k = the flat share of its sides) as a round one that keeps the flats' places
export const roundOf = k => -1 / Math.log2((1 + k) / 2);
export class Body {
  constructor({ rows, n = 2, k = null, form = 'round', blunt = false, seg = null }) {
    this.rows = rows; this.n = k === null ? n : roundOf(k); this.form = form; this.seg = seg; this.z0 = rows[0][0]; this.z1 = rows.at(-1)[0]; this.to = blunt ? z => Math.sqrt(Math.max(0, this.z0 - z)) : z => this.z0 - z; this.back = blunt ? s => this.z0 - s * s : s => this.z0 - s;
    // smooth curves through the sections that never swing past them (Fritsch-Carlson)
    const S = this.S = rows.map(r => this.to(r[0])), full = rows.map(([z, w, b, t, m = (b + t) / 2]) => [w, b, t, m]); this.V = full;
    this.M = full.map((v, i) => v.map((y, q) => { const L = i && (y - full[i - 1][q]) / (S[i] - S[i - 1]), R = i < full.length - 1 && (full[i + 1][q] - y) / (S[i + 1] - S[i]); if (!i) return R; if (i === full.length - 1) return L; if (L * R <= 0) return 0; const h = S[i] - S[i - 1], g = S[i + 1] - S[i], w1 = 2 * g + h, w2 = g + 2 * h; return (w1 + w2) / (w1 / L + w2 / R); }));
  }
  row(z) {      // [half width, bottom, top, widest height]
    if (z === this.last) return this.kept; const s = this.to(clamp(z, this.z1, this.z0)), S = this.S; let j = 1; while (j < S.length - 1 && s > S[j]) j++;
    const h = S[j] - S[j - 1], t = clamp((s - S[j - 1]) / h, 0, 1), u = t * t, c = u * t, A = this.V[j - 1], B = this.V[j], P = this.M[j - 1], Q = this.M[j], h00 = 2 * c - 3 * u + 1, h10 = (c - 2 * u + t) * h, h01 = 3 * u - 2 * c, h11 = (c - u) * h;
    this.last = z; return this.kept = [0, 1, 2, 3].map(q => A[q] * h00 + P[q] * h10 + B[q] * h01 + Q[q] * h11);
  }
  at(z, a) {
    const [w, b, t, m] = this.row(z), c = Math.cos(a), s = Math.sin(a);
    if (this.form === 'chine') return [w * c, s >= 0 ? m + (t - m) * (1 - Math.abs(c) ** 3) : m + (b - m) * (1 - Math.abs(c) ** 3.4), z];
    const r = this.n === 2 ? 1 : (Math.abs(c) ** this.n + Math.abs(s) ** this.n) ** (-1 / this.n); return [w * r * c, m + r * s * (s > 0 ? t - m : m - b), z];
  }
  light(z, a) {
    const e = 1e-3, za = Math.min(this.z0, z + e), zb = Math.max(this.z1, z - e); let a0 = a - e, a1 = a + e; if (this.form === 'chine') { const h = a > Math.PI + 1e-6 || a < -1e-6 ? [Math.PI, TAU] : [0, Math.PI]; a0 = Math.max(a0, h[0]); a1 = Math.min(a1, h[1]); }
    return unit(cross(sub(this.at(z, a1), this.at(z, a0)), sub(this.at(zb, a), this.at(za, a))).map(v => -v));
  }
  on(z, a, lift = 0) { const p = this.at(z, a), n = this.light(z, a); return [lift ? off(p, n, lift) : p, n]; }
  // the angle of the skin at height y, or at x (up: +1 top, -1 belly)
  angleY(z, y) { const [, b, t, m] = this.row(z), Y = clamp(y > m ? (y - m) / (t - m) : (y - m) / (m - b), -1, 1); return Math.atan2(Y, (1 - Math.abs(Y) ** this.n) ** (1 / this.n)); }
  angleX(z, x, up = 1) { const X = clamp(x / this.row(z)[0], -1, 1); return this.form === 'chine' ? up * Math.acos(X) : Math.atan2(up * (1 - Math.abs(X) ** this.n) ** (1 / this.n), X); }
  side(z, y, s = 1, lift = 0) { const [p, n] = this.on(z, this.angleY(z, y), lift); return [[p[0] * s, p[1], p[2]], [n[0] * s, n[1], n[2]]]; }
  top(z, x, up = 1, lift = 0) { return this.on(z, this.angleX(z, x, up), lift); }
  // where to cut it along z: more often where it is short or bends
  cuts(from, to, lite) { const out = [from], S = this.rows.map(r => r[0]).filter(z => z < from - 1e-4 && z > to + 1e-4); for (const z of [...S, to]) { const a = out.at(-1), n = lite ? 2 : clamp(Math.ceil((a - z) / (this.z0 - this.z1 > 25 && a < 12 ? .62 : .28)), 2, 6), p = this.to(a), q = this.to(z); for (let i = 1; i <= n; i++) out.push(i === n ? z : this.back(mix(p, q, i / n))); } return out; }
  around(lite) { const R = Math.max(...this.V.map(v => Math.max(v[0], (v[2] - v[1]) / 2))), n = this.seg || (R < .1 ? 14 : R < .25 ? 24 : R < .6 ? 40 : R < 1.2 ? 56 : 72); return lite ? Math.max(8, Math.round(n / 2.6 / 2) * 2) : n; }
  skin(to, { from = this.z0, till = this.z1, arcs = this.form === 'chine' ? [[0, Math.PI], [Math.PI, TAU]] : [[0, TAU]], lite = false, front = true, back = true, move = null, lift = 0 } = {}) {
    const zs = this.cuts(from, till, lite), N = this.around(lite), end = [];
    for (const [a0, a1] of arcs) { const n = Math.max(2, Math.round(N * (a1 - a0) / TAU)), rows = zs.map(z => Array.from({ length: n + 1 }, (_, i) => { const q = this.on(z, i === n && a1 - a0 > TAU - 1e-6 ? a0 : mix(a0, a1, i / n), lift); return move ? move(q) : q; })); sheet(to, rows); end.push(rows); }
    for (const [on, j, d] of [[front, 0, 1], [back, zs.length - 1, -1]]) { if (!on) continue; const z = zs[j], [, , , m] = this.row(z); let c = [0, m, z], n = [0, 0, d]; if (move) [c, n] = move([c, n]); for (const rows of end) { const r = rows.at(j); for (let i = 1; i < r.length; i++) to.put(c, r[i - 1][0], r[i][0], n, n, n); } }
    return this;
  }
}

// A wing half on the +x side through stations [x, leading z, trailing z, half thickness, blunt trailing edge?]. The old one's
// height everywhere: full from 20 to 50 % of the chord, with a round nose and a curved run to the thin rear edge.
const NOSE = .18, REST = .5;
const shape = (c, te) => c < NOSE ? Math.sqrt(Math.max(0, 1 - (1 - c / NOSE) ** 2)) : c < REST ? 1 : 1 - (1 - te) * ((c - REST) / (1 - REST)) ** 1.7;
export class Wing {
  constructor(stations, symmetric = false, lite = false) {
    this.symmetric = symmetric; this.lite = lite; const S = this.S = stations.map(([x, l, t, h, te = .06]) => [x, l, t, h, te]), a = S.at(-2), b = S.at(-1);
    if (!lite && b[3] < a[3] * .79 && b[0] - a[0] > .04) {      // a wing's end is round
      const e = Math.min(b[3] * 1.6, (b[0] - a[0]) * .5), q = 1 - e / (b[0] - a[0]), at = f => { const u = q + (1 - q) * f, sh = Math.sqrt(1 - (f * .94) ** 2), L = mix(a[1], b[1], u), T = mix(a[2], b[2], u), in_ = (1 - sh) * e * 1.4; return [mix(a[0], b[0], u), L - in_, T + in_ * .5, mix(a[3], b[3], u) * sh, b[4] ?? a[4]]; };
      S.splice(-1, 1, at(0), at(.4), at(.7), at(.9), at(1));
    }
    const nose = lite ? 3 : 7, tail = lite ? 3 : 6; this.C = [...Array.from({ length: nose }, (_, i) => NOSE * (1 - Math.cos(i / nose * Math.PI / 2))), NOSE, .34, ...Array.from({ length: tail + 1 }, (_, i) => mix(REST, 1, i / tail))];
  }
  station(x) { const S = this.S; let j = 1; while (j < S.length - 1 && x > S[j][0]) j++; const a = S[j - 1], b = S[j], t = clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1); return [x, mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t), mix(a[4] ?? .06, b[4] ?? .06, t)]; }
  height(s, c, side) { const te = s[4], low = side < 0 && !this.symmetric; return side * s[3] * (low ? shape(c, te / .7) * .7 : shape(c, te)); }
  point(s, c, side) { return [s[0], this.height(s, c, side), mix(s[1], s[2], c)]; }
  light(a, b, s, c, side) {      // on the piece between the stations a and b
    const e = 1e-3, c0 = Math.max(c === NOSE || c === REST ? c - e : c - e, 0), c1 = Math.min(c + e, 1), along = c < 1e-6 ? [0, side, 0] : sub(this.point(s, c1, side), this.point(s, c0, side)), out = sub(this.point(b, c, side), this.point(a, c, side));
    if (c < 1e-6) { const f = unit(cross([0, 1, 0], out)); return f[2] < 0 ? f.map(v => -v) : f; } const n = unit(cross(along, out)); return n[1] * side < 0 ? n.map(v => -v) : n;
  }
  skin2(to) {
    const { S, C } = this;
    for (let j = 1; j < S.length; j++) { const a = S[j - 1], b = S[j]; if (b[0] - a[0] < .004) { continue; }
      for (const side of [1, -1]) sheet(to, [a, b].map(s => C.map(c => [this.point(s, c, side), this.light(a, b, s, c, side)])));
      const A = this.point(a, 1, 1), B = this.point(b, 1, 1), D = this.point(a, 1, -1), E = this.point(b, 1, -1), n = [0, 0, -1]; to.put(A, B, E, n, n, n); to.put(A, E, D, n, n, n); }
    for (const [s, d] of [[S[0], -1], [S.at(-1), 1]]) { const n = [d, 0, 0]; for (let i = 1; i < C.length; i++) { const p = [this.point(s, C[i - 1], 1), this.point(s, C[i], 1), this.point(s, C[i], -1), this.point(s, C[i - 1], -1)]; to.put(p[0], p[1], p[2], n, n, n); to.put(p[0], p[2], p[3], n, n, n); } }
    // (a step in the rear edge: the end of the inner part)
    for (let j = 1; j < S.length; j++) { const a = S[j - 1], b = S[j]; if (b[0] - a[0] >= .004) continue; const n = [1, 0, 0]; for (let i = 1; i < C.length; i++) { const p = [this.point(a, C[i - 1], 1), this.point(a, C[i], 1), this.point(a, C[i], -1), this.point(a, C[i - 1], -1)]; to.put(p[0], p[1], p[2], n, n, n); to.put(p[0], p[2], p[3], n, n, n); } }
  }
  get geometry() { if (!this.kept) { const s = new Soup(); this.skin2(s); this.kept = s.geometry('wing'); } return this.kept; }
  // [point, light] on it at span x and chord share c
  on(x, c, side = 1, lift = 0) { const s = this.station(x); let j = 1; while (j < this.S.length - 1 && x > this.S[j][0]) j++; const n = this.light(this.S[j - 1], this.S[j], s, c, side), C = this.C; let i = 1; while (i < C.length - 1 && c > C[i]) i++; const t = (c - C[i - 1]) / (C[i] - C[i - 1]), p = mix(this.height(s, C[i - 1], side), this.height(s, C[i], side), t), q = [x, p, mix(s[1], s[2], c)]; return [lift ? off(q, n, lift) : q, n]; }
  z(x, c) { const s = this.station(x); return mix(s[1], s[2], c); }
  chord(x, z) { const s = this.station(x); return (z - s[1]) / (s[2] - s[1]); }
  // paint over chord c0…c1 between span xa and xb (numbers, or functions of the chord share)
  skin({ c0 = 0, c1 = 1, xa, xb, sides = [1, -1], lift = .006 }, to = new Soup()) {
    const f = v => typeof v === 'function' ? v : () => v, A = f(xa), B = f(xb), cs = [c0, ...this.C.filter(c => c > c0 + 1e-6 && c < c1 - 1e-6), c1], own = typeof xa !== 'function' && typeof xb !== 'function' ? this.S.map(s => s[0]).filter(x => x > xa + 1e-3 && x < xb - 1e-3) : null, N = own ? 0 : this.lite ? 2 : 6;
    for (const side of sides) sheet(to, cs.map(c => own ? [xa, ...own, xb].map(x => this.on(x, c, side, lift)) : Array.from({ length: N + 1 }, (_, i) => this.on(mix(A(c), B(c), i / N), c, side, lift))));
    return to instanceof Soup ? to.geometry('skin') : to;
  }
  lines() { const g = new Soup().geometry('lines'); g.setAttribute('across', new THREE.Float32BufferAttribute(new Float32Array(6), 2)); return g; }      // (they are drawn by Ink)
}

// Panel lines and rivets, laid along paths of [point, light]. The shader gives every pixel the share the line covers.
const SOFT = .03;
export class Ink {
  constructor() { this.p = []; this.n = []; this.a = []; this.at = null; }
  get empty() { return !this.p.length; }
  moved(m, fn) { const was = this.at; this.at = was ? was.clone().multiply(m) : m; fn(this); this.at = was; return this; }
  line(path, { width = .012, rivets = 0, shift = 0, closed = false, lift = .005 } = {}) {
    let run = 0, last = null; const n = path.length, v = new THREE.Vector3(), rows = path.map(([p, m], i) => { const a = path[i ? i - 1 : closed ? n - 2 : 0][0], b = path[i < n - 1 ? i + 1 : closed ? 1 : n - 1][0], t = unit(sub(b, a)), s = unit(cross(m, t)); if (last) run += Math.hypot(...sub(p, last)); last = p; const q = off(off(p, m, lift), s, shift); return [q, s, m, run]; });
    const P = (r, k) => off(r[0], r[1], k * (width / 2 + SOFT)), step = rivets ? 1 / rivets : 0;
    const put = (r, k) => { let p = P(r, k), m = r[2]; if (this.at) { p = v.fromArray(p).applyMatrix4(this.at).toArray(); m = v.fromArray(m).transformDirection(this.at).toArray(); } this.p.push(...p); this.n.push(...m); this.a.push(k * (width / 2 + SOFT), width / 2, step ? r[3] * step + 1 : 0); };
    for (let i = 1; i < n; i++) { const A = rows[i - 1], B = rows[i]; put(A, 1); put(A, -1); put(B, -1); put(A, 1); put(B, -1); put(B, 1); } return this;
  }
  // a line with a row of rivets on one or both sides of it
  seam(path, { width = .012, row = .035, pitch = .045, sides = [1, -1], dot = .007, ...o } = {}) { this.line(path, { width, ...o }); for (const s of sides) this.line(path, { width: dot, rivets: pitch, shift: s * row, ...o }); return this; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('across', new THREE.Float32BufferAttribute(this.a, 3)); g.computeBoundingSphere(); return g; }
}
export function inkMaterial({ color = '#0c0f12', opacity = .5, near = 30, far = 75 } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => {
    s.uniforms.inkRange = { value: new THREE.Vector2(near, far) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 across; varying vec3 vAcross; varying float vInkFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvInkFar = length(mvPosition.xyz); vAcross = across;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAcross; varying float vInkFar; uniform vec2 inkRange;').replace('#include <opaque_fragment>', `
{ float px = max(length(vec2(dFdx(vAcross.x), dFdy(vAcross.x))), 1e-5), h = vAcross.y, on = clamp((min(vAcross.x + px * 0.5, h) - max(vAcross.x - px * 0.5, -h)) / px, 0.0, 1.0);
if (vAcross.z > 0.5) { float along = (fract(vAcross.z) - 0.5) * ${'0.045'}, d = length(vec2(vAcross.x, along)); on = mix(1.0 - smoothstep(h * 0.55, h * 0.55 + px, d), on * 0.10, smoothstep(0.35, 0.9, px / h)) * 0.8; }
diffuseColor.a *= on * (1.0 - smoothstep(inkRange.x, inkRange.y, vInkFar)); if (diffuseColor.a < 0.004) discard; }
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'yr-aircraft-ink'; return m;
}
