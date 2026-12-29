// Named storefronts (storefronts.js: one record per building) drawn from a small set of parts: shop windows with a door
// set back, arched and bank fronts, a cinema, upper windows, cornices, awnings, boards, blade signs and what stands
// before a shop. Drawing only: walls and raised tops are the solid ones of storeShape(); whatever sticks out over the
// sidewalk is above head height or, like planters and benches, close to the wall and not solid, like all street props.
// The letters are not drawn here: each name goes to c.signs for the tile's sign blocks (signs.js).
import { box, shade } from './campusmodel.js';
import { GROUND, PARAPET, readsAlong, rgb, UPPER } from './storefronts.js';
import { textWidth } from './signs.js';
import { as, faced, kinds } from './look/wallkinds.js';
import { town } from './look/townhook.js';

const GLASS = [.27, .33, .40], SHOPGLASS = [.30, .37, .41], DARK = [.17, .18, .19], PAVE = [.60, .59, .56], CREAM = [.93, .90, .82], WOOD = [.46, .33, .22], LEAF = [[.47, .62, .28], [.54, .65, .31], [.42, .58, .29]];
const HEAD = 2.42;                                   // nothing over the sidewalk hangs lower
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), bright = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
const LATE = /^(cafe|restaurant|bar|wine|cinema|theater|hotel|arcade|icecream|grocery)$/;      // still lit when the evening comes
// what stands in the window: colours of a row of things, how high, how wide each
const SHOW = {
  books: [[[.62, .25, .22], [.22, .36, .50], [.80, .68, .38], [.30, .45, .34], [.72, .70, .64]], .42, .16], music: [[[.16, .16, .18], [.70, .32, .26], [.24, .42, .52]], .4, .42],
  wine: [[[.22, .30, .20], [.36, .16, .20], [.24, .28, .18]], .36, .2], grocery: [[[.76, .42, .22], [.42, .56, .28], [.78, .66, .32]], .3, .5],
  clothes: [[[.72, .62, .54], [.34, .40, .50], [.60, .34, .36]], 1.15, .8], antiques: [[[.48, .33, .22], [.66, .56, .40], [.34, .27, .22]], .62, .6],
  gifts: [[[.78, .40, .36], [.84, .74, .46], [.38, .54, .56]], .45, .45], crafts: [[[.66, .38, .50], [.86, .76, .52], [.36, .50, .60]], .5, .4], toys: [[[.82, .34, .28], [.90, .74, .28], [.26, .48, .70]], .5, .38],
  jewelry: [[[.86, .84, .78]], .22, .7], bikes: [[[.20, .22, .25], [.68, .28, .24]], .8, 1.1], gallery: [[[.80, .62, .36], [.36, .48, .56], [.66, .36, .30]], .85, 1], pharmacy: [[[.88, .88, .84], [.52, .64, .68]], .4, .5],
};

export function drawFronts(c) {
  const s = c.plan.store; c.signs = [];
  // a front to the north never sees the sun: its paint is a little lighter, or the whole side of a street goes black
  const north = Math.cos((s.front ?? 180) * Math.PI / 180) > .6 ? 1.22 : 1, paint = hex => rgb(hex).map(v => Math.min(.96, v * north + (north > 1 ? .025 : 0)));
  c.paint = paint; c.look = lookOf(c, s); c.floor += s.up || 0;       // up: the whole front stands higher, where the street lies above the middle of the outline
  for (const p of c.parts) for (const w of p.walls) {
    if (w.shops) front(c, p, w);
    else if (w.show) { const whole = c.look, look = s.sideLook && nearest(p, w)?.look; if (look) c.look = lookOf(c, { ...s, ...look }); side(c, p, w); c.look = whole; }
    else { const { side: k } = c.look; w.rect(0, w.L, p.low, p.top, 0, k); w.rect(0, w.L, p.low, p.top, 0, k, c.far); if (w.L > 6) for (const x of w.even(1, w.L - 1, 5, .4)) w.rect(x - .2, x + .2, p.low, p.top, .04, shade(k, .92)); }
  }
  const main = c.parts[0].walls.filter(w => w.shops); if (main.length && !c.bare) furnish(c, main);
  return c.signs;
}

for (const [list, k] of [[GLASS, 8], [SHOPGLASS, 8], [DARK, 10], [PAVE, 11], [CREAM, 10], [WOOD, 9]]) kinds(list, k);
const lookOf = (c, s) => ({ s, wall: faced(c.paint(s.wall)), low: faced(c.paint(s.low || s.wall)), trim: as(s.trim ? c.paint(s.trim) : shade(c.paint(s.wall), .72), 10), side: faced(rgb(s.sideWall || s.wall)), hood: c.paint(s.hood || s.trim || s.wall) });

// the shop of the front that stands closest to a side wall: with `sideLook` the side is finished like that shop
function nearest(p, w) {
  const mid = w.at(w.L / 2, 0, 0); let best = null, far = Infinity;
  for (const v of p.walls) for (const q of v.shops || []) { const a = v.at((q.a + q.b) / 2, 0, 0), d = Math.hypot(a[0] - mid[0], a[2] - mid[2]); if (d < far) { far = d; best = q.shop; } }
  return best;
}
// Flat columns in a second colour over both storeys, on a foot and with a head at each storey, and a belt between them
function columns(c, w, list, crown) {
  const { floor } = c, k = c.paint(c.look.s.column), y1 = floor + GROUND, foot = floor + .75, low = floor - 1;
  for (const x of list) for (const [y0, y2] of [[foot, y1 - .1], [y1 + .22, crown]]) { w.ledge(x - .24, x + .24, y0, y2, .1, k); w.ledge(x - .32, x + .32, y2 - .3, y2 - .1, .17, shade(k, 1.05)); w.ledge(x - .32, x + .32, y0, y0 + .16, .15, k); }
  for (const x of list) w.ledge(x - .34, x + .34, low, foot, .16, shade(k, .96));
  w.ledge(0, w.L, foot - .1, foot + .02, .07, k); w.ledge(0, w.L, y1 - .16, y1 + .24, .13, k);
}
const between = (list, L) => [.36, ...list.slice(1).map((x, i) => (x + list[i]) / 2), L - .36];

// One outline may hold houses of different looks (`look` of a shop): the front is drawn stretch by stretch, 0 to L
function front(c, p, w) {
  const whole = c.look, runs = [];
  for (const q of w.shops) { const last = runs.at(-1); if (last && last.look === q.shop.look) { last.shops.push(q); last.b = q.b; } else runs.push({ look: q.shop.look, shops: [q], a: q.a, b: q.b }); }
  if (!runs.length) runs.push({ shops: [] }); runs[0].a = 0; runs.at(-1).b = w.L;
  // on a sloping street each house has its own floor (`up`)
  for (const r of runs) { const { floor } = c; if (r.look) { c.look = lookOf(c, { ...whole.s, ...r.look }); if (r.look.up != null) c.floor += r.look.up - (whole.s.up || 0); } stretch(c, p, w, r.a, r.b, r.shops); c.look = whole; c.floor = floor; }
}
function stretch(c, p, w, A, B, shops) {
  const { s, wall, low, trim } = c.look, { floor, far } = c, y1 = floor + GROUND;
  if (shops[0]?.shop.style === 'temple') { temple(c, p, w, A, B, shops[0].shop); return; }
  if (shops[0]?.shop.style === 'gothic') { gothic(c, p, w, A, B, shops[0]); return; }
  w.rect(A, B, p.low, y1, 0, low, far); w.rect(A, B, y1, p.top, 0, wall, far);
  for (const q of shops) shopFront(c, p, w, q);
  if (s.form !== 'cinema') upper(c, w, A + .25, B - .25, shops, 1, A, B);
  for (const u of w.units) { const a = Math.max(A, u.a), b = Math.min(B, u.b); if (b - a > .05) { w.slab(a, b, p.top, u.top, wall, trim); cornice(c, w, a, b, u.top, s.cornice); } }
  if (s.attic) attic(c, w, A + .25, B - .25, p.top);
  if (s.turret) turret(c, w, A + 1.5, y1 + .3, p.top + PARAPET);
  w.ledge(A, B, y1 - .06, y1 + .1, .1, trim, false);
  if (shops.length > 1) for (const { a } of shops.slice(1)) w.ledge(a - .17, a + .17, y1 + .1, p.top, .07, shade(wall, 1.05));
  if (s.column) columns(c, w, [A + .36, (A + B) / 2, B - .36], p.top - .15);
  if (s.quoin) quoins(c, w, A, B, shops[0]?.shop.style === 'windows' ? floor + .7 : y1 + .2, p.top - .35);
  for (const q of shops) if (q.shop.kind === 'cinema') marquee(c, p, w, q);
}
// one more storey of windows on a front that stands above the rest of its outline
function attic(c, w, a, b, y) {
  const { trim, hood } = c.look; for (const x of w.even(a, b, 1.9, .95)) { w.flush(x, y + .5, .95, 1.6, 'sash', trim); w.ledge(x - .6, x + .6, y + 2.14, y + 2.32, .09, hood, false); }
  w.ledge(a, b, y - .1, y + .06, .08, trim, false);
}
// A lodge like a temple: broad corner piers, two round columns before a wall set back, a frieze with panels
function temple(c, p, w, A, B, shop) {
  const { s, wall, trim, hood } = c.look, { floor, far, m } = c, { e } = w, f = clamp(w.soil((A + B) / 2, .3), floor - .7, floor + .7), y = p.top - 2, side = (B - A) * .23, a = A + side, b = B - side, deep = -.75, mid = (a + b) / 2, pale = shade(wall, .82);
  w.rect(A, B, p.low, p.top, 0, wall, far); w.rect(a, b, f, y, .2, pale, far);
  w.rect(A, a, p.low, y, 0, wall); w.rect(b, B, p.low, y, 0, wall); w.rect(a, b, p.low, f, 0, shade(wall, .7)); w.rect(A, B, y, p.top, 0, wall);
  w.rect(a, b, f, y, deep, pale); m.quad(w.at(a, f, 0), w.at(b, f, 0), w.at(b, f, deep), w.at(a, f, deep), PAVE, [0, 1, 0]); m.quad(w.at(a, y, 0), w.at(b, y, 0), w.at(b, y, deep), w.at(a, y, deep), shade(wall, .6), [0, -1, 0]);
  for (const [x, k] of [[a, 1], [b, -1]]) m.quad(w.at(x, f, 0), w.at(x, f, deep), w.at(x, y, deep), w.at(x, y, 0), shade(wall, .8), [e.ux * k, 0, e.uz * k]);
  for (const x of [a + .62, b - .62]) {
    if (town.kit) { town.kit.column(w, x, -.4, .34, f, y, wall, hood); continue; }
    const at = (j, r, h) => { const t = j * Math.PI / 4; return w.at(x + Math.cos(t) * r, h, -.4 + Math.sin(t) * r); };
    for (let j = 0; j < 8; j++) { const t = (j + .5) * Math.PI / 4, out = [e.ux * Math.cos(t) + e.ox * Math.sin(t), 0, e.uz * Math.cos(t) + e.oz * Math.sin(t)]; m.quad(at(j, .36, f), at(j + 1, .36, f), at(j + 1, .3, y - .3), at(j, .3, y - .3), wall, out); m.quad(at(j, .4, y - .3), at(j + 1, .4, y - .3), at(j + 1, .4, y), at(j, .4, y), hood, out); }
  }
  w.rect(mid - 1.05, mid + 1.05, f, f + 2.5, deep + .03, trim); for (const k of [-1, 1]) w.rect(mid + k * .5 - .45, mid + k * .5 + .45, f + .1, f + 2.4, deep + .05, shade(trim, 1.2));
  w.ledge(a, b, f + 3.5, f + 3.66, deep + .1, trim, false); for (const x of [-1.2, 0, 1.2]) { w.rect(mid + x - .42, mid + x + .42, f + 3.95, y - .5, deep + .03, shade(trim, .8)); w.glass(mid + x - .34, mid + x + .34, f + 4.03, y - .58, deep + .05, GLASS); }
  for (const [u, v] of [[A, a], [b, B]]) w.ledge(u, v, y - .25, y, .08, hood, false);
  w.ledge(A, B, p.top - .55, p.top - .35, .3, wall); const n = 7; for (let i = 0; i < n; i++) { const x = A + (B - A) * (i + .5) / n; w.rect(x - .32, x + .32, y + .35, p.top - .6, .03, hood); }
  for (const u of w.units) { const q = Math.max(A, u.a), v = Math.min(B, u.b); if (v - q > .05) w.slab(q, v, p.top, u.top, wall, wall); }
  if (shop.name) board(c, w, mid, f + 2.98, Math.min(b - a - 2.3, textWidth(shop.name) * .4 + .4), .62, deep + .06, shop.name, pale, true);
}
// A theater like a Gothic hall: buttresses, pointed windows, a tall tower in the middle (its height is `top`), and a
// lit canopy on rods over a row of doors
function gothic(c, p, w, A, B, q) {
  const { wall, trim, hood } = c.look, { floor, far, m } = c, mid = (A + B) / 2, W = B - A, out = [w.e.ox, 0, w.e.oz], topAt = x => w.units.find(u => u.a <= x && u.b >= x)?.top ?? p.top;
  const lancet = (x, y, r, h, off = .03) => {
    const tip = r * 1.5, side = k => [[r, h], [r * .78, h + tip * .5], [0, h + tip]].map(([s, v]) => w.at(x + s * k, y + v, off + .02)), frame = [[r + .16, 0], [r + .16, h], [r * .9 + .1, h + tip * .55], [0, h + tip + .22]];
    for (const k of [-1, 1]) for (let i = 1; i < 4; i++) { const [a, u] = frame[i - 1], [b, v] = frame[i]; m.quad(w.at(x, y + u, off), w.at(x + a * k, y + u, off), w.at(x + b * k, y + v, off), w.at(x, y + v, off), hood, out); }
    w.glass(x - r, x + r, y, y + h, off + .02, GLASS); for (const k of [-1, 1]) { const [a, b, t] = side(k), o = w.at(x, y + h, off + .02); m.tri(o, a, b, GLASS, out); m.tri(o, b, t, GLASS, out); }
    w.rect(x - .04, x + .04, y, y + h + tip * .7, off + .04, hood);
  };
  w.rect(A, B, p.low, p.top, 0, wall, far); w.rect(A, B, floor + GROUND, p.top, 0, wall); shopFront(c, p, w, q);
  for (const u of w.units) { const a = Math.max(A, u.a), b = Math.min(B, u.b); if (b - a > .05) w.slab(a, b, p.top, u.top, wall, trim); }
  const half = W * .15, wing = W * .3, crown = topAt(mid), foot = floor + GROUND + .3;
  for (const [x, d, r] of [[mid - half, .4, .42], [mid + half, .4, .42], [mid - wing, .22, .3], [mid + wing, .22, .3], [A + .35, .16, .3], [B - .35, .16, .3]]) { const top = Math.max(topAt(x - .05), topAt(x + .05)); w.ledge(x - r, x + r, foot, top - .5, d, shade(wall, 1.05)); w.rect(x - r, x + r, foot, top - .5, .22, shade(wall, 1.05), far); w.ledge(x - r - .06, x + r + .06, top - .5, top - .28, d + .06, trim); }
  for (const k of [-1, 0, 1]) lancet(mid + k * half * .56, foot + 1.6, .42, 2.5 + (k ? 0 : .5));
  for (const o of [-1, 1]) { lancet(mid + o * (half + wing) / 2, foot + .7, .4, 1.7); for (const k of [-.55, .55]) lancet(mid + o * ((wing + W / 2) / 2 + k), foot + .5, .32, 1.2); }
  for (const y of [p.top + PARAPET, crown - 1.9]) w.ledge(mid - half, mid + half, y, y + .18, .12, trim, false);
  if (crown > p.top + 4) for (const k of [-1, 0, 1]) w.glass(mid + k * .8 - .2, mid + k * .8 + .2, crown - 3.7, crown - 2.3, .03, GLASS);
  for (let i = 0; i < 5; i++) { const x = mid + (i - 2) * half * .42; w.rect(x - .22, x + .22, crown - 1.5, crown - .4, .03, hood); }
  w.ledge(A, B, floor + GROUND - .06, floor + GROUND + .12, .1, trim, false);
  const d = reach(w, 1.5), y = Math.max(floor + 3, w.soil(A, d) + HEAD, w.soil(B, d) + HEAD), x0 = mid - wing, x1 = mid + wing, board0 = c.paint(q.shop.board || '#33302c'); if (d < .5) return;
  w.ledge(x0, x1, y, y + .85, d, board0); w.rect(x0, x1, y, y + .85, d, board0, far); c.m.glow = .1; for (const x of w.even(x0, x1, .8, .3)) w.rect(x - .14, x + .14, y + .02, y + .14, d + .02, CREAM); c.m.glow = -1;
  for (const k of [-.8, 0, .8]) { const x = mid + k * wing; m.quad(w.at(x - .03, y + 3, .05), w.at(x + .03, y + 3, .05), w.at(x + .03, y + .85, d - .1), w.at(x - .03, y + .85, d - .1), DARK, [0, 1, 0]); }
  board(c, w, mid, y + .5, Math.min(x1 - x0 - .4, textWidth(q.shop.name) * .55 + .5), .62, d + .035, q.shop.name, board0, true);
}
// a round stair tower of stone that stands out of the upper wall, under a pointed copper roof
function turret(c, w, x, y0, y1) {
  const { m, far } = c, { wall, trim } = c.look, { e } = w, r = reach(w, 1.15), n = 6, cap = [.42, .56, .48], y2 = y1 + 1.5;
  const at = (i, y, k = 1) => { const t = Math.PI * i / n; return w.at(x - Math.cos(t) * r * k, y, Math.sin(t) * r * k); }, rim = (i, y, k) => { const t = Math.PI * i / n; return w.at(x - Math.cos(t) * r * k, y, Math.sin(t) * r * k); };
  for (let i = 0; i < n; i++) {
    const t = Math.PI * (i + .5) / n, out = [-Math.cos(t) * e.ux + Math.sin(t) * e.ox, 0, -Math.cos(t) * e.uz + Math.sin(t) * e.oz], up = [out[0], .6, out[2]], stone = shade(wall, .92 + .06 * (i % 3));
    for (const g of [m, far]) { g.quad(at(i, y0), at(i + 1, y0), at(i + 1, y2), at(i, y2), stone, out); g.tri(rim(i, y2 + .1, 1.22), rim(i + 1, y2 + .1, 1.22), w.at(x, y2 + 4, 0), cap, up); }
    m.tri(at(i, y0), at(i + 1, y0), w.at(x, y0 - .9, 0), shade(wall, .7), [out[0], -1, out[2]]); m.quad(rim(i, y2 - .35, 1.1), rim(i + 1, y2 - .35, 1.1), rim(i + 1, y2 + .1, 1.22), rim(i, y2 + .1, 1.22), trim, out);
    if (i % 2 === 1) for (const [u, h] of [[y0 + 1, 1.5], [y1 - .6, 1.3]]) { const g = (s, y) => { const a = at(i, y, 1.02), b = at(i + 1, y, 1.02); return [a[0] + (b[0] - a[0]) * s, y, a[2] + (b[2] - a[2]) * s]; }; m.quad(g(.2, u), g(.8, u), g(.8, u + h), g(.2, u + h), GLASS, out); }
  }
  for (const g of [m, far]) { g.quad(w.at(x - r, y1, 0), w.at(x + r, y1, 0), w.at(x + r, y2, 0), w.at(x - r, y2, 0), wall, [-e.ox, 0, -e.oz]); g.tri(w.at(x - r * 1.22, y2 + .1, 0), w.at(x + r * 1.22, y2 + .1, 0), w.at(x, y2 + 4, 0), cap, [-e.ox, 0, -e.oz]); }
}
// corner stones in a second colour, long and short in turn
function quoins(c, w, a, b, y0, y1) {
  const n = Math.max(1, Math.round((y1 - y0) / .46)), h = (y1 - y0) / n, k = c.paint(c.look.s.quoin);
  for (let i = 0; i < n; i++) { const d = i % 2 ? .5 : .8; for (const [u, v] of [[a, a + d], [b - d, b]]) w.rect(u, v, y0 + i * h + .02, y0 + (i + 1) * h - .02, .025, k); }
}

// The storeys above the shops, `thin` times as far apart on a side wall
const WINDOWS = { sash: [.95, 1.75, 'sash', 2.15], tall: [1.1, 2, 'cross', 2.7], pair: [1.8, 1.55, 'cross', 3.1], triple: [2.5, 1.5, 'three', 3.9], wide: [2.6, 1.1, 'three', 3.6], small: [.9, 1.15, 'sash', 3], arch: [.98, 1.5, 'sash', 2.2], bay: [2.3, 1.75, 'sash', 3.4] };
function upper(c, w, a, b, shops, thin, A = 0, B = w.L, places = null) {
  const { s, trim, hood } = c.look, wall = w.show ? c.look.side : c.look.wall, { floor } = c, levels = s.floors || 1, size = WINDOWS[s.win || 'sash'], y1 = floor + GROUND, tall = s.tall || 0;
  // the blank wall over a one-storey shop: panels between boards, or bare
  if (levels === 1 || !size) {
    w.rect(A, B, y1, w.top, 0, wall); if (!shops?.some(q => q.shop.wall || q.shop.sign === 'wall') && s.win !== 'panel') bricks(c, w, y1 + .1, w.top, wall, [], A, B);
    if (s.win === 'row' && shops) lights(c, w, a, b, y1 + .16); if (s.win === 'ribs') for (const x of w.even(A, B, .9, .1)) w.rect(x - .035, x + .035, y1 + .1, w.top, .03, shade(wall, .88));
    for (const q of shops || []) if (q.shop.wall) { w.rect(q.a, q.b, y1, w.top, .03, c.paint(q.shop.wall)); w.rect(q.a, q.b, y1, w.top, .2, c.paint(q.shop.wall), c.far); }
    if (s.win === 'panel' && tall > .8) { const n = Math.max(2, Math.round((B - A) / 2.6)), k = (B - A) / n; for (let i = 0; i < n; i++) for (const [x0, x1, u, v] of [[i * k + .15, i * k + .27, y1 + .25, w.top - .1], [i * k + k - .27, i * k + k - .15, y1 + .25, w.top - .1], [i * k + .27, i * k + k - .27, y1 + .25, y1 + .37], [i * k + .27, i * k + k - .27, w.top - .22, w.top - .1]]) w.rect(A + x0, A + x1, u, v, .035, trim); }
    return;
  }
  const [wide, high, bars, every] = size, cinema = (shops || []).filter(q => q.shop.kind === 'cinema');
  for (let l = 1; l < levels; l++) {
    const y0 = y1 + (l - 1) * UPPER, end = l === levels - 1 ? w.top : y0 + UPPER, sill = y0 + .85, holes = [];
    const spans = shops ? shops.map(q => [Math.max(a, q.a), Math.min(b, q.b), q]) : [[a, b]];
    for (const [u, v, q] of spans) if (!cinema.includes(q)) for (const x of places || w.even(u + .2, v - .2, every * thin, wide)) holes.push(w.sunk(x, sill, wide, high, { deep: .24, trim: shade(trim, 1.12), bars: bars === 'three' ? 'plain' : bars, head: false, sides: false, sill: trim }));
    w.holed(A, B, y0, end, wall, holes, shade(wall, .78)); bricks(c, w, y0 + .1, end, wall, holes, A, B);
    if (s.win === 'bay' && shops) { for (const h of holes) bay(c, w, (h.s0 + h.s1) / 2, y0 + .75); continue; }
    for (const h of holes) {
      if (bars === 'three') for (const k of [1 / 3, 2 / 3]) { const x = h.s0 + (h.s1 - h.s0) * k; w.rect(x - .05, x + .05, h.y0, h.y1, -.19, shade(trim, 1.12)); }
      if (s.win === 'arch') arch(w, (h.s0 + h.s1) / 2, h.y1, wide / 2, GLASS, hood); else w.ledge(h.s0 - .14, h.s1 + .14, h.y1, h.y1 + .22, .08, hood, false);
    }
    if (l > 1) w.ledge(A, B, y0 - .04, y0 + .1, .06, trim, false);
  }
  for (const q of cinema) { const k = c.paint(q.shop.wall); w.rect(q.a, q.b, y1, w.top, .05, k); w.rect(q.a, q.b, y1, w.top, .2, k, c.far); }
}
// a bay window of three sides under a round hood; it hangs above the shop front, far over head height
function bay(c, w, x, y) {
  const { m, far } = c, { wall, trim, hood } = c.look, { e } = w, d = reach(w, .75), h = 1.95, cap = shade(wall, 1.3), across = [[-1.22, 0], [-.82, d], [.82, d], [1.22, 0]];
  const at = (i, up, k = 1) => w.at(x + across[i][0] * k, up, across[i][1] * k), faces = [0, 1, 2].map(i => { const u = across[i + 1][1] - across[i][1], v = across[i + 1][0] - across[i][0]; return [e.ox * v - e.ux * u, 0, e.oz * v - e.uz * u]; });
  faces.forEach((out, i) => {
    const j = i + 1, band = (y0, y1, colour, k0 = 1, k1 = 1) => m.quad(at(i, y0, k0), at(j, y0, k0), at(j, y1, k1), at(i, y1, k1), colour, out);
    band(y - .75, y - .35, shade(trim, .8), .35, 1); band(y - .35, y + .05, hood); band(y + .05, y + h, trim); band(y + h, y + h + .16, hood, 1.04, 1.04);
    for (const [k0, k1, y0, y1] of [[1.04, .9, .16, .5], [.9, .5, .5, .78], [.5, .06, .78, .86]]) m.quad(at(i, y + h + y0, k0), at(j, y + h + y0, k0), at(j, y + h + y1, k1), at(i, y + h + y1, k1), cap, [out[0], 1.5, out[2]]);
    if (i === 1) return; const l = Math.hypot(out[0], out[2]), q = (t, up) => { const p = at(i, up), r = at(j, up); return [p[0] + (r[0] - p[0]) * t + out[0] / l * .02, up, p[2] + (r[2] - p[2]) * t + out[2] / l * .02]; };
    m.quad(q(.2, y + .2), q(.8, y + .2), q(.8, y + h - .15), q(.2, y + h - .15), GLASS, out);
  });
  for (const k of [-1, 1]) w.glass(x + k * .4 - .33, x + k * .4 + .33, y + .2, y + h - .15, d + .02, GLASS); w.ledge(x - .82, x + .82, y + 1.02, y + 1.09, d + .04, trim, false);
  w.rect(x - .95, x + .95, y - .35, y + h + .5, d * .7, trim, far);
}
// a long row of small arched panes right above the shop windows
function lights(c, w, a, b, y) {
  const { trim, hood } = c.look, n = Math.max(3, Math.round((b - a) / .85)), k = (b - a) / n; w.rect(a, b, y, y + 1.4, .03, trim);
  for (let i = 0; i < n; i++) { const u = a + i * k + .07, v = a + (i + 1) * k - .07; w.glass(u, v, y + .12, y + 1.12, .045, GLASS, false); w.rect(u + .12, v - .12, y + 1.12, y + 1.24, .045, GLASS); }
  w.patch(a + .1, b - .1, y + .12, y + 1.2, GLASS); w.ledge(a - .05, b + .05, y - .1, y + .04, .12, hood, false);
}
// single bricks that show lighter or darker, clear of the openings
function bricks(c, w, y0, y1, colour, holes = [], A = 0, B = w.L) {
  if (!/brick|stone/.test(c.look.s.mat) || y1 - y0 < .8) return;
  const n = Math.min(44, Math.round((B - A) * (y1 - y0) / 2.1)), at = i => { const v = Math.sin(i * 12.9898 + w.e.p[0] * .37 + y0) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < n; i++) { const wide = .34 + at(i + 80) * .3, x = A + .3 + at(i) * (B - A - .9 - wide), y = y0 + .2 + Math.floor(at(i + 40) * (y1 - y0 - .5) / .16) * .16; if (holes.some(h => x + wide > h.s0 - .3 && x < h.s1 + .3 && y + .13 > h.y0 - .3 && y < h.y1 + .85)) continue; w.rect(x, x + wide, y, y + .13, .012, shade(colour, i % 3 ? .87 : 1.1)); }
}
// a half round window head with its hood, r wide each side
function arch(w, x, y, r, glass, hood, off = .02) {
  if (town.kit) return town.kit.arch(w, x, y, r, glass, hood, off);
  const at = (k, R, o) => { const a = Math.PI * (1 - k / 6); return w.at(x + Math.cos(a) * R, y + Math.sin(a) * R, o); }, out = [w.e.ox, 0, w.e.oz];
  for (let k = 0; k < 6; k++) { w.m.tri(w.at(x, y, off), at(k, r, off), at(k + 1, r, off), glass, out); w.m.quad(at(k, r, off + .04), at(k + 1, r, off + .04), at(k + 1, r + .16, off + .04), at(k, r + .16, off + .04), hood, out); }
}

function cornice(c, w, a, b, y, sort) {
  const { wall } = c.look, trim = c.look.s.crest ? c.paint(c.look.s.crest) : c.look.trim, row = (every, wide, y0, y1, d, colour) => { const n = Math.max(1, Math.round((b - a) / every)); for (let i = 0; i < n; i++) { const x = a + (b - a) * (i + .5) / n; w.ledge(x - wide / 2, x + wide / 2, y0, y1, d, colour); } };
  if (!sort || sort === 'plain' || sort === 'none') return;
  if (sort === 'band') { w.ledge(a, b, y - .62, y - .12, .1, trim, false); w.rect(a, b, y - .62, y, .22, trim, c.far); return; }
  if (sort === 'brick') { w.ledge(a, b, y - .2, y, .1, shade(wall, 1.06), false); row(.62, .3, y - .42, y - .2, .08, shade(wall, 1.04)); w.ledge(a, b, y - .62, y - .5, .06, trim, false); return; }
  if (sort === 'diamond') {                          // laid brick: a chain of lozenges between two bands
    const n = Math.max(3, Math.round((b - a) / 1.15)), k = (b - a) / n, mid = y - .62, out = [w.e.ox, 0, w.e.oz]; w.ledge(a, b, y - .14, y, .1, shade(wall, 1.06), false);
    for (const v of [y - .3, y - 1.06]) w.rect(a, b, v, v + .1, .02, trim); w.rect(a, b, y - 1.06, y - .2, .22, wall.map((q, i) => q * .65 + trim[i] * .35), c.far);
    for (let i = 0; i < n; i++) { const x = a + k * (i + .5); m4(.44, .3, trim, .02); m4(.24, .16, shade(wall, .7), .035); function m4(r, h, colour, off) { w.m.quad(w.at(x - r, mid, off), w.at(x, mid - h, off), w.at(x + r, mid, off), w.at(x, mid + h, off), colour, out); } } return;
  }
  if (sort === 'tile') {
    const clay = [.62, .36, .26], q = [w.at(a - .05, y + .2, -.1), w.at(b + .05, y + .2, -.1), w.at(b + .05, y - .4, .48), w.at(a - .05, y - .4, .48)];
    w.m.quad(...q, clay, [0, 1, 0]); c.far.quad(...q, clay, [0, 1, 0]); w.m.quad(q[2], q[3], w.at(a - .05, y - .4, 0), w.at(b + .05, y - .4, 0), shade(clay, .6), [0, -1, 0]); return;
  }
  const big = sort === 'bracket', d = big ? .5 : .34;
  w.ledge(a - .02, b + .02, y - .26, y - .02, d, trim); w.ledge(a, b, y - .4, y - .26, d * .6, shade(trim, .9), false); w.rect(a, b, y - .95, y - .02, .22, trim, c.far);
  if (big) { w.rect(a, b, y - 1.02, y - .4, .03, shade(trim, 1.1)); row(1.5, .2, y - .98, y - .4, .3, trim); w.ledge(a, b, y - 1.12, y - 1.02, .08, trim, false); } else { row(.5, .2, y - .58, y - .4, .15, trim); w.ledge(a, b, y - .72, y - .64, .06, trim, false); }
}

// One pane of a shop: lit early and always where people sit in the evening, otherwise like any other window
function pane(c, w, s0, s1, y0, y1, off, shop, far = true) {
  if (LATE.test(shop.kind)) { w.m.glow = .16; w.rect(s0, s1, y0, y1, off, SHOPGLASS); if (far) w.patch(s0, s1, y0, y1, SHOPGLASS); w.m.glow = -1; } else w.glass(s0, s1, y0, y1, off, SHOPGLASS, far);
}
function display(c, w, s0, s1, y0, off, shop, k) {
  const show = SHOW[shop.kind];
  if (shop.kind === 'cafe' || shop.kind === 'restaurant' || shop.kind === 'icecream') { if (k % 2) w.rect(s0, s1, y0 + .5, y0 + .56, off, [.62, .50, .30]); else w.rect(s0 + .1, s1 - .1, y0, y0 + .5, off, shade(CREAM, .9)); return; }
  if (shop.kind === 'office' || shop.kind === 'salon') { for (let i = 1; i < 4; i++) w.rect(s0, s1, y0 + i * .4, y0 + i * .4 + .05, off, [.72, .72, .68]); return; }
  if (!show) return;
  const [colours, high, wide] = show, n = Math.min(7, Math.floor((s1 - s0 - .2) / wide));
  for (let i = 0; i < n; i++) { const x = s0 + (s1 - s0) * (i + .5) / n, h = high * (.75 + ((i * 7 + k * 3) % 5) * .08); w.rect(x - wide * .36, x + wide * .36, y0, y0 + h, off, colours[(i + k) % colours.length]); }
}

function shopFront(c, p, w, q) {
  const { s, low, trim } = c.look, { floor, m, far } = c, { e } = w, { a, b, shop } = q, top = floor + GROUND, wide = b - a;
  const pier = c.paint(s.pier || shop.wall || s.low || s.wall), frame = shop.front ? c.paint(shop.front) : bright(trim) > .75 ? shade(trim, .55) : trim;
  const f = clamp(w.soil((a + b) / 2, .3), floor - .7, floor + .7), y1 = floor + 2.72, y2 = floor + 3.26, edge = Math.min(.42, wide * .09), s0 = a + edge, s1 = b - edge;
  if (pier !== low) w.rect(a, b, p.low, top, .2, pier, far);
  const style = shop.style || { bank: 'bank', garage: 'garage', cinema: 'doors' }[shop.kind] || 'shop', soils = Math.min(w.soil(a, .1), w.soil(b, .1), f);
  const sideOf = () => { for (const [x, k] of [[a, 1], [s1, -1]]) { w.rect(x, x + edge, soils - .4, y2, 0, pier); w.ledge(x, x + edge, soils - .4, f + .5, .05, shade(pier, .8)); const t = k > 0 ? s0 : s1; m.quad(w.at(t, f, 0), w.at(t, f, -.35), w.at(t, y2, -.35), w.at(t, y2, 0), shade(pier, .8), [e.ux * k, 0, e.uz * k]); } };
  if (style === 'arches' || style === 'windows') {
    const n = Math.max(2, Math.round(wide / (style === 'arches' ? 1.75 : 3))), at = i => a + wide * (i + .5) / n, half = style === 'arches' ? wide / n * .34 : .6, door = Math.floor(n / 2), high = style === 'arches' ? floor + 2.35 : y1, holes = [];
    for (let i = 0; i < n; i++) holes.push({ s0: at(i) - half, s1: at(i) + half, y0: i === door ? f : f + .7, y1: high, deep: .2, fill: (W, o) => { if (i === door) { W.rect(o.s0, o.s1, o.y0, o.y1, -.2, frame); pane(c, W, o.s0 + .14, o.s1 - .14, o.y0 + .3, o.y1 - .1, -.18, shop); town.kit?.shopDoor(W, o.s0 + .05, o.s1 - .05, o.y0, o.y1 - .05, -.18, frame); } else { pane(c, W, o.s0, o.s1, o.y0, o.y1, -.2, shop); W.rect((o.s0 + o.s1) / 2 - .03, (o.s0 + o.s1) / 2 + .03, o.y0, o.y1, -.17, frame); town.kit?.frame(W, o, -.2, frame, shade(pier, .9)); } } });
    w.rect(a, b, soils - .4, f, 0, pier); w.holed(a, b, f, top, pier, holes, shade(pier, .75));
    if (style === 'arches') for (const h of holes) arch(w, (h.s0 + h.s1) / 2, h.y1, half, SHOPGLASS, shade(pier, .72));
    else for (const h of holes) w.ledge(h.s0 - .12, h.s1 + .12, h.y1, h.y1 + .2, .07, trim, false);
  } else if (style === 'garage') {
    w.rect(a, b, soils - .4, top, 0, pier); const n = Math.max(1, Math.floor(wide / 4.2));
    for (let i = 0; i < n; i++) { const x = a + wide * (i + .5) / n; if (i === n - 1 && n > 1) { w.rect(x - 1.3, x + 1.3, f + .8, f + 2.4, .03, trim); pane(c, w, x - 1.2, x + 1.2, f + .9, f + 2.3, .05, shop); continue; } w.rect(x - 1.7, x + 1.7, f, f + 3, .03, trim); w.rect(x - 1.55, x + 1.55, f, f + 2.86, .05, [.82, .82, .79]); w.patch(x - 1.55, x + 1.55, f, f + 2.86, [.82, .82, .79]); for (const y of [.7, 1.4, 2.1]) w.rect(x - 1.55, x + 1.55, f + y, f + y + .05, .065, [.6, .6, .58]); }
  } else if (style === 'bank') {
    w.rect(a, b, soils - .4, f + .35, 0, shade(pier, .8)); w.rect(a, b, y2, top, 0, pier); const n = Math.max(2, Math.round(wide / 3.2)), door = Math.floor(n / 2), k = wide / n;
    for (let i = 0; i <= n; i++) { const x = clamp(a + i * k - .3, a, b - .6); w.rect(x, x + .6, f + .35, y2, 0, pier); w.ledge(x + .06, x + .54, f, y2, .1, shade(pier, 1.06)); }
    for (let i = 0; i < n; i++) { const u = a + i * k + (i ? .3 : .6), v = a + (i + 1) * k - (i < n - 1 ? .3 : .6); w.rect(u, v, f + .35, y2, -.3, DARK); pane(c, w, u + .07, v - .07, f + (i === door ? .1 : .45), y2 - .1, -.27, shop); w.rect((u + v) / 2 - .04, (u + v) / 2 + .04, f + .35, y2, -.24, DARK); w.rect(u, v, f + 2.3, f + 2.38, -.24, DARK); m.quad(w.at(u, y2, 0), w.at(v, y2, 0), w.at(v, y2, -.3), w.at(u, y2, -.3), shade(pier, .6), [0, -1, 0]); }
  } else {
    // windows over a low wall, a doorway cut deeper in, small panes above under the board
    const back = -.35, deep = style === 'doors' ? -.9 : -1.2, all = style === 'doors', half = all ? (s1 - s0) / 2 - .5 : .72, room = s1 - s0, place = all ? .5 : { left: .16, right: .84, mid: .5 }[shop.door] ?? [.5, .2, .8][(Math.round(a * 3 + b) + (shop.name || '').length) % 3];
    const mid = clamp(s0 + room * place, s0 + half + .1, s1 - half - .1), d0 = mid - half, d1 = mid + half;
    sideOf(); w.rect(s0, s1, soils - .4, f, 0, PAVE);
    m.quad(w.at(s0, f, 0), w.at(s1, f, 0), w.at(s1, f, deep), w.at(s0, f, deep), PAVE, [0, 1, 0]); m.quad(w.at(s0, y2, 0), w.at(s1, y2, 0), w.at(s1, y2, deep), w.at(s0, y2, deep), [.55, .54, .51], [0, -1, 0]);
    for (const [u, v] of [[s0, d0], [d1, s1]]) {
      if (v - u < .45) { w.rect(u, v, f, y2, back, frame); continue; }
      w.rect(u, v, f, f + .58, back + .06, shade(frame, .9)); if (v - u > 1.2) w.rect(u + .18, v - .18, f + .14, f + .44, back + .075, shade(frame, 1.18));
      const n = Math.max(1, Math.round((v - u) / 2.1)); m.quad(w.at(u, f + .58, back + .12), w.at(v, f + .58, back + .12), w.at(v, f + .58, back), w.at(u, f + .58, back), frame, [0, 1, 0]);
      for (let i = 0; i < n; i++) { const x = u + (v - u) * i / n, t = u + (v - u) * (i + 1) / n; pane(c, w, x, t, f + .58, y1, back, shop); if (style === 'grid') { w.rect((x + t) / 2 - .025, (x + t) / 2 + .025, f + .58, y2, back + .03, frame); for (const y of [.7, 1.4]) w.rect(x, t, f + .58 + y, f + .62 + y, back + .03, frame); } else display(c, w, x + .08, t - .08, f + .6, back + .015, shop, i + (u > mid ? 1 : 0)); if (i) w.rect(x - .045, x + .045, f + .58, y2, back + .035, frame); }
    }
    for (const [x, k] of [[d0, 1], [d1, -1]]) { m.quad(w.at(x, f, back), w.at(x, f, deep), w.at(x, y1, deep), w.at(x, y1, back), shade(SHOPGLASS, .85), [e.ux * k, 0, e.uz * k]); w.rect(x - .06, x + .06, f, y2, back + .04, frame); }
    // the door, or a cinema's row of doors
    w.rect(d0, d1, f, y1, deep, frame); const doors = all ? Math.max(2, Math.round((d1 - d0) / 1.1)) : 1, k = (d1 - d0) / doors;
    for (let i = 0; i < doors; i++) pane(c, w, d0 + i * k + (all ? .1 : .3), d0 + (i + 1) * k - (all ? .1 : .3), f + .35, f + 2.12, deep + .02, shop, all);
    if (town.kit) for (let i = 0; i < doors; i++) town.kit.shopDoor(w, d0 + i * k + (all ? .03 : .2), d0 + (i + 1) * k - (all ? .03 : .2), f, f + 2.2, deep + .012, shade(frame, 1.1));
    m.quad(w.at(d0, y1, back), w.at(d1, y1, back), w.at(d1, y1, deep), w.at(d0, y1, deep), shade(frame, .7), [0, -1, 0]);
    // transoms
    w.rect(s0, s1, y1 - .06, y1 + .06, back + .04, frame); if (LATE.test(shop.kind)) m.glow = .16; else m.pane(w.at(mid, y1, back)); w.rect(s0, s1, y1 + .06, y2, back, shade(SHOPGLASS, 1.12)); m.glow = -1;
    const n = Math.max(2, Math.round(room / .95)); for (let i = 1; i < n; i++) { const x = s0 + room * i / n; w.rect(x - .025, x + .025, y1 + .06, y2, back + .03, frame); }
  }
  if (!['arches', 'windows', 'garage', 'bank'].includes(style)) w.rect(a, b, y2, top, 0, pier);
  naming(c, w, q, frame, pier);
  if (shop.awning && style !== 'doors') awning(c, w, s0 - .1, s1 + .1, shop.awning, floor);
}

// How far something may stand out over the sidewalk: hardly past the road's edge, where a van passes
const reach = (w, most) => Math.min(most, w.road + .25);

function awning(c, w, s0, s1, [sort, colour, second], floor) {
  const { m, far } = c, cloth = c.paint(colour), y1 = floor + 3.24, d = reach(w, sort === 'shingle' ? 1.4 : 1.2), over = Math.max(w.soil(s0, d), w.soil(s1, d), w.soil(s0, .1), w.soil(s1, .1)) + HEAD, up = [0, 1, 0], out = [w.e.ox, 0, w.e.oz]; if (d < .4) return;
  if (sort === 'flat') { const y = Math.max(floor + 2.82, over); w.ledge(s0, s1, y, y + .22, d, cloth); w.rect(s0, s1, y, y + .22, d, cloth, far); for (const x of w.even(s0, s1, 2.6, .2)) if (town.kit) town.kit.rod(w, [x, floor + 3.95, .02], [x, y + .22, d - .1]); else m.quad(w.at(x - .02, floor + 3.95, .02), w.at(x + .02, floor + 3.95, .02), w.at(x + .02, y + .22, d - .1), w.at(x - .02, y + .22, d - .1), DARK, up); return; }
  const roof = sort === 'shingle', top = roof ? floor + 3.95 : y1, bottom = Math.min(top - .2, Math.max(floor + (roof ? 2.95 : 2.78), over + .2)), hem = Math.min(bottom - .05, Math.max(over, bottom - .28)), line = sort === 'round' ? [[.1, top], [d * .55, top - .07], [d * .88, bottom + .2], [d, bottom]] : [[.1, top], [d, bottom]];
  const n = sort === 'stripe' ? Math.max(3, Math.round((s1 - s0) / .55)) | 1 : 1, other = second ? c.paint(second) : cloth;
  if (town.kit) return town.kit.awning(w, { s0, s1, top, bottom, hem, d, cloth, other, stripes: n, round: sort === 'round', solid: roof });
  for (let i = 0; i < n; i++) { const a = s0 + (s1 - s0) * i / n, b = s0 + (s1 - s0) * (i + 1) / n, k = i % 2 ? other : cloth;
    for (let j = 1; j < line.length; j++) { const [o0, u] = line[j - 1], [o1, v] = line[j]; m.quad(w.at(a, u, o0), w.at(b, u, o0), w.at(b, v, o1), w.at(a, v, o1), k, up); }
    w.rect(a, b, hem, bottom, d, shade(k, .92)); }
  m.quad(w.at(s0, top, .1), w.at(s1, top, .1), w.at(s1, bottom, d), w.at(s0, bottom, d), shade(cloth, .55), [0, -1, 0]); m.quad(w.at(s0, bottom, d - .01), w.at(s1, bottom, d - .01), w.at(s1, hem, d - .01), w.at(s0, hem, d - .01), shade(cloth, .5), [-out[0], 0, -out[2]]);
  for (const [x, k] of [[s0, -1], [s1, 1]]) for (let j = 1; j < line.length; j++) { const [o0, u] = line[j - 1], [o1, v] = line[j]; m.quad(w.at(x, u, o0), w.at(x, v, o1), w.at(x, hem, o1), w.at(x, hem, o0), shade(cloth, .85), [w.e.ux * k, 0, w.e.uz * k]); }
  far.quad(w.at(s0, top, .22), w.at(s1, top, .22), w.at(s1, hem, d), w.at(s0, hem, d), n > 1 ? cloth.map((v, i) => (v + other[i]) / 2) : cloth, up);
}

// ---- names
// x: along the wall, y: middle of the board, high and wide: the board; letters on it as large as fit, on two lines when long
function board(c, w, x, y, wide, high, off, text, colour, lit = false) {
  const k = readsAlong(w.e) ? 1 : -1, p = w.at(x, y, off); let lines = [text], h = high * .66;
  const room = wide - .24; if (textWidth(text) * h > room * 1.12 && text.includes(' ')) {
    const words = text.split(' '); let best = null; for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], t = Math.max(...l.map(textWidth)); if (!best || t < best.t) best = { l, t }; }
    const h2 = Math.min(high * .4, room / best.t); if (h2 > Math.min(h, room / textWidth(text))) { lines = best.l; h = h2; }
  }
  if (lines.length === 1) h = Math.min(h, Math.max(room / textWidth(text), h * .75));
  c.signs.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(w.e.ox, w.e.oz), wide, high, lines, h, room, colour, dark: bright(colour) > .55, lit, turn: k });
}
// boards differ from one shop to the next: in the colour of the front, dark, or pale with dark letters
const boardColour = (shop, frame) => shop.board ? rgb(shop.board) : [bright(frame) > .6 ? shade(frame, .5) : shade(frame, .85), [.17, .19, .20], [.90, .87, .78]][[...shop.name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 3];
function naming(c, w, q, frame, pier) {
  const { s, wall } = c.look, { shop, a, b, first } = q, { floor } = c; if (!shop.name || shop.kind === 'cinema') return;
  const blank = (s.floors || 1) === 1 || s.win === 'none' ? w.top + PARAPET - .5 - floor - GROUND : 0, wide = b - a;
  if (first) {
    if (shop.sign === 'wall') {                       // letters on the wall itself, larger where the wall over the shop is bare
      const high = blank > 1.1 ? Math.min(1.15, blank * .75) : .78, y = blank > 1.1 ? floor + GROUND + .15 + blank / 2 : floor + 3.72, k = blank > 1.1 ? shop.wall ? c.paint(shop.wall) : wall : pier; board(c, w, (a + b) / 2, y, Math.min(wide - .5, textWidth(shop.name) * high * .66 + .3), high, .05, shop.name, k, true);
    } else { const k = boardColour(shop, frame), x0 = a + .2, x1 = b - .2; w.ledge(x0, x1, floor + 3.3, floor + 4.1, .12, shade(k, .72)); w.rect(x0, x1, floor + 3.3, floor + 4.1, .22, k, c.far); town.kit?.signBoard(w, x0, x1, floor + 3.3, floor + 4.1, .12, shade(k, .72)); board(c, w, (x0 + x1) / 2, floor + 3.7, x1 - x0 - .1, .7, .135, shop.name, k, LATE.test(shop.kind)); }
  } else w.ledge(a + .2, b - .2, floor + 3.3, floor + 4.1, .12, shade(frame, .8));
  const d = reach(w, 1.25); if (first && shop.blade && d > .8) blade(c, w, a + .12, floor + 4.6, d, .8, shop.name, shade(frame, .8));
}
// A board at right angles to the wall, read from along the street
function blade(c, w, s, y, d, high, text, colour) {
  const { m } = c, { e } = w, a = w.at(s, 0, (d + .2) / 2); box(m, { c: [a[0], a[2]], L: .06, W: d - .2, a: Math.atan2(e.uz, e.ux) * 180 / Math.PI, y0: y, y1: y + high, color: shade(colour, .8) }, 0); w.ledge(s - .03, s + .03, y + high, y + high + .06, d, DARK);
  for (const k of [-1, 1]) { const p = [a[0] + e.ux * k * .045, y + high / 2, a[2] + e.uz * k * .045], words = text.split(' '), lines = words.length < 3 ? words : [words.slice(0, -1).join(' '), words.at(-1)], h = Math.min(high * .8 / lines.length * .72, (d - .3) / Math.max(...lines.map(textWidth)));
    c.signs.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(e.ux * k, e.uz * k), wide: d - .24, high: high - .06, lines, h, room: d - .3, colour, dark: bright(colour) > .55, lit: true }); }
}
// A cinema: the lit board over the doors and the tall sign with its letters one below the other
function marquee(c, p, w, q) {
  const { floor } = c, { a, b, shop } = q, d = reach(w, 1.5), y = Math.max(floor + 3, w.soil(a, d) + HEAD, w.soil(b, d) + HEAD), k = [.95, .92, .82], own = shop.front && c.paint(shop.front), edge = own || [.35, .30, .45], x0 = a + .3, x1 = b - .3;
  w.ledge(x0, x1, y, y + 1, d, edge); w.rect(x0, x1, y, y + 1, d, edge, c.far); c.m.glow = .1; w.rect(x0 + .1, x1 - .1, y + .1, y + .9, d + .02, k); c.m.glow = -1;
  board(c, w, (x0 + x1) / 2, y + .5, x1 - x0 - .3, .72, d + .035, shop.name, k, 'box');
  if (c.look.s.win === 'deco') {                    // steps of plain colour over the board, a window on each side
    const x = (a + b) / 2, y0 = y + 1.12, high = w.top - y0, red = edge, gold = [.86, .70, .36]; for (const [r, part, col, off] of [[2.9, .55, gold, .07], [2.1, .78, red, .09], [1.25, 1, gold, .11], [.85, .93, k, .13]]) w.rect(x - r, x + r, y0, y0 + high * part, off, col);
    for (const o of [-1, 1]) w.flush(x + o * (b - a) * .36, y0 + .35, 1.5, .95, 'cross', red);
  }
  const text = shop.tower; if (!text) return;
  const over = w.units.find(u => u.a <= (a + b) / 2 && u.b > (a + b) / 2), top = (over?.top > p.top + 2 ? over.top - .5 : p.top + PARAPET) + .1, low = y + 1.35, step = (top - low - .5) / text.length, x = (a + b) / 2, dark = own ? shade(own, .8) : [.36, .33, .46], out = Math.min(d, .55);
  w.ledge(x - .75, x + .75, low - .2, top, out, dark); w.rect(x - .75, x + .75, low - .2, top, out, dark, c.far); for (const o of [-1.05, .85]) w.ledge(x + o, x + o + .2, low + .6, top - .5, out * .6, shade(dark, 1.25));
  [...text].forEach((ch, i) => board(c, w, x, top - .4 - (i + .5) * step, 1.1, step * .96, out + .02, ch, dark, true));
}

// The wall round the corner: the shop's window goes on beside the corner, then plain windows, and the same top
function side(c, p, w) {
  const { s, side: wall, low, trim } = c.look, { floor, far, m } = c, y1 = floor + GROUND, base = s.sideWall ? wall : low, main = p.walls.find(v => v.shops), mid = main ? [(main.e.p[0] + main.e.q[0]) / 2, (main.e.p[1] + main.e.q[1]) / 2] : w.e.p;
  const dist = t => { const v = w.at(t, 0, 0); return Math.min(...p.walls.filter(v => v.shops).map(o => Math.min(Math.hypot(v[0] - o.e.p[0], v[2] - o.e.p[1]), Math.hypot(v[0] - o.e.q[0], v[2] - o.e.q[1])))); }, near = dist(0) < dist(w.L) ? 0 : 1, on = t => near ? w.L - t : t;
  w.rect(0, w.L, p.low, y1, 0, base, far); w.rect(0, w.L, y1, p.top, 0, wall, far);
  const shops = p.walls.filter(v => v.shops).flatMap(v => v.shops.map(q => ({ q, d: Math.min(...[q.a, q.b].map(t => { const g = v.at(t, 0, 0), h = w.at(on(0), 0, 0); return Math.hypot(g[0] - h[0], g[2] - h[2]); })) }))).sort((a, b) => a.d - b.d), shop = w.sideShop || shops[0]?.q.shop || {};
  if (s.arcade) {                                  // the arches of the front go on round the corner
    const q = { a: 0, b: w.L, shop: { ...shops[0]?.q.shop, name: '', ...w.sideShop }, first: !!w.sideShop }; shopFront(c, p, w, q); upper(c, w, .25, w.L - .25, [q], 1); const crown = w.units?.[0]?.top;
    w.ledge(0, w.L, y1 - .06, y1 + .1, .1, trim, false); if (crown) w.slab(0, w.L, p.top, crown, wall, trim); cornice(c, w, 0, w.L, crown || p.top + PARAPET - .17, s.cornice); return;
  }
  const holes = [], f = clamp(w.soil(w.L / 2, .3), floor - .7, floor + .8), frame = shop.front ? rgb(shop.front) : shade(trim, .8), wide = Math.min(3.2, w.L * .4);
  const add = (t0, t1, y0, y2) => { const [u, v] = [on(t0), on(t1)].sort((a, b) => a - b); if (w.soil((u + v) / 2, .3) > y0 - .2) return; holes.push({ s0: u, s1: v, y0, y1: y2, deep: .22, fill: (W, o) => { pane(c, W, o.s0, o.s1, o.y0, o.y1, -.22, shop); W.rect((u + v) / 2 - .04, (u + v) / 2 + .04, o.y0, o.y1, -.18, frame); W.rect(u, v, o.y1 - .55, o.y1 - .48, -.18, frame); town.kit?.frame(W, o, -.22, frame, trim); } }); };
  if (w.corner && w.L > 1.7) add(w.L / 2 - Math.min(1.3, w.L / 2 - .3), w.L / 2 + Math.min(1.3, w.L / 2 - .3), floor + .2, floor + 3.1); else if (w.L > 4) add(.5, .5 + wide, floor + .65, floor + 3.1);
  for (let t = wide + 3; t < w.L - 2; t += 4.3) add(t - .7, t + .7, floor + 1.15, floor + 2.75);
  w.rect(0, w.L, p.low, floor + .3, 0, shade(base, .85)); w.holed(0, w.L, floor + .3, y1, base, holes, shade(base, .75));
  for (const h of holes) w.ledge(h.s0 - .1, h.s1 + .1, h.y1, h.y1 + .16, .06, trim, false);
  const places = s.column ? holes.map(h => (h.s0 + h.s1) / 2).sort((a, b) => a - b) : null, crown = w.units?.[0]?.top; upper(c, w, .3, w.L - .3, null, 1.45, 0, w.L, places); w.ledge(0, w.L, y1 - .06, y1 + .1, .1, trim, false);
  if (places) columns(c, w, between(places, w.L), p.top - .15); if (crown) w.slab(0, w.L, p.top, crown, wall, trim); cornice(c, w, 0, w.L, crown || p.top + PARAPET - .17, s.cornice); if (s.quoin) quoins(c, w, 0, w.L, shops[0]?.q.shop.style === 'windows' ? floor + .7 : y1 + .2, p.top - .35);
  const first = !w.corner && holes[0]; if (first && shop.name && shop.kind !== 'cinema') { board(c, w, (first.s0 + first.s1) / 2, floor + 3.7, Math.min(w.L - .6, Math.max(wide, 3.6)), .7, .06, shop.name, shop.sign === 'wall' ? base : boardColour(shop, frame), LATE.test(shop.kind)); }
  if (first && shop.awning && shop.awning[0] !== 'flat') awning(c, w, first.s0 - .1, first.s1 + .1, shop.awning, floor);
}

// ---- what stands before a shop, between the wall and the walking line of the sidewalk; left out where there is no room
function furnish(c, walls) {
  const { m } = c, slots = walls.flatMap(w => w.shops.flatMap(q => [[w, q.a + .55], [w, q.b - .55]])).filter(([w, s]) => s > .4 && s < w.L - .4), list = c.look.s.out || [], used = new Set();
  // free: clear of the roads on every side (a corner has two), and of the sidewalk's walking line
  const SIZE = { tree: [1.05, .6], bench: [.42, .85], planter: [.42, .55], barrel: [.4, .45], board: [.45, .35] };
  const free = ([w, s], item) => { const [o, r] = SIZE[item] || [.5, .5], out = item === 'tree' ? Math.min(o, w.gap - .5) : o; return [[0, r], [0, -r], [Math.min(r, .42), 0], [-.2, 0]].every(([l, t]) => { const p = w.at(s + t, 0, out + l), g = c.street(p[0], p[2]); return g.gap > .06; }); };
  list.forEach((item, i) => {
    const want = (i + .5) / list.length * slots.length - .5, at = slots.map((q, k) => [Math.abs(k - want), k]).sort((a, b) => a[0] - b[0]).find(([, k]) => !used.has(k) && free(slots[k], item))?.[1]; if (at === undefined) return; used.add(at);
    const [w, s] = slots[at], room = w.gap, turn = Math.atan2(w.e.uz, w.e.ux) * 180 / Math.PI, y = w.soil(s, .5);
    const put = (ds, o, L, W, y0, y1, color, a = turn) => { const p = w.at(s + ds, 0, o); box(m, { c: [p[0], p[2]], L, W, a, y0: y + y0, y1: y + y1, color }, 0); };
    const bush = (o, r, y0, y1, k) => { const p = w.at(s, 0, o), at = j => [p[0] + Math.cos(j * Math.PI / 3 + s) * r, y + y0 + (y1 - y0) * .4, p[2] + Math.sin(j * Math.PI / 3 + s) * r], tip = [p[0], y + y1, p[2]], foot = [p[0], y + y0, p[2]]; for (let j = 0; j < 6; j++) { const a = at(j), b = at(j + 1), d = [(a[0] + b[0]) / 2 - p[0], .4, (a[2] + b[2]) / 2 - p[2]]; m.tri(a, b, tip, k, d); m.tri(a, b, foot, shade(k, .75), [d[0], -.4, d[2]]); } };
    const leaf = LEAF[(i + Math.round(s)) % LEAF.length];
    if (town.kit) { if (room > ({ planter: .75, barrel: .75, tree: 1.25 }[item] || .8)) town.kit[item === 'tree' ? 'streetTree' : 'street'](c, w, s, leaf, item); return; }
    if (item === 'planter' && room > .75) { put(0, .42, .9, .55, -.2, .5, [.63, .62, .58]); bush(.42, .42, .42, 1.05, leaf); }
    else if (item === 'barrel' && room > .75) { put(0, .4, .56, .56, -.2, .52, WOOD); put(0, .4, .6, .6, .3, .36, DARK, turn); bush(.4, .38, .45, 1.1, leaf); }
    else if (item === 'bench' && room > .8) { put(0, .42, 1.6, .42, .4, .47, WOOD); put(0, .22, 1.6, .06, .5, .88, WOOD); for (const k of [-.65, .65]) put(k, .4, .07, .4, -.2, .4, DARK); }
    else if (item === 'board' && room > .8) { const a = w.at(s, 0, .45), { e } = w; for (const k of [-1, 1]) { const q = (o, l, h) => [a[0] + e.ux * (o * k) + e.ox * l, y + h, a[2] + e.uz * (o * k) + e.oz * l]; m.quad(q(.26, -.28, 0), q(.26, .28, 0), q(.02, .28, .98), q(.02, -.28, .98), WOOD, [e.ux * k, .2, e.uz * k]); m.quad(q(.25, -.22, .16), q(.25, .22, .16), q(.055, .22, .9), q(.055, -.22, .9), [.15, .18, .17], [e.ux * k, .2, e.uz * k]); for (const h of [.4, .58, .72]) m.quad(q(.29 - .24 * h, -.15, h), q(.29 - .24 * h, .15, h), q(.28 - .24 * h, .15, h + .05), q(.28 - .24 * h, -.15, h + .05), CREAM, [e.ux * k, .2, e.uz * k]); } }
    else if (item === 'tree' && room > 1.25) tree(c, w, s, leaf);
  });
}
// a slim street tree: its crown starts above head height and stays off the road
function tree(c, w, s, leaf) {
  const o = Math.min(1.05, w.gap - .5), p = w.at(s, 0, o), y = w.soil(s, o), n = 8, r = Math.min(1.15, c.street(p[0], p[2]).gap + c.street(p[0], p[2]).walk - .15), size = 1 + ((Math.round(s * 13) % 5) - 2) * .07, rings = [[2.7, .35], [3.3, .85], [4.7, 1], [6.3, .86], [7.6, .5], [8.4, .04]].map(([h, k]) => [h * size, k * r]);
  box(c.m, { c: [p[0], p[2]], L: .2, W: .2, a: 20, y0: y - .3, y1: y + 3.4, color: [.42, .37, .31] }, 0); box(c.m, { c: [p[0], p[2]], L: .8, W: .8, a: 0, y0: y - .2, y1: y + .06, color: [.40, .33, .26] }, 0);
  const at = (q, [h, R], i) => { const j = q % n; const a = (j + i * .5) * Math.PI * 2 / n + s, k = R * (1 + .16 * Math.sin(j * 2.4 + i * 1.7 + s)), push = clamp(k, 0, r); return [p[0] + Math.cos(a) * push, y + h + .22 * Math.sin(j * 3.1 + i), p[2] + Math.sin(a) * push]; };
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) { const a = at(j, rings[i - 1], i - 1), b = at(j + 1, rings[i - 1], i - 1), d = at(j, rings[i], i), e = at(j + 1, rings[i], i), k = shade(leaf, .86 + .28 * (i / 5) + .06 * Math.sin(j * 4 + i)), to = q => [(q[0][0] + q[1][0] + q[2][0]) / 3 - p[0], .05, (q[0][2] + q[1][2] + q[2][2]) / 3 - p[2]]; for (const m of i === 1 ? [c.m] : [c.m, c.far]) { m.tri(a, b, d, k, to([a, b, d])); m.tri(b, e, d, shade(k, .94), to([b, e, d])); } }
}
// The sign of a house that is a shop: a small board beside the door, or with `signFront` on the wall its record calls the front
export function houseSign(c, w) {
  const { front, shops, signFront } = c.plan.store || {}, shop = shops?.[0], a = front * Math.PI / 180, to = v => v.e.ox * Math.sin(a) - v.e.oz * Math.cos(a); c.signs = [];
  if (signFront && w && to(w) < .8) w = c.parts.flatMap(p => p.walls).filter(v => to(v) > .8).sort((p, q) => q.L - p.L)[0] || w; if (!shop?.name || !w) return c.signs;
  const tight = signFront && w.L < 10, wide = Math.min(tight ? w.L * .42 : w.L - .6, 3.4), x = tight ? w.L - wide / 2 - .2 : w.L / 2; if (wide > 1.5) {   // tight: clear of the porch
    // low eaves would hide it on the wall: there it hangs from their edge
    const off = signFront && c.plan.store.floors === 1 ? .7 : .12, p = w.at(x, 0, off - .05); if (off > .5) box(c.m, { c: [p[0], p[2]], L: wide, W: .1, a: Math.atan2(w.e.uz, w.e.ux) * 180 / Math.PI, y0: c.floor + 2.5, y1: c.floor + 3.02, color: WOOD }, 0); else w.ledge(x - wide / 2, x + wide / 2, c.floor + 2.5, c.floor + 3.02, off, WOOD);
    board(c, w, x, c.floor + 2.76, wide - .08, .44, off + .015, shop.name, CREAM, true);
  }
  return c.signs;
}
