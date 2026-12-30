// How a wreck (wreck.js) is drawn: the aircraft's own model, cut into its parts (wreckspecs.js) by triangle. The cut is
// worked out once per model, a little each frame while flying, and uses the model's own vertex data: when a part comes
// off, only the lists of triangles change hands. A torn edge shows the dark inside of the skin. What burns turns dark.
// The parts hang under the model as groups placed from the physics, hidden until they break off, so the replay records
// them like any other part; what is missing on the body always follows from which of them are shown (sync).
import * as THREE from 'three';
import { wreckSpec, partAt } from './wreckspecs.js';
import { seatBlockers } from './models/vehiclelook.js';

const LEAVE = /^cabin-|^cockpit$|^vehicle-/, BURN = 1.6;                   // s until burnt dark
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const dark = [null, null];                                                 // (one for skins on bones, one for the rest: shared, every draw would look up its shader)
const inside = (skin = false) => dark[+skin] ||= new THREE.MeshBasicMaterial({ name: 'wreck-inside', color: '#0b0b0c', side: THREE.BackSide });
const shown = (o, root, hull) => { if (hull.has(o)) return true; for (; o && o !== root; o = o.parent) if (!o.visible) return false; return true; };
const view = g => { const n = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) n.setAttribute(k, a); n.boundingSphere = g.boundingSphere?.clone() || null; n.boundingBox = g.boundingBox?.clone() || null; return n; };

export function createBreakup(model, type) {
  const spec = wreckSpec(type), N = spec.parts.length; let sheets = null, made = false, mask = 0, burnt = 0, burnMask = 0, frozen = null, work = null;
  const groups = spec.parts.map(p => { const g = new THREE.Group(); g.name = `wreck-${p.name}`; g.visible = false; g.userData.whole = true; g.userData.cosmetic = true; return g; });
  const dim = new Map(), ages = new Float32Array(N + 1);                       // material → its burnt copy per body

  function* prepare() {
    model.updateMatrixWorld(true); _inv.copy(model.matrixWorld).invert(); const hull = new Set(seatBlockers.get(model) || []), list = [], out = [], skip = new Set([model.userData.flame, model.userData.disc, model.userData.tailDisc]);
    // Only the triangle classification uses this transform. Pieces retain their full size.
    if (model.userData.wreckFit) _inv.premultiply(model.userData.wreckFit);
    const walk = o => { if (LEAVE.test(o.name) || o.userData.whole || skip.has(o)) return; if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes.position && !Array.isArray(o.material)) list.push([o, new THREE.Matrix4().multiplyMatrices(_inv, o.matrixWorld)]); o.children.forEach(walk); };
    walk(model); let done = 0;
    for (const [mesh, place] of list) {
      const g = mesh.geometry, P = g.attributes.position, ix = g.index?.array, total = ix ? ix.length : P.count, parts = g.userData.parts || [0, total], E = place.elements, small = total <= 6 || mesh.material.transparent && mesh !== model.userData.canopy;
      const sorted = new (P.count > 65535 ? Uint32Array : Uint16Array)(total), from = []; let whole = -1;
      if (small) { g.boundingSphere || g.computeBoundingSphere(); _v.copy(g.boundingSphere.center).applyMatrix4(place); whole = partAt(spec, _v.x, _v.y, _v.z); }
      for (let r = 0; r + 1 < parts.length; r++) {
        const a = parts[r], n = (parts[r + 1] - a) / 3 | 0, where = new Uint8Array(n), count = new Uint32Array(N + 2);
        for (let t = 0; t < n; t++) {
          let k = whole; if (k < 0) {
            let x = 0, y = 0, z = 0; for (let c = 0; c < 3; c++) { const i = ix ? ix[a + t * 3 + c] : a + t * 3 + c; x += P.getX(i); y += P.getY(i); z += P.getZ(i); } x /= 3; y /= 3; z /= 3;
            k = partAt(spec, E[0] * x + E[4] * y + E[8] * z + E[12], E[1] * x + E[5] * y + E[9] * z + E[13], E[2] * x + E[6] * y + E[10] * z + E[14]);
          }
          where[t] = k; count[k + 1]++; if (++done % 1500 === 0) yield;
        }
        for (let k = 0; k <= N; k++) count[k + 1] += count[k]; const at = count.slice();
        for (let t = 0; t < n; t++) { const d = a + at[where[t]]++ * 3; for (let c = 0; c < 3; c++) sorted[d + c] = ix ? ix[a + t * 3 + c] : a + t * 3 + c; }
        from.push(Uint32Array.from(count, c => a + c * 3)); yield;
      }
      const index = new THREE.BufferAttribute(sorted, 1), rest = new THREE.BufferAttribute(sorted.slice(), 1); rest.setUsage(THREE.DynamicDrawUsage);
      const own = view(g); own.setIndex(rest); own.userData = { ...g.userData };
      const last = from.length - 1, lining = !mesh.material.transparent && mesh.material.side !== THREE.DoubleSide && !small, s = { mesh, place, was: g, own, rest, sorted, index, from, now: parts.slice(), last, pieces: [], hooks: null, lining: null, hull: hull.has(mesh) };
      const piece = (k, range, material) => {
        const G = view(g); G.setIndex(index); G.setDrawRange(from[range][k], from[range][k + 1] - from[range][k]); G.boundingSphere = null; if (range === 0 && last > 0) G.userData.parts = from.map(f => [f[k], f[k + 1] - f[k]]);
        const o = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(G, material) : new THREE.Mesh(G, material); o.frustumCulled = false; o.castShadow = mesh.castShadow && !dark.includes(material); o.receiveShadow = mesh.receiveShadow; o.renderOrder = mesh.renderOrder; o.matrixAutoUpdate = false; o.userData.cosmetic = true; return o;
      };
      for (let k = 1; k <= N; k++) if (from.some(f => f[k + 1] > f[k])) {
        const o = piece(k, 0, mesh.material), l = lining ? piece(k, last, inside(!!mesh.isSkinnedMesh)) : null; groups[k - 1].add(o); if (l) groups[k - 1].add(l); s.pieces.push([k, o, l]); if (last > 0) { const p = o.geometry.userData.parts; o.onBeforeShadow = () => o.geometry.setDrawRange(...p[last]); o.onAfterShadow = () => o.geometry.setDrawRange(...p[0]); }
      }
      if (lining) { const G = view(g); G.setIndex(rest); const o = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(G, inside(true)) : new THREE.Mesh(G, inside()); o.visible = false; o.frustumCulled = false; o.userData.whole = true; o.userData.cosmetic = true; s.lining = o; }
      s.other = mesh; out.push(s); yield;
    }
    sheets = out; for (const g of groups) model.add(g); made = true;
  }
  // the model may have got another shape (look/realmodels.js), decals or paint since
  const fits = () => made && sheets.every(s => s.mesh.parent && (s.mesh.geometry === s.was || s.mesh.geometry === s.own));
  function drop() { api.rest(); tried = -1; restore(); for (const g of groups) { g.clear(); g.removeFromParent(); g.visible = false; } sheets = null; made = false; work = null; dim.clear(); }
  // the body without what is gone
  function cut(next) {
    mask = next;
    for (const s of sheets) {
      if (!s.pieces.some(([k]) => mask >> k & 1) && s.mesh.geometry !== s.own) continue;
      let at = 0; const R = s.rest.array;
      s.from.forEach((f, r) => { s.now[r] = at; for (let k = 0; k <= N; k++) if (!(mask >> k & 1)) { const run = s.sorted.subarray(f[k], f[k + 1]); R.set(run, at); at += run.length; } }); s.now[s.from.length] = at; s.rest.needsUpdate = true;
      const draw = r => s.own.setDrawRange(s.now[r], s.now[r + 1] - s.now[r]);
      if (s.mesh.geometry !== s.own) {
        s.mesh.geometry = s.own; const m = s.mesh; s.hooks = [m.onBeforeShadow, m.onAfterShadow, m.onBeforeRender];
        if (s.last > 0) { m.onBeforeShadow = () => draw(s.last); m.onAfterShadow = () => draw(0); if (Object.hasOwn(m, 'onBeforeRender')) m.onBeforeRender = () => draw(0); }
      }
      draw(0);
      if (s.lining) { const l = s.lining; if (!l.parent) { if (l.isSkinnedMesh) l.bind(s.mesh.skeleton, s.mesh.bindMatrix); s.mesh.add(l); } l.visible = true; l.geometry.setDrawRange(s.now[s.last], s.now[s.last + 1] - s.now[s.last]); }
    }
  }
  function restore() {
    if (sheets) for (const s of sheets) {
      if (s.mesh.geometry === s.own) s.mesh.geometry = s.was;
      if (s.hooks) { const m = s.mesh; [m.onBeforeShadow, m.onAfterShadow, m.onBeforeRender] = s.hooks; s.hooks = null; }
      if (s.lining) { s.lining.visible = false; s.lining.removeFromParent(); }
    }
    paint(0); for (const g of groups) g.visible = false; mask = 0; frozen = null; ages.fill(0);
  }
  // where every piece sat on the model as it came off
  function lift(k) {
    model.updateMatrixWorld(true); _inv.copy(model.matrixWorld).invert(); const [cx, cy, cz] = spec.parts[k - 1].c, hull = new Set(sheets.filter(s => s.hull).map(s => s.mesh));
    for (const s of sheets) for (const [i, o, l] of s.pieces) if (i === k) {
      const on = shown(s.mesh, model, hull); o.visible = on; if (l) l.visible = on; if (!(burnMask >> k & 1)) o.material = s.mesh.material;
      if (s.mesh.isSkinnedMesh) {                                              // held in the pose it had: bones of its own that never move
        if (!frozen) { const bones = s.mesh.skeleton.bones.map(b => { const n = new THREE.Bone(); n.matrixWorld.multiplyMatrices(_inv, b.matrixWorld); return n; }); frozen = new THREE.Skeleton(bones, s.mesh.skeleton.boneInverses); }
        for (const x of [o, l]) if (x) { x.bindMode = 'detached'; x.bind(frozen, s.mesh.bindMatrix); }
        _m.makeTranslation(-cx, -cy, -cz);
      } else _m.multiplyMatrices(_inv, s.mesh.matrixWorld).premultiply(new THREE.Matrix4().makeTranslation(-cx, -cy, -cz));
      o.matrix.copy(_m); l?.matrix.copy(_m);
    }
  }
  // which bodies are burnt (bit 0: the body); their paint darkens
  const copyOf = (m, k) => { let row = dim.get(m); if (!row) dim.set(m, row = []); if (!row[k]) { const c = row[k] = m.clone(); for (const f of ['onBeforeCompile', 'customProgramCacheKey']) if (Object.hasOwn(m, f)) c[f] = m[f]; } return row[k]; };
  function paint(bits) {
    if (bits !== burnMask && sheets) for (const s of sheets) {
      if (!(burnMask & 1)) s.plain = s.mesh.material; const base = s.plain;
      if (!base.color || base.transparent && s.mesh !== model.userData.canopy) continue;
      s.mesh.material = bits & 1 ? copyOf(base, 0) : base; for (const [k, o] of s.pieces) o.material = bits >> k & 1 ? copyOf(base, k) : base;
    }
    burnMask = bits; if (!bits) return;
    for (const [m, row] of dim) row.forEach((c, k) => { if (c) { const d = 1 - .9 * Math.min(1, ages[k] / BURN); c.color.copy(m.color).multiplyScalar(d); c.emissive?.copy(m.emissive).multiplyScalar(d); } });
  }
  // Before it is needed, everything a break draws is drawn once, one part a frame: the lists reach the graphics chip and
  // the burnt paint finds its shaders. The parts are too small to see then, the body looks the same. rest() undoes it,
  // before the replay takes its next picture.
  let tried = -1, undo = null;
  function rehearse() {
    if (undo) return false; if (tried >= N) return true; const k = ++tried;
    if (k) {
      const g = groups[k - 1]; g.visible = true; g.position.set(0, 0, 0); g.scale.setScalar(1e-4);
      for (const s of sheets) for (const [i, o, l] of s.pieces) if (i === k) { if (s.mesh.isSkinnedMesh) for (const x of [o, l]) if (x) { x.bindMode = 'attached'; x.bind(s.mesh.skeleton, s.mesh.bindMatrix); } if (s.mesh.material.color && !s.mesh.material.transparent) { o.material = copyOf(s.mesh.material, k); o.material.color.copy(s.mesh.material.color); } }
      undo = () => { g.visible = false; g.scale.setScalar(1); for (const s of sheets) for (const [i, o] of s.pieces) if (i === k) o.material = s.mesh.material; };
    } else {
      const was = sheets.map(s => [s.mesh, s.mesh.material, s.was]);
      for (const s of sheets) { if (s.last === 0) s.mesh.geometry = s.own; if (s.mesh.material.color && !s.mesh.material.transparent) { const c = copyOf(s.mesh.material, 0); c.color.copy(s.mesh.material.color); s.mesh.material = c; } }
      undo = () => { for (const [m, material, g] of was) { m.material = material; m.geometry = g; } };
    }
    return false;
  }
  const api = {
    rest() { if (undo) { const u = undo; undo = null; u(); } },
    groups, get ready() { return made; }, get missing() { return mask; }, get burnt() { return burnt; }, get sheets() { return sheets; },
    // a little of the work (ms): once a frame while flying; true: all done
    prepare(budget = 1) {
      if (made) { if (fits()) return rehearse(); drop(); }
      work ||= prepare(); const end = performance.now() + budget; do if (work.next().done) { work = null; return true; } while (performance.now() < end); return false;
    },
    // what broke off since: shown where the physics has it
    update(wreck, dt) {
      if (!wreck) return; api.rest(); if (!made) while (!api.prepare(50));
      let bits = wreck.body.burnt ? 1 : 0, next = 0; if (wreck.body.burnt) ages[0] += dt;
      for (const p of wreck.pieces) { next |= 1 << p.part; if (!(mask >> p.part & 1)) { lift(p.part); groups[p.part - 1].visible = true; } if (p.burnt) { bits |= 1 << p.part; ages[p.part] += dt; } }
      burnt = bits; if (next !== mask) cut(next); paint(bits); api.place(wreck);
    },
    // the groups ride on the model, so their place is told from where the model is drawn
    place(wreck) {
      _q.copy(model.quaternion).invert();
      for (const p of wreck.pieces) { const g = groups[p.part - 1]; g.position.copy(p.renderPos).sub(model.position).applyQuaternion(_q); g.quaternion.multiplyQuaternions(_q, p.renderQuat); }
    },
    // after the replay has put the groups as they were: the body to match. bits: what was burnt then
    sync(bits) {
      if (!made) return; let next = 0; groups.forEach((g, i) => { if (g.visible) next |= 1 << i + 1; });
        if (next !== mask) { if (next) cut(next); else restore(); for (let k = 0; k <= N; k++) ages[k] = bits >> k & 1 ? BURN : 0; } burnt = bits; paint(bits);
    },
    clear() { burnt = 0; if (made) restore(); },
    drop,
  };
  return api;
}
// the breakup of the model a vehicle wears now, made on first need and kept with the model
export function breakupOf(vehicle) {
  const model = vehicle.mesh, ud = model.userData; if (vehicle.kind !== 'jet' || vehicle.plainWreck || vehicle.type === 'ship' || !ud.wreck) return null;
  return ud.breakup ||= createBreakup(model, vehicle.type);
}
// one of each new material use, so the first broken part does not wait for its shader
export function standing() {
  const g = new THREE.BufferGeometry(), n = 3; g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  const s = g.clone(); s.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(4 * n), 4)); s.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(4 * n).fill(255), 4, true));
  const root = new THREE.Group(), bone = new THREE.Bone(), skin = new THREE.SkinnedMesh(s, inside(true)); root.add(bone, new THREE.Mesh(g, inside()), skin); skin.bind(new THREE.Skeleton([bone])); return root;
}
