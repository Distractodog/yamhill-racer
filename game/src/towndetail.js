// What a planned town building (townbuild.js) shows up close: window frames, shop fronts, porches, doors, chimneys.
// Looks only. The roof physics (roofs.js) keeps the plan's walls and roof; nothing here is solid. Everything is
// written into the block's one mesh by the tile worker, so it costs triangles (about 150 a house) and no draw calls.
import { hash } from './townbuild.js';
import { box, edges, shade } from './campusmodel.js';

const SIDING = [[.90, .89, .85], [.86, .80, .66], [.66, .72, .62], [.55, .64, .72], [.74, .66, .54], [.80, .74, .66], [.60, .34, .28], [.72, .73, .72], [.84, .76, .56], [.48, .55, .52]];
const SHOPS = [[.60, .31, .25], [.68, .40, .30], [.52, .28, .24], [.84, .79, .69], [.72, .66, .56], [.56, .60, .60], [.80, .72, .58], [.46, .36, .32]];
const ACCENT = [[.18, .36, .30], [.55, .20, .18], [.18, .28, .45], [.72, .52, .20], [.24, .24, .27], [.42, .24, .36]];
const TRIM = [.94, .93, .89], DARK = [.16, .17, .19], GLASS = [.27, .33, .40], SHOPGLASS = [.33, .42, .48], STONE = [.56, .55, .52], WOOD = [.45, .33, .23], PATH = [.66, .65, .62];
const DOORS = [[.42, .16, .14], [.17, .27, .38], [.26, .20, .15], [.20, .34, .27], [.90, .88, .82]];
const pick = (list, r) => list[Math.floor(r * list.length)];

// How far a wall is from the edge of the nearest road (sidewalks count as road), and whether that is a town's main road
export function streetGrid(roads) {
  const cells = new Map(), G = 40;
  for (const r of roads || []) {
    if (r.kind === 'trail') continue;
    const main = /^(trunk|primary|secondary|tertiary)$/.test(r.osm || ''), sw = Math.max(r.sw?.[0] || 0, r.sw?.[1] || 0);
    for (let i = 0; i < r.n; i += 3) {
      const key = Math.floor(r.x[i] / G) + ',' + Math.floor(r.z[i] / G);
      let l = cells.get(key); if (!l) cells.set(key, l = []);
      l.push(r.x[i], r.z[i], r.hw + sw, main && sw ? 1 : 0);
    }
  }
  return (x, z) => {
    let gap = 60, main = false; const a = Math.floor(x / G), b = Math.floor(z / G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = cells.get((a + i) + ',' + (b + j)); if (!l) continue;
      for (let k = 0; k < l.length; k += 4) { const d = Math.hypot(l[k] - x, l[k + 1] - z) - l[k + 2]; if (d < gap) { gap = d; main = l[k + 3] === 1; } }
    }
    return { gap, main };
  };
}

// The plan with its colours and style: the near and the far mesh are both drawn from it.
export function dressPlan(plan, street) {
  const pts = plan.parts[0].pts, rnd = hash(pts[0][0] + 3.3, pts[0][1] - 7.7), kind = plan.kind, E = edges(pts);
  const mid = e => street((e.p[0] + e.q[0]) / 2, (e.p[1] + e.q[1]) / 2), door = plan.parts[0].doors[0]?.edge ?? 0, ahead = mid(E[door % E.length]);
  const flat = plan.parts[0].roof.type === 'flat', shop = kind === 'commercial' || (flat && ahead.main && ahead.gap < 6 && kind !== 'school' && kind !== 'outbuilding');
  const look = { kind, shop, gap: ahead.gap, r: Array.from({ length: 10 }, rnd), rnd, street: mid };
  const wall = shop ? pick(SHOPS, look.r[0]) : kind === 'house' || kind === 'apartment' || kind === 'outbuilding' ? pick(SIDING, look.r[0]) : plan.parts[0].wall;
  look.accent = pick(ACCENT, look.r[1]);
  const parts = plan.parts.map((p, i) => ({ ...p, wall, porch: null, awnings: [], plan: p, first: i === 0, garage: p.doors[0]?.w === 2.6,
    roof: p.roof.type === 'flat' ? p.roof : { ...p.roof, over: 0.3, under: TRIM } }));
  return { look, parts };
}

// One wall as a drawing board: s metres along it, y up, off = in front of it
export class Wall {
  constructor(m, e, floor, top, ground) { Object.assign(this, { m, e, floor, top, ground, L: e.L }); }
  at(s, y, off) { const e = this.e; return [e.p[0] + e.ux * s + e.ox * off, y, e.p[1] + e.uz * s + e.oz * off]; }
  soil(s, off = 1.2) { const p = this.at(s, 0, off); return this.ground(p[0], p[2]); }
  rect(s0, s1, y0, y1, off, colour, mesh = this.m) { mesh.quad(this.at(s0, y0, off), this.at(s1, y0, off), this.at(s1, y1, off), this.at(s0, y1, off), colour, [this.e.ox, 0, this.e.oz]); }
  // a slab standing out of the wall: front, top or underside, and ends
  ledge(s0, s1, y0, y1, d, colour, ends = true) {
    const { m, e } = this; this.rect(s0, s1, y0, y1, d, colour);
    m.quad(this.at(s0, y1, 0), this.at(s1, y1, 0), this.at(s1, y1, d), this.at(s0, y1, d), shade(colour, 1.04), [0, 1, 0]);
    m.quad(this.at(s0, y0, 0), this.at(s1, y0, 0), this.at(s1, y0, d), this.at(s0, y0, d), shade(colour, .6), [0, -1, 0]);
    if (ends) for (const [s, k] of [[s0, -1], [s1, 1]]) m.quad(this.at(s, y0, 0), this.at(s, y0, d), this.at(s, y1, d), this.at(s, y1, 0), shade(colour, .9), [e.ux * k, 0, e.uz * k]);
  }
  opening(s0, s1, y0, y1, off, colour) {
    this.rect(s0, s1, y0, y1, off, colour);
    const far = this.m.distant;
    if (!far) return;
    // One opaque patch, no stacked trim. Allow for depth precision at the outer town range.
    far.glow = this.m.glow;
    this.rect(s0, s1, y0, y1, .22, colour, far);
    far.glow = -1;
  }
  pane(s, y, w, h, off, colour) {
    this.m.pane(this.at(s, y, off));
    this.opening(s - w / 2, s + w / 2, y, y + h, off, colour);
    this.m.glow = -1;
  }
  window(s, y, w, h, { frame = TRIM, bar = true, shutters = null, sill = false } = {}) {
    if (y + h > this.top - .25 || y < this.soil(s) + .3) return;
    this.rect(s - w / 2 - .1, s + w / 2 + .1, y - .1, y + h + .1, .04, frame);
    this.pane(s, y, w, h, .07, GLASS);
    if (bar) this.rect(s - w / 2, s + w / 2, y + h * .5 - .03, y + h * .5 + .03, .09, frame);
    if (sill) this.rect(s - w / 2 - .18, s + w / 2 + .18, y - .24, y - .1, .08, frame);
    if (shutters) for (const k of [-1, 1]) { const c = s + k * (w / 2 + .3); this.rect(c - .17, c + .17, y - .05, y + h + .05, .05, shutters); }
  }
  // evenly spaced middles, `every` metres apart, `margin` clear at both ends
  places(every, margin, w) { const n = Math.floor((this.L - 2 * margin - w) / every) + 1, out = []; for (let i = 0; i < n; i++) out.push(this.L / 2 + (i - (n - 1) / 2) * every); return out; }
  door(s, w, h, colour, { frame = TRIM, glass = false, leaves = 1 } = {}) {
    const f = this.floor; this.rect(s - w / 2 - .12, s + w / 2 + .12, f, f + h + .12, .05, frame); this.opening(s - w / 2, s + w / 2, f, f + h, .08, colour);
    if (glass) {
      this.m.pane(this.at(s, f + h * .55, .1));
      this.rect(s - w * .3, s + w * .3, f + h * .55, f + h * .88, .1, GLASS);
      this.m.glow = -1;
    }
    if (leaves === 2) this.rect(s - .02, s + .02, f, f + h, .1, frame);
  }
  // a roof slab on posts in front of a door; d: how far out
  canopy(s0, s1, y, d, colour, posts, slope = .25) {
    const { m, e } = this, a = this.at(s0, y + slope, 0), b = this.at(s1, y + slope, 0), c = this.at(s1, y, d), g = this.at(s0, y, d);
    m.quad(a, b, c, g, colour, [0, 1, 0]); m.quad(a, b, c, g, shade(colour, .55), [0, -1, 0]); this.rect(s0, s1, y - .16, y, d, TRIM);
    for (let i = 0; i < posts; i++) { const s = s0 + .12 + (s1 - s0 - .24) * (posts > 1 ? i / (posts - 1) : .5), p = this.at(s, 0, d - .1);
      box(m, { c: [p[0], p[2]], L: .13, W: .13, a: Math.atan2(e.uz, e.ux) * 180 / Math.PI, y0: this.ground(p[0], p[2]) - .3, y1: y - .05, color: TRIM }, 0); }
  }
}

// The street grid samples the wall midpoint and every third road point. A
// porch end can be much closer on a bend. Stay within the baked setback
// unless even the nearest wall end plus a full sample interval is clear.
export function projection(w, gap, depth) {
  return w && gap > w.L / 2 + 4.5 + depth ? depth : Math.min(.95, depth);
}

function shopFront(w, look, wide, rnd) {
  const f = w.floor, from = (w.L - wide) / 2 + .15, to = from + wide - .3, n = Math.max(1, Math.round((to - from) / 4)), bay = (to - from) / n;
  if (to - from < 2.4 || w.soil(w.L / 2) > f + .5) return;
  const band = pick(ACCENT, rnd()), head = Math.min(3.25, w.top - w.floor - .1), entry = Math.floor(n / 2), frame = rnd() < .5 ? TRIM : DARK;
  w.rect(from, to, w.soil(w.L / 2, .3) - .3, f + .5, .05, shade(band, .7)); w.rect(from, to, f + .5, 2.45 + f, .05, frame); w.ledge(from, to, f + 2.5, f + head, .14, band);
  for (let i = 0; i < n; i++) {
    const s = from + bay * (i + .5);
    if (i === entry) { w.pane(s, f + .05, 1.3, 2.3, .1, SHOPGLASS); w.rect(s - .03, s + .03, f + .05, f + 2.35, .12, frame); if (bay > 3) for (const k of [-1, 1]) w.pane(s + k * (bay / 4 + .4), f + .6, bay / 2 - 1.05, 1.75, .08, SHOPGLASS); }
    else for (const k of [-1, 1]) w.pane(s + k * bay / 4, f + .6, bay / 2 - .2, 1.75, .08, SHOPGLASS);
  }
  const d = Math.min(projection(w, look.gap, 1.3), look.gap - .25); if (d < .6 || rnd() < .3) return;
  // awning in two colours
  const strips = Math.min(14, Math.max(3, Math.round((to - from) / 1.1))), step = (to - from) / strips, other = rnd() < .6 ? TRIM : shade(band, 1.25);
  for (let i = 0; i < strips; i++) { const c = i % 2 ? other : band, a = w.at(from + i * step, f + 2.85, .15), b = w.at(from + (i + 1) * step, f + 2.85, .15), p = w.at(from + (i + 1) * step, f + 2.35, d), q = w.at(from + i * step, f + 2.35, d);
    w.m.quad(a, b, p, q, c, [0, 1, 0]); w.rect(from + i * step, from + (i + 1) * step, f + 2.13, f + 2.35, d, c); }
  w.m.quad(w.at(from, f + 2.84, .15), w.at(to, f + 2.84, .15), w.at(to, f + 2.34, d), w.at(from, f + 2.34, d), shade(band, .5), [0, -1, 0]);
}

// Called by campusmodel.js after a part's walls and roof
export function dressPart(m, part, pts, floor, top, ground, look) {
  const { kind, shop, r, rnd } = look, E = edges(pts), walls = E.map(e => new Wall(m, e, floor, top, ground)), doorPlan = part.plan.doors[0];
  const front = part.first ? walls[(doorPlan?.edge ?? 0) % E.length] : null, levels = Math.max(1, Math.round(part.h / 3)), sh = part.h / levels;
  if (part.garage) {
    const w = walls[1 % walls.length], s = w.L / 2, f = floor;
    if (w.L > 3) { w.rect(s - 1.45, s + 1.45, f, f + 2.35, .04, TRIM); w.opening(s - 1.3, s + 1.3, f, f + 2.2, .07, [.86, .85, .81]); for (const y of [.55, 1.1, 1.65]) w.rect(s - 1.3, s + 1.3, f + y - .025, f + y + .025, .09, [.62, .61, .58]); }
    return;
  }
  // foundation, where the wall meets the ground
  if (kind !== 'outbuilding' && !shop) for (const w of walls) w.rect(-.03, w.L + .03, Math.min(w.soil(0, .1), w.soil(w.L, .1), floor) - .4, floor + .3, .03, STONE);
  if (shop) {
    const flat = part.roof.type === 'flat', big = front && front.L > 32;
    if (flat) for (const w of walls) if (w === front || w.L > 5) w.rect(0, w.L, top + (part.roof.parapet || 0) - .28, top + (part.roof.parapet || 0) + .02, .06, shade(part.wall, .72));
    for (const w of walls) {
      const face = w === front, { gap, main } = face ? { gap: look.gap, main: true } : look.street(w.e);
      if (face) shopFront(w, look, big ? 16 : w.L, rnd);
      else if (main && gap < 5 && w.L > 6) shopFront(w, { ...look, gap }, Math.min(w.L, 9), rnd);
      if (face && flat) w.ledge(0, w.L, top + (part.roof.parapet || 0) - .05, top + (part.roof.parapet || 0) + .2, .3, shade(part.wall, 1.12));
      if (levels > 1 && w.L > 3) for (let l = 1; l < levels; l++) for (const s of w.places(face ? 2.3 : 3.4, .7, 1)) w.window(s, floor + l * sh + .85, 1, 1.6, { frame: r[2] < .6 ? TRIM : shade(part.wall, 1.3), sill: face, bar: face });
      if (big && face) for (const s of w.places(6, 1, .5)) if (Math.abs(s - w.L / 2) > 9) w.rect(s - .3, s + .3, floor - .5, top, .08, shade(part.wall, .85));
    }
    return;
  }
  const doorAt = front && front.L > 1.6 ? Math.max(.8, Math.min(front.L - .8, front.L * (kind === 'house' ? .3 + r[3] * .4 : .5))) : null;
  const clear = (w, s, half) => w !== front || doorAt === null || Math.abs(s - doorAt) > half;
  if (kind === 'warehouse') {
    for (const w of walls) {
      if (w === front) { const n = Math.max(1, Math.min(4, Math.floor(w.L / 12)));
        for (let i = 0; i < n; i++) { const s = w.L * (i + .5) / n; if (w.L < 5) continue; w.rect(s - 1.95, s + 1.95, floor, floor + 3.75, .04, shade(part.wall, .6)); w.opening(s - 1.75, s + 1.75, floor, floor + 3.55, .07, [.80, .80, .78]); for (const y of [.9, 1.8, 2.7]) w.rect(s - 1.75, s + 1.75, floor + y - .04, floor + y + .04, .09, [.55, .56, .57]); }
      } else for (const s of w.places(6, 1.5, 2.4)) w.window(s, floor + 3.9, 2.4, .8, { frame: shade(part.wall, .7), bar: false });
      w.rect(0, w.L, top - .35, top - .02, .05, look.accent);
    }
    return;
  }
  if (kind === 'church') {
    for (const w of walls) {
      if (w === front) continue;
      for (const s of w.places(3, 1.2, 1)) { const y = floor + 2; if (y < w.soil(s) + .3) continue; w.rect(s - .62, s + .62, y - .12, y + 2.8, .04, TRIM); m.pane(w.at(s, y, .07)); w.opening(s - .5, s + .5, y, y + 2.7, .07, [.34, .36, .52]);
        m.tri(w.at(s - .5, y + 2.7, .07), w.at(s + .5, y + 2.7, .07), w.at(s, y + 3.5, .07), [.34, .36, .52], [w.e.ox, 0, w.e.oz]); m.glow = -1; }
    }
    if (doorAt !== null) { front.door(doorAt, 1.9, 2.5, WOOD, { leaves: 2 }); m.tri(front.at(doorAt - .95, floor + 2.62, .06), front.at(doorAt + .95, floor + 2.62, .06), front.at(doorAt, floor + 3.6, .06), TRIM, [front.e.ox, 0, front.e.oz]); }
    for (const b of part.boxes || []) { const y = floor + b.y1, [x, z] = b.c, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * .95, y, z + j * .95]);     // spire
      for (let i = 0; i < 4; i++) { const c = q[i], d = q[(i + 1) % 4]; m.tri(c, d, [x, y + 4.5, z], shade(part.roof.color, 1.1), [(c[0] + d[0]) / 2 - x, .3, (c[2] + d[2]) / 2 - z]); } }
    return;
  }
  if (kind === 'outbuilding') {
    const w = walls.reduce((a, b) => b.L > a.L ? b : a);
    if (w.L > 2.2 && part.h > 2) { w.rect(w.L / 2 - .75, w.L / 2 + .75, floor - .1, floor + 2.02, .04, TRIM); w.opening(w.L / 2 - .65, w.L / 2 + .65, floor - .1, floor + 1.92, .07, shade(part.wall, .72)); w.rect(w.L / 2 - .03, w.L / 2 + .03, floor - .1, floor + 1.92, .09, TRIM); }
    return;
  }
  // houses, apartments and schools: rows of framed windows
  const school = kind === 'school', w0 = school ? 2.1 : kind === 'apartment' ? 1.3 : [1, 1.25, 1.5][Math.floor(r[4] * 3)], h0 = school ? 1.7 : kind === 'apartment' ? 1.3 : [1.45, 1.3, 1.15][Math.floor(r[4] * 3)];
  const every = school ? 2.9 : kind === 'apartment' ? 3.1 : 2.7 + r[5] * .7, shutters = kind === 'house' && r[6] < .35 && w0 < 1.4 ? look.accent : null;
  const rows = part.plan.win?.rows || 1, step = part.plan.win?.sh || part.h, sill = kind === 'apartment';
  const deep = Math.min(projection(front, look.gap, kind === 'house' ? 1.9 : 1.6), look.gap - .5);
  const balcony = kind === 'apartment' && r[7] < .6 && look.gap > 1.6 ? Math.min(1.1, deep) : 0;
  for (const w of walls) for (let l = 0; l < rows; l++) {
    const y = floor + l * step + .95;
    w.places(every, .8, w0).forEach((s, i) => {
      if (l === 0 && !clear(w, s, w0 / 2 + 1)) return;
      if (balcony && l > 0 && w === front && i % 2 === 0) {
        const f = floor + l * step; w.rect(s - .95, s + .95, f + .05, f + 2.15, .04, TRIM); w.pane(s, f + .1, 1.7, 2, .07, GLASS);
        w.ledge(s - 1.3, s + 1.3, f - .14, f + .02, balcony, PATH); w.rect(s - 1.3, s + 1.3, f + .85, f + .97, balcony - .02, DARK); w.rect(s - 1.3, s + 1.3, f + .2, f + .7, balcony - .03, look.accent);
      } else w.window(s, y, w0, h0, { shutters, sill, bar: !school });
      if (school) w.rect(s - .03, s + .03, y, y + h0, .09, TRIM);
    });
    if (l > 0 && kind !== 'house') w.rect(0, w.L, floor + l * step - .12, floor + l * step + .08, .05, shade(part.wall, 1.15));
  }
  if (doorAt === null) return;
  const s = doorAt, soil = front.soil(s, .8);
  if (soil > floor + 1.2) return;
  front.door(s, kind === 'house' ? 1 : 1.9, 2.1, pick(DOORS, r[8]), kind === 'house' ? { glass: true } : { leaves: 2 });
  if (deep > .9) {
    const porch = kind !== 'house' || r[9] < .6, full = kind === 'house' && r[9] < .25 && front.L < 16, half = kind === 'house' ? 1.4 : 2.4;
    const s0 = full ? .1 : Math.max(.05, s - half), s1 = full ? front.L - .1 : Math.min(front.L - .05, s + half);
    if (soil < floor + .1) front.ledge(porch ? s0 : s - .8, porch ? s1 : s + .8, Math.min(soil, floor) - .3, floor + .04, porch ? deep : .9, PATH);
    if (porch) front.canopy(s0, s1, floor + 2.45, deep, part.roof.type === 'flat' ? shade(TRIM, .8) : part.roof.color, full && s1 - s0 > 7 ? 4 : 2, Math.min(.45, part.h - 2.6));
  }
  // chimney near one end of the ridge
  if (kind === 'house' && part.roof.type !== 'flat' && r[2] < .5) {
    const long = E[0].L >= E[1].L ? E[0] : E[1], cx = pts.reduce((n, p) => n + p[0], 0) / pts.length, cz = pts.reduce((n, p) => n + p[1], 0) / pts.length, W = Math.min(E[0].L, E[1].L), k = Math.max(0, long.L - W) / 2 * .8;
    box(m, { c: [cx + long.ux * k - long.uz * .5, cz + long.uz * k + long.ux * .5], L: .8, W: .6, a: Math.atan2(long.uz, long.ux) * 180 / Math.PI, y0: part.h, y1: part.h + W / 2 * Math.tan(part.roof.pitch * Math.PI / 180) + .7, color: r[1] < .5 ? [.50, .30, .25] : STONE }, floor);
  }
}
