// Other players' vehicles from some way off, and the ghost: the same light copy as up close (mp/remotes.js), standing
// still and melted into one mesh, so one vehicle is one draw. Three steps, by distance and level:
//   near   the model with its moving parts, as remotes.js builds it
//   mid    one mesh of the same faces: wheels no longer turn, which cannot be seen from there
//   far    the same with its corners gathered on a coarse grid, from where today's block of boxes stood in
// A shape is made once for a kind, type and colours, in a quiet moment, and shared by all who drive it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintedModel } from '../cosmetics.js';
import { coloured, plain } from '../mp/remotes.js';
import { mergedPaint, fillFinish, modelReady } from '../models/vehiclelook.js';
import { VehiclePaint, KIND, KIND_STEP, SURFACE, finishBytes } from './vehiclepaint.js';
import { quality } from './surfaces.js';
import { plainBody } from '../models/picturecar.js';

const REACH = { plain: 45, '': 90, fine: 170 }, KEEP = 12;                 // m: a car's moving parts stop being drawn; shapes kept
const FAR_FROM = { car: 240, bike: 200, jet: 650 }, GRID = { car: .085, bike: .06, jet: .2 }, MID = { car: .02, bike: .016, jet: .04 };
const shapes = new Map(), waiting = [], GLASS = new THREE.Color('#0b1013'), DARK = '#24211f'; let idle = false, wreck = null;

// corners on a grid of `cell` m become one place (their middle); faces that shrink to nothing go
export function coarser(g, cell) {
  const p = g.attributes.position, n = p.count, at = new Map(), own = new Int32Array(n), sum = [];
  for (let i = 0; i < n; i++) {
    const k = ((Math.round(p.getX(i) / cell) + 4096) * 8192 + Math.round(p.getY(i) / cell) + 4096) * 8192 + Math.round(p.getZ(i) / cell) + 4096; let j = at.get(k);
    if (j === undefined) { at.set(k, j = sum.length); sum.push([0, 0, 0, 0]); } const s = sum[j]; s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; own[i] = j;
  }
  const keep = [], seen = new Set();
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [own[i], own[i + 1], own[i + 2]]; if (a === b || b === c || a === c) continue;
    const low = Math.min(a, b, c), [x, y] = low === a ? [b, c] : low === b ? [c, a] : [a, b], k = `${low},${x},${y}`; if (seen.has(k)) continue; seen.add(k); keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const size = a.itemSize, array = new a.array.constructor(keep.length * size);
    keep.forEach((from, i) => { if (name === 'position') { const s = sum[own[from]]; array[i * 3] = s[0] / s[3]; array[i * 3 + 1] = s[1] / s[3]; array[i * 3 + 2] = s[2] / s[3]; } else for (let j = 0; j < size; j++) array[i * size + j] = a.array[from * size + j]; });
    out.setAttribute(name, new THREE.BufferAttribute(array, size, a.normalized));
  }
  out.computeBoundingSphere(); return out;
}

// a part of the race car, which has materials of its own (racecar.js), in the bytes the shared one reads
function own(o) {
  const m = o.material, f = o.geometry.attributes.finish, g = coloured(o, o.matrixWorld), n = g.attributes.position.count, bytes = new Uint8Array(n * 4), index = o.geometry.index;
  for (let i = 0; i < n; i++) { const j = index ? index.getX(i) : i, [a, b, c] = f ? [f.getX(j), f.getY(j), f.getZ(j)] : [m.roughness, m.metalness, 0]; bytes.set([a * 255, b * 255, c * 255, c > .5 ? KIND.paint * KIND_STEP : 0], i * 4); }
  g.setAttribute('finish', new THREE.BufferAttribute(bytes, 4, true)); return g;
}

// what moves by bones (realjet.js), as it stands now: every corner goes with one bone
const bone = [];
function posed(o) {
  const g = coloured(o, new THREE.Matrix4(), undefined, true), { bones, boneInverses } = o.skeleton, at = g.attributes.skinIndex, p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), turn = [];
  bones.forEach((b, i) => { bone[i] = new THREE.Matrix4().multiplyMatrices(b.matrixWorld, boneInverses[i]); turn[i] = new THREE.Matrix3().getNormalMatrix(bone[i]); });
  for (let i = 0; i < p.count; i++) { const b = at.getX(i); v.fromBufferAttribute(p, i).applyMatrix4(bone[b]).toArray(p.array, i * 3); v.fromBufferAttribute(n, i).applyMatrix3(turn[b]).normalize().toArray(n.array, i * 3); }
  return g;
}

// a car whose look is a picture, by kinds of surface
function lacquered(g) {
  const k = g.userData.kinds, f = new Uint8Array(k.length * 4); for (let i = 0; i < k.length; i++) f.set(FINISH[k[i]] || FINISH[1], i * 4); g.setAttribute('finish', new THREE.BufferAttribute(f, 4, true)); return g;
}
const FINISH = ['paint', 'plastic', 'gloss', 'red', 'lamp'].map(s => finishBytes(SURFACE[s]));

const tidyUp = g => { fillFinish(g); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); };

// the whole vehicle in one geometry; near: the fine side of its two (the ghost), else the one for afar
export function wholeOf(kind, colors, type, near = false) {
  const model = paintedModel(kind, colors, type, near), parts = [], decals = []; if (kind === 'jet') model.userData.setGear?.(0); model.updateMatrixWorld(true);
  const walk = o => {
    if (!o.visible || /^cabin-|smoke|flame/.test(o.name)) return;
    if (o.isLOD) { const l = o.levels[near ? 0 : o.levels.length - 1].object; l.visible = true; walk(l); return; }
    if (o.isMesh && o.geometry?.attributes.position?.count) {
      const m = o.material;
      if (m.picture) parts.push(lacquered(plainBody(o, o.matrixWorld, near))); else if (o.isSkinnedMesh) parts.push(posed(o)); else if (plain(o)) parts.push(coloured(o, o.matrixWorld, undefined, true));
      else if (m.isMeshStandardMaterial && !m.transparent && !m.map) parts.push(own(o));
      else if (m.isMeshPhysicalMaterial && m.transparent) parts.push(coloured(o, o.matrixWorld, GLASS, true));
      else if (m.map && !near) decals.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(model);
  // a shape from a file brings its own one for afar (realmodels.js)
  let small = null; if (!near) { const own = []; model.traverse(o => { if (o.geometry?.userData.far) own.push(o); }); if (own.length) { const were = parts.splice(0); for (const o of own) o.geometry = o.geometry.userData.far; walk(model); small = parts.splice(0); parts.push(...were); decals.length /= 2; small.forEach(tidyUp); const s = mergeGeometries(small); small.forEach(g => g.dispose()); small = s; } }
  parts.forEach(tidyUp);
  const whole = mergeGeometries(parts); parts.forEach(g => g.dispose());
  const kept = new Set(decals.flatMap(o => [o.geometry, o.material]));
  const marks = decals.map(o => { const c = new THREE.Mesh(o.geometry, o.material); c.matrixAutoUpdate = false; c.matrix.copy(o.matrixWorld); c.renderOrder = o.renderOrder; return c; });
  model.traverse(o => { if (o.geometry && !kept.has(o.geometry)) o.geometry.dispose(); if (o.material && !kept.has(o.material)) o.material.dispose?.(); });
  return { whole, marks, small };
}

function pump() {
  if (idle || !waiting.length) return; idle = true;
  const run = () => { idle = false; const s = waiting.shift(); if (s && (s.users.size || s.wanted)) s.make(); pump(); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 }); else setTimeout(run, 50);
}
function shapeOf(sig, make) {
  let s = shapes.get(sig);
  if (!s) { shapes.set(sig, s = { sig, users: new Set(), ready: false, make() { if (!s.ready) { Object.assign(s, make()); s.ready = true; } return s; }, free() { s.mid?.dispose(); s.far?.dispose(); s.marks?.forEach(m => { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }); } }); waiting.push(s); tidy(); pump(); }
  return s;
}
function tidy() { for (const [k, s] of shapes) { if (shapes.size <= KEEP) break; if (!s.users.size && s.ready && !s.wanted) { s.free(); shapes.delete(k); } } }
const bodyOf = (kind, colors, type) => shapeOf(JSON.stringify([kind, type, colors, modelReady(kind, type)]), () => {
  const { whole, marks, small } = wholeOf(kind, colors, type), mid = coarser(whole, MID[kind]), far = small || coarser(whole, GRID[kind]); small?.computeBoundingSphere(); whole.dispose(); return { mid, far, marks };
});

// a body's own meshes are put on a layer no camera looks at: its lamps and its movement go on as before
const show = (body, on) => { if (!body || body.lookAway === !on) return; body.lookAway = !on; const walk = o => { if (o === body.lenses.group) return; o.layers.set(on ? 0 : 31); o.children.forEach(walk); }; walk(body.model); };
// on Ultra a body up close is as fine as your own (its parts melted together): eight of them cost 3 ms on High, where the
// light copy, which has the same shape and surfaces, is hard to tell from it
export const fullBodies = () => quality.tier === 'fine';
// each frame for every other player that is drawn, after remotes.js chose between the model and its block
export function other(r, body, state) {
  const kind = r.kind, type = r.type[kind] || null, colors = r.colors[kind] || null; let k = r.look;
  const made = modelReady(kind, type); if (!k || k.kind !== kind || k.type !== type || k.colors !== colors || k.made !== made) { k?.shape?.users.delete(r); if (k?.marks) k.marks.removeFromParent(); show(k?.body, true); k = r.look = { kind, type, colors, made, shape: null, mid: false }; }
  const reach = REACH[quality.tier] * (kind === 'jet' ? 2.5 : 1), away = r.far || r.dist > (k.mid ? .9 : 1) * reach;
  if ((r.far || r.dist > reach * .6) && !k.shape) { k.shape = bodyOf(kind, colors, type); k.shape.users.add(r); }
  const wrecked = kind !== 'jet' && !!state.a?.cw, ready = k.shape?.ready;
  // what still moves visibly stays the model: an open wing, a wreck, wheels on the way down, a turning rotor or turret
  k.mid = !!(ready && !r.far && away && !state.glide && !wrecked && type !== 'heli' && type !== 'tank' && (kind !== 'jet' || state.a?.md === 'a' && state.a.gr < .05)); k.body = body; show(body, !k.mid);
  const stand = r.stand; if (!ready || !(r.far || k.mid)) { if (k.marks) k.marks.visible = false; return; }
  const small = r.dist > FAR_FROM[kind]; stand.visible = true; stand.geometry = small ? k.shape.far : k.shape.mid; stand.castShadow = k.mid;
  stand.material = wrecked ? wreck ||= new VehiclePaint({ vertexColors: true, any: true, color: DARK }) : mergedPaint();
  if (k.shape.marks.length && !k.marks) { k.marks = new THREE.Group(); k.shape.marks.forEach(m => { const c = new THREE.Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.matrix.copy(m.matrix); c.renderOrder = m.renderOrder; k.marks.add(c); }); stand.add(k.marks); }
  if (k.marks) k.marks.visible = !small && !wrecked;
}
export function otherLeft(r) { r.look?.shape?.users.delete(r); r.look = null; tidy(); }

// ---- the ghost: the vehicle you drive now, as light. A first pass only writes how far it is, so of all its parts only
// the outermost skin is seen, once
const ghostOf = (kind, type) => shapeOf(`ghost/${kind}/${type}${modelReady(kind, type) ? '/file' : ''}`, () => {
  const { whole } = wholeOf(kind, null, type, true), g = new THREE.BufferGeometry(); g.setAttribute('position', whole.attributes.position); g.setAttribute('normal', whole.attributes.normal); g.computeBoundingSphere(); return { mid: g };
});
let warm = null;
// before the countdown: its shape is made in a quiet moment and its two shaders are compiled with the rest of the race
export function ghostSoon(kind, type, scene) {
  const s = ghostOf(kind, type || null); s.wanted = true; for (const o of shapes.values()) if (o !== s && o.sig.startsWith('ghost/')) o.wanted = false;
  if (!warm && scene) { warm = pair(new THREE.PlaneGeometry(.01, .01)); warm.name = 'ghost-shaders'; } if (warm) scene?.add(warm);
}
function pair(geometry) {
  const skin = new THREE.MeshBasicMaterial({ color: 0x8ce8ff, transparent: true, opacity: .24, depthWrite: false });
  skin.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn, vGe;').replace('#include <project_vertex>', '#include <project_vertex>\nvGn = normalMatrix * normal; vGe = -mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn, vGe;')
      .replace('#include <opaque_fragment>', `float face = abs(dot(normalize(vGn), normalize(vGe))), rim = pow(1.0 - face, 2.0); diffuseColor.a = min(0.8, opacity * (0.75 + 0.35 * normalize(vGn).y) + 0.55 * rim); outgoingLight *= 0.85 + 0.35 * rim;\n#include <opaque_fragment>`);
  };
  skin.customProgramCacheKey = () => 'yr-ghost';
  const mesh = new THREE.Mesh(geometry, skin), first = new THREE.Mesh(geometry, depthOnly ||= new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }));
  first.renderOrder = 6; mesh.renderOrder = 7; mesh.add(first); mesh.visible = false; return mesh;
}
let depthOnly = null;
export function ghost(kind, type) { const s = ghostOf(kind, type || null); s.wanted = true; const mesh = pair(s.make().mid); mesh.name = 'race-ghost'; return mesh; }
