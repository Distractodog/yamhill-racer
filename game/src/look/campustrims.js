// The campus's small trims in the detailed look: sashes, sills, brick heads, joints in the stone, cap edges, gutters, ridge
// caps, panelled doors, handles, posts. They lie a few millimetres to centimetres in front of the buildings' own faces and
// are drawn only near the camera, so nothing jumps where they end. The builders say where things are (campusdeco.js trace).
import { edges } from '../campus.js';
import { frame } from '../campusdeco.js';
import { chance, of, tone, way } from './campuskit.js';

const STONE = of([0.90, 0.865, 0.785], 11), STEEL = of([0.62, 0.63, 0.64], 10), DARK = of([0.13, 0.13, 0.135], 10), RUBBER = of([0.09, 0.09, 0.095], 11), HEAD = of([0.735, 0.485, 0.345], 3), WHITE = of([0.90, 0.89, 0.85], 10);
const put = (kit, F, s = 0) => { const p = F.at(s, 0, 0); kit.here(p[0], p[2]); };
const EPS = .006;

export const trimsFor = kit => ({
  kit,
  window(F, h, d, { lights, rail, frameCol, bar }) {
    put(kit, F, (h.a + h.b) / 2); const c = frameCol, door = bar >= .1, w = (h.b - h.a - bar) / lights;
    kit.ring(F, h, bar + EPS, d, d + (door ? .05 : .045), c, { r: .01 });
    for (let i = 1; i < lights; i++) { const s = h.a + bar / 2 + w * i; kit.bar(F, s - bar / 2 - EPS, s + bar / 2 + EPS, h.y0 + bar, h.y1 - bar, d, d + (door ? .045 : .035), c, { open: 'bt', r: .008 }); }
    const mid = h.y0 + (h.y1 - h.y0) * rail;
    if (door) return this.leaves(F, h, d, { lights, w, bar, c, mid });
    if (!rail) return;
    // two sashes one behind the other: the lower one stands further out
    for (let i = 0; i < lights; i++) {
      const a = h.a + bar / 2 + w * i + bar / 2, b = a + w - bar, r = .032;
      kit.ring(F, { a, b, y0: h.y0 + bar, y1: mid + bar * .45 }, r, d, d + .028, c, { r: .007 }); kit.ring(F, { a, b, y0: mid + bar * .5, y1: h.y1 - bar }, r, d, d + .014, c, { r: .005 });
      kit.bar(F, a, b, mid - bar * .55, mid + bar * .55, d, d + .034, c, { open: 'lr', r: .007 });
      if (w > .8) { const s = (a + b) / 2; kit.bar(F, s - .03, s + .03, mid + bar * .55, mid + bar * .55 + .018, d + .012, d + .03, STEEL, { r: .004 }); }
    }
  },
  // glass doors: stiles and rails of each leaf, a kick plate, bars to push, hinges
  leaves(F, h, d, { lights, w, bar, c, mid }) {
    const low = h.y0 + bar, tall = mid - bar / 2; const pairs = lights > 2 ? [1, 2] : [0, 1];
    for (let i = 0; i < lights; i++) {
      const a = h.a + bar / 2 + w * i + bar / 2, b = a + w - bar, leaf = pairs.includes(i), side = i === pairs[0] ? 1 : -1; if (!leaf) { kit.ring(F, { a, b, y0: low, y1: tall }, .03, d, d + .02, c); continue; }
      kit.ring(F, { a: a + .006, b: b - .006, y0: low + .01, y1: tall - .006 }, .075, d, d + .032, tone(c, 1.12), { r: .008 });
      kit.bar(F, a + .08, b - .08, low + .085, low + .29, d, d + .026, STEEL, { r: .004 });
      const s = side > 0 ? b - .045 : a + .045, y = h.y0 + 1.05; const P = (x, q, o) => F.at(x, q, o);
      kit.pipe([P(s, y - .28, d + .03), P(s, y - .28, d + .085), P(s, y - .25, d + .1), P(s, y + .25, d + .1), P(s, y + .28, d + .085), P(s, y + .28, d + .03)], .013, STEEL, { seg: 10 });
      kit.disc(P(s, y + .42, d + .034), F.out, .028, STEEL, 12);
      const o = side > 0 ? a + .012 : b - .012; for (const q of [.22, .5, .8]) kit.tube(P(o, low + (tall - low) * q - .05, d + .036), P(o, low + (tall - low) * q + .05, d + .036), .012, STEEL, { ends: 'ab' });
      kit.bar(F, a, b, low - .012, low + .016, d, d + .034, RUBBER, { r: .003 });
    }
    kit.bar(F, h.a, h.b, h.y0 - .004, h.y0 + .022, d, d + .16, STEEL, { r: .01, open: 'b' });
  },
  sill(F, h, d, col = null) { put(kit, F, (h.a + h.b) / 2); const o = col ? .05 : .078; kit.bar(F, h.a - o, h.b + o, h.y0 - (col ? .1 : .158), h.y0 + .004, d, d + .079 + (col ? .02 : 0), col || STONE, { r: col ? .012 : .018 }); if (!col) kit.bar(F, h.a + .002, h.b - .002, h.y0 - .01, h.y0 + .022, d - .11, d + .05, tone(STONE, .97), { open: 'lrb', r: .012 }); else { const w = .1; for (const [a, b] of [[h.a - w, h.a], [h.b, h.b + w]]) kit.bar(F, a, b, h.y0, h.y1, d, d + .024, col, { open: 'bt', r: .006 }); kit.bar(F, h.a - w - .02, h.b + w + .02, h.y1, h.y1 + .13, d, d + .032, col, { r: .008 }); kit.bar(F, h.a - w - .035, h.b + w + .035, h.y1 + .13, h.y1 + .152, d, d + .055, col, { r: .008 }); } },
  // a head of standing bricks over an opening, each a little different
  lintel(F, h, d) {
    put(kit, F, (h.a + h.b) / 2); const a = h.a - .1, n = Math.round((h.b - h.a + .2) / .082), w = (h.b - h.a + .2) / n, y0 = h.y1 + .002, y1 = h.y1 + .222, out = way(F, 0, 0, 1), P = F.at;
    for (let i = 0; i < n; i++) { const s = a + w * i, k = .84 + .26 * chance(h.a * 3 + i, h.y1), c = tone(HEAD, k), z = d + .010 + .004 * chance(i, h.y1 * 7), x0 = s + .006, x1 = s + w - .006;
      kit.face(P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z), out, c); for (const [x, k2] of [[x0, -1], [x1, 1]]) kit.face(P(x, y0, z), P(x, y1, z), P(x, y1, d), P(x, y0, d), way(F, k2, 0, .3), tone(c, .7)); }
    kit.face(P(a, y1, d + .012), P(h.b + .1, y1, d + .012), P(h.b + .1, y1, d), P(a, y1, d), [0, 1, 0], HEAD);
  },
  // cap stones along a parapet: lengths of a good metre with open joints, all edges rounded
  coping(pts, y, tall, over, col = STONE) {
    // at a corner one length runs through and the other ends at it
    const E = edges(pts), T = .132, out = (e, f) => f.ux * e.ox + f.uz * e.oz < 0;      // does f turn away from e's outer side?
    for (const [j, e] of E.entries()) {
      const from = out(E[(j + E.length - 1) % E.length], e), to = out(e, E[(j + 1) % E.length]);
      const F = frame(e.p, [e.ux, e.uz], [e.ox, e.oz], 0), a = from ? -over - .012 : over - .12, b = to ? e.L + over - T + .012 : e.L - over - .012, n = Math.max(1, Math.round((b - a) / 1.35)), w = (b - a) / n;
      for (let i = 0; i < n; i++) { put(kit, F, a + w * (i + .5)); kit.bar(F, a + w * i + (i ? .005 : 0), a + w * (i + 1) - (i < n - 1 ? .005 : 0), y - EPS, y + tall + EPS, over - .12, over + .012, tone(col, .97 + .07 * chance(i, e.L)), { r: Math.min(.03, tall * .2) }); }
    }
  },
  pointed(F, c, W, y0, spring, arc, d) {
    put(kit, F, c); const lead = DARK, P = (x, y) => F.at(c + x, y, d + .02), r = .028;
    for (const k of [-1, 1]) kit.pipe([P(W * k * .985, y0), P(W * k * .985, spring), ...arc.map(([x, y]) => P(x * k * .985, y))], r * 1.3, lead, { seg: 6 });
    const n = Math.max(1, Math.round((spring - y0) / .95)); kit.pipe([P(0, y0), P(0, arc.at(-1)[1])], r * .8, lead, { seg: 6 }); for (let i = 1; i <= n; i++) { const y = y0 + (spring - y0) * i / n; kit.pipe([P(-W, y), P(W, y)], r * .7, lead, { seg: 6 }); }
  },
  door(F, h, d, col, kind, framed = false) {
    put(kit, F, (h.a + h.b) / 2); const P = F.at, w = h.b - h.a, tall = h.y1 - h.y0;
    if (kind === 'barn') {      // two leaves of boards, white battens with a cross, a rail to slide on
      const m = (h.a + h.b) / 2, t = .13;
      for (const [a, b] of [[h.a, m - .01], [m + .01, h.b]]) { const g = { a, b, y0: h.y0 + .04, y1: h.y1 }; kit.ring(F, g, t, d, d + .035, WHITE, { r: .008, outer: true }); const y = h.y0 + tall * .5; kit.bar(F, a + t, b - t, y - t / 2, y + t / 2, d, d + .032, WHITE, { open: 'lr' });
        for (const [y0, y1] of [[g.y0 + t, y - t / 2], [y + t / 2, g.y1 - t]]) { const A = [a + t, y0], B = [b - t, y1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = (B[1] - A[1]) / l * t / 2, ny = (B[0] - A[0]) / l * t / 2; for (const f of [1, -1]) { const X = x => f > 0 ? x : a + b - x, z = d + (f > 0 ? .028 : .024), q = [[A[0], A[1] + ny], [A[0] + nx, A[1]], [B[0], B[1] - ny], [B[0] - nx, B[1]]].map(([x, y]) => P(X(x), y, z)); kit.face(...q, F.out, WHITE); } } }
      for (const [k, s] of [[-1, m - .1], [1, m + .1]]) kit.pipe([P(s, h.y0 + 1.0, d + .03), P(s, h.y0 + 1.0, d + .09), P(s, h.y0 + 1.3, d + .09), P(s, h.y0 + 1.3, d + .03)], .013, DARK, { seg: 8 });
      return;
    }
    const leaves = kind === 'double' ? 2 : 1, l = w / leaves;
    kit.ring(F, h, .055, d, d + .05, framed ? tone(col, 1.1) : WHITE, { r: .008 });
    if (!framed) { const c = .11; for (const [a, b] of [[h.a - c, h.a], [h.b, h.b + c]]) kit.bar(F, a, b, h.y0, h.y1, 0, .026, WHITE, { open: 'bt' }); kit.bar(F, h.a - c - .03, h.b + c + .03, h.y1, h.y1 + .15, 0, .036, WHITE, { r: .01 }); kit.bar(F, h.a - c - .05, h.b + c + .05, h.y1 + .15, h.y1 + .175, 0, .07, WHITE, { r: .01 }); }
    for (let i = 0; i < leaves; i++) {
      const a = h.a + l * i + (i ? .006 : .055), b = h.a + l * (i + 1) - (i < leaves - 1 ? .006 : .055), m = (a + b) / 2, c = tone(col, 1.06), y0 = h.y0 + .03, H = tall - .09;
      for (const [u0, u1, v0, v1] of [[.13, .47, .07, .36], [.53, .87, .07, .36], [.13, .47, .43, .72], [.53, .87, .43, .72], [.13, .47, .78, .93], [.53, .87, .78, .93]]) {
        const g = { a: a + (b - a) * u0, b: a + (b - a) * u1, y0: y0 + H * v0, y1: y0 + H * v1 }; kit.ring(F, g, .022, d, d + .012, c, { r: .008, outer: true }); kit.bar(F, g.a + .05, g.b - .05, g.y0 + .05, g.y1 - .05, d, d + .009, c, { r: .008 }); }
      const s = leaves > 1 ? (i ? a + .07 : b - .07) : b - .07, y = h.y0 + 1.02; kit.bar(F, s - .025, s + .025, y - .11, y + .11, d, d + .008, STEEL, { r: .003 }); kit.pipe([P(s, y, d), P(s, y, d + .055), P(s + (s > m ? -.02 : .02), y, d + .062), P(s + (s > m ? -.12 : .12), y, d + .06)], .010, STEEL, { seg: 9, ends: 'b' });
      const o = s > m ? a + .004 : b - .004; for (const q of [.12, .5, .86]) kit.tube(P(o, h.y0 + tall * q - .05, d + .055), P(o, h.y0 + tall * q + .05, d + .055), .009, STEEL, { ends: 'ab' });
    }
    kit.bar(F, h.a - .02, h.b + .02, h.y0 - .02, h.y0 + .02, framed ? d : d + .02, (framed ? d : 0) + .12, STEEL, { r: .008 });
  },
  roof({ type, eave, wall, yE, yR, ridge, over, thick, col, board, metal, open }) {
    const [A, B, C, D] = eave, E = edges(eave), up = (p, y) => [p[0], y, p[1]];
    const line = (p, q, r, c, seg = 9) => { const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 12)); for (let i = 0; i < n; i++) { const at = t => p.map((v, k) => v + (q[k] - v) * t); const a = at(i / n), b = at((i + 1) / n); kit.here((a[0] + b[0]) / 2, (a[2] + b[2]) / 2); kit.pipe([a, b], r, c, { seg, ends: (i ? '' : 'a') + (i < n - 1 ? '' : 'b') }); } };
    // ridge and hips: a rounded cap that sits on both slopes
    const cap = tone(col, metal ? 1.02 : .9, 10), low = metal ? .02 : .035, sink = p => [p[0], p[1] - low, p[2]];
    if (Math.hypot(ridge[0][0] - ridge[1][0], ridge[0][2] - ridge[1][2]) > .1) { const [p, q] = ridge, l = Math.hypot(q[0] - p[0], q[2] - p[2]), o = type === 'gable' ? .035 / l : 0, far = (a, b) => sink([a[0] + (a[0] - b[0]) * o, a[1], a[2] + (a[2] - b[2]) * o]); line(far(p, q), far(q, p), .075, cap, 10); }
    if (type === 'hip') { const near = p => { const a = Math.hypot(p[0] - ridge[0][0], p[1] - ridge[0][2]), b = Math.hypot(p[0] - ridge[1][0], p[1] - ridge[1][2]); return a < b ? ridge[0] : ridge[1]; }; for (const p of eave) line(sink(up(p, yE + .012)), sink(near(p)), .062, cap, 8); }
    if (open) return;
    // gutters along the level edges, a pipe down at each end; along a gable a board with a dark drip edge
    E.forEach((e, i) => {
      const F = frame(e.p, [e.ux, e.uz], [e.ox, e.oz], 0), level = type === 'hip' || i % 2 === 0, n = Math.max(1, Math.ceil(e.L / 12));
      if (!level) { const g = i === 1 ? ridge[1] : ridge[0]; for (const [p, q] of [[up(e.p, yE), g], [g, up(e.q, yE)]]) { kit.here(p[0], p[2]); const o = [e.ox, 0, e.oz], v = (k, y, z) => { const b = k ? q : p; return [b[0] + o[0] * z, b[1] + y, b[2] + o[2] * z]; }; for (const [y0, y1, z, c] of [[-.055, .012, .028, tone(col, .8, 10)], [-thick - .012, -.055, .016, board]]) { kit.face(v(0, y0, z), v(1, y0, z), v(1, y1, z), v(0, y1, z), o, c); kit.face(v(0, y1, z), v(1, y1, z), v(1, y1, -.05), v(0, y1, -.05), [0, 1, 0], c); kit.face(v(0, y0, z), v(1, y0, z), v(1, y0, 0), v(0, y0, 0), [0, -1, 0], tone(c, .7)); } } return; }
      const g = metal ? tone(board, .95) : WHITE, prof = [[.004, -.01], [.004, -.105], [.03, -.128], [.085, -.128], [.115, -.10], [.125, -.02], [.112, -.02], [.102, -.092], [.03, -.112]].map(([z, y]) => [z, yE + y]);
      for (let k = 0; k < n; k++) { const a = e.L * k / n, b = e.L * (k + 1) / n; put(kit, F, (a + b) / 2);
        for (let j = 1; j + 1 < prof.length; j++) { const [z0, y0] = prof[j], [z1, y1] = prof[j + 1], nz = y1 - y0, ny = -(z1 - z0), l = Math.hypot(nz, ny) || 1; kit.face(F.at(a, y0, z0), F.at(b, y0, z0), F.at(b, y1, z1), F.at(a, y1, z1), way(F, 0, ny / l, nz / l), j > 5 ? tone(g, .55) : g); }
        if (!k) kit.face(F.at(0, yE - .02, .12), F.at(0, yE - .11, .11), F.at(0, yE - .125, .02), F.at(0, yE - .02, .02), way(F, -1, 0, 0), g); if (k === n - 1) kit.face(F.at(e.L, yE - .02, .12), F.at(e.L, yE - .11, .11), F.at(e.L, yE - .125, .02), F.at(e.L, yE - .02, .02), way(F, 1, 0, 0), g); }
      this.pipes?.push({ F, L: e.L, over, yE, g });
    });
  },
  porch(E, posts, y1, t, col, post, doors, ground) {
    for (const e of E) { const F = frame(e.p, [e.ux, e.uz], [e.ox, e.oz], 0), n = Math.max(1, Math.ceil(e.L / 12)); for (let k = 0; k < n; k++) { const a = k ? e.L * k / n : -.022, b = k < n - 1 ? e.L * (k + 1) / n : e.L - .05; put(kit, F, (a + b) / 2); kit.bar(F, a, b, y1 - t - .01, y1 + .012, -.05, .022, post, { open: (k ? 'l' : '') + (k < n - 1 ? 'r' : ''), r: .012 }); } }
    for (const q of posts) {
      kit.here(q.x, q.z); const F = frame([q.x, q.z], [q.e.ux, q.e.uz], [q.e.ox, q.e.oz], 0), top = y1 - t;
      for (const [r, a, b, z] of [[.088, q.g - .05, top, .012], [.125, q.g - .05, q.g + .2, .015], [.105, top - .16, top - .05, .012], [.13, top - .05, top - .006, .012]]) { const R = [[1, 0], [0, 1], [-1, 0], [0, -1]]; for (const [c, s] of R) { const G = { u: [F.u[0] * c + F.n[0] * s, F.u[1] * c + F.n[1] * s], n: [-F.u[0] * s + F.n[0] * c, -F.u[1] * s + F.n[1] * c], out: null, at: null }; G.at = (x, y, d) => [q.x + G.u[0] * x + G.n[0] * d, y, q.z + G.u[1] * x + G.n[1] * d];
        const o = way(G, 0, 0, 1), l = way(G, -1, 0, 0), m = way(G, 1, 0, 0), g = r - z; kit.face(G.at(-g, a, r), G.at(g, a, r), G.at(g, b - z, r), G.at(-g, b - z, r), o, post); kit.face(G.at(g, a, r), G.at(r, a, g), G.at(r, b - z, g), G.at(g, b - z, r), [o, m, m, o], post); if (r > .09) { kit.face(G.at(-g, b - z, r), G.at(g, b - z, r), G.at(g, b, g), G.at(-g, b, g), [o, o, [0, 1, 0], [0, 1, 0]], post); kit.face(G.at(-g, b, g), G.at(g, b, g), G.at(0, b, 0), null, [0, 1, 0], post); if (a > q.g + 1) kit.face(G.at(-g, a, r), G.at(g, a, r), G.at(0, a, 0), null, [0, -1, 0], post); } } }
    }
    // rails between posts, open where a door is and wherever the ground falls away
    posts.forEach((p, i) => {
      const q = posts[(i + 1) % posts.length]; if (p.e !== q.e && Math.hypot(p.x - q.x, p.z - q.z) > 6) return; const L = Math.hypot(q.x - p.x, q.z - p.z); if (L < .8 || Math.abs(p.g - q.g) > .5) return;
      const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2; if (doors.some(d => Math.hypot(d[0] - mx, d[1] - mz) < 4.6 + d[2] / 2)) return;
      kit.here(mx, mz); const at = (s, y) => [p.x + (q.x - p.x) * s / L, p.g + (q.g - p.g) * s / L + y, p.z + (q.z - p.z) * s / L], a = .09, b = L - .09; kit.pipe([at(a, .92), at(b, .92)], .032, post, { seg: 10 }); kit.pipe([at(a, .16), at(b, .16)], .024, post, { seg: 8 });
      const n = Math.round((b - a) / .14); for (let k = 1; k < n; k++) { const s = a + (b - a) * k / n; kit.pipe([at(s, .16), at(s, .9)], .013, post, { seg: 6 }); }
    });
  },
});
// The pipes from the gutters to the ground, at both ends of an eave
export function downpipes(kit, list, ground) {
  for (const { F, L, over, yE, g } of list) for (const s of [over + .22, L - over - .22]) {
    const w = .06 - over, foot = F.at(s, 0, w), y = ground(foot[0], foot[2]); if (yE - y < 1.2) continue; kit.here(foot[0], foot[2]);
    kit.pipe([F.at(s, yE - .12, .065), F.at(s, yE - .2, .065), F.at(s, yE - .28, .03), F.at(s, yE - .3 - over * .55, w - .0), F.at(s, yE - .42 - over * .6, w), F.at(s, y + .22, w), F.at(s, y + .12, w + .05), F.at(s, y + .08, w + .22)], .038, g, { seg: 10, ends: 'b' });
    for (let h = y + .6; h < yE - .8; h += 1.5) kit.bar(F, s - .055, s + .055, h, h + .035, -over, w + .045, g, { r: .004 });
  }
}
