// The grounds of the campus looks (campuslook.js). Coordinates: u metres east along the front, n metres out from the doors.
//   a: today's plaza and lamps, nothing else
//   b: the grounds as they are kept today: patterned plaza between raised beds, concrete walks, mown lawn, clipped evergreens
//   c: a dark frame of tall firs and one planted bank round an empty lawn, so the lit brick and the stone tower stand alone
// Everything that lies on the ground is cut along the terrain's own triangles, so it hugs the hill without gaps. Nothing is solid.
import * as THREE from '../vendor/three/three.module.js';
import { snowed } from './groundlook.js';
import { nightAttribute } from './nightlights.js';
import { addDrawnLayer } from './drawnlayers.js';
import { ENTRANCE } from './campus.js';
import { groundDressing, lamps } from './campusprops.js';

const { at: O, U, N } = ENTRANCE;
const P = (u, n) => [O[0] + U[0] * u + N[0] * n, O[1] + U[1] * u + N[1] * n];
const toUN = ([x, z]) => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * N[0] + (z - O[1]) * N[1]];
const LAWN = [0.42, 0.53, 0.25], PAVE = [0.74, 0.73, 0.69], BRICK = [0.56, 0.33, 0.25], BUFF = [0.75, 0.62, 0.47], BARK = [0.36, 0.25, 0.18];
const LEAF = [0.24, 0.35, 0.18], COVER = [0.27, 0.36, 0.19], COVER_C = [0.17, 0.26, 0.155], WALL = [0.78, 0.68, 0.52], STONE = [0.90, 0.865, 0.785];

const _c = new THREE.Color();
const lin = c => { _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; };
class Shape {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col, want) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if ((u[1] * v[2] - u[2] * v[1]) * want[0] + (u[2] * v[0] - u[0] * v[2]) * want[1] + (u[0] * v[1] - u[1] * v[0]) * want[2] < 0) [b, c] = [c, b];
    const k = lin(col); this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(...k);
  }
  quad(a, b, c, d, col, want) { this.tri(a, b, c, col, want); this.tri(a, c, d, col, want); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); return nightAttribute(g);
  }
}
// the part of a polygon (world x, z) inside one terrain triangle; the triangle is convex, so it does the cutting
function clip(poly, tri) {
  const [a, b, c] = tri, turn = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < 3 && poly.length; i++) {
    const p = tri[i], q = tri[(i + 1) % 3], side = v => turn * ((q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0])), out = [];
    for (let k = 0; k < poly.length; k++) {
      const v = poly[k], w = poly[(k + 1) % poly.length], s = side(v), t = side(w);
      if (s >= 0) out.push(v);
      if ((s >= 0) !== (t >= 0)) { const f = s / (s - t); out.push([v[0] + (w[0] - v[0]) * f, v[1] + (w[1] - v[1]) * f]); }
    }
    poly = out;
  }
  return poly;
}
const GRID = 4;                       // metres: the terrain's grid (data.js hs), on whole multiples
function drape(shape, un, ground, lift, col) {
  const poly = un.map(([u, n]) => P(u, n)), xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
  for (let x = Math.floor(Math.min(...xs) / GRID) * GRID; x < Math.max(...xs); x += GRID) for (let z = Math.floor(Math.min(...zs) / GRID) * GRID; z < Math.max(...zs); z += GRID) {
    const b = [x + GRID, z], c = [x, z + GRID];
    for (const t of [[[x, z], b, c], [b, [x + GRID, z + GRID], c]]) {
      const cut = clip(poly, t); if (cut.length < 3) continue;
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(cut.map(p => new THREE.Vector2(p[0], p[1])), [])) {
        const v = q => [q[0], ground(q[0], q[1]) + lift, q[1]], A = cut[i], B = cut[j], C = cut[k];
        if (Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) > 1e-4) shape.tri(v(A), v(B), v(C), col, [0, 1, 0]);
      }
    }
  }
}
// the sides of a low planted mass that follows the hill
function skirt(shape, un, ground, h, col) {
  un.forEach((p, i) => {
    const q = un[(i + 1) % un.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.ceil(L / 1.5)), mid = un.reduce((s, v) => [s[0] + v[0] / un.length, s[1] + v[1] / un.length], [0, 0]);
    let out = [q[1] - p[1], p[0] - q[0]]; if (area(un) < 0) out = [-out[0], -out[1]]; void mid;
    const want = [U[0] * out[0] + N[0] * out[1], 0.01, U[1] * out[0] + N[1] * out[1]];
    for (let j = 0; j < k; j++) {
      const w = t => P(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), a = w(j / k), b = w((j + 1) / k), y = v => ground(v[0], v[1]);
      shape.quad([a[0], y(a) - 0.3, a[1]], [b[0], y(b) - 0.3, b[1]], [b[0], y(b) + h, b[1]], [a[0], y(a) + h, a[1]], col, want);
    }
  });
}
const area = un => un.reduce((s, p, i) => { const q = un[(i + 1) % un.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
// a line beside another: positive = left of its direction
function beside(line, d) {
  return line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] + (b[1] - a[1]) / L * d, p[1] - (b[0] - a[0]) / L * d]; });
}
const band = (line, d0, d1) => [...beside(line, d0), ...beside(line, d1).reverse()];
const between = (line, u0, u1) => {     // the stretch from u0 to u1 of a line that runs east
  const cut = u => { const i = line.findIndex(p => p[0] >= u); if (i <= 0) return line[i < 0 ? line.length - 1 : 0]; const a = line[i - 1], b = line[i], t = (u - a[0]) / (b[0] - a[0]); return [u, a[1] + (b[1] - a[1]) * t]; };
  return [cut(u0), ...line.filter(p => p[0] > u0 + 0.3 && p[0] < u1 - 0.3), cut(u1)];
};
// The two drives below the front (map data, west to east)
const UPPER = [[-563, 426], [-557, 422], [-549, 420], [-541, 419], [-533, 418], [-526, 415], [-519, 412], [-512, 408], [-505, 404], [-497, 402], [-489, 401], [-481, 400], [-474, 400], [-466, 399]].map(toUN);
const LOWER = [[-552, 443], [-544, 440], [-536, 438], [-529, 436], [-521, 433], [-514, 430], [-506, 427], [-499, 425], [-491, 423], [-483, 421], [-475, 419], [-468, 417], [-460, 416]].map(toUN);

// a clipped evergreen: a many-sided block, flat on top
function clipped(shape, u, n, r, h, ground, base = null, col = LEAF, sides = 9) {
  const c = P(u, n), y0 = base ?? ground(c[0], c[1]), rings = [[0.88, -0.3], [1, h * 0.32], [0.93, h * 0.74], [0.62, h * 0.97]], turn = u * 1.7 + n;
  const at = (k, i) => { const a = turn + i / sides * Math.PI * 2; return [c[0] + Math.cos(a) * r * rings[k][0], y0 + rings[k][1], c[1] + Math.sin(a) * r * rings[k][0]]; };
  for (let k = 0; k < 3; k++) for (let i = 0; i < sides; i++) { const a = turn + (i + 0.5) / sides * Math.PI * 2; shape.quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i), col, [Math.cos(a), k === 2 ? 1 : 0.1, Math.sin(a)]); }
  for (let i = 1; i < sides - 1; i++) shape.tri(at(3, 0), at(3, i), at(3, i + 1), col.map(v => v * 1.08), [0, 1, 0]);
}
// a clipped hedge along a line, square with a chamfered top
function hedge(shape, line, w, h, ground, col = LEAF) {
  const L = beside(line, w / 2), R = beside(line, -w / 2), l = beside(line, w / 2 - 0.12), r = beside(line, -w / 2 + 0.12);
  const v = (p, y) => { const q = P(...p); return [q[0], ground(q[0], q[1]) + y, q[1]]; }, dir = (a, b) => { const A = P(...a), B = P(...b); return [B[0] - A[0], 0.01, B[1] - A[1]]; };
  for (let i = 0; i + 1 < line.length; i++) for (const [e, f, o] of [[L, l, R], [R, r, L]]) {
    const out = dir(o[i], e[i]);
    shape.quad(v(e[i], -0.3), v(e[i + 1], -0.3), v(e[i + 1], h - 0.12), v(e[i], h - 0.12), col, out);
    shape.quad(v(e[i], h - 0.12), v(e[i + 1], h - 0.12), v(f[i + 1], h), v(f[i], h), col, [out[0], 1, out[2]]);
    if (e === L) shape.quad(v(l[i], h), v(l[i + 1], h), v(r[i + 1], h), v(r[i], h), col.map(c => c * 1.06), [0, 1, 0]);
  }
  const n = line.length - 1;
  for (const [i, j] of [[0, 1], [n, n - 1]]) shape.quad(v(L[i], -0.3), v(R[i], -0.3), v(r[i], h), v(l[i], h), col, dir(line[j], line[i]));
}

const flatMat = (step) => snowed(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -step, polygonOffsetUnits: -step }));
function layer(group, shape, name, step) {
  if (!shape.p.length) return;
  const mesh = new THREE.Mesh(shape.geometry(), flatMat(step)); mesh.name = name; mesh.renderOrder = step; mesh.receiveShadow = true;
  addDrawnLayer(name, shape.p); group.add(mesh);
}
function solid(group, shape, name, mat) { const m = new THREE.Mesh(shape.geometry(), mat); m.name = name; m.castShadow = m.receiveShadow = true; group.add(m); return m; }

// ---- trees: unit height, planted as instances
function tierTree(tiers, sides, bark, leaf) {
  const s = new Shape(), ring = (r, y, i, turn) => { const a = (i + turn) / sides * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, b = (i + 1) / 5 * 6.2832, q = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r]; s.quad(q(a, 0.017, -0.02), q(b, 0.017, -0.02), q(b, 0.012, 0.3), q(a, 0.012, 0.3), bark, [Math.cos(a + 0.6), 0, Math.sin(a + 0.6)]); }
  tiers.forEach(([y0, r0, y1, r1], k) => {
    const turn = k * 0.37, tone = leaf.map(c => c * (0.88 + 0.16 * k / tiers.length));
    for (let i = 0; i < sides; i++) {
      const a = (i + turn + 0.5) / sides * Math.PI * 2, o = [Math.cos(a), 0.3, Math.sin(a)], j = r => r * (1 + 0.1 * Math.sin(i * 2.4 + k * 1.9)), j2 = r => r * (1 + 0.1 * Math.sin((i + 1) % sides * 2.4 + k * 1.9));
      s.quad(ring(j(r0), y0, i, turn), ring(j2(r0), y0, i + 1, turn), ring(r1, y1, i + 1, turn), ring(r1, y1, i, turn), tone, o);
      s.tri(ring(j(r0), y0, i, turn), ring(j2(r0), y0, i + 1, turn), [0, y0 + 0.02, 0], tone.map(c => c * 0.55), [0, -1, 0]);
    }
  });
  return s.geometry();
}
const firGeometry = () => tierTree(Array.from({ length: 8 }, (_, i) => { const y = 0.1 + i * 0.108; return [y, 0.158 * (1 - i / 8.6), Math.min(1, y + 0.19), i === 7 ? 0.001 : 0.045 * (1 - i / 8)]; }), 8, [0.30, 0.23, 0.18], [0.155, 0.285, 0.185]);
const columnGeometry = () => tierTree([[0.1, 0.15, 0.36, 0.215], [0.36, 0.215, 0.68, 0.15], [0.68, 0.15, 1, 0.012]], 7, [0.34, 0.27, 0.21], [0.31, 0.44, 0.22]);
function plant(near, far, geo, spots, ground, treeMat, name) {
  const mesh = new THREE.InstancedMesh(geo, treeMat, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([u, n, h], i) => { const p = P(u, n), w = h * (1 + 0.12 * Math.sin(u * 3.1 + n)); mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p[0], ground(p[0], p[1]) - 0.1, p[1]), q.setFromAxisAngle(up, u * 1.3 + n), new THREE.Vector3(w, h, w))); });
  mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); near.add(mesh);
  const copy = new THREE.InstancedMesh(geo, treeMat, spots.length); copy.instanceMatrix = mesh.instanceMatrix; copy.name = name; copy.boundingSphere = mesh.boundingSphere; far.add(copy);
}
// [east, out, height]: clear of roads, paths and buildings (tools/campus_look_test.mjs)
export const FIRS_B = [[-25, 0.5, 21], [-30.5, 4.5, 24], [-36, 0.8, 22]];
export const COLUMNS_B = [[21.5, -3.0, 10.5], [29.5, -2.9, 9], [34.6, -2.9, 9.6], [40, -2.9, 8.2]];
export const FIRS_C = [[-25, 0.5, 23], [-30.5, 4.5, 27], [-36, 0.8, 24], [-42, 5, 28], [-49, 1.5, 25]];

export function addGrounds(look, near, far, ground, mat, treeMat) {
  if (look === 'a') { near.add(groundDressing(ground), lamps(ground, near)); return; }
  const lawn = new Shape(), paths = new Shape(), marks = new Shape(), mass = new Shape(), bank = new Shape();
  const line = between(UPPER, -14, 44), edge = 2.95, walk = 1.75, wide = b => between(UPPER, ...b);
  // ---- lawn: from the foot of the walls down to the walk, one even green with a clean edge
  const east = wide([13.9, 44]), west = wide([-24, -13.9]), foot = -6.0;
  drape(lawn, [[13.9, foot], ...beside(east, -(edge + walk - 0.1)), [54.2, 4], [54.2, foot]], ground, 0.05, LAWN);
  drape(lawn, [[-13.9, foot], ...beside(west, -(edge - 0.2)).reverse(), [-46, 8], [-46, foot]], ground, 0.05, LAWN);
  // ---- the walk beside the drive, and the one that curves away round the east end
  drape(paths, band(line, -edge, -(edge + walk)), ground, 0.07, PAVE);
  const a = beside(line, -(edge + walk / 2)).at(-1), round = [a, [48.5, a[1] - 2.2], [52.5, a[1] - 6.5], [55.8, -1], [58, -9], [58.6, -18], [57, -27]];
  drape(paths, band(smooth(round), -0.95, 0.95), ground, 0.07, PAVE);

  // ---- the plaza
  const px = look === 'b' ? 3.62 : 4.6, end = beside(wide([-4, 4]), -(edge + walk)).reduce((m, p) => Math.min(m, p[1]), 99) + 0.4, n0 = 4.15;
  drape(paths, [[-px, n0], [px, n0], [px, end], [-px, end]], ground, 0.075, look === 'b' ? BRICK : [0.50, 0.33, 0.265]);
  const strip = (p, q, w, col) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), o = [-(q[1] - p[1]) / L * w / 2, (q[0] - p[0]) / L * w / 2]; drape(marks, [[p[0] + o[0], p[1] + o[1]], [q[0] + o[0], q[1] + o[1]], [q[0] - o[0], q[1] - o[1]], [p[0] - o[0], p[1] - o[1]]], ground, 0.095, col); };
  if (look === 'b') {
    // the lattice of pale brick: diamonds inside a border, two and a half across
    const b = 0.24, X = px - 0.42, y0 = n0 + 0.5, y1 = end - 0.9, rows = Math.round((y1 - y0) / 2.1), dy = (y1 - y0) / rows, dx = X * 2 / 3;
    strip([-X, y0], [X, y0], b, BUFF); strip([-X, y1], [X, y1], b, BUFF); strip([-X, y0 - b / 2], [-X, y1 + b / 2], b, BUFF); strip([X, y0 - b / 2], [X, y1 + b / 2], b, BUFF);
    for (let i = -rows; i <= 3; i++) for (const s of [1, -1]) {
      let t0 = Math.max(0, -i), t1 = Math.min(rows, 3 - i); if (t1 <= t0) continue;
      strip([s * (-X + (i + t0) * dx), y0 + t0 * dy], [s * (-X + (i + t1) * dx), y0 + t1 * dy], b * 0.85, BUFF);
    }
  } else for (const s of [-1, 1]) strip([s * (px - 0.3), n0], [s * (px - 0.3), end], 0.6, PAVE);

  if (look === 'b') {
    bedsAtDoor(mass, ground, px, end);
    // bark and one low hedge along the east wing, the trees standing in it
    const run = [[19.4, -4.1], [27, -4.1], [35, -4.1], [43, -4.1], [52.5, -4.1]];
    drape(paths, [[18.6, foot], [18.6, -2.0], [53.4, -2.0], [53.4, foot]], ground, 0.065, BARK);
    hedge(mass, dense(run), 1.1, 0.85, ground);
    plant(near, far, columnGeometry(), COLUMNS_B, ground, treeMat, 'campus-columns');
    plant(near, far, firGeometry(), FIRS_B, ground, treeMat, 'campus-firs');
    // the bank between the drives: two beds of low evergreen, bark between them, the walk down to Larson Hall
    for (const [u0, u1] of [[-15, 12], [17, 43]]) planted(bank, u0, u1, 0.55, COVER, ground);
    drape(paths, bankShape(12.5, 16.5, 0.5), ground, 0.06, BARK);
    near.add(lamps(ground, near, [[-4.5, 5.0], [4.5, 5.0], [-4.5, end - 0.7], [4.5, end - 0.7], [-16, 11.5], [16, 9.5]]));
  } else {
    planted(bank, -15, 43, 0.5, COVER_C, ground);
    plant(near, far, firGeometry(), FIRS_C, ground, treeMat, 'campus-firs');
    near.add(lamps(ground, near));
  }
  layer(near, lawn, 'campus-lawn', 1); layer(near, paths, 'campus-walks', 2); layer(near, marks, 'campus-pattern', 3);
  if (mass.p.length) solid(near, mass, 'campus-planting', mat);
  const b = solid(near, bank, 'campus-bank', mat); far.add(new THREE.Mesh(b.geometry, mat));
}
const dense = line => line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2)); return Array.from({ length: k }, (_, j) => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); });
const smooth = pts => new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(30).map(p => [p.x, p.y]);
const bankShape = (u0, u1, gap) => [...beside(between(UPPER, u0, u1), 2.95 + gap), ...beside(between(LOWER, u0, u1), -(2.95 + gap)).reverse()];
function planted(shape, u0, u1, h, col, ground) { const un = bankShape(u0, u1, 0.7); drape(shape, un, ground, h, col); skirt(shape, un, ground, h, col.map(c => c * 0.9)); }

// Raised beds either side of the plaza: a curved tan wall, brick beside the plaza with a pier at the end, clipped evergreens
function bedsAtDoor(s, ground, px, end) {
  const floor = (() => { const q = P(0, 2); return ground(q[0], q[1]); })(), top = floor - 0.12, n1 = end - 1.3;
  for (const k of [-1, 1]) {
    const inner = px + 0.02, curve = Array.from({ length: 13 }, (_, i) => { const t = i / 12 * Math.PI / 2; return [k * (inner + 9.7 * Math.sin(t)), 1.4 + (n1 - 1.4) * Math.cos(t)]; });
    const v = (p, y) => { const q = P(...p); return [q[0], y, q[1]]; }, low = p => { const q = P(...p); return Math.min(ground(q[0], q[1]), top) - 0.3; };
    const out = (p, c = [k * inner, 1.4]) => { const a = P(...p), b = P(...c); return [a[0] - b[0], 0, a[1] - b[1]]; };
    const mid = [k * (inner + 4), 5], cover = COVER.map(c => c * 0.92);
    const inside = curve.map(p => [p[0] + (mid[0] - p[0]) * 0.045, p[1] + (mid[1] - p[1]) * 0.045]);
    for (let i = 0; i < 12; i++) {
      const p = curve[i], q = curve[i + 1];
      s.quad(v(p, low(p)), v(q, low(q)), v(q, top + 0.12), v(p, top + 0.12), WALL, out([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]));
      s.quad(v(p, top + 0.12), v(q, top + 0.12), v(inside[i + 1], top + 0.12), v(inside[i], top + 0.12), WALL.map(c => c * 1.06), [0, 1, 0]);
      s.tri(v(mid, top), v(inside[i], top), v(inside[i + 1], top), cover, [0, 1, 0]);
    }
    s.tri(v(mid, top), v(inside[0], top), v([k * inner, 1.4], top), cover, [0, 1, 0]); s.tri(v(mid, top), v(inside[12], top), v([k * inner, 1.4], top), cover, [0, 1, 0]);
    // brick side toward the plaza, stone cap, and the square pier
    const toPlaza = [-U[0] * k, 0, -U[1] * k], w = 0.34, W = k * inner, I = k * (inner + w), brick = [0.74, 0.53, 0.37];
    s.quad(v([W, 4.3], low([W, 4.3])), v([W, n1], low([W, n1])), v([W, n1], top + 0.32), v([W, 4.3], top + 0.32), brick, toPlaza);
    s.quad(v([I, 4.3], top - 0.1), v([I, n1], top - 0.1), v([I, n1], top + 0.32), v([I, 4.3], top + 0.32), brick, toPlaza.map(c => -c));
    s.quad(v([W, 4.3], top + 0.32), v([W, n1], top + 0.32), v([I, n1], top + 0.32), v([I, 4.3], top + 0.32), STONE, [0, 1, 0]);
    const c = [k * (inner + 0.3), n1 + 0.1], r = 0.42, ring = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => [c[0] + a, c[1] + b]);
    ring.forEach((p, i) => { const q = ring[(i + 1) % 4]; s.quad(v(p, low(p) - 0.6), v(q, low(q) - 0.6), v(q, top + 0.55), v(p, top + 0.55), brick, out([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], c)); });
    s.quad(...ring.map(p => v(p, top + 0.55)), STONE, [0, 1, 0]);
    for (const [u, n, rad, h] of [[6.5, 5.0, 1.75, 2.1], [10.3, 4.6, 1.7, 1.9], [6.7, 8.9, 1.7, 1.75], [10.0, 7.9, 1.5, 1.55]]) clipped(s, u * k, n, rad, h, ground, top);
  }
}
