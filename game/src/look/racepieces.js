// Everything the builder can place (builder/pieces.js), in the detailed look: the same outer size and the same driven
// surfaces, corner for corner, but made of boards, steel, concrete, rubber and cloth. One geometry a piece, as before.
import * as THREE from 'three';
import { waterLook } from '../groundlook.js';
import { TREE_SHAPES } from '../treeshapes.js';
import { grown } from './realtrees.js';
import { bare, maps } from './foliage.js';
import { BARE, CONCRETE, DARK, IRON, PAINT, STEEL, block, colour, corners, geometryOf, raceMaterial, run } from './racekit.js';

const YELLOW = [0xc7a53b, 0xc0a03c, 0xcbab45, 0xbd9a35].map(c => colour(c, PAINT)), DASH = colour(0x24282b, PAINT), SHEET = colour(0x5d6367, 5), WOOD = colour(0x86684a, 9), WALLS = colour(0x9a9e9e, CONCRETE), ASPHALT = colour(0x4b4e52, 7);
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ---- decks: the driven triangles (pairs that make four corners), as boards; round ones in smooth light
function deck(m, tris, { dash = null } = {}) {
  const quads = []; for (let i = 0; i < tris.length; i += 2) quads.push([tris[i][0], tris[i][1], tris[i][2], tris[i + 1][2]]);
  const lit = new Map(), key = p => p.map(v => v.toFixed(3)).join(), up = ([a, b, c]) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = unit([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]); return n[1] < 0 ? n.map(v => -v) : n; };
  for (const q of quads) { const n = up(q); for (const p of q) { const k = key(p), s = lit.get(k) || [0, 0, 0]; lit.set(k, s.map((v, i) => v + n[i])); } }
  const face = (P, N, col) => { const i = P.map((p, k) => m.vert(p, N[k], col)), u = P[1].map((v, k) => v - P[0][k]), w = P[2].map((v, k) => v - P[0][k]); if (u[2] * w[0] - u[0] * w[2] > 0) { m.face(i[0], i[1], i[2]); m.face(i[0], i[2], i[3]); } else { m.face(i[0], i[2], i[1]); m.face(i[0], i[3], i[2]); } };
  // a: along the board's length 0 … 1 (corner 0 → 3), t: across it (0 → 1)
  let count = 0; for (let q of quads) {
    if (Math.hypot(...q[1].map((v, i) => v - q[0][i])) > 6 * Math.hypot(...q[2].map((v, i) => v - q[1][i]))) q = [q[1], q[2], q[3], q[0]];      // a half pipe: its boards run along it
    const N = q.map(p => unit(lit.get(key(p)))), at = (a, t) => [mix(mix(q[0], q[1], t), mix(q[3], q[2], t), a), unit(mix(mix(N[0], N[1], t), mix(N[3], N[2], t), a))], deep = Math.hypot(...q[1].map((v, i) => v - q[0][i])), wide = Math.max(Math.hypot(...q[3].map((v, i) => v - q[0][i])), Math.hypot(...q[2].map((v, i) => v - q[1][i]))), n = Math.max(1, Math.round(deep / .3));
    // boards side by side with the same dashes are one face: the gaps between them are drawn by the material (racekit.js)
    const marked = Array.from({ length: n }, (_, k) => !!dash?.(at(.5, (k + .5) / n)[0]));
    for (let k = 0; k < n;) { let to = k + 1; while (to < n && marked[to] === marked[k]) to++; const cuts = [0, 1], marks = marked[k] ? [[.15 - .15 / wide, .15 + .15 / wide], [.85 - .15 / wide, .85 + .15 / wide]] : []; for (const c of marks) cuts.push(...c); cuts.sort((a, b) => a - b);
      for (let c = 1; c < cuts.length; c++) { const a = cuts[c - 1], b = cuts[c], C = [at(a, k / n), at(a, to / n), at(b, to / n), at(b, k / n)], from = m.n; face(C.map(p => p[0]), C.map(p => p[1]), marks.some(([x, y]) => a >= x - 1e-6 && b <= y + 1e-6) ? DASH : YELLOW[0]); (m.boards ||= []).push([from, count + k + 1, count + to + 1]); }
      k = to; }
    count += n;
  }
}
// what stands under a deck's rim: boards' ends, a steel channel, posts and braces, a ribbed sheet behind them
function skirt(m, tris, { sheet = SHEET, edge = YELLOW[0], posts = 2.4 } = {}) {
  const edges = new Map(), sum = [0, 0]; let k = 0; for (const tri of tris) for (let i = 0; i < 3; i++) { const a = tri[i], b = tri[(i + 1) % 3], id = [a.map(v => v.toFixed(4)).join(), b.map(v => v.toFixed(4)).join()].sort().join('|'); sum[0] += a[0]; sum[1] += a[2]; k++; if (edges.has(id)) edges.delete(id); else edges.set(id, [a, b, tri[(i + 2) % 3]]); }
  const rims = []; for (const [a, b, c] of edges.values()) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 1e-6) continue; let n = [(b[2] - a[2]) / l, 0, -(b[0] - a[0]) / l]; if (n[0] * (c[0] - a[0]) + n[2] * (c[2] - a[2]) > 0) n = n.map(v => -v); rims.push({ a, b, n, l }); }
  // corners: how far in along both neighbours, so that set-back faces meet
  const corner = new Map(), id = p => `${p[0].toFixed(3)},${p[2].toFixed(3)}`; for (const r of rims) for (const p of [r.a, r.b]) (corner.get(id(p)) || corner.set(id(p), []).get(id(p))).push(r.n);
  const back = (p, d, y) => { const L = corner.get(id(p)), u = L[0], v = L[1] || u, k = 1 + u[0] * v[0] + u[2] * v[2]; return [p[0] - (u[0] + (v === u ? 0 : v[0])) * d / (v === u ? 1 : k), y, p[2] - (u[2] + (v === u ? 0 : v[2])) * d / (v === u ? 1 : k)]; };
  for (const { a, b, n } of rims) {
    if (Math.max(a[1], b[1]) < .02) continue; const y = (p, d) => Math.max(0, p[1] - d), wall = (d0, d1, o0, o1, col, want) => { const q = [back(a, o0, y(a, d0)), back(b, o0, y(b, d0)), back(b, o1, y(b, d1)), back(a, o1, y(a, d1))]; if (Math.max(...q.slice(0, 2).map(p => p[1])) > 0) corners(m, ...q, col, want); }, down = [0, -1, 0];
    wall(0, .06, 0, 0, edge, n); wall(.06, .06, 0, .02, edge, down); wall(.06, .1, .02, .02, STEEL, n); wall(.1, .1, .02, .06, STEEL, down); wall(.1, .2, .06, .06, IRON, n); wall(.2, .2, .06, .02, STEEL, [0, 1, 0]); wall(.2, .24, .02, .02, STEEL, n); wall(.24, .24, .02, .16, IRON, down);
    if (Math.max(y(a, .24), y(b, .24)) > 0) corners(m, back(a, .16, y(a, .24)), back(b, .16, y(b, .24)), back(b, .16, 0), back(a, .16, 0), sheet, n);
  }
  // posts at even steps along every straight side
  const sides = []; for (const r of rims) { const s = sides.find(q => q.n[0] * r.n[0] + q.n[2] * r.n[2] > .999 && Math.abs((r.a[0] - q.p[0]) * q.n[0] + (r.a[2] - q.p[2]) * q.n[2]) < .01); (s || sides[sides.push({ n: r.n, p: r.a, list: [] }) - 1]).list.push(r); }
  const post = (p, n, h) => { if (h < .45) return null; const t = [-n[2], 0, n[0]], c = d => [p[0] - n[0] * d, 0, p[2] - n[2] * d], q = c(.1), top = h - .24; m.block([q[0], top / 2, q[2]], t.map(v => v * .045), [0, top / 2, 0], n.map(v => v * .045), STEEL, .01, 'y-y+'); m.block([q[0], .015, q[2]], t.map(v => v * .13), [0, .015, 0], n.map(v => v * .075), IRON, .005, 'y-'); return [q, top, n]; };
  for (const s of sides) { const t = [-s.n[2], 0, s.n[0]], w = p => p[0] * t[0] + p[2] * t[2], lo = Math.min(...s.list.flatMap(r => [w(r.a), w(r.b)])), hi = Math.max(...s.list.flatMap(r => [w(r.a), w(r.b)])), count = Math.max(1, Math.round((hi - lo - .3) / posts)); let last = null;
    for (let i = 0; i <= count; i++) { const at = lo + .15 + (hi - lo - .3) * i / count, r = s.list.find(q => (w(q.a) - at) * (w(q.b) - at) <= 0); if (!r) { last = null; continue; } const f = (at - w(r.a)) / ((w(r.b) - w(r.a)) || 1), p = post(mix(r.a, r.b, f), s.n, r.a[1] + (r.b[1] - r.a[1]) * f);
      if (p && last && Math.min(p[1], last[1]) > .5) for (const [A, B, d] of [[last, p, .02], [p, last, -.018]]) { const o = s.n.map(v => v * d); m.tube([[A[0][0] + o[0], .1, A[0][2] + o[2]], [B[0][0] + o[0], B[1] - .05, B[0][2] + o[2]]], .02, 6, STEEL); } last = p; } }
}
const dashes = p => ((p[2] % 3) + 3) % 3 < .72;

// ---- roads: the old strip with its paint, on a concrete slab
function road(m, g, bridge) {
  const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, c = s.attributes.color, tone = new THREE.Color(), known = new Map(); s.computeVertexNormals(); const n = s.attributes.normal, P = i => [p.getX(i), p.getY(i), p.getZ(i)];
  for (let i = 0; i < p.count; i += 3) { tone.setRGB(c.getX(i), c.getY(i), c.getZ(i)); const h = tone.getHex(), dark = Math.max(tone.r, tone.g, tone.b) < .2, side = Math.abs(n.getY(i)) < .7; const k = `${h} ${side}`; let col = known.get(k); if (!col) known.set(k, col = colour(h, side ? CONCRETE : dark ? 7 : PAINT));
    const N = [n.getX(i), n.getY(i), n.getZ(i)]; m.tri(P(i), P(i + 1), P(i + 2), col, side || bridge && N[1] < 0 ? N : [0, 1, 0]); }
  // an end that stands high is closed down to the ground: what is under a road is solid
  if (!bridge) for (const s of [-1, 1]) { let far = 0; for (let i = 0; i < p.count; i++) far = Math.max(far, s * p.getZ(i)); const line = new Map(); for (let i = 0; i < p.count; i++) if (s * p.getZ(i) > far - .01) { const x = +p.getX(i).toFixed(3); line.set(x, Math.max(line.get(x) ?? -1, p.getY(i))); }
    const L = [...line].sort((a, b) => a[0] - b[0]); if (Math.max(...L.map(q => q[1])) < .3) continue; for (let i = 1; i < L.length; i++) { const [x0, y0] = L[i - 1], [x1, y1] = L[i], z = s * far; corners(m, [x0, 0, z], [x1, 0, z], [x1, Math.max(0, y1), z], [x0, Math.max(0, y0), z], WALLS, [0, 0, s]); } }
}
// ---- things
function cone(m) {
  const base = colour(0x23262a, PAINT), orange = colour(0xf17630, PAINT), band = colour(0xe9ebe8, 10), r = y => .37 * (1 - (y - .06) / 1.22);
  block(m, 0, .03, 0, .98, .06, .98, base, .02, 'y-'); m.lathe(0, 0, [[.44, .06], [.42, .085], [r(.09), .09]], 40, base);
  const line = [.085, .16, .42, .62, .72, .86, 1.12]; for (let i = 1; i < line.length; i++) m.lathe(0, 0, [[r(line[i - 1]), line[i - 1]], [r(line[i]), line[i]]], 40, i === 3 || i === 5 ? band : orange); m.lathe(0, 0, [[r(1.12), 1.12], [.05, 1.17], [.038, 1.195], [0, 1.2]], 40, orange);
}
function tyres(m) {
  const rubber = [0x24282b, 0x2a2d30, 0x212528].map(c => colour(c, PAINT)), dark = colour(0x121415, PAINT), seg = 36;
  for (let i = 0; i < 3; i++) { const y = .3 + i * .6, turn = i * .37, x = [.015, -.012, .006][i], z = [-.01, .014, 0][i], wall = [[.52, -.24], [.5, -.2], [.56, -.27], [.7, -.297], [.86, -.28], [.935, -.235]];
    const out = [...wall.slice(2), [.95, -.13], [.925, -.12], [.96, -.1], [.965, 0], [.96, .1], [.925, .12], [.95, .13], ...wall.slice(2).reverse().map(([r, h]) => [r, -h])];
    m.lathe(x, z, out.map(([r, h]) => [r, y + h]), seg, rubber[i], { from: turn, to: turn + Math.PI * 2, edge: .7 }); m.lathe(x, z, [[.56, y + .27], [.5, y + .2], [.6, y], [.5, y - .2], [.56, y - .27]], seg, dark);
    for (let k = 0; k < 32; k++) for (const s of [-1, 1]) { const a = turn + (k + (s > 0 ? .5 : 0)) / 32 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); m.block([x + c * .938, y + s * .19, z + q * .938], [c * .026, s * -.01, q * .026], [c * s * .012, .048, q * s * .012], [-q * .045, 0, c * .045], rubber[i], 0, 'x-'); }
    for (const s of [-1, 1]) m.lathe(x, z, [[.735, y + s * .297], [.75, y + s * .305], [.77, y + s * .294]], seg, dark); }
}
function blocks(m, d, parts, col) {                                     // concrete with cut edges, joints, holes of its ties
  const l = d.w / parts, c = .045; for (let i = 0; i < parts; i++) { const x = -d.w / 2 + (i + .5) * l; m.block([x, d.h / 2, 0], [l / 2 - .006, 0, 0], [0, d.h / 2, 0], [0, 0, d.l / 2], col, c, 'y-');
    for (const s of [-1, 1]) { for (const u of [-.3, .3]) for (const y of d.h > 2 ? [.6, 2, 3.4] : [d.h * .62]) { const a = [x + u * l, y, s * (d.l / 2 + .002)]; m.tube([[a[0], y, s * (d.l / 2 - .01)], a], .035, 12, colour(0x55564f, CONCRETE), true); } } }
}
// a pillar or beam of a cushion's shape
function cushion(m, a, b, half, col, seams = 0) {
  const flat = Math.abs(b[1] - a[1]) < .01, L = flat ? b[0] - a[0] : b[1] - a[1], ring = (r, k) => Array.from({ length: 25 }, (_, i) => { const t = i / 24 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = v => Math.sign(v) * Math.abs(v) ** .5; return [[p(c) * r, p(s) * r], unit([Math.sign(c) * Math.abs(c) ** 1.5, Math.sign(s) * Math.abs(s) ** 1.5, k])]; });
  const rows = [], n = Math.max(2, seams * 4); for (let i = 0; i <= n; i++) { const t = i / n, dip = seams ? .05 * (1 - Math.abs(Math.sin(t * seams * Math.PI)) ** .4) : 0, end = Math.min(t, 1 - t) * L < .02 ? .08 : 0; rows.push(ring(half - dip - end, 0).map(([[u, v], [nu, nv]]) => flat ? [[a[0] + t * L, a[1] + u, v], [0, nu, nv]] : [[a[0] + u, a[1] + t * L, v], [nu, 0, nv]])); }
  m.sheet(rows, col); for (const [row, k] of [[rows[0], -1], [rows[n], 1]]) { const c = flat ? [k < 0 ? a[0] : b[0], a[1], 0] : [a[0], k < 0 ? a[1] : b[1], 0]; for (let i = 1; i < row.length; i++) m.tri(c, row[i - 1][0], row[i][0], col, flat ? [k, 0, 0] : [0, k, 0]); }
}
function gate(m, d) {
  const y = colour(0xe6bd42, PAINT), black = colour(0x26292d, PAINT), a = d.w / 2 - .5;
  for (const s of [-1, 1]) { block(m, s * a, .2, 0, .98, .4, .98, black, .06, 'y-'); cushion(m, [s * a, .4], [s * a, d.h], .47, y, 6); for (const q of [-1, 1]) { m.tube([[s * a + q * .3, .39, .3], [s * a + q * .3, .47, .3], [s * a + q * .3, .47, -.3], [s * a + q * .3, .39, -.3]], .018, 6, STEEL); } }
  cushion(m, [-a + .47, d.h - .5], [a - .47, d.h - .5], .46, y, 11);
}
function boost(m, d) {
  const green = colour(0x56d29b, PAINT), pale = colour(0xd9ffe9, PAINT), a = d.w / 2, b = d.l / 2, e = .22, h = d.h;
  for (const [x0, z0, x1, z1, n] of [[-a, -b, a, -b, [0, 0, -1]], [a, -b, a, b, [1, 0, 0]], [a, b, -a, b, [0, 0, 1]], [-a, b, -a, -b, [-1, 0, 0]]]) { const i = (x, z) => [x * (1 - e / a), h, z * (1 - e / b)]; m.quad([x0, 0, z0], [x1, 0, z1], [x1, h, z1], [x0, h, z0], IRON, n); m.quad([x0, h, z0], [x1, h, z1], i(x1, z1), i(x0, z0), STEEL, [0, 1, 0]); }
  // the pad is cut along the arrows' edges, so nothing lies on anything
  const w = a - e, l = b - e, arm = .9, slope = .45, X = 3.1, rows = [-3.05, -1.05, .95], z = (r, x) => r + (X - Math.abs(x)) * slope, q = (x0, x1, za, zb, col) => m.quad([x0, h, za(x0)], [x1, h, za(x1)], [x1, h, zb(x1)], [x0, h, zb(x0)], col, [0, 1, 0]);
  for (const s of [-1, 1]) { q(s * X, s * w, () => -l, () => l, green); let from = () => -l; for (const r of rows) { const lo = x => z(r, x), hi = x => z(r, x) + arm; q(0, s * X, from, lo, green); q(0, s * X, lo, hi, pale); from = hi; } q(0, s * X, from, () => l, green); }
}
function startLine(m, d) {
  const h = d.h + .0275, W = colour(0xf0f0e8, PAINT), B = colour(0x222428, PAINT), n = d.w; block(m, 0, h / 2, 0, d.w, h, d.l, IRON, .012, 'y-y+');
  for (let i = 0; i < n * 2; i++) for (let j = 0; j < d.l * 2; j++) { const e = v => Math.max(-1, Math.min(1, v)), x0 = (-d.w / 2 + i / 2) * (1 - .024 / d.w), x1 = (-d.w / 2 + (i + 1) / 2) * (1 - .024 / d.w), z0 = (-d.l / 2 + j / 2) * (1 - .024 / d.l), z1 = (-d.l / 2 + (j + 1) / 2) * (1 - .024 / d.l); m.quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], ((i >> 1) + (j >> 1)) % 2 ? W : B, [0, 1, 0]); }
}
// ---- buildings: walls and roof where they are solid (housePart), what is added stands out by a hand's width
function building(m, d) {
  const w = d.w / 2, l = d.l / 2, h = d.h, barn = d.id === 'barn', shop = d.id === 'shop', wall = barn ? colour(0x96483a, 9) : shop ? colour(0xb06a4e, 2) : colour(0xd5cdb8, 1), trim = colour(0xe9e6db), base = BARE, glass = colour(0x3b4a57, 8), roof = barn ? colour(0x6d7479, 5) : colour(0x55504c, 6), rise = Math.tan(25 * Math.PI / 180) * w;
  const FOOT = .35, side = [[[w, 0, -l], [0, 0, 1], [1, 0, 0], d.l], [[-w, 0, l], [0, 0, -1], [-1, 0, 0], d.l], [[w, 0, l], [-1, 0, 0], [0, 0, 1], d.w], [[-w, 0, -l], [1, 0, 0], [0, 0, -1], d.w]];
  const at = (f, s, y, o = 0) => [f[0][0] + f[1][0] * s + f[2][0] * o, y, f[0][2] + f[1][2] * s + f[2][2] * o], put = (f, s, y, o, a, b, c, col, soft = .012, skip = '') => m.block(at(f, s, y, o), f[1].map(v => v * a / 2), [0, b / 2, 0], f[2].map(v => v * c / 2), col, soft, skip), plane = (f, s0, s1, y0, y1, o, col) => m.quad(at(f, s0, y0, o), at(f, s1, y0, o), at(f, s1, y1, o), at(f, s0, y1, o), col, f[2]);
  const holed = (f, holes) => { const xs = [...new Set([0, f[3], ...holes.flatMap(q => [q[0], q[1]])])].sort((a, b) => a - b); for (let i = 1; i < xs.length; i++) { const a = xs[i - 1], b = xs[i], q = holes.find(k => k[0] <= a + 1e-6 && k[1] >= b - 1e-6); if (!q) plane(f, a, b, FOOT, h, 0, wall); else { if (q[2] > FOOT) plane(f, a, b, FOOT, q[2], 0, wall); plane(f, a, b, q[3], h, 0, wall); } } plane(f, 0, f[3], 0, FOOT, .02, base); m.quad(at(f, 0, FOOT, 0), at(f, f[3], FOOT, 0), at(f, f[3], FOOT, .02), at(f, 0, FOOT, .02), base, [0, 1, 0]); };
  const reveal = (f, [a, b, y0, y1], deep, col) => { for (const [s, k] of [[a, 1], [b, -1]]) m.quad(at(f, s, y0, 0), at(f, s, y1, 0), at(f, s, y1, -deep), at(f, s, y0, -deep), col, f[1].map(v => v * k)); m.quad(at(f, a, y1, 0), at(f, b, y1, 0), at(f, b, y1, -deep), at(f, a, y1, -deep), col, [0, -1, 0]); m.quad(at(f, a, y0, 0), at(f, b, y0, 0), at(f, b, y0, -deep), at(f, a, y0, -deep), col, [0, 1, 0]); };
  const window_ = (f, q, bars = 1) => { const [a, b, y0, y1] = q, c = (a + b) / 2, e = .1; reveal(f, q, .09, trim); plane(f, a, b, y0, y1, -.09, glass); for (const s of [a - e / 2, b + e / 2]) put(f, s, (y0 + y1) / 2, .018, e, y1 - y0 + e * 2, .036, trim, .008, 'z-'); put(f, c, y1 + e / 2, .024, b - a, e, .048, trim, .008, 'z-'); put(f, c, y0 - .05, .05, b - a + .3, .07, .1, trim, .012, 'z-'); put(f, c, (y0 + y1) / 2, -.07, b - a, .06, .04, trim, .006, 'z-'); for (let i = 1; i <= bars; i++) put(f, a + (b - a) * i / (bars + 1), (y0 + y1) / 2, -.075, .045, y1 - y0, .03, trim, .005, 'z-'); };
  const door = (f, c, col) => { const q = [c - .5, c + .5, FOOT * .5, 2.4]; reveal(f, q, .07, trim); plane(f, q[0], q[1], q[2], q[3], -.07, col); for (const s of [-.24, .24]) for (const [y, k] of [[.85, .75], [1.75, .85]]) put(f, c + s, y, -.055, .34, k, .03, col, .012, 'z-'); for (const s of [q[0] - .06, q[1] + .06]) put(f, s, 1.3, .02, .12, 2.3, .04, trim, .008, 'z-'); put(f, c, 2.47, .03, 1.24, .14, .06, trim, .01, 'z-'); m.tube([at(f, c + .4, 1.25, -.07), at(f, c + .4, 1.25, .0)], .028, 8, IRON, true); put(f, c, .09, .35, 1.5, .17, .7, BARE, .02, 'y-'); return q; };
  side.forEach((f, i) => {
    const holes = [], front = i === 2; let doorAt = null;
    if (barn) { if (front || i === 3) holes.push([f[3] / 2 - 2.2, f[3] / 2 + 2.2, FOOT, 4.6]); else for (let s = 3.5; s < f[3] - 2.5; s += 5) holes.push([s - .5, s + .5, 2.6, 3.7]); }
    else if (shop && front) { doorAt = f[3] / 2; holes.push([.8, f[3] / 2 - 1.2, .75, 3.1], [f[3] / 2 - .5, f[3] / 2 + .5, FOOT, 2.4], [f[3] / 2 + 1.2, f[3] - .8, .75, 3.1]); }
    else { if (front) doorAt = f[3] / 2; const n = Math.floor((f[3] - 2) / 3); for (let k = 0; k < n; k++) { const s = f[3] / 2 + (k - (n - 1) / 2) * 3; if (front && Math.abs(s - doorAt) < 1.4) continue; holes.push([s - .6, s + .6, 1.1, 2.6]); } if (front) holes.push([doorAt - .5, doorAt + .5, FOOT, 2.4]); }
    holed(f, holes);
    for (const q of holes) {
      if (barn && q[1] - q[0] > 4) { reveal(f, q, .06, wall); plane(f, q[0], q[1], q[2], q[3], -.06, colour(0x7f3d32, 9)); for (const s of [-1, 1]) { const c = f[3] / 2 + s * 1.1; for (const [x, y, a, b] of [[c - 1, 2.475, .16, 4.2], [c + 1, 2.475, .16, 4.2], [c, .47, 1.84, .18], [c, 4.47, 1.84, .18], [c, 2.475, 1.84, .16]]) put(f, x, y, -.035, a, b, .05, trim, .01, 'z-'); for (const [y0, y1] of [[.56, 2.4], [2.55, 4.38]]) { const L = Math.hypot(1.84, y1 - y0) / 2, u = unit([f[1][0] * 1.84 * s, y1 - y0, f[1][2] * 1.84 * s]), v = unit([-u[1] * f[1][0] * s, Math.hypot(u[0], u[2]), -u[1] * f[1][2] * s]); m.block(at(f, c, (y0 + y1) / 2, -.04), u.map(q => q * (L - .06)), v.map(q => q * .07), f[2].map(q => q * .018), trim, .006, 'z-'); } } m.tube([at(f, q[0] - .4, 4.72, .06), at(f, q[1] + .4, 4.72, .06)], .035, 8, IRON, true); for (const [s, c] of [[q[0] - .08, 1], [q[1] + .08, 1]]) put(f, s, 2.45, .02, .16, 4.3, .04, trim, .008, 'z-'); }
      else if (doorAt !== null && Math.abs((q[0] + q[1]) / 2 - doorAt) < .01) { door(f, doorAt, shop ? colour(0x2f4a44) : colour(0x4a5f52)); plane(f, q[0], q[1], FOOT * .5, FOOT, .021, trim); }
      else window_(f, q, shop && front ? 3 : 1);
    }
    for (const s of [.07, f[3] - .07]) if (!shop) put(f, s, (h + FOOT) / 2, .014, .14, h - FOOT, .028, trim, .006, 'z-');
    if (shop && front) { put(f, f[3] / 2, 3.72, .05, f[3] - 1, .7, .1, colour(0x2f4a44), .02, 'z-'); const n = 26, a = .7, b = f[3] - .7, red = colour(0xb5483c, 3), pale = colour(0xe6dfcf, 3); for (let k = 0; k < n; k++) { const s0 = a + (b - a) * k / n, s1 = a + (b - a) * (k + 1) / n, c = k % 2 ? red : pale; m.quad(at(f, s0, 3.32, .03), at(f, s1, 3.32, .03), at(f, s1, 2.86, .95), at(f, s0, 2.86, .95), c, [0, 1, f[2][2]]); m.quad(at(f, s0, 3.29, .03), at(f, s1, 3.29, .03), at(f, s1, 2.83, .95), at(f, s0, 2.83, .95), c, [0, -1, 0]); m.quad(at(f, s0, 2.86, .95), at(f, s1, 2.86, .95), at(f, s1, 2.66, .955), at(f, s0, 2.66, .955), c, f[2]); m.quad(at(f, s0, 2.86, .935), at(f, s1, 2.86, .935), at(f, s1, 2.66, .94), at(f, s0, 2.66, .94), c, f[2].map(v => -v)); } }
  });
  if (shop) { m.quad([-w, h, -l], [w, h, -l], [w, h, l], [-w, h, l], colour(0x6a6d6f, 7), [0, 1, 0]); for (const f of side) put(f, f[3] / 2, h + .05, -.1, f[3] + .1, .14, .3, BARE, .02); block(m, 3, h + .5, -2, 2, .9, 1.4, STEEL, .03, 'y-'); m.lathe(3, -2, [[.5, h + .95], [.5, h + 1], [.46, h + 1.02], [0, h + 1.02]], 20, IRON); return; }
  // gable roof: planes just over the solid one, boards along its edges, gutters
  const over = .3, up = .05, y = x => h + rise * (1 - Math.abs(x) / w) + up, X = w + over, Z = l + over, thick = .14;
  for (const s of [-1, 1]) { m.quad([0, y(0), -Z], [s * X, y(X), -Z], [s * X, y(X), Z], [0, y(0), Z], roof, [s, 1, 0]); m.quad([s * w, y(w) - thick, -Z], [s * X, y(X) - thick, -Z], [s * X, y(X) - thick, Z], [s * w, y(w) - thick, Z], trim, [0, -1, 0]); m.quad([s * X, y(X) - thick, -Z], [s * X, y(X), -Z], [s * X, y(X), Z], [s * X, y(X) - thick, Z], trim, [s, 0, 0]);
    const g = Array.from({ length: 9 }, (_, i) => { const a = Math.PI + i / 8 * Math.PI; return [s * (X + .075) + Math.cos(a) * .07, y(X) - .03 + Math.sin(a) * .07]; }); run(m, g, -Z, Z, trim, true); run(m, [...g].reverse(), -Z, Z, STEEL, true);
    for (const z of [-l + .12, l - .12]) m.tube([[s * (X + .07), y(X) - .1, z], [s * (X + .04), y(X) - .2, z], [s * (w + .08), y(w) - .52, z], [s * (w + .06), .12, z], [s * (w + .2), .05, z]], .038, 9, trim); }
  for (const k of [-1, 1]) { m.tri([-w, h, k * l], [w, h, k * l], [0, h + rise, k * l], wall, [0, 0, k]); for (const s of [-1, 1]) { m.quad([0, y(0), k * Z], [s * X, y(X), k * Z], [s * X, y(X) - thick - .06, k * Z], [0, y(0) - thick - .06, k * Z], trim, [0, 0, k]); m.quad([0, y(0) - thick - .06, k * Z], [s * X, y(X) - thick - .06, k * Z], [s * X, y(X) - thick - .06, k * l], [0, y(0) - thick - .06, k * l], trim, [0, -1, 0]); } m.tube([[0, h + rise * .45, k * l], [0, h + rise * .45, k * (l + .03)]], .32, 24, trim, true); m.tube([[0, h + rise * .45, k * l], [0, h + rise * .45, k * (l + .034)]], .25, 24, DARK, true); }
  run(m, [[.16, y(.16) + .012], [.05, y(0) + .035], [-.05, y(0) + .035], [-.16, y(.16) + .012]], -Z - .01, Z + .01, roof);
}
function pool(m, d) {
  const w = d.w / 2, l = d.l / 2, h = d.h, tile = colour(0x8fc4cc, 4), rim = colour(0xcfcbbf, CONCRETE), out = colour(0xa7b1ad, CONCRETE); m.quad([-w, .002, -l], [w, .002, -l], [w, .002, l], [-w, .002, l], tile, [0, 1, 0]);
  for (const s of [-1, 1]) { m.quad([s * (w - .2), 0, -l], [s * (w - .2), 0, l], [s * (w - .2), h + .2, l], [s * (w - .2), h + .2, -l], tile, [-s, 0, 0]); m.quad([s * (w + .2), -.25, -l - .2], [s * (w + .2), -.25, l + .2], [s * (w + .2), h + .2, l + .2], [s * (w + .2), h + .2, -l - .2], out, [s, 0, 0]); m.quad([-w, 0, s * (l - .2)], [w, 0, s * (l - .2)], [w, h + .2, s * (l - .2)], [-w, h + .2, s * (l - .2)], tile, [0, 0, -s]); m.quad([-w - .2, -.25, s * (l + .2)], [w + .2, -.25, s * (l + .2)], [w + .2, h + .2, s * (l + .2)], [-w - .2, h + .2, s * (l + .2)], out, [0, 0, s]); }
  for (const s of [-1, 1]) { const n = 16, e = (2 * l + .5) / n; for (let i = 0; i < n; i++) block(m, s * w, h + .25, -l - .25 + (i + .5) * e, .48, .1, e - .012, rim, .025); const k = 11, f = (2 * w - .48) / k; for (let i = 0; i < k; i++) block(m, -w + .24 + (i + .5) * f, h + .25, s * l, f - .012, .1, .48, rim, .025); }
  for (const s of [-.28, .28]) m.tube([[w - .27, .3, s], [w - .27, h + .5, s], [w - .3, h + .85, s], [w - .1, h + 1, s], [w + .1, h + .85, s], [w + .14, h + .3, s]], .024, 10, STEEL); for (let y = .5; y < h; y += .32) m.tube([[w - .27, y, -.28], [w - .27, y, .28]], .022, 8, STEEL);
}
function poolWater() {
  const m = new THREE.MeshLambertMaterial({ color: 0x348fa7, transparent: true, opacity: .72 });
  m.onBeforeCompile = sh => { waterLook(sh); sh.fragmentShader = sh.fragmentShader.replace(/diffuseColor\.rgb = mix\(vec3\([^;]+;/, 'diffuseColor.rgb = vec3(0.028, 0.23, 0.33);').replace(/diffuseColor\.a = mix\([^;]+;/, 'diffuseColor.a = mix(0.62, 0.95, f);'); }; m.customProgramCacheKey = () => 'yr-pool'; return m;
}

// a tree's shadow: its leaves cut out, only what it wears in this season
let shade = null;
const treeShade = () => shade ||= new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { leafMap: maps.leaf, bare }, vertexShader: `attribute vec4 leafAt; uniform float bare; varying vec3 vAt;
void main() { float role = leafAt.w; vAt = vec3(uv, role < 0.5 ? -1.0 : leafAt.x); mat4 way = modelMatrix;
#ifdef USE_INSTANCING
  way = modelMatrix * instanceMatrix;
#endif
  gl_Position = projectionMatrix * viewMatrix * way * vec4(position, 1.0); if (((role > 0.5 && role < 1.5) || role > 4.5) && bare > 0.5 || role > 1.5 && role < 2.5 && bare < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
  fragmentShader: `#include <packing>
precision highp sampler2DArray; uniform sampler2DArray leafMap; varying vec3 vAt; void main() { if (vAt.z >= 0.0 && texture(leafMap, vAt).a < 0.4) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }` });
// the small picture on a piece's button: drawn by a renderer of its own, so without the world's surfaces
const small = new THREE.MeshLambertMaterial({ vertexColors: true }), smallWater = new THREE.MeshLambertMaterial({ color: 0x348fa7, transparent: true, opacity: .8 });
export function picture(built) { const g = (built.userData.small || built).clone(true); if (!built.userData.small) g.traverse(o => { if (o.isMesh) o.material = o.material.transparent ? smallWater : small; }); return g; }

// d: the piece; the rest are the tools of builder/pieces.js. Gives a group like the old model(), or null (keep the old one)
export function piece(d, { surfaceTriangles, oldRoad }) {
  const group = new THREE.Group(), mesh = (g, mat, name) => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.name = name || ''; group.add(m); return m; };
  if (d.shape === 'tree') {
    if (!grown.whole) return null; const m = mesh(grown.whole[TREE_SHAPES.indexOf(d.id === 'conifer' ? 'full broad fir' : 'full oak')], grown.top()); m.scale.set(d.w, d.h, d.w); m.userData.tint = true; m.customDepthMaterial = treeShade(); group.userData.small = oldRoad(d); return group;
  }
  const old = d.category === 'Roads' ? oldRoad(d, true) : null; if (old) group.userData = old.userData;
  mesh(geometryOf(m => {
    if (old) for (const o of old.children) road(m, o.geometry, d.shape === 'bridge');
    else if (d.shape === 'building') building(m, d); else if (d.shape === 'arch') gate(m, d); else if (d.shape === 'cone') cone(m); else if (d.shape === 'tyres') tyres(m); else if (d.shape === 'boost') boost(m, d); else if (d.shape === 'start') startLine(m, d); else if (d.shape === 'pool') pool(m, d);
    else if (d.id === 'wall') blocks(m, d, 4, WALLS); else if (d.id === 'barrier') blocks(m, d, 3, WALLS);
    else { const tris = surfaceTriangles(d); deck(m, tris, { dash: ['jump', 'wedge'].includes(d.shape) ? dashes : null }); skirt(m, tris); }
  }, { size: 6000 }), raceMaterial(.8));
  if (d.shape === 'pool') { const w = mesh(new THREE.PlaneGeometry(d.w - .4, d.l - .4).rotateX(-Math.PI / 2).translate(0, d.h, 0), poolWater()); w.castShadow = false; }
  return group;
}
