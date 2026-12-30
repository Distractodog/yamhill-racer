// Vehicles whose shape comes from a file (made by tools/look/import): fetched when the vehicle is first wanted, never at
// the start. Until it is there the old model shows; then every model of that vehicle, driven or in the Garage, is fitted
// in place, so whoever holds it keeps it. For the next vehicle: a row in MODELS. The cars: models/picturecar.js.
import * as THREE from 'three';
import { packed } from './packedmodel.js';
import { SURFACE, finishBytes, REST } from './vehiclepaint.js';
import { prepareJet, fitJet } from './realjet.js';
import { preparePlane, fitPlane } from './airframe.js';

const MODELS = { 'jet/stealth': { file: 'stealth.bin', prepare: prepareJet, fit: fitJet } };
for (const type of ['fighter','blackbird','airliner','prop','stunt','heli']) MODELS['jet/'+type] = { file:type+'.bin', prepare:preparePlane, fit:fitPlane };
const kits = new Map(), waiting = new Map(), listeners = new Set();

export const fitted = name => kits.has(name);
export const onFitted = fn => { listeners.add(fn); return () => listeners.delete(fn); };
// the vehicle is on screen, or about to be: → true if its file is there
export function want(name) {
  const row = MODELS[name]; if (!row || kits.has(name)) return !!row; if (row.asked) return false; row.asked = true;
  packed(new URL(`../../assets/look/vehicles/${row.file}`, import.meta.url).href).then(async head => {
    const kit = await prepare(head, row); await quiet(); kits.set(name, kit);
    for (const ref of waiting.get(name) || []) { const model = ref.deref(); if (!model) continue; await quiet(); row.fit(model, kit, false, row); tell(name, model); }
    waiting.delete(name); tell(name, null);
  }).catch(e => { console.warn(`vehicle model ${name}:`, e.message || e); setTimeout(() => { row.asked = false; }, 15000); });
  return false;
}
const tell = (name, model) => listeners.forEach(fn => { try { fn(name, model); } catch (e) { console.warn('vehicle model:', e); } });
export const quiet = () => new Promise(done => typeof requestIdleCallback === 'function' ? requestIdleCallback(done, { timeout: 200 }) : setTimeout(done, 0));
// a dressed model is finished (vehicles.js): fitted now, or as soon as the file is there. The light copy is melted into
// one piece at once, so its owner makes it anew when told
export function dressReal(name, model, lite) {
  const row = MODELS[name]; if (!row) return model; const kit = kits.get(name);
  if (kit) row.fit(model, kit, lite, row); else if (!lite) { if (!waiting.has(name)) waiting.set(name, []); waiting.get(name).push(new WeakRef(model)); }
  return model;
}


// ---- the file's parts as geometry: corner colours for what the Garage does not paint
const PAINTED = /(body|trim|wheels)$/;
async function prepare(head, row) {
  const names = Object.values(head.surfaces), parts = {}, finish = names.map(([, s]) => finishBytes(SURFACE[s])), colour = names.map(([, , c]) => new THREE.Color(c || '#0b1116')), air = !!head.bones;
  for (const p of head.parts) {
    const n = p.tag.length, f = new Uint8Array(n * 4), rest = new Int16Array(n * 4), c = !PAINTED.test(p.name) && p.name !== 'rim' && new Float32Array(n * 3), g = new THREE.BufferGeometry(), set = (name, a, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, size, norm));
    // (aircraft are larger than `rest` can say, and never dented: the place itself is asked)
    for (let i = 0; i < n; i++) { const t = p.tag[i]; f.set(finish[t], i * 4); if (c) colour[t].toArray(c, i * 3); if (air) continue; for (let k = 0; k < 3; k++) rest[i * 4 + k] = Math.round(p.position[i * 3 + k] / REST * 32767); rest[i * 4 + 3] = 32767; }
    set('position', p.position, 3); set('normal', p.normal, 3); set('finish', f, 4, true); set('rest', rest, 4, true); if (c) set('color', c, 3);
    if (air) { const at = new Uint8Array(n * 4), full = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { at[i * 4] = p.bone[i]; full[i * 4] = 255; } set('skinIndex', at, 4); set('skinWeight', full, 4, true); }
    g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.computeBoundingSphere(); parts[p.name + p.level] = g; if (n > 3000) await quiet();
  }
  return row.prepare({ ...head, parts });
}
export function joined(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count; for (const [name, x] of Object.entries(a.attributes)) { const y = b.attributes[name], o = new x.array.constructor(x.array.length + y.array.length); o.set(x.array); o.set(y.array, x.array.length); g.setAttribute(name, new THREE.BufferAttribute(o, x.itemSize, x.normalized)); }
  g.setIndex([...a.index.array, ...Array.from(b.index.array, i => i + n)]); g.computeBoundingSphere(); return g;
}
// the near shape with lighter ones behind it in the same buffers: the last one throws the shadow, the second is drawn
// from `away` m on. userData.n: how much of the index is the near shape
const _at = new THREE.Vector3();
export function withLight(near, ...light) { const parts = [0, near.index.count]; let g = near; for (const l of light) { g = joined(g, l); parts.push(g.index.count); } g.userData = { n: parts[1], parts }; g.setDrawRange(0, parts[1]); return g; }
export function lighter(mesh, away = 0) {
  const parts = mesh.geometry.userData.parts; if (!parts) return; const last = parts.length - 2, draw = i => mesh.geometry.setDrawRange(parts[i], parts[i + 1] - parts[i]);
  mesh.onBeforeShadow = () => draw(last); mesh.onAfterShadow = () => draw(0);
  if (away) mesh.onBeforeRender = (r, scene, camera) => draw(_at.setFromMatrixPosition(mesh.matrixWorld).distanceToSquared(camera.position) > away * away ? 1 : 0);
}
// a geometry of its own over the same numbers
export function view(from) {
  const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a); g.setIndex(from.index); g.boundingSphere = from.boundingSphere.clone(); if (from.userData.n) { Object.assign(g.userData, from.userData); g.setDrawRange(0, from.userData.n); }
  return g;
}
