// Houses and shops as one sees them from the sidewalk: boards with thickness, frames round the glass, roofs with gutters
// and ridges, panelled doors, round posts, cloth awnings. Used only for the few blocks round the camera (closeworker.js).
// The plan, the walls and the roof planes are the ones of townbuild.js and townroofs.js; what is added stands out by a
// hand's width at most. Every size is in metres; s runs along a wall, y up, off out of it (towndetail.js Wall).
import { edges, inPoly } from '../campus.js';
import { shade } from '../campusmodel.js';
import { hash } from '../townbuild.js';
import { COPING } from '../townroofs.js';
import { Front } from '../townlooks.js';
import { Wall } from '../towndetail.js';
import { as } from './wallkinds.js';
import { town } from './townhook.js';
import { along, cross, minus, unit } from './closemesh.js';

const TRIM = as([.92, .91, .87], 10), DARK = as([.17, .18, .19], 10), IRON = as([.20, .21, .22], 10), STEEL = as([.62, .64, .65], 10), GLASS = as([.27, .33, .40], 8), LEAD = as([.42, .43, .44], 11), CLAY = as([.58, .33, .25], 11), PATH = as([.66, .65, .62], 11), WOOD = as([.46, .33, .22], 9), BRASS = as([.62, .50, .28], 10), WHITE = as([.86, .86, .83], 10);
const UP = [0, 1, 0], DOWN = [0, -1, 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const F = w => [w.e.ox, 0, w.e.oz], S = (w, k = 1) => [w.e.ux * k, 0, w.e.uz * k];

// ---- parts on a wall
// the four sides of a flat piece, between o0 (at the wall) and o1 (its face)
function rim(w, s0, s1, y0, y1, o0, o1, col, sides = 'lrtb') {
  const { m } = w, p = (s, y, o) => w.at(s, y, o);
  if (sides.includes('t')) m.quad(p(s0, y1, o0), p(s1, y1, o0), p(s1, y1, o1), p(s0, y1, o1), col, UP);
  if (sides.includes('b')) m.quad(p(s0, y0, o0), p(s1, y0, o0), p(s1, y0, o1), p(s0, y0, o1), col, DOWN);
  if (sides.includes('l')) m.quad(p(s0, y0, o0), p(s0, y0, o1), p(s0, y1, o1), p(s0, y1, o0), col, S(w, -1));
  if (sides.includes('r')) m.quad(p(s1, y0, o0), p(s1, y0, o1), p(s1, y1, o1), p(s1, y1, o0), col, S(w));
}
const face = (w, s0, s1, y0, y1, o, col) => w.m.quad(w.at(s0, y0, o), w.at(s1, y0, o), w.at(s1, y1, o), w.at(s0, y1, o), col, F(w));
const board = (w, s0, s1, y0, y1, o0, o1, col, sides) => { face(w, s0, s1, y0, y1, o1, col); rim(w, s0, s1, y0, y1, o0, o1, col, sides); };
// a frame of four boards round an opening s0..s1, y0..y1, t wide inwards (negative: outwards)
function ring(w, s0, s1, y0, y1, t, o0, o1, col) {
  const a = Math.min(s0, s0 + t), b = Math.max(s0, s0 + t), c = Math.min(s1, s1 - t), d = Math.max(s1, s1 - t), u = Math.min(y0, y0 + t), v = Math.max(y0, y0 + t), x = Math.min(y1, y1 - t), y = Math.max(y1, y1 - t), out = t < 0;
  face(w, a, b, u, y, o1, col); face(w, c, d, u, y, o1, col); face(w, b, c, u, v, o1, col); face(w, b, c, x, y, o1, col);
  if (out) rim(w, a, d, u, y, o0, o1, col);
  const { m } = w, p = (s, y, o) => w.at(s, y, o); m.quad(p(b, v, o0), p(b, v, o1), p(b, x, o1), p(b, x, o0), col, S(w)); m.quad(p(c, v, o0), p(c, v, o1), p(c, x, o1), p(c, x, o0), col, S(w, -1));
  m.quad(p(b, v, o0), p(c, v, o0), p(c, v, o1), p(b, v, o1), col, UP); m.quad(p(b, x, o0), p(c, x, o0), p(c, x, o1), p(b, x, o1), col, DOWN);
}
// a raised panel with sloping edges, on a surface at o
function panel(w, s0, s1, y0, y1, o, col, high = .018, edge = .035) {
  const { m } = w, a = [w.at(s0, y0, o), w.at(s1, y0, o), w.at(s1, y1, o), w.at(s0, y1, o)], b = [w.at(s0 + edge, y0 + edge, o + high), w.at(s1 - edge, y0 + edge, o + high), w.at(s1 - edge, y1 - edge, o + high), w.at(s0 + edge, y1 - edge, o + high)], f = F(w);
  m.quad(...b, col, f); const deep = shade(col, .86); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(a[i], a[j], b[j], b[i], deep, f); }
}
// a line of [off, y] points drawn along the wall, from its top at the wall round the front to its foot
function sweep(w, s0, s1, line, col, { smooth = false, ends = true } = {}) {
  const { m, e } = w, n = line.slice(1).map(([o, y], j) => { const a = o - line[j][0], b = y - line[j][1], l = Math.hypot(a, b) || 1; return [-b / l, a / l]; }), v = ([o, y]) => [e.ox * o, y, e.oz * o];
  if (smooth) m.sheet([s0, s1].map(s => line.map(([o, y], j) => { const a = n[Math.max(0, j - 1)], b = n[Math.min(n.length - 1, j)]; return [w.at(s, y, o), unit(v([a[0] + b[0], a[1] + b[1]]))]; })), col);
  else n.forEach((q, j) => { const [o, y] = line[j], [p, z] = line[j + 1]; m.quad(w.at(s0, y, o), w.at(s1, y, o), w.at(s1, z, p), w.at(s0, z, p), col, v(q)); });
  if (ends) for (const [s, k] of [[s0, -1], [s1, 1]]) for (let j = 1; j < line.length - 1; j++) m.tri(w.at(s, line[0][1], line[0][0]), w.at(s, line[j][1], line[j][0]), w.at(s, line[j + 1][1], line[j + 1][0]), col, S(w, k));
}
const tube = (w, pts, r, sides, col, caps) => w.m.tube(pts.map(p => w.at(...p)), r, sides, col, caps);
const spin = (w, s, o, line, sides, col, opt) => { const p = w.at(s, 0, o); w.m.lathe(p[0], p[2], line, sides, col, opt); };

// ---- the drawing board itself: flat pieces get their thickness, ledges a bevelled edge. The plain ones:
const flat = Wall.prototype.rect, FINE = {};
FINE.rect = function (s0, s1, y0, y1, off, colour, mesh = this.m) {
  if (mesh !== this.m) return;
  flat.call(this, s0, s1, y0, y1, off, colour);
  if (this.m.glow !== -1 || colour.s === 8 || !off || Math.abs(off) < .016 || off > .3 && Math.min(s1 - s0, y1 - y0) > .6) return;
  if (off < 0 && Math.min(s1 - s0, y1 - y0) > .3) return;
  rim(this, s0, s1, y0, y1, off > 0 ? Math.max(0, off - .09) : off - .035, off, colour);
};
FINE.ledge = function (s0, s1, y0, y1, d, colour, ends = true) {
  const h = y1 - y0, c = Math.min(.03, h * .22, d * .3), line = [[0, y1], [d - c, y1], [d, y1 - c], [d, y0 + c], [d - c, y0], [0, y0]];
  if (h > .2 && d > .28 && h < 1) line.splice(3, 3, [d, y1 - h * .42], [d - .05, y1 - h * .5], [d - .06, y0 + h * .12], [d - .12, y0], [0, y0]);     // a cornice steps back towards the wall
  sweep(this, s0, s1, line, colour, { ends });
};
// the frame in the opening, and the bars that divide it
function sash(w, s0, s1, y0, y1, o, kind, col) {
  ring(w, s0, s1, y0, y1, .05, o - .02, o + .05, col); const c = (s0 + s1) / 2, y = (y0 + y1) / 2;
  if (kind === 'craft') {
    board(w, s0 + .05, s1 - .05, y1 - .46, y1 - .4, o, o + .045, col, 'tb');
    for (const i of [1, 2]) { const x = s0 + (s1 - s0) * i / 3; face(w, x - .017, x + .017, y1 - .4, y1 - .05, o + .03, col); }
  } else if (kind === 'sash') { board(w, s0 + .05, s1 - .05, y - .028, y + .028, o, o + .045, col, 'tb'); if (s1 - s0 > .9) board(w, c - .011, c + .011, y + .028, y1 - .05, o, o + .022, col, 'lr'); }
  else if (kind === 'cross') { board(w, c - .026, c + .026, y0 + .05, y1 - .05, o, o + .045, col, 'lr'); for (const [a, b] of [[s0 + .05, c - .026], [c + .026, s1 - .05]]) board(w, a, b, y - .014, y + .014, o, o + .024, col, 'tb'); }
  else if (kind !== 'plain') { board(w, c - .035, c + .035, y0 + .05, y1 - .05, o, o + .055, col, 'lr'); }
}
const sillOf = (w, s0, s1, y, back, col, wood) => {
  sweep(w, s0 - .13, s1 + .13, [[back, y + .01], [.118, y - .012], [.125, y - .05], [0, y - .058]], col);
  if (wood) board(w, s0 - .09, s1 + .09, y - .15, y - .058, 0, .032, col, 'lrb');
};
FINE.sunk = function (s, y, w, h, { deep = .15, trim = TRIM, bars = 'sash', head = true, sides = true, sill = trim } = {}) {
  return { s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h, deep, reveal: trim, sill: true, fill: (W, o) => {
    W.m.pane(W.at((o.s0 + o.s1) / 2, y, -deep)); face(W, o.s0, o.s1, y, y + h, -deep, GLASS); W.m.glow = -1;
    sash(W, o.s0, o.s1, y, y + h, -deep, bars, trim); sillOf(W, o.s0, o.s1, y, -deep, sill, sides);
    if (head) { board(W, o.s0 - .13, o.s1 + .13, y + h, y + h + .155, 0, .042, trim, 'lrb'); sweep(W, o.s0 - .17, o.s1 + .17, [[0, y + h + .2], [.075, y + h + .188], [.075, y + h + .168], [.045, y + h + .155], [0, y + h + .155]], trim); }
    if (sides) for (const [a, k] of [[o.s0 - .115, 'l'], [o.s1, 'r']]) board(W, a, a + .115, y, y + h, 0, .036, trim, k);
  } };
};
FINE.flush = function (s, y, w, h, bars, trim = TRIM) {
  const a = s - w / 2, b = s + w / 2; this.m.pane(this.at((a + b) / 2, y, .055)); face(this, a, b, y, y + h, .03, GLASS); this.m.glow = -1;
  ring(this, a, b, y, y + h, -.085, 0, .085, trim); sash(this, a, b, y, y + h, .03, bars, trim); sillOf(this, a, b, y - .03, .05, trim, false);
};
FINE.coping = function (s0, s1, y, back, colour, d = .12) {
  const t = y + COPING; sweep(this, s0, s1, [[-back, y - .01], [-back - .03, y + .02], [-back - .03, t - .03], [-back, t], [d - .02, t], [d + .02, t - .03], [d + .02, y + .05], [d - .03, y + .02], [0, y - .01]], colour);
};
// posts: turned ones, or square ones on a foot and under a cap
FINE.posts = function (list, d, y, size = .16, colour = TRIM) {
  const round = size < .2 && Math.abs(Math.round(this.e.p[0] * 7 + this.e.p[1] * 3)) % 5 < 2, r = size / 2;
  for (const s of list) {
    const p = this.at(s, 0, d), g = this.ground(p[0], p[2]), foot = Math.max(Math.min(g, this.floor + .03), Math.min(g, this.floor) - .3), low = g > this.floor ? g : this.floor + .03, x = S(this, 1), z = F(this), b = (h0, h1, k) => this.m.block([p[0], (h0 + h1) / 2, p[2]], [x[0] * k, 0, x[2] * k], [0, (h1 - h0) / 2, 0], [z[0] * k, 0, z[2] * k], colour, k > r ? .008 : .012);
    if (this.style?.craft && y > low + 1.1) {
      const cap = low + .68;
      this.m.block([p[0], (cap + foot - .12) / 2, p[2]], along([0, 0, 0], x, .19), [0, (cap - foot + .12) / 2, 0], along([0, 0, 0], z, .19), as([.62, .38, .28], 2));
      b(cap, cap + .08, .215); b(y - .14, y, .16);
      const at = (i, j, top) => this.at(s + i * (top ? .105 : .15), top ? y - .14 : cap + .08, d + j * (top ? .105 : .15));
      for (const k of [-1, 1]) {
        this.m.quad(at(k,-1,0), at(k,1,0), at(k,1,1), at(k,-1,1), colour, S(this, k));
        this.m.quad(at(-1,k,0), at(1,k,0), at(1,k,1), at(-1,k,1), colour, F(this).map(v => k * v));
      }
      continue;
    }
    b(Math.min(foot, low - .02) - .1, low + .16, r + .025); b(y - .12, y, r + .035); b(y - .17, y - .12, r + .012);
    if (round) this.m.lathe(p[0], p[2], [[r + .012, low + .16], [r + .012, low + .2], [r * .8, low + .23], [r * .98, low + .8], [r * .74, y - .24], [r * .74, y - .21], [r + .01, y - .19], [r + .01, y - .17]], 12, colour); else b(low + .16, y - .17, r);
  }
};
// the small roof over a door: rafters' ends boarded, shingles with an edge
FINE.hood = function (s0, s1, y, d, rise, colour, gable) {
  const { m } = this, c = (s0 + s1) / 2, a = s0 - .15, b = s1 + .15, D = d + .15, p = (s, y, o) => this.at(s, y, o), out = F(this), roof = as(colour, 6), slope = rise / (c - a);
  for (const [s, k] of [[a, -1], [b, 1]]) {
    const n = unit([S(this, k)[0] * slope, 1, S(this, k)[2] * slope]);
    m.quad(p(s, y, 0), p(s, y, D), p(c, y + rise, D), p(c, y + rise, 0), roof, UP); m.quad(p(s, y - .05, 0), p(s, y - .05, D), p(c, y + rise - .05, D), p(c, y + rise - .05, 0), shade(TRIM, .8), DOWN);
    m.quad(p(s, y, 0), p(s, y, D), p(s, y - .05, D), p(s, y - .05, 0), shade(roof, .7), S(this, k)); m.quad(p(s, y, D), p(c, y + rise, D), p(c, y + rise - .05, D), p(s, y - .05, D), shade(roof, .7), out);
    m.quad(p(s, y - .05, D - .03), p(c, y + rise - .05, D - .03), p(c, y + rise - .22, D - .03), p(s, y - .22, D - .03), TRIM, out); m.quad(p(s, y - .05, D - .07), p(c, y + rise - .05, D - .07), p(c, y + rise - .22, D - .07), p(s, y - .22, D - .07), TRIM, [-out[0], 0, -out[2]]); m.quad(p(s, y - .22, D - .03), p(c, y + rise - .22, D - .03), p(c, y + rise - .22, D - .07), p(s, y - .22, D - .07), TRIM, DOWN);
    m.quad(p(c, y + rise + .02, 0), p(c, y + rise + .02, D + .01), along(p(c + k * .13, y + rise - .13 * slope, D + .01), n, .022), along(p(c + k * .13, y + rise - .13 * slope, 0), n, .022), shade(roof, .85), UP);
    board(this, Math.min(s, s - k * .04), Math.max(s, s - k * .04), y - .2, y - .05, 0, D - .07, TRIM, 'lrb');
  }
  m.tri(p(s0, y, d - .02), p(s1, y, d - .02), p(c, y + rise * .93, d - .02), gable, out); board(this, s0, s1, y - .22, y, d - .14, d, TRIM);
  const inset = this.style?.craft ? .21 : .08;
  this.posts([s0 + inset, s1 - inset], d - inset, y - .2, .16, this.style?.trim || TRIM);
};

// ---- roofs
// A board under a sloping or level edge a → b: H high, T thick, its face on the side `out`
function edgeBoard(m, a, b, H, T, out, col, drop = 0) {
  const q = (p, h, t) => [p[0] - out[0] * t, p[1] - drop - h, p[2] - out[2] * t]; m.quad(q(a, 0, 0), q(b, 0, 0), q(b, H, 0), q(a, H, 0), col, out); m.quad(q(a, 0, T), q(b, 0, T), q(b, H, T), q(a, H, T), col, [-out[0], 0, -out[2]]); m.quad(q(a, H, 0), q(b, H, 0), q(b, H, T), q(a, H, T), col, DOWN);
}
function gutter(m, a, b, out, col) {       // half a pipe under the eaves, open above
  const r = .062, t = unit(minus(b, a)), c = p => [p[0] + out[0] * (r + .004), p[1] - .055, p[2] + out[2] * (r + .004)], half = (R, k) => [a, b].map(p => Array.from({ length: 6 }, (_, i) => { const g = Math.PI * i / 5, x = -Math.cos(g), y = -Math.sin(g), n = [out[0] * x * k, y * k, out[2] * x * k], o = c(p); return [[o[0] + out[0] * x * R, o[1] + y * R, o[2] + out[2] * x * R], n]; }));
  m.sheet(half(r, 1), col); m.sheet(half(r - .012, -1), shade(col, .8)); const rimOf = k => [a, b].map(p => { const o = c(p); return [[o[0] + out[0] * r * k, o[1], o[2] + out[2] * r * k], [o[0] + out[0] * (r - .012) * k, o[1], o[2] + out[2] * (r - .012) * k]]; }); const [[p, q], [u, v]] = rimOf(1); m.quad(p, u, v, q, col, UP);
  for (const [p, k] of [[a, -1], [b, 1]]) { const o = c(p); for (let i = 0; i < 5; i++) { const g = j => [o[0] - out[0] * Math.cos(Math.PI * j / 5) * r, o[1] - Math.sin(Math.PI * j / 5) * r, o[2] - out[2] * Math.cos(Math.PI * j / 5) * r]; m.tri(o, g(i), g(i + 1), col, [t[0] * k, 0, t[2] * k]); } }
}
function pitched(m, R, { colour, wall, trim }) {
  const { L, W, at, top, low, over, ridge } = R, hip = R.shape === 'hip', half = hip ? Math.min(L, W) / 2 : W / 2, tan = (ridge - top) / (W / 2), metal = colour.s === 5, under = shade(trim, .86), edge = shade(colour, .72), TH = .045;
  const X = [R.ux, 0, R.uz], Z = [R.vx, 0, R.vz], neg = v => [-v[0], 0, -v[2]], drop = (p, h) => [p[0], p[1] - h, p[2]];
  const yAt = (s, t) => low + tan * Math.min(t + over, W + over - t, ...(hip ? [s + over, L + over - s] : [])), on = (s, t, h = 0) => at(s, t, yAt(s, t) + h), peak = hip ? top + half * tan : ridge;
  for (const f of R.faces) { const u = f.map(p => drop(p, .07)); if (f.length > 3) { m.quad(...f, colour, UP); m.quad(...u, under, DOWN); } else { m.tri(...f, colour, UP); m.tri(...u, under, DOWN); } }
  const eaves = [[at(-over, -over, low), at(L + over, -over, low), neg(Z)], [at(-over, W + over, low), at(L + over, W + over, low), Z]]; if (hip) eaves.push([at(-over, -over, low), at(-over, W + over, low), neg(X)], [at(L + over, -over, low), at(L + over, W + over, low), X]);
  for (const [a, b, out] of eaves) { m.quad(a, b, drop(b, TH), drop(a, TH), edge, out); const u = p => [p[0] - out[0] * .025, p[1], p[2] - out[2] * .025]; edgeBoard(m, u(a), u(b), .17, .03, out, trim, TH - .005); if (L > 4.5 && over > .2) gutter(m, u(a), u(b), out, shade(trim, .97)); }
  if (!hip) for (const [s, out] of [[-over, neg(X)], [L + over, X]]) for (const side of [0, 1]) {
    const T = t => side ? W - t : t, a = at(s, T(-over), low), b = at(s, W / 2, ridge), u = p => [p[0] - out[0] * .03, p[1], p[2] - out[2] * .03]; m.quad(a, b, drop(b, TH), drop(a, TH), edge, out); edgeBoard(m, u(a), u(b), .19, .035, out, trim, TH - .005);
  }
  if (!hip) for (const [s, out, k] of [[0, neg(X), -1], [L, X, 1]]) {
    m.tri(at(s, 0, top), at(s, W, top), at(s, W / 2, ridge), wall, out);
    const high = ridge - top; if (high < 1.25 || metal) continue;                       // the loft's louvre
    const c = at(s, W / 2, top + high * .46), a = .26, b = Math.min(.34, high * .16), q = (z, y, o) => [c[0] + Z[0] * z + out[0] * o, c[1] + y, c[2] + Z[2] * z + out[2] * o];
    for (const [z0, z1, y0, y1] of [[-a - .06, -a, -b - .06, b + .06], [a, a + .06, -b - .06, b + .06], [-a, a, b, b + .06], [-a, a, -b - .06, -b]]) m.block(q((z0 + z1) / 2, (y0 + y1) / 2, .025), [Z[0] * (z1 - z0) / 2, 0, Z[2] * (z1 - z0) / 2], [0, (y1 - y0) / 2, 0], [out[0] * .025, 0, out[2] * .025], trim, 0, k > 0 ? '' : '');
    m.quad(q(-a, -b, .008), q(a, -b, .008), q(a, b, .008), q(-a, b, .008), DARK, out); const n = 5; for (let i = 0; i < n; i++) { const y0 = -b + 2 * b * i / n; m.quad(q(-a, y0, .04), q(a, y0, .04), q(a, y0 + 2 * b / n * .85, .01), q(-a, y0 + 2 * b / n * .85, .01), shade(trim, .92), [out[0], .6, out[2]]); }
  }
  // caps over the ridge and the hips: two strips that follow the slopes, a finger's width above them
  const cap = shade(colour, metal ? 1.04 : .84), lift = .024, wide = metal ? .16 : .13;
  const strip = (a, b, pa, pb) => { for (const k of [0, 1]) { const u = pa[k], v = pb[k]; m.quad(a, b, v, u, cap, UP); const n = cross(minus(b, a), minus(u, a)), side = unit([u[0] - a[0], 0, u[2] - a[2]]); m.quad(u, v, drop(v, lift + .004), drop(u, lift + .004), shade(cap, .8), side); void n; } };
  const e = hip ? 0 : over + .01; if (hip ? L - W > .3 : true) { const s0 = hip ? half : -e, s1 = hip ? L - half : L + e, y = peak - wide * tan + lift; strip(at(s0, W / 2, peak + lift), at(s1, W / 2, peak + lift), [at(s0, W / 2 - wide, y), at(s0, W / 2 + wide, y)], [at(s1, W / 2 - wide, y), at(s1, W / 2 + wide, y)]); }
  if (hip) for (const i of [0, 1]) for (const j of [0, 1]) { const ex = i ? -1 : 1, ez = j ? -1 : 1, s0 = i ? L + over : -over, t0 = j ? W + over : -over, s1 = i ? L - half : half, t1 = j ? W - half : half, g = wide * .75, y0 = low + lift, y1 = low + tan * (half + over) + lift; strip(at(s0, t0, y0), at(s1, t1, y1), [at(s0 + ex * g * 1.4, t0, y0), at(s0, t0 + ez * g * 1.4, y0)], [at(s1 + ex * g * .7, t1 - ez * g * .7, y1 - tan * g * .7), at(s1 - ex * g * .7, t1 + ez * g * .7, y1 - tan * g * .7)]); }
  // pipes and small vents on the slope away from the front
  const r = hash(at(0, 0, 0)[0] + 1.7, at(0, 0, 0)[2] - 4.1); if (metal || L < 6 || W < 4.5) return;
  for (const [s, t] of [[L * (.3 + r() * .1), W * .74], [L * (.62 + r() * .1), W * .7]]) { const p = on(s, t), y = p[1]; m.lathe(p[0], p[2], [[.13, y - .06], [.045, y + .1], [.045, y + .34], [.03, y + .34], [.03, y + .2]], 8, r() < .5 ? LEAD : shade(LEAD, .6)); }
  if (r() < .7) { const p = on(L * .5, W * .62), n = unit(cross(X, unit(minus(on(L * .5, W * .6), on(L * .5, W * .7))))), up = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n; const z = cross(X, up); m.block(along(p, up, .05), along([0, 0, 0], X, .17), along([0, 0, 0], up, .06), along([0, 0, 0], z, .17), shade(colour, .7), .015, 'y-'); }
}
// a porch roof that leans against the wall
function lean(w, A, B, C, D, colour, trim) {
  const { m } = w, roof = as(colour, 6), d = (p, h) => [p[0], p[1] - h, p[2]], T = .05, out = F(w); m.quad(A, B, C, D, roof, UP); m.quad(d(A, T), d(B, T), d(C, T), d(D, T), shade(trim, .86), DOWN);
  m.quad(D, C, d(C, T), d(D, T), shade(roof, .7), out); for (const [p, q, k] of [[A, D, -1], [B, C, 1]]) { m.quad(p, q, d(q, T), d(p, T), shade(roof, .7), S(w, k)); edgeBoard(m, d(p, 0), d(q, 0), .15, .035, S(w, k), trim, T); }
  const u = p => [p[0] + out[0] * .002, p[1] + .01, p[2] + out[2] * .002]; gutter(m, u(D), u(C), out, shade(trim, .97));
}
// a half round window head: glass, and a hood round it with its own depth
function arch(w, x, y, r, glass, hood, off) {
  const { m } = w, n = 16, out = F(w), dir = k => { const a = Math.PI * (1 - k / n); return [Math.cos(a), Math.sin(a)]; }, at = (k, R, o) => { const [c, s] = dir(k); return w.at(x + c * R, y + s * R, o); }, n3 = (k, q) => { const [c, s] = dir(k); return [w.e.ux * c * q, s * q, w.e.uz * c * q]; }, all = Array.from({ length: n + 1 }, (_, k) => k), d = off + .075;
  for (let k = 0; k < n; k++) { m.tri(w.at(x, y, off), at(k, r, off), at(k + 1, r, off), glass, out); m.quad(at(k, r, d), at(k + 1, r, d), at(k + 1, r + .16, d), at(k, r + .16, d), hood, out); }
  m.sheet(all.map(k => [[at(k, r + .16, 0), n3(k, 1)], [at(k, r + .16, d), n3(k, 1)]]), hood); m.sheet(all.map(k => [[at(k, r, off), n3(k, -1)], [at(k, r, d), n3(k, -1)]]), hood);
  board(w, x - .025, x + .025, y, y + r - .01, off, off + .04, hood, 'lr'); board(w, x - .09, x + .09, y + r - .01, y + r + .2, 0, d + .04, hood);
}
// the frame of a plain opening, o0 deep, with a sill under a window
function frame(w, o, D, col, sill) { ring(w, o.s0, o.s1, o.y0, o.y1, .055, D - .02, D + .05, col); if (sill) sillOf(w, o.s0, o.s1, o.y0, D, sill, false); }
// a glazed shop door between x0 and x1: its frame, a push bar and a step plate
function shopDoor(w, x0, x1, f, y1, D, col) {
  ring(w, x0, x1, f + .02, y1, .09, D, D + .04, col); panel(w, x0 + .09, x1 - .09, f + .11, f + .33, D + .012, col); const s = x0 + .16, y = f + 1.05; tube(w, [[s, y - .18, D + .03], [s, y - .18, D + .1], [s, y + .22, D + .1], [s, y + .22, D + .03]], .013, 7, STEEL); board(w, x0 + .02, x1 - .02, f, f + .02, D, D + .16, STEEL);
}
const rod = (w, a, b) => tube(w, [a, b], .014, 6, IRON);
function chimney(c, R, brick) {
  const { m } = c, s = R.L * (c.r[14] < .5 ? .22 : .78), p = R.at(s, R.W / 2 - .7, 0), x = [R.ux, 0, R.uz], z = [R.vx, 0, R.vz], b = (y0, y1, l, w, col, soft = 0, skip = '') => m.block([p[0], (y0 + y1) / 2, p[2]], [x[0] * l / 2, 0, x[2] * l / 2], [0, (y1 - y0) / 2, 0], [z[0] * w / 2, 0, z[2] * w / 2], col, soft, skip), top = R.ridge + .75, tan = (R.ridge - R.top) / (R.W / 2);
  b(R.top, top - .16, .95, .7, brick, 0, 'y+y-'); b(top - .16, top - .08, 1.03, .78, brick); b(top - .08, top, 1.1, .85, brick, 0); b(top, top + .07, 1.02, .77, as([.60, .59, .56], 11), .03, 'y-');
  const y = R.ridge - .7 * tan; b(y - .35 * tan - .02, y + .35 * tan * .2 + .1, .985, .735, LEAD, 0, 'y+y-');
  for (const k of [-1, 1]) { const q = along(p, x, k * .24); m.lathe(q[0], q[2], [[.13, top + .06], [.12, top + .1], [.095, top + .32], [.12, top + .35], [.12, top + .39], [.085, top + .39], [.085, top + .2]], 14, CLAY); }
}
// what a flat roof needs: the inner side of the coping, vents, a hatch, a fan unit close behind the parapet
function roofTop(c, p, wall, coping, skipped) {
  const { m } = c, h = p.parapet, y = p.top, pts = p.part.pts, r = hash(pts[0][0] - 2.2, pts[0][1] + 6.1);
  for (const w of p.walls) if (!skipped.includes(w)) { const t = y + h + .03; sweep(w, -.06, w.L + .06, [[-.02, t - .14], [-.2, t - .11], [-.2, t - .015], [-.185, t], [.075, t], [.09, t - .015], [.09, t - .17], [.07, t - .19], [0, t - .19]], coping, { ends: false }); }
  const long = [...p.walls].sort((a, b) => b.L - a.L), used = [];
  const spot = (w, s, o) => { const q = w.at(s, y, -o); return [[.7, 0], [-.7, 0], [0, .7], [0, -.7]].every(([a, b]) => inPoly(pts, q[0] + a, q[2] + b)) && !used.some(v => Math.hypot(v[0] - q[0], v[2] - q[2]) < 1.6) ? (used.push(q), q) : null; };
  const count = clamp(Math.round(long[0].L / 7), 1, 5);
  for (let i = 0; i < count; i++) {
    const w = long[i % 2], q = w && spot(w, w.L * (.15 + .7 * r()), 1.15); if (!q) continue; const x = S(w), z = F(w), kind = r(), b = (y0, y1, l, d, col, soft = .015, off = 0) => m.block([q[0] + x[0] * off, y + (y0 + y1) / 2, q[2] + x[2] * off], [x[0] * l / 2, 0, x[2] * l / 2], [0, (y1 - y0) / 2, 0], [z[0] * d / 2, 0, z[2] * d / 2], col, soft);
    if (kind < .4 && long[0].L > 12) {                          // a fan unit on two rails
      const g = shade(STEEL, 1.1); b(0, .08, 1.1, .1, IRON); b(.08, .7, 1.05, .8, g, .02); for (let k = 0; k < 6; k++) b(.16 + k * .08, .19 + k * .08, .9, .82, shade(g, .8), 0);
      m.lathe(q[0], q[2], [[.34, y + .7], [.34, y + .76], [.31, y + .76], [.31, y + .71]], 18, IRON); m.lathe(q[0], q[2], [[.31, y + .715], [0, y + .715]], 18, DARK); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4, d = [Math.cos(a) * .32, 0, Math.sin(a) * .32]; m.tube([along([q[0], y + .755, q[2]], d, -1), along([q[0], y + .755, q[2]], d, 1)], .008, 4, IRON); }
    } else if (kind < .65) m.lathe(q[0], q[2], [[.2, y], [.2, y + .22], [.13, y + .25], [.13, y + .42], [.27, y + .44], [.24, y + .52], [.08, y + .58], [0, y + .585]], 16, STEEL);
    else if (kind < .85) m.lathe(q[0], q[2], [[.1, y], [.055, y + .05], [.055, y + .45], [.04, y + .45], [.04, y + .3]], 10, LEAD);
    else { b(0, .25, .95, .95, shade(STEEL, .9), .02); b(.25, .31, 1.03, 1.03, STEEL, .025); }
  }
}

// ---- doors
function garage(w, o, colour, r) {
  const f = w.floor, D = -.27, rows = 4, h = (o.y1 - f) / rows, wide = o.s1 - o.s0, n = Math.max(3, Math.round(wide / .62)), glazed = r[15] < .45;
  face(w, o.s0, o.s1, f, o.y1, D - .012, shade(colour, .55));
  for (let j = 0; j < rows; j++) {
    const y0 = f + j * h, y1 = y0 + h; sweep(w, o.s0, o.s1, [[D - .012, y1 - .004], [D + .008, y1 - .012], [D + .008, y0 + .012], [D - .012, y0 + .004]], colour, { ends: false });
    for (let i = 0; i < n; i++) {
      const a = o.s0 + wide * i / n + .06, b = o.s0 + wide * (i + 1) / n - .06;
      if (glazed && j === rows - 1) { ring(w, a, b, y0 + .1, y1 - .1, .03, D, D + .024, shade(colour, 1.03)); face(w, a + .03, b - .03, y0 + .13, y1 - .13, D + .011, GLASS); } else panel(w, a, b, y0 + .09, y1 - .09, D + .008, colour, .014, .03);
    }
  }
  tube(w, [[(o.s0 + o.s1) / 2 - .08, f + .62, D + .01], [(o.s0 + o.s1) / 2 - .08, f + .62, D + .05], [(o.s0 + o.s1) / 2 + .08, f + .62, D + .05], [(o.s0 + o.s1) / 2 + .08, f + .62, D + .01]], .009, 6, IRON);
  board(w, o.s0 - .14, o.s1 + .14, o.y1, o.y1 + .17, 0, .042, TRIM, 'lrb'); sweep(w, o.s0 - .18, o.s1 + .18, [[0, o.y1 + .215], [.08, o.y1 + .2], [.08, o.y1 + .18], [.045, o.y1 + .17], [0, o.y1 + .17]], TRIM);
  for (const [k, q] of [[o.s0 - .14, 'l'], [o.s1, 'r']]) board(w, k, k + .14, f, o.y1, 0, .036, TRIM, q);
}
// (mid: the panes are lit by their place to the centimetre, so it is worked out exactly as in the plain look)
function door(w, o, { mid, house, colour, trim, deep, r }) {
  const f = w.floor, D = -deep, s = (o.s0 + o.s1) / 2, t = o.y1;
  if (house) {
    const a = o.s0 + .035, b = o.s1 - .035, kind = Math.floor(r[9] * 3), at = D + .02; ring(w, o.s0, o.s1, f - .1, t, .035, D, D + .06, trim); face(w, a, b, f + .02, t - .035, at, colour);
    if (kind === 0) { for (const [y0, y1] of [[.16, .78], [.86, 1.28]]) for (const k of [-1, 1]) panel(w, s + k * .225 - .17, s + k * .225 + .17, f + y0, f + y1, at, colour); }
    else if (kind === 1) { panel(w, s - .33, s + .33, f + .16, f + .5, at, colour); panel(w, s - .33, s + .33, f + .56, f + .9, at, colour); panel(w, s - .33, s + .33, f + .96, f + 1.28, at, colour); }
    else for (const k of [-1.5, -.5, .5, 1.5]) panel(w, s + k * .19 - .075, s + k * .19 + .075, f + .16, f + 1.28, at, colour);
    ring(w, s - .3, s + .3, f + 1.34, f + 1.92, .035, at, at + .022, colour); w.m.pane(w.at((mid - .28 + (mid + .28)) / 2, f + 1.35, .02 - deep)); face(w, s - .265, s + .265, f + 1.375, f + 1.885, at + .006, GLASS); w.m.glow = -1; board(w, s - .01, s + .01, f + 1.375, f + 1.885, at, at + .018, colour, 'lr'); if (kind !== 1) board(w, s - .265, s + .265, f + 1.62, f + 1.64, at, at + .018, colour, 'tb');
    const h = s + (r[4] < .5 ? .39 : -.39); board(w, h - .025, h + .025, f + .92, f + 1.12, at, at + .008, BRASS); tube(w, [[h, f + 1.02, at], [h, f + 1.02, at + .055]], [.012, .012], 8, BRASS); tube(w, [[h, f + 1.02, at + .045], [h, f + 1.02, at + .055], [h, f + 1.02, at + .075], [h, f + 1.02, at + .085]], [.012, .03, .03, .012], 10, BRASS, true);
    sweep(w, o.s0, o.s1, [[D, f + .035], [.0, f + .03], [.05, f + .015], [.05, f - .02], [0, f - .02]], as([.45, .42, .37], 11), { ends: true });
  } else {
    face(w, o.s0, o.s1, f, t, D, shade(colour, .7)); ring(w, o.s0, o.s1, f - .1, t, .05, D, D + .07, shade(colour, .8));
    for (const k of [-1, 1]) { const c = s + k * .45; ring(w, c - .4, c + .4, f + .02, f + 2.05, .07, D, D + .045, shade(colour, .9)); w.m.pane(w.at((mid + k * .45 - .36 + (mid + k * .45 + .36)) / 2, f + .3, .02 - deep)); face(w, c - .33, c + .33, f + .25, f + 1.98, D + .02, as([.32, .40, .45], 8)); w.m.glow = -1; panel(w, c - .33, c + .33, f + .09, f + .25, D + .02, shade(colour, .9)); tube(w, [[c - k * .3, f + .9, D + .04], [c - k * .3, f + .9, D + .1], [c - k * .3, f + 1.35, D + .1], [c - k * .3, f + 1.35, D + .04]], .012, 6, STEEL); }
  }
  board(w, o.s0 - .14, o.s1 + .14, t, t + .16, 0, .048, trim, 'lrb'); sweep(w, o.s0 - .19, o.s1 + .19, [[0, t + .22], [.09, t + .2], [.09, t + .18], [.05, t + .16], [0, t + .16]], trim); for (const [k, q] of [[o.s0 - .14, 'l'], [o.s1, 'r']]) board(w, k, k + .14, f, t, 0, .042, trim, q);
}
// before the door: rails between the posts, steps down to the ground, a lamp on the wall (unlit, like every lamp but the street's)
function porch(c, w, { s, s0, s1, half, depth, soil, trim, porch: on, house, slope }) {
  const { floor: f, m } = c, g = p => w.soil(p[0], p[1]), front = on ? depth : .9, drop = f + .03 - w.soil(s, front + .3);
  if (house) { const x = s + (s - s0 > .9 ? -1 : 1) * (half + .3), y = f + 1.72; board(w, x - .05, x + .05, y - .02, y + .16, 0, .02, IRON); tube(w, [[x, y + .12, .015], [x, y + .16, .07], [x, y + .13, .11]], .009, 6, IRON); spin(w, x, .11, [[.03, y - .09], [.052, y + .06], [.075, y + .065], [.02, y + .13], [0, y + .135]], 8, IRON); spin(w, x, .11, [[.026, y - .085], [.046, y + .058]], 8, as([.75, .72, .62], 0)); }
  if (drop > .16 && drop < 1.3 && w.gap > front + .5) {
    const n = Math.ceil(drop / .19), wide = Math.min(house ? .75 : 1.3, on ? (s1 - s0) / 2 : .8), run = Math.min(.29, 1.2 / Math.max(1, n - 1), (w.gap - front - .15) / n);
    for (let i = 1; i < n; i++) { const y = f + .03 - drop * i / n, o = front + run * (i - 1); board(w, s - wide, s + wide, y - drop / n - .3, y, o - .02, o + run, PATH, 'lrt'); }
  }
  if (!on || !house) return;
  if (slope) for (const [q, k] of [[s0 - .15, -1], [s1 + .15, 1]]) { const y = f + 2.35; m.tri(w.at(q, y + slope, 0), w.at(q, y, 0), w.at(q, y, depth + .15), shade(trim, .95), S(w, k)); }
  const lo = f + .13, hi = f + .92, inset = c.style?.craft ? .21 : .08, rail = depth - (c.style?.craft ? .21 : .1);
  const spans = [[[s0 + inset, .06], [s0 + inset, rail - inset]], [[s1 - inset, .06], [s1 - inset, rail - inset]]];
  if (s - half - s0 > .5) spans.push([[s0 + 2 * inset, rail], [s - half - .12, rail]]);
  if (s1 - s - half > .5) spans.push([[s + half + .12, rail], [s1 - 2 * inset, rail]]);
  if (f - g([s, depth + .2]) < .12) return;                      // a porch level with the lawn has no rails
  for (const [[a, o], [b, q]] of spans) {
    const L = Math.hypot(b - a, q - o); if (L < .3) continue; const A = w.at(a, 0, o), B = w.at(b, 0, q), t = unit(minus(B, A)), z = cross(t, UP), n = Math.max(2, Math.round(L / .13)), bar = (y, wide, high) => m.block([(A[0] + B[0]) / 2, y, (A[2] + B[2]) / 2], along([0, 0, 0], t, L / 2), [0, high, 0], along([0, 0, 0], z, wide), trim, .008);
    bar(hi, .045, .025); bar(lo, .025, .025); for (let i = 1; i < n; i++) { const p = along(A, minus(B, A), i / n); m.block([p[0], (lo + hi) / 2, p[2]], along([0, 0, 0], t, .014), [0, (hi - lo) / 2 - .025, 0], along([0, 0, 0], z, .014), trim, 0, 'y+y-'); }
    if (a !== b && Math.abs(q - o) < .01) { const e = a < s ? b : a, p = w.at(e, 0, o); m.block([p[0], f + .5, p[2]], along([0, 0, 0], t, .045), [0, .49, 0], along([0, 0, 0], z, .045), trim, .01, 'y-'); }
  }
}
// On a home's wall: pipes down from the gutter, a meter, and a cooler that stands by the back wall
function homeWall(c, p, w, { trim, entry, facing }) {
  const { r } = c; if (w.L < 2.5) return; const pipe = shade(trim, .97);
  for (const R of p.roofs || []) {
    if (R.L < 4.5) continue; const end = Math.abs(w.e.ox * R.ux + w.e.oz * R.uz) > .9, span = end ? R.W : R.L; if (end && R.shape !== 'hip' || w.L < span * .8) continue;
    const mid = w.at(w.L / 2, 0, R.over), a = R.at(end ? 0 : R.L / 2, end ? R.W / 2 : 0, 0), b = R.at(end ? R.L : R.L / 2, end ? R.W / 2 : R.W, 0); if (Math.min(Math.hypot(mid[0] - a[0], mid[2] - a[2]), Math.hypot(mid[0] - b[0], mid[2] - b[2])) > R.over + .3) continue;
    const y = R.low - .1; for (const s of w.L > 9 ? [.24, w.L - .24] : [r[7] < .5 ? .24 : w.L - .24]) { const g = Math.max(w.soil(s, .2), p.low); tube(w, [[s, y, R.over + .03], [s, y - .1, R.over + .03], [s, y - .22 - R.over * .4, .06], [s, g + .22, .06], [s, g + .1, .1], [s, g + .06, .24]], .035, 7, pipe); for (const t of [.3, .75]) { const h = g + (y - g) * t; board(w, s - .055, s + .055, h - .012, h + .012, 0, .1, pipe, 'tb'); } }
    break;
  }
  if (facing || p.garage) return; const i = p.walls.indexOf(w); if (p !== c.parts[0]) return;
  const others = p.walls.filter(v => v !== c.front && v.L > 3); if (w === others[Math.floor(r[11] * others.length)] && w.soil(w.L - .4) < c.floor + .6) {
    const s = w.L - .62 > 1 ? .46 : 0, f = c.floor; if (s && !entry) { board(w, s - .13, s + .13, f + 1.05, f + 1.5, 0, .1, shade(STEEL, .95)); tube(w, [[s, f + 1.36, .1], [s, f + 1.36, .15], [s, f + 1.36, .17]], [.085, .085, .06], 14, as([.75, .78, .78], 10), true); tube(w, [[s, f + 1.5, .05], [s, p.top - .06, .05]], .02, 6, STEEL); }
  }
  if (w === others[(Math.floor(r[11] * others.length) + 1) % others.length] && r[12] < .4 && w.L > 4 && !w.faces) {
    const s = w.L * .5, q = w.at(s, 0, .62), g = w.soil(s, .62), x = S(w), z = F(w), col = shade(STEEL, 1.15); if (c.street(q[0], q[2]).gap < 1.2) return;
    const b = (y0, y1, l, d, k, soft, skip) => m.block([q[0], g + (y0 + y1) / 2, q[2]], along([0, 0, 0], x, l / 2), [0, (y1 - y0) / 2, 0], along([0, 0, 0], z, d / 2), k, soft, skip), { m } = c;
    b(-.3, .06, .95, .95, PATH, 0, 'y-'); b(.06, .78, .74, .74, col, .04); for (let k = 0; k < 9; k++) b(.13 + k * .066, .155 + k * .066, .75, .75, shade(col, .72), 0); m.lathe(q[0], q[2], [[.3, g + .78], [.3, g + .82], [.27, g + .82], [.27, g + .785], [0, g + .785]], 18, IRON);
  } void i;
}

// ---- shops
// cloth over a frame: it sags between its ribs, and its hem hangs in scallops. sort: round = a barrel, else a slope
function awning(w, { s0, s1, top, bottom, hem, d, cloth, other = cloth, stripes = 1, round = false, solid = false }) {
  const { m } = w, bays = Math.max(1, Math.round((s1 - s0) / 1.25)), per = stripes > 1 ? 2 : 6, cols = stripes > 1 ? stripes * per : bays * per, N = solid ? 1 : round ? 8 : 5;
  const at = (u, t) => { const o = round ? .1 + (d - .1) * Math.sin(t * Math.PI / 2) : .1 + (d - .1) * t, y = round ? bottom + (top - bottom) * Math.cos(t * Math.PI / 2) : top + (bottom - top) * t, b = u * bays % 1; return w.at(s0 + (s1 - s0) * u, y - (solid ? 0 : Math.sin(Math.PI * t) * (.035 + .03 * Math.sin(Math.PI * b))), o); };
  const normal = (u, t) => { const h = .004, a = minus(at(Math.min(1, u + h), t), at(Math.max(0, u - h), t)), b = minus(at(u, Math.min(1, t + h)), at(u, Math.max(0, t - h))), n = unit(cross(a, b)); return n[1] < 0 || n[1] < .02 && n[0] * w.e.ox + n[2] * w.e.oz < 0 ? [-n[0], -n[1], -n[2]] : n; };
  const inside = v => [-v[0], -v[1], -v[2]], groups = stripes > 1 ? stripes : 1, step = cols / groups;
  for (let g = 0; g < groups; g++) { const col = g % 2 ? other : cloth, rows = []; for (let i = 0; i <= step; i++) { const u = (g * step + i) / cols; rows.push(Array.from({ length: N + 1 }, (_, j) => [at(u, j / N), normal(u, j / N)])); } m.sheet(rows, col); m.sheet(rows.map(r => r.map(([p, n]) => [along(p, n, -.008), inside(n)])), shade(col, .62)); }
  const teeth = Math.max(stripes, Math.round((s1 - s0) / .3)), k = 4, high = bottom - hem, out = F(w);
  for (let i = 0; i < teeth; i++) { const a = s0 + (s1 - s0) * i / teeth, b = s0 + (s1 - s0) * (i + 1) / teeth, col = shade(stripes > 1 && Math.floor(i * stripes / teeth) % 2 ? other : cloth, .94), y = q => solid ? hem : bottom - high * (.55 + .45 * Math.sin(Math.PI * q)); for (let j = 0; j < (solid ? 1 : k); j++) { const n = solid ? 1 : k, p = a + (b - a) * j / n, q = a + (b - a) * (j + 1) / n; m.quad(w.at(p, bottom, d), w.at(q, bottom, d), w.at(q, y((j + 1) / n), d), w.at(p, y(j / n), d), col, out); m.quad(w.at(p, bottom, d - .012), w.at(q, bottom, d - .012), w.at(q, y((j + 1) / n), d - .012), w.at(p, y(j / n), d - .012), shade(col, .7), inside(out)); } }
  for (const [u, side] of [[0, -1], [1, 1]]) for (let j = 0; j < N; j++) for (const [col, q, o] of [[shade(cloth, .85), side, 0], [shade(cloth, .55), -side, -side * .012]]) { const p = at(u, j / N), v = at(u, (j + 1) / N), low = x => [x[0], hem + (bottom - hem) * .4, x[2]], mv = x => along(x, S(w), o); m.quad(mv(p), mv(v), mv(low(v)), mv(low(p)), col, S(w, q)); }
  for (const s of [s0 + .03, s1 - .03]) tube(w, [[s, bottom - .02, d - .03], [s, bottom - .02, .02]], .013, 6, STEEL); tube(w, [[s0, bottom - .015, d - .025], [s1, bottom - .015, d - .025]], .016, 6, STEEL);
}
// the board that carries a name: a moulding round it, and lamps on bent arms over it
function signBoard(w, x0, x1, y0, y1, o, col, lamps = true) {
  ring(w, x0, x1, y0, y1, .045, o - .02, o + .045, shade(col, .85)); const n = Math.round((x1 - x0) / 2.1);
  if (lamps && n > 0 && w.road > o + .6) for (let i = 0; i < n; i++) { const s = x0 + (x1 - x0) * (i + .5) / n, y = y1 + .1; board(w, s - .045, s + .045, y - .045, y + .045, 0, .02, IRON); tube(w, [[s, y, .015], [s, y + .16, .1], [s, y + .22, .25], [s, y + .19, .42], [s, y + .1, .5]], .014, 7, IRON); spin(w, s, .53, [[.105, y - .03], [.1, y], [.04, y + .09], [.022, y + .12], [0, y + .125]], 14, IRON); spin(w, s, .53, [[0, y - .012], [.09, y - .015]], 12, as([.85, .82, .72], 0)); }
}
// round columns with their foot and head; k: the wall's own colour
const column = (w, x, o, r, y0, y1, col, head) => spin(w, x, o, [[r * 1.3, y0], [r * 1.3, y0 + .12], [r * 1.15, y0 + .16], [r * 1.18, y0 + .24], [r, y0 + .3], [r * .99, y0 + (y1 - y0) * .4], [r * .84, y1 - .42], [r * .92, y1 - .4], [r * .92, y1 - .34], [r * .86, y1 - .32], [r * 1.15, y1 - .16], [r * 1.25, y1 - .15], [r * 1.25, y1]], 24, head || col);

// ---- what stands before a shop
// Leaves: small pointed ones that face outwards, lit as the round shape they make up
function leaves(m, c, size, count, leaf, col, r) {
  for (let i = 0; i < count; i++) {
    const y = 1 - 2 * (i + .5) / count, a = i * 2.39996, q = Math.sqrt(1 - y * y), n = [Math.cos(a) * q, y, Math.sin(a) * q], k = .74 + .3 * r(), p = [c[0] + n[0] * size[0] * k, c[1] + n[1] * size[1] * k, c[2] + n[2] * size[0] * k];
    const t = unit([n[0] + (r() - .5) * 1.1, n[1] + (r() - .2) * .9, n[2] + (r() - .5) * 1.1]), x = unit(cross(t, [r() - .5, .3, r() - .5])), z = cross(x, t), l = leaf * (.75 + .5 * r()), tone = shade(col, .72 + .42 * r() + .12 * y), v = [along(p, x, -l), along(along(p, z, -l * .5), t, l * .16), along(p, x, l), along(along(p, z, l * .5), t, l * .16)], w = unit([n[0] * 1.2 + t[0], n[1] * 1.2 + t[1] + .3, n[2] * 1.2 + t[2]]);
    m.sheet([[[v[0], w], [v[1], w]], [[v[3], w], [v[2], w]]], tone);
  }
}
// A dark heart under a broken outline of leaves. One seed per shrub, so
// adding leaf detail never moves the next plant in the row.
function shrub(w, p, radius, h, col) {
  const m = w.m;
  const rng = hash(p[0], p[2]), y = p[1], r = radius * .88;
  const earth = as([.33, .24, .16], 11), core = [p[0], y + .056, p[2]];
  const skirt = Array.from({ length: 9 }, (_, i) => {
    const a = 2 * Math.PI * i / 9, d = radius * (1.08 + rng() * .14);
    const x = p[0] + d * Math.cos(a), z = p[2] + d * Math.sin(a);
    return [x, w.ground(x, z) + .028, z];
  });
  for (let i = 0; i < 9; i++) m.tri(core, skirt[i], skirt[(i + 1) % 9], earth, UP);
  // A softly lit mass under the leaves. Point even the low leaves a bit
  // upwards so they pick up scattered light instead of a black lower ring.
  const rows = [[.62, -.13], [1, .34], [.86, .70], [.48, .91], [.01, .97]];
  m.sheet(rows.map(([width, t]) => {
    const ring = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2 * Math.PI / 9, u = Math.cos(a), v = Math.sin(a), d = r * width * (.9 + .21 * rng());
      ring.push([[p[0] + u*d, y + h*(t + .09*(rng() - .5)), p[2] + v*d], unit([u * width, t + .22, v * width])]);
    }
    ring.push(ring[0]); return ring;
  }), col);
  leaves(m, [p[0], y + h * .46, p[2]], [radius * 1.04, h * .55], 70, radius * .173, shade(col, 1.09), rng);
}
function street(c, w, s, leaf, item) {
  const { m } = c, y = w.soil(s, .5), r = hash(w.at(s, 0, 0)[0] * 3.1, w.at(s, 0, 0)[2] * 1.7), x = S(w), z = F(w), at = (o, h, ds = 0) => w.at(s + ds, y + h, o), b = (ds, o, h0, h1, l, d, col, soft = .012, skip = '') => m.block(at(o, (h0 + h1) / 2, ds), along([0, 0, 0], x, l / 2), [0, (h1 - h0) / 2, 0], along([0, 0, 0], z, d / 2), col, soft, skip);
  if (item === 'planter') { const q = [.63, .62, .58], col = as(q, 11); b(0, .42, -.2, .06, .8, .45, col, .01, 'y-'); b(0, .42, .06, .42, .9, .55, col, .02, 'y-'); b(0, .42, .42, .5, .97, .62, col, .02); b(0, .42, .5, .505, .8, .45, as([.24, .18, .13], 0), 0, 'y-'); for (const k of [-.24, 0, .24]) { const p = at(.42, .72, k); m.lathe(p[0], p[2], [[.02, y + .5], [.13, y + .62], [.12, y + .8], [0, y + .88]], 7, shade(leaf, .55)); leaves(m, p, [.25, .25], 60, .055, leaf, r); } }
  else if (item === 'barrel') { spin(w, s, .4, [[.24, y - .2], [.25, y], [.295, y + .2], [.3, y + .3], [.27, y + .52], [.25, y + .52], [.24, y + .46], [0, y + .46]], 20, WOOD); for (const [h, R] of [[.09, .275], [.2, .3], [.38, .294]]) spin(w, s, .4, [[R, y + h], [R + .006, y + h], [R + .006, y + h + .035], [R, y + h + .035]], 20, IRON); const p = at(.4, .74); m.lathe(p[0], p[2], [[.03, y + .46], [.16, y + .62], [.14, y + .82], [0, y + .92]], 8, shade(leaf, .55)); leaves(m, p, [.31, .29], 110, .06, leaf, r); }
  else if (item === 'bench') {
    for (let i = 0; i < 4; i++) b(0, .27 + i * .105, .43, .465, 1.6, .085, WOOD, .012); for (let i = 0; i < 3; i++) { const o = .2 - i * .022; b(0, o, .55 + i * .12, .64 + i * .12, 1.6, .03, WOOD, .01); }
    for (const k of [-.68, .68]) { const p = l => l.map(([o, h]) => at(o, h, k)); m.tube(p([[.14, .02], [.17, .1], [.19, .4], [.17, .62], [.13, .9]]), .02, 7, IRON, true); m.tube(p([[.64, .02], [.61, .1], [.6, .3], [.55, .41], [.4, .42], [.19, .41]]), .02, 7, IRON, true); m.tube(p([[.17, .64], [.35, .66], [.54, .65], [.6, .6], [.58, .42]]), .016, 7, IRON); }
  } else if (item === 'board') {
    const a = w.at(s, 0, .45), { e } = w; for (const k of [-1, 1]) { const q = (o, l, h) => [a[0] + e.ux * (o * k) + e.ox * l, y + h, a[2] + e.uz * (o * k) + e.oz * l], P = (h, l, d) => { const o = .27 - .25 * h; return q(o + d, l, h); }, out = [e.ux * k, .25, e.uz * k], back = [-out[0], -.25, -out[2]];
      m.quad(P(0, -.28, 0), P(0, .28, 0), P(1, .28, 0), P(1, -.28, 0), WOOD, out); m.quad(P(0, -.28, -.025), P(0, .28, -.025), P(1, .28, -.025), P(1, -.28, -.025), WOOD, back); for (const l of [-.28, .28]) m.quad(P(0, l, 0), P(1, l, 0), P(1, l, -.025), P(0, l, -.025), WOOD, [e.ox * l, 0, e.oz * l]); m.quad(P(1, -.28, 0), P(1, .28, 0), P(1, .28, -.025), P(1, -.28, -.025), WOOD, UP);
      m.quad(P(.16, -.22, .004), P(.16, .22, .004), P(.92, .22, .004), P(.92, -.22, .004), as([.12, .15, .14], 10), out); for (const [l0, l1, h0, h1] of [[-.28, -.22, .1, .98], [.22, .28, .1, .98], [-.22, .22, .1, .16], [-.22, .22, .92, .98]]) m.quad(P(h0, l0, .012), P(h0, l1, .012), P(h1, l1, .012), P(h1, l0, .012), shade(WOOD, 1.1), out);
      for (const [h, l] of [[.4, .13], [.58, .16], [.72, .12]]) m.quad(P(h, -l, .008), P(h, l, .008), P(h + .035, l, .008), P(h + .035, -l, .008), as([.86, .85, .80], 0), out); }
  }
}
function streetTree(c, w, s, leaf) {
  const { m } = c, o = Math.min(1.05, w.gap - .5), p = w.at(s, 0, o), y = w.soil(s, o), here = c.street(p[0], p[2]), R = Math.min(1.15, here.gap + here.walk - .15), size = 1 + ((Math.round(s * 13) % 5) - 2) * .07, r = hash(p[0] * 2.3, p[2] * 1.9), bark = as([.40, .35, .29], 0), up = h => [p[0] + Math.sin(h * 1.1 + s) * .035, y + h, p[2] + Math.cos(h * .9 + s) * .035];
  m.block([p[0], y - .05, p[2]], [.42, 0, 0], [0, .1, 0], [0, 0, .42], as([.30, .24, .18], 0), .02, 'y-'); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m.block([p[0] + a * .45, y - .02, p[2] + b * .45], [a ? .03 : .48, 0, 0], [0, .1, 0], [0, 0, b ? .03 : .48], IRON, .008, 'y-');
  m.tube([[...up(-.2)], up(.15), up(1), up(2.2), up(3.3), up(5 * size), up(7 * size)], [.14, .095, .08, .07, .055, .035, .012], 9, bark);
  for (let i = 0; i < 9; i++) { const a = i * 2.4 + s, h = (2.7 + i * .5) * size, l = R * (.85 - i * .05), q = up(h); m.tube([q, [q[0] + Math.cos(a) * l * .5, q[1] + .4, q[2] + Math.sin(a) * l * .5], [q[0] + Math.cos(a) * l * .95, q[1] + 1, q[2] + Math.sin(a) * l * .95]], [.03, .02, .008], 5, bark); }
  const mid = y + 5.5 * size, high = 2.95 * size; m.lathe(p[0], p[2], [[.05, mid - high * .82], [R * .62, mid - high * .45], [R * .74, mid], [R * .5, mid + high * .5], [.05, mid + high * .84]], 9, shade(leaf, .5));
  const count = 620; for (let i = 0; i < count; i++) {
    const t = r(), h = -1 + 2 * t, wide = R * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(h * .98 + .12), 2.2)), .55), a = r() * Math.PI * 2, k = (.68 + .32 * Math.sqrt(r())) * (1 + .1 * Math.sin(a * 3 + h * 5)), q = [p[0] + Math.cos(a) * Math.min(R, wide * k), mid + h * high, p[2] + Math.sin(a) * Math.min(R, wide * k)], n = unit([Math.cos(a), h * .8 + .25, Math.sin(a)]), f = unit([n[0] + (r() - .5), n[1] + (r() - .3) * .9, n[2] + (r() - .5)]), x = unit(cross(f, [r() - .5, .2, r() - .5])), z = cross(x, f), l = .15 + .1 * r(), v = [along(q, x, -l), along(q, z, -l * .62), along(q, x, l), along(q, z, l * .62)];
    m.sheet([[[v[0], n], [v[1], n]], [[v[3], n], [v[2], n]]], shade(leaf, .62 + .5 * r() + .14 * h));
  }
}
// ---- churches: pointed windows and doors in moulded frames, belfry louvres, a cross-free cap on the spire
function pointed(w, s, y, half, high, rise, { fill, trim, o, d, t, bars = false }) {        // t: the frame's width, d: how far it stands out, o: the filling
  const { m } = w, n = 7, R = (half * half + rise * rise) / (2 * half), side = (k, q, grow, off) => { const a = q / n * Math.asin(Math.min(1, rise / R)), x = half - R + R * Math.cos(a), h = R * Math.sin(a), nx = Math.cos(a), ny = Math.sin(a); return [w.at(s + k * Math.max(0, x + nx * grow), y + high + h + ny * grow, off), [w.e.ux * nx * k, ny, w.e.uz * nx * k]]; }, out = F(w);
  if (bars) m.pane(w.at(s, y, .07)); face(w, s - half, s + half, y, y + high, o, fill); for (const k of [-1, 1]) for (let q = 0; q < n; q++) m.tri(w.at(s, y + high, o), side(k, q, 0, o)[0], side(k, q + 1, 0, o)[0], fill, out); m.glow = -1;
  for (const k of [-1, 1]) {
    for (let q = 0; q < n; q++) m.quad(side(k, q, 0, d)[0], side(k, q + 1, 0, d)[0], side(k, q + 1, t, d)[0], side(k, q, t, d)[0], trim, out);
    const row = (grow, a, b, sign) => m.sheet(Array.from({ length: n + 1 }, (_, q) => [a, b].map(off => { const [p, v] = side(k, q, grow, off); return [p, v.map(c => c * sign)]; })), trim); row(t, 0, d, 1); row(0, o, d, -1);
    const a = Math.min(s + k * half, s + k * (half + t)), b = a + t; board(w, a, b, y, y + high, 0, d, trim, 'lr');
  }
  if (bars) { board(w, s - .022, s + .022, y, y + high + rise * .9, o, o + .035, trim, 'lr'); for (const h of [.33, .66, 1]) for (const [a, b] of [[s - half, s - .022], [s + .022, s + half]]) board(w, a, b, y + high * h - .018, y + high * h + .018, o, o + .03, trim, 'tb'); }
}
function church(m, part, pts, floor, top, ground) {
  const stone = as([.56, .55, .52], 11), walls = edges(pts).map(e => new Wall(m, e, floor, top, ground)), front = part.front === null ? null : walls[part.front % walls.length];
  for (const w of walls) {
    const low = Math.min(w.soil(0, .1), w.soil(w.L, .1), floor) - .4; sweep(w, -.05, w.L + .05, [[0, floor + .36], [.05, floor + .3], [.05, low]], stone);
    for (const [a, b, k] of [[-.03, .14, 'r'], [w.L - .14, w.L + .03, 'l']]) board(w, a, b, floor + .34, top - .02, 0, .03, TRIM, k);
    if (part.roof.type === 'flat') sweep(w, -.1, w.L + .1, [[0, top + .02], [.12, top], [.12, top - .06], [.05, top - .16], [.05, top - .3], [0, top - .3]], TRIM);
    if (w === front) continue;
    for (const s of w.places(3, 1.2, 1)) {
      const y = floor + 2; if (y < w.soil(s) + .3) continue; pointed(w, s, y, .5, 2.7, .8, { fill: GLASS, trim: TRIM, o: .03, d: .085, t: .11, bars: true }); sillOf(w, s - .5, s + .5, y - .01, .05, TRIM, false);
    }
  }
  if (front?.L > 1.6) {
    const s = front.L / 2, f = floor, col = WOOD, y1 = f + 2.5;
    pointed(front, s, f + .02, .95, 2.48, 1, { fill: col, trim: TRIM, o: .03, d: .1, t: .15 }); board(front, s - .95, s + .95, y1 - .05, y1 + .07, .03, .085, TRIM, 'tb');
    for (const k of [-1, 1]) { const c = s + k * .475; for (const [a, b] of [[.14, .72], [.84, 1.36], [1.48, 2.3]]) for (const q of [-1, 1]) panel(front, c + q * .21 - .17, c + q * .21 + .17, f + a, f + b, .03, col, .02, .03); tube(front, [[s + k * .09, f + .95, .03], [s + k * .09, f + .95, .1], [s + k * .09, f + 1.25, .1], [s + k * .09, f + 1.25, .03]], .013, 6, IRON); }
    board(front, s - .012, s + .012, f + .02, y1 - .05, .03, .05, shade(TRIM, .9), 'lr');
  }
  for (const b of part.boxes || []) {
    const y = floor + b.y1, [x, z] = b.c, roof = as(shade(part.roof.color, 1.1), 6), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * .95, y, z + j * .95]), H = 4.5;
    for (let i = 0; i < 4; i++) {
      const c = q[i], d = q[(i + 1) % 4], o = unit([(c[0] + d[0]) / 2 - x, 0, (c[2] + d[2]) / 2 - z]), t = unit(minus(d, c)), mid = along([x, y, z], o, .95);
      m.tri(c, d, [x, y + H, z], roof, [o[0], .3, o[2]]); m.quad(c, d, [d[0], y - .09, d[2]], [c[0], y - .09, c[2]], TRIM, o); m.tri([c[0], y - .09, c[2]], [d[0], y - .09, d[2]], [x, y - .09, z], TRIM, DOWN); m.tube([c, [x, y + H, z]], .035, 6, shade(roof, .75));
      const at = (u, h, off) => along(along([x, y + h, z], o, .8 + off), t, u), put = (u0, u1, h0, h1, col, off, lift = 0) => m.quad(at(u0, h0, off), at(u1, h0, off), at(u1, h1, off - lift), at(u0, h1, off - lift), col, o);      // the bells' louvres
      put(-.42, .42, -1.75, -.45, DARK, .012); for (let j = 0; j < 7; j++) put(-.42, .42, -1.73 + j * .185, -1.73 + j * .185 + .16, TRIM, .055, .04);
      for (const [u, h, l, g] of [[-.47, -1.1, .05, .75], [.47, -1.1, .05, .75], [0, -.4, .42, .05], [0, -1.8, .42, .05]]) m.block(at(u, h, .035), along([0, 0, 0], t, l), [0, g, 0], along([0, 0, 0], o, .035), TRIM);
    }
    m.lathe(x, z, [[.05, y + H - .16], [.05, y + H + .05], [.11, y + H + .13], [.11, y + H + .2], [.03, y + H + .28], [0, y + H + .3]], 10, BRASS);
  }
}
// The fine parts are drawn while town.kit is set; without it the same building comes out as the tiles draw it.
for (const [name, fine] of Object.entries(FINE)) { const plain = Front.prototype[name]; Front.prototype[name] = function (...a) { return (town.kit ? fine : plain).apply(this, a); }; }
export const kit = { shrub, frame, shopDoor, lean, arch, rod, pitched, chimney, roofTop, garage, door, porch, homeWall, awning, signBoard, column, street, streetTree, panel, ring, church };
