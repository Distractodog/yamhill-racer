// A bridge from close by: truss members built up from plates, channels and lacing, gusset plates with rivets, guard rails
// with their W, concrete with chamfered edges. Every member runs between the points of bridgeplan.js and fills the same
// outline as the solid one (bridgerails.js), so what one sees is still what one hits. Drawn in the closeworker.js thread.
import { along, cross, minus, unit, CloseMesh } from './closemesh.js';

const as = (hex, s) => { const c = [(hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; c.s = s; return c; }, tone = (c, k) => { const o = c.map(v => v * k); o.s = c.s; return o; };
const CONCRETE = as(0xb5b6ae, 11), RAIL = as(0xc2c6c2, 10), STEEL = as(0x95b9a1, 10), UP = [0, 1, 0];
const BARS = [.55, 1.1], RAIL_TOP = 1.18, DEPTH = 1.2, PIER = [1.2, 1.6], k3 = (v, k) => [v[0] * k, v[1] * k, v[2] * k], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// What the page sends of its plans (functions cannot be sent): the deck's cross sections every few metres
export function bridgeData(plans) {
  const list = plans.map(({ r, L, at, sides, rails, posts, piers, frame }) => { const n = Math.max(1, Math.ceil(L / 4)); return { truss: r.bridge === 'truss', way: minus(at(L), at(0)), sides, rows: Array.from({ length: n + 1 }, (_, i) => { const s = L * i / n; return [at(s), at(s, 1)]; }), rails: rails.map(({ a, b, edge }) => ({ a, b, edge })), posts, piers: piers.map(({ bottom, top }) => ({ bottom, top })), frame }; });
  if (plans.extra) list.push({ sides: [], rows: [], way: [1, 0, 0], rails: plans.extra.rails.map(({ a, b }) => ({ a, b, edge: 0 })), posts: plans.extra.posts, piers: [], frame: [] }); return list;
}

function railing(m, p) {
  const col = p.truss ? STEEL : RAIL, rows = 12, high = .312;
  for (const { a, b, edge } of p.rails) {
    const t = unit(minus(b, a)), flat = unit([t[2], 0, -t[0]]), into = edge > 0 ? 1 : -1, n0 = k3(flat, 1), inward = p.truss === undefined || !edge ? n0 : k3(n0, into * (dotWay(p, t) >= 0 ? -1 : 1));
    // the W: two ridges towards the road, seen from both sides
    for (const side of [1, -1]) m.sheet([a, b].map(q => Array.from({ length: rows + 1 }, (_, i) => { const y = -high / 2 + high * i / rows, w = 4 * Math.PI * y / high, d = -.036 * Math.cos(w) + side * .004, slope = .036 * Math.sin(w) * 4 * Math.PI / high, n = unit([inward[0] * side, -slope * side, inward[2] * side]); return [[q[0] + inward[0] * d, q[1] + BARS[0] + y, q[2] + inward[2] * d], n]; })), col);
    m.tube([[a[0], a[1] + BARS[1], a[2]], [b[0], b[1] + BARS[1], b[2]]], .058, 12, col, true);
  }
  const f = unit([p.way[0], 0, p.way[2]]), s = [f[2], 0, -f[0]];
  for (const [x, y, z] of p.posts) { const b = (y0, y1, h, soft, skip = '') => m.block([x, y + (y0 + y1) / 2, z], k3(f, h), [0, (y1 - y0) / 2, 0], k3(s, h), CONCRETE, soft, skip); b(-.05, .1, .125, .012, 'y-'); b(.1, RAIL_TOP - .06, .1, .014, 'y+y-'); b(RAIL_TOP - .06, RAIL_TOP + .005, .118, .014); }
}
const dotWay = (p, t) => p.way[0] * t[0] + p.way[2] * t[2];

function deck(m, p) {
  const { rows, sides } = p, at = ([c, d], o, y) => [c[0] + (d[0] - c[0]) * o, c[1] + (d[1] - c[1]) * o + y, c[2] + (d[2] - c[2]) * o];
  for (const e of sides) {
    const k = Math.sign(e) || 1, line = [[0, .05], [.27, .05], [.3, .02], [.3, -.34], [.26, -.38], [.18, -.4], [.18, -1.1], [.13, .05 - DEPTH], [0, .05 - DEPTH], [0, -DEPTH]].map(([o, y]) => [e + k * o, y]).concat([[0, -DEPTH]]);      // the edge beam stands out over a web set back, and ends in a chamfer
    for (let i = 1; i < rows.length; i++) for (let j = 1; j < line.length; j++) { const [o0, y0] = line[j - 1], [o1, y1] = line[j], [a, b] = [rows[i - 1], rows[i]], out = minus(a[1], a[0]), dy = y0 - y1, dx = (o1 - o0) * k; m.quad(at(a, o0, y0), at(b, o0, y0), at(b, o1, y1), at(a, o1, y1), j === 6 ? tone(CONCRETE, .94) : CONCRETE, [out[0] * k * dy, dx, out[2] * k * dy]); }
    for (const [i, way] of [[0, -1], [rows.length - 1, 1]]) { const c = at(rows[i], 0, -.03), w = k3(p.way, way); for (let j = 1; j < line.length; j++) m.tri(c, at(rows[i], ...line[j - 1]), at(rows[i], ...line[j]), CONCRETE, w); }
  }
}
// a pier with rounded corners on a footing, widening to its head
function pier(m, { bottom, top }) {
  const [z, x] = PIER, r = .22, ring = grow => { const out = []; for (const [cx, cz, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= 5; i++) { const a = (a0 + 18 * i) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); out.push([cx * (x / 2 - r) + c * (r + grow), cz * (z / 2 - r) + s * (r + grow), c, s]); } return [...out, out[0]]; };
  const line = [[.12, bottom[1]], [.12, bottom[1] + .75], [0, bottom[1] + .85], [0, top[1] - .55], [.06, top[1] - .42], [.06, top[1]]], put = (g, y) => ring(g).map(([a, b, c, s]) => [[top[0] + a, y, top[2] + b], [c, 0, s]]);
  for (let j = 1; j < line.length; j++) if (line[j][1] > line[j - 1][1]) m.sheet([put(...line[j - 1]), put(...line[j])], CONCRETE);
}
function truss(m, p) {
  const { frame } = p, way = unit([p.way[0], 0, p.way[2]]), out = [way[2], 0, -way[0]], nodes = [];
  // one member's own axes: t along it, x across the bridge (or level), y the rest
  const axes = (a, b) => { const t = unit(minus(b, a)), level = Math.abs(t[0] * out[0] + t[2] * out[2]) > .5; const x = level ? unit(cross(UP, t)) : out, y = unit(cross(t, x)); return { t, x, y, L: Math.hypot(...minus(b, a)), c: mid(a, b) }; };
  for (const [a, b, w, d] of frame) {
    const { t, x, y, L, c } = axes(a, b), upright = Math.abs(t[1]) > .999, plate = (ox, oy, hw, hd, from = 0, to = 1, col = STEEL) => m.block(along(along(along(c, x, ox), y, oy), t, L * ((from + to) / 2 - .5)), k3(x, hw), k3(y, hd), k3(t, L * (to - from) / 2), col, 0);
    const zigzag = (oy, x0, x1, step, axis = 'x') => { const n = Math.max(2, Math.round(L / step)), at = (i, o) => along(along(along(a, t, L * i / n), x, axis === 'x' ? o : oy), y, axis === 'x' ? oy : o); for (let i = 0; i < n; i++) { const q = at(i + .08, i % 2 ? x1 : x0), r = at(i + .92, i % 2 ? x0 : x1), v = unit(minus(r, q)), f = axis === 'x' ? y : x, g = unit(cross(v, f)); m.block(mid(q, r), k3(v, Math.hypot(...minus(r, q)) / 2), k3(g, .028), k3(f, .006), STEEL, 0); } };
    if (w > .35) {                               // chords: two channels under a cover plate, laced below
      const up = y[1] < 0 ? -1 : 1; for (const s of [-1, 1]) { plate(s * (w / 2 - .05), 0, .012, d / 2 - .02); plate(s * (w / 2 - .03), -up * (d / 2 - .012), .032, .012); }
      plate(0, up * (d / 2 - .01), w / 2, .012); zigzag(-up * (d / 2 - .03), -w / 2 + .05, w / 2 - .05, .46);
    } else if (upright && w > .3) { nodes.push(a, b); for (const s of [-1, 1]) { plate(s * (w / 2 - .012), 0, .012, d / 2); plate(s * (w / 2 - .05), d / 2 - .01, .03, .01); plate(s * (w / 2 - .05), -d / 2 + .01, .03, .01); } zigzag(d / 2 - .004, -w / 2 + .05, w / 2 - .05, .42); zigzag(-d / 2 + .004, -w / 2 + .05, w / 2 - .05, .42); }
    else if (d > .35) {                          // overhead struts: a lattice girder
      for (const s of [-1, 1]) { plate(0, s * (d / 2 - .01), w / 2 - .03, .01); plate(0, s * (d / 2 - .05), .01, .04); } zigzag(0, -d / 2 + .04, d / 2 - .04, .5, 'y');
    } else if (w > .2) { for (const s of [-1, 1]) plate(s * (w / 2 - .01), 0, .01, d / 2 - .01); plate(0, 0, w / 2 - .02, .009); }      // diagonals: an I
    else { plate(0, 0, w / 2, .008); plate(w / 2 - .008, -.05, .008, .05); }      // wind bracing: an angle
  }
  // plates over the joints, with their rivets
  for (const [i, n] of nodes.entries()) { const bottom = i % 2 === 0, c = [n[0], n[1] + (bottom ? .16 : -.16), n[2]], w = .52, h = .4, cut = .17, shape = [[-w, -h], [w, -h], [w, h - cut], [w - cut * 1.5, h], [-w + cut * 1.5, h], [-w, h - cut]].map(([a, b]) => [a, bottom ? b : -b]);
    for (const s of [-1, 1]) { const at = (q, o) => { const g = along(along(c, way, q[0]), out, s * o); g[1] += q[1]; return g; }, o1 = .212, o0 = .19, f = k3(out, s), z = at([0, 0], o1);
      shape.forEach((q, j) => { const r = shape[(j + 1) % 6]; m.tri(z, at(q, o1), at(r, o1), STEEL, f); m.quad(at(q, o0), at(r, o0), at(r, o1), at(q, o1), STEEL, minus(mid(at(q, o0), at(r, o0)), z)); m.tri(at([0, 0], o0), at(q, o0), at(r, o0), STEEL, k3(f, -1)); });
      for (let a = -3; a <= 3; a++) for (const b of [-.31, -.19, .02, .2]) { const y = bottom ? b : -b; if (Math.abs(a) === 3 && b > .1) continue; const q = [a * .15, y], top = at(q, o1 + .013); for (let e = 0; e < 6; e++) { const v = g => at([q[0] + Math.cos(g * Math.PI / 3) * .017, q[1] + Math.sin(g * Math.PI / 3) * .017], o1); m.tri(top, v(e), v(e + 1), STEEL, f); } } } }
}
export function closeBridge(list) {
  const m = new CloseMesh(20000); for (const p of list) { deck(m, p); railing(m, p); p.piers.forEach(q => pier(m, q)); if (p.frame.length) truss(m, p); } return m.n ? m.finish() : null;
}
