// What the detailed look adds to each aircraft (called by aircraft.js): engines with depth, glass and frames, landing gear,
// lamps, panel lines. Places come from the old models. Model space: +x left wing, +y up, +z nose, metres.
import * as THREE from 'three';
import { Body, Wing, sheet, off, unit, mix } from './aircraftkit.js';
import { Parts, linear } from './partskit.js';
import { VehicleRubber } from './vehiclepaint.js';

const PI = Math.PI, TAU = PI * 2, DEG = PI / 180, FLIP = new THREE.Matrix4().makeScale(-1, 1, 1), M = () => new THREE.Matrix4();
const both = (list, fn) => { for (const k of [list].flat()) { fn(k, 1); k.moved(FLIP, () => fn(k, -1)); } };
// what is turned round x in partskit.js, turned round a line along z instead (its x is z here)
const along = (x, y, z) => M().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(x, y, z);
const upright = (x, y, z, turn = 0) => M().makeRotationZ(PI / 2 + turn).setPosition(x, y, z);

// ---- lines on skins
const hoop = (ink, b, z, a0 = 0, a1 = TAU, o = {}) => ink.seam(Array.from({ length: 49 }, (_, i) => b.on(z, mix(a0, a1, i / 48))), { closed: a1 - a0 > 6.28, sides: [], ...o });
const run = (ink, b, a, z0, z1, o = {}) => { const n = Math.max(2, Math.ceil((z0 - z1) / .4)); ink.seam(Array.from({ length: n + 1 }, (_, i) => b.on(mix(z0, z1, i / n), a)), { sides: [], ...o }); };
// a door or hatch: z0…z1, angles a0…a1, with round corners
const hatch = (ink, b, z0, z1, a0, a1, o = {}) => { const r = .22, P = []; for (const [cz, ca, w] of [[0, 1, 0], [1, 1, 1], [1, 0, 2], [0, 0, 3]]) for (let i = 0; i <= 5; i++) { const t = (w + i / 5) * PI / 2, u = cz ? 1 - r + r * Math.sin(w === 1 ? i / 5 * PI / 2 : PI / 2 - i / 5 * PI / 2) * 1 : r - r * Math.sin(w === 3 ? i / 5 * PI / 2 : PI / 2 - i / 5 * PI / 2), v = ca ? 1 - r + r * Math.sin(w === 0 ? i / 5 * PI / 2 : PI / 2 - i / 5 * PI / 2) : r - r * Math.sin(w === 2 ? i / 5 * PI / 2 : PI / 2 - i / 5 * PI / 2); P.push([u, v, t]); }
  const at = P.map(([u, v]) => b.on(mix(z0, z1, u), mix(a0, a1, v))); ink.line([...at, at[0]], { closed: true, ...o }); };
const rib = (ink, w, x, o = {}, sides = [1, -1], c0 = .01, c1 = .99) => { for (const s of sides) ink.seam([c0, ...w.C.filter(c => c > c0 + .004 && c < c1 - .004), c1].map(c => w.on(x, c, s)), { sides: [], ...o }); };
const spar = (ink, w, c, x0, x1, o = {}, sides = [1, -1]) => { for (const s of sides) ink.seam([x0, ...w.S.map(q => q[0]).filter(x => x > x0 + .01 && x < x1 - .01), x1].map(x => w.on(x, typeof c === 'function' ? c(x) : c, s)), { sides: [], ...o }); };
// ---- paint and glass on skins
const patch = (k, b, z0, z1, a0, a1, lift = .006, n = 8) => sheet(k, b.cuts(z0, z1).map(z => Array.from({ length: n + 1 }, (_, i) => b.on(z, mix(typeof a0 === 'function' ? a0(z) : a0, typeof a1 === 'function' ? a1(z) : a1, i / n), lift))));
// a pane with round corners, middle [z, angle], half sizes [along z, along the angle], and its frame
function pane(k, b, z, a, hz, ha, { frame = .02, color = '#0c151c', rim = '#8f979d', lift = .009, n = 16, power = 4, surface = 'glass', shape = null } = {}) {
  const w = Math.max(.05, Math.hypot(b.at(z, a)[0], b.at(z, a)[1] - b.row(z)[3])), at = (q, more) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * TAU + PI / n, c = Math.cos(t), s = Math.sin(t), r = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power); return b.on(z + c * r * (hz + more), a + s * r * (ha + more / w), q); });
  const inner = at(lift, 0), m = b.on(z, a, lift); k.paint(color, surface); if (hz > .16 || ha * w > .16) { const mid = inner.map(([p]) => { const y = [0, 1, 2].map(q => mix(m[0][q], p[q], .5)); return y; }); const zs = 6, as = 6, r = (u, v) => { const c = Math.abs(u), s = Math.abs(v), l = Math.max(c, s) / ((c ** power + s ** power) ** (1 / power) || 1); return b.on(z + u * hz * l, a + v * ha * l, lift); }; sheet(k, Array.from({ length: zs + 1 }, (_, i) => Array.from({ length: as + 1 }, (_, j) => r(i / zs * 2 - 1, j / as * 2 - 1)))); } else for (let i = 0; i < n; i++) k.put(m[0], inner[i][0], inner[i + 1][0], m[1], inner[i][1], inner[i + 1][1]);
  if (frame) { k.paint(rim, 'satin'); sheet(k, [at(lift - .001, -.001), at(lift + .003, frame * .45), at(.002, frame)]); }
}
// ---- parts all aircraft have
// wheels: a tyre with grooves round it and round shoulders, a dished rim with holes and bolts. at: places on one axle
const wheels = new Map();
export function planeWheel({ r, w, rim, lite = false, at = [0], holes = 9, few = at.length > 2 }) {
  const id = [r, w, rim, lite, at].join('|'); let kit = wheels.get(id);
  if (!kit) {
    const t = new Parts('#1f2025'), k = new Parts(), h = w / 2, e = r - rim, seg = lite ? few ? 8 : 12 : few ? 26 : 36, last = Math.max(...at), first = Math.min(...at);
    for (const x of at) for (const q of [t, k]) q.moved(M().makeTranslation(x, 0, 0), () => {
      if (q === t) { const half = lite ? [[r, 0], [r - e * .10, h * .72], [rim + e * .5, h], [rim, h * .8]] : few ? [[r, h * .30], [r - .012, h * .33], [r, h * .40], [r - e * .08, h * .70], [r - e * .26, h * .94], [r - e * .5, h], [rim, h * .80]] : [[r, h * .07], [r, h * .30], [r - .010, h * .32], [r - .010, h * .37], [r - .001, h * .39], [r - e * .06, h * .66], [r - e * .20, h * .90], [r - e * .42, h], [rim + e * .28, h * .97], [rim, h * .80]], left = half.map(([a, b]) => [a, -b]).reverse(); t.turned([...left, ...lite || few ? [] : [[r - .010, -h * .05], [r - .010, h * .05]], ...half], seg, '#1f2025', 'rubber', { hard: .5 }); return; }
      for (const s of [1, -1]) { if (few && x !== (s > 0 ? last : first)) { k.turned([[.001, h * .5], [rim * 1.02, h * .5]].map(([a, b]) => [a, b * s])[s > 0 ? 'reverse' : 'slice'](), seg, null, 'alloy'); continue; } k.turned([[.001, h * .72], [rim * .24, h * .72], [rim * .30, h * .50], ...lite ? [] : [[rim * .52, h * .40]], [rim * .80, h * .50], [rim * .90, h * .84], [rim * 1.02, h * .86], [rim * 1.02, h * .74]].map(([a, b]) => [a, b * s])[s > 0 ? 'reverse' : 'slice'](), seg, null, 'alloy', { hard: .8 });
        if (!lite) { for (let i = 0; i < holes; i++) { const a = i / holes * TAU, y = rim * .64 * Math.cos(a), z = rim * .64 * Math.sin(a); k.panel(Array.from({ length: 10 }, (_, j) => { const b = j / 10 * TAU; return [s * (h * .47), y + rim * .085 * Math.cos(b), z + rim * .085 * Math.sin(b)]; }), [s, 0, 0], '#0c0d0e', 'dark'); } for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.tube([s * h * .68, rim * .17 * Math.cos(a), rim * .17 * Math.sin(a)], [s * h * .78, rim * .17 * Math.cos(a), rim * .17 * Math.sin(a)], rim * .035, '#54585e', 'steel', { seg: 5, open: true }); } } } });
    wheels.set(id, kit = [t.geometry(), k.geometry()]); kit.forEach(g => g.computeBoundingSphere());
  }
  const [tyre, rimOf] = kit.map(g => { const c = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) c.setAttribute(n, a); c.setIndex(g.index); c.boundingSphere = g.boundingSphere.clone(); return c; }); return { tyre, rim: rimOf };
}
const GLASS = { left: ['#b01a22', 'red'], right: ['#0f7a3c', 'gloss'], tail: ['#e8ecee', 'bulb'], strobe: ['#e8ecee', 'bulb'] };
export function navLamps(k, nav, r = .05, lite = false) { for (const [role, p] of Object.entries(nav)) { const [c, s] = GLASS[role], flat = role === 'tail' ? [.8, .8, 1.1] : role === 'strobe' ? [.8, 1, .8] : [.6, .7, 1.5]; k.ball([p.x, p.y, p.z], flat.map(q => q * r), c, s, { seg: lite ? 8 : 16 }); if (!lite) k.ball([p.x - Math.sign(p.x) * r * .35, p.y - (role === 'strobe' ? r * .5 : 0), p.z + (role === 'tail' ? r * .5 : 0)], flat.map((q, i) => q * r * (i === 2 ? 1.12 : 1.02)), '#5b6167', 'steel', { seg: 14 }); } }
// flaps: a wedge that ends in an edge, in place of the plank
export function flapWedges(add, model, lite, role = 'trim') { for (const h of model.children.filter(o => o.name === 'flap')) { const m = h.children[0], { width: w, height: t, depth: d } = m.geometry.parameters, k = add(h)[role]; k.inset = true; k.paint(null, SURFACE_OF[role] || 'paint'); const W = new Wing([[0, .012, -d, t * .5, .16], [w, .012, -d, t * .5, .16]], true, true), s = Math.sign(m.position.x); k.moved(M().makeScale(s, 1, 1), () => W.skin2(k)); } }
let SURFACE_OF = {}; const wear = s => { SURFACE_OF = s; };      // paint role → surface, for the parts below
// speed brakes: a plate that lies on the skin, with holes' rims and ribs below. y(x, z) = the skin
export function brakes(add, model, y, { thick = .022, lite = false } = {}) {
  for (const h of model.children.filter(o => o.name === 'speed-brake')) {
    const m = h.children[0], { width: w, depth: d } = m.geometry.parameters, k = add(h).trim, H = h.position, x0 = H.x + m.position.x - w / 2, z0 = H.z + m.position.z + d / 2, nx = lite ? 3 : 8, nz = lite ? 2 : 6, P = (i, j, e) => { const x = x0 + w * i / nx, z = z0 - d * j / nz, q = y(x, z), g = .004, n = unit([-(y(x + g, z) - y(x - g, z)) / (2 * g), 1, -(y(x, z + g) - y(x, z - g)) / (2 * g)]); return [[x - H.x + n[0] * e, q - H.y + n[1] * e, z - H.z + n[2] * e], n]; };
    k.paint(null, SURFACE_OF.trim); const top = Array.from({ length: nx + 1 }, (_, i) => Array.from({ length: nz + 1 }, (_, j) => P(i, j, thick))), low = top.map((r, i) => r.map((_, j) => { const [p, n] = P(i, j, -.012); return [p, n.map(v => -v)]; })); sheet(k, top); sheet(k, low);
    const edge = (a, b, n) => { for (let i = 1; i < a.length; i++) { k.put(a[i - 1][0], a[i][0], b[i][0], n, n, n); k.put(a[i - 1][0], b[i][0], b[i - 1][0], n, n, n); } }; edge(top[0], low[0], [-1, 0, 0]); edge(top[nx], low[nx], [1, 0, 0]); edge(top.map(r => r[0]), low.map(r => r[0]), [0, 0, 1]); edge(top.map(r => r[nz]), low.map(r => r[nz]), [0, 0, -1]);
    if (!lite) for (const f of [.2, .5, .8]) { const a = P(f * nx, .4, -.03)[0], b = P(f * nx, nz - .4, -.03)[0]; k.pipe([a, b], .012, null, SURFACE_OF.trim, { seg: 6 }); }
  }
}
// a landing gear leg beside its wheel (side: where the wheel is from it), top at 0, wheel's middle at y = -drop
export function leg(k, { drop, r = .055, side = 0, reach = .17, wide = .2, brace = 1, color = '#c9cdd0', lite = false }) {
  const x = -side * reach, foot = -drop; k.tube([x, .05, 0], [x, foot * .62, 0], r, color, 'gloss', { seg: lite ? 8 : 20 }); k.tube([x, foot * .60, 0], [x, foot + .02, 0], r * .68, '#c7ccd1', 'chrome', { seg: lite ? 8 : 18 });
  k.tube([x - side * r * 1.2 - (side ? 0 : wide / 2), foot, 0], [side ? side * wide * .35 : wide / 2, foot, 0], r * .62, '#7d848a', 'steel', { seg: lite ? 8 : 16 }); if (lite) return;
  k.tube([x, foot * .58, 0], [x, foot * .66, 0], r * 1.22, '#8d949a', 'steel', { seg: 20, bevel: .005 }); k.tube([x, foot + .07, 0], [x, foot - .05, 0], r * 1.05, color, 'gloss', { seg: 18, bevel: .008 });
  // torque links behind, drag brace ahead, a hose
  const e = [x, foot * .78, -r * 2.6]; k.pipe([[x, foot * .60, -r * .8], e, [x, foot + .05, -r * .8]], r * .26, '#8d949a', 'steel', { seg: 8 }); k.ball(e, [r * .4, r * .4, r * .4], '#6b7076', 'steel', { seg: 10 });
  if (brace) k.pipe([[x, foot * .56, r * .6], [x, .02, brace * drop * .42]], r * .5, color, 'gloss', { seg: 10 }); k.pipe([[x + r * 1.1, 0, -r * .4], [x + r * 1.3, foot * .5, -r * .6], [x + r * .8, foot * .8, -r * 1.1], [x + r * .7, foot + .03, -r * .4]], .008, '#15171a', 'rubber', { smooth: 2, seg: 6 });
}
// a jet nozzle of overlapping petals round a dark duct with the turbine at its end. z: from the collar to the mouth, r: radii there
export function nozzle(k, [x, y], { z0, z1, r0, r1, petals = 16, depth = .8, inside = .86, seg = 48, lite = false, color = '#6d6a66', dark = '#1c1b1b', sx = 1 }) {
  k.moved(M().makeTranslation(x, y, 0).scale(new THREE.Vector3(sx, 1, 1)), () => k.moved(along(0, 0, 0), () => {
    if (lite) k.turned([[r0, z0], [r1, z1], [r1 * .94, z1]].reverse(), 14, color, 'burnt', { hard: .5 });
    else { const n = 6, step = TAU / petals; for (let i = 0; i < petals; i++) { const a = i * step, g = step * .055, at = q => { const t = q / n, bow = Math.sin(t * PI) * .018; return [mix(r0, r1, t) + bow, mix(z0, z1, t)]; };
        k.turned([...Array.from({ length: n + 1 }, (_, q) => at(n - q)), [r0 * .96, z0]], 4, i % 2 ? color : '#77736d', 'burnt', { from: a + g, to: a + step - g, hard: .5 }); }
      k.turned([[r0 * .97, z0 - .01], [r1 * .972, z1 + .03]].reverse(), seg, '#2b2a2a', 'iron');                       // seen through the gaps
      k.turned([[r1, z1], [r1 * .985, z1 - .012], [r1 * .955, z1 - .004]].reverse(), seg, '#8a8580', 'burnt', { hard: -1 }); }
    const zi = z0 + depth, s = lite ? 14 : seg; k.turned([[r1 * .955, z1], [r1 * inside, mix(z1, z0, .5)], [r1 * inside * 1.04, z0], [r1 * inside, zi]].reverse(), s, dark, 'hot', { hard: .2 });
    if (!lite) for (let i = 0; i < petals; i++) { const a = (i + .5) / petals * TAU, at = (z, q) => [z, q * Math.cos(a), q * Math.sin(a)]; k.pipe([at(z1 + .02, r1 * .945), at(mix(z1, z0, .5), r1 * inside * .985), at(z0, r1 * inside * 1.02)], .010, '#4c4845', 'burnt', { seg: 5 }); }
    // the turbine: hub, vanes, flame holder
    const R = r1 * inside, zt = zi - .02; k.turned([[.001, zt], [R, zt]], s, '#0b0a0a', 'dark'); if (!lite) { for (let i = 0; i < 30; i++) { const a = i / 30 * TAU, b = a + .10; k.panel([[zt - .005, R * .34 * Math.cos(a), R * .34 * Math.sin(a)], [zt - .005, R * Math.cos(a), R * Math.sin(a)], [zt - .06, R * Math.cos(b), R * Math.sin(b)], [zt - .06, R * .34 * Math.cos(b), R * .34 * Math.sin(b)]], [-1, 0, 0], '#5b4a3e', 'hot'); }
      k.ring(R * .62, .014, zt - .14, 32, '#7a5a44', 'hot', 6); k.ring(R * .32, .012, zt - .14, 24, '#7a5a44', 'hot', 6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.pipe([[zt - .14, 0, 0], [zt - .14, R * Math.cos(a), R * Math.sin(a)]], .010, '#5b4a3e', 'hot', { seg: 5 }); } }
    k.turned([[R * .36, zt], [R * .30, zt - .10], [R * .14, zt - .20], [.001, zt - .23]].reverse(), s, '#4a4038', 'hot', { hard: 0 });
  }));
}
// blades of a fan or compressor on a disc that looks along +z (or back: dir -1), hub included
export function fan(k, [x, y, z], R, { blades = 22, hub = .3, color = '#8f969c', cone = .32, twist = .30, back = '#0a0b0c', spiral = false, sx = 1, sy = 1 } = {}) {
  k.moved(M().makeTranslation(x, y, z).scale(new THREE.Vector3(sx, sy, 1)), () => {
    k.moved(along(0, 0, 0), () => { k.turned([[R, -.09], [.001, -.09]], 40, back, 'dark'); k.turned([[R * hub, -.05], [R * hub, 0], [R * hub * .82, cone * .4], [R * hub * .45, cone * .8], [.001, cone]], 28, '#2c3034', 'satin', { hard: 0 }); });
    for (let i = 0; i < blades; i++) { const a = i / blades * TAU, n = 3, rows = Array.from({ length: n + 1 }, (_, j) => { const r = mix(R * hub * .95, R * .985, j / n), b = a + .22 * (j / n) ** 2, w = R * mix(.075, .115, j / n), t = mix(.95, twist + .45, j / n), c = Math.cos(b), s = Math.sin(b), dx = -s * Math.sin(t) * w, dy = c * Math.sin(t) * w, dz = Math.cos(t) * w * .8, nn = unit([-s * Math.cos(t), c * Math.cos(t), Math.sin(t)]); return [[[r * c - dx, r * s - dy, -.04 + dz - .02], nn], [[r * c + dx, r * s + dy, -.06 - dz + .02], unit([nn[0] * .9, nn[1] * .9, nn[2] + .5])]]; }); k.paint(color, 'steel'); sheet(k, rows); }
    if (spiral) { const h = R * hub; k.paint('#e9ebec', 'gloss'); const P = Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = t * 4.2, r = h * mix(.12, .86, t), z2 = cone * (1 - (r / h) ** 1.7) + .008; return [.35, 1].map(w => [[r * Math.cos(a) * (1 + .16 * w), r * Math.sin(a) * (1 + .16 * w), z2 + .012 - .03 * w], [Math.cos(a) * .5, Math.sin(a) * .5, .7]]); }); sheet(k, P); }
  });
}
// an aerial: a small swept blade standing on the skin
const aerial = (k, [x, y, z], h = .12, up = 1, color = '#d7dadb') => k.moved(M().makeRotationZ(up * PI / 2).setPosition(x, y, z), () => { k.paint(color, 'gloss'); new Wing([[-.02, .07, -.06, .008], [h, .0, -.075, .005]], true, true).skin2(k); });
const wicks = (k, list) => { for (const [x, y, z] of list) k.tube([x, y, z + .02], [x, y, z - .10], .0035, '#1a1c1e', 'plastic', { seg: 5, open: true }); };
// triangles of an old mesh with corner colours, picked by colour
const oldFaces = (k, mesh, want) => { const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color; for (let i = 0; i < p.count; i += 3) { const col = [c.getX(i), c.getY(i), c.getZ(i)], s = want(col, c.itemSize > 3 ? c.getW(i) : 1); if (!s) continue; k.paint('#ffffff', s); k.colour = col; const V = (a, j) => [a.getX(i + j), a.getY(i + j), a.getZ(i + j)]; k.put(V(p, 0), V(p, 1), V(p, 2), V(n, 0), V(n, 1), V(n, 2)); } };
const same = (a, hex) => { const b = linear(hex); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < .002; };

// a jet's gear: strut inside the wheel, a door beside it; the nose wheel in a fork that turns with it
function jetGear(add, model, lite, skin = 'military') {
  model.userData.wheels.forEach((w, i) => { const s = Math.sign(w.leg.position.x), d = -w.holder.position.y, q = add(w.leg).fixed; if (i) { leg(q, { drop: d, side: s, reach: .185, wide: .25, brace: -1, lite }); } else { q.tube([0, .05, 0], [0, -.44, 0], .055, '#c9cdd0', 'gloss', { seg: 18 }); q.tube([0, -.42, 0], [0, -.55, 0], .040, '#c7ccd1', 'chrome', { seg: 16 }); if (!lite) { q.pipe([[0, -.38, .03], [0, .02, .42]], .024, '#c9cdd0', 'gloss', { seg: 10 }); q.tube([0, -.30, .06], [0, -.30, .10], .055, '#dfe4e8', 'bulb', { seg: 20 }); }
      const f = add(w.holder).fixed; f.box(.36, .06, .09, [0, .40, 0], '#c9cdd0', 'gloss', { bevel: .015 }); f.tube([0, .40, 0], [0, .46, 0], .05, '#c9cdd0', 'gloss', { seg: 16 }); for (const e of [1, -1]) f.pipe([[e * .16, .41, 0], [e * .165, .2, -.01], [e * .165, 0, 0]], [.028, .024, .030], '#c9cdd0', 'gloss', { seg: 10 }); f.tube([-.18, 0, 0], [.18, 0, 0], .028, '#7d848a', 'steel', { seg: 14 }); }
    // a door on the outer side of the leg
    const D = add(w.leg).body; D.paint(null, skin); if (i) D.box(.022, .52, .62, [s * .20, -.20, -.02], null, skin, { bevel: .01, rz: s * .10 }); else for (const e of [1, -1]) D.box(.018, .34, .70, [e * .22, -.12, .02], null, skin, { bevel: .008, rz: e * .16 }); });
}
// ---------------------------------------------------------------- fighter
const rakeAt = ([p, n]) => { const t = Math.max(0, Math.min(1, (p[2] - 1.1) / 1.15)); return [[p[0], p[1], p[2] + (p[1] + .1) * .5 * t], n]; };
export function fighterDetails(add, model, { bodies: B, wings, lite }) {
  const k = add(model), ud = model.userData, fixed = k.fixed; wear({ body: 'military', trim: 'military' }); navLamps(fixed, ud.lights.nav, .05, lite);
  const [ventral, , wing, aileron, tail, fin, rudder] = wings;
  nozzle(fixed, [0, 0], { z0: -4.98, z1: -5.85, r0: .605, r1: .505, petals: 18, depth: .1, lite }); fixed.moved(along(0, 0, 0), () => fixed.turned([[.600, -5.02], [.622, -4.99], [.628, -4.80], [.60, -4.72]].reverse(), lite ? 14 : 48, '#5a5b5c', 'burnt', { hard: .5 }));
  // intakes: a thin round lip, a duct that runs back into the dark and the compressor at its end
  for (const s of [1, -1]) for (const q of [k.body, fixed]) q.moved(M().makeTranslation(s, 0, 0), () => {
    if (q === k.body) { q.paint(null, 'military'); B.intake.skin(q, { front: false, lite, move: rakeAt }); return; }
    const zs = lite ? [2.25, 1.2] : [2.25, 2.0, 1.7, 1.3, .9], inner = new Body({ rows: [[2.25, .218, -.498, .278], [1.6, .225, -.50, .29], [.8, .22, -.46, .30]], n: B.intake.n }), N = B.intake.around(lite), ring = (b, z, flip, lift = 0) => Array.from({ length: N + 1 }, (_, i) => { const [p, n] = rakeAt(b.on(z, i / N * TAU, lift)); return [p, flip ? n.map(v => -v) : n]; });
    const lip = Array.from({ length: N + 1 }, (_, i) => { const a = i / N * TAU, o = rakeAt(B.intake.on(2.25, a)), n = rakeAt(inner.on(2.25, a)), m = [0, 1, 2].map(j => (o[0][j] + n[0][j]) / 2); m[2] += .014; return [o, [m, [0, 0, 1]], n]; }); q.paint('#777d82', 'steel'); sheet(q, [0, 1, 2].map(j => lip.map(r => r[j])));
    q.paint('#8b9095', 'satin'); sheet(q, zs.slice(0, lite ? 1 : 3).map(z => ring(inner, z, true))); q.paint('#24272a', 'dark'); sheet(q, zs.slice(lite ? 0 : 2).map(z => ring(inner, z, true)));
    if (!lite) fan(q, [0, -.08, .92], .37, { blades: 20, hub: .34, cone: .2, sx: .60 }); else q.panel(Array.from({ length: 12 }, (_, i) => rakeAt(inner.on(1.2, i / 12 * TAU))[0]), [0, 0, 1], '#0b0c0d', 'dark');
  });
  // the nose's two bands, as seen from the seat
  k.trim.paint(null, 'satin'); for (const s of [1, -1]) sheet(k.trim, B.hull.cuts(6.7, 4.25, lite).map(z => [.66, .74, .82, .90].map(q => { const [p, n] = B.hull.top(z, s * B.hull.row(z)[0] * .4142 * q, 1, .006); return [p, n]; })));
  flapWedges(add, model, lite); brakes(add, model, (x, z) => Math.abs(x) < 1 && z > -3 ? Math.max(B.hull.top(Math.max(-3.3, z), x)[0][1], Math.abs(x) < .06 && z > -1.7 ? .72 : 0) : .1 + tail.on(Math.min(2, Math.max(.5, Math.abs(x))), Math.min(1, Math.max(.02, tail.chord(Math.abs(x), z + 5))), 1)[0][1], { lite });
  // canopy: glass with its frames over the old pilot and seat
  const c = k.canopy; oldFaces(c, ud.canopy, (col, a) => a > .99 && !same(col, '#565d66') && 'plastic'); const G = B.canopy, frame = '#3d4348';
  c.paint(frame, 'satin'); for (const [z, w] of [[2.84, .035], [1.62, .05]]) sheet(c, [z + w, z + w * .8, z, z - w * .8, z - w].map((q, i) => Array.from({ length: 33 }, (_, j) => G.on(q, mix(-.25, PI + .25, j / 32), i === 0 || i === 4 ? 0 : .012)))); for (const s of [1, -1]) sheet(c, G.cuts(3.72, 1.55).map(z => [-.02, .02, .05, .08].map((h, i) => { const y = Math.min(.505 + h, G.row(z)[2] - .015); return G.side(z, y, s, i === 3 ? 0 : .009); })));
  c.paint('#1a2a33', 'glass'); G.skin(c, { arcs: [[-.3, PI + .3]], lite, back: false });
  jetGear(add, model, lite);
  if (lite) return;
  aerial(fixed, [0, .99, -.15], .13, 1, '#c9cccd'); aerial(fixed, [0, -.655, .4], .12, -1, '#c9cccd'); wicks(fixed, [2.6, 3.6].flatMap(x => [1, -1].map(s => [s * (x + 1.1), 0, wing.z(x + 1.1, 1)])));
  // strips that glow faintly in formation, the gun's port, a sensor under the nose
  k.mark.moved(upright(0, 0, 0), () => { k.mark.paint('#8d946f', 'gloss'); fin.skin({ xa: 1.72, xb: 1.80, c0: .34, c1: .62 }, k.mark); }); fixed.ball([0, -.50, 5.2], [.09, .07, .13], '#101a22', 'glass', { seg: 20 });
  for (const s of [1, -1]) for (const z of [5.9, 5.75]) { const [p, n] = B.hull.side(z, -.12, s); fixed.pipe([p, off(p, n, .05), [p[0] + n[0] * .055, p[1], p[2] + .07]], .006, '#8d949a', 'steel', { smooth: 1, seg: 6 }); }
  const I = k.ink, b = B.hull; for (const z of [6.7, 5.55, 4.25, 3.1, 1.95, .95, -.35, -1.7, -2.7, -3.75, -4.7]) hoop(I, b, z, 0, TAU, { width: .009, sides: z > 6 || z < -4.6 ? [] : [1, -1], row: .028 }); for (const a of [12, -38, 60]) for (const e of [a * DEG, PI - a * DEG]) run(I, b, e, a > 50 ? 1.2 : 5.5, -4.7, { width: .008 });
  for (const [z0, z1, a0, a1] of [[5.35, 4.7, -30, 6], [2.9, 2.3, -34, -6], [.7, .1, -33, 4], [-2.0, -2.55, -30, 5], [-2.95, -3.55, 18, 50], [-3.95, -4.5, -32, 6]]) { hatch(I, b, z0, z1, a0 * DEG, a1 * DEG, { width: .008 }); hatch(I, b, z0, z1, PI - a0 * DEG, PI - a1 * DEG, { width: .008 }); }
  hatch(I, b, 4.1, 3.05, -107 * DEG, -73 * DEG, { width: .010 });
  both(I, q => { for (const x of [1.5, 2.25, 3.05, 3.75]) rib(q, wing, x, { width: .009, sides: x > 3.5 ? [] : [1], row: .026 }, [1, -1], .035, .98); for (const p of [.2, .46, .7]) spar(q, wing, p, .95, 4.4, { width: .009, sides: [1], row: .026 }); spar(q, wing, .985, 2.02, 4.38, { width: .016 }); spar(q, wing, .985, .95, 2, { width: .016 });
    q.moved(M().makeTranslation(0, .1, -5), () => { rib(q, tail, 1.25, { width: .009 }); spar(q, tail, .3, .6, 2.0, { width: .009 }); spar(q, tail, .72, .6, 2.0, { width: .009 }); }); });
  I.moved(upright(0, 0, 0), () => { rib(I, fin, 1.5, { width: .009, sides: [1], row: .026 }); rib(I, fin, 2.2, { width: .009 }); spar(I, fin, .28, .85, 2.5, { width: .009, sides: [1], row: .026 }); spar(I, fin, .6, .85, 2.5, { width: .009 }); spar(I, fin, .985, .8, 2.55, { width: .016 }); });
}

// ---------------------------------------------------------------- airliner
function nacelle(add, k, x, y, z, lite) {
  const seg = lite ? 18 : 56, ax = along(x, y, z);
  k.body.moved(ax, () => k.body.turned([[.80, 1.30], [.812, 1.0], [.812, .6], [.80, 0], [.765, -.8], [.722, -1.38], [.712, -1.395]].reverse(), seg, null, 'enamel', { hard: 0 }));
  k.wheels.moved(ax, () => k.wheels.turned([[.660, 1.24], [.664, 1.36], [.690, 1.47], [.728, 1.518], [.768, 1.50], [.794, 1.42], [.802, 1.30]].reverse(), seg, null, 'chrome', { hard: -1 }));
  const f = k.fixed; f.moved(ax, () => {
    f.turned([[.660, 1.24], [.655, .84]], seg, '#9aa1a6', 'satin'); f.turned([[.712, -1.395], [.690, -1.38], [.685, -.9]].reverse(), seg, '#3a3e42', 'iron', { hard: .5 }); f.turned([[.40, -.92], [.69, -.92]], seg, '#0d0e0f', 'dark');
    f.turned([[.47, -.92], [.46, -1.25], [.40, -1.6], [.300, -1.955], [.288, -1.955]].reverse(), seg, '#8d8378', 'burnt', { hard: .3 }); f.turned([[.275, -1.65], [.288, -1.955]], seg, '#1a1816', 'hot'); f.turned([[.001, -1.68], [.275, -1.68]], lite ? 14 : 32, '#0b0a0a', 'dark'); f.turned([[.17, -1.68], [.15, -1.85], [.09, -2.02], [.001, -2.10]].reverse(), lite ? 12 : 28, '#7d7268', 'burnt', { hard: 0 });
  }); if (lite) f.moved(ax, () => { f.turned([[.655, .84], [.001, .84]], 18, '#3a3f44', 'steel'); f.turned([[.2, .84], [.001, 1.15]], 12, '#2c3034', 'satin'); }); else fan(f, [x, y, z + .92], .655, { blades: 24, hub: .28, cone: .30, spiral: true });
}
export function jumboDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), shell = model.children.find(o => o.isGroup), S = add(shell), b = B.hull, [W, T, A] = wings, fin = wings.at(-1); wear({ body: 'enamel', trim: 'enamel' }); navLamps(k.fixed, ud.lights.nav, .085, lite); B.last = 0;
  // the bands below the windows
  S.trim.paint(null, 'enamel'); for (const [a0, a1, z0] of [[-12.4, -1.2, 15.1], [.7, 4.5, 14.9]]) for (const f of [0, 1]) patch(S.trim, b, z0, -13.1, (f ? 180 - a0 : a0) * DEG, (f ? 180 - a1 : a1) * DEG, .008, lite ? 1 : 4);
  // cabin windows, doors, the flight deck's panes
  const doors = [12.6, 3.4, -8.6], both = (z, a, ...o) => { pane(S.mark, b, z, a * DEG, ...o); pane(S.mark, b, z, PI - a * DEG, ...o); }, step = lite ? .98 : .49, hz = lite ? .16 : .078;
  for (let z = 11.75; z > -10.5; z -= step) if (doors.every(d => Math.abs(z - d) > .58)) both(z, 14.2, hz, lite ? .07 : .066, { n: lite ? 6 : 12, frame: lite ? 0 : .020, power: 3 }); for (let z = 12.1; z > 7.5; z -= lite ? .8 : .46) both(z, 38, hz, lite ? .06 : .055, { n: lite ? 6 : 12, frame: lite ? 0 : .018, power: 3 }); if (!lite) for (const d of doors) both(d, 15.5, .075, .06, { n: 12, power: 3 });
  const deck = add(ud.canopy).mark; for (const f of [0, 1]) for (const [z0, z1, a0, a1] of [[15.12, 14.52, 69.5, 88], [15.08, 14.50, 47.5, 67], [14.40, 13.86, 47.5, 67], [15.0, 14.5, 36.6, 45]]) pane(deck, b, (z0 + z1) / 2, (f ? 180 - (a0 + a1) / 2 : (a0 + a1) / 2) * DEG, (z0 - z1) / 2, (a1 - a0) / 2 * DEG, { n: lite ? 8 : 24, frame: lite ? 0 : .035, rim: '#5b636a', lift: .014, power: 5 });
  S.fixed.moved(along(0, .62, 0), () => S.fixed.turned([[.001, -17.957], [.17, -17.957]], 24, '#151617', 'dark'));      // the small engine's outlet in the tail
  for (const s of [1, -1]) for (const [x, z] of [[5.3, 2], [10.3, -.6]]) { nacelle(add, k, s * x, -1.35, z, lite); k.trim.moved(upright(s * x, -1.17, z), () => { k.trim.paint(null, 'enamel'); new Wing([[0, .62, -1.42, .10], [.40, .56, -1.44, .10], [1.13, .44, -1.36, .09]], true, lite).skin2(k.trim); }); k.fixed.ball([s * 2.2, -.115, 3.40], [.17, .085, .10], '#e6ebee', 'lamp', { seg: lite ? 8 : 20 }); }
  flapWedges(add, model, lite); brakes(add, model, (x, z) => W.on(Math.abs(x), Math.max(.02, Math.min(.98, W.chord(Math.abs(x), z))), 1)[0][1], { lite, thick: .018 });
  ud.wheels.forEach((w, i) => { const q = add(w.leg).fixed, y = w.holder.position.y, main = i > 0; q.tube([0, .1, 0], [0, y * .62, 0], main ? .12 : .09, '#d5d8da', 'gloss', { seg: lite ? 10 : 24 }); q.tube([0, y * .6, 0], [0, y + .05, 0], main ? .082 : .062, '#c7ccd1', 'chrome', { seg: lite ? 10 : 22 }); for (const z of main ? [-.52, .52] : [0]) q.tube([main ? -.78 : -.37, y, z], [main ? .78 : .37, y, z], .055, '#7d848a', 'steel', { seg: lite ? 8 : 18 }); if (main) q.tube([0, y, -.62], [0, y, .62], .085, '#b9bec2', 'gloss', { seg: lite ? 8 : 20 });
    if (lite) return; q.tube([0, y * .56, 0], [0, y * .64, 0], main ? .15 : .115, '#8d949a', 'steel', { seg: 24 }); q.pipe([[0, y * .6, -.1], [0, y * .8, -.30], [0, y + .08, -.1]], .026, '#8d949a', 'steel', { seg: 8 }); q.pipe([[0, y * .55, .08], [0, .1, main ? -1.0 : 1.1]], .05, '#d5d8da', 'gloss', { seg: 12 }); if (main) q.pipe([[0, y * .5, 0], [-Math.sign(w.leg.position.x) * .95, .12, 0]], .05, '#d5d8da', 'gloss', { seg: 12 }); else for (const s of [1, -1]) q.tube([s * .13, y * .45, .09], [s * .13, y * .45, .13], .075, '#dfe4e8', 'bulb', { seg: 20 });
    const D = add(w.leg).body; for (const s of main ? [Math.sign(w.leg.position.x)] : [1, -1]) D.box(.03, .75, main ? 1.5 : 1.25, [s * (main ? .92 : .52), -.30, 0], null, 'enamel', { bevel: .012, rz: s * .12 }); });
  if (lite) return;
  k.mark.paint('#c3c8cc', 'steel'); for (const s of [1, -1]) k.mark.moved(M().makeScale(s, 1, 1), () => { W.skin({ xa: 1.7, xb: 15.35, c0: 0, c1: .030, lift: .004 }, k.mark); }); k.mark.moved(M().makeTranslation(0, .65, -14), () => { for (const s of [1, -1]) k.mark.moved(M().makeScale(s, 1, 1), () => T.skin({ xa: .8, xb: 5.55, c0: 0, c1: .03, lift: .004 }, k.mark)); });
  aerial(S.fixed, [0, 1.6, 2.4], .16); aerial(S.fixed, [0, -1.6, 5.5], .15, -1); aerial(S.fixed, [0, 1.58, -6.5], .16); for (const s of [1, -1]) { const [p, n] = b.side(16.4, -.35, s); S.fixed.pipe([p, off(p, n, .07), [p[0] + n[0] * .075, p[1], p[2] + .12]], .011, '#9aa1a6', 'steel', { smooth: 1, seg: 6 }); } wicks(k.fixed, [13, 14, 15].flatMap(x => [1, -1].map(s => [s * x, 0, W.z(x, 1)])));
  const I = S.ink; for (const z of [15.9, 13.2, 10.7, 8.6, 5.6, 2.2, -.6, -3.4, -6.2, -9.6, -11.8, -14.2, -16.4]) hoop(I, b, z, 0, TAU, { width: .012, sides: [1, -1], row: .05, dot: .012 }); for (const a of [27, 58, -30, -62]) for (const e of [a, 180 - a]) run(I, b, e * DEG, a === 58 ? 3.9 : 15.6, -14.1, { width: .010, sides: a === 27 || a === -30 ? [1] : [], row: .04, dot: .012 });
  for (const d of doors) for (const f of [0, 1]) hatch(I, b, d + .40, d - .40, (f ? 180 - 1 : 1) * DEG, (f ? 180 - 25 : 25) * DEG, { width: .022 }); for (const [z0, z1] of [[9.6, 8.0], [-3.6, -5.2]]) hatch(I, b, z0, z1, -58 * DEG, -30 * DEG, { width: .018 }); hatch(I, b, 12.1, 10.0, -101 * DEG, -79 * DEG, { width: .016 });
  const J = k.ink; for (const s of [1, -1]) J.moved(M().makeScale(s, 1, 1), () => { for (const x of [3, 4.6, 6.6, 8.8, 10.5, 12.2, 13.9]) rib(J, W, x, { width: .014, sides: [1], row: .045, dot: .012 }, [1, -1], .035, .98); for (const c of [.15, .42, .70]) spar(J, W, c, 1.7, 15.3, { width: .014, sides: c < .5 ? [1] : [], row: .045, dot: .012 }); spar(J, W, .984, 3, 10, { width: .03 }); spar(J, W, .984, 11, 15, { width: .03 });
    J.moved(M().makeTranslation(0, .65, -14), () => { for (const x of [1.6, 2.9, 4.2]) rib(J, T, x, { width: .014 }); spar(J, T, .2, .8, 5.5, { width: .014 }); spar(J, T, .66, .8, 5.5, { width: .024 }); }); });
}
export function jumboWheels(model, { lite, paint, metal }) {      // the wheels of one row turn together: one tyre mesh and one rim mesh for each row
  const rubber = new VehicleRubber({ color: '#1d1e22' });
  for (const w of model.userData.wheels) for (const z of new Set(w.spin.children.map(a => a.position.z))) {
    const list = w.spin.children.filter(a => a.position.z === z), g = planeWheel({ r: .5, w: .24, rim: .27, lite, at: list.map(a => a.position.x - list[0].position.x) });
    [g.tyre, g.rim].forEach((g, i) => { const m = new THREE.Mesh(g, i ? paint(metal) : rubber); m.castShadow = true; list[0].add(m); });
  }
}
