// The detailed look's geometry kit for vehicles: takes the triangles of a finished low-poly part and gives back the same
// part with what is meant to be round made round and what is meant to be sharp kept sharp, but with a fine rounded edge
// that catches the light. It knows nothing about any vehicle; the tables in vehicles.js say how far to go.
//   refine(P, { crease, bevel, parts }): P = triangle soup (9 numbers each) → { p, n, from }: positions, directions of
//   the light, and for every new triangle the old one it came from (so colours and paint roles can be carried over).
// Three things happen: (1) a closed convex piece (box, plate, prism) gets bevelled edges; (2) a coarse cylinder becomes a
// round one; (3) everything else is bent as curved triangles (Vlachos' PN triangles) between its sharp edges. Corners
// stay where they are, so sizes are the old ones. What lies a few mm over a face (stripes, lamps, louvres) bends with it.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], off = (a, n, d) => [a[0] + n[0] * d, a[1] + n[1] * d, a[2] + n[2] * d];
const near = (a, b, e = 1e-5) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e;
const Q = 5000, OFF = 65536, W = 131072, key = p => ((Math.round(p[0] * Q) + OFF) * W + Math.round(p[1] * Q) + OFF) * W + Math.round(p[2] * Q) + OFF;      // 0.2 mm, ±13 m

export const roundness = r => r < .012 ? 8 : r < .03 ? 12 : r < .08 ? 18 : r < .2 ? 26 : 40;
// a tube from a to b (radii ra, rb), its ends closed with a rounded edge; put(p1, p2, p3, n1, n2, n3)
export function tube(put, a, b, ra, rb = ra, { open = false, seg = roundness(Math.max(ra, rb)), bevel = .006 } = {}) {
  const ax = unit(sub(b, a)), u = unit(cross(Math.abs(ax[1]) < .9 ? [0, 1, 0] : [1, 0, 0], ax)), v = cross(ax, u), len = Math.hypot(...sub(b, a)), e = open ? 0 : Math.min(bevel, len * .3, Math.min(ra || 1, rb || 1) * .35), slope = (ra - rb) / len;
  // rings: [along, radius, direction out, direction along the axis]
  const s = Math.SQRT1_2, side = [Math.cos(Math.atan(slope)), Math.sin(Math.atan(slope))];
  const rows = open || !e ? [[0, ra, ...side], [len, rb, ...side]] : [[0, ra - e, 0, -1], [e * .3, ra - e * .3, s, -s], [e, ra, ...side], [len - e, rb, ...side], [len - e * .3, rb - e * .3, s, s], [len, rb - e, 0, 1]];
  const rings = rows.map(([d, r, o, h]) => Array.from({ length: seg + 1 }, (_, i) => { const w = i % seg / seg * Math.PI * 2, c = Math.cos(w), t = Math.sin(w), out = [u[0] * c + v[0] * t, u[1] * c + v[1] * t, u[2] * c + v[2] * t]; return [off(off(a, ax, d), out, r), [out[0] * o + ax[0] * h, out[1] * o + ax[1] * h, out[2] * o + ax[2] * h]]; }));
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < seg; i++) { const [A, B, C, D] = [rings[j - 1][i], rings[j - 1][i + 1], rings[j][i + 1], rings[j][i]]; put(A[0], B[0], C[0], A[1], B[1], C[1]); put(A[0], C[0], D[0], A[1], C[1], D[1]); }
  if (open) return; const back = off(ax, ax, -2), [F, L] = [rings[0], rings.at(-1)];
  for (let i = 0; i < seg; i++) { put(a, F[i + 1][0], F[i][0], back, back, back); put(b, L[i][0], L[i + 1][0], ax, ax, ax); }
}
// is this piece a cylinder with middle points in its two ends (three.js makes them so)? → [a, b, ra, rb]
function cylinder(ids, V, links) {
  const n = (ids.length - 2) / 2; if (n < 6 || n % 1) return null;
  const hubs = ids.filter(i => links.get(i).size === n && (() => { let r = -1; for (const j of links.get(i)) { const d = Math.hypot(...sub(V[j], V[i])); if (r < 0) r = d; else if (Math.abs(d - r) > .0006) return false; } return true; })());
  if (hubs.length !== 2) return null; const [A, B] = hubs.map(i => V[i]), ax = unit(sub(B, A)), rings = hubs.map(i => [...links.get(i)]);
  for (const [k, c] of [[0, A], [1, B]]) for (const j of rings[k]) if (Math.abs(dot(sub(V[j], c), ax)) > .0006) return null;
  if (new Set([...rings[0], ...rings[1]]).size !== n * 2) return null;
  return [A, B, Math.hypot(...sub(V[rings[0][0]], A)), Math.hypot(...sub(V[rings[1][0]], B))];
}
// a closed convex piece → the same with rounded edges, or null if it is not one. tris: [[id, id, id], …], N their normals
function bevelled(tris, N, V, ids, edgeOf, soft, width) {
  const plane = new Int32Array(tris.length).fill(-1), planes = [];
  for (let t = 0; t < tris.length; t++) { if (plane[t] >= 0) continue; const k = planes.length, n = N[t]; let far = 0; const d = dot(V[tris[t][0]], n);
    for (const i of ids) { const h = dot(V[i], n) - d; if (h > 2e-4) return null; far = Math.max(far, -h); } planes.push({ n, far, t });
    const todo = [t]; plane[t] = k; while (todo.length) { const q = todo.pop(); for (let e = 0; e < 3; e++) { const o = edgeOf(tris[q][e], tris[q][(e + 1) % 3], q); if (o < 0) return null; if (plane[o] < 0 && dot(N[o], n) > .9998) { plane[o] = k; todo.push(o); } } } }
  if (planes.length > 60) return null; const w = Math.min(width, .28 * Math.min(...planes.map(p => p.far))); if (w < 4e-4) return null;
  for (const p of planes) p.next = new Map();
  for (let t = 0; t < tris.length; t++) for (let e = 0; e < 3; e++) { const a = tris[t][e], b = tris[t][(e + 1) % 3], o = plane[edgeOf(a, b, t)], p = planes[plane[t]]; if (o === plane[t]) continue; if (p.next.has(a)) return null; p.next.set(a, { b, o, hard: dot(planes[o].n, p.n) < soft }); }
  const out = []; let round = false;
  for (const p of planes) { p.at = new Map(); p.loop = []; let a = p.next.keys().next().value; const first = a; do { p.loop.push(a); a = p.next.get(a)?.b; if (a === undefined || p.loop.length > 200) return null; } while (a !== first); if (p.loop.length !== p.next.size || p.loop.length < 3) return null; }
  for (const [k, p] of planes.entries()) for (let i = 0; i < p.loop.length; i++) {
    const v = p.loop[i], prev = p.loop[(i + p.loop.length - 1) % p.loop.length], e1 = p.next.get(prev), e2 = p.next.get(v), L1 = Math.hypot(...sub(V[v], V[prev])), L2 = Math.hypot(...sub(V[e2.b], V[v]));
    const i1 = cross(p.n, unit(sub(V[v], V[prev]))), i2 = cross(p.n, unit(sub(V[e2.b], V[v]))), w1 = e1.hard ? w : 0, w2 = e2.hard ? w : 0, c = dot(i1, i2), det = 1 - c * c; let x;
    if (det < .02) x = off(V[v], i1, Math.max(w1, w2)); else { x = off(off(V[v], i1, (w1 - c * w2) / det), i2, (w2 - c * w1) / det); const far = Math.hypot(...sub(x, V[v])), most = .45 * Math.min(L1, L2); if (far > most) x = along(V[v], x, most / far); }
    // light: with the faces that go on from here without an edge
    const seen = new Set([k]), todo = [k]; while (todo.length) { const q = planes[todo.pop()]; for (const [a, e] of q.next) if ((a === v || e.b === v) && !e.hard && !seen.has(e.o)) { seen.add(e.o); todo.push(e.o); } }
    let n = [0, 0, 0]; for (const q of seen) n = off(n, planes[q].n, 1); if (seen.size > 1) { round = true; p.bent = true; } p.at.set(v, [x, unit(n)]);
  }
  const poly = (list, from, bent) => { for (let i = 1; i < list.length - 1; i++) { const [a, b, c] = [list[0], list[i], list[i + 1]], s = cross(sub(b[0], a[0]), sub(c[0], a[0])); if (dot(s, s) > 1e-16) out.push({ p: [a[0], b[0], c[0]], m: [a[1], b[1], c[1]], from, still: !bent }); } };
  for (const [k, p] of planes.entries()) {
    poly(p.loop.map(v => p.at.get(v)), p.t, p.bent);
    for (const [a, e] of p.next) if (e.o > k) { const q = planes[e.o], from = p.far * 0 + (p.loop.length ? p.t : q.t), quad = [p.at.get(e.b), p.at.get(a), q.at.get(a), q.at.get(e.b)]; if (e.hard || !near(quad[1][0], quad[2][0]) || !near(quad[0][0], quad[3][0])) poly(quad, from, p.bent || q.bent); }
  }
  for (const v of ids) { const start = planes.findIndex(p => p.next.has(v)); if (start < 0) continue; const list = []; let k = start, turns = 0; do { const p = planes[k], c = p.at.get(v); if (!list.length || !near(list.at(-1)[0], c[0])) list.push(c); k = p.next.get(v).o; } while (k !== start && planes[k].next.has(v) && ++turns < 40); if (list.length > 2) { list.reverse(); const s = cross(sub(list[1][0], list[0][0]), sub(list[2][0], list[0][0])); if (dot(s, planes[start].n) < 0) list.reverse(); poly(list, planes[start].t, false); } }
  return { out, round };
}

export function refine(P, { crease = 40, bevel = .008, parts = 3, bulge = .85, follow = true, still = null, round = 46, drop = null, rims = true } = {}) {
  const nT = P.length / 9, soft = Math.cos(crease * Math.PI / 180), ids = new Map(), V = [], T = [], N = [], area = [], use = [];
  const id = p => { const k = key(p); let i = ids.get(k); if (i === undefined) { ids.set(k, i = V.length); V.push(p); use.push([]); } return i; };
  for (let t = 0; t < nT; t++) { const o = t * 9, c = [0, 3, 6].map(k => id([P[o + k], P[o + k + 1], P[o + k + 2]])), n = cross(sub(V[c[1]], V[c[0]]), sub(V[c[2]], V[c[0]])); T.push(c); area.push(Math.hypot(...n)); N.push(unit(n)); c.forEach(i => use[i].push(t)); }
  const nV = V.length, edges = new Map(), ek = (a, b) => a < b ? a * nV + b : b * nV + a;
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const k = ek(T[t][e], T[t][(e + 1) % 3]), l = edges.get(k); if (l) l.push(t); else edges.set(k, [t]); }
  const up = Int32Array.from({ length: nV }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const c of T) { up[root(c[1])] = root(c[0]); up[root(c[2])] = root(c[0]); }
  const pieces = new Map(); for (let t = 0; t < nT; t++) { const r = root(T[t][0]), l = pieces.get(r); if (l) l.push(t); else pieces.set(r, [t]); }
  const list = [], outP = [], outN = [], from = [];
  const emit = (a, b, c, na, nb, nc, t) => { outP.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); outN.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]); from.push(t); };
  for (const piece of pieces.values()) {
    if (drop && piece.length <= 60) { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const t of piece) for (const i of T[t]) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], V[i][q]); hi[q] = Math.max(hi[q], V[i][q]); } if (drop(lo.map((v, q) => (v + hi[q]) / 2), hi.map((v, q) => v - lo[q]))) continue; }
    if (piece.length >= 8 && piece.length < 260 && !(still && still(piece[0]))) {
      const own = [...new Set(piece.flatMap(t => T[t]))], links = new Map(own.map(i => [i, new Set()])); for (const t of piece) for (let e = 0; e < 3; e++) { links.get(T[t][e]).add(T[t][(e + 1) % 3]); links.get(T[t][(e + 1) % 3]).add(T[t][e]); }
      const c = cylinder(own, V, links); if (c) { tube((a, b, d, na, nb, nd) => emit(a, b, d, na, nb, nd, piece[0]), ...c, { bevel }); continue; }
      const at = new Map(piece.map((t, i) => [t, i])), made = bevel > 0 && bevelled(piece.map(t => T[t]), piece.map(t => N[t]), V, own, (a, b, t) => { const l = edges.get(ek(a, b)); return l.length === 2 ? at.get(l[0] === piece[t] ? l[1] : l[0]) : -1; }, soft, bevel);
      if (made) { for (const t of made.out) { const f = piece[t.from]; if (t.still) emit(...t.p, ...t.m, f); else list.push({ p: t.p, m: t.m, n: unit(cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0]))), area: 0, from: f }); } continue; }
    }
    for (const t of piece) { const m = T[t].map(i => { let x = 0, y = 0, z = 0; for (const o of use[i]) { if (dot(N[o], N[t]) < soft) continue; const c = T[o], k = c.indexOf(i), a = V[i], u = unit(sub(V[c[(k + 1) % 3]], a)), v = unit(sub(V[c[(k + 2) % 3]], a)), w = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))); x += N[o][0] * w; y += N[o][1] * w; z += N[o][2] * w; } return unit([x, y, z]); });
      list.push({ p: T[t].map(i => V[i]), m, n: N[t], area: area[t], from: t }); }
  }
  // a side is bent only if both its faces agree about it: no cracks
  const sides = new Map(); for (const t of list) t.k = t.p.map(key);
  const names = new Map(); { let i = 0; for (const t of list) for (const k of t.k) if (!names.has(k)) names.set(k, i++); } const nK = names.size;
  for (const t of list) { t.i = t.k.map(k => names.get(k)); t.s = [0, 1, 2].map(e => { const a = t.i[e], b = t.i[(e + 1) % 3], turn = a > b, k = turn ? b * nK + a : a * nK + b, na = t.m[turn ? (e + 1) % 3 : e], nb = t.m[turn ? e : (e + 1) % 3]; let s = sides.get(k); if (!s) sides.set(k, s = { n: 1, na, nb, same: true }); else { s.n++; if (!near(s.na, na, .002) || !near(s.nb, nb, .002)) s.same = false; } return s; }); }
  // an edge that goes on from corner to corner (a wheel arch, the rim of a lamp) is a curve as well, for both its faces
  const ends = new Map(), P3 = [], turnMost = Math.cos(round * Math.PI / 180); for (const t of list) t.i.forEach((i, e) => { P3[i] = t.p[e]; });
  if (round) { for (const [k, s] of sides) if (s.n < 3 && (rims || s.n === 2) && !(s.n === 2 && s.same)) { const a = Math.floor(k / nK), b = k % nK; s.line = true; for (const [i, j] of [[a, b], [b, a]]) { const l = ends.get(i); if (l) l.push(j); else ends.set(i, [j]); } }
    for (const [i, l] of ends) { if (l.length !== 2) { ends.delete(i); continue; } const u = unit(sub(P3[i], P3[l[0]])), v = unit(sub(P3[l[1]], P3[i])), c = dot(u, v); if (c < turnMost || c > .99999) ends.delete(i); else ends.set(i, unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]])); } }
  for (const t of list) {
    const bent = t.s.map(s => s.n === 2 && s.same), line = t.s.map((s, e) => s.line && (ends.has(t.i[e]) || ends.has(t.i[(e + 1) % 3]))); t.flat = !line.some(Boolean) && (!bent.some(Boolean) || t.m.every(m => dot(m, t.n) > .99995)); if (t.flat) continue;
    const third = (i, j, on) => { const a = t.p[i], b = t.p[j], side = (i + 1) % 3 === j ? i : j; if (line[side]) { const w = ends.get(t.i[i]), d = sub(b, a), L = Math.hypot(...d) / 3; if (!w) return along(a, b, 1 / 3); return off(a, w, dot(w, d) < 0 ? -L : L); } const m = t.m[i], w = on ? dot(sub(b, a), m) * bulge : 0; return [0, 1, 2].map(q => (2 * a[q] + b[q] - w * m[q]) / 3); };
    t.e = [third(0, 1, bent[0]), third(1, 0, bent[0]), third(1, 2, bent[1]), third(2, 1, bent[1]), third(2, 0, bent[2]), third(0, 2, bent[2])];
    t.mid = [0, 1, 2].map(q => { let E = 0; for (const e of t.e) E += e[q]; return E / 4 - (t.p[0][q] + t.p[1][q] + t.p[2][q]) / 6; });
  }
  const place = (t, u, v, w) => { const { p, e, mid } = t, a = u * u * u, b = v * v * v, c = w * w * w, d = 3 * u * u * v, f = 3 * u * v * v, g = 3 * v * v * w, h = 3 * v * w * w, i = 3 * w * w * u, j = 3 * w * u * u, k = 6 * u * v * w; return [0, 1, 2].map(q => p[0][q] * a + p[1][q] * b + p[2][q] * c + e[0][q] * d + e[1][q] * f + e[2][q] * g + e[3][q] * h + e[4][q] * i + e[5][q] * j + mid[q] * k); };
  const way = (t, u, v, w) => unit([0, 1, 2].map(q => t.m[0][q] * u + t.m[1][q] * v + t.m[2][q] * w));
  // a point over a bent face moves up or down with it, never sideways (or a number plate would lose its shape)
  const lift = (o, p) => { const [u, v, w] = o.uvw, { p: q, n } = o.t, s = place(o.t, u, v, w); let h = 0; for (let i = 0; i < 3; i++) h += (s[i] - q[0][i] * u - q[1][i] * v - q[2][i] * w) * n[i]; return off(p, n, h); };
  // the bent face a point lies closely over, and where on it
  const large = follow ? list.filter(t => !t.flat && t.area > 4e-4) : []; for (const t of large) { t.x0 = Math.min(t.p[0][0], t.p[1][0], t.p[2][0]) - .01; t.x1 = Math.max(t.p[0][0], t.p[1][0], t.p[2][0]) + .01; t.z0 = Math.min(t.p[0][2], t.p[1][2], t.p[2][2]) - .01; t.z1 = Math.max(t.p[0][2], t.p[1][2], t.p[2][2]) + .01; t.y0 = Math.min(t.p[0][1], t.p[1][1], t.p[2][1]) - .02; t.y1 = Math.max(t.p[0][1], t.p[1][1], t.p[2][1]) + .02; }
  // (only those near the face `self` at all are asked for each of its points)
  const nearTo = self => { const n = self.n, [a, b, c] = self.p, x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]), z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]), found = []; for (let i = 0; i < large.length; i++) { const t = large[i]; if (x1 < t.x0 || x0 > t.x1 || z1 < t.z0 || z0 > t.z1 || y1 < t.y0 || y0 > t.y1 || t === self) continue; const m = t.n; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] >= .985) found.push(t); } return found; };
  const under = (p, some) => { for (const t of some) {
    if (p[0] < t.x0 || p[0] > t.x1 || p[2] < t.z0 || p[2] > t.z1) continue; const q = sub(p, t.p[0]), d = dot(q, t.n); if (d < .0008 || d > .018) continue;
    const a = sub(t.p[1], t.p[0]), b = sub(t.p[2], t.p[0]), aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), qa = dot(q, a), qb = dot(q, b), det = aa * bb - ab * ab, v = (bb * qa - ab * qb) / det, w = (aa * qb - ab * qa) / det;
    if (v > -.002 && w > -.002 && v + w < 1.002) return { t, d, uvw: [1 - v - w, v, w] }; } return null; };
  for (const t of list) {
    const some = large.length ? nearTo(t) : large, over = some.length ? under([0, 1, 2].map(q => (t.p[0][q] + t.p[1][q] + t.p[2][q]) / 3), some) : null;
    if (t.flat && !over) { emit(...t.p, ...t.m, t.from); continue; }
    const n = parts, grid = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = 1 - (i + j) / n, v = i / n, w = j / n;
      if (!over) { grid.push([place(t, u, v, w), way(t, u, v, w)]); continue; }
      const p = t.flat ? [0, 1, 2].map(q => t.p[0][q] * u + t.p[1][q] * v + t.p[2][q] * w) : place(t, u, v, w), o = under(p, some); if (!o) { grid.push([off(p, t.n, Math.max(0, dot(sub(place(over.t, ...over.uvw), p), t.n) + over.d)), t.n]); continue; }
      const m = way(o.t, ...o.uvw); grid.push([lift(o, p), m]); }
    const at = (i, j) => grid[i * (n + 1) - i * (i - 1) / 2 + j];
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1); emit(a[0], b[0], c[0], a[1], b[1], c[1], t.from); if (i + j < n - 1) { const d = at(i + 1, j + 1); emit(b[0], d[0], c[0], b[1], d[1], c[1], t.from); } }
  }
  const P2 = new Float32Array(outP.length); for (let i = 0; i < P2.length; i++) P2[i] = Math.round(outP[i] * 32768) / 32768;      // (so that both sides of a seam come out alike to the last digit)
  return { p: P2, n: Float32Array.from(outN), from: Int32Array.from(from) };
}

// After a dent the same corners share their light as before (cardamage.js calls it with the geometry).
export function smoother(p, n) {
  const at = new Map(), ids = new Map(), group = new Uint32Array(n.length / 3), code = v => Math.round(v * 40) + 41;
  for (let i = 0; i < group.length; i++) { const o = i * 3, k = key([p[o], p[o + 1], p[o + 2]]); let q = at.get(k); if (q === undefined) at.set(k, q = at.size); const kn = q * 600000 + (code(n[o]) * 83 + code(n[o + 1])) * 83 + code(n[o + 2]); let g = ids.get(kn); if (g === undefined) ids.set(kn, g = ids.size); group[i] = g; }
  return { group, count: ids.size };
}
export function smoothNormals(P, N, rest, { group, count }, index) {
  // turned by as much as the dent turned the faces around that corner: what was not dented keeps its light exactly
  const a = new Float32Array(count * 3), b = new Float32Array(count * 3);
  const add = (S, X, t) => { const i = index[t] * 3, j = index[t + 1] * 3, l = index[t + 2] * 3, ax = X[j] - X[i], ay = X[j + 1] - X[i + 1], az = X[j + 2] - X[i + 2], bx = X[l] - X[i], by = X[l + 1] - X[i + 1], bz = X[l + 2] - X[i + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; for (let k = t; k < t + 3; k++) { const q = group[index[k]] * 3; S[q] += x; S[q + 1] += y; S[q + 2] += z; } };
  for (let i = 0; i < index.length; i += 3) { add(a, rest.p, i); add(b, P, i); }
  for (let i = 0; i < group.length; i++) {
    const q = group[i] * 3, o = i * 3, la = 1 / (Math.hypot(a[q], a[q + 1], a[q + 2]) || 1), lb = 1 / (Math.hypot(b[q], b[q + 1], b[q + 2]) || 1);
    const x = rest.n[o] + b[q] * lb - a[q] * la, y = rest.n[o + 1] + b[q + 1] * lb - a[q + 1] * la, z = rest.n[o + 2] + b[q + 2] * lb - a[q + 2] * la, l = 1 / (Math.hypot(x, y, z) || 1); N[o] = x * l; N[o + 1] = y * l; N[o + 2] = z * l;
  }
}
