// Two trial looks for the planned town buildings, side by side with the one in use: ?town=a (calm) or ?town=b (bolder)
// in the page address; without it nothing changes. Drawing only, like towndetail.js: walls stand on the same outline,
// roofs.js keeps the plan's walls and roofs. Every choice comes from the footprint, so a building looks the same on
// every visit and for every player. Each building is written into a near mesh and a far one (m.distant).
import { ShapeUtils, Vector2 } from '../vendor/three/three.module.js';
import { hash } from './townbuild.js';
import { box, edges, shade } from './campusmodel.js';
import { projection, Wall } from './towndetail.js';

let current = new URLSearchParams(globalThis.location?.search || '').get('town');   // the worker gets the page's query too
export const townLook = () => current === 'a' || current === 'b' ? current : null;
export function setTownLook(name) { current = name; }                               // tests

// colours are sRGB
const SIDING = [[.88, .86, .80], [.80, .76, .67], [.61, .67, .57], [.50, .58, .64], [.69, .70, .69], [.64, .58, .50], [.85, .79, .64], [.37, .45, .40], [.55, .42, .32], [.68, .74, .76], [.45, .48, .51], [.60, .37, .32]];
// the bolder look: fuller house colours
const BOLD = [[.89, .87, .81], [.47, .58, .52], [.42, .54, .63], [.78, .66, .42], [.63, .36, .30], [.36, .45, .52], [.72, .73, .70], [.58, .47, .37], [.70, .75, .62], [.80, .73, .60]];
const BRICK = [[.64, .39, .31], [.70, .47, .37], [.57, .38, .32], [.62, .50, .41], [.76, .66, .52], [.67, .42, .35], [.51, .41, .37]];
const RENDER = [[.80, .77, .69], [.66, .67, .62], [.60, .63, .63], [.74, .67, .55], [.86, .84, .78]];
const BARN = [[.60, .31, .26], [.84, .83, .78], [.58, .55, .50], [.56, .46, .36], [.65, .38, .30], [.66, .68, .66]];
const SHINGLE = [[.30, .31, .32], [.42, .34, .28], [.50, .47, .43], [.38, .42, .36], [.34, .38, .43], [.52, .35, .28], [.56, .56, .55]];
const FLATROOF = [[.50, .50, .48], [.42, .42, .41], [.60, .59, .56]];
const ACCENT = [[.18, .32, .27], [.42, .18, .16], [.19, .27, .38], [.24, .24, .26], [.45, .36, .24], [.33, .38, .33]];
const DOORS = [[.42, .16, .14], [.17, .27, .38], [.28, .20, .14], [.20, .34, .27], [.24, .25, .27], [.62, .47, .24]];
const TRIM = [.92, .91, .87], DARK = [.17, .18, .19], GLASS = [.27, .33, .40], SHOPGLASS = [.32, .40, .45], STONE = [.55, .54, .51], CAPSTONE = [.72, .69, .62], PATH = [.66, .65, .62], TIMBER = [.42, .31, .22];
const pick = (list, r) => list[Math.floor(r * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The plan in the look's roof colours. aerialpaint.js paints roofs from the same plan, so the air picture agrees.
export function recolour(plan) {
  const p0 = plan.parts[0].pts[0], r = hash(p0[0] - 5.1, p0[1] + 2.9), colour = pick(plan.kind === 'commercial' || plan.kind === 'school' ? FLATROOF : SHINGLE, r());
  return { ...plan, parts: plan.parts.map(p => ({ ...p, roof: { ...p.roof, color: colour } })) };
}

// Which buildings stand on a farm, and which of those is the farmhouse: few neighbours; the house is the one of a
// house's size nearest to the road.
export function farmRoles(buildings, street) {
  const G = 110, cells = new Map(), list = [], roles = new Map();
  for (const b of buildings) {
    if (!b.pts || b.pts.length < 3) continue;
    let x = 0, z = 0, a = 0;
    b.pts.forEach((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; x += p[0]; z += p[1]; a += p[0] * q[1] - q[0] * p[1]; });
    const o = { b, x: x / b.pts.length, z: z / b.pts.length, area: Math.abs(a / 2) }, key = Math.floor(o.x / G) + ',' + Math.floor(o.z / G);
    list.push(o); let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(o);
  }
  const homely = o => o.area >= 60 && o.area < 290;
  for (const o of list) {
    const i = Math.floor(o.x / G), k = Math.floor(o.z / G), near = [];
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const n of cells.get((i + a) + ',' + (k + c)) || []) if (n !== o && Math.hypot(n.x - o.x, n.z - o.z) < G) near.push(n);
    if (near.length > 7) continue;
    const rank = n => (n.gap ??= street(n.x, n.z).gap) + n.x * 1e-5 + n.z * 1e-6;
    roles.set(o.b, homely(o) && !near.some(n => homely(n) && rank(n) < rank(o)) ? 'home' : o.area < 45 ? 'shed' : 'barn');
  }
  return roles;
}

// ---- roofs over any right-angled outline
function roofRects(pts, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), local = pts.map(([x, z]) => [x * c + z * s, -x * s + z * c]);
  for (let i = 0; i < local.length; i++) {
    const a = local[i], b = local[(i + 1) % local.length], dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[1] - a[1]);
    if (Math.hypot(dx, dz) > 1.2 && Math.min(dx, dz) > .2 * Math.max(dx, dz)) return null;
  }
  const lines = k => {
    const v = local.map(p => p[k]).sort((a, b) => a - b), groups = [];
    for (const x of v) { const g = groups.at(-1); if (g && x - g[0] < 1.1) g.push(x); else groups.push([x]); }
    return groups.map((g, i) => i === 0 ? g[0] : i === groups.length - 1 ? g.at(-1) : g.reduce((a, b) => a + b) / g.length);
  };
  const xs = lines(0), zs = lines(1), nx = xs.length - 1, nz = zs.length - 1;
  if (nx < 1 || nz < 1 || nx > 9 || nz > 9) return null;
  const full = [], left = new Set();
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = (xs[i] + xs[i + 1]) / 2, z = (zs[k] + zs[k + 1]) / 2; let hit = false;
    for (let a = 0, b = local.length - 1; a < local.length; b = a++) { const [x1, z1] = local[b], [x2, z2] = local[a]; if ((z2 > z) !== (z1 > z) && x < (x1 - x2) * (z - z2) / (z1 - z2) + x2) hit = !hit; }
    full[i * nz + k] = hit; if (hit) left.add(i * nz + k);
  }
  const all = [], out = [];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (let j = i, top = nz; j < nx && top > k; j++) {   // rectangles growing right from (i, k)
    let l = k; while (l < top && full[j * nz + l]) l++;
    top = l; for (let e = k; e < top; e++) all.push([i, j, k, e]);
  }
  while (left.size && out.length < 5) {
    let best = null, most = 0;
    for (const r of all) {
      let gain = 0; for (let i = r[0]; i <= r[1]; i++) for (let k = r[2]; k <= r[3]; k++) if (left.has(i * nz + k)) gain += (xs[i + 1] - xs[i]) * (zs[k + 1] - zs[k]);
      if (!gain) continue;
      gain += (xs[r[1] + 1] - xs[r[0]]) * (zs[r[3] + 1] - zs[r[2]]) * .01;     // of two that cover the same, the larger
      if (gain > most) { most = gain; best = r; }
    }
    if (!best) break;
    for (let i = best[0]; i <= best[1]; i++) for (let k = best[2]; k <= best[3]; k++) left.delete(i * nz + k);
    const x0 = xs[best[0]], x1 = xs[best[1] + 1], z0 = zs[best[2]], z1 = zs[best[3] + 1];
    if (Math.min(x1 - x0, z1 - z0) > 1.6) out.push([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x * c - z * s, x * s + z * c]));
  }
  return out.length ? out : null;
}

const mid = (a, b, t = .5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const long = p => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) >= Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) ? p : [p[1], p[2], p[3], p[0]];
function flatCap(m, pts, y, colour) {
  for (const t of ShapeUtils.triangulateShape(pts.map(p => new Vector2(p[0], p[1])), [])) m.tri(...t.map(i => [pts[i][0], y, pts[i][1]]), colour, [0, 1, 0]);
}

// One pitched roof with eaves, trim boards on its edges and walls under its gables. shape: gable, hip or gambrel.
function pitched(m, far, rect, top, { shape, tan, colour, wall, trim, over = .4 }) {
  const r = long(rect), L = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), W = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const ux = (r[1][0] - r[0][0]) / L, uz = (r[1][1] - r[0][1]) / L, vx = (r[3][0] - r[0][0]) / W, vz = (r[3][1] - r[0][1]) / W;
  // between the four corners, so a skewed outline keeps its roof on its walls (as roofs.js has it)
  const on = (k, u, v) => (r[0][k] * (1 - u) + r[1][k] * u) * (1 - v) + (r[3][k] * (1 - u) + r[2][k] * u) * v;
  const at = (s, t, y) => [on(0, s / L, t / W), y, on(1, s / L, t / W)], ridge = top + W / 2 * tan, cross = [ux, 0, uz], back = [-ux, 0, -uz];
  const two = (a, b, c, d) => { const up = [0, 1, 0], under = shade(trim, .8); if (d) { m.quad(a, b, c, d, colour, up); far.quad(a, b, c, d, colour, up); m.quad(a, b, c, d, under, [0, -1, 0]); } else { m.tri(a, b, c, colour, up); far.tri(a, b, c, colour, up); m.tri(a, b, c, under, [0, -1, 0]); } };
  const board = (a, b, want) => m.quad(a, b, [b[0], b[1] - .2, b[2]], [a[0], a[1] - .2, a[2]], trim, want);
  // the slope as steps from the eave to the ridge: [distance in from the wall, height]
  const line = shape === 'gambrel' ? [[-over, top - over * 1.5], [W * .14, top + W * .14 * 1.5], [W / 2, top + W * .14 * 1.5 + W * .36 * .45]] : [[-over, top - over * tan], [W / 2, ridge]];
  for (const side of [0, 1]) {
    const T = t => side ? W - t : t, face = [side ? vx : -vx, 0, side ? vz : -vz], [t0, y0] = line[0];
    if (shape === 'hip') {
      const k = Math.min(L, W) / 2, h = top + k * tan;
      two(at(-over, T(-over), y0), at(L + over, T(-over), y0), at(L - k, W / 2, h), at(k, W / 2, h));
      two(at(side ? L + over : -over, -over, y0), at(side ? L + over : -over, W + over, y0), at(side ? L - k : k, W / 2, h));
      board(at(side ? L + over : -over, -over, y0), at(side ? L + over : -over, W + over, y0), side ? cross : back);
    } else for (let i = 1; i < line.length; i++) {
      const [ta, ya] = line[i - 1], [tb, yb] = line[i];
      two(at(-over, T(ta), ya), at(L + over, T(ta), ya), at(L + over, T(tb), yb), at(-over, T(tb), yb));
      for (const [s, want] of [[-over, back], [L + over, cross]]) board(at(s, T(ta), ya), at(s, T(tb), yb), want);
      for (const [s, want] of [[0, back], [L, cross]]) {      // the wall under the gable, one strip per step
        const a = Math.max(0, ta), za = ya + (yb - ya) * (a - ta) / (tb - ta), q = [at(s, T(a), top), at(s, T(tb), top), at(s, T(tb), yb), at(s, T(a), za)];
        if (za - top < .02) { m.tri(q[0], q[1], q[2], wall, want); far.tri(q[0], q[1], q[2], wall, want); } else { m.quad(...q, wall, want); far.quad(...q, wall, want); }
      }
    }
    board(at(-over, T(t0), y0), at(L + over, T(t0), y0), face);
  }
  return { r, L, W, at, tan, top, ux, uz, vx, vz, ridge: shape === 'hip' ? top + W / 2 * tan : line.at(-1)[1] };
}

// ---- walls with real openings
class Front extends Wall {
  // the wall between two heights with holes left open: { s0, s1, y0, y1, deep, fill(wall, hole) }
  holed(a, b, y0, y1, colour, holes = [], reveal = null) {
    const put = (s0, s1, u, v) => { if (s1 - s0 > .005 && v - u > .005) this.rect(s0, s1, u, v, 0, colour); };
    holes = holes.filter(h => h.s0 > a + .05 && h.s1 < b - .05).sort((p, q) => p.s0 - q.s0);
    let s = a;
    if (holes.length && holes.every(h => h.y0 === holes[0].y0 && h.y1 === holes[0].y1)) {
      const { y0: u, y1: v } = holes[0]; put(a, b, y0, u); put(a, b, v, y1);
      for (const h of holes) { put(s, h.s0, u, v); s = h.s1; } put(s, b, u, v);
    } else { for (const h of holes) { put(s, h.s0, y0, y1); put(h.s0, h.s1, y0, h.y0); put(h.s0, h.s1, h.y1, y1); s = h.s1; } put(s, b, y0, y1); }
    for (const h of holes) {
      const { e, m } = this, c = h.reveal || reveal || shade(colour, .8), p = (s, y, o) => this.at(s, y, o), D = -h.deep;
      m.quad(p(h.s0, h.y0, 0), p(h.s0, h.y0, D), p(h.s0, h.y1, D), p(h.s0, h.y1, 0), c, [e.ux, 0, e.uz]);
      m.quad(p(h.s1, h.y0, 0), p(h.s1, h.y0, D), p(h.s1, h.y1, D), p(h.s1, h.y1, 0), c, [-e.ux, 0, -e.uz]);
      m.quad(p(h.s0, h.y1, 0), p(h.s1, h.y1, 0), p(h.s1, h.y1, D), p(h.s0, h.y1, D), shade(c, .7), [0, -1, 0]);
      if (!h.sill) m.quad(p(h.s0, h.y0, 0), p(h.s1, h.y0, 0), p(h.s1, h.y0, D), p(h.s0, h.y0, D), c, [0, 1, 0]);
      h.fill(this, h);
    }
  }
  patch(s0, s1, y0, y1, colour) { this.m.distant.glow = this.m.glow; this.rect(s0, s1, y0, y1, .22, colour, this.m.distant); this.m.distant.glow = -1; }
  glass(s0, s1, y0, y1, off, colour = GLASS, far = true) {
    this.m.pane(this.at((s0 + s1) / 2, y0, off)); this.rect(s0, s1, y0, y1, off, colour); if (far) this.patch(s0, s1, y0, y1, colour); this.m.glow = -1;
  }
  bars(s0, s1, y0, y1, off, kind, colour) {
    const c = (s0 + s1) / 2, y = (y0 + y1) / 2;
    if (kind === 'sash' || kind === 'cross') this.rect(s0, s1, y - .03, y + .03, off, colour);
    if (kind !== 'sash' && kind !== 'plain') this.rect(c - .04, c + .04, y0, y1, off, colour);
  }
  fits(s, y, h, limit = this.top - .2) { return y + h <= limit && y >= this.soil(s) + .3; }
  // set back into the wall, with a sill that throws a shadow and boards or a lintel round it
  sunk(s, y, w, h, { deep = .15, trim = TRIM, bars = 'sash', head = true, sides = true, sill = trim } = {}) {
    return { s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h, deep, reveal: trim, sill: true, fill: (W, o) => {
      W.glass(o.s0, o.s1, y, y + h, -deep); W.bars(o.s0, o.s1, y, y + h, .035 - deep, bars, trim);
      W.m.quad(W.at(o.s0 - .1, y, .12), W.at(o.s1 + .1, y, .12), W.at(o.s1 + .1, y, -deep), W.at(o.s0 - .1, y, -deep), shade(sill, 1.03), [0, 1, 0]); W.rect(o.s0 - .1, o.s1 + .1, y - .13, y, .12, sill);
      if (head) W.rect(o.s0 - .12, o.s1 + .12, y + h, y + h + .17, .035, trim);
      if (sides) for (const k of [o.s0 - .12, o.s1]) W.rect(k, k + .12, y, y + h, .035, trim);
    } };
  }
  // the plain window of side and back walls
  flush(s, y, w, h, bars, trim = TRIM) { this.rect(s - w / 2 - .1, s + w / 2 + .1, y - .12, y + h + .1, .03, trim); this.glass(s - w / 2, s + w / 2, y, y + h, .055); this.bars(s - w / 2, s + w / 2, y, y + h, .075, bars, trim); }
  even(a, b, every, w) { if (b - a < w + .5) return []; const n = Math.max(1, Math.floor((b - a - .3) / every)); return Array.from({ length: n }, (_, i) => a + (b - a) * (i + .5) / n); }
  slab(s0, s1, y0, y1, back, colour, cap) {        // part of the front carried up above the roof, with its own back and top
    const { e } = this; this.rect(s0, s1, y0, y1, 0, colour); this.rect(s0, s1, y0, y1, 0, colour, this.m.distant);
    for (const m of [this.m, this.m.distant]) m.quad(this.at(s0, y0, -back), this.at(s1, y0, -back), this.at(s1, y1, -back), this.at(s0, y1, -back), shade(colour, .9), [-e.ox, 0, -e.oz]);
    for (const [s, k] of [[s0, -1], [s1, 1]]) this.m.quad(this.at(s, y0, 0), this.at(s, y0, -back), this.at(s, y1, -back), this.at(s, y1, 0), colour, [e.ux * k, 0, e.uz * k]);
    this.coping(s0 - .06, s1 + .06, y1, back + .08, cap);
  }
  coping(s0, s1, y, back, colour, d = .12, h = .16) {     // capping stone on a wall
    for (const m of [this.m, this.m.distant]) m.quad(this.at(s0, y + h, d), this.at(s1, y + h, d), this.at(s1, y + h, -back), this.at(s0, y + h, -back), shade(colour, 1.04), [0, 1, 0]);
    const { e, m } = this; this.rect(s0, s1, y, y + h, d, colour); this.rect(s0, s1, y, y + h, d, colour, m.distant);
    m.quad(this.at(s0, y, 0), this.at(s1, y, 0), this.at(s1, y, d), this.at(s0, y, d), shade(colour, .6), [0, -1, 0]);
    m.quad(this.at(s0, y, -back), this.at(s1, y, -back), this.at(s1, y + h, -back), this.at(s0, y + h, -back), colour, [-e.ox, 0, -e.oz]);
  }
  // a small gabled roof on two posts over the door
  hood(s0, s1, y, d, rise, colour, gable, post = .16) {
    const { m, e } = this, c = (s0 + s1) / 2, p = (s, y, o) => this.at(s, y, o), a = s0 - .15, b = s1 + .15, D = d + .15;
    for (const [s, k] of [[a, -1], [b, 1]]) { m.quad(p(s, y, 0), p(s, y, D), p(c, y + rise, D), p(c, y + rise, 0), colour, [0, 1, 0]); m.quad(p(s, y, 0), p(s, y, D), p(c, y + rise, D), p(c, y + rise, 0), shade(TRIM, .75), [0, -1, 0]);
      m.quad(p(s, y, D), p(c, y + rise, D), p(c, y + rise - .16, D), p(s, y - .16, D), TRIM, [e.ox, 0, e.oz]); }
    m.tri(p(s0, y, d), p(s1, y, d), p(c, y + rise * .93, d), gable, [e.ox, 0, e.oz]); this.rect(s0, s1, y - .2, y, d, TRIM);
    this.posts([s0 + post / 2, s1 - post / 2], d - .1, y - .15, post);
  }
  posts(list, d, y, size = .16, colour = TRIM) {
    for (const s of list) { const p = this.at(s, 0, d); box(this.m, { c: [p[0], p[2]], L: size, W: size, a: Math.atan2(this.e.uz, this.e.ux) * 180 / Math.PI, y0: Math.min(this.ground(p[0], p[2]), this.floor) - .3, y1: y, color: colour }, 0); }
  }
}

// ---- a building
// role: undefined in town, or home / barn / shed on a farm
export function drawTown(plan, m, floor, ground, street, look, role) {
  const p0 = plan.parts[0].pts[0], rnd = hash(p0[0] + 3.3, p0[1] - 7.7), r = Array.from({ length: 16 }, rnd), bold = look === 'b', far = m.distant;
  const parts = plan.parts.map(part => {
    let low = Infinity; for (const [x, z] of part.pts) low = Math.min(low, ground(x, z));
    const top = floor + part.h, walls = edges(part.pts).map(e => new Front(m, e, floor, top, ground));
    for (const w of walls) {       // does it face a road, and how near is that?
      const { e } = w, x = (e.p[0] + e.q[0]) / 2, z = (e.p[1] + e.q[1]) / 2, here = street(x, z); w.gap = here.gap; w.main = here.main;
      w.faces = here.gap < 45 && w.L > 1.5 && here.gap - street(x + e.ox * 3, z + e.oz * 3).gap > 1.5;
    }
    return { part, walls, top, low: Math.min(low, floor) - 1.5, garage: part.doors[0]?.w === 2.6 };
  });
  const body = parts.filter(p => !p.garage).flatMap(p => p.walls);
  let front = null, best = Infinity;
  for (const w of body) { const s = w.gap - Math.min(w.L, 9) * .6; if (w.faces && w.L > 3 && s < best) { best = s; front = w; } }
  front ??= parts[0].walls[(plan.parts[0].doors[0]?.edge ?? 0) % parts[0].walls.length];
  const flat = plan.parts[0].roof.type === 'flat', c = { plan, m, far, floor, ground, street, look, bold, r, rnd, parts, front, role };
  if (role === 'barn' || role === 'shed' || plan.kind === 'outbuilding') return barn(c);
  if (plan.kind === 'warehouse') return shed(c);
  if (plan.kind === 'commercial' && (front.gap > 9 || front.L > 38)) return store(c);
  if (plan.kind === 'commercial' || flat && front.main && front.gap < 6 && plan.kind !== 'school') return shops(c);
  return homes(c);
}

// Walls of one colour from the ground to the roof, near and far
function plain(c, p, w, colour, top = p.top) { w.rect(0, w.L, p.low, top, 0, colour); w.rect(0, w.L, p.low, top, 0, colour, c.far); }

// The roof of a part. A planned slope is kept as it is; a planned flat roof gets slopes over its right-angled parts
// (null when the outline has none, or when they would come out as good as flat).
function cover(c, p, { shape, deg, cap, wall, trim = TRIM, over }) {
  const { part, top } = p, R = part.roof, colour = R.color;
  let rects = [part.pts], tan;
  if (R.type !== 'flat') { shape = shape === 'gambrel' && R.type === 'gable' ? shape : R.type; tan = Math.tan(R.pitch * Math.PI / 180); }
  else {
    const e = p.walls.reduce((a, b) => b.L > a.L ? b : a).e; rects = roofRects(part.pts, Math.atan2(e.uz, e.ux)); if (!rects) return null;
    const W = Math.max(...rects.map(q => Math.min(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]))));
    tan = Math.min(Math.tan(deg * Math.PI / 180), cap / (W / 2)); if (tan < .16) return null;
    if (rects.length > 1 && shape === 'gambrel') shape = 'gable';
    flatCap(c.m, part.pts, top, colour); flatCap(c.far, part.pts, top, colour);
  }
  return rects.map(q => pitched(c.m, c.far, q, top, { shape, tan, colour, wall, trim, over }));
}

// A flat roof inside its raised walls. `skip`: a wall whose edge is drawn by the caller.
function flatRoof(c, p, wall, coping, skip) {
  const R = p.part.roof, h = R.type === 'flat' ? R.parapet || .3 : 0; flatCap(c.m, p.part.pts, p.top, R.color); flatCap(c.far, p.part.pts, p.top, R.color);
  for (const w of p.walls) {
    if (w === skip) continue;
    const { e } = w, y = p.top, q = [w.at(0, y, -.02), w.at(w.L, y, -.02), w.at(w.L, y + h, -.02), w.at(0, y + h, -.02)];
    for (const m of [c.m, c.far]) m.quad(...q, shade(wall, .9), [-e.ox, 0, -e.oz]);
    w.rect(0, w.L, y, y + h, 0, wall); w.rect(0, w.L, y, y + h, 0, wall, c.far);
    w.rect(-.06, w.L + .06, y + h - .16, y + h + .03, .07, coping); c.m.quad(w.at(0, y + h + .03, .07), w.at(w.L, y + h + .03, .07), w.at(w.L, y + h + .03, -.2), w.at(0, y + h + .03, -.2), coping, [0, 1, 0]);
  }
}

// ---- houses, apartments, schools
const SIZES = [[1.05, 1.45, 'sash', 2.9], [1.5, 1.2, 'slide', 3.4], [1.8, 1.4, 'slide', 3.9], [.85, 1.5, 'sash', 2.5], [1.3, 1.35, 'cross', 3.1]];
function homes(c) {
  const { plan, m, bold, r, front, floor, rnd } = c, kind = plan.kind, house = kind === 'house', school = kind === 'school', flats = kind === 'apartment';
  const masonry = school || flats && r[12] < .3, tones = bold ? BOLD : SIDING, wall = masonry ? pick([...BRICK.slice(1, 5), ...RENDER], r[0]) : pick(tones, r[0]), dark = wall[0] + wall[1] + wall[2] < 1.35, trim = !dark && r[1] < .18 ? shade(wall, .55) : TRIM;
  const second = r[2] < (bold ? .55 : .3) ? r[3] < .5 ? shade(wall, dark ? 1.35 : .78) : pick(tones, r[3]) : null;       // upper storey and gables
  const size = school ? [2.3, 1.7, 'slide', 3.1] : flats ? [1.5, 1.35, 'slide', 3.2] : SIZES[Math.floor(r[4] * SIZES.length)], shutters = house && !bold && r[5] < .2 && size[0] < 1.4 ? pick(ACCENT, r[6]) : null;
  const pitch = !school || r[7] < .55;
  for (const p of c.parts) {
    const { part, walls, top, low } = p, rows = p.garage ? 1 : part.win?.rows || 1, step = part.h / rows, upper = second && !p.garage ? second : wall;
    const roofs = pitch || part.roof.type !== 'flat' ? cover(c, p, { shape: r[8] < (bold ? .72 : .5) ? 'gable' : 'hip', deg: (bold ? 27 : 21) + r[9] * 11, cap: house ? 1.9 + rows * .8 : 4, wall: upper, trim, over: flats || school ? .55 : .35 + r[10] * .25 }) : null;
    if (!roofs) flatRoof(c, p, upper, trim);
    if (p.garage) {                       // the door goes on the side a car can reach
      const w = walls.slice(0, 3).filter(w => w.L > 3).sort((a, b) => (a.faces ? a.gap : 99) - (b.faces ? b.gap : 99))[0];
      for (const v of walls) if (v === w) { v.rect(0, v.L, low, top, 0, wall, c.far); v.holed(0, v.L, low, top, wall, [garageDoor(v, v.L / 2, 2.4, bold, r)], trim); } else plain(c, p, v, wall);
      continue;
    }
    for (const w of walls) {
      const facing = w === front, deep = facing || w.faces && w.gap < 28 && w.L > 3, ys = l => floor + l * step + (school ? .85 : size[1] > 1.42 ? .8 : .95);
      w.rect(0, w.L, low, top, 0, wall, c.far); if (upper !== wall && rows > 1) w.rect(0, w.L, floor + step, top, .04, upper, c.far);
      const entry = facing ? entrance(c, p, w, wall, trim, size) : null;
      if (!deep) w.rect(0, w.L, low, rows > 1 && upper !== wall ? floor + step : top, 0, wall);
      if (!deep && rows > 1 && upper !== wall) w.rect(0, w.L, floor + step, top, 0, upper);
      for (let l = 0; l < rows; l++) {
        const y0 = l ? floor + l * step : low, y1 = floor + (l + 1) * step, holes = [], spans = entry && !l ? entry.spans : [[.5, w.L - .5]];
        if (entry && !l) holes.push(...entry.holes);
        for (const [a, b] of spans) for (const s of w.even(a, b, size[3], size[0])) {
          const y = ys(l), wide = entry && !l && house && spans.length > 1 && b - a > 3 && b - a < 5.4 && size[0] < 1.7 ? 1.9 : size[0];      // the living room's window
          if (!w.fits(s, y, size[1], y1 - .2)) continue;
          if (!deep) w.flush(s, y, size[0], size[1], size[2], trim);
          else {
            holes.push(w.sunk(s, y, wide, size[1], { deep: masonry ? .24 : .13, trim: masonry ? CAPSTONE : trim, bars: wide > size[0] ? 'slide' : size[2], sides: !masonry }));
            if (shutters && wide === size[0]) for (const k of [-1, 1]) w.rect(s + k * (wide / 2 + .33) - .18, s + k * (wide / 2 + .33) + .18, y, y + size[1], .05, shutters);
          }
        }
        if (deep) w.holed(0, w.L, y0, y1, l ? upper : wall, holes);
        if (l && (upper !== wall || !house) && w.L > 1) (deep ? w.ledge(0, w.L, floor + l * step - .16, floor + l * step + .03, .07, masonry ? CAPSTONE : trim, false) : w.rect(0, w.L, floor + l * step - .16, floor + l * step + .03, .04, masonry ? CAPSTONE : trim));
      }
      // foundation, broken where a door reaches the ground
      let s = -.03; for (const h of (entry?.holes || []).filter(h => h.y0 < floor + .2).sort((a, b) => a.s0 - b.s0)) { w.rect(s, h.s0, low, floor + .22, .04, STONE); s = h.s1; }
      w.rect(s, w.L + .03, low, floor + .22, .04, STONE);
      if (!masonry && w.L > 2) for (const s of [0, w.L - .14]) w.rect(s, s + .14, floor + .22, top, .03, trim);
      entry?.after();
    }
    if (roofs && house) {
      if (bold && r[11] < .75) dormers(c, roofs, upper, trim);
      if (!p.garage && r[13] < .45) chimney(c, roofs[0]);
    }
    if (roofs && flats && bold) dormers(c, roofs, upper, trim);
  }
}

function garageDoor(w, s, wide, bold, r) {
  const f = w.floor, colour = r[14] < .7 ? [.84, .83, .79] : r[14] < .85 ? TIMBER : [.52, .53, .53];
  return { s0: s - wide / 2, s1: s + wide / 2, y0: f, y1: f + 2.2, deep: .28, fill: (W, o) => {
    W.rect(o.s0, o.s1, f, o.y1, -.28, colour); W.patch(o.s0, o.s1, f, o.y1, colour);
    for (const y of [.55, 1.1, 1.65]) W.rect(o.s0, o.s1, f + y - .025, f + y + .025, -.265, shade(colour, .72));
    W.rect(o.s0 - .14, o.s1 + .14, o.y1, o.y1 + .16, .035, TRIM); for (const k of [o.s0 - .14, o.s1]) W.rect(k, k + .14, f, o.y1, .035, TRIM);
  } };
}

// The front door and what stands before it. Returns the holes it needs and the wall left for windows.
function entrance(c, p, w, wall, trim, size) {
  const { plan, bold, r, floor, m } = c, house = plan.kind === 'house', L = w.L, f = floor, none = { holes: [], spans: [[.5, L - .5]], after() {} };
  if (L < 2.2 || w.soil(L / 2, .8) > f + .6) return none;
  const holes = [], own = c.parts.some(p => p.garage); let a = .4, b = L - .4;
  if (house && !own && L > 9.5 && r[5] > (bold ? .6 : .35) && w.gap > 3) {           // a garage at one end, facing the road
    const wide = L > 13.5 ? 4.7 : 2.5, left = r[6] < .5, s = left ? .6 + wide / 2 : L - .6 - wide / 2; holes.push(garageDoor(w, s, wide, bold, r));
    if (left) a = s + wide / 2 + .5; else b = s - wide / 2 - .5;
  }
  const half = house ? .5 : .95, s = house ? clamp(a + (b - a) * [.28, .5, .72][Math.floor(r[3] * 3)], a + .9, b - .9) : L / 2, colour = pick(DOORS, r[8]), deep = house ? .16 : .5;
  holes.push({ s0: s - half, s1: s + half, y0: f, y1: f + 2.12, deep, fill: (W, o) => {
    W.rect(o.s0, o.s1, f, o.y1, -deep, house ? colour : shade(colour, .7)); W.patch(o.s0, o.s1, f, o.y1, colour);
    if (house) W.glass(s - .28, s + .28, f + 1.35, f + 1.9, .02 - deep, GLASS, false); else for (const k of [-1, 1]) W.glass(s + k * .45 - .36, s + k * .45 + .36, f + .3, f + 1.95, .02 - deep, SHOPGLASS, false);
    W.rect(o.s0 - .14, o.s1 + .14, o.y1, o.y1 + .16, .045, trim); for (const k of [o.s0 - .14, o.s1]) W.rect(k, k + .14, f, o.y1, .045, trim);
  } });
  const depth = Math.min(projection(w, w.gap, house ? 2 : 1.8), w.gap - .5), roofed = p.part.roof.color, soil = w.soil(s, .8), room = p.part.h - 2.3;
  const spans = [[a, s - half - .35], [s + half + .35, b]].filter(q => q[1] - q[0] > 1.2);
  let bay = null;
  if (bold && house && r[7] < .45 && w.gap > 1.6) {                      // bay window in the longer half
    const q = spans.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    if (q && q[1] - q[0] > 3.2 && w.soil((q[0] + q[1]) / 2, .6) < f + .3) { bay = (q[0] + q[1]) / 2; spans.splice(0, 1, [q[0], bay - 1.6], [bay + 1.6, q[1]]); }
  }
  const after = () => {
    if (bay !== null) bayWindow(w, bay, wall, trim, roofed);
    if (soil > f + .5) return;
    const full = bold && house && bay === null && r[9] < .8 && L < 20 && holes.length === 1, wide = house ? 1.15 : 2.2;
    if (depth < .9) { w.ledge(s - half - .3, s + half + .3, f + 2.4, f + 2.52, Math.max(.35, Math.min(.8, w.gap - .4)), trim); if (soil < f - .05) w.ledge(s - .8, s + .8, soil - .3, f, .8, PATH); return; }
    const s0 = full ? .1 : Math.max(.1, s - wide), s1 = full ? L - .1 : Math.min(L - .1, s + wide), porch = !house || full || r[10] < .7;
    if (soil < f + .1) w.ledge(porch ? s0 : s - .8, porch ? s1 : s + .8, soil - .4, f + .03, porch ? depth : .9, PATH);
    if (!porch) { w.ledge(s - .9, s + .9, f + 2.4, f + 2.52, .8, trim); return; }
    if (full || !house || r[10] < .25) {                                 // a roof sloping away from the wall, on posts
      const y = f + 2.35, up = Math.min(.55, room), A = w.at(s0 - .15, y + up, 0), B = w.at(s1 + .15, y + up, 0), C = w.at(s1 + .15, y, depth + .15), D = w.at(s0 - .15, y, depth + .15);
      m.quad(A, B, C, D, roofed, [0, 1, 0]); m.quad(A, B, C, D, shade(trim, .75), [0, -1, 0]); w.rect(s0 - .15, s1 + .15, y - .16, y, depth + .15, trim); w.rect(s0, s1, y - .3, y - .1, depth - .05, trim);
      if (full) c.far.quad(A, B, C, D, roofed, [0, 1, 0]);
      const n = Math.max(2, Math.round((s1 - s0) / 3.2)); w.posts(Array.from({ length: n }, (_, i) => s0 + .1 + (s1 - s0 - .2) * i / (n - 1)), depth - .1, y - .1, bold ? .2 : .14, trim);
    } else w.hood(s0, s1, f + 2.4, depth, Math.min(.65, room), roofed, r[11] < .5 ? wall : trim, bold ? .24 : .16);
  };
  return { holes, spans, after };
}

function bayWindow(w, s, wall, trim, roof) {
  const { m, floor: f, e } = w, d = .65, q = [[s - 1.35, 0], [s - .8, d], [s + .8, d], [s + 1.35, 0]], p = (i, y, k = 0) => w.at(q[i][0], y, q[i][1] + k);
  for (let i = 0; i < 3; i++) {
    const want = [e.ox + e.ux * (i - 1), 0, e.oz + e.uz * (i - 1)], strip = (y0, y1, colour) => m.quad(p(i, y0), p(i + 1, y0), p(i + 1, y1), p(i, y1), colour, want);
    strip(f + .1, f + .8, wall); strip(f + .8, f + .92, trim); m.pane(p(i, f + 1)); strip(f + .92, f + 2.2, GLASS); m.glow = -1; strip(f + 2.2, f + 2.42, trim);
    m.quad(p(i, f + 2.42, i ? .1 : 0), p(i + 1, f + 2.42, i < 2 ? .1 : 0), w.at(s + .5, f + 2.85, 0), w.at(s - .5, f + 2.85, 0), roof, [0, 1, 0]);
  }
  for (const i of [1, 2]) { const a = q[i][0]; w.rect(a - .07, a + .07, f + .92, f + 2.2, d + .02, trim); }
  w.rect(s - .04, s + .04, f + .92, f + 2.2, d + .02, trim);
  m.quad(p(0, f + .1), p(1, f + .1), p(2, f + .1), p(3, f + .1), shade(wall, .5), [0, -1, 0]);
  m.distant.glow = -1; w.patch(s - 1, s + 1, f + .92, f + 2.2, GLASS);
}

// Gabled dormers on the slope over the front
function dormers(c, roofs, wall, trim) {
  const { m, far, front: { e }, r } = c;
  for (const R of roofs) {
    const side = -(R.vx * e.ox + R.vz * e.oz); if (Math.abs(side) < .95 || R.W < 7 || R.L < 6 || R.tan < .38) continue;
    const T = side > 0 ? t => t : t => R.W - t, w = 1.7, h = Math.min(1.25, (R.W / 2 - 1) * R.tan - .75), rise = .65; if (h < .85) continue;
    const n = R.L > 11 ? 2 : 1, d = .7, y = R.top + d * R.tan, back = t => (t - 0) / R.tan, out = [side > 0 ? -R.vx : R.vx, 0, side > 0 ? -R.vz : R.vz];
    for (let i = 0; i < n; i++) {
      const s = R.L * (i + .5) / n + (n > 1 ? (i ? -1 : 1) * R.L * .04 : 0), p = (u, t, yy) => R.at(s + u, T(t), yy), a = w / 2, y1 = y + h, d1 = d + back(h), d2 = d + back(h + rise);
      for (const g of [m, far]) {
        g.quad(p(-a, d, y), p(a, d, y), p(a, d, y1), p(-a, d, y1), wall, out); g.tri(p(-a, d, y1), p(a, d, y1), p(0, d, y1 + rise), wall, out);
        for (const k of [-1, 1]) { const o = d - .2, x = k * (a + .15), low = y1 - .15 * rise / a; g.tri(p(k * a, d, y), p(k * a, d, y1), p(k * a, d1, y1), wall, [R.ux * k, 0, R.uz * k]); g.quad(p(x, o, low), p(0, o, y1 + rise), p(0, d2, y1 + rise), p(x, d + back(low - y), low), c.plan.parts[0].roof.color, [0, 1, 0]);
          if (g === m) g.quad(p(x, o, low), p(0, o, y1 + rise), p(0, o, y1 + rise - .15), p(x, o, low - .15), trim, out); }
        g.pane(p(0, d, y)); const u = g === m ? .03 : .15, b = .5;
        if (g === m) { const glow = m.glow; m.glow = -1; m.quad(p(-b - .1, d - .02, y + .12), p(b + .1, d - .02, y + .12), p(b + .1, d - .02, y1 + .02), p(-b - .1, d - .02, y1 + .02), trim, out); m.glow = glow; }
        g.quad(p(-b, d - u - .01, y + .22), p(b, d - u - .01, y + .22), p(b, d - u - .01, y1 - .08), p(-b, d - u - .01, y1 - .08), GLASS, out); g.glow = -1;
      }
      m.quad(p(-.03, d - .06, y + .22), p(.03, d - .06, y + .22), p(.03, d - .06, y1 - .08), p(-.03, d - .06, y1 - .08), trim, out);
    }
    return;
  }
}

function chimney(c, R) {
  const s = R.L * (c.r[14] < .5 ? .22 : .78), p = R.at(s, R.W / 2 - .7, 0), b = { c: [p[0], p[2]], L: .95, W: .7, a: Math.atan2(R.uz, R.ux) * 180 / Math.PI, y0: R.top, y1: R.ridge + .75, color: c.r[15] < .6 ? BRICK[2] : STONE };
  box(c.m, b, 0); box(c.far, b, 0); box(c.m, { ...b, L: 1.1, W: .85, y0: b.y1 - .02, y1: b.y1 + .12, color: shade(b.color, .8) }, 0);
}

// ---- main street
function shops(c) {
  const { plan, m, far, bold, r, rnd, front, floor } = c;
  const base = pick(r[0] < (bold ? .85 : .5) ? BRICK : RENDER, r[1]);
  for (const p of c.parts) {
    const { part, walls, top, low } = p, levels = Math.max(1, Math.round(part.h / 3)), sh = part.h / levels, par = part.roof.type === 'flat' ? Math.max(.5, part.roof.parapet || 0) : 0, own = walls.includes(front) ? front : null;
    const pitchedRoof = part.roof.type !== 'flat' && cover(c, p, { shape: 'gable', wall: base });
    if (!pitchedRoof) flatRoof(c, p, base, shade(base, .7), own);
    for (const w of walls) {
      const busy = w === front || w.faces && w.gap < 8 && w.L > 5;
      if (!busy) { plain(c, p, w, base); if (w.L > 8) for (const s of [.25, ...w.even(2, w.L - 2, 4.4, .5), w.L - .25]) w.rect(s - .25, s + .25, low, top, .05, shade(base, .9)); if (levels > 1 && w.L > 6) for (let l = 1; l < levels; l++) for (const s of w.even(.8, w.L - .8, 4, 1)) if (w.fits(s, floor + l * sh + .9, 1.4)) w.flush(s, floor + l * sh + .9, .95, 1.4, 'sash', shade(base, 1.25)); continue; }
      // one long building was usually several shops: bold gives each its own front
      const n = w === front ? Math.max(1, Math.round(w.L / (bold ? 8.5 : 15))) : 1, wide = w.L / n;
      for (let i = 0; i < n; i++) {
        const a = i * wide, b = a + wide, u = Array.from({ length: 8 }, rnd), wall = i && bold ? pick(u[0] < .8 ? BRICK : RENDER, u[1]) : base, light = wall[0] > .62, stone = light ? shade(wall, .78) : u[2] < .6 ? CAPSTONE : shade(wall, 1.35), y = top + par;
        w.rect(a, b, low, top, 0, wall, far);
        const open = shopFront(c, w, a, b, wall, u, p);
        if (!open) w.rect(a, b, low, floor + Math.min(sh, part.h), 0, wall);
        else if (floor + sh > open) w.rect(a, b, open, floor + sh, 0, wall);
        for (let l = 1; l < levels; l++) {
          const y0 = floor + l * sh, pair = u[3] < .35, every = pair ? 3.1 : 2.1 + u[4] * .6, holes = [];
          for (const s of w.even(a + .5, b - .5, every, pair ? 1.7 : 1)) holes.push(w.sunk(s, y0 + .85, pair ? 1.8 : .95, 1.65, { deep: .26, trim: light ? shade(wall, .6) : u[5] < .5 ? TRIM : DARK, bars: pair ? 'cross' : 'sash', head: false, sides: false, sill: stone }));
          w.holed(a, b, y0, y0 + sh, wall, holes, shade(wall, .75));
          for (const h of holes) w.ledge(h.s0 - .15, h.s1 + .15, h.y1, h.y1 + .26, .07, stone, false);
          if (l > 1) w.rect(a, b, y0 - .06, y0 + .1, .05, stone);
        }
        if (pitchedRoof || w !== front) { if (bold || n > 1) pilasters(w, a, b, wall, floor, top); continue; }
        // the top of the front: plain cornice, or stepped, raised in the middle or in a low gable
        const { e } = w, shape = bold ? Math.floor(u[6] * 4) : 0, extra = bold ? .25 + u[7] * .8 : n > 1 ? u[7] * .35 : 0, h = y + extra;
        w.slab(a, b, top, h, .3, wall, stone); w.ledge(a, b, h - .5, h - .26, .16, stone); if (bold) { w.ledge(a, b, h - .26, h - .02, .26, shade(stone, .92)); pilasters(w, a, b, wall, floor, h - .5); }
        if (shape === 1) { const q = wide * .27; w.slab(a + q, b - q, h + .16, h + .85, .3, wall, stone); }
        else if (shape === 2) { const q = wide * .16; w.slab(a + q, b - q, h + .16, h + .55, .3, wall, stone); w.slab(a + q * 2, b - q * 2, h + .71, h + 1.15, .3, wall, stone); }
        else if (shape === 3) for (const g of [m, far]) { const q = a + wide / 2, y1 = h + .16, y2 = h + .16 + Math.min(1.1, wide * .13), A = w.at(a, y1, 0), B = w.at(b, y1, 0), C = w.at(q, y2, 0), D = w.at(a, y1, -.3), E = w.at(b, y1, -.3), F = w.at(q, y2, -.3);
          g.tri(A, B, C, wall, [e.ox, 0, e.oz]); g.tri(D, E, F, shade(wall, .9), [-e.ox, 0, -e.oz]); g.quad(A, C, F, D, stone, [0, 1, 0]); g.quad(B, C, F, E, stone, [0, 1, 0]); }
      }
    }
  }
}
function pilasters(w, a, b, wall, floor, top) { for (const s of [a, b - .42]) { w.rect(s, s + .42, floor + 3, top, .1, shade(wall, 1.06)); for (const [x, k] of [[s, -1], [s + .42, 1]]) w.m.quad(w.at(x, floor + 3, 0), w.at(x, floor + 3, .1), w.at(x, top, .1), w.at(x, top, 0), wall, [w.e.ux * k, 0, w.e.uz * k]); } }

// Ground floor of a shop: piers, set-back glass over a low wall, a doorway cut deeper in, a plain board above.
// Returns the height it reaches, or 0 when the ground is too high against it.
function shopFront(c, w, a, b, wall, u, p) {
  const { m, far, floor: f, bold } = c, { e } = w, soil = w.soil((a + b) / 2), y1 = f + 2.55, s0 = a + .42, s1 = b - .42;
  if (s1 - s0 < 2.6 || soil > f + .5) return 0;
  const accent = pick(ACCENT, u[1]), frame = u[2] < .45 ? DARK : u[2] < .75 ? TRIM : accent, back = -.38, side = [.5, .2, .8][Math.floor(u[3] * 3)], door = clamp(s0 + (s1 - s0) * side, s0 + .8, s1 - .8), d0 = door - .7, d1 = door + .7;
  w.rect(a, b, p.low, f, 0, STONE);
  for (const [x, k] of [[a, 1], [s1, -1]]) { w.rect(x, x + .42, f, y1, 0, wall); w.ledge(x, x + .42, f - .3, f + .5, .06, STONE); const s = k > 0 ? s0 : s1; m.quad(w.at(s, f, 0), w.at(s, f, back), w.at(s, y1, back), w.at(s, y1, 0), shade(wall, .8), [e.ux * k, 0, e.uz * k]); }
  m.quad(w.at(s0, f, 0), w.at(s1, f, 0), w.at(s1, f, -1.3), w.at(s0, f, -1.3), PATH, [0, 1, 0]); m.quad(w.at(s0, y1, 0), w.at(s1, y1, 0), w.at(s1, y1, -1.3), w.at(s0, y1, -1.3), shade(TRIM, .6), [0, -1, 0]);
  for (const [x0, x1] of [[s0, d0], [d1, s1]]) {
    if (x1 - x0 < .5) { w.rect(x0, x1, f, y1, back, frame); continue; }
    w.rect(x0, x1, f, f + .55, back + .03, shade(accent, .85)); m.quad(w.at(x0, f + .55, back + .1), w.at(x1, f + .55, back + .1), w.at(x1, f + .55, back), w.at(x0, f + .55, back), frame, [0, 1, 0]);
    const n = Math.max(1, Math.round((x1 - x0) / 1.9));
    for (let i = 0; i < n; i++) { const q = x0 + (x1 - x0) * i / n, t = x0 + (x1 - x0) * (i + 1) / n; w.glass(q, t, f + .55, y1, back, SHOPGLASS); if (i) w.rect(q - .04, q + .04, f + .55, y1, back + .03, frame); }
    w.rect(x0, x1, f + 2.02, f + 2.1, back + .03, frame);
  }
  for (const [x, k] of [[d0, 1], [d1, -1]]) { m.quad(w.at(x, f, back), w.at(x, f, -1.25), w.at(x, y1, -1.25), w.at(x, y1, back), SHOPGLASS, [e.ux * k, 0, e.uz * k]); w.rect(x - .05, x + .05, f, y1, back + .04, frame); }
  w.rect(d0, d1, f, y1, -1.25, frame); w.glass(door - .42, door + .42, f + .25, f + 2.1, -1.23, SHOPGLASS); w.glass(d0 + .06, d1 - .06, f + 2.2, y1 - .05, -1.23, SHOPGLASS, false);
  // the board over the windows, left blank, and a shade over the sidewalk where there is room
  const board = u[4] < .5 ? accent : u[4] < .75 ? shade(wall, .75) : TRIM, y2 = f + 3.02; w.ledge(a, b, y1, y2, .13, board); w.rect(a, b, y1, y2, .22, board, far);
  const d = Math.min(projection(w, w.gap, 1.4), w.gap - .25); if (d < .6 || u[5] < (bold ? .35 : .45)) return y2;
  if (u[5] < .7) { w.ledge(s0, s1, y1 - .12, y1 + .06, d, u[2] < .5 ? DARK : TIMBER); return y2; }
  const A = w.at(s0, y2 - .1, .14), B = w.at(s1, y2 - .1, .14), C = w.at(s1, f + 2.4, d), D = w.at(s0, f + 2.4, d), cloth = pick(ACCENT, u[6]);
  m.quad(A, B, C, D, cloth, [0, 1, 0]); m.quad(A, B, C, D, shade(cloth, .6), [0, -1, 0]); w.rect(s0, s1, f + 2.18, f + 2.4, d, cloth); far.quad(A, B, C, D, cloth, [0, 1, 0]);
  return y2;
}

// ---- larger stores that stand back from the street: low walls between piers, one glazed entrance
function store(c) {
  const { m, bold, r, front, floor, far } = c, brick = r[0] < .4, wall = pick(brick ? BRICK : RENDER, r[1]), foot = brick ? shade(wall, .75) : pick([STONE, BRICK[1], BRICK[3], [.45, .47, .47]], r[2]), accent = pick(ACCENT, r[3]);
  for (const p of c.parts) {
    const { part, walls, top, low } = p, levels = Math.max(1, Math.round(part.h / 3)), par = part.roof.parapet || .6;
    if (part.roof.type === 'flat') flatRoof(c, p, wall, shade(wall, .65)); else cover(c, p, { shape: 'gable', wall });
    for (const w of walls) {
      const facing = w === front, seen = facing || w.L > 8;
      plain(c, p, w, wall); w.rect(-.02, w.L + .02, low, floor + 1, .05, foot);
      if (!seen) continue;
      const n = Math.max(1, Math.round(w.L / 6)), bay = w.L / n, mid0 = facing ? clamp(Math.round(n * .4), 0, n - 1) : -1;
      for (let i = 0; i <= n; i++) { const s = clamp(i * bay - .3, 0, w.L - .6); w.rect(s, s + .6, low, top, .16, brick ? shade(wall, 1.08) : foot); for (const [x, k] of [[s, -1], [s + .6, 1]]) m.quad(w.at(x, low, 0), w.at(x, low, .16), w.at(x, top, .16), w.at(x, top, 0), shade(brick ? wall : foot, .85), [w.e.ux * k, 0, w.e.uz * k]); }
      for (let i = 0; i < n; i++) {
        const s = (i + .5) * bay; if (bay < 3) break;
        if (i === mid0) { w.rect(s - bay * .36, s + bay * .36, floor, floor + 2.7, .07, DARK); for (const [a, b] of [[-.34, -.16], [-.14, 0], [.01, .15], [.17, .34]]) w.glass(s + a * bay, s + b * bay, floor + .1, floor + 2.55, .09, SHOPGLASS); continue; }
        for (let l = 0; l < levels; l++) { const y = floor + l * part.h / levels + (l ? 1 : 1.05), h = l ? 1.4 : 1.5; if (!w.fits(s, y, h) || !l && (i * 7 + Math.floor(r[4] * 5)) % 4 === 0) continue; w.rect(s - bay * .33 - .08, s + bay * .33 + .08, y - .1, y + h + .08, .03, DARK); w.glass(s - bay * .33, s + bay * .33, y, y + h, .055); w.rect(s - .04, s + .04, y, y + h, .075, DARK); }
      }
      w.ledge(0, w.L, top - .15, top + .2, .2, accent); w.rect(0, w.L, top - .15, top + .2, .22, accent, far);
      if (mid0 >= 0 && bay > 3) {
        const s = (mid0 + .5) * bay, d = Math.min(projection(w, w.gap, 2), w.gap - .5); if (d > .6 && w.soil(s) < floor + .5) { w.ledge(s - bay * .45, s + bay * .45, floor + 2.75, floor + 3, d, accent); if (d > 1.2) w.posts([s - bay * .42, s + bay * .42], d - .15, floor + 2.76, .22, brick ? wall : foot); }
        if (bold && part.roof.type === 'flat') { const a = Math.max(0, s - bay), b = Math.min(w.L, s + bay); w.slab(a, b, top + par, top + par + 1.3, .5, wall, shade(wall, .65)); w.slab((a + s) / 2, (b + s) / 2, top + par + 1.46, top + par + 2, .5, wall, shade(wall, .65)); }
      }
    }
  }
}

// ---- warehouses: ribbed metal, wide doors, a band of high windows
function shed(c) {
  const { m, bold, r, front, floor, far } = c, wall = pick([[.70, .72, .72], [.62, .66, .66], [.76, .73, .65], [.47, .54, .58], [.55, .58, .52]], r[0]), lower = r[1] < .5 ? shade(wall, .72) : [.52, .48, .44], trim = shade(wall, .55);
  for (const p of c.parts) {
    const { part, walls, top, low } = p, roofs = cover(c, p, { shape: 'gable', deg: 13, cap: 4.5, wall, trim, over: .35 });
    if (!roofs) flatRoof(c, p, wall, trim);
    for (const w of walls) {
      plain(c, p, w, wall); w.rect(-.02, w.L + .02, low, floor + 1.1, .05, lower);
      if (w.L < 4) continue;
      const n = Math.max(1, Math.round(w.L / 6)), bay = w.L / n, seen = w === front || w.faces;
      if (seen) for (let i = 0; i <= n; i++) { const s = clamp(i * bay - .1, 0, w.L - .2); w.rect(s, s + .2, floor + 1.1, top, .06, shade(wall, .82)); }
      for (let i = 0; i < n; i++) {
        const s = (i + .5) * bay;
        if (w === front && i % 3 === Math.floor(r[2] * 3) % Math.min(3, n) && bay > 4.4) { w.ledge(s - 2, s + 2, floor + 3.6, floor + 3.8, .7, trim); w.rect(s - 1.95, s + 1.95, floor, floor + 3.6, .07, trim); w.rect(s - 1.75, s + 1.75, floor, floor + 3.45, .1, [.80, .80, .77]); w.patch(s - 1.75, s + 1.75, floor, floor + 3.45, [.80, .80, .77]); for (const y of [.86, 1.72, 2.58]) w.rect(s - 1.75, s + 1.75, floor + y - .03, floor + y + .03, .12, [.58, .59, .58]); }
        else if (w.fits(s, floor + 3.8, .9, top - .1)) { w.rect(s - 1.55, s + 1.55, floor + 3.72, floor + 4.78, .03, trim); w.glass(s - 1.45, s + 1.45, floor + 3.8, floor + 4.7, .055); w.rect(s - .03, s + .03, floor + 3.8, floor + 4.7, .075, trim); }
      }
    }
    if (bold && roofs) monitor(c, roofs[0], wall, trim);
  }
}
// the raised strip along a ridge that lets light and air in
function monitor(c, R, wall, trim) {
  if (R.L < 10 || R.W < 9) return;
  const w = Math.min(4, R.W * .28), a = R.L * .14, b = R.L * .86, y0 = R.ridge - w / 2 * R.tan - .2, y1 = R.ridge + .75;
  for (const m of [c.m, c.far]) for (const k of [-1, 1]) {
    const t = R.W / 2 + k * w / 2, out = [R.vx * k, 0, R.vz * k]; m.quad(R.at(a, t, y0), R.at(b, t, y0), R.at(b, t, y1), R.at(a, t, y1), wall, out);
    m.quad(R.at(a - .3, t + k * .3, y1 - .06), R.at(b + .3, t + k * .3, y1 - .06), R.at(b + .3, R.W / 2, y1 + w * .2), R.at(a - .3, R.W / 2, y1 + w * .2), c.plan.parts[0].roof.color, [0, 1, 0]);
    const s = k < 0 ? a : b, e = [R.ux * k, 0, R.uz * k]; m.quad(R.at(s, R.W / 2 - w / 2, y0), R.at(s, R.W / 2 + w / 2, y0), R.at(s, R.W / 2 + w / 2, y1), R.at(s, R.W / 2 - w / 2, y1), wall, e); m.tri(R.at(s, R.W / 2 - w / 2, y1), R.at(s, R.W / 2 + w / 2, y1), R.at(s, R.W / 2, y1 + w * .2), wall, e);
    if (m === c.m) for (let i = 0, n = Math.round((b - a) / 3); i < n; i++) { const s = a + (b - a) * (i + .5) / n, o = t + k * .03; m.quad(R.at(s - .9, o, y1 - .75), R.at(s + .9, o, y1 - .75), R.at(s + .9, o, y1 - .2), R.at(s - .9, o, y1 - .2), GLASS, out); }
  }
}

// ---- barns, machine sheds and garden sheds
function barn(c) {
  const { plan, m, bold, r, front, floor, role } = c, small = role === 'shed' || plan.kind === 'outbuilding', wall = pick(small && role !== 'shed' ? SIDING : BARN, r[0]), pale = wall[0] > .7, trim = pale ? r[1] < .5 ? BARN[0] : [.40, .43, .42] : TRIM;
  const gambrel = bold && !small && r[3] < .65;
  for (const p of c.parts) {
    const { part, walls, top, low } = p, roofs = cover(c, p, { shape: gambrel ? 'gambrel' : 'gable', deg: small ? 26 : 20 + r[4] * 10, cap: small ? 1.6 : 5, wall, trim: small || r[5] < .6 ? trim : shade(wall, .6), over: .4 });
    if (!roofs) flatRoof(c, p, wall, trim);
    for (const w of walls) { plain(c, p, w, wall); if (!small) w.rect(-.02, w.L + .02, low, floor + .45, .04, STONE); if (w.L > 2) for (const s of [0, w.L - .16]) w.rect(s, s + .16, floor + .3, top, .03, trim); }
    const R = roofs?.[0];
    // the big door stands in the gable end nearest the road, or in the front where there is no gable
    let w = front && walls.includes(front) ? front : walls.reduce((a, b) => b.L > a.L ? b : a), gable = false;
    if (R && !small) { const ends = walls.filter(q => q.L > 4 && Math.abs(q.e.ox * R.ux + q.e.oz * R.uz) > .95).sort((a, b) => a.gap - b.gap); if (ends[0]) { w = ends[0]; gable = Math.abs(w.L - R.W) < 1.5; } }
    if (w.L < 1.8 || part.h < 2) continue;
    const H = Math.min(small ? 1.95 : 3.6, part.h - .35), D = small ? .6 : Math.min(2.2, w.L * .28), s = w.L / 2, f = floor;
    const leaf = (a, b, y0, y1) => {
      const colour = small ? shade(wall, .75) : bold ? wall : shade(wall, .8), o = small ? .05 : .1, t = small ? .08 : .15;
      if (small) w.rect(a, b, y0, y1, o, colour); else w.ledge(a, b, y0, y1, o, colour); for (const y of [y0, y1 - t]) w.rect(a, b, y, y + t, o + .02, trim); for (const x of [a, b - t]) w.rect(x, x + t, y0, y1, o + .02, trim);
      if (bold && !small) for (const [x0, x1] of [[a, b], [b, a]]) { const k = .11 * Math.sign(x1 - x0); m.quad(w.at(x0, y0 + .22, o + .03), w.at(x0 + k * 1.4, y0 + t, o + .03), w.at(x1, y1 - .22, o + .03), w.at(x1 - k * 1.4, y1 - t, o + .03), trim, [w.e.ox, 0, w.e.oz]); }
    };
    leaf(s - D, s, f, f + H); leaf(s, s + D, f, f + H); w.patch(s - D, s + D, f, f + H, bold && !small ? trim : shade(wall, .75));
    if (!small) w.ledge(s - D - .5, s + D + .5, f + H + .02, f + H + .16, .16, shade(trim, .8));
    if (gable && R.ridge - top > 2) leaf(s - .75, s + .75, top + .35, top + 1.65);          // hay door
    if (!small) for (const q of walls) if (q !== w && q.L > 6) for (const s of q.even(1, q.L - 1, 4.6, .9)) if (q.fits(s, f + 1.4, .8, top - .3)) q.flush(s, f + 1.4, .9, .8, 'cross', trim);
    if (bold && R && !small && R.L > 9) {
      if (r[6] < .5 && R.W > 6) {              // cupola
        const q = R.at(R.L / 2, R.W / 2, 0), a = Math.atan2(R.uz, R.ux) * 180 / Math.PI, y = R.ridge, C = { c: [q[0], q[2]], a, color: trim };
        for (const g of [m, c.far]) { box(g, { ...C, L: 1.3, W: 1.3, y0: y - .5, y1: y + .95 }, 0); const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => R.at(R.L / 2 + i * .85, R.W / 2 + j * .85, y + .95)), tip = R.at(R.L / 2, R.W / 2, y + 1.75); for (let i = 0; i < 4; i++) g.tri(k[i], k[(i + 1) % 4], tip, part.roof.color, [(k[i][0] + k[(i + 1) % 4][0]) / 2 - tip[0], .5, (k[i][2] + k[(i + 1) % 4][2]) / 2 - tip[2]]); }
      } else if (!gambrel) monitor(c, R, wall, trim);
    }
  }
}
