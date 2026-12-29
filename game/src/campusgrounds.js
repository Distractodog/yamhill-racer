// The grounds of the Main Building and Larson Hall: patterned plaza between raised beds, concrete walks, mown lawn, clipped
// evergreens. Where things stand, and what of it is solid, is in campusplan.js (u metres east along the front, n metres out).
// Everything that lies on the ground is cut along the terrain's own triangles, so it hugs the hill without gaps.
import * as THREE from '../vendor/three/three.module.js';
import { snowed, weathered } from './groundlook.js';
import { addLampPools, nightAttribute } from './nightlights.js';
import { addDrawnLayer } from './drawnlayers.js';
import { ENTRANCE, toWorld as P, toPlan, beside, between, UPPER, LOWER, EDGE, WALK, PLAZA, BED, HEDGE, BANK_STEPS, bankSteps } from './campusplan.js';
import { lamps } from './campusprops.js';
import { REAL } from './look/look.js';
import { as } from './look/wallkinds.js';
import { campusLook } from './campusmodel.js';

const { U, N } = ENTRANCE;
const LAWN = [0.42, 0.53, 0.25], PAVE = [0.74, 0.73, 0.69], BRICK = [0.56, 0.33, 0.25], BUFF = [0.75, 0.62, 0.47], BARK = [0.41, 0.30, 0.225];
const LEAF = [0.24, 0.35, 0.18], COVER = [0.25, 0.33, 0.175], WALL = [0.78, 0.68, 0.52], STONE = [0.90, 0.865, 0.785];

const _c = new THREE.Color();
const lin = c => { _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; };
class Shape {
  constructor() { this.p = []; this.c = []; this.kind = []; }
  tri(a, b, c, col, want) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if ((u[1] * v[2] - u[2] * v[1]) * want[0] + (u[2] * v[0] - u[0] * v[2]) * want[1] + (u[0] * v[1] - u[1] * v[0]) * want[2] < 0) [b, c] = [c, b];
    const k = lin(col); this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(...k);
    if (REAL) { const f = col === PAVE ? 2 : col === BRICK || col === BUFF ? 3 : col === BARK ? 4 : 1; this.kind.push(f, f, f); }      // look/campusflat.js FLAT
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
const band = (line, d0, d1) => [...beside(line, d0), ...beside(line, d1).reverse()];

// a clipped evergreen: a many-sided block, flat on top
function clipped(shape, u, n, r, h, y0, col = LEAF, sides = 11) {
  const c = P(u, n), rings = [[0.8, -0.3], [1, h * 0.36], [0.86, h * 0.72], [0.5, h * 0.97]], turn = u * 1.7 + n;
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

export const groundsMaterial = (step) => (REAL ? m => weathered(m, 'flat') : snowed)(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -step, polygonOffsetUnits: -step }));
function layer(group, shape, name, step, far = null, laid = null) {
  if (!shape.p.length) return;
  const mesh = new THREE.Mesh(laid ? laid(shape) : shape.geometry(), groundsMaterial(step)); mesh.name = name; mesh.renderOrder = step; mesh.receiveShadow = true;
  addDrawnLayer(name, shape.p); group.add(mesh);
  if (far) { const copy = new THREE.Mesh(mesh.geometry, mesh.material); copy.name = name; copy.renderOrder = step; copy.receiveShadow = true; far.add(copy); }     // seen from across the valley too; shadows as near by: a second shader is a long frame when the campus comes into view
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
// the trees of campusplan.js, unit height: [fir, leafy]. Drawn, felled and grown back with the tile's other trees (world.js)
export const plantedGeometries = () => [firGeometry(), columnGeometry()];

// real: the detailed look's parts (look/campus.js)
export function addGrounds(near, far, ground, mat, real = null) {
  const lawn = new Shape(), paths = new Shape(), marks = new Shape(), mass = new Shape(), stairs = new Shape();
  const line = between(UPPER, -14, 44), { half, from, to } = PLAZA;
  // ---- lawn: from the foot of the walls down to the walk, one even green with a clean edge
  // the walk's middle: beside the drive, then in one bend round the east end; the lawn ends at it all the way
  const middle = beside(line, -(EDGE + WALK / 2)), a = middle.at(-1), bend = middle.findLastIndex(p => p[0] < a[0] - 1.5);
  const walk = [...middle.slice(0, bend + 1), ...smooth([middle[bend], [a[0] - 0.4, a[1] + 0.1], [48.5, a[1] - 2.2], [52.5, a[1] - 6.5], [55.8, -1], [58, -9], [58.6, -18], [57, -27]]).slice(1)];
  const west = between(UPPER, -24, -3.7), foot = -6.0, inner = beside(walk, -(WALK / 2 - 0.1)).filter(p => p[0] > 3.7 && p[1] > foot);
  const right = [[3.7, 0], [3.7, beside(between(UPPER, 3.7, 44), -(EDGE + WALK - 0.1))[0][1]], ...inner, [inner.at(-1)[0], foot], [13.9, foot], [13.7, 0]], left = [[-3.7, 0], ...beside(west, -(EDGE - 0.7)).reverse(), [-46, 8], [-46, foot], [-13.9, foot], [-13.7, 0]];
  for (const un of [right, left]) mown(lawn, un, ground);
  drape(paths, band(walk, -WALK / 2, WALK / 2), ground, 0.07, PAVE);

  // ---- the plaza: brick with a lattice of pale brick, diamonds inside a border, two and a half across
  drape(paths, [[-half - 0.2, from], [half + 0.2, from], [half + 0.2, to], [-half - 0.2, to]], ground, 0.075, BRICK);
  const stripe = (p, q, w) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), o = [-(q[1] - p[1]) / L * w / 2, (q[0] - p[0]) / L * w / 2]; drape(marks, [[p[0] + o[0], p[1] + o[1]], [q[0] + o[0], q[1] + o[1]], [q[0] - o[0], q[1] - o[1]], [p[0] - o[0], p[1] - o[1]]], ground, 0.095, BUFF); };
  const b = 0.24, X = half - 0.42, y0 = from + 0.95, y1 = to - 0.9, rows = Math.round((y1 - y0) / 2.1), dy = (y1 - y0) / rows, dx = X * 2 / 3;
  stripe([-X, y0], [X, y0], b); stripe([-X, y1], [X, y1], b); stripe([-X, y0 - b / 2], [-X, y1 + b / 2], b); stripe([X, y0 - b / 2], [X, y1 + b / 2], b);
  for (let i = -rows; i <= 3; i++) for (const s of [1, -1]) {
    const t0 = Math.max(0, -i), t1 = Math.min(rows, 3 - i); if (t1 <= t0) continue;
    stripe([s * (-X + (i + t0) * dx), y0 + t0 * dy], [s * (-X + (i + t1) * dx), y0 + t1 * dy], b * 0.85);
  }
  if (!real) bedsAtDoor(mass, ground);

  // bark and one low hedge along the east wing, the trees standing in it
  drape(paths, [[18.6, foot], [18.6, -2.0], [53.4, -2.0], [53.4, foot]], ground, 0.065, BARK);
  if (!real) hedge(mass, dense([[HEDGE.u0, HEDGE.n], [HEDGE.u1, HEDGE.n]]), HEDGE.w, HEDGE.h, ground);
  // the Gym's concrete walk: from the doors round the brick corner
  drape(paths, GYM_WALK.map(toPlan), ground, 0.07, PAVE);
  // Larson Hall: steps down the bank, and across the lower drive a path to the doors with a strip of paving along the terrace
  let flight = null; steps(stairs, paths, ground, f => { flight = f; });
  for (const un of LARSON_WALK) drape(paths, un.map(toPlan), ground, 0.07, PAVE);

  const posts = [[-4.5, 5.0], [4.5, 5.0], [-16, 11.5], [16, 9.5]];
  if (real) {      // the same things from look/campusthings.js, in one mesh near by and the plain ones far off
    const K = new real.Kit({ night: true }), F = new real.Kit({ night: true }), S = new real.Kit(), { things: T, kit } = real, low = [[HEDGE.u0, HEDGE.n], [HEDGE.u1, HEDGE.n]];
    // in small steps, one after another (look/campus.js)
    real.jobs.push(() => T.beds(K, kit, P, { BED, ENTRANCE }, ground), () => T.hedge(K, kit, dense(low).map(p => { const [x, z] = P(...p); return [x, ground(x, z), z]; }), HEDGE.w, HEDGE.h), () => T.bank(K, kit, flight), () => T.courtyard(K, kit, real.court, ground),
      () => { bedsAtDoor(F, ground); hedge(F, dense(low), HEDGE.w, HEDGE.h, ground); T.bank(F, null, flight); },
      // what casts the shadows: simple copies too, with the lamps and the courtyard
      () => { bedsAtDoor(S, ground); hedge(S, dense(low), HEDGE.w, HEDGE.h, ground); for (const p of posts) { const [x, z] = P(...p); T.lampPost(S, [x, ground(x, z), z], 10, false); } T.courtyard(S, null, real.court, ground); });
    addLampPools(near, posts.map(p => { const [x, z] = P(...p); T.lampPost(K, [x, ground(x, z), z]); return { x, z }; }), ground);
    const along = [...walk], laid = s => real.flats(s.p, s.c, s.kind, (x, z, kind) => { const [u, n] = toPlan([x, z]); return kind === 2 ? beat(along, u, n) : [u, n]; }, ground);
    real.jobs.push(() => layer(near, lawn, 'campus-lawn', 1, far, laid), () => layer(near, paths, 'campus-walks', 2, far, laid), () => layer(near, marks, 'campus-pattern', 3, null, laid));
    for (const [g, k] of [[near, K], [far, F]]) real.jobs.push(() => { const m = new THREE.Mesh(k.geometry(), mat); m.name = 'campus-planting'; m.receiveShadow = true; g.add(m); if (g === near) g.add(real.caster(m, { geometry: S.geometry() })); });
    return;
  }
  near.add(lamps(ground, near, posts));
  layer(near, lawn, 'campus-lawn', 1, far); layer(near, paths, 'campus-walks', 2, far); layer(near, marks, 'campus-pattern', 3);
  solid(near, mass, 'campus-planting', mat);
  const s = solid(near, stairs, 'campus-steps', mat); const copy = new THREE.Mesh(s.geometry, mat); copy.receiveShadow = true; far.add(copy);
}
// how far across and along a walk a place lies; away from it just where it is
function beat(line, u, n) {
  let best = 3, at = [u, n], run = 0;
  for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (n - a[1]) * dy) / L / L)), d = Math.hypot(u - a[0] - dx * t, n - a[1] - dy * t); if (d < best) { best = d; at = [((u - a[0]) * dy - (n - a[1]) * dx) / L, run + L * t]; } run += L; }
  return at;
}
const dense = line => line.flatMap((p, i) => { const q = line[i + 1]; if (!q) return [p]; const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2)); return Array.from({ length: k }, (_, j) => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); });
const smooth = pts => new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(30).map(p => [p.x, p.y]);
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
// Plain concrete steps straight down the bank, a walk where the ground is nearly level. Every step has the same rise: a new
// tread where the ground has dropped by it, so the hill itself, which is what the wheels touch, is just below the treads.
function steps(shape, walks, ground, tell) {
  const { half: w, rise } = BANK_STEPS, { length, at, d, end } = bankSteps, g = (s, o) => ground(...P(...at(s, o)));
  const h = s => Math.max(g(s, -w), g(s, 0), g(s, w)), v = (o, s, y) => { const q = P(...at(s, o)); return [q[0], y, q[1]]; };
  let s0 = 0, s1 = length; while (s0 < s1 && h(s0) - h(s0 + 1) < 0.2) s0 += 0.05; while (s1 > s0 && h(s1 - 1) - h(s1) < 0.2) s1 -= 0.05;
  const count = Math.round((h(s0) - h(s1)) / rise), drop = (h(s0) - h(s1)) / count, cuts = [s0];
  for (let s = s0; cuts.length < count; s += 0.01) if (h(s) <= h(s0) - drop * cuts.length) cuts.push(s);
  cuts.push(s1);
  drape(walks, [at(end(-w, false), -w), at(end(w, false), w), at(s0, w), at(s0, -w)], ground, 0.07, PAVE);
  drape(walks, [at(s1, -w), at(s1, w), at(end(w, true), w), at(end(-w, true), -w)], ground, 0.07, PAVE);
  const across = [U[0] * d[1] - N[0] * d[0], 0, U[1] * d[1] - N[1] * d[0]], down = [U[0] * d[0] + N[0] * d[1], 0, U[1] * d[0] + N[1] * d[1]];
  tell?.({ w, cuts, top: h(s0) + 0.07, drop, at: (s, o) => P(...at(s, o)), down: [down[0], down[2]], across: [across[0], across[2]] });
  for (let i = 0; i < count; i++) {
    const a = cuts[i], b = cuts[i + 1], y = h(s0) + 0.07 - drop * i, next = i + 1 < count ? y - drop : y - drop - 0.3;
    shape.quad(v(-w, a, y), v(w, a, y), v(w, b, y), v(-w, b, y), i % 2 ? PAVE : PAVE.map(q => q * 0.97), [0, 1, 0]);
    shape.quad(v(-w, b, y), v(w, b, y), v(w, b, next), v(-w, b, next), PAVE.map(q => q * 0.8), down);
    for (const k of [-1, 1]) shape.quad(v(k * w, a, y), v(k * w, b, y), v(k * w, b, y - 0.8), v(k * w, a, y - 0.8), PAVE.map(q => q * 0.86), across.map(q => q * k));
  }
}
// world x, z: the slab at the Gym's doors and the walk that turns the brick corner (school photo)
const GYM_WALK = [[-515.6, 202.15], [-515.6, 208.2], [-520.5, 208.2], [-524.6, 206.6], [-527.8, 203.2], [-529.2, 198], [-529.2, 188], [-527.3, 188], [-527.3, 197.4], [-526.2, 201], [-523.8, 203.8], [-521.4, 204.9], [-520.8, 202.15]];
// s: metres down the hill from the middle of Larson Hall, e: metres to its east side
const larson = (s, e) => [-459.7 + 0.2656 * s + 0.9641 * e, 439 + 0.9641 * s - 0.2656 * e];
// where the lower drive's edge is, e metres to the side
const kerb = e => { let s = -21; for (let k = 0; k < 8; k++) { const [u, n] = toPlan(larson(s, e)); s += between(LOWER, u - 0.01, u)[0][1] + EDGE - n; } return s; };
const LARSON_WALK = [[[kerb(-3.7), -3.7], [kerb(-1.1), -1.1], [-17.4, -1.1], [-17.4, -3.7]], [[-17.4, -8.2], [-17.4, 8.2], [-15.8, 8.2], [-15.8, -8.2]]].map(un => un.map(p => larson(...p)));

// Raised beds either side of the plaza: a curved tan wall, brick beside the plaza with a pier at the end, clipped evergreens
function bedsAtDoor(s, ground) {
  const { inner, n0, n1, rim, soil, brick: B, pier, shrubs } = BED, floor = ground(...P(0, 2)), top = floor + soil, edge = floor + rim, brick = [0.74, 0.53, 0.37];
  for (const k of [-1, 1]) {
    const curve = BED.curve.map(([u, n]) => [u * k, n]), corner = [k * inner, n0], mid = [k * (inner + 4), 5];
    const v = (p, y) => { const q = P(...p); return [q[0], y, q[1]]; }, low = p => { const q = P(...p); return Math.min(ground(q[0], q[1]), top) - 0.3; };
    const out = (p, c = corner) => { const a = P(...p), b = P(...c); return [a[0] - b[0], 0, a[1] - b[1]]; };
    const inside = curve.map(p => [p[0] + (mid[0] - p[0]) * 0.045, p[1] + (mid[1] - p[1]) * 0.045]);
    for (let i = 0; i < 12; i++) {
      const p = curve[i], q = curve[i + 1];
      s.quad(v(p, low(p)), v(q, low(q)), v(q, edge), v(p, edge), WALL, out([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]));
      s.quad(v(p, edge), v(q, edge), v(inside[i + 1], edge), v(inside[i], edge), WALL.map(c => c * 1.06), [0, 1, 0]);
      s.tri(v(mid, top), v(inside[i], top), v(inside[i + 1], top), COVER, [0, 1, 0]);
    }
    for (const p of [inside[0], inside[12]]) s.tri(v(mid, top), v(p, top), v(corner, top), COVER, [0, 1, 0]);
    // brick side toward the plaza, stone cap, and the square pier
    const toPlaza = [-U[0] * k, 0, -U[1] * k], W = k * inner, I = k * (inner + B.w), cap = edge + B.h;
    s.quad(v([W, B.n0], low([W, B.n0])), v([W, n1], low([W, n1])), v([W, n1], cap), v([W, B.n0], cap), brick, toPlaza);
    s.quad(v([I, B.n0], top - 0.1), v([I, n1], top - 0.1), v([I, n1], cap), v([I, B.n0], cap), brick, toPlaza.map(c => -c));
    s.quad(v([W, B.n0], cap), v([W, n1], cap), v([I, n1], cap), v([I, B.n0], cap), STONE, [0, 1, 0]);
    const c = [k * pier.u, pier.n], r = pier.r, ring = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => [c[0] + a, c[1] + b]);
    ring.forEach((p, i) => { const q = ring[(i + 1) % 4]; s.quad(v(p, low(p) - 0.6), v(q, low(q) - 0.6), v(q, edge + pier.h), v(p, edge + pier.h), brick, out([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], c)); });
    s.quad(...ring.map(p => v(p, edge + pier.h)), STONE, [0, 1, 0]);
    for (const [u, n, rad, h] of shrubs) clipped(s, u * k, n, rad, h, top);
  }
}
