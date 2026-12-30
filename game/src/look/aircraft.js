// Dressing aircraft for the detailed look (vehicles.js calls this for rows with `air`). The old builder runs as ever and
// keeps every pivot, place and moving part; while it runs, its lofts, wings and hulls come out as smooth skins
// (aircraftkit.js, airForm below). Then what lies in one group and has one paint becomes one mesh, with the new parts of
// aircraftdetails.js in it. Rows in vehicletable.js, besides surfaces, wheels and details (see vehicles.js):
//   bodies: { name: { rows, n | k, form, blunt } }: whole bodies the old model lofts in pieces, so that they join smoothly
//   pieces(mesh, role) → { skip } (details() makes it anew; 'always' = in the light copy too) or { refine: bodykit options }
//   hull: 'flat' keeps the flat faces of a hull. whole: the old builder does not merge its parts. ink: colour and reach of the panel lines
//   details(add, model, { bodies, wings (in the order they were made), lite })
//     add(group, seat?) → { body, trim, wheels, fixed, mark, canopy, ink }: mark = fixed colours on top of the skin;
//     seat = hidden while you sit inside, like the old parts there; 'hull' = with the hull, which the seat's floor and nose are cut from
import * as THREE from 'three';
import { VehiclePaint, VehicleRubber, SURFACE, ON_TOP, finishBytes, geometryOf } from './vehiclepaint.js';
import { Parts } from './partskit.js';
import { refine } from './bodykit.js';
import { planeWheel } from './aircraftdetails.js';
import { Body, Wing, Soup, Ink, inkMaterial, sheet, roundOf } from './aircraftkit.js';
import { fineGeometry } from './vehicles.js';
import { COMMON } from './vehicletable.js';
import { seatBlockers } from '../models/vehiclelook.js';

let wings = [], bodies = null, row = null;
const bodyOf = (spec, sections, more) => { for (const b of Object.values(bodiesOf(spec))) if (sections.every(s => b.rows.some(r => Math.abs(r[0] - s[0]) < 1e-6 && Math.abs(r[1] - s[1]) < 1e-6))) return b; return new Body({ rows: sections, ...more }); };
const bodiesOf = spec => { if (row !== spec) { row = spec; bodies = Object.fromEntries(Object.entries(spec.bodies || {}).map(([k, b]) => [k, new Body(b)])); } return bodies; };
const flat = () => new Soup().geometry('gone');

export function airForm(what, spec, lite, args) {
  if (what === 'loft' || what === 'heli' || what === 'hull' || what === 'tube') {
    let s = args[0]; if (what === 'hull' && spec.hull === 'flat') return null; if (what === 'tube') s = s.map(r => [r[0][2], r[0][0]]);
    const b = bodyOf(spec, s, what === 'heli' ? { n: 2.5 } : what === 'hull' ? { form: 'chine' } : { n: roundOf(args[1] ?? .4142) }), to = new Soup(); b.skin(to, { from: b.z0 - s[0][0] < .06 ? b.z0 : s[0][0], till: s.at(-1)[0], lite }); return to.geometry('body');
  }
  if (what === 'ribbon') {
    const [s, f, h, from, till, k] = args, b = bodyOf(spec, s, { k }), to = new Soup(), zs = b.cuts(s[from][0], s[till][0], lite);
    for (const e of [1, -1]) sheet(to, zs.map(z => { const [, lo, hi] = b.row(z), y = (lo + hi) / 2 + f * k * (hi - lo) / 2; return (lite ? [-h, h] : [-h, -h / 3, h / 3, h]).map(d => b.side(z, y + d, e, .006)); })); return to.geometry('ribbon');
  }
  if (what === 'wing') { const w = new Wing(args[0], args[1], lite); wings.push(w); return w; }
  if (what === 'mirror') { const n = args[0].attributes.normal, a = n.array; for (let i = 0; i < a.length; i += 9) { for (let k = 0; k < 9; k += 3) a[i + k] = -a[i + k]; for (let k = 3; k < 6; k++) { const v = a[i + k]; a[i + k] = a[i + k + 3]; a[i + k + 3] = v; } } return true; }
  if (what === 'light') { const g = args[0], m = refine(g.attributes.position.array, { crease: 50, bevel: 0, parts: 1, follow: false, round: 0 }); g.setAttribute('position', new THREE.BufferAttribute(m.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.n, 3)); return true; }
  return null;
}
// the parts of a group, before they are merged: skins stay, simple shapes get round
export function airParts(group, spec, lite) { for (const o of [...group.children]) if (o.isMesh && !o.material.transparent) piece(o, spec, lite); }
function piece(o, spec, lite) {
  const g = o.geometry, role = o.material.userData.cosmeticRole, more = spec.pieces?.(o, role) || {};
  if (more.skip === 'always' || more.skip && !lite) { o.geometry = flat(); g.dispose(); return; }
  if (g.type !== 'BufferGeometry') { fineGeometry(o, { ...spec, pieces: null, crease: 34, parts: 2, ...more.refine }, lite); return; }
  if (more.refine && !lite) { const m = refine((g.index ? g.toNonIndexed() : g).attributes.position.array, { follow: false, ...more.refine }); o.geometry = new THREE.BufferGeometry(); o.geometry.setAttribute('position', new THREE.BufferAttribute(m.p, 3)); o.geometry.setAttribute('normal', new THREE.BufferAttribute(m.n, 3)); g.dispose(); }
}

const LEAVE = /^cabin-|^vehicle-|^cosmetic-|^cockpit/, glue = (list, T, k) => { const o = new T(list.reduce((s, a) => s + a.length, 0)); let i = 0; for (const a of list) { o.set(a, i); i += a.length; } return o; };
export function dressAir(model, spec, entry, lite) {
  const ud = model.userData, first = !entry.length, nodes = []; model.traverse(o => nodes.push(o));
  const wheels = (ud.wheels || []).filter(w => w.spin.children[0]?.isMesh), turning = new Set(wheels.flatMap(w => w.spin.children.slice(0, 2))), seat = new Set(seatBlockers.get(model) || []), floor = [...seat][0], surfaces = { ...COMMON, ...spec.surfaces }, mats = new Map();
  let fixed = null, ink = null, see = null;
  // the old paint and the new one share their colour: whoever holds the old one (wreck, cockpit) still paints the aircraft
  const paint = old => { let m = mats.get(old); if (!m) { m = new VehiclePaint({ air: true, color: old.color.clone(), side: old.side }); m.name = old.name; m.userData.cosmeticRole = old.userData.cosmeticRole; old.color = m.color; mats.set(old, m); } return m; };
  const plain = () => fixed ||= new VehiclePaint({ air: true, vertexColors: true }), glass = () => see ||= new VehiclePaint({ air: true, vertexColors: true, transparent: true });
  const roles = new Map(); for (const o of nodes) { const r = o.isMesh && o.material?.userData?.cosmeticRole; if (r && !roles.has(r)) roles.set(r, o.material); }
  // group → what it is painted with → its meshes
  const groups = new Map(); for (const o of nodes) {
    if (!o.isMesh || turning.has(o) || !o.material?.isMeshLambertMaterial || LEAVE.test(o.name)) continue;
    const key = o.name === 'lamp-glass' ? 'lamps' : o.name === 'panel-lines' ? 'ink' : o === ud.canopy ? 'canopy' : (o === floor ? 'seat0 ' : seat.has(o) ? 'seat ' : '') + (o.material.userData.cosmeticRole || 'fixed'), g = groups.get(o.parent) || groups.set(o.parent, new Map()).get(o.parent); (g.get(key) || g.set(key, []).get(key)).push(o);
  }
  if (first) {
    const wanted = new Map(), add = (group, hidden = false) => { let s = wanted.get(group); if (!s) wanted.set(group, s = {}); return new Proxy(s, { get: (t, k) => t[(hidden && k !== 'canopy' ? hidden === 'hull' ? 'seat0 ' : 'seat ' : '') + k] ||= k === 'ink' ? new Ink() : new Parts() }); };
    spec.details?.(add, model, { bodies: bodiesOf(spec), wings, lite }); wings = [];
    for (const g of groups.values()) for (const [key, list] of g) if (key !== 'ink' && key !== 'lamps') for (const o of list) if (o.geometry.type !== 'BufferGeometry' || spec.whole || spec.hull === 'flat' && (seat.has(o) || o === ud.canopy)) piece(o, spec, lite);
    for (const group of new Set([...groups.keys(), ...wanted.keys()])) {
      const old = groups.get(group) || new Map(), extra = wanted.get(group) || {}, keys = new Set([...old.keys(), ...Object.keys(extra).map(k => k.replace('mark', 'fixed'))]);
      for (const key of keys) {
        const at = nodes.indexOf(group); if (key === 'lamps') continue; if (key === 'ink') { if (extra.ink && !extra.ink.empty) entry.push({ at, key, geometry: extra.ink.geometry() }); continue; }
        const role = key.replace(/^seat0? /, ''), own = role === 'fixed' || role === 'canopy', P = [], N = [], C = [], F = [];
        for (const o of old.get(key) || []) {
          o.updateMatrix(); const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix), count = g.attributes.position.count, rgba = o.material.vertexColors && g.attributes.color;
          if (rgba && extra.canopy) continue;                                           // (details() has drawn it again)
          let [name, to] = [own ? surfaces[`#${o.material.color.getHexString()}`] || 'plastic' : surfaces[role] || 'plastic'].flat(); const b = finishBytes(SURFACE[name]), f = new Uint8Array(count * 4), col = to ? new THREE.Color(to) : o.material.color; if (o.material.polygonOffset && o.material.polygonOffsetUnits < 0 && !o.userData.inset) b[3] += ON_TOP;
          for (let i = 0; i < count; i++) f.set(b, i * 4); P.push(g.attributes.position.array); N.push(g.attributes.normal.array); F.push(f); if (own) { const c = new Float32Array(count * 3); for (let i = 0; i < count; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } C.push(c); }
        }
        for (const [k, top] of [[key, 0], [key.replace('fixed', 'mark'), ON_TOP]]) { const e = k === key && top ? null : extra[k]; if (!e || e.empty) continue; const f = e.f.slice(); if (top || role === 'trim' && !e.inset) for (let i = 3; i < f.length; i += 4) f[i] += ON_TOP; P.push(e.p); N.push(e.n); F.push(f); if (own) C.push(e.c); }
        const n = P.reduce((s, a) => s + a.length, 0); if (!n) continue; const g = geometryOf({ p: glue(P, Float32Array), n: glue(N, Float32Array), c: own ? glue(C, Float32Array) : null, f: glue(F, Uint8Array), own: true }); if (!g.index.count) continue; g.computeBoundingSphere(); entry.push({ at, key, geometry: g });
      }
    }
    if (ud.flame && spec.flame) entry.push({ flame: flameGeometry(spec.flame, lite) });
  }
  const copy = kit => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(kit.attributes)) g.setAttribute(k, a); if (kit.index) g.setIndex(kit.index); g.boundingSphere = kit.boundingSphere?.clone() || null; return g; }, done = new Set();
  for (const e of entry) {
    if (e.flame) { ud.flame.geometry.dispose(); ud.flame.geometry = copy(e.flame); ud.flame.material.vertexColors = true; ud.flame.material.side = THREE.DoubleSide; continue; }
    const group = nodes[e.at], role = e.key.replace(/^seat0? /, ''), list = groups.get(group)?.get(e.key) || []; let o = list[0]; if (!o) { o = new THREE.Mesh(e.geometry); o.castShadow = true; group.add(o); if (role === 'ink') { o.name = 'panel-lines'; o.castShadow = false; } if (e.key !== role) seat.add(o); }
    if (o.geometry !== e.geometry) o.geometry.dispose(); o.geometry = copy(e.geometry); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); done.add(o);
    o.material = role === 'ink' ? ink ||= inkMaterial(spec.ink) : role === 'canopy' ? (spec.see ? glass() : plain()) : role === 'fixed' ? plain() : paint(o.material.userData.cosmeticRole === role ? o.material : roles.get(role));
  }
  for (const g of groups.values()) for (const list of g.values()) for (const o of list) if (!done.has(o)) { o.removeFromParent(); o.geometry.dispose(); }
  const hidden = seatBlockers.get(model); if (hidden) for (const o of seat) if (!hidden.includes(o)) hidden.push(o);
  if (spec.wheels && wheels.length) {
    const rubber = new VehicleRubber({ color: '#1d1e22' });
    wheels.forEach((w, i) => { const [t, k] = w.spin.children, g = planeWheel({ lite, ...spec.wheels(w, i) }); t.geometry.dispose(); k.geometry.dispose(); t.geometry = g.tyre; k.geometry = g.rim; t.material = rubber; k.material = paint(k.material); });
  }
  spec.after?.(model, { lite, paint, plain, metal: roles.get('wheels') });
  if (ud.wreckMats) ud.wreckMats.forEach((m, i) => { ud.wreckMats[i] = mats.get(m) || m; });
  return model;
}
// an afterburner's flame: a bright core in a wide one, both fading out behind. list: [x, y, radius, length, share of the width, of the height]
export function flameGeometry(list, lite) {
  const p = [], c = [], seg = lite ? 12 : 28, tint = [[1, .62, .35], [.95, .75, 1]];
  for (const [x, y, r, len, sx = 1, sy = 1] of list) for (const [q, [R, L, k]] of [[1, 1, .55], [.62, .72, .8]].entries()) {
    const steps = 7, ring = i => { const t = i / steps, w = r * R * (1 - t) ** .6 * (1 + .06 * Math.sin(t * 22)), glow = k * (1 - t) ** 1.5 * (q ? .75 + .35 * Math.cos(t * 26) : 1); return Array.from({ length: seg + 1 }, (_, j) => { const a = j / seg * Math.PI * 2; return [x + w * sx * Math.cos(a), y + w * sy * Math.sin(a), -t * len * L, ...tint[q].map(v => v * glow)]; }); };
    for (let i = 0; i < steps; i++) { const A = ring(i), B = ring(i + 1); for (let j = 0; j < seg; j++) for (const v of [A[j], A[j + 1], B[j + 1], A[j], B[j + 1], B[j]]) { p.push(v[0], v[1], v[2]); c.push(v[3], v[4], v[5]); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeBoundingSphere(); return g;
}
