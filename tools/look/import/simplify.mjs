// Fewer triangles for the same shape: corners are drawn together along edges, the cheapest first (quadric error). A
// corner only ever moves onto another corner of the source, so every one that is left has the source's own light
// directions: round shapes stay smooth and creases stay sharp. Borders and the lines between surfaces are held.
//   soup: { p (xyz per corner), n, tag (one number per triangle: its surface) }, no index

// corners at one place become one point
export function weld(p, step = 2e-5) {
  const count = p.length / 3, id = new Uint32Array(count), at = new Map(), pos = [];
  for (let i = 0; i < count; i++) { const k = `${Math.round(p[i * 3] / step)},${Math.round(p[i * 3 + 1] / step)},${Math.round(p[i * 3 + 2] / step)}`; let j = at.get(k); if (j === undefined) { at.set(k, j = pos.length / 3); pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } id[i] = j; }
  return { id, pos: Float64Array.from(pos) };
}
// pieces that hang together (by shared points): a number for each triangle
export function pieces(id, points) {
  const up = Uint32Array.from({ length: points }, (_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < id.length; t += 3) { up[top(id[t + 1])] = top(id[t]); up[top(id[t + 2])] = top(id[t]); }
  return Uint32Array.from({ length: id.length / 3 }, (_, t) => top(id[t * 3]));
}

class Heap {
  constructor(n) { this.c = new Float64Array(n); this.v = new Uint32Array(n * 3); this.n = 0; }
  grow() { const c = new Float64Array(this.c.length * 2), v = new Uint32Array(this.v.length * 2); c.set(this.c); v.set(this.v); this.c = c; this.v = v; }
  put(cost, a, b, stamp) { if (this.n === this.c.length) this.grow(); let i = this.n++; while (i) { const u = (i - 1) >> 1; if (this.c[u] <= cost) break; this.move(u, i); i = u; } this.set(i, cost, a, b, stamp); }
  set(i, cost, a, b, s) { this.c[i] = cost; this.v[i * 3] = a; this.v[i * 3 + 1] = b; this.v[i * 3 + 2] = s; }
  move(from, to) { this.c[to] = this.c[from]; for (let k = 0; k < 3; k++) this.v[to * 3 + k] = this.v[from * 3 + k]; }
  pop() { const out = [this.c[0], this.v[0], this.v[1], this.v[2]], n = --this.n; if (n) { const c = this.c[n], a = this.v[n * 3], b = this.v[n * 3 + 1], s = this.v[n * 3 + 2]; let i = 0; for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && this.c[k + 1] < this.c[k]) k++; if (this.c[k] >= c) break; this.move(k, i); i = k; } this.set(i, c, a, b, s); } return out; }
}

// charts: { of: a number per triangle (its piece of the picture), corner: the source's corner number for each corner } keeps the
// picture where it is: a corner only goes where its piece has one too; the result is then an index into the source's corners
// target: triangles wanted; most: m, no corner moves the shape further than about this; weight(tag): how much a surface counts
export function simplify(soup, { target, most = Infinity, weight = () => 1, hold = 12, crease = 38, charts = null }) {
  const { p, n, tag } = soup, { id, pos } = weld(p), T = tag.length, V = pos.length / 3;
  const tri = Uint32Array.from(id), alive = new Uint8Array(T).fill(1), Q = new Float64Array(V * 10), W = new Float64Array(V), stamp = new Uint32Array(V), gone = new Uint8Array(V);
  const near = Array.from({ length: V }, () => []), face = new Float64Array(T * 3); let left = 0;
  const normal = (a, b, c) => { const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const plane = (v, x, y, z, d, w) => { const o = v * 10; Q[o] += w * x * x; Q[o + 1] += w * x * y; Q[o + 2] += w * x * z; Q[o + 3] += w * x * d; Q[o + 4] += w * y * y; Q[o + 5] += w * y * z; Q[o + 6] += w * y * d; Q[o + 7] += w * z * z; Q[o + 8] += w * z * d; Q[o + 9] += w * d * d; };
  const edges = new Map(), key = (a, b) => a < b ? a * V + b : b * V + a;
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]]; if (a === b || b === c || a === c) { alive[t] = 0; continue; }
    const m = normal(a, b, c), l = Math.hypot(...m); if (l < 1e-12) { alive[t] = 0; continue; } const [x, y, z] = m.map(v => v / l), d = -(x * pos[a * 3] + y * pos[a * 3 + 1] + z * pos[a * 3 + 2]), w = l / 2 * weight(tag[t]); face.set([x, y, z], t * 3); left++;
    for (const v of [a, b, c]) { plane(v, x, y, z, d, w); W[v] += w; near[v].push(t); }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = key(u, v), e = edges.get(k); if (e) e.push(t); else edges.set(k, [t]); }
  }
  // borders, lines between two surfaces and creases: a wall stands on them that costs to leave
  const tied = new Uint8Array(V);
  for (const [k, list] of edges) {
    const u = Math.floor(k / V), v = k % V; let how = 0; if (list.length === 1) how = hold; else if (list.some(t => tag[t] !== tag[list[0]])) how = hold; else if (list.length === 2) { const [s, t] = list.map(t => t * 3), dot = face[s] * face[t] + face[s + 1] * face[t + 1] + face[s + 2] * face[t + 2]; if (dot < .8) how = 1; } else how = 2; if (!how) continue;
    const e = [0, 1, 2].map(j => pos[v * 3 + j] - pos[u * 3 + j]), long = Math.hypot(...e); if (how === hold) tied[u] = tied[v] = 1;
    for (const t of list) { const f = face.subarray(t * 3, t * 3 + 3), m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...m) || 1, [x, y, z] = m.map(q => q / l), d = -(x * pos[u * 3] + y * pos[u * 3 + 1] + z * pos[u * 3 + 2]), w = long * long * how * weight(tag[t]) * .5; plane(u, x, y, z, d, w); plane(v, x, y, z, d, w); }
  }
  edges.clear();
  const error = (a, b) => { let s = 0; const x = pos[b * 3], y = pos[b * 3 + 1], z = pos[b * 3 + 2]; for (const o of [a * 10, b * 10]) s += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; return Math.max(0, s); };
  const length2 = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
  const heap = new Heap(V * 8), cost = (a, b) => error(a, b) + 1e-7 * length2(a, b) * (W[a] + 1e-9), offer = (a, b) => { const x = cost(a, b), y = cost(b, a); if (x <= y) heap.put(x, a, b, stamp[a] + stamp[b]); else heap.put(y, b, a, stamp[a] + stamp[b]); };
  const around = v => { const s = new Set(); for (const t of near[v]) if (alive[t]) for (let k = 0; k < 3; k++) if (tri[t * 3 + k] !== v) s.add(tri[t * 3 + k]); return s; };
  for (let v = 0; v < V; v++) for (const u of around(v)) if (u > v) offer(v, u);
  const has = charts && Array.from({ length: V }, () => new Set()); if (has) for (let i = 0; i < id.length; i++) has[id[i]].add(charts.of[i / 3 | 0]);
  const allowed = (a, b) => {                                    // a goes onto b: no face may turn over, no two sheets may be sewn together
    const na = around(a), nb = around(b); let shared = 0, faces = 0; for (const v of na) if (nb.has(v)) shared++; for (const t of near[a]) if (alive[t] && (tri[t * 3] === b || tri[t * 3 + 1] === b || tri[t * 3 + 2] === b)) faces++;
    if (shared > faces || !faces) return false; if (tied[a] && !tied[b]) return false;
    for (const t of near[a]) { if (!alive[t]) continue; const c = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]]; if (c.includes(b)) continue; if (has && !has[b].has(charts.of[t])) return false; const m = normal(...c.map(v => v === a ? b : v)), l = Math.hypot(...m), o = t * 3; if (l < 1e-12 || (m[0] * face[o] + m[1] * face[o + 1] + m[2] * face[o + 2]) / l < .5) return false; }
    return true;
  };
  const limit = most * most;
  while (left > target && heap.n) {
    let [c, a, b, s] = heap.pop(); if (gone[a] || gone[b] || s !== stamp[a] + stamp[b]) continue; if (c / Math.max(1e-9, W[a] + W[b]) > limit) continue;
    if (!allowed(a, b)) { if (!allowed(b, a) || cost(b, a) > c * 4 + 1e-9) continue; [a, b] = [b, a]; }
    for (const t of near[a]) { if (!alive[t]) continue; const o = t * 3; if (tri[o] === b || tri[o + 1] === b || tri[o + 2] === b) { alive[t] = 0; left--; continue; } for (let k = 0; k < 3; k++) if (tri[o + k] === a) tri[o + k] = b; const m = normal(tri[o], tri[o + 1], tri[o + 2]), l = Math.hypot(...m) || 1; for (let k = 0; k < 3; k++) face[o + k] = m[k] / l; near[b].push(t); }
    for (let k = 0; k < 10; k++) Q[b * 10 + k] += Q[a * 10 + k]; W[b] += W[a]; gone[a] = 1; tied[b] |= tied[a]; near[a] = []; near[b] = near[b].filter(t => alive[t]); stamp[b]++; for (const v of around(b)) offer(b, v);
  }
  // every corner's light: what the faces that are left say (large ones count more, those beyond a crease not at all),
  // and the source's own direction there if it says nearly the same. Without the first, the corners on a panel's narrow
  // rounded rim would give their slant to the whole panel.
  const first = new Int32Array(V).fill(-1), next = new Int32Array(id.length).fill(-1); for (let i = 0; i < id.length; i++) { next[i] = first[id[i]]; first[id[i]] = i; }
  if (charts) {
    const index = []; for (let t = 0; t < T; t++) if (alive[t]) for (let k = 0; k < 3; k++) { let best = -9, from = -1; for (let i = first[tri[t * 3 + k]]; i >= 0; i = next[i]) { if (charts.of[i / 3 | 0] !== charts.of[t]) continue; const own = i === t * 3 + k ? 1 : 0, dot = own + n[i * 3] * face[t * 3] + n[i * 3 + 1] * face[t * 3 + 1] + n[i * 3 + 2] * face[t * 3 + 2]; if (dot > best) { best = dot; from = i; } } index.push(charts.corner[from]); }
    return { index };
  }
  const area = new Float64Array(T); for (let t = 0; t < T; t++) if (alive[t]) { const m = normal(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]), l = Math.hypot(...m) || 1; area[t] = l; for (let k = 0; k < 3; k++) face[t * 3 + k] = m[k] / l; }
  const P = new Float32Array(left * 9), N = new Float32Array(left * 9), G = new Uint8Array(left), BEND = Math.cos(crease * Math.PI / 180), NEAR = Math.cos(8 * Math.PI / 180); let at = 0;
  for (let t = 0; t < T; t++) {
    if (!alive[t]) continue; const f = face.subarray(t * 3, t * 3 + 3);
    for (let k = 0; k < 3; k++) {
      const v = tri[t * 3 + k], o = at * 9 + k * 3, m = [0, 0, 0]; for (const u of near[v]) { if (!alive[u]) continue; const g = u * 3; if (face[g] * f[0] + face[g + 1] * f[1] + face[g + 2] * f[2] < BEND) continue; for (let j = 0; j < 3; j++) m[j] += face[g + j] * area[u]; } const l = Math.hypot(...m) || 1; for (let j = 0; j < 3; j++) m[j] /= l;
      let best = NEAR, from = -1; for (let i = first[v]; i >= 0; i = next[i]) { const dot = n[i * 3] * m[0] + n[i * 3 + 1] * m[1] + n[i * 3 + 2] * m[2]; if (dot > best) { best = dot; from = i; } }
      for (let j = 0; j < 3; j++) { P[o + j] = pos[v * 3 + j]; N[o + j] = from < 0 ? m[j] : n[from * 3 + j]; }
    }
    G[at++] = tag[t];
  }
  return { p: P, n: N, tag: G };
}
