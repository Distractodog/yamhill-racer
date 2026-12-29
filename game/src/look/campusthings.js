// Things on the campus grounds in the detailed look: flags, beds, hedges, lamps, benches, the gate, the courtyard.
import { drawnLift } from '../drawnlayers.js';
import { ENTRANCE } from '../campus.js';
import { frame } from '../campusdeco.js';
import { chance, of, tone, way } from './campuskit.js';

const POLE = of([0.80, 0.81, 0.82], 10), GOLD = of([0.80, 0.64, 0.30], 10);
// the two flags on round poles, waving cloth; poles stand where they stood
export function flags(b, ground, far, m) {
  const { U, N } = ENTRANCE;
  b.parts.forEach((p, i) => {
    const c = p.rect.c, y0 = ground(c[0], c[1]), top = b.floor + 8.4, k = i ? 1 : -1, F = frame(c, [U[0] * k, U[1] * k], N, 0), seg = far ? 8 : 18;
    m.pipe([[c[0], y0 - .2, c[1]], [c[0], y0 + 4, c[1]], [c[0], top, c[1]]], [.07, .058, .042], POLE, { seg, ends: 'b' });
    if (!far) { m.turned([c[0], top - .02, c[1]], [[.03, 0], [.075, .03], [.095, .085], [.075, .14], [.001, .17]], GOLD, { seg: 16, hard: -1 }); m.turned([c[0], y0 - .1, c[1]], [[.19, 0], [.19, .13], [.15, .17], [.085, .19], [.075, .3]], POLE, { seg: 20 }); m.pipe([F.at(.075, y0 + 1.2, .02), F.at(.062, top - .1, .02)], .006, of([0.85, 0.85, 0.82], 0), { seg: 5 }); }
    // cloth: the old flag's size and stripes, in folds that grow towards the free end and hang a little
    const w = 1.7, h = 1.0, hoist = top - .12, nx = far ? 4 : 22, ny = far ? (i ? 1 : 7) : (i ? 6 : 14), fold = (x, y) => (.13 * Math.sin(x * 4.6 + y * .9 + i) + .045 * Math.sin(x * 9.7 - y * 2.1)) * Math.min(1, x * 1.4), at = (x, y) => F.at(.05 + x * .97, hoist - y - .05 * x - .05 * x * x * (.4 + .3 * Math.sin(y * 2)), fold(x, y));
    const colour = (x, y) => i ? [0.14, 0.25, 0.50] : x < .4 * w && y < h * 4 / 7 ? [0.13, 0.18, 0.38] : Math.floor(y / h * 7) % 2 ? [0.88, 0.87, 0.84] : [0.62, 0.15, 0.16];
    const normal = (x, y) => { const e = .02, s = (fold(x + e, y) - fold(x - e, y)) / (2 * e), l = Math.hypot(1, s); return way(F, -s / l, 0, 1 / l); }, cut = .4 * w, xs = Array.from({ length: nx + 1 }, (_, j) => w * j / nx); if (!i) { let best = 0; xs.forEach((x, j) => { if (Math.abs(x - cut) < Math.abs(xs[best] - cut)) best = j; }); xs[best] = cut; }
    for (let a = 0; a < nx; a++) for (let r = 0; r < ny; r++) { const x0 = xs[a], x1 = xs[a + 1], v0 = h * r / ny, v1 = h * (r + 1) / ny, col = of(colour((x0 + x1) / 2, (v0 + v1) / 2), 0), q = [[x0, v0], [x1, v0], [x1, v1], [x0, v1]]; for (const s of [1, -1]) m.face(...q.map(p => at(...p)), q.map(p => normal(...p).map(v => v * s)), s > 0 ? col : tone(col, .92)); }
  });
}

// ---- shapes along a line
const unit2 = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
// a cross-section [[out, up], …] along points [x, y, z]; out is to the left of the way they run. ends: closed flat
export function along(kit, line, profile, col, { closed = false, ends = false, bump = null, soft = .55 } = {}) {
  const n = line.length, side = line.map((p, i) => { const a = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], [x, z] = unit2(b[0] - a[0], b[2] - a[2]); return [z, -x]; });
  const dir = profile.slice(1).map(([d, y], i) => { const [e, h] = profile[i], [a, b] = unit2(y - h, -(d - e)); return [a, b]; });
  const at = (i, j) => { const [d, y] = profile[j], p = line[i], s = side[i], k = bump ? 1 + bump(i, j) : 1; return [p[0] + s[0] * d * k, p[1] + y * (bump ? 1 + bump(i, j + 7) * .5 : 1), p[2] + s[1] * d * k]; };
  const nor = (i, j, f) => { const o = dir[f], q = dir[j === f ? f - 1 : f + 1], v = q && o[0] * q[0] + o[1] * q[1] > soft ? unit2(o[0] + q[0], o[1] + q[1]) : o; return [side[i][0] * v[0], v[1], side[i][1] * v[0]]; };
  const colour = typeof col === 'function' ? col : () => col;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const k = (i + 1) % n; kit.here(line[i][0], line[i][2]); for (let f = 0; f < dir.length; f++) kit.face(at(i, f), at(k, f), at(k, f + 1), at(i, f + 1), [nor(i, f, f), nor(k, f, f), nor(k, f + 1, f), nor(i, f + 1, f)], colour(i, f)); }
  if (ends && !closed) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) { const [x, z] = unit2(line[i][0] - line[j][0], line[i][2] - line[j][2]), m = profile.reduce((s, p) => [s[0] + p[0] / profile.length, s[1] + p[1] / profile.length], [0, 0]), c = [line[i][0] + side[i][0] * m[0], line[i][1] + m[1], line[i][2] + side[i][1] * m[0]]; for (let f = 0; f < dir.length; f++) kit.face(c, at(i, f), at(i, f + 1), null, [x, .01, z], colour(i, f)); }
}
const rounded = (half, high, r = .06, low = -.3) => [[half, low], [half, high - r], [half - r * .3, high - r * .3], [half - r, high], [-(half - r), high], [-(half - r * .3), high - r * .3], [-half, high - r], [-half, low]];

// ---- leaves: folded diamonds on a surface. spot(a, b) → [point, normal]; many: how many
const LEAF = [0.255, 0.36, 0.185];
function leaves(kit, many, spot, { size = .075, tint = LEAF, wild = .75, seed = 1, spread = .34 } = {}) {
  for (let from = 0; from < many; from += 250) kit.later(() => { for (let i = from; i < Math.min(many, from + 250); i++) {
    const a = chance(i, seed), b = chance(i, seed, 2), [p, n] = spot(a, b); if (!p) continue; const r = [chance(i, seed, 3) - .5, chance(i, seed, 4) - .5, chance(i, seed, 5) - .5], m = [n[0] + r[0] * wild * 2, n[1] + r[1] * wild * 2 + .15, n[2] + r[2] * wild * 2], l = Math.hypot(...m) || 1, q = m.map(v => v / l);
    // along: up and outwards, never the same way twice
    const t = [r[1] * 1.6 - q[0] * q[1], 1 - q[1] * q[1] + .15, r[0] * 1.6 - q[2] * q[1]], d = t[0] * q[0] + t[1] * q[1] + t[2] * q[2], u = t.map((v, k) => v - q[k] * d), ul = Math.hypot(...u) || 1, w = size * (.7 + .7 * chance(i, seed, 6)), U = u.map(v => v / ul * w), V = [q[1] * U[2] - q[2] * U[1], q[2] * U[0] - q[0] * U[2], q[0] * U[1] - q[1] * U[0]].map(v => v * spread), lift = .012 + .035 * chance(i, seed, 7), o = p.map((v, k) => v + n[k] * lift);
    const k = .72 + .48 * chance(i, seed, 8), warm = 1 + .16 * (chance(i, seed, 9) - .4), col = of([tint[0] * k * warm, tint[1] * k, tint[2] * k], 10), soft = n.map((v, k) => v * .55 + q[k] * .45), sl = Math.hypot(...soft) || 1, N = soft.map(v => v / sl);
    kit.face(o, o.map((v, k) => v + U[k] * .55 + V[k]), o.map((v, k) => v + U[k] * 1.25), o.map((v, k) => v + U[k] * .55 - V[k]), N, col); } });
}
const BODY = of([0.225, 0.315, 0.165], 3);
// a clipped evergreen: a round, slightly uneven body with a flattened top; its leaves in `fine`
export function shrub(kit, fine, c, y0, r, h, id, per = 64) {
  const prof = [[.80, -.3], [.93, .10 * h], [1, .34 * h], [.97, .55 * h], [.86, .76 * h], [.66, .91 * h], [.38, .985 * h], [.001, h]].map(([a, y]) => [a * r * .965, y * .985]), wave = (w, y) => 1 + .035 * Math.sin(w * 3 + id * 2.1 + y * 1.7) + .022 * Math.sin(w * 7 + y * 4 + id);
  kit.here(c[0], c[1]); kit.turned([c[0], y0, c[1]], prof, (i, j) => tone(BODY, .82 + .16 * i / 7 + .18 * chance(i, j, id)), { seg: 26, hard: -1, bump: wave }); if (!fine) return;
  fine.here(c[0], c[1]); const spots = prof.slice(1), len = [0]; for (let i = 1; i < spots.length; i++) len.push(len[i - 1] + Math.hypot(spots[i][0] - spots[i - 1][0], spots[i][1] - spots[i - 1][1]) * (spots[i][0] + spots[i - 1][0]) / 2); const area = len.at(-1) * Math.PI * 2;
  leaves(fine, Math.round(area * per), (a, b) => { const w = a * Math.PI * 2, at = b * len.at(-1); let i = 1; while (len[i] < at) i++; const t = (at - len[i - 1]) / (len[i] - len[i - 1]), R = spots[i - 1][0] + (spots[i][0] - spots[i - 1][0]) * t, y = spots[i - 1][1] + (spots[i][1] - spots[i - 1][1]) * t, dr = spots[i][0] - spots[i - 1][0], dy = spots[i][1] - spots[i - 1][1], l = Math.hypot(dr, dy), k = wave(w, y); return [[c[0] + Math.cos(w) * R * k, y0 + y, c[1] + Math.sin(w) * R * k], [Math.cos(w) * dy / l, -dr / l, Math.sin(w) * dy / l]]; }, { seed: id + 3, size: .09 });
}
// a clipped hedge along [x, y, z] points on the ground
export function hedge(kit, fine, line, wide, high, per = 72) {
  const h = wide / 2 - .02, bump = (i, j) => .10 * (chance(i * 1.7, j) - .5); along(kit, line, rounded(h, high - .02, .13), (i, f) => tone(BODY, .84 + .1 * (f > 1 && f < 5) + .2 * chance(i, f)), { ends: true, bump }); if (!fine) return;
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i], q = line[i + 1], L = Math.hypot(q[0] - p[0], q[2] - p[2]), [dx, dz] = unit2(q[0] - p[0], q[2] - p[2]), o = [dz, -dx]; fine.here((p[0] + q[0]) / 2, (p[2] + q[2]) / 2); const girth = high * 2 + wide;
    leaves(fine, Math.round(L * girth * per), (a, b) => { const s = b * girth, e = s < high ? [h, s, 1, 0] : s > high + wide ? [-h, s - high - wide, -1, 0] : [h - (s - high), high, 0, 1], corner = Math.max(0, Math.abs(e[0]) + e[1] - h - high + .13) * .45, d = e[0] - Math.sign(e[0]) * corner, y = e[1] - corner; return [[p[0] + dx * L * a + o[0] * d, p[1] + (q[1] - p[1]) * a + y, p[2] + dz * L * a + o[1] * d], [o[0] * e[2], e[3], o[1] * e[2]]]; }, { seed: i + 40, size: .064 });
  }
  for (const [i, j] of [[0, 1], [line.length - 1, line.length - 2]]) { const p = line[i], [x, z] = unit2(p[0] - line[j][0], p[2] - line[j][2]); fine.here(p[0], p[2]); leaves(fine, Math.round(wide * high * per), (a, b) => [[p[0] + z * (a - .5) * wide * .94, p[1] + b * high * .96, p[2] - x * (a - .5) * wide * .94], [x, 0, z]], { seed: i + 90, size: .064 }); }
}

// ---- a lamp post with a wide round shade: today's heights; `lens` lights at night as before
export function lampPost(kit, [x, y, z], seg = 20, fine = true) {
  const M = of([0.72, 0.735, 0.76], 10), S = of([0.835, 0.845, 0.86], 10), c = [x, y, z]; kit.here(x, z);
  kit.turned(c, fine ? [[.15, -.05], [.15, .03], [.135, .05], [.10, .07], [.085, .12], [.08, .5], [.074, .52], [.06, 3.0], [.075, 3.01], [.075, 3.04]] : [[.08, -.05], [.06, 3.04]], M, { seg: Math.round(seg * .7) });
  kit.glow = .15; kit.lens = 10; kit.turned(c, [[.088, 3.04], [.115, 3.07], [.12, 3.2]], of([1, 0.93, 0.72], 10), { seg: Math.round(seg * .8) }); kit.glow = -1; kit.lens = 0;
  kit.turned(c, fine ? [[.10, 3.205], [.53, 3.215], [.55, 3.225], [.555, 3.245], [.545, 3.262], [.30, 3.30], [.08, 3.325], [.03, 3.35], [.001, 3.355]] : [[.10, 3.21], [.55, 3.22], [.54, 3.26], [.001, 3.33]], S, { seg });
}

// ---- the grounds in front of the Main Building: beds, hedge, lamps, the steps down the bank
const WALL = of([0.78, 0.68, 0.52], 11), CAP = of([0.80, 0.72, 0.58], 11), BRICKS = of([0.74, 0.53, 0.37], 2), STONE = of([0.90, 0.865, 0.785], 11), PAVE = of([0.74, 0.73, 0.69], 11), COVER = of([0.20, 0.275, 0.14], 3);
export function beds(kit, fine, P, plan, ground) {
  const { inner, n0, n1, rim, soil, brick: B, pier, shrubs } = plan.BED, floor = ground(...P(0, 2)), top = floor + soil, edge = floor + rim;
  for (const k of [-1, 1]) {
    const curve = Array.from({ length: 41 }, (_, i) => { const t = i / 40 * Math.PI / 2; return [k * (inner + 9.7 * Math.sin(t)), 1.4 + (n1 - 1.4) * Math.cos(t)]; }), line = (k > 0 ? [...curve].reverse() : curve).map(([u, n]) => { const q = P(u, n); return [q[0], edge, q[1]]; }), low = i => Math.min(ground(line[i][0], line[i][2]), top) - .3 - edge;
    for (let i = 0; i + 1 < line.length; i++) { const p = line[i], q = line[i + 1], a = low(i), b = low(i + 1), n = j => { const s = line[Math.max(0, j - 1)], e = line[Math.min(40, j + 1)], [x, z] = unit2(e[0] - s[0], e[2] - s[2]); return [z, 0, -x]; }; const N = n(i), M = n(i + 1), o = (P(k * (inner + 4), 5)[0] - p[0]) * N[0] + (P(k * (inner + 4), 5)[1] - p[2]) * N[2] > 0 ? -1 : 1, f = v => v.map(c => c * o); kit.here(p[0], p[2]); kit.face([p[0], edge + a, p[2]], [q[0], edge + b, q[2]], [q[0], edge, q[2]], [p[0], edge, p[2]], [f(N), f(M), f(M), f(N)], WALL); }
    const mid = P(k * (inner + 4), 5), [s0] = [unit2(line[1][0] - line[0][0], line[1][2] - line[0][2])], inward = (mid[0] - line[0][0]) * s0[1] - (mid[1] - line[0][2]) * s0[0] > 0 ? 1 : -1;
    along(kit, line, (inward > 0 ? [[-.035, -.07], [-.035, -.012], [-.02, .008], [.30, .008], [.315, -.012], [.315, -.2]] : [[-.315, -.2], [-.315, -.012], [-.30, .008], [.02, .008], [.035, -.012], [.035, -.07]]).reverse(), CAP, { ends: true });
    // ground cover: a low uneven carpet
    const c = k * inner, rows = 14, cols = 18, spot = (a, b) => { const t = a * Math.PI / 2, u = k * (inner + .1 + 9.35 * b * Math.sin(t)), n = 1.42 + (n1 - 1.6) * b * Math.cos(t), q = P(u, n); return [q[0], top + .05 * Math.sin(u * 2.3) * Math.sin(n * 1.9) + .03 * chance(Math.round(a * cols), Math.round(b * rows)), q[1]]; };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const q = [spot(i / cols, j / rows), spot((i + 1) / cols, j / rows), spot((i + 1) / cols, (j + 1) / rows), spot(i / cols, (j + 1) / rows)]; kit.here(q[0][0], q[0][2]); if (j) kit.face(...q, [0, 1, 0], tone(COVER, .85 + .3 * chance(i, j, k))); else kit.face(q[0], q[2], q[3], null, [0, 1, 0], COVER); }
    if (fine) { fine.here(mid[0], mid[1]); leaves(fine, 2000, (a, b) => [spot(a, Math.sqrt(b)), [0, 1, 0]], { seed: 700 + k, size: .102, wild: .55, tint: [0.26, 0.35, 0.18], spread: .42 }); }
    // the brick side toward the plaza, its stone cap, the square pier
    const F = frame(P(k * (inner + B.w / 2), 0), [plan.ENTRANCE.N[0], plan.ENTRANCE.N[1]], [-plan.ENTRANCE.U[0] * k, -plan.ENTRANCE.U[1] * k], 0), G = { ...F, n: F.n.map(v => -v), at: (s, y, d) => F.at(s, y, -d) }, h = B.w / 2, cap = edge + B.h, base = Math.min(ground(...P(c, B.n0)), ground(...P(c, n1))) - .3;
    kit.here(...P(c, 6)); kit.face(F.at(B.n0, base, h), F.at(n1, base, h), F.at(n1, cap - .05, h), F.at(B.n0, cap - .05, h), way(F, 0, 0, 1), BRICKS); kit.face(F.at(B.n0, top - .1, -h), F.at(n1, top - .1, -h), F.at(n1, cap - .05, -h), F.at(B.n0, cap - .05, -h), way(F, 0, 0, -1), BRICKS); kit.face(F.at(B.n0, base, h), F.at(B.n0, cap - .05, h), F.at(B.n0, cap - .05, -h), F.at(B.n0, base, -h), way(F, -1, 0, 0), BRICKS);
    const len = n1 - B.n0, m = 5; for (let i = 0; i < m; i++) { const a = B.n0 + len * i / m + (i ? .004 : -.03), b = B.n0 + len * (i + 1) / m - .004; kit.bar(F, a, b, cap - .07, cap, -.01, h + .035, tone(STONE, .97 + .06 * chance(i, k)), { r: .016 }); kit.bar(G, a, b, cap - .07, cap, .01, h + .035, tone(STONE, .97 + .06 * chance(i, k)), { r: .016 }); }
    const [px, pz] = P(k * pier.u, pier.n), r = pier.r, foot = Math.min(...[[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => ground(...P(k * pier.u + a, pier.n + b)))) - .6, pt = edge + pier.h; kit.here(px, pz);
    for (const [u, n] of [[plan.ENTRANCE.U, plan.ENTRANCE.N], [plan.ENTRANCE.N, plan.ENTRANCE.U.map(v => -v)], [plan.ENTRANCE.U.map(v => -v), plan.ENTRANCE.N.map(v => -v)], [plan.ENTRANCE.N.map(v => -v), plan.ENTRANCE.U]]) { const S = frame([px, pz], u, n, 0), o = way(S, 0, 0, 1); kit.face(S.at(-r, foot, r), S.at(r, foot, r), S.at(r, pt - .08, r), S.at(-r, pt - .08, r), o, BRICKS); const e = r + .05, z = .02, l = way(S, 1, 0, 0), up = [0, 1, 0]; kit.face(S.at(-e + z, pt - .09, e), S.at(e - z, pt - .09, e), S.at(e - z, pt - z, e), S.at(-e + z, pt - z, e), o, STONE); kit.face(S.at(e - z, pt - .09, e), S.at(e, pt - .09, e - z), S.at(e, pt - z, e - z), S.at(e - z, pt - z, e), [o, l, l, o], STONE); kit.face(S.at(-e + z, pt - z, e), S.at(e - z, pt - z, e), S.at(e - z, pt, e - z), S.at(-e + z, pt, e - z), [o, o, up, up], STONE); kit.face(S.at(-e + z, pt, e - z), S.at(e - z, pt, e - z), S.at(0, pt + .035, 0), null, way(S, 0, .99, .08), STONE); kit.face(S.at(-e + z, pt - .09, e), S.at(e - z, pt - .09, e), S.at(e - z, pt - .09, r - .01), S.at(-e + z, pt - .09, r - .01), [0, -1, 0], STONE); }
    shrubs.forEach(([u, n, rad, h], i) => shrub(kit, fine, P(u * k, n), top, rad, h, i + (k > 0 ? 10 : 0)));
  }
}
// steps down a bank: treads with rounded edges between two low side walls of the same concrete. cuts, y(i): as laid out in campusgrounds.js
export function bank(kit, fine, { w, cuts, top, drop, at, down, across }) {
  const n = cuts.length - 1, F = { u: across, n: down }; F.at = (o, y, s) => { const q = at(s, o); return [q[0], y, q[1]]; };
  for (let i = 0; i < n; i++) { const a = cuts[i], b = cuts[i + 1], y = top - drop * i, c = tone(PAVE, .95 + .08 * chance(i, 5)), q = F.at(0, 0, a); kit.here(q[0], q[2]); kit.bar(F, -w, w, y - drop - (i < n - 1 ? .04 : .3), y, a - (i ? .05 : 0), b, c, { r: .018, open: 'blr' }); if (fine) { fine.here(q[0], q[2]); fine.bar(F, -w + .06, w - .06, y - .002, y + .008, b - .085, b - .035, of([0.45, 0.44, 0.42], 11), { r: .003 }); }
    for (const k of [-1, 1]) { const o = [across[0] * k, 0, across[1] * k]; kit.face(F.at(w * k, y, a), F.at(w * k, y, b), F.at(w * k, y - .8, b), F.at(w * k, y - .8, a), o, tone(PAVE, .86)); } }
}

// ---- the courtyard: seat walls in an arc, the fire pit, the three stones of the fountain, planters. c: at(n, u) → [x, z]
export function courtyard(kit, fine, at, bare) {
  const ground = (x, z) => { const y = bare(x, z); return y + drawnLift(x, z, y); };      // everything stands on the paving
  const CREAM = of([0.88, 0.84, 0.73], 11), BRICK = of([0.62, 0.40, 0.28], 2), g = (n, u) => { const p = at(n, u); return ground(p[0], p[1]); };
  const arc = (rad, a0, a1, seg) => Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / seg, n = Math.sin(a) * rad, u = 18 + Math.cos(a) * rad * .55, p = at(n, u); return [p[0], ground(p[0], p[1]), p[1]]; }), third = -.4 + 8 / 14 * 2.2, end = -.4 + 2.2;
  // (outwards is to the right of the way the arc runs or to its left: found from its middle)
  const turn = l => { const m = at(0, 18), i = l.length >> 1, [x, z] = unit2(l[i + 1][0] - l[i][0], l[i + 1][2] - l[i][2]); return (l[i][0] - m[0]) * z - (l[i][2] - m[1]) * x > 0 ? 1 : -1; };
  const wallOf = (rad, a0, a1, seg, y, deep, col) => { const l = arc(rad, a0, a1, seg), s = turn(l), p = [[0, -.4], [0, y - .025], [.02, y], [deep - .02, y], [deep, y - .025], [deep, -.4]].map(([d, h]) => [d * s, h]); along(kit, l, s > 0 ? p.reverse() : p, col, { ends: true }); };
  for (let t = 0; t < 3; t++) wallOf(7.5 + t * .45, -.4, third, 22, .47 + t * .28, t < 2 ? .47 : .42, tone(CREAM, 1 - .03 * t)); wallOf(7.5, third, end, 16, .47, .40, CREAM); wallOf(8.45, third, end, 16, .58, .22, BRICK);
  const [fx, fz] = at(-8, 16), fy = g(-8, 16); kit.here(fx, fz); kit.turned([fx, fy, fz], [[1.15, -.3], [1.15, .62], [1.19, .64], [1.19, .71], [1.17, .73], [.98, .73], [.96, .71], [.96, .55], [.001, .52]], (i) => i > 7 ? of([0.10, 0.10, 0.105], 11) : CREAM, { seg: 40 });
  const IRON = of([0.17, 0.17, 0.18], 10); for (let i = -4; i <= 4; i++) { const o = i * .2, l = Math.sqrt(.95 * .95 - o * o); kit.tube([fx - l, fy + .70, fz + o], [fx + l, fy + .70, fz + o], .013, IRON); } kit.pipe(Array.from({ length: 28 }, (_, i) => [fx + Math.cos(i / 28 * 6.2832) * .95, fy + .70, fz + Math.sin(i / 28 * 6.2832) * .95]), .018, IRON, { closed: true });
  // stones: rough lumps standing in shallow water
  const stone = (n, u, r, h, col, id) => { const p = at(n, u), y = g(n, u); kit.here(p[0], p[1]); kit.turned([p[0], y + .16, p[1]], [[r, -.3], [r * 1.02, .1 * h], [r * .93, .4 * h], [r * .80, .72 * h], [r * .55, .93 * h], [.001, h]], (i, j) => tone(col, .82 + .34 * chance(i, j, id)), { seg: 13, hard: .5, bump: (w, q) => 1 + .16 * Math.sin(w * 2 + id * 1.3 + q * .8) + .09 * Math.sin(w * 5 + id * 2 + q * 2.4) }); };
  const GREY = of([0.36, 0.36, 0.37], 11), RUST = of([0.50, 0.33, 0.23], 11); stone(.4, 16.6, .34, 1.35, GREY, 1); stone(-.5, 17.4, .28, 1.0, RUST, 2); stone(.9, 17.2, .42, .34, GREY, 3);
  const [wx, wz] = at(.1, 16.9), wy = Math.max(...Array.from({ length: 12 }, (_, i) => g(.1 + 1.9 * Math.cos(i * .5236), 16.9 + 1.9 * Math.sin(i * .5236)))) + .04; kit.here(wx, wz); kit.turned([wx, wy, wz], [[1.95, -.6], [1.95, .06], [1.93, .08], [1.72, .08], [1.70, .06], [1.70, .02]], GREY, { seg: 44 }); kit.disc([wx, wy + .03, wz], [0, 1, 0], 1.71, of([0.10, 0.14, 0.15], 8), 44);
  // planters: a box of the seat wall's stone with a round bush
  for (const [n, u] of [[-10, 22], [-2, 23], [6, 22.5]]) { const p = at(n, u + .35), y = g(n, u + .35); kit.here(p[0], p[1]); kit.turned([p[0], y, p[1]], [[.50, -.3], [.52, .05], [.60, .48], [.60, .54], [.585, .56], [.52, .56], [.50, .53], [.49, .48], [.001, .50]], i => i > 6 ? of([0.24, 0.18, 0.14], 11) : CREAM, { seg: 26 }); shrub(kit, fine, p, y + .62, .46, .72, Math.round(u * 3), 170); }
}

// ---- the gate at the foot of the drive: stone pillars with a cap, both leaves open
export function gate(kit, terrainAt, { x, z, yaw, opening }) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (u, v, y) => { const X = x + u * c + v * s, Z = z - u * s + v * c; return [X, y, Z]; }, IRON = of([0.157, 0.192, 0.173], 10), PIL = of([0.71, 0.667, 0.57], 11), CAPS = of([0.866, 0.831, 0.749], 11);
  for (const side of [-1, 1]) {
    const u = side * (opening / 2 + .6), p = at(u, 0, 0), y0 = terrainAt(p[0], p[2]); kit.here(p[0], p[2]);
    for (let q = 0; q < 4; q++) { const a = yaw + q * Math.PI / 2, F = frame([p[0], p[2]], [Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)], y0), o = way(F, 0, 0, 1), l = way(F, 1, 0, 0), up = [0, 1, 0], r = .6, slab = (R, a0, a1, e, col) => { kit.face(F.at(-R + e, a0, R), F.at(R - e, a0, R), F.at(R - e, a1 - e, R), F.at(-R + e, a1 - e, R), o, col); kit.face(F.at(R - e, a0, R), F.at(R, a0, R - e), F.at(R, a1 - e, R - e), F.at(R - e, a1 - e, R), [o, l, l, o], col); kit.face(F.at(-R + e, a1 - e, R), F.at(R - e, a1 - e, R), F.at(R - e, a1, R - e), F.at(-R + e, a1, R - e), [o, o, up, up], col); };
      slab(r - .012, -.4, 3.13, .01, tone(PIL, .72)); for (let k = 0; k < 8; k++) slab(r, k ? k * .39 + .008 : -.4, (k + 1) * .39, .022, tone(PIL, .93 + .13 * chance(k, side, q)));
      slab(.66, 3.125, 3.20, .02, tone(CAPS, .8)); slab(.75, 3.20, 3.36, .03, CAPS); kit.face(F.at(-.72, 3.36, .72), F.at(.72, 3.36, .72), F.at(0, 3.52, 0), null, way(F, 0, .97, .22), CAPS); kit.face(F.at(-.73, 3.202, .75), F.at(.73, 3.202, .75), F.at(.6, 3.202, .6), F.at(-.6, 3.202, .6), [0, -1, 0], tone(CAPS, .7)); }
    // the open leaf runs uphill from the hinge: round bars between two rails, points on top; it follows the ground as before
    const P = (v, h) => { const q = at(u, v, 0); return [q[0], terrainAt(q[0], q[2]) + h, q[2]]; }, mid = at(u, 3.5, 0), my = terrainAt(mid[0], mid[2]), rail = (h, r) => { const a = at(u, .1, my + h), b = at(u, 7, my + h); kit.tube(a, b, r, IRON, { seg: 12, ends: 'ab' }); };
    kit.here(mid[0], mid[2]); for (const h of [.65, 2.2]) rail(h, .062); rail(1.95, .03);
    for (let v = .2; v <= 7; v += .5) { const heavy = v < .3 || v > 6.6, a = P(v, .5), b = P(v, 2.4); kit.pipe([a, b], heavy ? .055 : .026, IRON, { seg: heavy ? 12 : 8, ends: 'a' }); kit.turned(b, heavy ? [[.055, 0], [.075, .02], [.075, .05], [.04, .08], [.055, .12], [.045, .17], [.001, .2]] : [[.026, 0], [.042, .03], [.03, .07], [.001, .17]], IRON, { seg: 10, hard: .3 }); if (!heavy) { const m = P(v + .25, .5), t = P(v + .25, 2.2); if (v + .25 < 6.6) kit.pipe([m, t], .016, IRON, { seg: 6 }); } }
    for (const h of [.75, 2.1]) { const a = at(u, -.02, my + h), b = at(u, .24, my + h); kit.tube(a, b, .045, IRON, { seg: 10, ends: 'ab' }); }
  }
}

// ---- things that stand along the paths, each at its own origin (campusitemsmodel.js puts them in place)
export function items(Kit, far = false) {
  const make = fn => { const k = new Kit({ night: true }); k.lens = 0; fn(k); return k.geometry(); }, F = frame([0, 0], [1, 0], [0, 1], 0), BACK = frame([0, 0], [-1, 0], [0, -1], 0), IRON = of([0.23, 0.235, 0.25], 10), SLAT = of([0.29, 0.305, 0.32], 10), WOOD = of([0.50, 0.375, 0.235], 9), POST = of([0.40, 0.30, 0.165], 9);
  const lens = (k, fn) => { k.glow = .15; k.lens = 10; fn(); k.glow = -1; k.lens = 0; };
  const slab = (k, a, b, y0, y1, d0, d1, col, r = .01) => { const m = (d0 + d1) / 2; k.bar(F, a, b, y0, y1, m, d1, col, { r }); k.bar(BACK, -b, -a, y0, y1, -m, -d0, col, { r }); };
  if (far) {      // the same shapes and colours with few corners, for further away
    const M = of([0.72, 0.735, 0.76], 10), W = of([0.95, 0.94, 0.917], 10), D = of([0.165, 0.172, 0.19], 10), G = of([0.24, 0.335, 0.175], 3), box = (k, a, b, y0, y1, d0, d1, c) => slab(k, a, b, y0, y1, d0, d1, c, .004);
    const ball = (k, y, r, c, seg = 8) => k.turned([0, y, 0], Array.from({ length: 6 }, (_, j) => { const w = -1.5 + 3 * j / 5; return [Math.max(.001, r * Math.cos(w)), r * Math.sin(w)]; }), c, { seg, hard: -1 });
    return {
      disc: make(k => { k.turned([0, 0, 0], [[.08, -.05], [.06, 3.1]], M, { seg: 5 }); lens(k, () => k.turned([0, 0, 0], [[.1, 3.05], [.12, 3.2]], of([1, 0.93, 0.72], 10), { seg: 5 })); k.turned([0, 0, 0], [[.10, 3.21], [.55, 3.225], [.54, 3.26], [.001, 3.33]], of([0.835, 0.845, 0.86], 10), { seg: 12 }); }),
      globe: make(k => { k.turned([0, 0, 0], [[.07, -.05], [.05, 2.32]], D, { seg: 5 }); lens(k, () => ball(k, 2.55, .28, of([0.957, 0.945, 0.918], 10))); }),
      lantern: make(k => { k.turned([0, 0, 0], [[.055, -.05], [.04, 3.27]], W, { seg: 5 }); lens(k, () => k.turned([0, 0, 0], [[.21, 3.29], [.21, 3.69]], of([0.965, 0.906, 0.69], 10), { seg: 4 })); k.turned([0, 0, 0], [[.27, 3.70], [.001, 3.9]], W, { seg: 4 }); }),
      bench: make(k => { box(k, -.75, .75, .44, .475, -.20, .205, SLAT); box(k, -.75, .75, .58, .875, -.225, -.185, SLAT); for (const s of [-.62, .62]) box(k, s - .022, s + .022, 0, .44, -.2, .19, IRON); }),
      sign: make(k => { k.turned([0, 0, -.045], [[.05, -.1], [.045, 2.1]], of([0.23, 0.235, 0.25], 10), { seg: 5 }); box(k, -.45, .45, 1.625, 2.075, -.02, .02, of([1, 1, 1], 10)); }),
      fence: make(k => { for (const s of [-1, 1]) k.tube([s, -.15, 0], [s, .9, 0], .055, POST, { seg: 5, ends: 'b' }); for (const y of [.72, .38]) k.tube([-1.13, y, 0], [1.13, y, 0], .042, WOOD, { seg: 5 }); }),
      hedge: make(k => hedge(k, null, [-1.1, 0, 1.1].map(x => [x, 0, 0]), .7, .87)),
      tree: make(k => { const leaf = of([0.205, 0.32, 0.15], 3); k.tube([0, -.1, 0], [0, 1.7, 0], .1, of([0.33, 0.26, 0.20], 9), { r2: .05, seg: 5 }); for (const [x, y, z, r] of [[0, 2.15, 0, .66], [.36, 2.0, .2, .46], [-.34, 2.08, -.22, .48], [.02, 2.5, -.08, .46], [-.1, 1.98, .38, .42]]) k.turned([x, y, z], Array.from({ length: 5 }, (_, j) => { const w = -1.5 + 3 * j / 4; return [Math.max(.001, r * .95 * Math.cos(w)), r * .92 * Math.sin(w)]; }), (i, j) => tone(leaf, .8 + .1 * i + .12 * chance(i, j, r)), { seg: 7, hard: -1 }); }),
      bollard: make(k => k.turned([0, 0, 0], [[.10, -.05], [.09, .45], [.06, .54], [.001, .56]], D, { seg: 8 })),
    };
  }
  return {
    disc: make(k => lampPost(k, [0, 0, 0], 18)),
    globe: make(k => { const c = [0, 0, 0], B = of([0.165, 0.172, 0.19], 10); k.turned(c, [[.13, -.05], [.13, .04], [.10, .06], [.07, .1], [.06, .3], [.045, .34], [.045, 2.2], [.07, 2.22], [.11, 2.27], [.12, 2.32], [.10, 2.34]], B, { seg: 14 }); lens(k, () => k.turned([0, 2.55, 0], Array.from({ length: 11 }, (_, i) => { const w = -1.25 + (Math.PI / 2 + 1.25) * i / 10; return [Math.max(.001, .28 * Math.cos(w)), .28 * Math.sin(w)]; }), of([0.957, 0.945, 0.918], 10), { seg: 20, hard: -1 })); }),
    lantern: make(k => { const W = of([0.95, 0.94, 0.917], 10), R = [[1, 0], [0, 1], [-1, 0], [0, -1]]; k.turned([0, 0, 0], [[.12, -.05], [.12, .05], [.09, .08], [.055, .12], [.05, .2], [.04, 3.1], [.08, 3.16], [.10, 3.24]], W, { seg: 14 }); for (const [c, s] of R) { const G = frame([0, 0], [c, s], [-s, c], 0), o = way(G, 0, 0, 1); lens(k, () => k.face(G.at(-.13, 3.31, .14), G.at(.13, 3.31, .14), G.at(.13, 3.67, .14), G.at(-.13, 3.67, .14), o, of([0.965, 0.906, 0.69], 10)));
      k.bar(G, -.17, .17, 3.25, 3.31, 0, .17, W, { r: .01, open: 'lr' }); k.bar(G, -.17, .17, 3.67, 3.71, 0, .17, W, { r: .01, open: 'lr' }); k.bar(G, .125, .165, 3.30, 3.68, .1, .16, W, { r: .006, open: 'bt' }); k.bar(G, -.165, -.125, 3.30, 3.68, .1, .16, W, { r: .006, open: 'bt' }); k.face(G.at(-.21, 3.71, .21), G.at(.21, 3.71, .21), G.at(0, 3.9, 0), null, way(G, 0, .74, .67), W); k.face(G.at(-.21, 3.71, .21), G.at(.21, 3.71, .21), G.at(.12, 3.708, .12), G.at(-.12, 3.708, .12), [0, -1, 0], W); } k.turned([0, 3.88, 0], [[.02, 0], [.035, .03], [.02, .06], [.001, .075]], W, { seg: 10, hard: -1 }); }),
    bench: make(k => { for (let i = 0; i < 4; i++) slab(k, -.75, .75, .44, .475, -.20 + i * .105, -.112 + i * .105, SLAT); for (let i = 0; i < 3; i++) slab(k, -.75, .75, .58 + i * .105, .665 + i * .105, -.205 - i * .012, -.175 - i * .012, SLAT);
      for (const s of [-.62, .62]) { k.pipe([[s, 0, .20], [s, .03, .19], [s, .40, .17], [s, .425, .14], [s, .425, -.15], [s, .45, -.215], [s, .88, -.255]], .022, IRON, { seg: 10, ends: 'ab' }); k.pipe([[s, .42, -.14], [s, .2, -.17], [s, 0, -.23]], .022, IRON, { seg: 10, ends: 'b' }); k.pipe([[s, .40, .18], [s, .60, .19], [s, .645, .15], [s, .65, -.1], [s, .64, -.225]], .017, IRON, { seg: 8 }); for (const z of [.20, -.23]) k.turned([s, -.01, z], [[.05, 0], [.05, .015], [.022, .03]], IRON, { seg: 10 }); } }),
    sign: make(k => { k.turned([0, 0, -.045], [[.05, -.1], [.045, 2.1], [.001, 2.12]], of([0.23, 0.235, 0.25], 10), { seg: 12 }); const W = of([1, 1, 1], 10); slab(k, -.45, .45, 1.625, 2.075, -.02, .02, W, .012); for (const G of [F, BACK]) k.ring(G, { a: -.43, b: .43, y0: 1.645, y1: 2.055 }, .014, .02, .026, of([0.45, 0.46, 0.47], 10), { r: .003, outer: true }); }),
    fence: make(k => { for (const s of [-1, 1]) { k.pipe([[s, -.15, 0], [s, .84, 0], [s, .9, 0]], [.06, .055, .035], POST, { seg: 10, ends: 'b' }); } for (const [y, t] of [[.72, .012], [.38, -.01]]) k.pipe([[-1.13, y - .01, .012], [-.4, y + t, .006], [.35, y - t, -.006], [1.13, y + .01, -.012]], [.026, .042, .044, .026], WOOD, { seg: 9, ends: 'ab' }); }),
    hedge: make(k => { const l = [-1.1, -.55, 0, .55, 1.1].map(x => [x, 0, 0]); hedge(k, k, l, .7, .85, 80); }),
    tree: make(k => { k.pipe([[0, -.1, 0], [.02, .6, .01], [-.01, 1.3, 0], [.01, 1.7, .01]], [.115, .09, .075, .05], of([0.33, 0.26, 0.20], 9), { seg: 10 }); for (const [a, b] of [[[0, 1.2, 0], [.38, 1.75, .15]], [[0, 1.25, 0], [-.3, 1.8, -.22]], [[0, 1.3, 0], [-.05, 1.85, .36]]]) k.pipe([a, b], [.045, .02], of([0.33, 0.26, 0.20], 9), { seg: 6 });
      const lump = [[0, 2.15, 0, .66], [.36, 2.0, .2, .46], [-.34, 2.08, -.22, .48], [.02, 2.5, -.08, .46], [-.1, 1.98, .38, .42]]; lump.forEach(([x, y, z, r], i) => { k.turned([x, y, z], Array.from({ length: 7 }, (_, j) => { const w = -Math.PI / 2 + Math.PI * j / 6; return [Math.max(.001, r * .84 * Math.cos(w)), r * .8 * Math.sin(w)]; }), of([0.155, 0.24, 0.12], 3), { seg: 9, hard: -1 }); leaves(k, Math.round(r * r * 560), (a, b) => { const w = a * 6.2832, h = b * 2 - 1, q = Math.sqrt(1 - h * h), n = [Math.cos(w) * q, h, Math.sin(w) * q]; return [[x + n[0] * r * .9, y + n[1] * r * .88, z + n[2] * r * .9], n]; }, { seed: 300 + i, size: .115, wild: .7, tint: [0.27, 0.44, 0.19], spread: .42 }); }); }),
    bollard: make(k => { const B = of([0.165, 0.172, 0.19], 10); k.turned([0, 0, 0], [[.12, -.05], [.12, .02], [.09, .035], [.09, .42], [.10, .43], [.10, .455], [.09, .465], [.088, .5], [.06, .54], [.001, .56]], B, { seg: 18 }); }),
  };
}
