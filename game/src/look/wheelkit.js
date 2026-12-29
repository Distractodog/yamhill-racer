// Wheels for the detailed look, of any vehicle: a tyre with rounded shoulders, sidewall and tread, the dark barrel and the
// brake disc behind the spokes, and a rim in the Garage's wheel colour. The two geometries take the places of the old ones
// (spin.children[0] and [1]), along x with the outer face at side (±1).
//   wheelGeometry({ r, w, rim: rim radius, tread: 'road' | 'block' | 'bike', style, spokes, side, disc, both })
import { Parts } from './partskit.js';
import { TREADS } from './vehiclepaint.js';

const TYRE = '#1d1e22', arc = (cr, cx, rad, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cr + rad * Math.cos(a), cx + rad * Math.sin(a)]; }), H = Math.PI / 2;
const kept = new Map();
// the other side's wheel is the same one turned half round the upright
const turned = g => { const o = new g.constructor(); for (const [name, a] of Object.entries(g.attributes)) { if (name !== 'position' && name !== 'normal' && name !== 'rest') { o.setAttribute(name, a); continue; } const b = a.clone(), k = b.array, step = b.itemSize; for (let i = 0; i < k.length; i += step) { k[i] = -k[i]; k[i + 2] = -k[i + 2]; } o.setAttribute(name, b); } o.setIndex(g.index); return own(o); };
const own = g => { g.clone2 = () => { const c = new g.constructor(); for (const [name, a] of Object.entries(g.attributes)) c.setAttribute(name, a); c.setIndex(g.index); return c; }; return g; };
export function wheelGeometry({ side = 1, ...spec }) { const id = JSON.stringify(spec), k = id + side; let g = kept.get(k); if (!g) { g = kept.get(id + 1); if (!g) kept.set(id + 1, g = build(spec)); if (side < 0) kept.set(k, g = { tyre: turned(g.tyre), rim: turned(g.rim) }); } return { tyre: g.tyre.clone2(), rim: g.rim.clone2() }; }
function build({ r, w, rim, tread = 'road', style = 'twin', spokes = 10, disc = .74, both = false, light = false, crown = 0, shoulder = .22, lugs = 0, knobs = 0, deep = .11, fat = 1, hollow = false, through = false, fine = 52 }) {
  through = through && light; if (light && hollow && !through) disc = .74;                                 // (no brake of its own stands in it)
  const t = new Parts('#1f2025'), k = new Parts(), hw = w / 2, wall = r - rim, seg = light ? 24 : fine, S = Math.min(wall * .5, w * shoulder), n = light ? 2 : 5, [v0, v1] = TREADS[tread], flat = v0 + .004;
  // tyre: bead, bulging wall, round shoulder, tread; bikes: round all the way across
  let prof, wallAt;
  if (tread === 'bike') { const h = r - crown, cx = 0, half = []; for (let i = 0; i <= (light ? 5 : 11); i++) { const a = i / (light ? 5 : 11) * H * .985; half.push([h - (h - rim) * 0 + (r - h) * Math.cos(a), cx + hw * Math.sin(a)]); }
    const low = [[rim + (h - rim) * .45, hw * .97], [rim + .004, hw * .80]], up = [...half, ...low]; prof = [...up.slice(1).reverse().map(([a, x]) => [a, -x]), ...up]; wallAt = hw * .8; }
  else { const half = [[r, 0], [r, (hw - S) * .55], ...arc(r - S, hw - S, S, 0, H * .92, n), [rim + wall * .48, hw * 1.0 + .002], [rim + wall * .20, hw - .006], [rim + .006, hw - .012]]; prof = [...half.slice(1).reverse().map(([a, x]) => [a, -x]), ...half]; wallAt = hw - .012; }
  const reach = tread === 'bike' ? hw : hw - S * .25, v = prof.map(([a, x]) => { const q = a < r - (tread === 'bike' ? (r - rim) * .55 : S * .8) ? 0 : 1; return q ? v0 + (v1 - v0) * (.5 + .5 * Math.max(-1, Math.min(1, x / reach))) : x < 0 ? v0 : v1; });
  t.turned(prof, seg, TYRE, 'rubber', { hard: .2, v, turns: Math.round(r * (tread === 'block' ? 34 : 38)) });
  if (!light && tread !== 'bike') for (const q of [.34, .62]) for (const s of both ? [1, -1] : [1]) t.turned([[rim + wall * q - .004, s * (hw - .001)], [rim + wall * q, s * (hw + .0035)], [rim + wall * q + .004, s * (hw - .001)]][s < 0 ? 'slice' : 'reverse'](), seg, '#15161a', 'rubber', { hard: -1 });
  const lug = (a, x, wide, high, long, lean = 0) => { const c = Math.cos(a), s = Math.sin(a), P = (dx, dr, da) => { const R = r - .012 + dr, b = a + da + lean * dx, C = Math.cos(b), Q = Math.sin(b); return [x + dx, R * C, R * Q]; }, X = wide / 2, L = long / r / 2, q = .8, top = [[-X * q, L * q], [X * q, L * q], [X * q, -L * q], [-X * q, -L * q]].map(([dx, da]) => P(dx, high, da)), foot = [[-X, L], [X, L], [X, -L], [-X, -L]].map(([dx, da]) => P(dx, -.006, da)), out = [0, c, s];
    t.paint('#1a1b1e', 'rubber'); t.put(top[0], top[1], top[2], out, out, out); t.put(top[0], top[2], top[3], out, out, out); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, o = i % 2 ? [i === 1 ? 1 : -1, c * .25, s * .25] : [0, -s * (i ? -1 : 1), c * (i ? -1 : 1)]; t.put(foot[i], foot[j], top[j], o, o, o); t.put(foot[i], top[j], top[i], o, o, o); } };
  if (lugs && !light) for (let i = 0; i < lugs; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? .5 : 0)) / lugs * Math.PI * 2; lug(a, s * (hw - S * .75), S * 1.5, .034, r * 3.1 / lugs, s * .5); }
  if (knobs) { const rows = light ? knobs >> 1 : knobs; for (let i = 0; i < rows; i++) { const a = i / rows * Math.PI * 2, b = (i + .5) / rows * Math.PI * 2, L = r * 3.0 / rows; lug(a, 0, w * .34, .012, L); for (const s of [-1, 1]) { lug(b, s * w * .27, w * .20, .010, L); lug(a, s * w * .43, w * .13, -.004, L); } } }
  // inside: the barrel, a dark back, the brake
  const inner = rim * .985, D = both ? 0 : 1, open = style === 'wire' || style === 'cast';
  // (plates in narrow rings: wheelblur.js takes one long triangle from hub to rim for a spoke)
  const rings = ([a, x], [b, y]) => { const n = Math.max(1, Math.ceil(Math.abs(a - b) / r / .09)); return Array.from({ length: n + 1 }, (_, i) => [a + (b - a) * i / n, x + (y - x) * i / n]); };
  if (!open) { t.turned([[inner, -hw + .02], [inner, hw - .03]].reverse(), light ? 20 : 40, '#24262b', 'iron'); if (!through) t.turned(rings([inner, -hw + .02], [.001, -hw + .03]), light ? 20 : 40, '#0b0c0e', 'dark'); if (!hollow) t.turned(rings([inner, hw - deep - .03], [.001, hw - deep - .035]), light ? 16 : 32, '#0d0e10', 'dark'); }
  if (disc && !open) { const x = hw - deep - .012, R = rim * disc; t.turned([[R, x - .012], ...rings([R, x], [R * .56, x]), ...rings([R * .54, x + .012], [.001, x + .012])], light ? 20 : 44, '#8d9297', 'steel', { hard: .9 }); if (!light) for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, q = R * (i % 2 ? .86 : .70), c = [x + .0008, q * Math.cos(a), q * Math.sin(a)]; t.paint('#26282b', 'iron'); const e = .0055, P = [0, 1, 2, 3, 4, 5].map(j => [c[0], c[1] + e * Math.cos(j * Math.PI / 3), c[2] + e * Math.sin(j * Math.PI / 3)]); for (let j = 1; j < 5; j++) t.put(P[0], P[j], P[j + 1], [1, 0, 0], [1, 0, 0], [1, 0, 0]); } }
  // rim
  const P = (q, a, x) => [x, q * Math.cos(a), q * Math.sin(a)], face = hw + (style === 'steel' ? -.004 : .002);
  const lip = s => k.turned([[rim * .90, s * (hw - deep * .9)], [rim * .905, s * (hw - .034)], [rim * .93, s * (hw - .012)], [rim * .965, s * (hw - .002)], [rim * 1.0, s * (hw - .003)], [rim * 1.022, s * (hw - .014)]][s < 0 ? 'slice' : 'reverse'](), seg, null, 'alloy', { hard: .2 });
  // a spoke of rounded section from radius q0 to q1 (shares of the rim), angles a0 → a1, half widths b0 → b1, axial heights x0 → x1
  const spoke = (q0, a0, x0, b0, q1, a1, x1, b1, thick = .026, s = 1) => {
    const steps = light ? 1 : 3, ring = i => { const e = i / steps, a = a0 + (a1 - a0) * e, q = rim * (q0 + (q1 - q0) * e), x = x0 + (x1 - x0) * e * e * (3 - 2 * e), b = b0 + (b1 - b0) * e, h = thick * (1 - .25 * e), c = Math.cos(a), t2 = Math.sin(a); const at = (d, y) => [s * (x + y), q * c - d * t2, q * t2 + d * c]; return [at(-b, -h), at(-b, -h * .3), at(-b * .62, 0), at(b * .62, 0), at(b, -h * .3), at(b, -h)]; };
    const R = Array.from({ length: steps + 1 }, (_, i) => ring(i)), dir = (() => { const c = Math.cos(a0), t2 = Math.sin(a0), o = d => [0, -d * t2, d * c]; return [o(-1), [s * .55, ...o(-.83).slice(1)], [s * .97, ...o(-.24).slice(1)], [s * .97, ...o(.24).slice(1)], [s * .55, ...o(.83).slice(1)], o(1)]; })();
    for (let i = 0; i < steps; i++) for (let j = 0; j < 5; j++) { const A = R[i], B = R[i + 1]; k.put(A[j], A[j + 1], B[j + 1], dir[j], dir[j + 1], dir[j + 1]); k.put(A[j], B[j + 1], B[j], dir[j], dir[j + 1], dir[j]); } };
  const hub = (q, x, s = 1) => k.turned([[rim * q * 1.15, s * (x - .05)], [rim * q, s * (x - .008)], [rim * q * .82, s * x], [rim * .10, s * x], [rim * .095, s * (x + .006)], [.001, s * (x + .008)]][s < 0 ? 'reverse' : 'slice'](), light ? 12 : 30, null, 'alloy', { hard: .75 });
  const nuts = (count, q, x, s = 1) => { if (!light) for (let i = 0; i < count; i++) { const a = (i + .5) / count * Math.PI * 2; t.tube(P(rim * q, a, s * (x - .012)), P(rim * q, a, s * (x + .008)), .0095, '#54585e', 'steel', { seg: 6, bevel: .002 }); } };
  k.paint(null, 'alloy');
  for (const s of both ? [1, -1] : [1]) {
    if (style !== 'wire' && style !== 'cast' && style !== 'plate') lip(s);
    k.paint(null, 'alloy'); const hx = hw - .026, out = hw - .012, all = Math.PI * 2 / spokes;
    if (style === 'twin') { for (let i = 0; i < spokes; i++) for (const e of [-1, 1]) spoke(.20, i * all + e * all * .10, hx, .016 * fat, .93, i * all + e * all * .22, out, .013 * fat, .03, s); hub(.27, hx + .002, s); nuts(5, .175, hx, s); }
    else if (style === 'y') { for (let i = 0; i < spokes; i++) { spoke(.18, i * all, hx, .034 * fat, .56, i * all, hx + .006, .024 * fat, .03, s); k.paint(null, 'alloy'); for (const e of [-1, 1]) spoke(.53, i * all + e * .02, hx + .006, .017 * fat, .94, i * all + e * all * .27, out, .015 * fat, .026, s); } hub(.27, hx + .002, s); nuts(5, .175, hx, s); }
    else if (style === 'five') { for (let i = 0; i < spokes; i++) spoke(.2, i * all, hx, .045 * fat, .93, i * all, out, .032 * fat, .034, s); hub(.28, hx + .002, s); nuts(5, .175, hx, s); }
    else if (style === 'multi') { for (let i = 0; i < spokes; i++) spoke(.2, i * all, hx, .017 * fat, .93, i * all, out, .013 * fat, .03, s); hub(.27, hx + .002, s); nuts(5, .175, hx, s); }
    else if (style === 'beadlock') { const x = hw - .03; for (let i = 0; i < spokes; i++) spoke(.24, i * all, x - .02, .05 * fat, .92, i * all, x, .038 * fat, .045, s); hub(.34, x - .012, s); nuts(8, .235, x - .012, s);
      k.turned([[rim * .86, s * (hw - .02)], [rim * .87, s * (hw + .010)], [rim * 1.03, s * (hw + .010)], [rim * 1.05, s * (hw - .006)]][s < 0 ? 'slice' : 'reverse'](), seg, null, 'alloy', { hard: .8 }); if (!light) for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; t.tube(P(rim * .955, a, s * (hw + .004)), P(rim * .955, a, s * (hw + .018)), .011, '#6a6e74', 'steel', { seg: 6, bevel: .002 }); } }
    else if (style === 'plate') {      // a tank's road wheel: rubber round a dished steel plate with bolts and lightening holes
      k.turned([[rim * 1.0, s * (hw - .03)], [rim * .99, s * (hw + .004)], [rim * .90, s * (hw + .004)], [rim * .84, s * (hw - .045)], [rim * .40, s * (hw - .030)], [rim * .34, s * (hw + .010)], [rim * .20, s * (hw + .016)], [.001, s * (hw + .018)]][s < 0 ? 'reverse' : 'slice'](), seg, null, 'armour', { hard: .86 });
      if (!light) { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; t.tube(P(rim * .27, a, s * (hw + .008)), P(rim * .27, a, s * (hw + .026)), .014, '#3b3d38', 'worn', { seg: 6, bevel: .003 }); } for (let i = 0; i < spokes; i++) { const a = (i + .5) * all; t.tube(P(rim * .62, a, s * (hw - .05)), P(rim * .62, a, s * (hw - .034)), rim * .085, '#0c0d0c', 'dark', { seg: 16, bevel: .001 }); } } }
  }
  // Bikes: rims open from side to side
  if (open) {
    const bed = hw * .62; k.turned([[rim * 1.03, -bed], [rim * 1.0, -bed - .004], [rim * .955, -bed + .002], [rim * .935, -bed * .55], [rim * .925, 0], [rim * .935, bed * .55], [rim * .955, bed - .002], [rim * 1.0, bed + .004], [rim * 1.03, bed]].reverse(), seg, null, 'alloy', { hard: .3 }); k.turned([[rim * 1.03, -bed], [rim * 1.03, bed]], seg, null, 'alloy');
    if (style === 'cast') { const hubR = .05, x = Math.min(.036, bed * .7); k.tube([-bed * .95, 0, 0], [bed * .95, 0, 0], hubR, null, 'alloy', { seg: light ? 12 : 28 }); k.paint(null, 'alloy'); for (let i = 0; i < spokes; i++) { const a = i * Math.PI * 2 / spokes; for (const s of [1, -1]) { spoke(hubR * .8 / rim, a + .16, x, .017, .95, a, x * .62, .011, x * .98, s); if (!light) spoke(hubR * .8 / rim, a + .16, x, .012, .95, a + .30, x * .62, .009, x * .98, s); } } }
    else { k.tube([-.05, 0, 0], [.05, 0, 0], .022, null, 'alloy', { seg: 16 }); for (const s of [1, -1]) k.tube([s * .034, 0, 0], [s * .046, 0, 0], .042, null, 'alloy', { seg: 20, bevel: .003 }); const N = light ? 12 : spokes; for (let i = 0; i < N; i++) { const s = i % 2 ? 1 : -1, a = i / N * Math.PI * 2, b = a + (i % 4 < 2 ? 1 : -1) * .42; t.tube([s * .040, .038 * Math.cos(b), .038 * Math.sin(b)], [s * .008, rim * .93 * Math.cos(a), rim * .93 * Math.sin(a)], .0024, '#b9bec4', 'steel', { open: true, seg: light ? 3 : 5 }); } }
  }
  return { tyre: own(t.geometry()), rim: own(k.geometry()) };
}
