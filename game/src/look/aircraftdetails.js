// What the detailed look adds to each aircraft (called by aircraft.js): engines with depth, glass and frames, landing gear,
// lamps, panel lines. Places come from the old models. Model space: +x left wing, +y up, +z nose, metres.
import * as THREE from 'three';
import { Body, Wing, sheet, off, unit, mix } from './aircraftkit.js';
import { seatBlockers } from '../models/vehiclelook.js';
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
function pane(k, b, z, a, hz, ha, { frame = .02, color = '#0c151c', rim = '#8f979d', lift = .009, n = 16, power = 4, surface = 'glass', slim = false } = {}) {
  const w = Math.max(.05, Math.hypot(b.at(z, a)[0], b.at(z, a)[1] - b.row(z)[3])), at = (q, more) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * TAU + PI / n, c = Math.cos(t), s = Math.sin(t), r = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power); return b.on(z + c * r * (hz + more), a + s * r * (ha + more / w), q); });
  const inner = at(lift, 0), m = b.on(z, a, lift); k.paint(color, surface); if (hz > .16 || ha * w > .16) { const mid = inner.map(([p]) => { const y = [0, 1, 2].map(q => mix(m[0][q], p[q], .5)); return y; }); const zs = 6, as = 6, r = (u, v) => { const c = Math.abs(u), s = Math.abs(v), l = Math.max(c, s) / ((c ** power + s ** power) ** (1 / power) || 1); return b.on(z + u * hz * l, a + v * ha * l, lift); }; sheet(k, Array.from({ length: zs + 1 }, (_, i) => Array.from({ length: as + 1 }, (_, j) => r(i / zs * 2 - 1, j / as * 2 - 1)))); } else for (let i = 0; i < n; i++) k.put(m[0], inner[i][0], inner[i + 1][0], m[1], inner[i][1], inner[i + 1][1]);
  if (frame) { k.paint(rim, 'satin'); sheet(k, slim ? [at(lift - .001, -.001), at(.002, frame)] : [at(lift - .001, -.001), at(lift + .003, frame * .45), at(.002, frame)]); }
}
// ---- parts all aircraft have
// wheels: a tyre with grooves round it and round shoulders, a dished rim with holes and bolts. at: places on one axle
const wheels = new Map();
export function planeWheel({ r, w, rim, lite = false, at = [0], holes = 9, few = at.length > 2 }) {
  const id = [r, w, rim, lite, at].join('|'); let kit = wheels.get(id);
  if (!kit) {
    const t = new Parts('#1f2025'), k = new Parts(), h = w / 2, e = r - rim, seg = lite ? few ? 8 : 12 : few ? 18 : 36, last = Math.max(...at), first = Math.min(...at);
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
    k.moved(along(0, 0, 0), () => { k.turned([[R, -.09], [.001, -.09]], 28, back, 'dark'); k.turned([[R * hub, -.05], [R * hub, 0], [R * hub * .82, cone * .4], [R * hub * .45, cone * .8], [.001, cone]], 28, '#2c3034', 'satin', { hard: 0 }); });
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
// a frame that stands a little out of the skin, with sloping sides: along z (z0…z1 narrow) or along the angle
const band = (k, b, z0, z1, a0, a1, h = .014, n = 24, lite = false) => { const e = Math.min(.012, Math.abs(z0 - z1) * .25), f = a => typeof a === 'function' ? a : () => a, A = f(a0), B = f(a1), N = lite ? 6 : n; sheet(k, [[z0, 0], [z0 - e, h], [z1 + e, h], [z1, 0]].map(([z, q]) => Array.from({ length: N + 1 }, (_, i) => b.on(z, mix(A(z), B(z), i / N), q)))); };
const beam = (k, b, z0, z1, at, wide, h = .014, lite = false) => sheet(k, b.cuts(z0, z1, lite).map(z => { const a = at(z), w = b.on(z, a)[0], d = wide / 2 / Math.max(.08, Math.hypot(w[0], w[1] - b.row(z)[3])); return [[-1, 0], [-.7, h], [.7, h], [1, 0]].map(([s, q]) => b.on(z, a + s * d, q)); }));
// a blade along +y whose nose looks to +x and which screws towards +z: twisted, thick at the root, with a round tip
function blade(k, r0, r1, { chord, twist = [50, 16], thick = .12, color, surface = 'gloss', lite = false, from = 0, to = 1, tipR = null }) {
  const n = lite ? 4 : 12, m = lite ? 6 : 14, R = tipR || r1, rows = Array.from({ length: n + 1 }, (_, i) => { const t = mix(from, to, i / n), r = mix(r0, r1, t), u = r / R, tip = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - .90) / .1015) ** 2)), c = chord * (.55 + .62 * Math.sin(Math.min(1, u * 1.25) * PI * .55)) * (.12 + .88 * tip) * .92, a = mix(twist[0], twist[1], Math.min(1, u) ** .6) * DEG, h = c * mix(.42, thick, Math.min(1, u * 1.6));
    return Array.from({ length: m }, (_, j) => { const w = -j / m * TAU, x = Math.cos(w) * .5 + .06, y = Math.sin(w) * .5 * (.35 + .65 * Math.sqrt(Math.max(0, .5 + .5 * Math.cos(w * .9)))), p = x * c, q = y * h; return [p * Math.cos(a) - q * Math.sin(a), r, p * Math.sin(a) + q * Math.cos(a)]; }); });
  k.skin(rows, color, surface);
}
function airscrew(add, prop, { radius, count, chord, spinnerR, spinnerL, color, lite }) {
  const k = add(prop.blades), cut = (radius * .88 - .12) / (radius - .12);
  for (let i = 0; i < count; i++) for (const q of [k.fixed, k.trim]) q.moved(M().makeRotationZ(i / count * TAU), () => { const o = { chord: chord * 1.12, lite, tipR: radius }; if (q === k.fixed) { blade(q, .12, radius, { ...o, color, to: cut, surface: 'satin' }); if (!lite) q.tube([0, .04, 0], [0, spinnerR * 1.12, 0], .042, '#8d949a', 'steel', { seg: 16 }); } else { q.inset = true; blade(q, .12, radius, { ...o, color: null, from: cut, surface: 'enamel' }); } });
  const s = add(prop.hub), n = lite ? 5 : 12; s.trim.inset = true; s.trim.moved(along(0, 0, 0), () => s.trim.turned([[spinnerR * .97, -.012], [spinnerR, 0], ...Array.from({ length: n }, (_, i) => { const t = (i + 1) / n; return [Math.max(.001, spinnerR * (1 - t ** 1.9) ** .72), spinnerL * t]; })], lite ? 12 : 40, null, 'enamel', { hard: 0 }));
  if (!lite) s.fixed.moved(along(0, 0, 0), () => { s.fixed.turned([[.001, -.02], [spinnerR * .97, -.02], [spinnerR * .99, -.006]], 36, '#7d848a', 'steel', { hard: .5 }); s.fixed.turned([[spinnerR * 1.004, .028], [spinnerR * 1.006, .034], [spinnerR * 1.0, .042]], 40, '#7d848a', 'steel', { hard: -1 }); });
}
// an opening in a cowl: a rounded lip round a dark hole with fins in it, looking to +z
function port(k, [x, y, z], rx, ry, { power = 2.6, lip = .012, fins = 4, color = '#c9ced2', lite = false } = {}) {
  const n = lite ? 10 : 28, at = (q, dz) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), r = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power); return [[x + c * r * (rx + q), y + s * r * (ry + q), z + dz], unit([c * q * 60, s * q * 60, 1])]; });
  k.paint(color, 'satin'); sheet(k, [at(lip, -.03), at(lip, 0), at(lip * .4, lip * .8), at(0, 0)].map((r, i) => i ? r : r.map(([p, m]) => [p, unit([m[0], m[1], 0])]))); k.panel(at(0, .002).slice(0, -1).map(q => q[0]), [0, 0, 1], '#07080a', 'dark'); if (!lite) for (let i = 1; i <= fins; i++) { const h = y + ry * (i / (fins + 1) * 2 - 1), w = rx * (1 - Math.abs((h - y) / ry) ** power) ** (1 / power) * .9; k.box(w * 2, .006, .012, [x, h, z + .003], '#3b4046', 'iron', { bevel: 0 }); }
}
const scoop = (k, f, rows, lite) => { const b = new Body({ rows, k: .6 }), [z, w, lo, hi] = rows[0]; k.paint(null, 'enamel'); b.skin(k, { lite }); port(f, [0, (lo + hi) / 2, z + .004], w * .84, (hi - lo) * .36, { power: 4, lip: .010, fins: 2, lite }); };
const angle = (b, y) => z => b.angleY(z, y), other = f => z => PI - f(z), sided = (fn, f, g) => { fn(f, g); fn(other(f), other(g)); };
const seated = model => (seatBlockers.get(model) || []);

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
  const seg = lite ? 18 : 52, dim = lite ? 18 : 28, ax = along(x, y, z);
  k.body.moved(ax, () => k.body.turned([[.80, 1.30], [.812, 1.0], [.812, .6], [.80, 0], [.765, -.8], [.722, -1.38], [.712, -1.395]].reverse(), seg, null, 'enamel', { hard: 0 }));
  k.wheels.moved(ax, () => k.wheels.turned([[.660, 1.24], [.664, 1.36], [.690, 1.47], [.728, 1.518], [.768, 1.50], [.794, 1.42], [.802, 1.30]].reverse(), seg, null, 'chrome', { hard: -1 }));
  const f = k.fixed; f.moved(ax, () => {
    f.turned([[.660, 1.24], [.655, .84]], seg, '#9aa1a6', 'satin'); f.turned([[.712, -1.395], [.690, -1.38], [.685, -.9]].reverse(), dim, '#3a3e42', 'iron', { hard: .5 }); f.turned([[.40, -.92], [.69, -.92]], dim, '#0d0e0f', 'dark');
    f.turned([[.47, -.92], [.46, -1.25], [.40, -1.6], [.300, -1.955], [.288, -1.955]].reverse(), dim, '#8d8378', 'burnt', { hard: .3 }); f.turned([[.275, -1.65], [.288, -1.955]], dim, '#1a1816', 'hot'); f.turned([[.001, -1.68], [.275, -1.68]], lite ? 14 : 32, '#0b0a0a', 'dark'); f.turned([[.17, -1.68], [.15, -1.85], [.09, -2.02], [.001, -2.10]].reverse(), lite ? 12 : 28, '#7d7268', 'burnt', { hard: 0 });
  }); if (lite) f.moved(ax, () => { f.turned([[.655, .84], [.001, .84]], 18, '#3a3f44', 'steel'); f.turned([[.2, .84], [.001, 1.15]], 12, '#2c3034', 'satin'); }); else fan(f, [x, y, z + .92], .655, { blades: 24, hub: .28, cone: .30, spiral: true });
}
export function jumboDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), shell = model.children.find(o => o.isGroup), S = add(shell), b = B.hull, [W, T, A] = wings, fin = wings.at(-1); wear({ body: 'enamel', trim: 'enamel' }); navLamps(k.fixed, ud.lights.nav, .085, lite); B.last = 0;
  // the bands below the windows
  S.trim.paint(null, 'enamel'); for (const [a0, a1, z0] of [[-12.4, -1.2, 15.1], [.7, 4.5, 14.9]]) for (const f of [0, 1]) patch(S.trim, b, z0, -13.1, (f ? 180 - a0 : a0) * DEG, (f ? 180 - a1 : a1) * DEG, .008, lite ? 1 : 4);
  // cabin windows, doors, the flight deck's panes
  const doors = [12.6, 3.4, -8.6], both = (z, a, ...o) => { pane(S.mark, b, z, a * DEG, ...o); pane(S.mark, b, z, PI - a * DEG, ...o); }, step = lite ? .98 : .49, hz = lite ? .16 : .078;
  for (let z = 11.75; z > -10.5; z -= step) if (doors.every(d => Math.abs(z - d) > .58)) both(z, 14.2, hz, lite ? .07 : .066, { n: lite ? 6 : 12, slim: true, frame: lite ? 0 : .020, power: 3 }); for (let z = 12.1; z > 7.5; z -= lite ? .8 : .46) both(z, 38, hz, lite ? .06 : .055, { n: lite ? 6 : 12, slim: true, frame: lite ? 0 : .018, power: 3 }); if (!lite) for (const d of doors) both(d, 15.5, .075, .06, { n: 12, power: 3 });
  const deck = add(ud.canopy).mark; for (const f of [0, 1]) for (const [z0, z1, a0, a1] of [[15.12, 14.52, 69.5, 88], [15.08, 14.50, 47.5, 67], [14.40, 13.86, 47.5, 67], [15.0, 14.5, 36.6, 45]]) pane(deck, b, (z0 + z1) / 2, (f ? 180 - (a0 + a1) / 2 : (a0 + a1) / 2) * DEG, (z0 - z1) / 2, (a1 - a0) / 2 * DEG, { n: lite ? 8 : 24, frame: lite ? 0 : .035, rim: '#5b636a', lift: .014, power: 5 });
  S.fixed.moved(along(0, .62, 0), () => S.fixed.turned([[.001, -17.957], [.17, -17.957]], 24, '#151617', 'dark'));      // the small engine's outlet in the tail
  for (const s of [1, -1]) for (const [x, z] of [[5.3, 2], [10.3, -.6]]) { nacelle(add, k, s * x, -1.35, z, lite); k.trim.moved(upright(s * x, -1.17, z), () => { k.trim.paint(null, 'enamel'); new Wing([[0, .62, -1.42, .10], [.40, .56, -1.44, .10], [1.13, .44, -1.36, .09]], true, lite).skin2(k.trim); }); k.fixed.ball([s * 2.2, -.115, 3.40], [.17, .085, .10], '#e6ebee', 'lamp', { seg: lite ? 8 : 14 }); }
  flapWedges(add, model, lite); brakes(add, model, (x, z) => W.on(Math.abs(x), Math.max(.02, Math.min(.98, W.chord(Math.abs(x), z))), 1)[0][1], { lite, thick: .018 });
  ud.wheels.forEach((w, i) => { const q = add(w.leg).fixed, y = w.holder.position.y, main = i > 0; q.tube([0, .1, 0], [0, y * .62, 0], main ? .12 : .09, '#d5d8da', 'gloss', { seg: lite ? 10 : 16 }); q.tube([0, y * .6, 0], [0, y + .05, 0], main ? .082 : .062, '#c7ccd1', 'chrome', { seg: lite ? 10 : 14 }); for (const z of main ? [-.52, .52] : [0]) q.tube([main ? -.78 : -.37, y, z], [main ? .78 : .37, y, z], .055, '#7d848a', 'steel', { seg: lite ? 8 : 12 }); if (main) q.tube([0, y, -.62], [0, y, .62], .085, '#b9bec2', 'gloss', { seg: lite ? 8 : 14 });
    if (lite) return; q.tube([0, y * .56, 0], [0, y * .64, 0], main ? .15 : .115, '#8d949a', 'steel', { seg: 16 }); q.pipe([[0, y * .6, -.1], [0, y * .8, -.30], [0, y + .08, -.1]], .026, '#8d949a', 'steel', { seg: 8 }); q.pipe([[0, y * .55, .08], [0, .1, main ? -1.0 : 1.1]], .05, '#d5d8da', 'gloss', { seg: 8 }); if (main) q.pipe([[0, y * .5, 0], [-Math.sign(w.leg.position.x) * .95, .12, 0]], .05, '#d5d8da', 'gloss', { seg: 8 }); else for (const s of [1, -1]) q.tube([s * .13, y * .45, .09], [s * .13, y * .45, .13], .075, '#dfe4e8', 'bulb', { seg: 20 });
    const D = add(w.leg).body; for (const s of main ? [Math.sign(w.leg.position.x)] : [1, -1]) D.box(.03, .75, main ? 1.5 : 1.25, [s * (main ? .92 : .52), -.30, 0], null, 'enamel', { bevel: .012, rz: s * .12 }); });
  if (lite) return;
  k.mark.paint('#c3c8cc', 'steel'); for (const s of [1, -1]) k.mark.moved(M().makeScale(s, 1, 1), () => { W.skin({ xa: 1.7, xb: 15.35, c0: 0, c1: .030, lift: .004 }, k.mark); }); k.mark.moved(M().makeTranslation(0, .65, -14), () => { for (const s of [1, -1]) k.mark.moved(M().makeScale(s, 1, 1), () => T.skin({ xa: .8, xb: 5.55, c0: 0, c1: .03, lift: .004 }, k.mark)); });
  aerial(S.fixed, [0, 1.6, 2.4], .16); aerial(S.fixed, [0, -1.6, 5.5], .15, -1); aerial(S.fixed, [0, 1.58, -6.5], .16); for (const s of [1, -1]) { const [p, n] = b.side(16.4, -.35, s); S.fixed.pipe([p, off(p, n, .07), [p[0] + n[0] * .075, p[1], p[2] + .12]], .011, '#9aa1a6', 'steel', { smooth: 1, seg: 6 }); } wicks(k.fixed, [13, 14, 15].flatMap(x => [1, -1].map(s => [s * x, 0, W.z(x, 1)])));
  const I = S.ink; for (const z of [15.9, 13.2, 10.7, 5.6, 2.2, -.6, -3.4, -9.6, -11.8, -14.2]) hoop(I, b, z, 0, TAU, { width: .012, sides: [1, -1], row: .05, dot: .012 }); for (const a of [27, 58, -30, -62]) for (const e of [a, 180 - a]) run(I, b, e * DEG, a === 58 ? 3.9 : 15.6, -14.1, { width: .010, sides: a === 27 || a === -30 ? [1] : [], row: .04, dot: .012 });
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

// ---------------------------------------------------------------- propeller aircraft
export function propDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), hull = B.hull, cab = B.cabin, frame = add(seated(model)[1]), S = add(model, true), c = k.canopy, f = k.fixed, DIH = .025, WY = 1.06; wear({ body: 'enamel', trim: 'enamel' }); navLamps(f, ud.lights.nav, .05, lite);
  const [C, W, TIP, , , , FIN] = wings; airscrew(add, ud.propeller, { radius: .95, count: 2, chord: .13, spinnerR: .17, spinnerL: .38, color: '#23272d', lite });
  // cabin: glass all round with posts, sills and a rubber edge
  const F = frame.body; F.paint(null, 'enamel'); sided((a, b) => { for (const z of [.35, -.62]) band(F, cab, z + .045, z - .045, a, b, .020, 10, lite); }, angle(cab, .12), angle(cab, .96)); band(F, cab, 1.40, 1.31, angle(cab, .12), other(angle(cab, .12)), .022, 40, lite); for (const s of [0, 1]) { const q = angle(cab, .235); beam(F, cab, 1.35, -.66, s ? other(q) : q, .05, .018, lite); }
  F.paint(null, 'enamel'); patch(F, cab, -.2, -.66, angle(cab, .95), other(angle(cab, .95)), .016, lite ? 4 : 12);
  if (!lite) { frame.fixed.paint('#15171a', 'rubber'); sided((a, b) => { for (const z of [.298, -.565, .402, -.675]) band(frame.fixed, cab, z + .008, z - .008, a, b, .012, 8); }, angle(cab, .26), angle(cab, .94)); }
  // cowl: two mouths beside the spinner, chin scoop (behind the blades), exhaust pipe
  scoop(k.body, f, [[3.755, .20, -.47, -.36], [3.70, .235, -.50, -.33], [3.40, .27, -.60, -.30], [2.85, .20, -.63, -.42]], lite);
  for (const s of [1, -1]) port(f, [s * .262, -.02, 3.826], .055, .11, { lite }); f.pipe([[.22, -.54, 2.9], [.22, -.60, 2.75], [.22, -.66, 2.48]], .034, '#6d6a66', 'burnt', { seg: lite ? 6 : 16 }); f.moved(M().makeTranslation(.22, -.66, 2.478), () => f.panel(Array.from({ length: 12 }, (_, i) => [.027 * Math.cos(i / 12 * TAU), .027 * Math.sin(i / 12 * TAU), -.004]), [0, 0, -1], '#0b0a0a', 'dark'));
  flapWedges(add, model, lite, 'body'); brakes(add, model, (x, z) => { const X = Math.abs(x); return WY + X * DIH + W.on(X, Math.max(.02, Math.min(.98, W.chord(X, z))), 1)[0][1]; }, { lite, thick: .016 });
  ud.wheels.forEach((w, i) => { const q = add(w.holder).fixed; if (!lite) { q.tube([-.11, 0, 0], [.11, 0, 0], .022, '#8d949a', 'steel', { seg: 14 }); if (!i) for (const e of [1, -1]) q.pipe([[e * .105, .0, 0], [e * .105, .22, .02], [e * .03, .33, .02]], .017, '#9aa0a8', 'gloss', { seg: 8, smooth: 1 }); } });
  if (lite) return;
  // pitot, aerials, steps, door handles, fuel caps
  f.pipe([[2.6, WY + .02, .9], [2.6, WY - .10, .92], [2.6, WY - .115, 1.12]], .010, '#b9bec2', 'steel', { smooth: 1, seg: 8 }); aerial(f, [0, WY + .13, .5], .16); f.pipe([[0, WY + .14, .1], [0, WY + .30, -.05], [0, 1.72, -4.30]], .003, '#2a2d31', 'plastic', { seg: 5 }); for (const s of [1, -1]) { f.pipe([[s * .5, -.52, .55], [s * .62, -.66, .55], [s * .72, -.66, .55]], .012, '#9aa0a8', 'steel', { smooth: 1, seg: 8 }); const [p] = hull.side(.02, .16, s, .02); S.fixed.box(.02, .022, .10, p, '#b9bec2', 'chrome', { bevel: .006 }); f.tube([s * 1.6, WY + .04 + .125, .85], [s * 1.6, WY + .04 + .142, .85], .045, '#b9bec2', 'steel', { seg: 20, bevel: .004 }); }
  const I = k.ink; for (const z of [3.28, 2.62, 1.36, -.95, -2.05, -2.75, -3.5, -4.2]) hoop(I, hull, z, 0, TAU, { width: .007, sides: [1, -1], row: .022, dot: .0055 }); for (const y of [-.40, .10]) for (const o of [0, 1]) { const n = 24; I.seam(Array.from({ length: n + 1 }, (_, i) => { const z = mix(y > 0 ? -1.95 : 3.2, -4.3, i / n), q = hull.angleY(z, mix(hull.row(z)[1], hull.row(z)[2], y > 0 ? .72 : .22)); return hull.on(z, o ? PI - q : q); }), { width: .007, sides: [1], row: .02, dot: .005 }); }
  for (const o of [0, 1]) { const t = q => o ? PI - q : q; hatch(I, hull, 1.28, .38, t(hull.angleY(.8, -.46)), t(hull.angleY(.8, .27)), { width: .012 }); hatch(I, hull, 3.0, 2.72, t(hull.angleY(2.8, .16)), t(hull.angleY(2.8, .34)), { width: .008 }); }
  for (const s of [1, -1]) I.moved(M().makeRotationZ(s * DIH).setPosition(0, WY, 0).multiply(M().makeScale(s, 1, 1)), () => { for (const x of [.95, 1.55, 2.15, 2.72, 3.3, 3.9, 4.5, 5.1]) rib(I, W, x, { width: .006, sides: [1], row: .018, dot: .0055 }); for (const q of [.10, .30, .62]) spar(I, W, q, .64, 5.28, { width: .006, sides: [1], row: .018, dot: .0055 }); });
  I.moved(upright(0, 0, 0), () => { for (const x of [.95, 1.35]) rib(I, FIN, x, { width: .006, sides: [1], row: .018, dot: .005 }); spar(I, FIN, .42, .78, 1.75, { width: .006, sides: [1], row: .018, dot: .005 }); }); I.moved(M().makeTranslation(0, .28, 0), () => both(I, q => { const T = wings[4]; for (const x of [.5, .9, 1.3]) rib(q, T, x, { width: .006, sides: [1], row: .018, dot: .005 }); }));
}
export function stuntDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), S = add(model, true), hull = B.hull, bub = B.bubble, f = k.fixed, DIH = .02, WY = -.36; wear({ body: 'enamel', trim: 'enamel' }); navLamps(f, ud.lights.nav, .045, lite);
  const [, W, , , , FIN] = wings; airscrew(add, ud.propeller, { radius: 1, count: 3, chord: .16, spinnerR: .2, spinnerL: .42, color: '#1f2329', lite });
  // canopy: bow, frame along the foot
  S.fixed.paint('#2a2e35', 'satin'); band(S.fixed, bub, -.96, -1.03, -.1, PI + .1, .012, 36, lite); for (const s of [0, 1]) beam(S.fixed, bub, .16, -2.46, z => { const y = Math.max(bub.row(z)[1] + .02, hull.top(z, bub.row(z)[0] * .8)[0][1] + .02), a = bub.angleY(z, Math.min(bub.row(z)[2] - .01, y)); return s ? PI - a : a; }, .045, .012, lite);
  scoop(k.body, f, [[2.60, .13, -.385, -.285], [2.55, .16, -.41, -.25], [2.30, .18, -.485, -.28], [1.85, .11, -.505, -.40]], lite); for (const s of [1, -1]) port(f, [s * .235, .015, 2.655], .024, .085, { fins: 2, lite }); for (const s of [1, -1]) f.pipe([[s * .2, -.40, 2.1], [s * .2, -.475, 1.95], [s * .21, -.52, 1.70]], .036, '#6d6a66', 'burnt', { seg: lite ? 6 : 16, smooth: 1 });
  flapWedges(add, model, lite, 'body'); brakes(add, model, (x, z) => { const X = Math.abs(x); return WY + X * DIH + W.on(X, Math.max(.02, Math.min(.98, W.chord(X, z))), 1)[0][1]; }, { lite, thick: .016 });
  if (lite) return; ud.wheels.forEach((w, i) => { if (i) add(w.holder).fixed.tube([-.10, 0, 0], [.10, 0, 0], .02, '#8d949a', 'steel', { seg: 14 }); else for (const e of [1, -1]) add(w.holder).fixed.pipe([[e * .045, 0, 0], [e * .045, .10, .02], [0, .13, .03]], .010, '#8d949a', 'steel', { seg: 8 }); });
  f.pipe([[-3.0, WY + .06, .8], [-3.0, WY + .05, 1.12]], .009, '#b9bec2', 'steel', { seg: 8 }); for (const s of [1, -1]) f.pipe([[s * 3.6, WY + .07, -.45], [s * 3.6, WY + .07 - .20, -.42]], .010, '#8d949a', 'steel', { seg: 8 });
  // sight frame on the left tip and bracing of the tail
  for (const s of [1, -1]) f.pipe([[s * .10, .02, -4.3], [s * .85, .13, -4.3]], .007, '#b9bec2', 'steel', { seg: 6 }); for (const s of [1, -1]) f.pipe([[s * .85, .15, -4.3], [s * .03, .92, -4.45]], .004, '#b9bec2', 'steel', { seg: 5 });
  const I = k.ink; for (const z of [2.2, 1.35, .55, -2.75, -3.6, -4.4]) hoop(I, hull, z, 0, TAU, { width: .007, sides: [1, -1], row: .022, dot: .0055 }); for (const o of [0, 1]) { const t = q => o ? PI - q : q; hatch(I, hull, 2.1, 1.5, t(hull.angleY(1.8, .16)), t(hull.angleY(1.8, .36)), { width: .008 }); hatch(I, hull, -3.0, -3.4, t(-.5), t(.05), { width: .007 }); I.seam(Array.from({ length: 25 }, (_, i) => { const z = mix(2.5, -4.7, i / 24), r = hull.row(z), a = hull.angleY(z, mix(r[1], r[2], .30)); return hull.on(z, t(a)); }), { width: .006, sides: [1], row: .02, dot: .005 }); }
  for (const s of [1, -1]) I.moved(M().makeRotationZ(s * DIH).setPosition(0, WY, 0).multiply(M().makeScale(s, 1, 1)), () => { for (const x of [.8, 1.1, 1.9, 2.7, 3.5]) rib(I, W, x, { width: .006, sides: [1], row: .018, dot: .005 }); for (const q of [.14, .66]) spar(I, W, q, .46, 3.98, { width: .006, sides: [1], row: .018, dot: .005 }); });
  I.moved(upright(0, 0, 0), () => { rib(I, FIN, 1.02, { width: .006 }); spar(I, FIN, .5, .5, 1.2, { width: .006, sides: [1], row: .018, dot: .005 }); });
}
// the thin round disc a fast propeller becomes
export function roundDiscs(model) { const ud = model.userData; for (const d of [ud.propeller?.disc, ud.disc, ud.tailDisc]) if (d) { const r = d.geometry.parameters.radius; d.geometry.dispose(); d.geometry = new THREE.RingGeometry(r * .10, r, 72, 1); } }

// ---------------------------------------------------------------- stealth: flat faces, clean edges
const HEX = ([z, w, low, high]) => [[-w, 0, z], [-w * .58, low, z], [w * .58, low, z], [w, 0, z], [w * .48, high, z], [-w * .48, high, z]];
const sectionOf = (rows, z) => { let j = 1; while (j < rows.length - 1 && z < rows[j][0]) j++; const a = rows[j - 1], b = rows[j], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return a.map((v, i) => i ? mix(v, b[i], t) : z); };
const faceOf = (rows, i, z, u) => { const at = q => { const r = HEX(sectionOf(rows, q)); return [r[i], r[(i + 1) % 6]]; }, [a, b] = at(z), [c, d] = at(z - .02), p = a.map((v, q) => mix(v, b[q], u)), e = c.map((v, q) => mix(v, d[q], u)), s = b.map((v, q) => v - a[q]), t = p.map((v, q) => v - e[q]), n = unit([s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]); return [p, n[0] * p[0] + n[1] * p[1] < 0 ? n.map(v => -v) : n]; };
export function stealthDetails(add, model, { wings, lite }) {
  const ud = model.userData, k = add(model), f = k.fixed; wear({ body: 'coated', trim: 'coated' }); navLamps(f, ud.lights.nav, .05, lite); const HULL = STEALTH, [W, T] = wings;
  // intakes: an edge as thin as a blade, a duct into the dark behind a slanted grid
  for (const s of [1, -1]) { const q = add(model.children.find(o => o.isGroup && Math.abs(o.position.x - s * 1.14) < 1e-6 && Math.abs(o.position.z - 1.25) < 1e-6)), rows = [[1.05, .36, -.35, .19], [.75, .45, -.38, .21], [-1.8, .42, -.30, .20]], R = rows.map(HEX), inner = (z, g) => HEX([z, .36 * g, -.35 * g, .19 * g]), quad = (p, a, b, c, d, out, color, surface) => { const u = b.map((v, i) => v - a[i]), v = d.map((w, i) => w - a[i]), n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), m = [a, b, c, d].reduce((t, w) => t + w[0] * n[0] + w[1] * n[1], 0) * out < 0 ? n.map(w => -w) : n; p.paint(color, surface); p.put(a, b, c, m, m, m); p.put(a, c, d, m, m, m); };
    for (let j = 1; j < 3; j++) for (let i = 0; i < 6; i++) quad(q.trim, R[j - 1][i], R[j - 1][(i + 1) % 6], R[j][(i + 1) % 6], R[j][i], 1, null, 'coated'); q.trim.inset = true; const lip = inner(1.045, .93), mid = inner(.55, .9), end = inner(-.2, .86); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; q.fixed.paint('#70777e', 'satin'); const n = [0, 0, 1]; q.fixed.put(R[0][i], R[0][j], lip[j], n, n, n); q.fixed.put(R[0][i], lip[j], lip[i], n, n, n); quad(q.fixed, lip[i], lip[j], mid[j], mid[i], -1, '#30353b', 'plastic'); quad(q.fixed, mid[i], mid[j], end[j], end[i], -1, '#0c0e10', 'dark'); }
    q.fixed.panel(end, [0, 0, 1], '#050607', 'dark'); if (!lite) for (let i = 1; i < 9; i++) { const x = mix(-.32, .32, i / 9), t = Math.min(1, (.36 - Math.abs(x)) / .19); q.fixed.box(.010, mix(0, .48, Math.min(1, t)), .10, [x, -.07, .62], '#3d434a', 'satin', { bevel: 0 }); } }
  // exhausts: flat slots with saw-toothed lips, a hot dark duct, vanes
  for (const s of [1, -1]) { const x0 = s * .73, w = .56, z0 = -4.86, z1 = -5.60, teeth = lite ? 3 : 6;
    for (const [y, d] of [[.2275, 1], [-.2675, -1]]) { const P = []; for (let i = 0; i <= teeth * 2; i++) P.push([x0 - w + i / (teeth * 2) * 2 * w, z1 - (i % 2 ? .08 : -.02)]); const t = .024; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]]; for (const e of [1, -1]) { const Y = y + e * t, n = [0, e, 0]; k.trim.paint(null, e === d ? 'coated' : 'burnt'); k.trim.put([a[0], Y, z0], [b[0], Y, z0], [b[0], Y, b[1]], n, n, n); k.trim.put([a[0], Y, z0], [b[0], Y, b[1]], [a[0], Y, a[1]], n, n, n); } const n = unit([(b[1] - a[1]), 0, -(b[0] - a[0])]); k.trim.paint(null, 'burnt'); k.trim.put([a[0], y - t, a[1]], [b[0], y - t, b[1]], [b[0], y + t, b[1]], n, n, n); k.trim.put([a[0], y - t, a[1]], [b[0], y + t, b[1]], [a[0], y + t, a[1]], n, n, n); } k.trim.inset = true; k.trim.paint(null, 'coated'); for (const e of [1, -1]) { const n = [e, 0, 0], X = x0 + e * w; k.trim.put([X, y - t, z0], [X, y + t, z0], [X, y + t, z1 + .02], n, n, n); k.trim.put([X, y - t, z0], [X, y + t, z1 + .02], [X, y - t, z1 + .02], n, n, n); } }
    for (const e of [1, -1]) f.box(.03, .48, .74, [x0 + e * .53, -.02, -5.23], '#22262b', 'burnt', { bevel: .004 }); const deep = -5.42; f.box(1.04, .46, .5, [x0, -.02, -5.165], '#15181c', 'plastic', { bevel: .004 }); f.panel([[x0 - .53, -.26, deep], [x0 + .53, -.26, deep], [x0 + .53, .22, deep], [x0 - .53, .22, deep]], [0, 0, -1], '#0a0808', 'dark'); for (const [y, n] of [[-.242, 1], [.202, -1]]) f.panel([[x0 - .52, y, deep], [x0 + .52, y, deep], [x0 + .52, y, z1 + .02], [x0 - .52, y, z1 + .02]], [0, n, 0], '#3a3531', 'hot'); if (!lite) for (let i = 1; i < 8; i++) f.box(.014, .43, .12, [x0 + mix(-.53, .53, i / 8), -.02, -5.47], '#4a423b', 'hot', { bevel: 0 }); }
  jetGear(add, model, lite, 'coated'); flapWedges(add, model, lite); brakes(add, model, (x, z) => sectionOf(HULL, z)[3], { lite, thick: .014 });
  // canopy: gold glass on the sides of the frame too
  k.canopy.paint('#8a6a34', 'tinted'); const RIM = [[4.05, .16, 0, .04], [2.85, .55, 0, .57], [1.25, .50, 0, .44], [.7, .16, 0, .04]]; for (const i of [3, 5]) for (const [z0, z1, u0, u1] of [[3.72, 2.90, .16, .88], [2.80, 1.92, .14, .90], [1.84, 1.33, .14, .90]]) sheet(k.canopy, [z0, z1].map(z => [i === 3 ? u0 : 1 - u0, i === 3 ? u1 : 1 - u1].map(u => { const [p, n] = faceOf(RIM, i, z, u); return [[p[0] + n[0] * .010, p[1] + n[1] * .010 + .34, p[2] + n[2] * .010], n]; })));
  if (lite) return; const I = k.ink, line = (i, pts, o) => I.line(pts.map(([z, u]) => faceOf(HULL, i, z, u)), o);
  for (const z of [5.4, 4.45, .35, -1.15, -3.2, -4.45]) for (let i = 0; i < 6; i++) line(i, Array.from({ length: 13 }, (_, j) => [z + (i === 4 ? (j % 2 ? .06 : -.06) : 0), j / 12]), { width: .010 });
  for (const i of [3, 5]) { line(i, Array.from({ length: 17 }, (_, j) => [mix(4.4, -4.4, j / 16), .5]), { width: .008 }); for (const [z0, z1] of [[3.6, 2.6], [-1.6, -2.7]]) line(i, [[z0, .3], [z0 - .12, .7], [z1 + .12, .7], [z1, .3], [z0, .3]], { width: .009, closed: true }); }
  for (const i of [0, 2]) line(i, Array.from({ length: 23 }, (_, j) => [mix(4.2, -4.4, j / 22) , .55 + (j % 2 ? .02 : -.02)]), { width: .008 });
  both(I, q => { for (const x of [1.55, 2.35, 3.2, 3.95]) rib(q, W, x, { width: .009 }, [1, -1], .08, .98); for (const p of [.3, .68]) spar(q, W, p, 1.2, 3.95, { width: .009 }); q.moved(M().makeTranslation(0, .05, -4.35), () => { rib(q, T, 1.7, { width: .009 }); spar(q, T, .3, 1.25, 2.4, { width: .009 }); }); });
}
const STEALTH = [[6.6, .035, -.02, .025], [4.3, .66, -.30, .34], [1.8, 1.35, -.55, .55], [-1.7, 1.70, -.52, .60], [-4.7, 1.56, -.34, .36], [-5.4, 1.38, -.23, .22]];

// ---------------------------------------------------------------- blackbird
export function blackbirdDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), f = k.fixed, hull = B.hull, W = wings[0], seg = lite ? 14 : 48; wear({ body: 'coated', trim: 'coated' }); navLamps(f, ud.lights.nav, .05, lite);
  for (const s of [1, -1]) { const ax = along(s * 3.1, 0, 0);
    k.body.moved(ax, () => k.body.turned([[.66, 2.12], [.684, 1.0], [.712, -1.0], [.732, -3.6], [.74, -5.70]].reverse(), seg, null, 'coated', { hard: 0 }));
    k.trim.inset = true; k.trim.moved(ax, () => { k.trim.turned([[.60, 2.20], [.622, 2.29], [.645, 2.318], [.664, 2.29], [.68, 2.20], [.672, 2.09]].reverse(), seg, null, 'coated', { hard: -1 }); k.trim.turned([[.001, 4.325], [.02, 4.27], [.12, 3.96], [.24, 3.60], [.345, 3.22], [.365, 2.9], [.36, 2.3], [.30, 1.6]].reverse(), lite ? 12 : 40, null, 'coated', { hard: 0 }); k.trim.turned([[.74, -5.70], [.728, -5.95], [.68, -6.42]].reverse(), seg, null, 'coated', { hard: 0 }); });
    f.moved(ax, () => { f.turned([[.60, 2.20], [.585, 1.6], [.56, 1.0]], seg, '#24272b', 'burnt'); f.turned([[.001, 1.0], [.56, 1.0]].reverse(), lite ? 12 : 32, '#050607', 'dark'); if (!lite) for (const z of [3.05, 2.72]) f.turned([[.364, z + .012], [.369, z], [.364, z - .012]].reverse(), 40, '#4a4f55', 'steel', { hard: -1 }); });
    if (!lite) for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * TAU; f.box(.012, .24, .5, [s * 3.1 + Math.cos(a) * .47, Math.sin(a) * .47, 1.85], '#2b2f34', 'satin', { rz: a + PI / 2, bevel: 0 }); }
    nozzle(f, [s * 3.1, 0], { z0: -6.42, z1: -7.2, r0: .675, r1: .54, petals: 20, depth: .5, lite, color: '#5d5852' }); }
  // (its tail surfaces end in the skin of the pods, so that none is seen inside the nozzles)
  { const e = add(ud.elevator).body, w = new Wing([[.6, 0, -.85, .045, .2], [2.54, .342, -.508, .045, .2]], true, lite); e.paint(null, 'coated'); w.skin2(e); e.moved(FLIP, () => w.skin2(e)); }
  // the two glass humps: frames round the panes
  const c = add(ud.canopy), pane3 = z => new Body({ rows: [[8.45 + z, .12, .44, .54], [7.65 + z, .43, .44, 1.08], [7.0 + z, .39, .44, 1.03], [6.95 + z, .38, .44, .49]], form: 'chine' });
  for (const z of [0, -1.55]) { const p = pane3(z); c.mark.paint('#22262b', 'satin'); band(c.mark, p, 7.69 + z, 7.61 + z, .03, PI - .03, .012, 28, lite); band(c.mark, p, 7.10 + z, 7.02 + z, .03, PI - .03, .012, 28, lite); beam(c.mark, p, 8.40 + z, 7.05 + z, () => PI / 2, .05, .010, lite); for (const s of [0, 1]) beam(c.mark, p, 8.40 + z, 7.05 + z, q => { const a = p.angleX(q, p.row(q)[0] * .93); return s ? PI - a : a; }, .06, .010, lite); }
  jetGear(add, model, lite, 'coated'); flapWedges(add, model, lite); brakes(add, model, (x, z) => Math.max(hull.top(z, x)[0][1], W.on(Math.abs(x), .5, 1)[0][1]), { lite, thick: .014 });
  if (lite) return;
  const I = k.ink; for (const z of [10.4, 9.3, 8.6, 4.4, 3.4, 2.2, .9, -.6, -2.1, -3.5, -4.9, -6.3]) { hoop(I, hull, z, .02, PI - .02, { width: .010, sides: [1, -1], row: .03, dot: .008 }); hoop(I, hull, z, PI + .02, TAU - .02, { width: .010, sides: [] }); } for (const e of [.33, -.33]) run(I, hull, PI / 2 + e, 4.6, -6.8, { width: .009 }); for (const e of [0, 1]) for (const [z0, z1] of [[4.0, 3.0], [1.8, .8], [-1.0, -1.9]]) hatch(I, hull, z0, z1, e ? PI - .55 : .55, e ? PI - .95 : .95, { width: .009 });
  both(I, q => { for (const x of [1.5, 2.1, 3.95, 4.45]) rib(q, W, x, { width: .010, sides: [1], row: .03, dot: .008 }, [1, -1], .05, .97); for (const p of [.25, .4, .55, .7, .85]) spar(q, W, p, 1.1, 4.5, { width: .009, sides: p > .5 ? [1] : [], row: .03, dot: .008 });
    for (const z of [1.3, .2, -1.2, -2.6, -4.0, -5.3]) { const r = (.66 + .08 * (2.1 - z) / 7.8); q.seam(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * TAU, n = [Math.cos(a), Math.sin(a), 0]; return [[3.1 + n[0] * r, n[1] * r, z], n]; }), { closed: true, width: .010, sides: [1], row: .03, dot: .008 }); } });
}

// ---------------------------------------------------------------- helicopter
export function heliDetails(add, model, { bodies: B, wings, lite }) {
  const ud = model.userData, k = add(model), S = add(model, true), c = k.canopy, egg = B.egg, cowl = B.cowl, hump = B.hump, f = k.fixed; wear({ body: 'enamel', trim: 'enamel' }); navLamps(f, ud.lights.nav, .045, lite);
  const low = add(model, 'hull').body; low.paint(null, 'enamel'); egg.skin(low, { arcs: [[PI, TAU]], lite, front: false }); S.body.paint(null, 'enamel'); egg.skin(S.body, { from: .35, arcs: [[0, PI]], lite, front: false }); c.paint('#0f1a22', 'glass'); egg.skin(c, { till: .35, arcs: [[0, PI]], lite, back: false, front: false });
  // frames of the bubble, windows in the doors behind it and in the chin
  const F = S.fixed; F.paint('#23272d', 'satin'); beam(F, egg, 2.50, .40, () => PI / 2, .055, .012, lite); for (const s of [0, 1]) { beam(F, egg, 2.56, .36, () => s ? PI - .012 : .012, .05, .012, lite); } band(F, egg, .39, .31, 0, PI, .014, 40, lite); sided((a, b) => band(F, egg, 1.50, 1.43, a, b, .013, 10, lite), () => .02, () => 1.02);
  for (const s of [0, 1]) { const t = a => s ? PI - a : a; pane(S.mark, egg, -.28, t(.46), .47, .33, { n: lite ? 8 : 28, frame: lite ? 0 : .035, rim: '#23272d', color: '#0f1a22', power: 5 }); pane(S.mark, egg, 1.98, t(-.62), .23, .22, { n: lite ? 8 : 24, frame: lite ? 0 : .03, rim: '#23272d', color: '#0f1a22', power: 3.2 }); }
  k.trim.paint(null, 'enamel'); for (const [y0, y1] of [[-.45, -.31], [-.25, -.19]]) sided((a, b) => patch(k.trim, egg, 1.55, -1.05, a, b, .008, 2), angle(egg, y0), angle(egg, y1));
  cowl.skin(S.body, { lite }); hump.skin(S.body, { lite }); for (const s of [1, -1]) { for (let i = 0; i < (lite ? 1 : 7); i++) { const y = lite ? 1.14 : 1.02 + i * .04, [p] = cowl.side(-.5, y, s, .004); S.fixed.box(.012, lite ? .26 : .018, .46, p, '#1b1e22', 'dark', { bevel: 0, rz: s * (lite ? 0 : .5) }); } }
  // exhaust, mast with the plate that tilts the blades
  f.pipe([[0, 1.18, -1.30], [0, 1.25, -1.50], [0, 1.36, -1.80]], [.14, .135, .15], '#6d6a66', 'burnt', { smooth: 1, seg: lite ? 8 : 28 }); { const d = unit([0, .11, -.30]), n = lite ? 8 : 24, R = q => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [q * Math.cos(a), 1.36 - d[2] * q * Math.sin(a) + .002 * d[1], -1.80 + d[1] * q * Math.sin(a) + d[2] * .004]; }); f.panel(R(.135), d, '#0a0909', 'dark'); }
  f.tube([0, 1.40, -.15], [0, 1.62, -.15], .062, '#8d949a', 'steel', { seg: lite ? 8 : 20 }); if (!lite) { f.tube([0, 1.475, -.15], [0, 1.505, -.15], .16, '#5b6168', 'steel', { seg: 28, bevel: .006 }); f.tube([0, 1.44, -.15], [0, 1.47, -.15], .13, '#3b4046', 'iron', { seg: 24 }); }
  // tail boom, its stripes, gearbox
  k.body.moved(along(0, .55, 0), () => k.body.turned([[.27, -2.35], [.27 - .13 * .5, -4.55], [.14, -6.75], [.09, -6.80], [.001, -6.81]].reverse(), lite ? 12 : 36, null, 'enamel', { hard: .3 }));
  { const r = z => .14 + .13 * (z + 6.75) / 4.4; k.trim.paint(null, 'enamel'); for (const s of [1, -1]) sheet(k.trim, [-2.42, -4.4, -6.40].map(z => [-1, 0, 1].map(q => { const a = q * .04 / r(z), n = [s * Math.cos(a), Math.sin(a), 0]; return [[n[0] * (r(z) + .006), .55 + n[1] * (r(z) + .006), z], n]; }))); }
  f.ball([.07, .95, -6.55], [.09, .11, .17], '#2f343a', 'gloss', { seg: lite ? 8 : 20 }); f.tube([.07, .95, -6.55], [.17, .95, -6.55], .034, '#8d949a', 'steel', { seg: lite ? 6 : 16 });
  // skids: joints and shoes; the rotor's head: grips, hinges, links
  for (const s of [1, -1]) { const x = s * 1.1, y = -1.53; for (const z of [.95, -1]) { f.ball([s * .98, -1.12, z], [.05, .05, .05], '#9aa0a8', 'steel', { seg: lite ? 6 : 14 }); if (!lite) f.tube([x, y, z - .07], [x, y, z + .07], .072, '#6b7178', 'steel', { seg: 20, bevel: .008 }); } f.ball([x, y, 1.65], [.06, .06, .06], '#9aa0a8', 'steel', { seg: lite ? 6 : 14 }); if (!lite) { f.ball([x, y, -1.75], [.06, .06, .07], '#9aa0a8', 'steel', { seg: 14 }); f.ball([x, y + .28, 2.0], [.06, .06, .06], '#9aa0a8', 'steel', { seg: 14 }); f.box(.075, .016, 2.9, [x, y - .058, -.1], '#3b4046', 'iron', { bevel: .004 }); f.box(.13, .012, .42, [s * 1.03, y + .062, .3], '#23262a', 'plastic', { bevel: .004 }); } }
  const h = add(ud.head).fixed; h.tube([0, -.06, 0], [0, .07, 0], .13, '#5b6168', 'steel', { seg: lite ? 10 : 30, bevel: .012 }); for (const s of [1, -1]) { h.tube([0, 0, s * .06], [0, 0, s * .42], .062, '#6b7178', 'steel', { seg: lite ? 8 : 20, r2: .05 }); if (!lite) { h.box(.20, .05, .16, [0, 0, s * .40], '#8d949a', 'steel', { bevel: .01 }); for (const e of [1, -1]) h.tube([e * .055, -.035, s * .42], [e * .055, .04, s * .42], .018, '#3b4046', 'steel', { seg: 10 }); h.pipe([[s * .13, -.13, s * .02], [s * .13, -.02, s * .20], [s * .06, 0, s * .26]], .012, '#b9bec2', 'chrome', { seg: 8 }); } } if (!lite) h.ball([0, .05, 0], [.075, .035, .075], '#c9cdd0', 'steel', { seg: 20 });
  // tail rotor: turns about x
  const t = add(ud.tailRotor), to = M().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)); for (const s of [1, -1]) for (const q of [t.fixed, t.trim]) q.moved(to.clone().multiply(M().makeRotationZ(s > 0 ? 0 : PI)), () => { const o = { chord: .125, twist: [14, 6], thick: .14, lite, tipR: .72, color: '#30343a', surface: 'satin' }; q === t.fixed ? blade(q, .05, .72, { ...o, to: .70 }) : (q.inset = true, blade(q, .05, .72, { ...o, from: .70, color: null, surface: 'enamel' })); }); t.fixed.tube([-.07, 0, 0], [.04, 0, 0], .05, '#8d949a', 'steel', { seg: lite ? 8 : 20 });
  if (lite) return;
  f.pipe([[.12, .0, 2.48], [.12, -.02, 2.72]], .010, '#b9bec2', 'steel', { seg: 8 }); aerial(f, [0, -.94, .2], .13, -1); f.pipe([[0, .86, -2.6], [0, 1.0, -2.62], [0, 1.02, -3.4]], .006, '#2a2d31', 'plastic', { smooth: 1, seg: 6 }); for (const s of [1, -1]) { const [p] = egg.side(.12, -.12, s, .016); S.fixed.box(.02, .022, .12, p, '#b9bec2', 'chrome', { bevel: .006 }); } f.ball([0, -.90, 1.75], [.10, .06, .12], '#dfe4e8', 'lamp', { seg: 20 }); f.pipe([[0, .30, -6.55], [0, .12, -6.9]], .016, '#3b4046', 'steel', { seg: 8 });
  const I = k.ink; for (const z of [1.62, -1.3, -1.9]) hoop(I, egg, z, z > 0 ? PI + .02 : -.0, z > 0 ? TAU - .02 : TAU, { width: .008, sides: [1, -1], row: .022, dot: .0055 }); for (const o of [0, 1]) { const q = a => o ? PI - a : a; hatch(I, egg, 1.36, .37, q(-.95), q(-.02), { width: .012 }); hatch(I, egg, .27, -.88, q(-.95), q(.92), { width: .012 }); }
  for (const z of [-3.1, -3.9, -4.7, -5.5, -6.2]) { const r = .14 + .13 * (z + 6.75) / 4.4; I.seam(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * TAU, n = [Math.cos(a), Math.sin(a), 0]; return [[n[0] * r, .55 + n[1] * r, z], n]; }), { closed: true, width: .007, sides: [1, -1], row: .02, dot: .0055 }); } for (const z of [-.05, -.95]) hoop(I, cowl, z, .1, PI - .1, { width: .008, sides: [1], row: .022, dot: .0055 });
}
