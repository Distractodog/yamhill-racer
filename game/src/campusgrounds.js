// The grounds of the campus looks (campuslook.js). Coordinates: u metres east along the front, n metres out from the doors.
//   a: today's plaza and lamps, nothing else
//   b: the grounds as they are kept today: patterned plaza between raised beds, concrete walks, mown lawn, clipped evergreens
//   c: the building alone on its hill: nothing planted at the walls, tall firs at both ends, dry meadow on the bank below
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
const LAWN = [0.42, 0.53, 0.25], PAVE = [0.74, 0.73, 0.69], BRICK = [0.56, 0.33, 0.25], BUFF = [0.75, 0.62, 0.47], BARK = [0.41, 0.30, 0.225];
const LEAF = [0.24, 0.35, 0.18], COVER = [0.27, 0.36, 0.19], MEADOW = [0.66, 0.61, 0.36], WALL = [0.78, 0.68, 0.52], STONE = [0.90, 0.865, 0.785];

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
        if (Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) > 1e-4) shape.tri(v(A), v(B), v(C), typeof col === 'function' ? col(x, z) : col, [0, 1, 0]);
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
// a line beside another that runs east: positive = downhill of it, away from the building
function beside(line, d) {
  return line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d]; });
}
const band = (line, d0, d1) => [...beside(line, d0), ...beside(line, d1).reverse()];
const between = (line, u0, u1) => {     // the stretch from u0 to u1 of a line that runs east
  const cut = u => { const i = line.findIndex(p => p[0] >= u); if (i <= 0) return line[i < 0 ? line.length - 1 : 0]; const a = line[i - 1], b = line[i], t = (u - a[0]) / (b[0] - a[0]); return [u, a[1] + (b[1] - a[1]) * t]; };
  return [cut(u0), ...line.filter(p => p[0] > u0 + 0.3 && p[0] < u1 - 0.3), cut(u1)];
};
// The two drives below the front (map data, west to east)
const UPPER = [[-563, 426], [-557, 422], [-549, 420], [-541, 419], [-533, 418], [-526, 415], [-519, 412], [-512, 408], [-505, 404], [-497, 402], [-489, 401], [-481, 400], [-474, 400], [-466, 399], [-458, 399], [-450, 398.4], [-442, 398]].map(toUN);
const LOWER = [[-552, 443], [-544, 440], [-536, 438], [-529, 436], [-521, 433], [-514, 430], [-506, 427], [-499, 425], [-491, 423], [-483, 421], [-475, 419], [-468, 417], [-460, 416], [-452, 415], [-444, 413.6], [-436, 411.5]].map(toUN);

// a clipped evergreen: a many-sided block, flat on top
function clipped(shape, u, n, r, h, ground, base = null, col = LEAF, sides = 11) {
  const c = P(u, n), y0 = base ?? ground(c[0], c[1]), rings = [[0.8, -0.3], [1, h * 0.36], [0.86, h * 0.72], [0.5, h * 0.97]], turn = u * 1.7 + n;
  const at = (k, i) => { const a = turn + i / sides * Math.PI * 2; return [c[0] + Math.cos(a) * r * rings[k][0], y0 + rings[k][1], c[1] + Math.sin(a) * r * rings[k][0]]; };
  for (let k = 0; k < 3; k++) for (let i = 0; i < sides; i++) { const a = turn + (i + 0.5) / sides * Math.PI * 2; shape.quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i), col, [Math.cos(a), k === 2 ? 1.4 : k * 0.4, Math.sin(a)]); }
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
function layer(group, shape, name, step, far = null) {
  if (!shape.p.length) return;
  const mesh = new THREE.Mesh(shape.geometry(), flatMat(step)); mesh.name = name; mesh.renderOrder = step; mesh.receiveShadow = true;
  addDrawnLayer(name, shape.p); group.add(mesh);
  if (far) { const copy = new THREE.Mesh(mesh.geometry, mesh.material); copy.name = name; copy.renderOrder = step; far.add(copy); }     // seen from across the valley too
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
// an upright leafy tree: an uneven, many-faced crown, widest a third of the way up
function columnGeometry() {
  const s = new Shape(), sides = 8, bark = [0.34, 0.27, 0.21], leaf = [0.29, 0.41, 0.20], rings = [[0.13, 0.07], [0.24, 0.165], [0.4, 0.195], [0.57, 0.165], [0.74, 0.115], [0.89, 0.055]];
  const q = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, b = (i + 1) / 5 * 6.2832; s.quad(q(a, 0.017, -0.02), q(b, 0.017, -0.02), q(b, 0.012, 0.24), q(a, 0.012, 0.24), bark, [Math.cos(a + 0.6), 0, Math.sin(a + 0.6)]); }
  const v = (k, i) => { i %= sides; const [y, r] = rings[k], j = Math.sin(i * 2.7 + k * 5.1), a = (i + k * 0.5 + 0.18 * j) / sides * Math.PI * 2; return q(a, r * (1 + 0.17 * j), y + 0.022 * Math.sin(i * 4.3 + k * 2)); };
  const tone = (k, i) => leaf.map(c => c * (0.88 + 0.045 * k + 0.07 * Math.sin(i * 3.7 + k * 2.2)));
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) {
    const a = v(k, i), b = v(k, i + 1), c = v(k + 1, i + 1), d = v(k + 1, i), out = [a[0] + b[0] + c[0] + d[0], 0.05, a[2] + b[2] + c[2] + d[2]];
    s.tri(a, b, d, tone(k, i), out); s.tri(b, c, d, tone(k, i + 0.5), out);
  }
  for (let i = 0; i < sides; i++) { s.tri(v(0, i), v(0, i + 1), [0, 0.1, 0], leaf.map(c => c * 0.6), [0, -1, 0]); s.tri(v(5, i), v(5, i + 1), [0.01, 1, 0], tone(5, i), [Math.cos((i + 3) / sides * 6.28), 1, Math.sin((i + 3) / sides * 6.28)]); }
  return s.geometry();
}
function plant(near, far, geo, spots, ground, treeMat, name) {
  const mesh = new THREE.InstancedMesh(geo, treeMat, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([u, n, h], i) => { const p = P(u, n), w = h * (1 + 0.12 * Math.sin(u * 3.1 + n)); mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p[0], ground(p[0], p[1]) - 0.1, p[1]), q.setFromAxisAngle(up, u * 1.3 + n), new THREE.Vector3(w, h, w))); });
  mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); near.add(mesh);
  const copy = new THREE.InstancedMesh(geo, treeMat, spots.length); copy.instanceMatrix = mesh.instanceMatrix; copy.name = name; copy.boundingSphere = mesh.boundingSphere; far.add(copy);
}
// [east, out, height]: clear of roads, paths and buildings (tools/campus_look_test.mjs)
export const FIRS_B = [[-25, 0.5, 21], [-30.5, 4.5, 24], [-36, 0.8, 22]];
export const COLUMNS_B = [[21.5, -2.9, 10.5], [31.2, -2.8, 8.6], [36.4, -2.8, 9.4], [41.6, -2.8, 7.8]];
export const FIRS_C = [[-25, 0.5, 23], [-30.5, 4.5, 27], [-36, 0.8, 24], [-42, 5, 28], [-49, 1.5, 25], [62, -13, 24], [67.5, -4, 28], [72, 4, 23], [76, -9, 27], [83, -1, 25]];

export function addGrounds(look, near, far, ground, mat, treeMat) {
  if (look === 'a') { near.add(groundDressing(ground), lamps(ground, near)); return; }
  const lawn = new Shape(), paths = new Shape(), marks = new Shape(), mass = new Shape(), bank = new Shape();
  const line = between(UPPER, -14, 44), edge = 2.95, walk = 1.75, wide = b => between(UPPER, ...b);
  // ---- lawn: from the foot of the walls down to the walk, one even green with a clean edge
  const px = look === 'b' ? 3.62 : 4.6, east = wide([3.7, 44]), west = wide([-24, -3.7]), foot = -6.0;
  const right = [[3.7, 0], ...beside(east, -(edge + walk - 0.1)), [54.2, 4], [54.2, foot], [13.9, foot], [13.7, 0]], left = [[-3.7, 0], ...beside(west, -(edge - 0.2)).reverse(), [-46, 8], [-46, foot], [-13.9, foot], [-13.7, 0]];
  if (look === 'b') for (const un of [right, left]) mown(lawn, un, ground); else for (const un of [right, left]) drape(lawn, un, ground, 0.05, (x, z) => { const k = 1 + 0.02 * Math.sin(x * 0.19 + z * 0.11); return LAWN.map(c => c * k); });
  // ---- the walk beside the drive, and the one that curves away round the east end
  drape(paths, band(line, -edge, -(edge + walk)), ground, 0.07, PAVE);
  const a = beside(line, -(edge + walk / 2)).at(-1), round = [a, [48.5, a[1] - 2.2], [52.5, a[1] - 6.5], [55.8, -1], [58, -9], [58.6, -18], [57, -27]];
  drape(paths, band(smooth(round), -0.95, 0.95), ground, 0.07, PAVE);

  // ---- the plaza
  const end = beside(wide([-4, 4]), -(edge + walk)).reduce((m, p) => Math.min(m, p[1]), 99) + 0.4, n0 = 3.7;
  drape(paths, [[-px - 0.2, n0], [px + 0.2, n0], [px + 0.2, end], [-px - 0.2, end]], ground, 0.075, look === 'b' ? BRICK : [0.50, 0.33, 0.265]);
  const strip = (p, q, w, col) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), o = [-(q[1] - p[1]) / L * w / 2, (q[0] - p[0]) / L * w / 2]; drape(marks, [[p[0] + o[0], p[1] + o[1]], [q[0] + o[0], q[1] + o[1]], [q[0] - o[0], q[1] - o[1]], [p[0] - o[0], p[1] - o[1]]], ground, 0.095, col); };
  if (look === 'b') {
    // the lattice of pale brick: diamonds inside a border, two and a half across
    const b = 0.24, X = px - 0.42, y0 = n0 + 0.95, y1 = end - 0.9, rows = Math.round((y1 - y0) / 2.1), dy = (y1 - y0) / rows, dx = X * 2 / 3;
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
    // the bank between the drives: bark, a few wide low evergreen beds, and the steps down to Larson Hall
    drape(paths, bankShape(-15, 35.4, 0.35), ground, 0.06, BARK);
    for (const [u, half, t, wide] of BEDS) spread(bank, u, half, t, wide, ground);
    steps(bank, 37, ground);
    // the Gym's concrete walk: from the doors round the brick corner
    drape(paths, GYM_WALK.map(toUN), ground, 0.07, PAVE);
    near.add(lamps(ground, near, [[-4.5, 5.0], [4.5, 5.0], [-16, 11.5], [16, 9.5]]));
  } else {
    // dry meadow from drive to drive, its tone shifting a little from one fold of the hill to the next
    drape(paths, bankShape(-15, 60, 0.2), ground, 0.06, (x, z) => { const k = 1 + 0.045 * Math.sin(x * 0.21 + z * 0.13) + 0.03 * Math.sin(x * 0.07 - z * 0.31); return [MEADOW[0] * k, MEADOW[1] * k, MEADOW[2] * k]; });
    plant(near, far, firGeometry(), FIRS_C, ground, treeMat, 'campus-firs');
    near.add(lamps(ground, near));
  }
  layer(near, lawn, 'campus-lawn', 1, far); layer(near, paths, 'campus-walks', 2, far); layer(near, marks, 'campus-pattern', 3);
  if (mass.p.length) solid(near, mass, 'campus-planting', mat);
  if (bank.p.length) { const b = solid(near, bank, 'campus-bank', mat); far.add(new THREE.Mesh(b.geometry, mat)); }
}
const dense = line => line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2)); return Array.from({ length: k }, (_, j) => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); });
const smooth = pts => new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(30).map(p => [p.x, p.y]);
const bankShape = (u0, u1, gap) => [...beside(between(UPPER, u0, u1), 2.95 + gap), ...beside(between(LOWER, u0, u1), -(2.95 + gap)).reverse()];
// lawn in mowing stripes, two greens that differ by a hair
function mown(shape, un, ground) {
  const u0 = Math.min(...un.map(p => p[0])), u1 = Math.max(...un.map(p => p[0])), w = 2.6;
  for (let u = u0, i = 0; u < u1; u += w, i++) { const cut = strip(strip(un, u, 1), u + w, -1); if (cut.length > 2) drape(shape, cut, ground, 0.05, LAWN.map(c => c * (i % 2 ? 1.028 : 0.972))); }
}
// the part of an outline on one side of a line across the front
function strip(un, u, side) {
  const out = [], s = p => (p[0] - u) * side;
  un.forEach((p, i) => { const q = un[(i + 1) % un.length], a = s(p), b = s(q); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) { const f = a / (a - b); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } });
  return out;
}
// one wide, low evergreen bed on the bank. u: its middle, half: half its length, t: 0 at the upper drive .. 1 at the lower, wide: half its width in the same measure
const BEDS = [[-8, 6.5, 0.55, 0.34], [9, 8.5, 0.42, 0.33], [25, 7.4, 0.55, 0.32]];
function spread(shape, u, half, t, wide, ground) {
  const at = (r, a) => { const k = r * (1 + 0.08 * Math.sin(a * 3 + u) + 0.03 * Math.sin(a * 5 + u * 2)), uu = u + Math.cos(a) * half * k, tt = t + Math.sin(a) * wide * k, line = v => between(v, uu - 0.01, uu)[0][1], hi = line(UPPER) + 3.2, lo = line(LOWER) - 3.2; return [uu, hi + (lo - hi) * tt]; };
  // a low mat with a sloping edge. The top is cut along the hill's own folds, so nothing pokes through
  const n = 30, h = 0.42, ring = k => Array.from({ length: n }, (_, i) => at(k, i / n * Math.PI * 2)), out = ring(1), top = ring(0.93), under = ring(0.89);     // (the edge runs on a little under the top: no gap between them)
  const tone = (x, z) => { const k = 1 + 0.06 * Math.sin(x * 0.9 + z * 1.7) + 0.03 * Math.sin(x * 2.1 - z); return COVER.map(c => c * k); };
  drape(shape, top, ground, h, tone);
  const v = (p, y) => { const q = P(...p); return [q[0], ground(q[0], q[1]) + y, q[1]]; };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; shape.quad(v(out[i], -0.08), v(out[j], -0.08), v(under[j], h - 0.02), v(under[i], h - 0.02), COVER.map(c => c * (0.9 + 0.05 * Math.sin(i * 2.1))), [0, 1, 0]); }
}
// plain concrete steps straight down the bank at u, laid on the slope
function steps(shape, u, ground) {
  const w = 1.0, n0 = between(UPPER, u - 0.01, u)[0][1] + 3.0, n1 = between(LOWER, u - 0.01, u)[0][1] - 3.0, k = Math.round((n1 - n0) / 0.62), go = (n1 - n0) / k;
  const h = n => Math.max(...[-w, 0, w].map(o => ground(...P(u + o, n)))), v = (o, n, y) => { const q = P(u + o, n); return [q[0], y, q[1]]; };
  for (let i = 0; i < k; i++) {
    const a = n0 + i * go, b = a + go, y = Math.max(h(a), h(b)) + 0.07, next = i + 1 < k ? Math.max(h(b), h(b + go)) + 0.07 : h(b) - 0.2, c = i % 2 ? PAVE : PAVE.map(q => q * 0.97);
    shape.quad(v(-w, a, y), v(w, a, y), v(w, b, y), v(-w, b, y), c, [0, 1, 0]);
    if (y - next > 0.01) shape.quad(v(-w, b, y), v(w, b, y), v(w, b, next), v(-w, b, next), PAVE.map(q => q * 0.8), [N[0], 0, N[1]]);
    for (const s of [-1, 1]) shape.quad(v(s * w, a, y), v(s * w, b, y), v(s * w, b, y - 0.8), v(s * w, a, y - 0.8), PAVE.map(q => q * 0.86), [U[0] * s, 0, U[1] * s]);
  }
}
// world x, z: the slab at the Gym's doors and the walk that turns the brick corner (school photo)
const GYM_WALK = [[-515.6, 202.15], [-515.6, 208.2], [-520.5, 208.2], [-524.6, 206.6], [-527.8, 203.2], [-529.2, 198], [-529.2, 188], [-527.3, 188], [-527.3, 197.4], [-526.2, 201], [-523.8, 203.8], [-521.4, 204.9], [-520.8, 202.15]];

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
    for (const [u, n, rad, h] of [[7.5, 4.7, 1.75, 2.0], [11.0, 4.3, 1.45, 1.7], [8.0, 8.4, 1.55, 1.65], [10.3, 6.9, 1.05, 1.35]]) clipped(s, u * k, n, rad, h, ground, top);
  }
}
