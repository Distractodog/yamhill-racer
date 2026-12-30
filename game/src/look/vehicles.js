// The detailed look of vehicles: takes the finished old model and dresses it. Shape, size, pose, wheels, moving parts,
// lamps and paint roles stay those of the old model; only its triangles are rounded (bodykit.js), its surfaces get a
// nature of their own (vehiclepaint.js), its wheels are made new (wheelkit.js) and small parts are added
// (vehicledetails.js). What a vehicle needs is one row in VEHICLES:
//   shell: true = its body is one skin (cars made with Shape / Parts), to be rounded as a whole; else its parts are
//          rounded one by one while they are put together (truckbikeparts.js batch)
//   crease: degrees; a sharper corner stays an edge. bevel: m. parts: cuts along each side of a bent triangle
//   surfaces: paint role or old colour → surface name, or [surface name, new colour]; rider: the same for the rider
//   seams: gaps between panels (vehiclepaint.js seams). wheels: wheelkit.js, one for all or a function of the wheel
//   drop(middle, size) or pieces(mesh, role) → { skip }: an old piece that details() makes anew
//   gone(model): whole old groups that are not wanted any more, in the light copy too
//   both: details() is asked for the light copy as well, with `lite` true
//   details(add, model, lite): add(where) → { body, trim, fixed, … }, a Parts each, for the near model at that place
// Aircraft (rows with `air`) are dressed by aircraft.js, which says what is different there.
// For the next vehicles: add a row, and wrap the builder in dressed() (models/vehiclelook.js).
import * as THREE from 'three';
import { refine, smoother, smoothNormals, tube, roundness } from './bodykit.js';
import { VehiclePaint, VehicleRubber, SURFACE, finishBytes, geometryOf, seams, windowGlass } from './vehiclepaint.js';
import { Parts } from './partskit.js';
import { wheelGeometry } from './wheelkit.js';
import { VEHICLES, COMMON } from './vehicletable.js';
import { dressAir, airForm, airParts } from './aircraft.js';
import { dressGlider } from './gliderlook.js';
import { inside, seatForm, seatMerge } from './seats.js';
import { dressReal, fitted, onFitted, want } from './realmodels.js';
import { PicturePaint } from './carskin.js';

const V3 = THREE.Vector3, kept = new Map(), code = (r, g, b) => (Math.round(r * 4000) * 4096 + Math.round(g * 4000)) * 4096 + Math.round(b * 4000);
let making = null, busy = null, lite = false; const mergedMaterials = new Map();

// ---- parts that are put together one by one: every one rounded by what it is
export function fineGeometry(o, spec, lite) {
  const g = o.geometry, pos = g.attributes.position, P = i => [pos.getX(i), pos.getY(i), pos.getZ(i)], q = g.parameters, k = { p: [], n: [] };
  const put = (a, b, c, na, nb, nc) => { k.p.push(...a, ...b, ...c); k.n.push(...na, ...nb, ...nc); }, mean = (from, n, step = 1) => { const s = [0, 0, 0]; for (let i = 0; i < n; i++) { const v = P(from + i * step); for (let j = 0; j < 3; j++) s[j] += v[j] / n; } return s; };
  if (g.type === 'CylinderGeometry' && q.thetaLength > 6.2 && q.radiusTop && q.radiusBottom) {
    const n = q.radialSegments, a = mean(0, n), b = mean(q.heightSegments * (n + 1), n), far = (i, c) => Math.hypot(...P(i).map((v, j) => v - c[j]));
    const ra = far(0, a), rb = far(q.heightSegments * (n + 1), b), R = Math.max(ra, rb); tube(put, b, a, rb, ra, { open: q.openEnded && R < .02, seg: lite ? Math.max(6, Math.min(12, n)) : roundness(R), bevel: Math.min(.008, spec.bevel ?? .008) });
  } else if (g.type === 'IcosahedronGeometry') {
    const c = mean(0, pos.count), r = Math.hypot(...P(0).map((v, j) => v - c[j])), b = new Parts(); b.ball(c, [r, r, r], null, 'plastic', { seg: lite ? 10 : r > .12 ? 36 : 20 }); k.p = b.p; k.n = b.n;
  } else if (g.type === 'TorusGeometry' && q.arc > 6.2) {
    const nt = q.tubularSegments, c = mean(0, pos.count), a = mean(0, q.radialSegments, nt + 1), at = Math.floor(nt / 4), b = mean(at, q.radialSegments, nt + 1), X = new V3(a[0] - c[0], a[1] - c[1], a[2] - c[2]), R = X.length(), Z = new V3(b[0] - c[0], b[1] - c[1], b[2] - c[2]).cross(X).negate().normalize(); X.normalize();
    const m = new Parts(); m.at = new THREE.Matrix4().makeBasis(Z, X, new V3().crossVectors(Z, X)).setPosition(...c); m.ring(R, q.tube, 0, lite ? 14 : R > .2 ? 56 : R > .1 ? 40 : 20, null, 'steel', lite ? 4 : 8); k.p = m.p; k.n = m.n;
  } else if (g.type === 'CircleGeometry') return;
  else {
    const flat = g.index ? g.toNonIndexed() : g, role = o.material.userData.cosmeticRole, more = spec.pieces?.(o, role) || {};
    if (more.skip && !lite) { o.visible = false; o.parent.remove(o); return; }
    const m = refine(flat.attributes.position.array, { crease: spec.crease ?? 40, bevel: spec.bevel ?? .008, parts: lite ? 1 : spec.parts ?? 3, follow: false, ...more }); k.p = m.p; k.n = m.n;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(k.p, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(k.n, 3)); g.dispose(); o.geometry = out;
}

// ---- dressing
const under = (o, top) => { for (; o; o = o.parent) if (o === top) return true; return false; };
const LEAVE = /^cabin-|^vehicle-|^cosmetic-|^mirror/;
function dress(model, spec, entry) {
  const ud = model.userData, first = !entry.length, mats = new Map(), wheels = ud.wheels || [], uSeams = seams(spec.seams); let turn = 0;
  const once = make => { if (first) entry.push(make()); return entry[turn++]; };
  const plainFixed = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
  const material = (old, coloured = false) => { if (coloured && !old.vertexColors) old = plainFixed; let m = mats.get(old); if (!m) { if (old.transparent) m = windowGlass(old); else { m = new VehiclePaint({ color: old.color.clone(), vertexColors: old.vertexColors, side: old.side }); m.uSeams = uSeams; m.name = old.name; if (old.userData.cosmeticRole) m.userData.cosmeticRole = old.userData.cosmeticRole; } mats.set(old, m); } return m; };
  const tables = [{ ...COMMON, ...spec.surfaces }, { ...COMMON, ...spec.surfaces, ...spec.rider }].map(t => ({ role: t, fixed: new Map(Object.entries(t).filter(([k]) => k[0] === '#').map(([hex, s]) => { const c = new THREE.Color(hex), [name, to] = [s].flat(), n = to && new THREE.Color(to); return [code(c.r, c.g, c.b), [finishBytes(SURFACE[name]), n && [n.r, n.g, n.b]]]; })) }));
  const OTHER = [finishBytes(SURFACE.plastic), null];
  // the finish of every corner; `c` (corner colours) may be changed for a truer one
  const finishes = (count, c, m, rider) => {
    const f = new Uint8Array(count * 4), t = tables[rider ? 1 : 0]; if (!c) { const role = m.userData.cosmeticRole, b = role ? finishBytes(SURFACE[t.role[role] || 'plastic']) : (t.fixed.get(code(m.color.r, m.color.g, m.color.b)) || OTHER)[0]; for (let i = 0; i < count; i++) f.set(b, i * 4); return f; }
    for (let i = 0; i < count; i++) { const o = i * 3, [b, to] = t.fixed.get(code(c[o], c[o + 1], c[o + 2])) || OTHER; f.set(b, i * 4); if (to) { c[o] = to[0]; c[o + 1] = to[1]; c[o + 2] = to[2]; } } return f;
  };
  // geometry of its own for this model over the kept numbers; colours are its own (the Garage paints them)
  const use = (mesh, kit) => {
    const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(kit.attributes)) g.setAttribute(name, name === 'color' ? a.clone() : a); g.setIndex(kit.index); if (kit.boundingSphere) g.boundingSphere = kit.boundingSphere.clone();
    mesh.geometry.dispose(); mesh.geometry = g; if (ud.bodyPivot && under(mesh, ud.bodyPivot)) { const P = kit.attributes.position.array, N = kit.attributes.normal.array; g.userData.smooth = all => { kit.same ||= smoother(P, N); smoothNormals(all.attributes.position.array, all.attributes.normal.array, { p: P, n: N }, kit.same, kit.index.array); all.attributes.normal.needsUpdate = true; }; }
  };
  const nears = [], fars = new Set(), loose = [], turning = new Set(); for (const w of wheels) if (spec.wheels) w.spin.children.slice(0, 2).forEach(o => turning.add(o));
  model.traverse(o => { if (o.isLOD) { nears.push(o.levels[0].object); o.levels.slice(1).forEach(l => fars.add(l.object)); } });
  const isFar = o => { for (; o; o = o.parent) if (fars.has(o)) return true; return false; }, groups = new Map();
  model.traverse(o => { if (!o.isMesh || turning.has(o) || !o.material?.isMeshLambertMaterial || LEAVE.test(o.name)) return; if (isFar(o)) loose.push(o); else groups.get(o.parent)?.push(o) || groups.set(o.parent, [o]); });
  // new parts, asked for by place: an old near group (a LOD's near side) or any group
  const wanted = new Map(), replaced = new Set(), add = (group, replace = false) => { if (group.isLOD) group = group.levels[0].object; if (replace) replaced.add(group); let s = wanted.get(group); if (!s) wanted.set(group, s = new Proxy({}, { get: (t, role) => t[role] ||= new Parts() })); return s; };
  if (first) spec.gone?.(model).forEach(group => add(group, true)); if (first && (!lite || spec.both)) spec.details?.(add, model, lite); const named = o => o.material.userData.cosmeticRole || (o.material.transparent ? 'glass' : 'fixed');
  const places = once(() => [...wanted.keys()].map(g => { let i = 0, at = -1; model.traverse(o => { if (o === g) at = i; i++; }); return [at, Object.keys(wanted.get(g)), replaced.has(g)]; }));
  { const all = []; model.traverse(o => all.push(o)); for (const [i, roles, gone] of places) { const g = all[i]; if (!groups.has(g)) groups.set(g, []); const list = groups.get(g); g.yrRoles = roles; g.yrGone = gone; } }
  for (const [group, list] of groups) {
    const rider = !!ud.rider && under(group, ud.rider), shell = spec.shell && list.length && under(group, ud.bodyPivot);
    const made = once(() => {
      const out = new Map(), extra = wanted.get(group);
      const raw = list.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry; return { o, p: g.attributes.position.array, n: g.attributes.normal?.array, c: o.material.vertexColors ? g.attributes.color.array : null }; });
      if (shell) {
        const total = raw.reduce((s, r) => s + r.p.length, 0), P = new Float32Array(total), owner = new Uint8Array(total / 9), start = []; let at = 0; raw.forEach((r, i) => { P.set(r.p, at); owner.fill(i, at / 9, (at + r.p.length) / 9); start.push(at / 9); at += r.p.length; });
        const m = refine(P, { crease: spec.crease ?? 40, bevel: spec.bevel ?? .008, parts: lite ? 1 : spec.parts ?? 3, drop: lite ? null : spec.drop, rims: spec.rims }), count = new Uint32Array(raw.length); for (const f of m.from) count[owner[f]]++;
        const to = raw.map((r, i) => ({ p: new Float32Array(count[i] * 9), n: new Float32Array(count[i] * 9), c: r.c && new Float32Array(count[i] * 9), at: 0 }));
        m.from.forEach((f, t) => { const i = owner[f], q = to[i], a = q.at; q.p.set(m.p.subarray(t * 9, t * 9 + 9), a); q.n.set(m.n.subarray(t * 9, t * 9 + 9), a); if (q.c) q.c.set(raw[i].c.subarray((f - start[i]) * 9, (f - start[i]) * 9 + 9), a); q.at += 9; });
        raw.forEach((r, i) => Object.assign(r, to[i]));
      }
      const role = new Map(raw.map(r => [named(r.o), r])), result = [];
      for (const r of raw) {
        if (group.yrGone) { r.p = new Float32Array(0); r.n = new Float32Array(0); if (r.c) r.c = new Float32Array(0); } else if (r.c) r.c = r.c.slice();
        const f = finishes(r.p.length / 3, r.c, r.o.material, rider), e = group.yrRoles?.includes(named(r.o)) ? extra[named(r.o)] : null; result.push(join({ p: r.p, n: r.n, c: r.c, f }, e));
      }
      for (const name of group.yrRoles || []) if (!role.has(name)) result.push([name, extra[name].geometry()]);
      return result.map(g => { const k = Array.isArray(g) ? g : [null, g]; if (k[1].attributes.position.count) k[1].computeBoundingSphere(); return k; });
    });
    made.forEach(([name, g], i) => { let o = list[i]; if (!o) { const old = [...mats.keys()].find(m => named({ material: m }) === name) || find(model, name) || new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: name === 'fixed' }); o = new THREE.Mesh(new THREE.BufferGeometry(), old); o.castShadow = true; group.add(o); } o.material = material(o.material, g.attributes.color); if (group.yrGone) { o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); } use(o, g); if (!g.attributes.position.count) o.visible = false; });
    delete group.yrRoles; delete group.yrGone;
  }
  // far away: the old faces, the new surfaces (a car must not change its colour there)
  for (const o of loose) { const g = once(() => { const s = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, c = o.material.vertexColors ? s.attributes.color.array.slice() : null, k = geometryOf({ p: s.attributes.position.array, n: s.attributes.normal.array, c, f: finishes(s.attributes.position.count, c, o.material, !!ud.rider && under(o, ud.rider)) }); k.computeBoundingSphere(); return k; }); o.material = material(o.material); use(o, g); }
  // wheels
  if (spec.wheels) {
    const rubber = new VehicleRubber({ color: wheels[0].spin.children[0].material.color.clone() });
    wheels.forEach((w, i) => { const side = Math.sign(w.holder.position.x) || 1, [t, k] = w.spin.children, g = wheelGeometry({ side, light: lite, ...(typeof spec.wheels === 'function' ? spec.wheels(w, i) : spec.wheels) }); t.geometry.dispose(); k.geometry.dispose(); t.geometry = g.tyre; k.geometry = g.rim; t.material = rubber; k.material = material(k.material); });
  }
  spec.after?.(model, { material, lite });
  if (ud.soil) for (const m of [...mats.values()]) m.takeSoil?.(ud.soil, false);
  return model;
}
const find = (model, role) => { let m = null; model.traverse(o => { if (!m && o.isMesh && o.material?.isMeshLambertMaterial && (o.material.userData.cosmeticRole || (o.material.vertexColors ? 'fixed' : '')) === role) m = o.material; }); return m; };
function join(a, e) {
  if (!e || e.empty) return geometryOf(a); const n = a.p.length + e.p.length, glue = (x, y, T, k) => { const o = new T(k); o.set(x); o.set(y, x.length); return o; };
  return geometryOf({ p: glue(a.p, e.p, Float32Array, n), n: glue(a.n, e.n, Float32Array, n), c: a.c && glue(a.c, e.c, Float32Array, n), f: glue(a.f, e.f, Uint8Array, n / 3 * 4) });
}

// the cars of models/picturecar.js bring their own shape and wheels: only what they are made of is ours
const carSkin = { Skin: PicturePaint, metal: (color, vertexColors = false) => new VehiclePaint({ color, vertexColors }), rubber: color => new VehicleRubber({ color }) };

import { carLook } from './formula.js';
export const vehicleLook = {
  formula: carLook,
  carSkin,
  want, onFitted, fitted, inside, seatForm, seatMerge, warmSeats: [['car', 'tank'], ['jet', 'prop'], ['bike', 'sport']],
  build(kind, type, make) {
    const spec = VEHICLES[`${kind}/${type}`], name = `${kind}/${type}`; if (!spec || busy === name) return make(); const k = `${kind}/${type}/${lite}`, was = making; let entry = kept.get(k);
    making = entry || spec.shell ? null : spec; let model; busy = name; try { model = make(); } finally { making = was; busy = null; }
    if (!entry) kept.set(k, entry = []); return dressReal(name, (spec.sail ? dressGlider : spec.air ? dressAir : dress)(model, spec, entry, lite), lite);
  },
  round: () => lite ? 1.6 : 4,
  light(make) { const was = lite; lite = true; try { return make(); } finally { lite = was; } },
  fine(group) { if (making?.air) airParts(group, making, lite); else if (making) for (const o of [...group.children]) if (o.isMesh) fineGeometry(o, making, lite); },
  form(what, ...args) { return making?.air ? airForm(what, making, lite, args) : null; },
  fill(g) { const n = g.attributes.position.count; if (!g.attributes.finish) { const f = new Uint8Array(n * 4), b = finishBytes(SURFACE.plastic); for (let i = 0; i < n; i++) f.set(b, i * 4); g.setAttribute('finish', new THREE.BufferAttribute(f, 4, true)); } if (!g.attributes.rest) g.setAttribute('rest', new THREE.BufferAttribute(new Int16Array(n * 4), 4, true)); },
  // one for all, and one for each set of gaps between panels
  merged(gaps) {
    const key = gaps?.value.some(v => v.x) ? JSON.stringify(gaps.value.map(v => v.toArray())) : ''; let m = mergedMaterials.get(key);
    if (!m) { mergedMaterials.set(key, m = new VehiclePaint({ vertexColors: true, any: true })); if (key) m.uSeams = gaps; } return m;
  },
  // a plain room with soft lamps, for the small pictures
  studio(renderer, scene) {
    const maker = new THREE.PMREMGenerator(renderer), room = new THREE.Scene(), panel = (color, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.background = new THREE.Color('#5d6a74'); room.add(new THREE.Mesh(new THREE.BoxGeometry(40, .1, 40).translate(0, -6, 0), new THREE.MeshBasicMaterial({ color: '#23261f' })));
    panel('#ffffff', 5, 12, 5, 0, 10, 2); panel('#eaf4ff', 3, 4, 9, 11, 3, 3); panel('#dcebff', 2, 4, 9, -11, 3, -2); panel('#fff3e0', 2.4, 9, 3, 2, 4, 12);
    const env = maker.fromScene(room, .02).texture; room.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); maker.dispose(); scene.environment = env; scene.environmentIntensity = .9;
  },
};
