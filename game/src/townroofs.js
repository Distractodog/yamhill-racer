// The shapes of the two trial town looks (?town=a, ?town=b) that a vehicle can hit: slopes, barn roofs, ridge vents,
// cupolas and raised shop fronts. townlooks.js draws them and roofs.js makes them solid, both from this one plan.
// No three.js and no DOM, like townbuild.js. Heights are world heights: the building's floor is part of the plan.
import { edges, inPoly } from './campus.js';
import { hash } from './townbuild.js';

const env = globalThis.process?.env?.YR_TOWN;                                                    // Node checks
let current = new URLSearchParams(globalThis.location?.search || '').get('town') || env;         // the worker gets the page's query too
export const townLook = () => current === 'a' || current === 'b' ? current : null;
export function setTownLook(name) { current = name; }                                            // tests

// Which buildings stand on a farm, and which of those is the farmhouse: few neighbours; the house is the one of a
// house's size nearest to the road. Returns building -> home, barn, shed or undefined, worked out when asked.
export function farmFinder(buildings, street) {
  const G = 110, cells = new Map(), list = new Map();
  for (const b of buildings) {
    if (!b.pts || b.pts.length < 3) continue;
    let x = 0, z = 0, a = 0;
    b.pts.forEach((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; x += p[0]; z += p[1]; a += p[0] * q[1] - q[0] * p[1]; });
    const o = { x: x / b.pts.length, z: z / b.pts.length, area: Math.abs(a / 2) }, key = Math.floor(o.x / G) + ',' + Math.floor(o.z / G);
    list.set(b, o); let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(o);
  }
  const homely = o => o.area >= 60 && o.area < 290, rank = n => (n.gap ??= street(n.x, n.z).gap) + n.x * 1e-5 + n.z * 1e-6;
  return b => {
    const o = list.get(b); if (!o) return undefined;
    const i = Math.floor(o.x / G), k = Math.floor(o.z / G), near = [];
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const n of cells.get((i + a) + ',' + (k + c)) || []) if (n !== o && Math.hypot(n.x - o.x, n.z - o.z) < G) near.push(n);
    if (near.length > 7) return undefined;
    return homely(o) && !near.some(n => homely(n) && rank(n) < rank(o)) ? 'home' : o.area < 45 ? 'shed' : 'barn';
  };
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

// ---- one pitched roof
const long = p => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) >= Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) ? p : [p[1], p[2], p[3], p[0]];
// shape: gable, hip or gambrel. faces = its sloping faces, three or four corners each; `line` is the slope as steps
// from the eave to the ridge: [distance in from the wall, height].
function pitched(rect, top, { shape, tan, over }) {
  const r = long(rect), L = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), W = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const ux = (r[1][0] - r[0][0]) / L, uz = (r[1][1] - r[0][1]) / L, vx = (r[3][0] - r[0][0]) / W, vz = (r[3][1] - r[0][1]) / W;
  // between the four corners, so a skewed outline keeps its roof on its walls
  const on = (k, u, v) => (r[0][k] * (1 - u) + r[1][k] * u) * (1 - v) + (r[3][k] * (1 - u) + r[2][k] * u) * v;
  const at = (s, t, y) => [on(0, s / L, t / W), y, on(1, s / L, t / W)], ridge = top + W / 2 * tan;
  const line = shape === 'gambrel' ? [[-over, top - over * 1.5], [W * .14, top + W * .14 * 1.5], [W / 2, top + W * .14 * 1.5 + W * .36 * .45]] : [[-over, top - over * tan], [W / 2, ridge]];
  const faces = [];
  for (const side of [0, 1]) {
    const T = t => side ? W - t : t, y0 = line[0][1];
    if (shape === 'hip') {
      const k = Math.min(L, W) / 2, h = top + k * tan;
      faces.push([at(-over, T(-over), y0), at(L + over, T(-over), y0), at(L - k, W / 2, h), at(k, W / 2, h)],
        [at(side ? L + over : -over, -over, y0), at(side ? L + over : -over, W + over, y0), at(side ? L - k : k, W / 2, h)]);
    } else for (let i = 1; i < line.length; i++) {
      const [ta, ya] = line[i - 1], [tb, yb] = line[i];
      faces.push([at(-over, T(ta), ya), at(L + over, T(ta), ya), at(L + over, T(tb), yb), at(-over, T(tb), yb)]);
    }
  }
  return { rect: r, shape, over, line, faces, L, W, at, tan, top, ux, uz, vx, vz, ridge: shape === 'hip' ? ridge : line.at(-1)[1] };
}

// The roofs of a part. A planned slope keeps its pitch; a planned flat roof gets slopes over its right-angled parts
// (null when the outline has none, or when they would come out as good as flat).
function slopes(p, { shape, deg, cap, over = .4 }) {
  const { part, top } = p, R = part.roof; let rects = [part.pts], tan;
  if (R.type !== 'flat') { shape = shape === 'gambrel' && R.type === 'gable' ? shape : R.type; tan = Math.tan(R.pitch * Math.PI / 180); }
  else {
    const e = p.walls.reduce((a, b) => b.L > a.L ? b : a); rects = roofRects(part.pts, Math.atan2(e.uz, e.ux)); if (!rects) return null;
    const W = Math.max(...rects.map(q => Math.min(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]))));
    tan = Math.min(Math.tan(deg * Math.PI / 180), cap / (W / 2)); if (tan < .16) return null;
    if (rects.length > 1 && shape === 'gambrel') shape = 'gable';
  }
  return rects.map(q => pitched(q, top, { shape, tan, over }));
}

// ---- what stands on a roof: { pts, base, faces } = its walls up to base and the faces over them
// the raised strip along a ridge that lets light and air in
function monitor(R) {
  if (R.L < 10 || R.W < 9) return null;
  const w = Math.min(4, R.W * .28), a = R.L * .14, b = R.L * .86, y0 = R.ridge - w / 2 * R.tan - .2, y1 = R.ridge + .75, c = R.W / 2;
  const faces = [-1, 1].map(k => { const t = c + k * w / 2; return [R.at(a - .3, t + k * .3, y1 - .06), R.at(b + .3, t + k * .3, y1 - .06), R.at(b + .3, c, y1 + w * .2), R.at(a - .3, c, y1 + w * .2)]; });
  return { kind: 'monitor', R, w, a, b, y0, base: y1, faces, pts: [[a, c - w / 2], [b, c - w / 2], [b, c + w / 2], [a, c + w / 2]].map(([s, t]) => { const p = R.at(s, t, 0); return [p[0], p[2]]; }) };
}
function cupola(R) {
  const y = R.ridge, sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]], c = R.at(R.L / 2, R.W / 2, 0), x = (i, j, d) => [c[0] + (i * R.ux - j * R.uz) * d, c[2] + (i * R.uz + j * R.ux) * d];
  const k = sq.map(([i, j]) => R.at(R.L / 2 + i * .85, R.W / 2 + j * .85, y + .95)), tip = R.at(R.L / 2, R.W / 2, y + 1.75);
  return { kind: 'cupola', R, y, tip, base: y + .95, faces: k.map((p, i) => [p, k[(i + 1) % 4], tip]), pts: sq.map(([i, j]) => x(i, j, .65)) };
}

// ---- a shop's front wall carried up above the roof, as steps along the wall: [from, to, height, height at the end]
// (heights are the top of the capping stone). u = the eight numbers that make this front different from the next.
const COPING = .16;
function shopTop(a, b, y, u, bold, n) {
  const wide = b - a, shape = bold ? Math.floor(u[6] * 4) : 0, extra = bold ? .25 + u[7] * .8 : n > 1 ? u[7] * .35 : 0, h = y + extra, rim = [[a, b, h + COPING]];
  if (shape === 1) rim.push([a + wide * .27, b - wide * .27, h + .85 + COPING]);
  else if (shape === 2) rim.push([a + wide * .16, b - wide * .16, h + .55 + COPING], [a + wide * .32, b - wide * .32, h + 1.15 + COPING]);
  else if (shape === 3) { const q = a + wide / 2, y2 = h + COPING + Math.min(1.1, wide * .13); rim.push([a, q, h + COPING, y2], [q, b, y2, h + COPING]); }
  return { shape, h, rim };
}

// The plan of a building in a look. role: undefined in town, or home / barn / shed on a farm.
// parts: { part, walls, garage, top, roofs: the slopes or null (then flat inside walls `parapet` high), tops }.
export function planRoofs(plan, floor, street, look, role) {
  const p0 = plan.parts[0].pts[0], rnd = hash(p0[0] + 3.3, p0[1] - 7.7), r = Array.from({ length: 16 }, rnd), bold = look === 'b', { kind } = plan;
  const parts = plan.parts.map(part => ({ part, top: floor + part.h, garage: part.doors[0]?.w === 2.6, roofs: null, tops: [], walls: edges(part.pts).map(e => {
    // does it face a road, and how near is that?
    const x = (e.p[0] + e.q[0]) / 2, z = (e.p[1] + e.q[1]) / 2, here = street(x, z);
    return { ...e, gap: here.gap, main: here.main, faces: here.gap < 45 && e.L > 1.5 && here.gap - street(x + e.ox * 3, z + e.oz * 3).gap > 1.5, rim: null };
  }) }));
  let front = null, best = Infinity;
  for (const p of parts) if (!p.garage) for (const w of p.walls) { const s = w.gap - Math.min(w.L, 9) * .6; if (w.faces && w.L > 3 && s < best) { best = s; front = w; } }
  front ??= parts[0].walls[(plan.parts[0].doors[0]?.edge ?? 0) % parts[0].walls.length];
  const flat = plan.parts[0].roof.type === 'flat', sort = role === 'barn' || role === 'shed' || kind === 'outbuilding' ? 'barn' : kind === 'warehouse' ? 'shed'
    : kind === 'commercial' && (front.gap > 9 || front.L > 38) ? 'store' : kind === 'commercial' || flat && front.main && front.gap < 6 && kind !== 'school' ? 'shops' : 'homes';
  const small = sort === 'barn' && (role === 'shed' || kind === 'outbuilding'), gambrel = bold && !small && r[3] < .65;
  for (const p of parts) {
    const { part } = p, sloped = part.roof.type !== 'flat', rows = p.garage ? 1 : part.win?.rows || 1, R = part.roof;
    p.parapet = sloped ? 0 : R.parapet || .3;
    if (sort === 'homes') {
      if (sloped || kind !== 'school' || r[7] < .55) p.roofs = slopes(p, { shape: r[8] < (bold ? .72 : .5) ? 'gable' : 'hip', deg: (bold ? 27 : 21) + r[9] * 11, cap: kind === 'house' ? 1.9 + rows * .8 : 4, over: kind === 'apartment' || kind === 'school' ? .55 : .35 + r[10] * .25 });
    } else if (sort === 'shed') {
      p.roofs = slopes(p, { shape: 'gable', deg: 13, cap: 4.5, over: .35 });
      if (bold && p.roofs) p.tops.push(monitor(p.roofs[0]));
    } else if (sort === 'barn') {
      p.roofs = slopes(p, { shape: gambrel ? 'gambrel' : 'gable', deg: small ? 26 : 20 + r[4] * 10, cap: small ? 1.6 : 5 });
      // no top where the wall is too short for the doors under it (townlooks.js barn())
      const R = p.roofs?.[0]; if (bold && R && !small && R.L > 9) { if (r[6] < .5 && R.W > 6) p.tops.push(cupola(R)); else if (!gambrel) p.tops.push(monitor(R)); }
    } else if (sloped) p.roofs = slopes(p, { shape: 'gable' });
    p.tops = p.tops.filter(Boolean);
    if (sort === 'shops') for (const w of p.walls) {
      w.busy = w === front || w.faces && w.gap < 8 && w.L > 5; if (!w.busy) continue;
      // one long building was usually several shops: bold gives each its own front
      const n = w === front ? Math.max(1, Math.round(w.L / (bold ? 8.5 : 15))) : 1, wide = w.L / n;
      w.units = Array.from({ length: n }, (_, i) => { const u = Array.from({ length: 8 }, rnd), a = i * wide, b = a + wide; return { u, a, b, top: p.roofs || w !== front ? null : shopTop(a, b, p.top + Math.max(.5, R.parapet || 0), u, bold, n) }; });
      if (!p.roofs && w === front) w.rim = w.units.flatMap(q => q.top.rim);
    }
    if (sort === 'store') {
      const w = front; if (!bold || sloped || !p.walls.includes(w)) continue;
      const n = Math.max(1, Math.round(w.L / 6)), bay = w.L / n, s = (Math.max(0, Math.min(n - 1, Math.round(n * .4))) + .5) * bay; if (bay <= 3) continue;
      const a = Math.max(0, s - bay), b = Math.min(w.L, s + bay), y = p.top + (R.parapet || .6);
      w.sign = [[a, b, y, y + 1.3], [(a + s) / 2, (b + s) / 2, y + 1.46, y + 2]]; w.rim = w.sign.map(([a, b, , y]) => [a, b, y + COPING]);
    }
  }
  return { sort, small, gambrel, bold, r, front, parts };
}

// the highest point of a planned building: ridges, what stands on them (a home's chimney: townlooks.js), raised fronts and signs
export function drawnTop({ parts, sort, r }) {
  const chimney = sort === 'homes' && r[13] < .45 ? .9 : 0;
  let y = -Infinity; const up = v => { if (v > y) y = v; };
  for (const p of parts) {
    up(p.top + p.parapet); for (const R of p.roofs || []) up(R.ridge + chimney);
    for (const t of p.tops) for (const f of t.faces) for (const v of f) up(v[1]);
    for (const w of p.walls) for (const [, , a, b = a] of w.rim || []) { up(a); up(b); }
  }
  return y;
}
