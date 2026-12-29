// The trees of the detailed look as geometry: the same 24 shapes as treeshapes.js (three sets of eight kinds, the same
// outlines), with bark, limbs and cards of real twigs. Pure data. Unit trees: y 0..1, x and z are multiplied by the drawn
// width, trunk at x = z = 0.
import { CROWNS, FIRS } from '../treeshapes.js';

export const LAYER = { firA: 0, firB: 1, cedar: 2, oak: 3, maple: 4, alder: 5, poplar: 6, twigA: 7, twigB: 8, bush: 9, grass: 10, tall: 11, dry: 12, fern: 13 };
// what a part is: bark; leaf (falls in winter); winter twig (seen only then); evergreen or dead twig (always)
// core and leafCore: the closed, dark body of leaves deep in a crown (always, or falling in winter)
export const ROLE = { bark: 0, leaf: 1, bare: 2, ever: 3, core: 4, leafCore: 5 }, solid = role => role === ROLE.bark || role >= ROLE.core;
export const SEEN_FROM = 8;                              // sides a tree is seen from (tools/look/bake_sides.mjs)
export const WIDTH = [.28, .65];                         // mean drawn width of a needle and a leafy tree as a share of its height
const SNAG = 3, BARK = { fir: 0, oak: 1, alder: 2, maple: 3, poplar: 3, snag: 4 };
// Where the leaves are in each picture (u, v; the base at v = 1), the first ten layers: cards are cut to it, or the chip would
// try a third more pixels in which there is nothing.
const OUTLINE = [[.242, 0, .654, 0, .974, .595, .524, 1, .4, 1, .026, .733], [.125, .422, .344, .005, .652, .057, .929, .565, .618, 1, .023, 1], [.325, 0, .686, 0, .96, .356, .914, 1, .324, 1, .024, .534], [.141, .076, .701, .023, .984, .23, .984, .556, .516, 1, .141, 1],
  [.043, .154, .906, .039, .906, .688, .516, 1, .336, 1, .012, .706], [0, .113, .847, .002, .883, .584, .516, 1, .43, 1, 0, .714], [.176, .201, .741, .112, .977, .449, .78, 1, .484, 1, .043, .735], [.253, .051, .931, .096, .843, .8, .516, 1, .328, 1, .045, .717],
  [.231, .094, .751, .012, .88, .685, .516, 1, .484, 1, .09, .622], [.102, .089, .848, .009, .968, .646, .516, 1, .06, 1, .014, .494]];
const ease = t => t * t * (3 - 2 * t), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// Everything is built in shares of the height (true proportions); finish() turns x and z into shares of the width.
class Model {
  constructor(seed, wide) { this.p = []; this.n = []; this.uv = []; this.at = []; this.f = []; this.s = seed * 7919 + 17; this.wide = wide; }
  rnd(a = 0, b = 1) { this.s = (this.s * 48271) % 2147483647; return a + (b - a) * this.s / 2147483647; }
  // at: layer, shade 0..1, how much it moves in the wind, role
  point(p, n, u, v, layer, shade, sway, role) { this.p.push(p[0] / this.wide, p[1], p[2] / this.wide); this.n.push(n[0] * this.wide, n[1], n[2] * this.wide); this.uv.push(u, v); this.at.push(layer, clamp(shade), sway, role); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.f.push(a, b, c, a, c, d); }
  // a stem through points, radius r0 at the start and r1 at the end
  tube(points, r0, r1, sides, layer, shade = 1, tip = null) {
    let last = null, long = 0;
    points.forEach((q, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const x = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), t = i / (points.length - 1), r = Array.isArray(r0) ? r0[i] : r0 + (r1 - r0) * t, row = [];
      if (i) long += Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]);
      for (let k = 0; k <= sides; k++) { const w = k / sides * Math.PI * 2, n = add(x.map(v => v * Math.cos(w)), y, Math.sin(w)); row.push(this.point(add(q, n, r), n, k / sides, long, layer, shade * (tip === null ? 1 : 1 + (tip - 1) * t), 0, ROLE.bark)); }
      if (last) for (let k = 0; k < sides; k++) this.quad(last[k], last[k + 1], row[k + 1], row[k]);
      last = row;
    });
  }
  // A twig card from `base` along `d`, `side` across, both unit vectors. rows: cuts along it; sag: how far the end hangs;
  // fold: how far the edges hang (0 = one flat strip); light(p, along) gives [normal, shade]
  card(base, d, side, long, wide, { rows = 1, sag = 0, fold = 0, layer, role, sway = 1, light, flip = false }) {
    const down = [0, -1, 0], cols = fold ? [-1, 0, 1] : [-1, 1]; let last = null;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, mid = add(add(base, d, long * t), down, sag * long * t * t), row = cols.map(c => {
        const p = add(add(mid, side, c * wide / 2), down, fold * wide * Math.abs(c) * .5), [n, shade] = light(p, t); return this.point(p, n, .5 + (flip ? -c : c) * .5, 1 - t, layer, shade, sway * (.3 + .7 * t), role);
      });
      if (last) for (let c = 1; c < cols.length; c++) this.quad(last[c - 1], last[c], row[c], row[c - 1]);
      last = row;
    }
  }
  // The closed body inside a crown, in rings [middle, radius across, height]; light(p, d) gives [normal, shade]. A graphics chip
  // skips what is hidden only where the thing in front has no holes, and leaves are all holes: this is what hides the far
  // side of the crown and the wood behind it. Seen only between leaves, as more leaves in the dark.
  core(rings, sides, layer, role, light) {
    let last = null; const w = role === ROLE.leafCore ? .44 : .17;      // (its leaves as large as the real ones)
    rings.forEach(([c, r], i) => {
      const row = []; for (let k = 0; k <= sides; k++) { const j = k % sides, a = (j + (i % 2) * .5) / sides * Math.PI * 2, q = r * (1 + .13 * Math.sin(j * 2.4 + i * 1.9)), p = [c[0] + Math.sin(a) * q, c[1], c[2] + Math.cos(a) * q], [n, shade] = light(p); row.push(this.point(p, n, .5 + (k % 2 ? w : -w), .5 - w * .3 + (i % 2 ? w : -w), layer, shade, 0, role)); }
      if (last) for (let k = 0; k < sides; k++) this.quad(last[k], last[k + 1], row[k + 1], row[k]);
      last = row;
    });
  }
  // cards cut to their pictures' outlines; source: which triangle each one was before
  trim() {
    const { p, n, uv, at, f } = this, out = [], source = [], made = new Map(), arrays = [[p, 3], [n, 3], [uv, 2], [at, 4]];
    const between = (i, j, t) => { const key = i < j ? `${i},${j},${t.toFixed(5)}` : `${j},${i},${(1 - t).toFixed(5)}`; let k = made.get(key); if (k === undefined) { k = p.length / 3; for (const [a, w] of arrays) for (let q = 0; q < w; q++) a.push(a[i * w + q] + (a[j * w + q] - a[i * w + q]) * t); made.set(key, k); } return k; };
    for (let i = 0; i < f.length; i += 3) {
      const line = solid(at[f[i] * 4 + 3]) ? null : OUTLINE[at[f[i] * 4]]; let shape = [f[i], f[i + 1], f[i + 2]];
      if (line) for (let e = 0; e < line.length && shape.length; e += 2) {
        const x = line[e], y = line[e + 1], dx = line[(e + 2) % line.length] - x, dy = line[(e + 3) % line.length] - y, in_ = shape.map(v => dx * (uv[v * 2 + 1] - y) - dy * (uv[v * 2] - x)), next = [];
        shape.forEach((v, k) => { const q = (k + 1) % shape.length, a = in_[k], b = in_[q]; if (a >= -1e-6) next.push(v); if ((a > 1e-6 && b < -1e-6) || (a < -1e-6 && b > 1e-6)) next.push(between(v, shape[q], a / (a - b))); });
        shape = next;
      }
      for (let k = 2; k < shape.length; k++) { out.push(shape[0], shape[k - 1], shape[k]); source.push(i / 3); }
    }
    // corners no triangle uses any more are left out
    const place = new Map(), keep = []; this.f = out.map(v => { let k = place.get(v); if (k === undefined) { place.set(v, k = keep.length); keep.push(v); } return k; });
    const [a, b, c, d] = arrays.map(([a, w]) => keep.flatMap(v => a.slice(v * w, v * w + w))); Object.assign(this, { p: a, n: b, uv: c, at: d, source }); return this;
  }
  // which way the picture runs over the surface at each corner (u, v), for the relief: directions of surfaces, like the normals
  along() {
    const { p, uv, f, wide } = this, sums = [new Float64Array(p.length), new Float64Array(p.length)], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], at = v => [p[v * 3] * wide, p[v * 3 + 1], p[v * 3 + 2] * wide];
    for (let i = 0; i < f.length; i += 3) {
      const [a, b, c] = [f[i], f[i + 1], f[i + 2]], e = less(at(b), at(a)), g = less(at(c), at(a)), n = cross(e, g), big = n[0] ** 2 + n[1] ** 2 + n[2] ** 2; if (big < 1e-20) continue;
      const x = cross(g, n), y = cross(n, e); sums.forEach((s, w) => { const j = uv[b * 2 + w] - uv[a * 2 + w], k = uv[c * 2 + w] - uv[a * 2 + w], d = unit([0, 1, 2].map(q => x[q] * j + y[q] * k)); for (const v of [a, b, c]) for (let q = 0; q < 3; q++) s[v * 3 + q] += d[q]; });
    }
    return sums.map(s => { const o = new Int8Array(s.length); for (let i = 0; i < s.length; i += 3) unit([s[i] * wide, s[i + 1], s[i + 2] * wide]).forEach((v, q) => { o[i + q] = Math.round(v * 127); }); return o; });
  }
  finish() { const roles = this.at, leaves = []; for (let i = 0; i < this.f.length; i += 3) { const role = roles[this.f[i] * 4 + 3]; if (role === ROLE.leaf || role === ROLE.ever) leaves.push(i / 3); } this.trim(); const [alongU, alongV] = this.along(); return { alongU, alongV, source: this.source, leaves, position: new Float32Array(this.p), normal: new Float32Array(this.n), uv: new Float32Array(this.uv), leafAt: new Float32Array(this.at), index: new Uint16Array(this.f) }; }
}
function trunk(m, r, top, sides, layer, flare = 1.55, bend = 0, tip = .12) {
  const cuts = sides > 6 ? [-.03, .012, .05, .2, .42, .66, 1] : sides > 4 ? [-.03, .04, .4, 1] : [-.03, 1], turn = m.rnd(0, 6.28);
  const at = t => { const y = t * top, b = bend * Math.sin(y * 5) * Math.min(1, y * 4); return [Math.sin(turn) * b, y, Math.cos(turn) * b]; };
  const thick = t => r * (t < .05 ? 1 + (flare - 1) * (1 - Math.max(0, t) / .05) : 1 - (1 - tip) * ((t - .05) / .95) ** 1.1);
  m.tube(cuts.map(at), cuts.map(thick), 0, sides, layer, .95); return at;
}

// ---- needle trees: whorls of boughs, each a drooping card with a second one standing on edge in it
const spread = (f, t) => f.r * (.72 + .28 * ease(Math.min(1, t / f.belly))) * (1 - Math.max(0, t - f.belly * .5) / (1 - f.belly * .5)) ** f.power;
function fir(set, n) {
  const f = FIRS[set][n], k = WIDTH[0], m = new Model(set * 8 + n + 1, k), layers = n === 2 ? [LAYER.cedar, LAYER.firA] : set === 2 ? [LAYER.firB, LAYER.firA] : [LAYER.firA, LAYER.firB];
  trunk(m, .0195 * (n === 1 ? .8 : 1), .97, 9, BARK.fir, 1.5);
  const whorls = n === 1 ? 18 : 20, each = 6;
  for (let i = 0; i < whorls; i++) {
    const t = i / whorls, y0 = f.foot + (1 - f.foot) * t ** .94 * .97, gap = (1 - f.foot) / whorls, count = each - (t > .6 ? 1 : 0) - (t > .85 ? 1 : 0), turn = i * 2.4;
    for (let j = 0; j < count; j++) {
      const a = turn + (j + m.rnd(-.25, .25)) / count * Math.PI * 2, y = Math.min(.965, y0 + m.rnd(-.45, .45) * gap), reach = spread(f, clamp(t + m.rnd(-.03, .03))) * k * m.rnd(1 - f.wild * 1.4, 1 + f.wild * .8) * 1.16 + .012;
      const rise = -.22 + 1.05 * t - (set === 2 ? .14 : 0) + m.rnd(-.16, .16), d = unit([Math.sin(a), rise, Math.cos(a)]), side = [Math.cos(a), 0, -Math.sin(a)], long = reach / Math.hypot(d[0], d[2]), wide = long * .95 + .014, layer = layers[m.rnd() < .72 ? 0 : 1];
      // light falls in from outside and above: dark at the trunk and low in the crown
      const deep = .70 + .30 * ease(t), light = (p, s) => [unit([Math.sin(a) * (.35 + s) + (p[0]) * 2, .75 + rise * .3, Math.cos(a) * (.35 + s) + p[2] * 2]), (.36 + .64 * s ** .7) * deep * 1.12];
      const opts = { layer, role: ROLE.ever, light, sag: .20 - .14 * t + f.droop * 2, flip: m.rnd() < .5 };
      m.card([0, y, 0], d, side, long, wide, { ...opts, rows: 2, fold: .5 });
      m.card([0, y - long * .04, 0], d, unit(cross(d, side)), long * .97, wide * .62, { ...opts, rows: 1, light: (p, s) => { const [q, b] = light(p, s); return [q, b * .82]; } });
    }
  }
  m.core(Array.from({ length: 9 }, (_, i) => { const t = i / 8 * .9; return [[0, f.foot + (1 - f.foot) * t ** .94 * .97 + (i ? 0 : .01), 0], i === 8 ? .002 : spread(f, t) * k * (i % 2 ? .46 : .34)]; }), 7, layers[0], ROLE.core, p => [unit([p[0] * 9, .5, p[2] * 9]), .46]);
  const tipLight = (p, s) => [unit([p[0] * 9, .8, p[2] * 9]), .75 + .25 * s];
  for (let j = 0; j < 3; j++) { const a = j / 3 * Math.PI + set; m.card([0, .875, 0], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], .13, .045, { layer: layers[0], role: ROLE.ever, light: tipLight }); }
  // dead sticks under a high crown
  if (f.foot > .15) for (let j = 0; j < 7; j++) { const a = j * 2.1, y = f.foot * m.rnd(.35, .95), d = unit([Math.sin(a), m.rnd(-.35, .05), Math.cos(a)]); m.card([0, y, 0], d, unit(cross(d, [0, 1, 0])), m.rnd(.03, .07), .05, { layer: LAYER.twigB, role: ROLE.ever, light: () => [[d[0], .4, d[2]], .6] }); }
  return m.finish();
}
function snag(set) {
  const k = WIDTH[0], m = new Model(set * 8 + SNAG + 1, k), tall = [.93, .72, 1][set], low = [.34, .26, .48][set], at = trunk(m, [.021, .025, .018][set], tall, 9, BARK.snag, 1.5, .004, .30);
  for (let i = 0; i < 11; i++) {
    const t = i / 11, y = low + (tall - .1 - low) * t, a = i * 2.4 + 1 + set * 2, d = unit([Math.sin(a), m.rnd(-.15, .4), Math.cos(a)]), long = (.12 - .07 * t) * m.rnd(.4, 1.1), c = at(y / tall), end = add(c, d, long);
    m.tube([c, add(add(c, d, long * .6), [0, 1, 0], -long * .06), end], .0045, .0012, 4, BARK.snag, .95);
    if (i % 2) m.card(add(c, d, long * .35), d, unit(cross(d, [0, 1, 0])), long * .9, long * .8, { layer: LAYER.twigB, role: ROLE.ever, light: () => [[d[0], .5, d[2]], 1] });
  }
  return m.finish();
}

// ---- leafy trees: limbs from the trunk into the lumps of the crown, and leafy branch ends standing out of every lump
function leafy(set, n) {
  const k = WIDTH[1], m = new Model(set * 8 + n + 1, k), kind = ['oak', 'maple', 'alder', 'poplar'][n - 4], bark = BARK[kind], layer = LAYER[kind], twig = n === 4 || n === 5 ? LAYER.twigA : LAYER.twigB;
  const lumps = CROWNS[set][n - 4].map(([x, y, z, r, v]) => ({ c: [x * k, y, z * k], r: r * k, v })), lo = Math.min(...lumps.map(l => l.c[1] - l.v)), hi = Math.max(...lumps.map(l => l.c[1] + l.v));
  const slim = n > 5, r = slim ? .017 : .025, mid = [0, 0, 0]; let w = 0; for (const l of lumps) { const q = l.r * l.r; mid[0] += l.c[0] * q; mid[1] += l.c[1] * q; mid[2] += l.c[2] * q; w += q; } mid.forEach((v, i) => { mid[i] = v / w; });
  const top = slim ? hi - .10 : lo + (hi - lo) * .45, trunkAt = trunk(m, r, top, 9, bark, slim ? 1.3 : 1.6, slim ? .004 : .010, slim ? .16 : .34);
  // light on a leaf: from outside the crown, darker low, inside and where lumps meet
  const light = (own, d) => p => {
    let deep = 0; for (const l of lumps) if (l !== own) deep = Math.max(deep, 1.12 - Math.hypot((p[0] - l.c[0]) / l.r, (p[1] - l.c[1]) / l.v, (p[2] - l.c[2]) / l.r));
    const q = Math.hypot((p[0] - own.c[0]) / own.r, (p[1] - own.c[1]) / own.v, (p[2] - own.c[2]) / own.r), up = clamp((p[1] - lo) / (hi - lo)), o = unit([p[0] - mid[0], (p[1] - mid[1]) * .9 + .05, p[2] - mid[2]]);
    return [unit([d[0] * .55 + o[0], d[1] * .55 + o[1] + .25, d[2] * .55 + o[2]]), (.44 + .60 * clamp(q * .95) ** 1.5) * (.68 + .34 * ease(up)) * (1 - .48 * clamp(deep * 1.1)) * 1.06];
  };
  const area = lumps.map(l => l.r * (l.r + l.v)), whole = area.reduce((a, b) => a + b, 0), cards = 340, long = .125;
  lumps.forEach((l, i) => {
    const y0 = Math.min(top * .98, Math.max(lo * .72, l.c[1] - l.v * .9 - Math.hypot(l.c[0], l.c[2]) * .45)), from = trunkAt(y0 / top), way = [l.c[0] - from[0], l.c[1] - from[1], l.c[2] - from[2]], len = Math.hypot(...way);
    const bow = [m.rnd(-.12, .12) * len, -.10 * len, m.rnd(-.12, .12) * len], knee = add(add(from, way, .5), bow), limb = r * (slim ? .30 : .52) * (l.r / lumps[0].r) ** .7;
    if (!(slim && Math.hypot(l.c[0], l.c[2]) < .03)) m.tube([from, add(add(from, way, .24), bow, .75), knee, add(add(from, way, .78), bow, .6), l.c], limb, limb * .35, 6, bark, .8);
    // smaller branches to the rind of the lump, bare twigs at their ends for the winter
    const arms = Math.round(62 * area[i] / whole) + 2;
    for (let j = 0; j < arms; j++) {
      const yy = 1 - 1.55 * (j + .5) / arms, a = j * 2.39996 + i, q = Math.sqrt(1 - yy * yy), d = [Math.sin(a) * q, yy, Math.cos(a) * q], start = add(add(from, way, m.rnd(.55, 1)), bow, .3), end = [l.c[0] + d[0] * l.r * .72, l.c[1] + d[1] * l.v * .72, l.c[2] + d[2] * l.r * .72];
      m.tube([start, end], limb * .30, .0016, 3, bark, .8);
      const out = unit([d[0], d[1] + .35, d[2]]), size = l.r * m.rnd(.75, 1.05), turn = m.rnd(0, Math.PI); let side = unit(cross(out, Math.abs(out[1]) > .95 ? [1, 0, 0] : [0, 1, 0])); const other = cross(out, side); side = unit(add(side.map(v => v * Math.cos(turn)), other, Math.sin(turn)));
      for (const s of [side, cross(out, side)]) m.card(add(end, out, -size * .5), out, s, size, size, { layer: twig, role: ROLE.bare, sway: .5, light: (p, t) => [unit([out[0], out[1] + .3, out[2]]), .8 + .2 * t] });
    }
    const inside = light(l, [0, 0, 0]);
    m.core([-1, -.72, -.25, .25, .68, 1].map(y => [[l.c[0], l.c[1] + l.v * .70 * y, l.c[2]], Math.max(.002, l.r * .70 * Math.sqrt(1 - y * y))]), 8, layer, ROLE.leafCore, p => { const [n, shade] = inside(p); return [n, shade * .92]; });
    const count = Math.max(6, Math.round(cards * area[i] / whole));
    for (let j = 0; j < count; j++) {
      // even over the lump, thinner underneath; a third sits deeper and fills it
      const yy = 1 - 1.86 * (j + .5) / count, a = j * 2.39996 + i * 1.7, q = Math.sqrt(1 - yy * yy), d = [Math.sin(a) * q, yy, Math.cos(a) * q], inner = j % 3 === 2 ? m.rnd(.30, .55) : m.rnd(.66, .92);
      const base = [l.c[0] + d[0] * l.r * inner, l.c[1] + d[1] * l.v * inner, l.c[2] + d[2] * l.r * inner], out = unit([d[0] + m.rnd(-.55, .55), d[1] * .8 + m.rnd(-.35, .55), d[2] + m.rnd(-.55, .55)]), size = long * m.rnd(.78, 1.2) * (slim ? .82 : 1);
      const turn = m.rnd(0, Math.PI), x = unit(cross(out, Math.abs(out[1]) > .95 ? [1, 0, 0] : [0, 1, 0])), side = unit(add(x.map(v => v * Math.cos(turn)), cross(out, x), Math.sin(turn)));
      m.card(add(base, out, -size * .35), out, side, size, size * 1.02, { layer, role: ROLE.leaf, light: light(l, d), flip: j % 2 === 0, sag: .06 });
    }
  });
  return m.finish();
}
// shape: its number in treeshapes.js (set * 8 + kind)
export function treeModel(shape) { const set = shape >> 3, n = shape & 7; return n > 3 ? leafy(set, n) : n === SNAG ? snag(set) : fir(set, n); }
