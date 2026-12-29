// A wall as a drawing board for the planned town buildings (townbuild.js), and what a church shows up close: pointed
// windows, the door and the spire. The other buildings are drawn by townlooks.js. Looks only: nothing here is solid.
import { edges, shade } from './campusmodel.js';

const TRIM = [.94, .93, .89], GLASS = [.34, .36, .52], STONE = [.56, .55, .52], WOOD = [.45, .33, .23];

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
  // evenly spaced middles, `every` metres apart, `margin` clear at both ends
  places(every, margin, w) { const n = Math.floor((this.L - 2 * margin - w) / every) + 1, out = []; for (let i = 0; i < n; i++) out.push(this.L / 2 + (i - (n - 1) / 2) * every); return out; }
}

// The street grid samples the wall midpoint and every third road point. A
// porch end can be much closer on a bend. Stay within the baked setback
// unless even the nearest wall end plus a full sample interval is clear.
export function projection(w, gap, depth) {
  return w && gap > w.L / 2 + 4.5 + depth ? depth : Math.min(.95, depth);
}

// A church's parts for the campus mesh builder: plain walls and roof, the rest by dressChurch
export const churchParts = plan => plan.parts.map((p, i) => ({ ...p, porch: null, win: null, windows: null, doors: [], front: i ? null : p.doors[0]?.edge ?? 0,
  roof: p.roof.type === 'flat' ? p.roof : { ...p.roof, over: 0.3, under: TRIM } }));

// also alone, on the far copy of the detailed look: a steeple may not vanish at 300 m
export function spires(m, part, floor) {
  for (const b of part.boxes || []) { const y = floor + b.y1, [x, z] = b.c, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * .95, y, z + j * .95]);     // spire
    for (let i = 0; i < 4; i++) { const c = q[i], d = q[(i + 1) % 4]; m.tri(c, d, [x, y + 4.5, z], shade(part.roof.color, 1.1), [(c[0] + d[0]) / 2 - x, .3, (c[2] + d[2]) / 2 - z]); } }
}

// Called by campusmodel.js after a part's walls and roof
export function dressChurch(m, part, pts, floor, top, ground) {
  const walls = edges(pts).map(e => new Wall(m, e, floor, top, ground)), front = part.front === null ? null : walls[part.front % walls.length];
  // foundation, where the wall meets the ground
  for (const w of walls) w.rect(-.03, w.L + .03, Math.min(w.soil(0, .1), w.soil(w.L, .1), floor) - .4, floor + .3, .03, STONE);
  for (const w of walls) {
    if (w === front) continue;
    for (const s of w.places(3, 1.2, 1)) { const y = floor + 2; if (y < w.soil(s) + .3) continue; w.rect(s - .62, s + .62, y - .12, y + 2.8, .04, TRIM); m.pane(w.at(s, y, .07)); w.opening(s - .5, s + .5, y, y + 2.7, .07, GLASS);
      m.tri(w.at(s - .5, y + 2.7, .07), w.at(s + .5, y + 2.7, .07), w.at(s, y + 3.5, .07), GLASS, [w.e.ox, 0, w.e.oz]); m.glow = -1; }
  }
  if (front?.L > 1.6) {
    const s = front.L / 2, a = s - .95, b = s + .95, f = floor;
    front.rect(a - .12, b + .12, f, f + 2.62, .05, TRIM); front.opening(a, b, f, f + 2.5, .08, WOOD); front.rect(s - .02, s + .02, f, f + 2.5, .1, TRIM);
    m.tri(front.at(a, f + 2.62, .06), front.at(b, f + 2.62, .06), front.at(s, f + 3.6, .06), TRIM, [front.e.ox, 0, front.e.oz]);
  }
  spires(m, part, floor);
}
