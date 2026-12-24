// Entrance dressing that is not a wall: the name over the doors and the lamp posts. Flagpoles, steps and beds are
// real footprints in campus.js. Lamp posts are not.
import { nightAttribute, nightMaterial, addLampPools } from './nightlights.js';
import * as THREE from '../vendor/three/three.module.js';
import { ENTRANCE } from './campus.js';


const add = (p, ...t) => { const r = [p[0], p[1]]; for (let i = 0; i < t.length; i += 2) { r[0] += t[i][0] * t[i + 1]; r[1] += t[i][1] * t[i + 1]; } return r; };

function signMaterial() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#ebe4d4';
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#2a241c';
  g.textAlign = 'center';
  g.font = 'bold 46px sans-serif';
  g.fillText('THE DELPHIAN', 256, 62);
  g.fillText('SCHOOL', 256, 122);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map: tex });
}

function lampGeometry() {
  const pole = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6); pole.translate(0, 1.6, 0);
  const disc = new THREE.CylinderGeometry(0.55, 0.55, 0.06, 10); disc.translate(0, 3.25, 0);
  const head = new THREE.CylinderGeometry(0.08, 0.12, 0.16, 6); head.translate(0, 3.12, 0);
  const geo = new THREE.BufferGeometry();
  const parts = [pole, disc, head].map(g => g.index ? g.toNonIndexed() : g);
  const colors = [0xb7bcc2, 0xd5d8dc, 0xf0d48a];
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  parts.forEach((g, i) => {
    const p = g.attributes.position.array, k = new THREE.Color(colors[i]);
    for (let v = 0; v < g.attributes.position.count; v++) {
      pos.set(p.subarray(v * 3, v * 3 + 3), (o + v) * 3);
      col[(o + v) * 3] = k.r; col[(o + v) * 3 + 1] = k.g; col[(o + v) * 3 + 2] = k.b;
    }
    o += g.attributes.position.count;
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  nightAttribute(geo);
  for (let i = 0; i < n; i++) if (pos[i * 3 + 1] > 3.0 && Math.hypot(pos[i * 3], pos[i * 3 + 2]) < .15) geo.attributes.nightStart.array[i] = .15;
  geo.computeVertexNormals();
  return geo;
}

// the name board of the plain front (Low graphics)
export function nameSign(ground) {
  const mat = signMaterial(); if (!mat) return null;
  const { at, N, U } = ENTRANCE;
  const y = ground(at[0], at[1]) + 3.85;
  const p = add(at, N, 1.2);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.05), mat);
  mesh.position.set(p[0], y, p[1]);
  const face = new THREE.Vector3(N[0], 0, N[1]);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face);
  mesh.name = 'entrance-sign'; mesh.renderOrder = 3;
  return mesh;
}

export function lamps(ground, group, places) {
  const { at, N, U } = ENTRANCE;
  const geo = lampGeometry();
  const mat = nightMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const spots = places.map(([u, n]) => add(at, N, n, U, u));
  addLampPools(group, spots.map(p => ({ x: p[0], z: p[1] })), ground);
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  mesh.name = 'entrance-lamps'; mesh.castShadow = false; mesh.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  spots.forEach((p, i) => {
    m4.compose(new THREE.Vector3(p[0], ground(p[0], p[1]), p[1]), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(i, m4);
  });
  return mesh;
}

// The name straight on the stone over the doors: letters only, no board
export function nameLetters(at3, N) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3127'; g.textAlign = 'center'; g.font = '600 104px "Gill Sans", "Trebuchet MS", sans-serif';
  try { g.letterSpacing = '14px'; } catch {}
  g.fillText('THE DELPHIAN', 512, 128); g.fillText('SCHOOL', 512, 262);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.906), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.position.set(...at3); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(N[0], 0, N[1]));
  mesh.name = 'entrance-name'; mesh.renderOrder = 3;
  return mesh;
}
