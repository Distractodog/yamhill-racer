// The campus's plain buildings (campus.js parts) in the detailed look: the same walls, windows, doors, roofs and porches,
// but openings are openings, roofs have thickness, and every surface knows what it is made of. All sizes that stand for
// something solid or lit are today's (campusmodel.js); small trims come from campustrims.js.
import { edges, partPts, inPoly } from '../campus.js';
import { cap, grow } from '../campusmodel.js';
import { frame, glazing, reveal, trace, wall } from '../campusdeco.js';
import { of, tone } from './campuskit.js';

const D2R = Math.PI / 180, WHITE = of([0.90, 0.89, 0.85], 10), STONE = of([0.84, 0.81, 0.73], 11), DARK = of([0.23, 0.22, 0.21], 10);
// what each building is made of: [wall, its upper part, roof, frame colour, depth of its windows]
const BOARDS = 1, BRICK = 2, RENDER = 3, METAL = 5, SHINGLE = 6, FELT = 7, UPRIGHT = 9, TRIM = 10, CONCRETE = 11;
function made(b, part) {
  const n = b.name || '', c = part.wall || [1, 1, 1], tan = c[0] > c[1] * 1.18 && c[0] > c[2] * 1.3;
  if (n === 'Main Building' || n === 'Entrance steps' || n === '') return part.name === 'chapel' ? [BRICK, BRICK, SHINGLE, WHITE, .24] : tan ? [BRICK, BRICK, FELT, WHITE, .2] : [RENDER, RENDER, FELT, WHITE, .16];
  if (/^Barn/.test(n)) return [UPRIGHT, UPRIGHT, METAL, WHITE, .07];
  if (/shed|utility/i.test(n)) return [METAL, METAL, METAL, WHITE, .07];
  if (/bleachers|grandstand/.test(n)) return [CONCRETE, CONCRETE, METAL, WHITE, .1];
  if (/^Heron/.test(n)) return [BOARDS, BOARDS, METAL, WHITE, .1];
  if (/^Dragon/.test(n)) return [BOARDS, BOARDS, SHINGLE, WHITE, .1];
  if (/^Staff/.test(n)) return [BOARDS, BOARDS, SHINGLE, WHITE, .09];
  if (/^West building/.test(n)) return [RENDER, RENDER, SHINGLE, WHITE, .14];
  if (/Museum|Aviation/.test(n)) return [RENDER, RENDER, FELT, of([0.30, 0.32, 0.34], 10), .35];
  if (/kitchen/i.test(n)) return [RENDER, RENDER, FELT, WHITE, .14];
  if (/flag/i.test(n)) return [TRIM, TRIM, TRIM, WHITE, .1];
  return [RENDER, RENDER, FELT, WHITE, .12];
}
const facing = (es, way) => { let best = null, dot = .72; for (const e of es) { const d = e.ox * way[0] + e.oz * way[1]; if (d > dot) { dot = d; best = e; } } return best; };

// where a wall's windows are (campusmodel.js windowsOn and baysOn): { s, y0, y1, w, lit: the place that decides about its light }
function windowsOf(e, part, floor, ground, top, bayed) {
  const w = part.win, list = [];
  if (bayed) {
    const bay = w.bays, W = bay.w || Math.min(w.w, 1.55), H = bay.h || w.h, first = !bay.anchor || Math.hypot(e.p[0] - bay.anchor[0], e.p[1] - bay.anchor[1]) <= Math.hypot(e.q[0] - bay.anchor[0], e.q[1] - bay.anchor[1]);
    const from = .4, to = e.L - .2, every = bay.every || w.every, n = Math.max(0, Math.floor((to - from) / every)), s0 = from + Math.max(0, (to - from - (n - 1) * every) / 2);
    for (let i = 0; i < n; i++) { const at = s0 + i * every; if (at <= W * .5 || at >= to - W * .4) continue; const s = first ? at : e.L - at, g = ground(e.p[0] + e.ux * s + e.ox * 1.2, e.p[1] + e.uz * s + e.oz * 1.2);
      for (let r = 0; r < w.rows; r++) { const y0 = floor + r * w.sh + w.sill, y1 = y0 + H; if (y1 > top - .35 || y0 < g + .3) continue; list.push({ s, y0, y1, w: W, lit: [e.p[0] + e.ux * s + e.ox * .045, y0, e.p[1] + e.uz * s + e.oz * .045] }); } }
    return list;
  }
  const n = Math.floor((e.L - 2 * w.margin) / w.every) + 1; if (n < 1 || e.L < w.w + 2 * w.margin) return list;
  const s0 = (e.L - (n - 1) * w.every) / 2;
  for (let i = 0; i < n; i++) {
    const s = s0 + i * w.every, g = ground(e.p[0] + e.ux * s + e.ox * 1.5, e.p[1] + e.uz * s + e.oz * 1.5), r0 = w.basementRows ? -w.basementRows : w.below ? -Math.floor(Math.max(0, floor - g - .4) / w.sh) : 0;
    for (let r = r0; r < w.rows; r++) { const y0 = floor + r * w.sh + w.sill, y1 = y0 + w.h; if (y1 > top - .4 || y0 < g + .3) continue; list.push({ s, y0, y1, w: w.w, lit: [e.p[0] + e.ux * s + e.ox * .05, y0, e.p[1] + e.uz * s + e.oz * .05] }); }
  }
  return list;
}
// pointed windows of the chapel: the narrow one at one end of the row
function pointedOf(e, w, floor, top, fixed) {
  const n = fixed || Math.max(1, Math.floor((e.L - 2 * w.margin) / w.every) + 1), step = fixed ? e.L / (n + .4) : w.every, s0 = (e.L - (n - 1) * step) / 2, list = []; let lancet = -1, best = -1e9;
  if (w.lancet && !fixed) for (let i = 0; i < n; i++) { const s = s0 + i * w.every, d = (e.p[0] + e.ux * s) * w.lancet[0] + (e.p[1] + e.uz * s) * w.lancet[1]; if (d > best) { best = d; lancet = i; } }
  for (let i = 0; i < n; i++) { const small = i === lancet, W = small ? w.w * .62 : w.w, H = small ? w.h * .86 : w.h, s = s0 + i * step, y0 = floor + w.sill; if (y0 + H > top - .25) continue; list.push({ s, y0, y1: y0 + H, w: W, i, lit: [e.p[0] + e.ux * s + e.ox * .04, y0, e.p[1] + e.uz * s + e.oz * .04] }); }
  return list;
}
const STAINED = [[0.22, 0.32, 0.48], [0.32, 0.40, 0.36], [0.42, 0.30, 0.28], [0.28, 0.34, 0.42]];
// The pointed head: the opening is cut square to the top and its corners are filled with brick, in the wall's own plane
function pointedWindow(m, F, q, deep, brick, far) {
  const a = q.s - q.w / 2, b = q.s + q.w / 2, y0 = q.y0 - F.y0, y1 = q.y1 - F.y0, H = y1 - y0, spring = y0 + H * .66, steps = far ? 3 : 7, c = q.s, out = F.out, W = q.w / 2;
  // two arcs that meet in the point
  const R = (W * W + (y1 - spring) ** 2) / (2 * W), arc = Array.from({ length: steps + 1 }, (_, i) => { const y = spring + (y1 - spring) * i / steps, x = Math.sqrt(Math.max(0, R * R - (y - spring) ** 2)) - (R - W); return [Math.max(0, x), y]; });
  for (const k of [-1, 1]) for (let i = 0; i < steps; i++) {
    const [x, y] = arc[i], [u, v] = arc[i + 1], e = c + W * k; m.quad(F.at(e, y, 0), F.at(c + x * k, y, 0), F.at(c + u * k, v, 0), F.at(e, v, 0), brick, out);
    const side = [-F.u[0] * k, -.6, -F.u[1] * k]; m.quad(F.at(c + x * k, y, 0), F.at(c + u * k, v, 0), F.at(c + u * k, v, -deep), F.at(c + x * k, y, -deep), tone(brick, .72), side);
  }
  for (const k of [-1, 1]) m.quad(F.at(c + W * k, y0, 0), F.at(c + W * k, spring, 0), F.at(c + W * k, spring, -deep), F.at(c + W * k, y0, -deep), tone(brick, .8), [-F.u[0] * k, 0, -F.u[1] * k]);
  m.quad(F.at(a, y0, 0), F.at(b, y0, 0), F.at(b, y0, -deep), F.at(a, y0, -deep), STONE, [0, 1, 0]);
  m.pane(q.lit); const col = STAINED[q.i % 4]; m.quad(F.at(a, y0, -deep), F.at(b, y0, -deep), F.at(b, spring, -deep), F.at(a, spring, -deep), col, out);
  for (let i = 0; i < steps; i++) { const [x, y] = arc[i], [u, v] = arc[i + 1]; if (u < 1e-4) m.tri(F.at(c - x, y, -deep), F.at(c + x, y, -deep), F.at(c, v, -deep), col, out); else m.quad(F.at(c - x, y, -deep), F.at(c + x, y, -deep), F.at(c + u, v, -deep), F.at(c - u, v, -deep), col, out); }
  m.glow = -1; if (!far) { trace.on?.pointed(F, c, W, y0, spring, arc, -deep); trace.on?.sill(F, { a, b, y0, y1 }, 0); }
}
const doorKind = (b, d) => /^Barn/.test(b.name) ? 'barn' : d.w >= 1.5 ? 'double' : 'single';
// doors: a leaf (or two) set back in its opening. Trims give it panels, frame and handle
function door(m, F, h, deep, d, kind, far) {
  const col = of(d.color, 10), glass = d.color[2] > d.color[0] * 1.3;
  reveal(m, F, h, 0, deep, WHITE, { sillCol: STONE });
  m.quad(F.at(h.a, h.y0, -deep), F.at(h.b, h.y0, -deep), F.at(h.b, h.y1, -deep), F.at(h.a, h.y1, -deep), glass ? of(d.color, 8) : col, F.out);
  if (!far) trace.on?.door(F, h, -deep, col, kind);
}

function flatRoof(m, pts, y, R, wallCol, far) {
  const col = of(R.color, FELT), tall = R.parapet || 0; if (!tall) { cap(m, pts, y, col); return; }
  const thick = .24, lip = .06, t = of(R.trim || R.color, (R.trim || R.color)[0] > .85 ? 11 : 10), inner = grow(pts, -thick), o = grow(pts, lip), y1 = y + tall, band = Math.min(.16, tall * .5);
  const E = edges(pts), I = edges(inner), O = edges(o); cap(m, inner, y, col);
  E.forEach((e, k) => {
    const i = I[k], q = O[k], up = (p, h) => [p[0], h, p[1]];
    m.quad(up(e.p, y), up(e.q, y), up(e.q, y1 - band), up(e.p, y1 - band), t, [e.ox, 0, e.oz]);
    m.quad(up(i.p, y), up(i.q, y), up(i.q, y1), up(i.p, y1), tone(wallCol, .9), [-e.ox, 0, -e.oz]);
    m.quad(up(q.p, y1 - band), up(q.q, y1 - band), up(q.q, y1), up(q.p, y1), t, [e.ox, 0, e.oz]); m.quad(up(q.p, y1), up(q.q, y1), up(i.q, y1), up(i.p, y1), tone(t, 1.03), [0, 1, 0]);
    m.quad(up(q.p, y1 - band), up(q.q, y1 - band), up(e.q, y1 - band), up(e.p, y1 - band), tone(t, .6), [0, -1, 0]);
  });
  if (!far) trace.on?.coping(pts, y1 - band, band, lip, t);
}
const long = p => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) >= Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) ? p : [p[1], p[2], p[3], p[0]];
export const THICK = .2;
// gable and hip: the faces the landing rules know (roofs.js) on top, a slab's thickness under them
function pitched(m, pts, part, y, wallCol, roofKind, far) {
  const R = part.roof, r4 = long(pts), tan = Math.tan(R.pitch * D2R), over = R.over || 0, W = Math.hypot(r4[2][0] - r4[1][0], r4[2][1] - r4[1][1]), L = Math.hypot(r4[1][0] - r4[0][0], r4[1][1] - r4[0][1]);
  const [A, B, C, D] = grow(r4, over), yE = y - over * tan, yR = y + W / 2 * tan, v = (p, h) => [p[0], h, p[1]], mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], thick = part.h < .5 ? .1 : THICK;
  const col = of(R.color, roofKind), under = of(R.under || [0.62, 0.60, 0.55], 10), board = roofKind === METAL ? of(R.color.map(c => c * .82), 10) : WHITE;
  const slab = list => { if (list.length === 4) m.quad(...list, col, [0, 1, 0]); else m.tri(...list, col, [0, 1, 0]); const low = list.map(p => [p[0], p[1] - thick, p[2]]); if (low.length === 4) m.quad(...low, under, [0, -1, 0]); else m.tri(...low, under, [0, -1, 0]); };
  const edge = (p, q, out) => m.quad(p, q, [q[0], q[1] - thick, q[2]], [p[0], p[1] - thick, p[2]], board, out), E = edges(r4), n = i => [E[i].ox, 0, E[i].oz]; let ridge;
  if (R.type === 'gable') {
    const g = mid(D, A), h = mid(B, C); ridge = [v(g, yR), v(h, yR)];
    slab([v(A, yE), v(B, yE), v(h, yR), v(g, yR)]); slab([v(C, yE), v(D, yE), v(g, yR), v(h, yR)]);
    edge(v(A, yE), v(B, yE), n(0)); edge(v(C, yE), v(D, yE), n(2)); edge(v(B, yE), v(h, yR), n(1)); edge(v(h, yR), v(C, yE), n(1)); edge(v(D, yE), v(g, yR), n(3)); edge(v(g, yR), v(A, yE), n(3));
    if (!part.openWalls) for (const [i, p, q] of [[1, r4[1], r4[2]], [3, r4[3], r4[0]]]) m.tri(v(p, y), v(q, y), v(mid(p, q), yR), wallCol, n(i));
  } else {
    const c = mid(mid(A, B), mid(C, D)), ux = (r4[1][0] - r4[0][0]) / L, uz = (r4[1][1] - r4[0][1]) / L, k = Math.max(0, L - W) / 2, g = [c[0] - ux * k, c[1] - uz * k], h = [c[0] + ux * k, c[1] + uz * k]; ridge = [v(g, yR), v(h, yR)];
    slab([v(A, yE), v(B, yE), v(h, yR), v(g, yR)]); slab([v(C, yE), v(D, yE), v(g, yR), v(h, yR)]); slab([v(B, yE), v(C, yE), v(h, yR)]); slab([v(D, yE), v(A, yE), v(g, yR)]);
    [[A, B], [B, C], [C, D], [D, A]].forEach(([p, q], i) => edge(v(p, yE), v(q, yE), n(i)));
  }
  if (!far) trace.on?.roof({ type: R.type, eave: [A, B, C, D], wall: r4, yE, yR, ridge, over, thick, col, board, metal: roofKind === METAL, open: part.openWalls });
}
// the pairs of posts with a rail between them: not where a door is, nor where the ground falls away
export const railed = (posts, doors) => posts.flatMap((p, i) => {
  const q = posts[(i + 1) % posts.length], L = Math.hypot(q.x - p.x, q.z - p.z), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
  return (p.e !== q.e && L > 6) || L < .8 || Math.abs(p.g - q.g) > .5 || doors.some(d => Math.hypot(d[0] - mx, d[1] - mz) < 4.6 + d[2] / 2) ? [] : [[p, q, L]];
});
function porch(m, pts, P, floor, ground, far, doors) {
  const o = grow(pts, P.depth), y0 = floor + P.y, y1 = y0 - P.drop, t = .14, col = of(P.color, 5), post = of(P.post, 10), E = edges(o), I = edges(pts);
  E.forEach((e, i) => { const q = I[i], a = [q.p[0], y0, q.p[1]], b = [q.q[0], y0, q.q[1]], c = [e.q[0], y1, e.q[1]], d = [e.p[0], y1, e.p[1]], low = p => [p[0], p[1] - t, p[2]]; m.quad(a, b, c, d, col, [0, 1, 0]); m.quad(low(a), low(b), low(c), low(d), of([0.70, 0.68, 0.62], 10), [0, -1, 0]); m.quad(c, d, low(d), low(c), post, [e.ox, 0, e.oz]); });
  const posts = []; for (const e of E) { const n = Math.max(1, Math.round(e.L / P.every)); for (let i = 0; i < n; i++) { const x = e.p[0] + e.ux * e.L * i / n - e.ox * .15, z = e.p[1] + e.uz * e.L * i / n - e.oz * .15, g = ground(x, z); posts.push({ x, z, g, e }); block(m, { c: [x, z], L: .16, W: .16, a: Math.atan2(e.uz, e.ux) / D2R, y0: g - .2, y1: y1 - t }, post, 0); } }
  if (far) return; trace.on?.porch(E, posts, y1, t, col, post, doors, ground);
  for (const [p, q, L] of railed(posts, doors)) for (const [h, r] of [[.92, .03], [.16, .022]]) { const at = s => [p.x + (q.x - p.x) * s / L, p.g + (q.g - p.g) * s / L + h, p.z + (q.z - p.z) * s / L]; m.pipe([at(.09), at(L - .09)], r, post, { seg: 5 }); }
}
export function block(m, b, col, floor) {
  const r = b.a * D2R, ux = Math.cos(r), uz = Math.sin(r), pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [b.c[0] + ux * s * b.L / 2 - uz * t * b.W / 2, b.c[1] + uz * s * b.L / 2 + ux * t * b.W / 2]), y0 = floor + b.y0, y1 = floor + b.y1;
  for (const e of edges(pts)) m.quad([e.p[0], y0, e.p[1]], [e.q[0], y0, e.q[1]], [e.q[0], y1, e.q[1]], [e.p[0], y1, e.p[1]], col, [e.ox, 0, e.oz]); cap(m, pts, y1, col);
}

// One building's parts into m (a Kit). simple: the Low level's models: today's flat openings, real materials only
export function parts(b, ground, far, m, simple = false) {
  for (const part of b.parts) {
    const pts = partPts(part), floor = b.floor + (part.dy || 0), [wk, uk, metal, frameCol, deep] = made(b, part), red = part.roof?.color, rk = metal === METAL && red && red[0] > red[2] * 1.8 ? 0 : metal, es = edges(pts), top = floor + part.h, col = of(part.wall, wk), colUp = part.wallTop && of(part.wallTop.color, uk);
    let lo = Infinity; for (const [x, z] of pts) lo = Math.min(lo, ground(x, z)); const bottom = Math.min(lo, floor) - 1.5, w = part.win, bayed = !far && w?.bays ? facing(es, w.bays.face) : null, gone = part.openFace && facing(es, part.openFace), arch = w?.pointed ? [facing(es, w.face), w.face2 && facing(es, w.face2)] : [];
    const doorsAt = [], buried = (p, y) => b.parts.some(o => o !== part && !o.openWalls && b.floor + (o.dy || 0) + o.h > y && inPoly(partPts(o), p[0], p[2]));      // a wall inside another part
    if (!part.openWalls) es.forEach((e, k) => {
      if (e === gone) return;
      const F = frame(e.p, [e.ux, e.uz], [e.ox, e.oz], floor), holes = [], doors = [], y0 = bottom - floor, y1 = part.h;
      for (const d of part.doors || []) if (es[d.edge % es.length] === e) {
        const s = e.L * d.t, y = d.y || 0; let wide = d.w, h = d.h;
        if (d.leaves === 2) wide = d.w * 2 + .1;
        doors.push({ d, h: { a: s - wide / 2, b: s + wide / 2, y0: y, y1: y + h } }); doorsAt.push([e.p[0] + e.ux * s, e.p[1] + e.uz * s, wide]);
      }
      const clear = q => !doors.some(({ h, d }) => { const f = d.frame ? Math.max(0, (d.frame.w - d.w) / 2) : .12; return q.s + q.w / 2 > h.a - f && q.s - q.w / 2 < h.b + f && q.y0 - floor < (d.frame?.h || h.y1) + .1 && q.y1 - floor > h.y0; });
      const points = arch[0] === e ? pointedOf(e, w, floor, top, 0) : arch[1] === e ? pointedOf(e, w, floor, top, 2) : [];
      const wins = w && !w.pointed ? windowsOf(e, part, floor, ground, top, e === bayed).filter(clear).filter(q => !buried(F.at(q.s, 0, .05), q.y1)) : [];
      for (const q of [...wins, ...points]) holes.push({ a: q.s - q.w / 2, b: q.s + q.w / 2, y0: q.y0 - floor, y1: q.y1 - floor });
      for (const { h, d } of doors) if (!d.frame) holes.push(h);
      const cut = part.wallTop ? part.wallTop.y : 1e9; wall(m, F, 0, e.L, y0, y1, 0, (s, y) => y > cut ? colUp : col, simple ? [] : holes, true, { y: part.wallTop ? [cut] : [] });
      const put = (q, d, c) => m.quad(F.at(q.a, q.y0, d), F.at(q.b, q.y0, d), F.at(q.b, q.y1, d), F.at(q.a, q.y1, d), c, F.out);
      wins.forEach((q, i) => {
        const h = holes[i], own = q.y0 - floor > cut ? colUp : col, bar = Math.min(.09, q.w * .06 + .02), lights = q.w > 5 ? 4 : q.w > 2.4 ? 3 : q.w > 1.55 ? 2 : 1, rail = q.w > 5 ? .5 : q.y1 - q.y0 > 1.7 ? .5 : lights > 1 ? 0 : .5;
        if (simple) { m.pane(q.lit); put(h, .05, w.color); m.glow = -1; return; }
        reveal(m, F, h, 0, deep, own, { sillCol: STONE }); m.pane(q.lit); const lit = m.glow; m.glow = -1; glazing(m, F, h, -deep, far, { lights, rail, frameCol, bar, glow: lit }); if (!far) trace.on?.sill(F, h, 0, wk === BOARDS || wk === UPRIGHT ? frameCol : null);
      });
      points.forEach((q, i) => simple ? (m.pane(q.lit), put(holes[wins.length + i], .05, STAINED[q.i % 4]), m.glow = -1) : pointedWindow(m, F, q, deep, col, far));
      if (e === bayed) {      // brick or render piers between the bays
        const at = [...new Set(wins.map(q => +q.s.toFixed(3)))].sort((a, b) => a - b), ww = wins[0]?.w || 1, ends = [.05, ...at.flatMap(s => [s - ww / 2, s + ww / 2]), e.L - .05];
        for (let i = 0; i < ends.length; i += 2) { const a = ends[i], c = ends[i + 1]; if (c - a < .18) continue; const p = (s, y, d) => F.at(s, y, d); m.quad(p(a, 0, .16), p(c, 0, .16), p(c, y1, .16), p(a, y1, .16), col, F.out); m.quad(p(a, 0, .16), p(a, y1, .16), p(a, y1, 0), p(a, 0, 0), tone(col, .9), [-e.ux, 0, -e.uz]); m.quad(p(c, 0, .16), p(c, y1, .16), p(c, y1, 0), p(c, 0, 0), tone(col, .9), [e.ux, 0, e.uz]); m.quad(p(a, 0, .16), p(c, 0, .16), p(c, 0, 0), p(a, 0, 0), tone(col, .6), [0, -1, 0]); }
      }
      for (const { h, d } of doors) {
        const s = (h.a + h.b) / 2, kind = doorKind(b, d);
        if (d.frame) {
          const f = d.frame, t = .35, c = of(f.color, /^Barn/.test(b.name) ? 10 : 11); block(m, { c: [e.p[0] + e.ux * s + e.ox * t / 2, e.p[1] + e.uz * s + e.oz * t / 2], L: f.w, W: t, a: Math.atan2(e.uz, e.ux) / D2R, y0: -.6, y1: f.h }, c, floor);
          put(h, t + .04, of(d.color, 10)); if (!far && !simple) trace.on?.door(F, h, t + .04, of(d.color, 10), kind, true);
        } else if (simple) put(h, .04, of(d.color, 10)); else door(m, F, h, .1, d, kind, far);
      }
    });
    if (part.roof) { if (part.roof.type === 'flat') flatRoof(m, pts, top, part.roof, colUp || col, far || simple); else pitched(m, pts, part, top, colUp || col, rk, far || simple); }
    if (part.porch) porch(m, pts, part.porch, floor, ground, far || simple, doorsAt);
    if (!far || !b.satelliteDetail) for (const x of part.boxes || []) { const thin = x.L < .3 && x.W < .3 && x.y1 - x.y0 > 2; if (thin && !far && b.satelliteDetail) { m.tube([x.c[0], floor + x.y0 - .1, x.c[1]], [x.c[0], floor + x.y1, x.c[1]], .09, of(x.color, 10), { seg: 14 }); continue; }
      block(m, x, of(x.color, x.color[2] > x.color[0] * 1.2 && !/flag/i.test(b.name || '') ? 8 : /bleachers/.test(b.name || '') ? 10 : /museum/i.test(b.name || '') ? 10 : b.name === 'Main Building' ? 11 : 10), floor); if (!far) trace.on?.box?.(x, floor, b); }
  }
  return m;
}
