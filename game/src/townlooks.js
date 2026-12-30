// How the planned town buildings (townbuild.js) look: homes, main street shops, stores, warehouses and barns (churches:
// towndetail.js). Drawing only: the walls stand on the plan's outline, and the roofs and raised shop fronts come from
// townroofs.js, which roofs.js makes solid. Every choice comes from the footprint, so a building looks the same on
// every visit and for every player. Each building is written into a near mesh and a far one (m.distant).
import { ShapeUtils, Vector2 } from '../vendor/three/three.module.js';
import { hash } from './townbuild.js';
import { box, shade } from './campusmodel.js';
import { projection, Wall } from './towndetail.js';
import { COPING, planRoofs } from './townroofs.js';
import { drawFronts, houseSign } from './townfronts.js';
import { rgb } from './storefronts.js';
import { as, faced, kinds } from './look/wallkinds.js';
import { HOUSE_STYLE, REAL } from './look/look.js';
import { frontGarden } from './look/yards.js';
import { houseStyle, loft } from './look/houses.js';
import { town } from './look/townhook.js';        // town.kit: finer parts for the blocks round the camera, in one worker of the detailed look only

// colours are sRGB
const SIDING = [[.88, .86, .80], [.80, .76, .67], [.61, .67, .57], [.50, .58, .64], [.69, .70, .69], [.64, .58, .50], [.85, .79, .64], [.37, .45, .40], [.55, .42, .32], [.68, .74, .76], [.45, .48, .51], [.60, .37, .32]];
const BRICK = [[.72, .44, .35], [.77, .52, .41], [.70, .46, .38], [.72, .58, .47], [.82, .71, .56], [.75, .47, .39], [.68, .53, .46]];     // light enough for the shaded side of a street
const RENDER = [[.82, .78, .69], [.84, .75, .59], [.69, .76, .74], [.80, .71, .57], [.88, .86, .80]];
const BARN = [[.60, .31, .26], [.84, .83, .78], [.58, .55, .50], [.56, .46, .36], [.65, .38, .30], [.66, .68, .66]];
const SHINGLE = [[.30, .31, .32], [.42, .34, .28], [.50, .47, .43], [.38, .42, .36], [.34, .38, .43], [.52, .35, .28], [.56, .56, .55]];
const ASPHALT = kinds([[.32, .33, .34], [.40, .38, .35], [.42, .41, .39], [.36, .39, .36], [.32, .35, .38], [.44, .36, .31], [.48, .48, .46]], 6);
const FLATROOF = [[.50, .50, .48], [.42, .42, .41], [.60, .59, .56]];
const ACCENT = [[.18, .32, .27], [.42, .18, .16], [.19, .27, .38], [.24, .24, .26], [.45, .36, .24], [.33, .38, .33]];
const DOORS = [[.42, .16, .14], [.17, .27, .38], [.28, .20, .14], [.20, .34, .27], [.24, .25, .27], [.62, .47, .24]];
const TRIM = [.92, .91, .87], DARK = [.17, .18, .19], GLASS = [.27, .33, .40], SHOPGLASS = [.32, .40, .45], STONE = [.55, .54, .51], CAPSTONE = [.72, .69, .62], PATH = [.66, .65, .62], TIMBER = [.42, .31, .22];
for (const [list, s] of [[SIDING, 1], [BRICK, 13], [RENDER, 14], [BARN, 9], [SHINGLE, 6], [FLATROOF, 7], [ACCENT, 10], [DOORS, 10], [TRIM, 10], [DARK, 10], [GLASS, 8], [SHOPGLASS, 8], [STONE, 11], [CAPSTONE, 11], [PATH, 11], [TIMBER, 9]]) kinds(list, s);
for (const i of [2, 5]) BARN[i].s = 5;           // the grey barns are ribbed metal
const pick = (list, r) => list[Math.floor(r * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The plan in the look's roof colours. aerialpaint.js paints roofs from the same plan, so the air picture agrees.
export function recolour(plan) {
  const p0 = plan.parts[0].pts[0], r = hash(p0[0] - 5.1, p0[1] + 2.9), colour = plan.store?.roof ? rgb(plan.store.roof) : pick(plan.kind === 'commercial' || plan.kind === 'school' ? FLATROOF : REAL && plan.kind === 'house' && !plan.store ? ASPHALT : SHINGLE, r());
  return { ...plan, parts: plan.parts.map(p => ({ ...p, roof: { ...p.roof, color: colour } })) };
}

// ---- roofs
function flatCap(m, pts, y, colour) {
  for (const t of ShapeUtils.triangulateShape(pts.map(p => new Vector2(p[0], p[1])), [])) m.tri(...t.map(i => [pts[i][0], y, pts[i][1]]), colour, [0, 1, 0]);
}

// One pitched roof with eaves, trim boards on its edges and walls under its gables
function pitched(m, far, R, { colour, wall, trim }) {
  if (town.kit) return town.kit.pitched(m, R, { colour, wall, trim });
  const { L, W, at, top, low, over, ridge } = R, cross = [R.ux, 0, R.uz], back = [-R.ux, 0, -R.uz], up = [0, 1, 0], under = shade(trim, .8);
  const slope = (a, b, c, d) => { if (d) { m.quad(a, b, c, d, colour, up); far.quad(a, b, c, d, colour, up); m.quad(a, b, c, d, under, [0, -1, 0]); } else { m.tri(a, b, c, colour, up); far.tri(a, b, c, colour, up); m.tri(a, b, c, under, [0, -1, 0]); } };
  const board = (a, b, want) => m.quad(a, b, [b[0], b[1] - .2, b[2]], [a[0], a[1] - .2, a[2]], trim, want);
  for (const side of [0, 1]) {
    const T = t => side ? W - t : t;
    if (R.shape === 'hip') {
      slope(...R.faces[side * 2]); slope(...R.faces[side * 2 + 1]);
      board(at(side ? L + over : -over, -over, low), at(side ? L + over : -over, W + over, low), side ? cross : back);
    } else {
      slope(...R.faces[side]);
      for (const [s, want] of [[-over, back], [L + over, cross]]) board(at(s, T(-over), low), at(s, T(W / 2), ridge), want);
      for (const [s, want] of [[0, back], [L, cross]]) for (const g of [m, far]) g.tri(at(s, T(0), top), at(s, T(W / 2), top), at(s, T(W / 2), ridge), wall, want);      // the wall under the gable
    }
    board(at(-over, T(-over), low), at(L + over, T(-over), low), [side ? R.vx : -R.vx, 0, side ? R.vz : -R.vz]);
  }
}

// ---- walls with real openings
export class Front extends Wall {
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
    if (kind === 'craft') { this.rect(s0, s1, y1 - .46, y1 - .40, off, colour); return; }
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
  slab(s0, s1, y0, y1, colour, cap) {        // the front carried up above the roof, with its own back and top
    const { e } = this, back = .3; this.rect(s0, s1, y0, y1, 0, colour); this.rect(s0, s1, y0, y1, 0, colour, this.m.distant);
    for (const m of [this.m, this.m.distant]) m.quad(this.at(s0, y0, -back), this.at(s1, y0, -back), this.at(s1, y1, -back), this.at(s0, y1, -back), shade(colour, .9), [-e.ox, 0, -e.oz]);
    for (const [s, k] of [[s0, -1], [s1, 1]]) this.m.quad(this.at(s, y0, 0), this.at(s, y0, -back), this.at(s, y1, -back), this.at(s, y1, 0), colour, [e.ux * k, 0, e.uz * k]);
    this.coping(s0 - .06, s1 + .06, y1, back + .08, cap);
  }
  coping(s0, s1, y, back, colour, d = .12) {     // capping stone on a wall
    const { e, m } = this, top = y + COPING;
    for (const g of [m, m.distant]) g.quad(this.at(s0, top, d), this.at(s1, top, d), this.at(s1, top, -back), this.at(s0, top, -back), shade(colour, 1.04), [0, 1, 0]);
    this.rect(s0, s1, y, top, d, colour); this.rect(s0, s1, y, top, d, colour, m.distant);
    m.quad(this.at(s0, y, 0), this.at(s1, y, 0), this.at(s1, y, d), this.at(s0, y, d), shade(colour, .6), [0, -1, 0]);
    m.quad(this.at(s0, y, -back), this.at(s1, y, -back), this.at(s1, top, -back), this.at(s0, top, -back), colour, [-e.ox, 0, -e.oz]);
  }
  // a small gabled roof on two posts over the door
  hood(s0, s1, y, d, rise, colour, gable) {
    const { m, e } = this, c = (s0 + s1) / 2, p = (s, y, o) => this.at(s, y, o), a = s0 - .15, b = s1 + .15, D = d + .15;
    for (const [s, k] of [[a, -1], [b, 1]]) { m.quad(p(s, y, 0), p(s, y, D), p(c, y + rise, D), p(c, y + rise, 0), colour, [0, 1, 0]); m.quad(p(s, y, 0), p(s, y, D), p(c, y + rise, D), p(c, y + rise, 0), shade(TRIM, .75), [0, -1, 0]);
      m.quad(p(s, y, D), p(c, y + rise, D), p(c, y + rise - .16, D), p(s, y - .16, D), TRIM, [e.ox, 0, e.oz]); }
    m.tri(p(s0, y, d), p(s1, y, d), p(c, y + rise * .93, d), gable, [e.ox, 0, e.oz]); this.rect(s0, s1, y - .2, y, d, TRIM);
    this.posts([s0 + .08, s1 - .08], d - .1, y - .15);
  }
  posts(list, d, y, size = .16, colour = TRIM) {
    for (const s of list) { const p = this.at(s, 0, d); box(this.m, { c: [p[0], p[2]], L: size, W: size, a: Math.atan2(this.e.uz, this.e.ux) * 180 / Math.PI, y0: Math.min(this.ground(p[0], p[2]), this.floor) - .3, y1: y, color: colour }, 0); }
  }
}

// ---- a building
// role: undefined in town, or home / barn / shed on a farm. bare: without the chimneys and porches,
// which are not solid (tools/town_roof_fit_test.mjs compares the rest with the roof physics).
export function drawTown(plan, m, floor, ground, street, role, bare = false) {
  const shape = planRoofs(plan, floor, street, role), { r } = shape, far = m.distant; let front;
  const parts = shape.parts.map(p => {
    let low = Infinity; for (const [x, z] of p.part.pts) low = Math.min(low, ground(x, z));
    const walls = p.walls.map(e => {
      const w = Object.assign(new Front(m, e, floor, p.top, ground), { gap: e.gap, faces: e.faces, units: e.units, road: e.road, shops: e.shops, show: e.show, corner: e.corner, sideShop: e.sideShop });
      if (e === shape.front) front = w; return w;
    });
    return { ...p, walls, low: Math.min(low, floor) - 1.5 };
  });
  const c = { plan, m, far, floor, fine: !!town.kit, r, parts, front, role, small: shape.small, bare, street, metalRoof: shape.sort === 'shed' || shape.sort === 'barn' && !shape.small && r[5] < .75 };
  return { barn, shed, store, shops, homes, fronts }[shape.sort](c);
}

// A building with a record of its own (storefronts.js); returns the names for the sign blocks
function fronts(c) {
  const wall = faced(rgb(c.plan.store.sideWall || c.plan.store.wall));
  for (const p of c.parts) flatRoof(c, p, wall, shade(wall, .75), ...p.walls.filter(w => w.units));
  return drawFronts(c);
}

// Walls of one colour from the ground to the roof, near and far
function plain(c, p, w, colour, top = p.top) { w.rect(0, w.L, p.low, top, 0, colour); w.rect(0, w.L, p.low, top, 0, colour, c.far); }

// The slopes over a part; false for a flat roof. A planned flat roof keeps its cap under them.
function cover(c, p, { wall, trim = TRIM }) {
  if (!p.roofs) return false;
  const colour = as(p.part.roof.color, c.metalRoof ? 5 : 6);
  if (p.part.roof.type === 'flat') { flatCap(c.m, p.part.pts, p.top, colour); flatCap(c.far, p.part.pts, p.top, colour); }
  for (const R of p.roofs) pitched(c.m, c.far, R, { colour, wall, trim });
  return true;
}

// A flat roof inside its raised walls. `skip`: walls whose edge is drawn by the caller.
function flatRoof(c, p, wall, coping, ...skip) {
  const R = p.part.roof, h = p.parapet, felt = as(R.color, 7); flatCap(c.m, p.part.pts, p.top, felt); flatCap(c.far, p.part.pts, p.top, felt);
  for (const w of p.walls) {
    if (skip.includes(w)) continue;
    const { e } = w, y = p.top, q = [w.at(0, y, -.02), w.at(w.L, y, -.02), w.at(w.L, y + h, -.02), w.at(0, y + h, -.02)];
    for (const m of [c.m, c.far]) m.quad(...q, shade(wall, .9), [-e.ox, 0, -e.oz]);
    w.rect(0, w.L, y, y + h, 0, wall); w.rect(0, w.L, y, y + h, 0, wall, c.far);
    if (town.kit) continue;
    w.rect(-.06, w.L + .06, y + h - .16, y + h + .03, .07, coping); c.m.quad(w.at(0, y + h + .03, .07), w.at(w.L, y + h + .03, .07), w.at(w.L, y + h + .03, -.2), w.at(0, y + h + .03, -.2), coping, [0, 1, 0]);
  }
  town.kit?.roofTop(c, p, wall, coping, skip);
}

// ---- houses, apartments, schools
const SIZES = [[1.05, 1.45, 'sash', 2.9], [1.5, 1.2, 'slide', 3.4], [1.8, 1.4, 'slide', 3.9], [.85, 1.5, 'sash', 2.5], [1.3, 1.35, 'cross', 3.1]];
// most homes have lap boards, some are rendered, some have upright boards
const sided = (c, r) => { const q = r * 37 % 1; return q < .74 ? c : as(c, q < .88 ? 3 : 9); };
function homes(c) {
  const { plan, r, front, floor } = c, kind = plan.kind, house = kind === 'house', school = kind === 'school', flats = kind === 'apartment';
  const style = c.style = REAL && house && !plan.store ? houseStyle(c, HOUSE_STYLE) : null;
  const masonry = school || flats && r[12] < .3, wall = style ? style.wall : plan.store ? as(rgb(plan.store.wall), 1) : masonry ? pick([...BRICK.slice(1, 5), ...RENDER], r[0]) : sided(pick(SIDING, r[0]), r[0]), dark = wall[0] + wall[1] + wall[2] < 1.35, trim = style ? style.trim : !dark && r[1] < .18 ? shade(wall, .55) : TRIM;
  const other = pick(SIDING, r[3]), second = style ? (style.craft && r[2] < .45 ? style.accent : null) : r[2] < .3 && !plan.store ? r[3] < .5 ? shade(wall, dark ? 1.35 : .78) : other === pick(SIDING, r[0]) && !masonry ? wall : other : null;       // upper storey and gables
  const size = style ? style.size : school ? [2.3, 1.7, 'slide', 3.1] : flats ? [1.5, 1.35, 'slide', 3.2] : SIZES[Math.floor(r[4] * SIZES.length)], shutters = style ? style.shutters : house && r[5] < .2 && size[0] < 1.4 ? pick(ACCENT, r[6]) : null;
  for (const p of c.parts) {
    const { part, walls, top, low } = p, rows = p.garage ? 1 : part.win?.rows || 1, step = part.h / rows, upper = second && !p.garage ? second : wall;
    const roofs = cover(c, p, { wall: style?.accent || upper, trim });
    if (!roofs) flatRoof(c, p, upper, trim);
    if (p.garage) {                       // the door goes on the side a car can reach
      const w = walls.slice(0, 3).filter(w => w.L > 3).sort((a, b) => (a.faces ? a.gap : 99) - (b.faces ? b.gap : 99))[0];
      for (const v of walls) if (v !== w) { plain(c, p, v, wall); if (v.faces && v.L > 4.5) for (const s of v.even(.6, v.L - .6, 3, 1)) if (v.fits(s, floor + 1, 1)) v.flush(s, floor + 1, 1, 1, 'cross', trim); } else { v.rect(0, v.L, low, top, 0, wall, c.far); const doors = [garageDoor(v, v.L / 2, 2.4, r)]; v.holed(0, v.L, low, top, wall, doors, trim); frontGarden(c, v, doors, town.kit); }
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
        for (const [a, b] of spans) for (const s of w.even(a, b, size[3], style && entry && !l ? .86 : size[0])) {
          const y = ys(l), wide = style && entry && !l && b - a < size[0] + .5 ? b - a - .45 : entry && !l && house && spans.length > 1 && b - a > 3 && b - a < 5.4 && size[0] < 1.7 ? 1.9 : size[0];      // the living room's window
          if (!w.fits(s, y, size[1], y1 - .2)) continue;
          if (!deep) w.flush(s, y, size[0], size[1], size[2], trim);
          else {
            holes.push(w.sunk(s, y, wide, size[1], { deep: masonry ? .24 : .13, trim: masonry ? CAPSTONE : trim, bars: style?.craft ? 'craft' : wide > size[0] ? 'slide' : size[2], sides: !masonry }));
            if (shutters && wide === size[0]) for (const k of [-1, 1]) w.rect(s + k * (wide / 2 + .33) - .18, s + k * (wide / 2 + .33) + .18, y, y + size[1], .05, shutters);
          }
        }
        if (deep) w.holed(0, w.L, y0, y1, l ? upper : wall, holes);
        if (l && (upper !== wall || !house) && w.L > 1) (deep ? w.ledge(0, w.L, floor + l * step - .16, floor + l * step + .03, .07, masonry ? CAPSTONE : trim, false) : w.rect(0, w.L, floor + l * step - .16, floor + l * step + .03, .04, masonry ? CAPSTONE : trim));
      }
      // Break up long apartment walls into paired bays. At each level
      // the piers sit in the gaps of that row, clear of doors and glass.
      if (REAL && flats && w.L > 12 && deep) {
        const accent = masonry ? CAPSTONE : shade(wall, .72);
        for (let l = 0; l < rows; l++) {
          const y = floor + step * l;
          for (const [a, b] of entry && !l ? entry.spans : [[.5, w.L - .5]]) {
            const bays = w.even(a, b, size[3], size[0]);
            for (let i = 2; i < bays.length; i += 2) {
              const x = (bays[i - 1] + bays[i]) / 2;
              w.rect(x - .26, x + .26, y + (l ? .03 : .22), y + step - (l + 1 === rows ? .28 : .16), .09, accent);
            }
          }
        }
      }
      // foundation, broken where a door reaches the ground
      let s = -.03; for (const h of (entry?.holes || []).filter(h => h.y0 < floor + .2).sort((a, b) => a.s0 - b.s0)) { w.rect(s, h.s0, low, floor + .22, .04, STONE); s = h.s1; }
      w.rect(s, w.L + .03, low, floor + .22, .04, STONE);
      if (!masonry && w.L > 2) for (const s of [0, w.L - .14]) w.rect(s - (town.kit && !s ? .03 : 0), s + .14 + (town.kit && s ? .03 : 0), floor + .22, top - .08, .03, trim);      // under the eaves, not through them
      if (!c.bare) { entry?.after(); if (entry) frontGarden(c, w, entry.holes, town.kit); town.kit?.homeWall(c, p, w, { trim, entry, facing }); }
    }
    loft(c, p);
    if (roofs && house && !c.bare && r[13] < .45) chimney(c, p.roofs[0]);
  }
  return plan.store && houseSign(c, front);
}

function garageDoor(w, s, wide, r) {
  const f = w.floor, colour = r[14] < .7 ? as([.84, .83, .79], 10) : r[14] < .85 ? as(TIMBER, 10) : as([.52, .53, .53], 10);
  return { s0: s - wide / 2, s1: s + wide / 2, y0: f, y1: f + 2.2, deep: .28, fill: (W, o) => {
    if (town.kit) return town.kit.garage(W, o, colour, r);
    W.rect(o.s0, o.s1, f, o.y1, -.28, colour); W.patch(o.s0, o.s1, f, o.y1, colour);
    for (const y of [.55, 1.1, 1.65]) W.rect(o.s0, o.s1, f + y - .025, f + y + .025, -.265, shade(colour, .72));
    W.rect(o.s0 - .14, o.s1 + .14, o.y1, o.y1 + .16, .035, TRIM); for (const k of [o.s0 - .14, o.s1]) W.rect(k, k + .14, f, o.y1, .035, TRIM);
  } };
}

// The front door and what stands before it. Returns the holes it needs and the wall left for windows.
function entrance(c, p, w, wall, trim, size) {
  const { plan, r, floor, m } = c, house = plan.kind === 'house', L = w.L, f = floor, none = { holes: [], spans: [[.5, L - .5]], after() {} };
  if (L < 2.2 || w.soil(L / 2, .8) > f + .6) return none;
  const holes = [], own = c.parts.some(p => p.garage); let a = .4, b = L - .4;
  if (house && !own && L > 9.5 && r[5] > .35 && w.gap > 3) {           // a garage at one end, facing the road
    const wide = L > 13.5 ? 4.7 : 2.5, left = r[6] < .5, s = left ? .6 + wide / 2 : L - .6 - wide / 2; holes.push(garageDoor(w, s, wide, r));
    if (left) a = s + wide / 2 + .5; else b = s - wide / 2 - .5;
  }
  const half = house ? .5 : .95, s = house ? clamp(a + (b - a) * [.28, .5, .72][Math.floor(r[3] * 3)], a + .9, b - .9) : L / 2, colour = c.style?.door || pick(DOORS, r[8]), deep = house ? .16 : .5;
  holes.push({ s0: s - half, s1: s + half, y0: f, y1: f + 2.12, deep, fill: (W, o) => {
    if (town.kit) return town.kit.door(W, o, { mid: s, house, colour, trim, deep, r });
    W.rect(o.s0, o.s1, f, o.y1, -deep, house ? colour : shade(colour, .7)); W.patch(o.s0, o.s1, f, o.y1, colour);
    if (house) W.glass(s - .28, s + .28, f + 1.35, f + 1.9, .02 - deep, GLASS, false); else for (const k of [-1, 1]) W.glass(s + k * .45 - .36, s + k * .45 + .36, f + .3, f + 1.95, .02 - deep, SHOPGLASS, false);
    W.rect(o.s0 - .14, o.s1 + .14, o.y1, o.y1 + .16, .045, trim); for (const k of [o.s0 - .14, o.s1]) W.rect(k, k + .14, f, o.y1, .045, trim);
  } });
  const depth = Math.min(projection(w, w.gap, house ? 2 : 1.8), w.gap - .5), roofed = p.part.roof.color, soil = w.soil(s, .8), room = p.part.h - 2.3;
  const spans = [[a, s - half - .35], [s + half + .35, b]].filter(q => q[1] - q[0] > 1.2);
  const after = () => {
    if (soil > f + .5) return;
    const wide = c.style?.span || (house ? 1.15 : 2.2);
    const more = (s0, s1, porch, slope) => town.kit?.porch(c, w, { s, s0, s1, half, depth, trim, porch, house, slope });
    if (depth < .9) { more(s, s, false); w.ledge(s - half - .3, s + half + .3, f + 2.4, f + 2.52, Math.max(.35, Math.min(.8, w.gap - .4)), trim); if (soil < f - .05) w.ledge(s - .8, s + .8, soil - .3, f, .8, PATH); return; }
    const s0 = Math.max(c.style ? a - .15 : .1, s - wide), s1 = Math.min(c.style ? b + .15 : L - .1, s + wide);
    const porch = c.style ? c.style.porch : !house || r[10] < .7, lean = c.style ? c.style.lean || p.part.h <= 3.1 : !house || r[10] < .25;
    w.style = c.style;
    if (c.style && porch) w.deck = { a: s0, b: s1, depth };
    const base = c.style && porch ? Math.min(soil, w.soil(s0, depth), w.soil(s1, depth)) : soil;
    if (soil < f + .1) w.ledge(porch ? s0 : s - .8, porch ? s1 : s + .8, base - .4, f + .03, porch ? depth : .9, PATH);
    // A first-storey shed roof has to clear the gutter along the main roof.
    const up = c.style && p.part.h <= 3.1 ? .24 : Math.min(.55, room);
    more(s0, s1, porch, porch && lean && up);
    if (!porch) { w.ledge(s - .9, s + .9, f + 2.4, f + 2.52, .8, trim); return; }
    if (lean) {                                 // a roof sloping away from the wall, on posts
      const y = f + 2.35, A = w.at(s0 - .15, y + up, 0), B = w.at(s1 + .15, y + up, 0), C = w.at(s1 + .15, y, depth + .15), D = w.at(s0 - .15, y, depth + .15);
      if (town.kit) town.kit.lean(w, A, B, C, D, roofed, trim); else { m.quad(A, B, C, D, roofed, [0, 1, 0]); m.quad(A, B, C, D, shade(trim, .75), [0, -1, 0]); } w.rect(s0 - .15, s1 + .15, y - .16, y, depth + .15, trim); w.rect(s0, s1, y - .3, y - .1, depth - .05, trim);
      const n = Math.max(2, Math.round((s1 - s0) / 3.2)), inset = c.style?.craft ? .21 : .1; w.posts(Array.from({ length: n }, (_, i) => s0 + inset + (s1 - s0 - 2 * inset) * i / (n - 1)), depth - inset, y - .1, .14, trim);
    } else w.hood(s0, s1, f + 2.4, depth, Math.min(.65, room), roofed, c.style?.accent || (r[11] < .5 ? wall : trim));
  };
  return { holes, spans, after };
}

function chimney(c, R) {
  if (town.kit) return town.kit.chimney(c, R, c.r[15] < .6 ? BRICK[2] : STONE);
  const s = R.L * (c.r[14] < .5 ? .22 : .78), p = R.at(s, R.W / 2 - .7, 0), b = { c: [p[0], p[2]], L: .95, W: .7, a: Math.atan2(R.uz, R.ux) * 180 / Math.PI, y0: R.top, y1: R.ridge + .75, color: c.r[15] < .6 ? BRICK[2] : STONE };
  box(c.m, b, 0); box(c.far, b, 0); box(c.m, { ...b, L: 1.1, W: .85, y0: b.y1 - .02, y1: b.y1 + .12, color: shade(b.color, .8) }, 0);
}

// ---- main street
function shops(c) {
  const { far, r, front, floor } = c;
  const base = pick(r[0] < .5 ? BRICK : RENDER, r[1]);
  for (const p of c.parts) {
    const { part, walls, top, low } = p, levels = Math.max(1, Math.round(part.h / 3)), sh = part.h / levels, own = walls.includes(front) ? front : null;
    const pitchedRoof = cover(c, p, { wall: base });
    if (!pitchedRoof) flatRoof(c, p, base, shade(base, .7), own);
    for (const w of walls) {
      const { units } = w;
      if (!units) { plain(c, p, w, base); sideWall(w, low, top, levels, sh, base); continue; }
      for (const { u, a, b, top: crown } of units) {
        const light = base[0] > .62, stone = light ? shade(base, .78) : u[2] < .6 ? CAPSTONE : shade(base, 1.35);
        w.rect(a, b, low, top, 0, base, far);
        const open = shopFront(c, w, a, b, base, u, p);
        if (!open) w.rect(a, b, low, floor + Math.min(sh, part.h), 0, base);
        else if (floor + sh > open) w.rect(a, b, open, floor + sh, 0, base);
        for (let l = 1; l < levels; l++) {
          const y0 = floor + l * sh, pair = u[3] < .35, every = pair ? 3.1 : 2.1 + u[4] * .6, holes = [];
          for (const s of w.even(a + .5, b - .5, every, pair ? 1.7 : 1)) holes.push(w.sunk(s, y0 + .85, pair ? 1.8 : .95, 1.65, { deep: .26, trim: u[5] < .5 ? TRIM : light ? shade(base, .6) : DARK, bars: pair ? 'cross' : 'sash', head: false, sides: false, sill: stone }));
          w.holed(a, b, y0, y0 + sh, base, holes, shade(base, .75));
          for (const h of holes) w.ledge(h.s0 - .15, h.s1 + .15, h.y1, h.y1 + .26, .07, stone, false);
          if (l > 1) w.rect(a, b, y0 - .06, y0 + .1, .05, stone);
        }
        if (crown === null) { if (units.length > 1) pilasters(w, a, b, base, floor, top); continue; }
        w.slab(a, b, top, crown, base, stone); w.ledge(a, b, crown - .5, crown - .26, .16, stone);
      }
    }
  }
}
// A side or back wall: flat strips with a window between each two, on the ground floor too where a road runs past
function sideWall(w, low, top, levels, sh, wall) {
  const strips = w.L > 8 ? [.25, ...w.even(2, w.L - 2, 4.4, .5), w.L - .25] : [];
  for (const s of strips) w.rect(s - .25, s + .25, low, top, .05, shade(wall, .9));
  const bays = strips.length ? strips.slice(1).map((s, i) => [strips[i], s]) : w.L > 3 ? [[0, w.L]] : [];
  for (let l = w.faces ? 0 : 1; l < levels; l++) for (const [a, b] of bays) { const s = (a + b) / 2, y = w.floor + l * sh + .9; if (b - a > 2 && w.fits(s, y, 1.4)) w.flush(s, y, .95, 1.4, 'sash', shade(wall, 1.25)); }
}
function pilasters(w, a, b, wall, floor, top) { for (const s of [a, b - .42]) { w.rect(s, s + .42, floor + 3, top, .1, shade(wall, 1.06)); for (const [x, k] of [[s, -1], [s + .42, 1]]) w.m.quad(w.at(x, floor + 3, 0), w.at(x, floor + 3, .1), w.at(x, top, .1), w.at(x, top, 0), wall, [w.e.ux * k, 0, w.e.uz * k]); } }

// Ground floor of a shop: piers, set-back glass over a low wall, a doorway cut deeper in, a plain board above.
// Returns the height it reaches, or 0 when the ground is too high against it.
function shopFront(c, w, a, b, wall, u, p) {
  const { m, far, floor: f } = c, { e } = w, soil = w.soil((a + b) / 2), y1 = f + 2.55, s0 = a + .42, s1 = b - .42;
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
  const d = Math.min(projection(w, w.gap, 1.4), w.gap - .25); if (d < .6 || u[5] < .45) return y2;
  if (u[5] < .7) { w.ledge(s0, s1, y1 - .12, y1 + .06, d, u[2] < .5 ? DARK : TIMBER); return y2; }
  const A = w.at(s0, y2 - .1, .14), B = w.at(s1, y2 - .1, .14), C = w.at(s1, f + 2.4, d), D = w.at(s0, f + 2.4, d), cloth = pick(ACCENT, u[6]);
  if (town.kit) { town.kit.awning(w, { s0, s1, top: y2 - .1, bottom: f + 2.4, hem: f + 2.18, d, cloth }); return y2; }
  m.quad(A, B, C, D, cloth, [0, 1, 0]); m.quad(A, B, C, D, shade(cloth, .6), [0, -1, 0]); w.rect(s0, s1, f + 2.18, f + 2.4, d, cloth); far.quad(A, B, C, D, cloth, [0, 1, 0]);
  return y2;
}

// ---- larger stores that stand back from the street: low walls between piers, one glazed entrance
function store(c) {
  const { m, r, front, floor, far } = c, brick = r[0] < .4, wall = pick(brick ? BRICK : RENDER, r[1]), foot = brick ? shade(wall, .75) : pick([STONE, BRICK[1], BRICK[3], as([.45, .47, .47], 4)], r[2]), accent = pick(ACCENT, r[3]);
  for (const p of c.parts) {
    const { part, walls, top, low } = p, levels = Math.max(1, Math.round(part.h / 3));
    if (!cover(c, p, { wall })) flatRoof(c, p, wall, shade(wall, .65));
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
      }
    }
  }
}

// ---- warehouses: ribbed metal, wide doors, a band of high windows
function shed(c) {
  const { r, front, floor } = c, wall = pick([[.70, .72, .72], [.62, .66, .66], [.76, .73, .65], [.47, .54, .58], [.55, .58, .52]].map(q => as(q, 5)), r[0]), lower = r[1] < .5 ? shade(wall, .72) : as([.52, .48, .44], 4), trim = as(shade(wall, .55), 10);
  for (const p of c.parts) {
    const { walls, top, low } = p;
    if (!cover(c, p, { wall, trim })) flatRoof(c, p, wall, trim);
    for (const w of walls) {
      plain(c, p, w, wall); w.rect(-.02, w.L + .02, low, floor + 1.1, .05, lower);
      if (w.L < 4) continue;
      const n = Math.max(1, Math.round(w.L / 6)), bay = w.L / n, seen = w === front || w.faces;
      if (seen) for (let i = 0; i <= n; i++) { const s = clamp(i * bay - .1, 0, w.L - .2); w.rect(s, s + .2, floor + 1.1, top - .06, .06, shade(wall, .82)); }
      for (let i = 0; i < n; i++) {
        const s = (i + .5) * bay;
        if (w === front && i % 3 === Math.floor(r[2] * 3) % Math.min(3, n) && bay > 4.4) { w.ledge(s - 2, s + 2, floor + 3.6, floor + 3.8, .7, trim); w.rect(s - 1.95, s + 1.95, floor, floor + 3.6, .07, trim); w.rect(s - 1.75, s + 1.75, floor, floor + 3.45, .1, as([.80, .80, .77], 10)); w.patch(s - 1.75, s + 1.75, floor, floor + 3.45, [.80, .80, .77]); for (const y of [.86, 1.72, 2.58]) w.rect(s - 1.75, s + 1.75, floor + y - .03, floor + y + .03, .12, [.58, .59, .58]); }
        else if (w.fits(s, floor + 3.8, .9, top - .1)) { w.rect(s - 1.55, s + 1.55, floor + 3.72, floor + 4.78, .03, trim); w.glass(s - 1.45, s + 1.45, floor + 3.8, floor + 4.7, .055); w.rect(s - .03, s + .03, floor + 3.8, floor + 4.7, .075, trim); }
      }
    }
  }
}

// ---- barns, machine sheds and garden sheds
function barn(c) {
  const { r, front, floor, role, small } = c, wall = pick(small && role !== 'shed' ? SIDING : BARN, r[0]), pale = wall[0] > .7, trim = pale ? r[1] < .5 ? BARN[0] : [.40, .43, .42] : TRIM;
  for (const p of c.parts) {
    const { part, walls, top, low } = p, roofs = cover(c, p, { wall, trim: small || r[5] < .6 ? trim : shade(wall, .6) });
    if (!roofs) flatRoof(c, p, wall, trim);
    for (const w of walls) { plain(c, p, w, wall); if (!small) w.rect(-.02, w.L + .02, low, floor + .45, .04, STONE); if (w.L > 2) for (const s of [0, w.L - .16]) w.rect(s, s + .16, floor + .3, top - .08, .03, trim); }
    const R = p.roofs?.[0];
    // the big door stands in the gable end nearest the road, or in the front where there is no gable
    let w = front && walls.includes(front) ? front : walls.reduce((a, b) => b.L > a.L ? b : a), gable = false;
    if (R && !small && R.shape !== 'hip') { const ends = walls.filter(q => q.L > 4 && Math.abs(q.e.ox * R.ux + q.e.oz * R.uz) > .95).sort((a, b) => a.gap - b.gap); if (ends[0]) { w = ends[0]; gable = Math.abs(w.L - R.W) < 1.5; } }
    if (w.L < 1.8 || part.h < 2) continue;
    const H = Math.min(small ? 1.95 : 3.6, part.h - .35), D = small ? .6 : Math.min(2.2, w.L * .28), s = w.L / 2, f = floor;
    const leaf = (a, b, y0, y1) => {
      const colour = shade(wall, small ? .75 : .8), o = small ? .05 : .1, t = small ? .08 : .15;
      if (small) w.rect(a, b, y0, y1, o, colour); else w.ledge(a, b, y0, y1, o, colour); for (const y of [y0, y1 - t]) w.rect(a, b, y, y + t, o + .02, trim); for (const x of [a, b - t]) w.rect(x, x + t, y0, y1, o + .02, trim);
    };
    leaf(s - D, s, f, f + H); leaf(s, s + D, f, f + H); w.patch(s - D, s + D, f, f + H, shade(wall, .75));
    if (town.kit && !small) {
      const out = [w.e.ox, 0, w.e.oz];
      for (const k of [-1, 1]) {
        const x = s + k * .16, b = s + k * (D - .16);
        for (const [a, t] of [[x, b], [b, x]]) {
          const depth = a === x ? .132 : .144;
          w.m.quad(w.at(a, f + .15, depth), w.at(a, f + .33, depth), w.at(t, f + H - .15, depth), w.at(t, f + H - .33, depth), trim, out);
        }
      }
    }
    if (!small) w.ledge(s - D - .5, s + D + .5, f + H + .02, f + H + .16, .16, shade(trim, .8));
    if (gable && R.ridge - top > 2) leaf(s - .75, s + .75, top + .35, top + 1.65);          // hay door
    if (!small) for (const q of walls) if (q !== w && q.L > 6) for (const s of q.even(1, q.L - 1, 4.6, .9)) if (q.fits(s, f + 1.4, .8, top - .3)) q.flush(s, f + 1.4, .9, .8, 'cross', trim);
  }
}
