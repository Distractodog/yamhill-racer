// The trees of the woods: three sets of shapes growing side by side. Pure data, no three.js: which shape and which green a
// tree gets (tile worker, aerial picture, shadows) and the shapes themselves (treestyles.js puts them on the graphics card).
//   even: smooth, regular trees; full: broad, ragged, branches almost to the ground; bare: tall bare trunks under a loose crown
// Unit trees: y from 0 (foot) to 1 (tip), x and z are multiplied by the drawn width. The trunk is always at x = z = 0,
// where the solid trunk is.
export const TREE_SETS = ['even', 'full', 'bare'];
// rows of every set: four needle trees, then four leafy ones. A shape's number is set * 8 + row.
const KINDS = ['douglas fir', 'young fir', 'broad fir', 'dead snag', 'oak', 'maple', 'alder', 'poplar'];
export const TREE_SHAPES = TREE_SETS.flatMap(set => KINDS.map(kind => `${set} ${kind}`));
export const isLeafy = n => (n & 7) > 3;
const SNAG = 3;

// ---------------------------------------------------------------- which tree stands here: only its place, height and kind
function hash(a, b, salt) {
  let n = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const own = (x, z, salt) => hash(Math.round(x * 16), Math.round(z * 16), salt);
const ease = t => t * t * (3 - 2 * t);
// slow change over the land, 0..1: neighbours are alike, so a wood has stands and not confetti
// (a tile's trees come block by block, so the square of the one before is remembered)
const last = new Map();
function stand(x, z, size, salt) {
  const u = x / size, v = z / size, a = Math.floor(u), b = Math.floor(v), p = ease(u - a), q = ease(v - b);
  let c = last.get(salt); if (!c) last.set(salt, c = { a: NaN, b: NaN, n: [0, 0, 0, 0] });
  if (c.a !== a || c.b !== b) { c.a = a; c.b = b; c.n = [hash(a, b, salt), hash(a + 1, b, salt), hash(a, b + 1, salt), hash(a + 1, b + 1, salt)]; }
  return (c.n[0] * (1 - p) + c.n[1] * p) * (1 - q) + (c.n[2] * (1 - p) + c.n[3] * p) * q;
}
const choose = (u, a, b, c, d = 0) => (u *= a + b + c + d) < a ? 0 : u < a + b ? 1 : u < a + b + c || !d ? 2 : 3;
const mix = (a, b, t) => a + (b - a) * t;

// Which set: every tree for itself, with a slow drift over some hundred metres, so one stand has more tall bare firs and
// the next more full ones, but each holds all three. Tall firs lean to bare trunks, short ones to full and even shapes.
function treeSet(x, z, h, broad) {
  const s = stand(x, z, 320, 13), tall = ease(Math.max(0, Math.min(1, (h - 10) / 18))), u = own(x, z, 5);
  return broad ? choose(u, .34, .36 * (1.5 - s), .30 * (.5 + s)) : choose(u, mix(.40, .26, tall), mix(.48, .24, tall) * (1.6 - 1.2 * s), mix(.12, .50, tall) * (.4 + 1.2 * s));
}
export function treeShape(x, z, h, broad) {
  const set = treeSet(x, z, h, broad) * 8, u = own(x, z, 1), s = stand(x, z, 140, 7), old = Math.max(0, Math.min(1, (h - 9) / 16));
  if (!broad) {
    if (h > 9 && own(x, z, 2) < .012) return set + SNAG;
    return set + choose(u, mix(.05, .75, old) * (.6 + s * .8), mix(.75, .10, old), mix(.35, .32, old) * (1.4 - s * .8));
  }
  const wet = Math.max(0, s - .45) * 2;         // stands of alder and poplar
  return set + 4 + choose(u, .9 * (1.2 - s), .8, mix(.7, .35, old) * (.35 + wet), mix(.2, .4, old) * (.25 + wet));
}
// the tint of one tree, linear; written into out at o (three numbers): brightness, warm to cool, stand to stand
export function treeTint(x, z, broad, out, o) {
  const s = stand(x, z, 210, 11) - .5, bright = 1 + (own(x, z, 3) - .5) * .32 + s * .12;
  const w = (own(x, z, 4) - .5) * .26 + s * .20 + (broad ? 0 : .05);
  out[o] = bright * (1 + w); out[o + 1] = bright * (1 + w * .15); out[o + 2] = bright * (1 - w * .7);
}
// Shape and tint travel together in the three numbers of an instance's colour: red carries the shape in steps of 4.
export const SHAPE_STEP = 4;
export function treeCode(x, z, h, broad, out, o) { treeTint(x, z, broad, out, o); out[o] += SHAPE_STEP * treeShape(x, z, h, broad); }

// ---------------------------------------------------------------- colours (linear)
const hex = n => [n >> 16, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
// Needles keep red under blue, bark keeps green under red: that is how the seasons know what is a leaf (groundlook.js).
// The three sets stay close enough to be one wood: fresh, deep and mossy greens of the same family.
const BARK = [0x5b4837, 0x5f4b3a, 0x5d4d3d], OLD = 0x8d8479;
const LEAVES = [
  [0x37653f, 0x467849, 0x3f6d46, OLD, 0x587f36, 0x558a3b, 0x70a049, 0x76a044],
  [0x32603a, 0x457a49, 0x3a693f, OLD, 0x567c33, 0x51883a, 0x74a24a, 0x7aa242],
  [0x3b6547, 0x4b7752, 0x416b4a, OLD, 0x5f7f3a, 0x5b883f, 0x749c50, 0x7a9e49],
];
const rnd = (a, b) => hash(a, b, 77) * 2 - 1;        // -1..1, the same on every machine

// ---------------------------------------------------------------- a shape = points [x, y, z, r, g, b] and faces
class Shape {
  points = []; faces = [];
  point(x, y, z, colour, shade) { this.points.push([x, y, z, ...colour.map(c => Math.max(0, Math.min(1, c * shade)))]); return this.points.length - 1; }
  face(a, b, c) { this.faces.push(a, b, c); }
}
function trunk(s, sides, r, top, colour, foot = 0) {
  const tip = s.point(0, top, 0, colour, .55), at = s.points.length;
  for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2; s.point(Math.sin(a) * r, foot, Math.cos(a) * r, colour, .9 + .15 * rnd(k, 5)); }
  for (let k = 0; k < sides; k++) s.face(at + k, at + (k + 1) % sides, tip);
}
// a limb or a broken branch: a thin three-sided spike
function limb(s, from, to, r, colour) {
  const tip = s.point(...to, colour, .8), at = s.points.length, d = [to[0] - from[0], to[2] - from[2]], l = Math.hypot(...d) || 1, sx = d[1] / l * r, sz = -d[0] / l * r;
  s.point(from[0] + sx, from[1] - r * .5, from[2] + sz, colour, .8); s.point(from[0] - sx, from[1] - r * .5, from[2] - sz, colour, .8); s.point(from[0], from[1] + r * .9, from[2], colour, .9);
  s.face(at, at + 1, tip); s.face(at + 1, at + 2, tip); s.face(at + 2, at, tip); s.face(at, at + 2, at + 1);
}

// ---- needle trees: tiers of branches. foot: where the lowest branches start; r: widest; belly: how high the widest part
// is; power: < 1 rounder, > 1 slimmer towards the tip; notch: gaps between branches; droop: hang of the tips; wild: unevenness
export const FIRS = [
  [
    { foot: .19, r: .52, belly: .20, power: .92, notch: .20, droop: .022, wild: .11, trunk: .070 },
    { foot: .06, r: .46, belly: .06, power: .95, notch: .16, droop: .018, wild: .07, trunk: .060 },
    { foot: .08, r: .60, belly: .14, power: .80, notch: .18, droop: .026, wild: .10, trunk: .070 },
  ],
  [
    { foot: .20, r: .55, belly: .24, power: .86, notch: .30, droop: .026, wild: .17, trunk: .075 },
    { foot: .06, r: .47, belly: .06, power: .90, notch: .22, droop: .018, wild: .10, trunk: .060 },
    { foot: .08, r: .64, belly: .16, power: .76, notch: .27, droop: .030, wild: .15, trunk: .075 },
  ],
  [
    { foot: .42, r: .50, belly: .40, power: .76, notch: .32, droop: .055, wild: .20, trunk: .070 },
    { foot: .15, r: .41, belly: .10, power: .92, notch: .24, droop: .040, wild: .12, trunk: .055 },
    { foot: .30, r: .57, belly: .30, power: .76, notch: .30, droop: .058, wild: .18, trunk: .070 },
  ],
];
const spread = (f, t) => { const up = Math.min(1, t / f.belly), k = .72 + .28 * ease(up); return f.r * k * (1 - Math.max(0, t - f.belly * .5) / (1 - f.belly * .5)) ** f.power; };
function fir(set, n, { tiers, sides, under, trunkSides }) {
  const s = new Shape(), leaf = hex(LEAVES[set][n]), bark = hex(BARK[set]);
  if (n === SNAG) return snag(s, set, { tiers, sides, under, trunkSides });
  const f = FIRS[set][n];
  if (trunkSides) trunk(s, trunkSides, f.trunk, .86, bark);
  // lower tiers stand further apart than the ones near the tip
  const level = i => f.foot + (1 - f.foot) * (i / tiers) ** .92 * .97;
  for (let i = 0; i < tiers; i++) {
    const y = level(i), gap = level(i + 1) - y, t = i / tiers, r = spread(f, t) * (1 + rnd(i * 3 + n, 1) * f.wild * .55);
    const top = i === tiers - 1 ? 1 : Math.min(.985, y + gap * (1.75 + .25 * rnd(i, n + 9)));
    // the tier leans a little to one side, so the outline is not a turned chess piece
    const lean = i === tiers - 1 ? 0 : f.wild * r * .5, turn = rnd(i, n + 20) * Math.PI, bright = .92 + .16 * t;
    const tip = s.point(Math.sin(turn) * lean * .3, top, Math.cos(turn) * lean * .3, leaf, (i === tiers - 1 ? 1.12 : .58) * bright);
    const rim = [];
    for (let k = 0; k < sides; k++) {
      const long = k % 2 === 0, a = (k + (i % 2) * 1 + rnd(k + i * 17, n + 31) * f.wild * 1.2) / sides * Math.PI * 2 + i * 1.9;
      const reach = r * (long ? 1 + rnd(k + i * 13, n + 41) * f.wild : 1 - f.notch);
      const py = y - (long ? f.droop * (.6 + r) : -gap * .30) + rnd(k + i * 7, n + 51) * f.wild * gap * .35;
      rim.push(s.point(Math.sin(a) * reach + Math.sin(turn) * lean, Math.max(.01, py), Math.cos(a) * reach + Math.cos(turn) * lean, leaf, (long ? 1.16 : .84) * bright));
    }
    for (let k = 0; k < sides; k++) s.face(rim[k], rim[(k + 1) % sides], tip);
    if (!under) continue;
    const mid = s.point(0, Math.min(top - .01, y + gap * .55), 0, leaf, .22);
    for (let k = 0; k < sides; k++) s.face(rim[(k + 1) % sides], rim[k], mid);
  }
  return s;
}
// the same number of points and faces as a fir: one bleached trunk with a few broken branches
function snag(s, set, { tiers, sides, under, trunkSides }) {
  const old = hex(OLD), base = [.075, .09, .065][set], tall = [.93, .72, 1][set], low = [.34, .26, .48][set];
  if (trunkSides) trunk(s, trunkSides, base, tall, old);
  for (let i = 0; i < tiers; i++) {
    const y = low + (tall - .12 - low) * i / tiers, a = i * 2.4 + 1 + set * 2, r = base * (1 - y) * .9, len = (.42 - .26 * i / tiers) * (.75 + .5 * Math.abs(rnd(i, 3 + set)));
    const wide = trunkSides ? r : .05, tip = s.point(0, trunkSides ? y + .06 : tall, 0, old, .8), rim = [];
    for (let k = 0; k < sides; k++) {
      const b = k / sides * Math.PI * 2 + a, out = k === 0 ? len : wide;
      rim.push(s.point(Math.sin(b) * out, k === 0 ? y + .05 : trunkSides ? y : i ? y : -.02, Math.cos(b) * out, old, k === 0 ? 1.05 : .8));
    }
    for (let k = 0; k < sides; k++) s.face(rim[k], rim[(k + 1) % sides], tip);
    if (!under) continue;
    const mid = s.point(0, y - .03, 0, old, .5);
    for (let k = 0; k < sides; k++) s.face(rim[(k + 1) % sides], rim[k], mid);
  }
  return s;
}

// ---- leafy trees: a crown of lumps [x, y, z, half width, half height], the first ones the largest; all are drawn near; limbs reach into them
export const CROWNS = [
  [
    [[-.20, .56, .08, .36, .22], [.24, .60, -.10, .34, .22], [.02, .76, .10, .33, .21], [.06, .54, .30, .26, .17], [-.02, .58, -.28, .26, .18]],
    [[0, .52, 0, .43, .25], [.13, .74, .08, .32, .22], [-.19, .70, -.10, .29, .19], [.10, .50, -.27, .25, .17], [-.12, .47, .25, .24, .16]],
    [[0, .50, .03, .29, .21], [.08, .70, -.04, .25, .19], [-.05, .86, .03, .18, .14], [-.13, .48, -.12, .19, .15], [.14, .47, -.09, .18, .14]],
    [[0, .36, 0, .21, .20], [.03, .57, .03, .22, .21], [-.02, .77, -.01, .17, .18], [.01, .91, .01, .09, .10], [.06, .46, -.06, .16, .15]],
  ],
  [
    [[-.25, .55, .06, .30, .19], [.27, .58, -.08, .30, .19], [.02, .80, .03, .30, .17], [.04, .56, .30, .27, .17], [-.04, .60, -.29, .27, .18]],
    [[0, .48, .02, .37, .21], [.18, .66, .12, .28, .19], [-.20, .65, .07, .28, .19], [.02, .84, 0, .24, .16], [.02, .64, -.23, .27, .18]],
    [[0, .42, .03, .26, .17], [.11, .60, .06, .22, .16], [-.11, .62, -.06, .21, .16], [.02, .78, .02, .20, .15], [-.02, .91, 0, .12, .09]],
    [[0, .30, 0, .18, .15], [.05, .46, .05, .19, .16], [-.05, .60, -.03, .18, .15], [.03, .74, .01, .16, .14], [-.01, .87, .01, .11, .12]],
  ],
  [
    [[-.29, .60, .08, .29, .15], [.30, .63, -.05, .29, .15], [.02, .83, .03, .30, .15], [.09, .62, .30, .28, .15], [-.08, .66, -.30, .28, .16]],
    [[0, .58, .02, .32, .18], [.20, .70, .13, .25, .15], [-.22, .70, .06, .25, .15], [.02, .87, 0, .22, .13], [.03, .70, -.24, .24, .15]],
    [[.02, .55, .05, .21, .12], [.14, .68, .06, .18, .11], [-.13, .70, -.06, .18, .12], [.03, .82, .03, .17, .11], [-.02, .93, 0, .10, .07]],
    [[0, .40, 0, .16, .13], [.05, .53, .05, .17, .13], [-.05, .65, -.03, .16, .13], [.03, .77, .01, .14, .12], [-.01, .89, .01, .10, .11]],
  ],
];
const G = (1 + Math.sqrt(5)) / 2, L = Math.hypot(1, G);
const ICO = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(p => p.map(v => v / L));
const ICO_FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
const OCTA = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]], OCTA_FACES = [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1];
const middle = lumps => { let lo = 1, hi = 0, x = 0, z = 0, w = 0; for (const [a, y, b, r, v] of lumps) { lo = Math.min(lo, y - v); hi = Math.max(hi, y + v); x += a * r * r; z += b * r * r; w += r * r; } return { x: x / w, y: (lo + hi) / 2, z: z / w, lo, hi }; };
// how far the crown reaches from its middle in a direction
function reachOf(lumps, c, d) {
  let far = .1;
  for (const [x, y, z, r, v] of lumps) {
    const o = [(c.x - x) / r, (c.y - y) / v, (c.z - z) / r], e = [d[0] / r, d[1] / v, d[2] / r];
    const A = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, B = o[0] * e[0] + o[1] * e[1] + o[2] * e[2], C = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1, D = B * B - A * C;
    if (D > 0) far = Math.max(far, (-B + Math.sqrt(D)) / A);
  }
  return far;
}
// light on a leaf at a point: the lower and inner parts of a crown are darker, and where lumps meet
function leafLight(lumps, c, p, self) {
  let deep = 0;
  for (const [i, [x, y, z, r, v]] of lumps.entries()) if (i !== self) deep = Math.max(deep, 1.15 - Math.hypot((p[0] - x) / r, (p[1] - y) / v, (p[2] - z) / r));
  const up = Math.max(0, Math.min(1, (p[1] - c.lo) / (c.hi - c.lo)));
  return (.46 + .72 * ease(up)) * (1 - .62 * Math.min(1, Math.max(0, deep) * 1.3));
}
function leafy(set, n, level) {
  const s = new Shape(), lumps = CROWNS[set][n - 4], leaf = hex(LEAVES[set][n]), bark = hex(n === 6 && set ? 0x8f8579 : BARK[set]), c = middle(lumps);
  if (level.trunkSides) trunk(s, level.trunkSides, .07, c.lo + (c.hi - c.lo) * .6, bark);
  for (let i = 0; i < (level.limbs || 0); i++) {
    const [x, y, z, , v] = lumps[(i + (n === 5 || n === 6 ? 1 : 0)) % lumps.length], from = Math.max(.16, Math.min(c.lo + .02 + i * .025, y - .1));
    limb(s, [x * .04, from, z * .04], [x * .85, y - v * .15, z * .85], .032, bark);
  }
  if (level.far) {
    // six points around the crown; the lowest one is in the ground, in place of a trunk
    for (const d of OCTA) { const k = reachOf(lumps, c, d) * (d[1] ? 1 : 1.04), p = d[1] < 0 ? [0, -.12, 0] : [c.x + d[0] * k, c.y + d[1] * k, c.z + d[2] * k]; s.point(...p, leaf, d[1] < 0 ? .40 : d[1] ? 1.02 : .80); }
    s.faces.push(...OCTA_FACES); return s;
  }
  const ball = (centre, size, self) => {
    const at = s.points.length;
    ICO.forEach((d, k) => { const g = size(d, k), p = [centre[0] + d[0] * g[0], centre[1] + d[1] * g[1], centre[2] + d[2] * g[0]]; s.point(...p, leaf, leafLight(lumps, c, p, self) * (1 + .10 * rnd(k + 5, self + n * 9 + 60))); });
    for (const f of ICO_FACES) s.faces.push(at + f);
  };
  const whole = d => { const k = reachOf(lumps, c, d) * 1.02; return [k, k]; };
  if (level.lumps) for (const [i, [x, y, z, r, v]] of lumps.slice(0, level.lumps).entries()) ball([x, y, z], (d, k) => { const w = 1.05 + .15 * rnd(k + i * 12, n * 5 + 90); return [r * w, v * w * (d[1] < -.4 ? .84 : 1)]; }, i);
  else { ball([c.x, c.y, c.z], whole, -1); if (level.extra) { const [x, y, z, r, v] = lumps[n === 4 ? 2 : 1]; ball([x, y, z], () => [r * 1.12, v * 1.12], 1); } }
  return s;
}
// the simplest needle tree: four faces up, four down to a point in the ground, in place of a trunk
function farFir(set, n) {
  const s = new Shape(), leaf = hex(LEAVES[set][n]), f = FIRS[set][n];
  const y = n === SNAG ? .3 : f.foot + .03, r = n === SNAG ? .07 : spread(f, .12) * .98;
  s.point(0, n === SNAG ? [.9, .7, .97][set] : .99, 0, leaf, .86);
  for (let k = 0; k < 4; k++) s.point([1, 0, -1, 0][k] * r, y, [0, 1, 0, -1][k] * r, leaf, .82);
  s.point(0, -.06, 0, leaf, n === SNAG ? .8 : .28); s.faces.push(...OCTA_FACES); return s;
}

// ---------------------------------------------------------------- levels: near (or `plain` on Low), middle, far
// All shapes of a kind have the same faces, so a tree costs the same whichever set it is from: keep these numbers low.
const LEVELS = { near: [{ tiers: 6, sides: 8, under: true, trunkSides: 5 }, { lumps: 5, limbs: 4, trunkSides: 5 }],
  plain: [{ tiers: 3, sides: 8, under: true, trunkSides: 5 }, { extra: true, trunkSides: 5 }],
  middle: [{ tiers: 3, sides: 6, trunkSides: 3 }, { trunkSides: 3 }] };
const build = (level, n) => { const set = n >> 3, k = n & 7; return level === 'far' ? k < 4 ? farFir(set, k) : leafy(set, k, { far: true }) : (k < 4 ? fir : leafy)(set, k, LEVELS[level][k < 4 ? 0 : 1]); };

// Where a point of a tree goes when the tree turns into its simpler shape: straight out (or in) from the middle of the
// tree onto that shape's outside, and that place's colour. So the two look the same at the moment one replaces the other.
function onto(p, shape, n) {
  const flat = !isLeafy(n), c = flat ? null : middle(CROWNS[n >> 3][(n & 7) - 4]);
  let lo = Infinity, hi = -Infinity; for (const f of shape.faces) { const y = shape.points[f][1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const y = Math.max(lo + 1e-4, Math.min(hi - 1e-4, p[1])), from = flat ? [0, y, 0] : [0, c.y, 0], d = flat ? [p[0], 0, p[2]] : [p[0], p[1] - c.y, p[2]], len = Math.hypot(...d);
  if (len < 1e-3) return null;
  let far = 0, best = null;
  for (let i = 0; i < shape.faces.length; i += 3) {
    const [A, B, C] = [0, 1, 2].map(k => shape.points[shape.faces[i + k]]);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], e = d.map(q => q / len);
    const px = e[1] * v[2] - e[2] * v[1], py = e[2] * v[0] - e[0] * v[2], pz = e[0] * v[1] - e[1] * v[0], det = u[0] * px + u[1] * py + u[2] * pz;
    if (Math.abs(det) < 1e-9) continue;
    const w = [from[0] - A[0], from[1] - A[1], from[2] - A[2]], a = (w[0] * px + w[1] * py + w[2] * pz) / det; if (a < -1e-6 || a > 1 + 1e-6) continue;
    const qx = w[1] * u[2] - w[2] * u[1], qy = w[2] * u[0] - w[0] * u[2], qz = w[0] * u[1] - w[1] * u[0], b = (e[0] * qx + e[1] * qy + e[2] * qz) / det; if (b < -1e-6 || a + b > 1 + 1e-6) continue;
    const t = (v[0] * qx + v[1] * qy + v[2] * qz) / det;
    if (t > far) { far = t; best = [from[0] + e[0] * t, from[1] + e[1] * t, from[2] + e[2] * t, ...[3, 4, 5].map(k => A[k] * (1 - a - b) + B[k] * a + C[k] * b)]; }
  }
  return best;
}
const packed = c => { const [r, g, b] = c.map(v => Math.round(Math.sqrt(Math.max(0, Math.min(1, v))) * 255)); return r + g * 256 + b * 65536; };

// Seen from outside a simpler shape shows more of its shaded sides, and a wood of them was up to a fifth darker than the same
// wood near by. Its colours make up for that: [needle, leafy] tip, sides, foot; measured on whole woods in all lights.
const LIFT = { middle: [[1.11, 1.11, 1.11], [1.15, 1.15, 1.15]], far: [[1.22, 1.24, 1.5], [1.12, 1.30, 1.6]] };
function lifted(level, n) {
  const s = build(level, n), up = LIFT[level]?.[isLeafy(n) ? 1 : 0]; if (!up || (n & 7) === SNAG) return s;
  s.points.forEach((p, k) => { const f = up[level !== 'far' || k === 0 ? 0 : k < 5 ? 1 : 2]; for (let i = 3; i < 6; i++) p[i] = Math.min(1, p[i] * f); }); return s;
}

// One level: the faces of a needle tree and of a leafy one (the same for all shapes of the kind), and a
// table of points for the graphics card, `width` points a row. Rows 2n: shape n; rows 2n + 1: the same turned into `next`.
export function treeTable(level, next = null) {
  const shapes = TREE_SHAPES.map((_, n) => lifted(level, n)), width = Math.max(...shapes.map(s => s.points.length));
  const data = new Float32Array(width * TREE_SHAPES.length * 2 * 4);
  shapes.forEach((s, n) => {
    const other = next && lifted(next, n);
    s.points.forEach((p, k) => {
      const q = other && onto(p, other, n) || p;
      data.set([p[0], p[1], p[2], packed(p.slice(3))], (n * 2 * width + k) * 4);
      data.set([q[0], q[1], q[2], packed(q.slice(3))], ((n * 2 + 1) * width + k) * 4);
    });
  });
  return { width, rows: TREE_SHAPES.length * 2, data, shapes, faces: [shapes[0].faces, shapes[4].faces], points: [shapes[0].points.length, shapes[4].points.length] };
}

// For the picture from the air (aerialpaint.js): every shape's colour and its radius as a share of the height
export function crownLooks() {
  return TREE_SHAPES.map((_, n) => {
    const s = build('far', n), rim = s.points.slice(1, 5), c = [3, 4, 5].map(k => (s.points[0][k] + rim.reduce((a, p) => a + p[k], 0) / 4) / 2);
    const leafy = isLeafy(n), w = leafy ? .65 : .28;
    return { colour: c, radius: Math.max(.03, rim.reduce((a, p) => a + Math.hypot(p[0], p[2]), 0) / 4 * w * (leafy ? 1 : .9)) };
  });
}
